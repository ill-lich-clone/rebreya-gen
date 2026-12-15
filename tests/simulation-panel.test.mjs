import {existsSync} from "node:fs"
import {packDirectory} from "./heroes/srd-fixture.mjs"
import {monster} from "./srd/monster-fixture.mjs"
import {power} from "./srd/monster-powers-fixture.mjs"
import test from "node:test"
import assert from "node:assert/strict"
import {FoundryActorAdapter} from "../scripts/foundry-actor-adapter.mjs"
import {CombatantModel,EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {SeriesController} from "../scripts/combat/series.mjs"
import {COMBAT_BEHAVIOR_SETTING_DEFINITIONS as settings} from "../scripts/combat-behavior-settings.mjs"

let saved={},writes=0,errors=[]
const listeners={}
class Element {
    constructor(data){Object.assign(this,data)}
    closest(){return this}
    addEventListener(event,fn){listeners[event]=fn}
    querySelectorAll(){return []}
}
globalThis.Element=Element
globalThis.HTMLInputElement=class extends Element{}
globalThis.HTMLSelectElement=class extends Element{}
globalThis.HTMLTextAreaElement=class extends Element{}
globalThis.foundry={applications:{api:{ApplicationV2:class{render(){this.renders=(this.renders??0)+1} _onClose(){}}}}}
globalThis.ui={notifications:{info(){},warn(){},error(msg){errors.push(msg)}}}
globalThis.game={user:{isGM:true},settings:{get:()=>saved,set:async(m,k,v)=>{writes++;saved=structuredClone(v)}}}
globalThis.document={createElement:()=>new Element()}
const {EncounterSimulatorApp:App}=await import("../scripts/encounter-simulator-app.mjs")

function panel(options={}){
    const combatants=["party","enemy"].map(team=>FoundryActorAdapter.fromManualRow({
        name:team,maxHP:80,ac:14,attackBonus:6,damageFormula:"2d8+3"
    },team))
    const app=new App({combatants,options:{iterations:3,seed:"first",...options}})
    app.tools.workerCount=0
    return app
}
function click(action,data={}) {
    return listeners.click({preventDefault(){},target:new Element({dataset:{action,...data}})})
}
function change(key,value,type=typeof value==="boolean"?"checkbox":"number",event="change"){
    const target=new HTMLInputElement({type,value:String(value),checked:value===true,dataset:{option:key}})
    listeners[event]({target,type:event})
    return target
}

test("real panel handlers apply the four quick counts and clamp committed numerical inputs",async()=>{
    const app=panel()
    const el=await app._renderHTML()
    const buttons=[...el.innerHTML.matchAll(/data-action="set-iterations" data-value="(\d+)"/g)].map(m=>m[1])
    assert.deepEqual(buttons,["10","100","500","1000"])
    for(const value of buttons){
        await click("set-iterations",{value})
        assert.equal(app.simOptions.iterations,Number(value))
        assert.equal(app.progress.total,Number(value))
    }
    const before=app.renders
    for(const [key,v,expected] of [["iterations",0,1],["maxRounds",180,100],["chunkSize",7000,1000]]){
        const field=change(key,v)
        assert.equal(app.simOptions[key],expected)
        assert.equal(field.value,String(expected))
    }
    assert.equal(app.renders,before)
})

test("reasoning enables the log, switching it off removes both, one native change renders once",async()=>{
    const app=panel()
    await app._renderHTML()
    change("showDecisionReasons",true,"checkbox","input")
    change("showDecisionReasons",true)
    assert.equal(app.simOptions.showDebugRun,true)
    assert.equal(app.renders,1)
    change("showDebugRun",false)
    assert.equal(app.simOptions.showDecisionReasons,false)
    assert.equal(app.renders,2)
})

test("full behavior sliders, saved defaults, reset and legacy preset stay independent of run settings",async()=>{
    const app=panel()
    const el=await app._renderHTML()
    assert.ok(!el.innerHTML.includes('data-option="spawnCenterX"'))
    assert.ok(el.innerHTML.includes('data-option="enemyTacticalIntelligence"'))
    const out={}
    for (const [i,def] of settings.entries()) {
        if(i===2) await click("set-behavior-tab",{tab:"advanced"})
        const html=app.renderContent()
        assert.ok(html.includes('data-option="'+def.key+'"'),def.key)
        const value=def.default===def.min?def.max:def.min
        const slider=new HTMLInputElement({type:"range",value:String(value),dataset:{option:def.key},
            closest:()=>({querySelector:()=>out})})
        listeners.input({target:slider,type:"input"})
        assert.equal(app.simOptions[def.key],value)
        assert.ok(out.textContent)
    }
    await click("save-behavior-defaults")
    assert.equal(writes,1)
    assert.equal(Object.keys(saved).length,settings.length)
    const fresh=panel()
    for(const def of settings)assert.equal(fresh.simOptions[def.key],app.simOptions[def.key])
    await click("reset-behavior-defaults")
    assert.equal(writes,2)
    assert.equal(app.simOptions.seed,"first")
    for (const def of settings) assert.equal(app.simOptions[def.key],def.default,def.key)
    const old=app.buildPreset()
    old.options={tacticalIntelligence:1}
    app.loadPreset(JSON.stringify(old))
    assert.equal(app.simOptions.enemyTacticalIntelligence,1)
    assert.equal(app.simOptions.partyTacticalIntelligence,6)
})

test("stop before the first result never invents a difficulty or leaves previous state",async()=>{
    const app=panel()
    await app._renderHTML()
    const pending=click("start-simulation")
    assert.equal(app.progress.running,true)
    await click("stop-simulation")
    await pending
    assert.equal(app.progress.cancelled,true)
    assert.equal(app.progress.completed,0)
    assert.equal(app.summary,null)
    assert.match(app.renderContent(),/Остановлено/)
    assert.doesNotMatch(app.renderContent(),/Раздавит/)
    await click("start-simulation")
    assert.equal(app.summary.completed,3)
    assert.equal(app.progress.percent,100)
    change("iterations",9)
    assert.equal(app.summary,null)
    assert.equal(app.progress.total,9)
    assert.equal(app.progress.completed,0)
})

test("range limits in both directions apply to worker packets and to cooperative local yields",async()=>{
    const app=panel({iterations:43,chunkSize:41,showDebugRun:true,showDecisionReasons:true})
    const sim=new EncounterSimulator({combatants:app.combatants,options:app.simOptions})
    const dispatched=[]
    const worker={terminate(){},postMessage(m){if(m.type==="run")dispatched.push([m.index,m.end])}}
    const series=new SeriesController({simulator:sim,workerCount:1,workerFactory:()=>worker})
    const pending=series.start()
    try {
        assert.deepEqual(dispatched,[[0,41]])
        assert.equal(series.simulator.options.showDebugRun,false)
        assert.equal(series.simulator.options.showDecisionReasons,false)
        assert.equal(series.input.options.showDecisionReasons,true)
    } finally {series.cancel();await pending}
    const local=new SeriesController({simulator:sim,iterations:4,chunkSize:1,workerCount:0})
    let turns=0
    const runLocal=local.local.bind(local)
    local.local=()=>{turns++;runLocal()}
    await local.start()
    assert.ok(turns>=4)
    assert.equal(local.completed,4)
    assert.ok(local.replay(0).debugLog.some(line=>line.includes("[reasoning]")))
})

test("a generated seed can be re-entered on the panel, reproduced and changed",async()=>{
    const app=panel()
    await app._renderHTML()
    change("seed","","text")
    await click("start-simulation")
    const first=app.controller,log=first.replay(0).debugLog
    assert.ok(log.length && first.seed)
    assert.ok(app.renderContent().includes(first.seed))
    change("seed",first.seed,"text")
    await click("start-simulation")
    assert.deepEqual(app.controller.replay(0).debugLog,log)
    change("seed",first.seed+"-other","text")
    await click("start-simulation")
    assert.notDeepEqual(app.controller.replay(0).debugLog,log)
    assert.deepEqual(errors,[])
})

test("the busy form disables edits and preserves stop, cancellation and a safe restart",async()=>{
    const app=panel()
    await app._renderHTML()
    const pending=click("start-simulation")
    const locked=new Element(),input=new Element(),stop=new Element()
    const create=document.createElement
    document.createElement=()=>new class extends Element{
        querySelectorAll(s) {return s.includes("stop-simulation") ? [locked,input] : [locked,input,stop]}
    }
    try {
        await app._renderHTML()
        assert.equal(input.disabled,true)
        assert.equal(locked.disabled,true)
        assert.ok(!stop.disabled)
        const first=app.controller
        await click("start-simulation")
        assert.equal(app.controller,first)
        change("iterations",500)
        assert.equal(app.simOptions.iterations,3)
    } finally {
        document.createElement=create
        await click("stop-simulation")
        await pending
    }
    await click("start-simulation")
    assert.equal(app.summary.completed,3)
})

test("defaults handle denied writes, retry and serialize reset against a new battle",async()=>{
    const app=panel({enemyTacticalIntelligence:8})
    await app._renderHTML()
    const store=game.settings.set
    const before=errors.length
    try {
        game.settings.set=async()=>{throw Error("denied")}
        for (const key of ["save","reset"]) {
            await click(key+"-behavior-defaults")
            assert.match(errors.at(-1),/denied/)
            assert.equal(app.simOptions.enemyTacticalIntelligence,8)
        }
        assert.equal(errors.length,before+2)
        let finish,calls=0
        game.settings.set=()=>new Promise(resolve=>{finish=resolve;calls++})
        const pending=click("reset-behavior-defaults")
        click("save-behavior-defaults")
        const started=click("start-simulation")
        assert.equal(calls,1)
        assert.equal(app.progress.running,false)
        finish()
        await Promise.all([pending,started])
        assert.equal(app.simOptions.enemyTacticalIntelligence,6)
        game.settings.set=store
        await click("start-simulation")
        assert.equal(app.progress.completed,3)
    } finally {
        game.settings.set=store
        errors.length=before
    }
})

test("option hints show the actual effect and scope of scene and run controls",()=>{
    const app=panel()
    const html=app.renderContent()
    assert.match(html,/без перезарядки/i)
    assert.match(html,/10 \+ модификатор/i)
    assert.match(html,/иммунитеты к урону/i)
    assert.match(html,/включает лог/i)
    app.behaviorTab="advanced"
    assert.match(app.renderContent(),/без заданной позиции/i)
})

test("replay after shortening a series and stopping between packets selects a received result",async()=>{
    const app=panel({iterations:3,showDebugRun:false})
    await app._renderHTML()
    app.tools.number=90
    await click("start-simulation")
    assert.equal(app.tools.number,1)
    assert.equal(app.controller.replayIndex(app.tools.number-1),0)
    const run=SeriesController.prototype.local
    try {
        SeriesController.prototype.local=function(){
            this.record(this.simulator.runOnce(2),2)
            this.cancel()
        }
        await click("start-simulation")
        assert.equal(app.progress.completed,1)
        assert.ok(app.progress.cancelled)
        assert.equal(app.tools.number,3)
        assert.equal(app.controller.replayIndex(app.tools.number-1),2)
        assert.match(app.tools.results(),/min="3" max="3" value="3"/)
    } finally { SeriesController.prototype.local=run }
})

function select(series,value) {
    const target=new HTMLSelectElement({type:"select-one",value,dataset:{series}})
    listeners.change({target,type:"change"})
}
test("the same panel's actual limit, seed, round log, reasons and mortality reach every serial battle",async()=>{
    const app=panel({iterations:2,showDebugRun:false})
    await app._renderHTML()
    for(const [n,flags] of [[1,false],[2,true]]) {
        change("maxRounds",n)
        for(const key of ["useInitiative","useDeathSaves","useCriticalHits","useAdvantage",
            "useResistances","useRecharge","useTacticalVariance"]) change(key,flags)
        change("showDecisionReasons",true)
        await click("start-simulation")
        assert.equal(app.summary.deathsModeled,flags)
        assert.equal(app.summary.averageRounds,n)
        assert.equal(app.summary.completed,2)
        const controller=app.controller
        assert.equal(controller.input.options.seed,"first")
        for (const key of ["useInitiative","useDeathSaves","useCriticalHits","useAdvantage",
            "useResistances","useRecharge","useTacticalVariance"]) assert.equal(controller.input.options[key],flags,key)
        assert.ok(app.debugLog.some(t=>t.includes("[reasoning]")))
        assert.ok(app.debugLog.some(t=>t.includes("[initiative]") && t.includes(flags?"d20":"fixed 10")))
        for (const index of [0,1]) assert.equal(controller.replay(index).rounds,n)
    }
})
test("the snapshot's time and location change live vampire arrivals without mutating the original preset",
    {skip:!existsSync(packDirectory)},async()=>{
    const c=power(await monster("Vampire"),"children-of-the-night",{x:10})
    c.actor.actions=[c.action]
    c.actor.start=true
    c.target.maxHP=c.target.currentHP=c.target.baseMaxHP=500
    c.target.AC=45
    const app=new App({combatants:c.state.combatants,options:{iterations:1,maxRounds:6,seed:"first"}})
    app.tools.workerCount=0
    assert.doesNotMatch(app.renderContent(),/data-series="night"/)
    app.scene=c.state.scene
    const before=app.buildPreset()
    const html=(await app._renderHTML()).innerHTML
    for (const field of ["night","outdoors"]) assert.ok(html.includes('data-series="'+field+'"'))
    await click("start-simulation")
    const day=app.controller
    assert.ok(!day.replay(0).summons?.length)
    select("night","true")
    select("outdoors","false")
    assert.equal(app.scene.night,true)
    assert.equal(app.scene.outdoors,false)
    assert.equal(app.summary,null)
    assert.equal(before.scene.night,undefined)
    assert.equal(before.scene.outdoors,undefined)
    assert.equal(day.input.scene.night,undefined)
    await click("start-simulation")
    const result=app.controller.replay(0)
    assert.ok(result.summons.length>=2)
    assert.ok(result.summons.every(t=>t.summonProfile.startsWith("swarm-")))
    assert.ok(app.summary.summonStats.length)
    const replay=app.controller
    select("outdoors","false")
    assert.equal(app.controller,replay)
    select("outdoors","true")
    assert.equal(app.scene.outdoors,true)
    assert.equal(app.summary,null)
    const night=JSON.stringify(app.buildPreset())
    select("outdoors","")
    assert.equal(app.scene.outdoors,undefined)
    app.loadPreset(night)
    assert.equal(app.scene.night,true)
    assert.equal(app.scene.outdoors,true)
    select("night","false")
    await click("start-simulation")
    assert.ok(!app.controller.replay(0).summons?.length)
})

test("an empty side cannot generate 100 percent wins, timeouts or stale difficulty",async()=>{
    const notices=[]
    const old=ui.notifications.warn
    ui.notifications.warn=msg=>notices.push(msg)
    try {
        for(const mode of ["party","enemy","none","outside","defeated"]) {
            const app=panel({iterations:1})
            if (mode==="none") app.combatants=[]
            else if(mode==="outside") app.combatants[1].team="neutral"
            else if(mode==="defeated") app.combatants[1].dead=true
            else app.combatants.find(c=>c.team===mode).excluded=true
            await app._renderHTML()
            const before=notices.length
            await click("start-simulation")
            assert.equal(notices.length,before+1,mode)
            assert.match(notices.at(-1),/групп|противник/)
            assert.equal(app.summary,null)
            assert.equal(app.progress.completed,0)
            assert.ok(!app.progress.running && !app.controller)
        }
    } finally {ui.notifications.warn=old}
})

test("on blur the roster shows the exact quantities, AC and HP used, even at an unchanged limit",async()=>{
    const app=panel()
    await app._renderHTML()
    for (const [key,limit] of [["AC",60],["quantity",99],["maxHP",9999]]) {
        const target=new HTMLInputElement({type:"number",value:String(limit),dataset:{index:"0",combatantField:key}})
        listeners.change({target,type:"change"})
        assert.equal(app.combatants[0][key],limit)
        const prior=app.summary={completed:1}
        target.value="100000"
        listeners.input({target,type:"input"})
        assert.equal(target.value,"100000")
        listeners.change({target,type:"change"})
        assert.equal(target.value,String(limit))
        assert.equal(app.summary,prior)
        target.value="-7"
        listeners.change({target,type:"change"})
        assert.equal(target.value,"1")
        assert.equal(app.combatants[0][key],1)
        assert.equal(app.summary,null)
    }
})

test("a shield guardian explicitly binds to a particular ally and copy, survives presets and releases a removed ally",{skip:!existsSync(packDirectory)},async()=>{
    const app=panel()
    const guardian=await monster("Shield Guardian")
    const t=app.combatants[0]
    t.name="Маг <тест>"
    t.quantity=2
    guardian.team=t.team
    app.combatants.push(guardian)
    await app._renderHTML()
    const markup=app.renderCombatantDetails(guardian,2)
    assert.match(markup,/data-combatant-field="guardianWearer"/)
    assert.match(markup,/Маг &lt;тест&gt; #2/)
    assert.doesNotMatch(markup,/Маг <тест>/)
    const target=new HTMLSelectElement({value:t.id+"-1",dataset:{index:"2",combatantField:"guardianWearer"}})
    app.summary={completed:5}
    listeners.change({target,type:"change"})
    assert.equal(guardian.srd.guardianWearer,t.id+"-1")
    assert.equal(app.summary,null)
    const copy=panel()
    copy.loadPreset(JSON.stringify(app.buildPreset()))
    assert.equal(copy.combatants[2].srd.guardianWearer,t.id+"-1")
    assert.match(copy.renderCombatantDetails(copy.combatants[2],2),/selected[^>]*>Маг &lt;тест&gt; #2/)
    app.summary={completed:4}
    target.value=app.combatants[1].id+"-0"
    listeners.change({target,type:"change"})
    assert.equal(guardian.srd.guardianWearer,t.id+"-1")
    assert.ok(app.summary)
    const qty=new HTMLInputElement({value:"1",type:"number",dataset:{index:"0",combatantField:"quantity"}})
    listeners.change({target:qty,type:"change"})
    assert.ok(!guardian.srd.guardianWearer)
    target.value=t.id+"-0"
    listeners.change({target,type:"change"})
    assert.equal(guardian.srd.guardianWearer,t.id+"-0")
    await click("remove-combatant",{index:"0"})
    assert.ok(!guardian.srd.guardianWearer)
})

test("identically named amulet wearers remain distinguishable in the select list",{skip:!existsSync(packDirectory)},async()=>{
    const app=panel()
    const guard=await monster("Shield Guardian")
    guard.team="party"
    const mage=app.combatants[0]
    mage.name="Лекарь"
    const other=FoundryActorAdapter.fromManualRow({name:"Лекарь",maxHP:11},"party")
    app.combatants.push(other,guard)
    const html=app.renderCombatantDetails(guard,3)
    assert.match(html,/Лекарь · строка 1/)
    assert.match(html,/Лекарь · строка 3/)
})

test("changing calculation mode cancels the old replay controller and the next run honors no workers",async()=>{
    const app=panel({iterations:1,showDebugRun:true})
    await app._renderHTML()
    const select=value=>listeners.change({type:"change",target:new HTMLSelectElement({
        value,dataset:{series:"workers"}
    })})
    await click("start-simulation")
    const first=app.controller
    assert.ok(first?.finished && app.summary && app.debugLog.length)
    select("0")
    assert.equal(app.controller,first)
    let stop=0
    first.cancelReplay=()=>stop++
    select("1")
    assert.equal(stop,1)
    assert.ok(!app.controller && !app.summary && !app.debugLog.length && !app.progress.completed)
    select("invalid")
    assert.equal(Number(app.tools.workerCount),1)
    select("0")
    await click("start-simulation")
    assert.ok(app.controller?.finished && app.controller!==first)
    assert.equal(app.controller.workerCount,0)
    assert.equal(app.controller.fallback,false)
    assert.equal(await app.tools.replayAsync(0),true)
})

test("real worker messages preserve panel flags, seed, packet size and the selected battle log",async()=>{
    // Run the module's worker handler in sequence, with the structured
    // clone boundary on both sides and no background thread.
    const globals={self:globalThis.self,Worker:globalThis.Worker}
    const batches=[],inputs=[],rows=[]
    try {
        const app=panel({iterations:5})
        await app._renderHTML()
        change("seed","panel worker", "text")
        change("maxRounds",3)
        change("chunkSize",2)
        for (const key of ["useInitiative","useCriticalHits","useAdvantage","useResistances","useRecharge","useTacticalVariance"])
            change(key,false)
        change("useDeathSaves",true)
        change("showDecisionReasons",true)
        await click("start-simulation")
        const {summary,debugLog,events}=app
        const original=app.controller
        const expected=Array.from({length:5},(_,i)=>original.simulator.runOnce(i))
        const scope=globalThis.self={}
        await import("../scripts/combat/worker.mjs?simulation-panel")
        globalThis.Worker=class {
            constructor(url,{type}) {
                assert.ok(url.pathname.endsWith("/scripts/combat/worker.mjs"))
                assert.equal(type,"module")
            }
            postMessage(message) {
                const data=structuredClone(message)
                queueMicrotask(()=>{
                    if (!this.onmessage) return
                    if (data.type==="init") inputs.push(data.input.options)
                    else batches.push([data.index,data.end])
                    scope.postMessage=result=>{
                        if (!result.result.debugLog?.length) rows.push(structuredClone(result.result))
                        this.onmessage?.({data:structuredClone(result)})
                    }
                    scope.onmessage({data})
                })
            }
            terminate(){}
        }
        listeners.change({type:"change",target:new HTMLSelectElement({value:"1",dataset:{series:"workers"}})})
        await click("start-simulation")
        assert.equal(app.controller.fallback,false)
        assert.equal(app.progress.workers,1)
        assert.deepEqual(batches.slice(0,3),[[0,2],[2,4],[4,5]])
        assert.deepEqual(batches[3],[app.tools.number-1,app.tools.number])
        assert.equal(inputs.length,2)
        assert.deepEqual(inputs[0],structuredClone(original.runInput.options))
        assert.deepEqual(inputs[1],{...inputs[0],showDebugRun:true,showDecisionReasons:true})
        assert.deepEqual(rows,structuredClone(expected))
        assert.deepEqual(app.summary,summary)
        assert.deepEqual(app.debugLog,debugLog)
        assert.deepEqual(app.events,events)
        assert.ok(app.debugLog.some(l=>l.includes("[reasoning]")))
    } finally {
        for(const [k,v] of Object.entries(globals)) if (v===undefined) delete globalThis[k]
        else globalThis[k]=v
    }
})

test("every quick count drives exactly that many complete battles through the panel",async()=>{
    const app=panel({maxRounds:1,useInitiative:false,chunkSize:200,showDebugRun:false})
    await app._renderHTML()
    for (const value of ["10","100","500","1000"]) {
        await click("set-iterations",{value})
        assert.equal(app.summary,null)
        await click("start-simulation")
        const n=Number(value)
        assert.ok(app.controller.finished && !app.controller.fallback && !app.controller.cancelled)
        assert.equal(app.controller.lastRun,n)
        assert.equal(app.summary.completed,n)
        assert.equal(app.progress.completed,n)
        assert.equal(app.progress.total,n)
        assert.equal(app.progress.percent,100)
        assert.equal(app.controller.received.indexOf(0),-1)
        assert.ok(!app.events.length && !app.debugLog.length)
    }
})

test("changing just one combat control changes the seeded blue dragon fights through the panel",
    {skip:!existsSync(packDirectory)},async()=>{
    const {exerciseMedium}=await import("../tools/combat-medium.mjs")
    let snapshot
    const [row]=await exerciseMedium({profile:"window",filter:"blue/0/door",weaponKit:"starting",seed:3,inspect:(_row,_run,s)=>{snapshot=s}})
    assert.deepEqual(row.issues,[])
    const app=new App({combatants:snapshot.combatants,options:{...snapshot.options,iterations:3,chunkSize:2}})
    app.scene=snapshot.scene
    app.tools.workerCount=0
    await app._renderHTML()
    const reference=structuredClone(app.simOptions)
    async function run() {
        await click("start-simulation")
        assert.equal(app.summary?.completed,3)
        const {roundStats,partyStats,enemyStats,resourceStats}=app.summary
        return {roundStats,partyStats,enemyStats,actions:resourceStats.mostUsedActions}
    }
    function slide(key,value) {
        const target=new HTMLInputElement({type:"range",value:String(value),dataset:{option:key},
            closest:()=>({querySelector:()=>null})})
        listeners.input({target,type:"input"})
    }
    const first=await run()
    const breaths=()=>Object.entries(app.controller.replay(0).enemies[0].actionUses)
        .find(([name])=>name.startsWith("Lightning Breath"))?.[1] ?? 0
    const normal=breaths()
    assert.ok(normal>=1)
    for(const key of ["useInitiative","useCriticalHits","useAdvantage","useResistances",
        "useRecharge","useTacticalVariance"]) {
        change(key,!reference[key])
        assert.equal(app.summary,null)
        assert.notDeepEqual(await run(),first,key)
        if(key==="useRecharge") {
            assert.ok(breaths()>normal)
            // This dragon can down a hero under the same seed. Keep recharge
            // off for both runs so only the death-save setting changes.
            const disabled=app.controller.replay(0)
            assert.ok(disabled.party.some(t=>!t.currentHP))
            assert.ok(!disabled.debugLog.some(l=>l.includes("[death-save]")))
            assert.ok(!disabled.events.some(e=>e.type==="deathSave"))
            change("useDeathSaves",true)
            await run()
            const enabled=app.controller.replay(0)
            const saved=enabled.debugLog.filter(l=>l.includes("[death-save]"))
            assert.ok(saved.length)
            assert.equal(enabled.events.filter(e=>e.type==="deathSave").length,saved.length)
            assert.ok(saved.every(l=>l.includes("d20 ")))
            assert.ok(enabled.events.some(e=>e.type==="deathFailure" && e.added>0))
            assert.ok(enabled.debugLog.some(l=>l.includes("[death-failure]")))
            assert.notDeepEqual(disabled.party,enabled.party)
            change("useDeathSaves",reference.useDeathSaves)
        }
        change(key,reference[key])
    }
    for(const key of ["partyTacticalIntelligence","enemyTacticalIntelligence"]) {
        slide(key,1)
        const low=await run()
        slide(key,10)
        assert.notDeepEqual(await run(),low,key)
        slide(key,reference[key])
    }
    change("chunkSize",1)
    assert.deepEqual(await run(),first)
    change("showDecisionReasons",true)
    assert.deepEqual(await run(),first)
    assert.ok(app.debugLog.some(line=>line.includes("[reasoning]")))
    assert.equal(breaths(),normal)
})

test("a medium example opens through JSON as a scene with trial heroes and replays the same fight",
    {skip:!existsSync(packDirectory)},async()=>{
    const {exerciseMedium,mediumPreset}=await import("../tools/combat-medium.mjs")
    const app=panel()
    await app._renderHTML()
    let savedExample,firstFight
    const [row]=await exerciseMedium({profile:"window",filter:"blue/0/door",trial:true,inspect:(r,p,s)=>{
        firstFight=p
        savedExample=mediumPreset(r,s)
    }})
    assert.deepEqual(row.issues,[])
    app.jsonBuffer=JSON.stringify(savedExample)
    await click("import-json")
    assert.equal(app.scene?.tokens.length,5)
    assert.equal(app.combatants.filter(c=>c.hero).length,4)
    assert.ok(app.combatants.some(t=>t.warnings?.some(w=>w.includes("только для пробного боя"))))
    assert.equal(app.simOptions.iterations,3)
    assert.equal(app.simOptions.seed,row.seed)
    assert.equal(app.simOptions.showDecisionReasons,true)
    assert.equal(Number(app.tools.workerCount),0)
    const before=JSON.stringify(app.buildPreset())
    await click("start-simulation")
    assert.equal(app.summary?.completed,3)
    const run=app.controller.replay(0)
    assert.deepEqual(run.party,firstFight.party)
    assert.deepEqual(run.enemies,firstFight.enemies)
    assert.ok(run.events.some(e=>e.type==="door" && e.open))
    assert.equal(JSON.stringify(app.buildPreset()),before)
})

test("the Lich preset distinguishes a round limit from a loss and opens the actual losing run",
    {skip:!existsSync(packDirectory)},async()=>{
    const {exerciseMedium,mediumPreset}=await import("../tools/combat-medium.mjs")
    const app=panel()
    await app._renderHTML()
    const [row]=await exerciseMedium({profile:"window",filter:"lich/0/dark",trial:true,weaponKit:"starting",seed:21,inspect:(r,_p,s)=>{
        app.jsonBuffer=JSON.stringify(mediumPreset(r,s))
    }})
    assert.deepEqual(row.issues,[])
    await click("import-json")
    await click("start-simulation")
    assert.equal(app.summary.enemyWins,0)
    assert.equal(app.summary.timeouts,2)
    assert.equal(app.summary.roundLimits,2)
    assert.equal(app.summary.partyWins,1)
    assert.deepEqual([0,1,2].map(i=>app.controller.replay(i).rounds),[10,8,10])
    assert.match(app.tools.results(),/data-kind="loss"\s+disabled/)
    change("maxRounds",30)
    change("useDeathSaves",true)
    assert.equal(app.simOptions.seed,"medium:lich/0/dark:21")
    await click("start-simulation")
    assert.equal(app.summary.enemyWins,1)
    assert.equal(app.summary.partyWins,2)
    assert.doesNotMatch(app.tools.results(),/data-kind="loss"\s+disabled/)
    let selected
    app.openBattleReplayWindow=()=>{selected=app.replayData()}
    await click("replay-run",{kind:"loss"})
    assert.equal(app.tools.number,3)
    const replay=app.controller.replay(app.tools.number-1)
    assert.equal(replay.winner,"enemy")
    assert.deepEqual(selected.events,replay.events)
    assert.ok(selected.debugLog.some(line=>line.includes("Спасбросок от смерти")))
})

test("all ten adjacent changes on each slider can change the very first attack through the panel without tactical noise",async()=>{
    const unit=(id,team,x,y,props)=>new CombatantModel({id,name:id,team,position:{x,y},speed:0,
        maxHP:100,AC:13,actions:[],...props})
    // The same guard and a second target. Only the latter's health and armor vary between situations.
    const matches=[[1,15],[40,11],[24,14],[8,16],[9,16],[11,16],[5,18],[6,18],[12,17],[14,17]]
    for(const team of ["party","enemy"]) {
        const other=team==="enemy"?"party":"enemy"
        const actor=unit("striker",team,0,0,{initiativeBonus:10,actions:[
            {id:"mace",type:"attack",name:"Mace",damageFormula:"8",attackBonus:6,tags:["weaponAttack","mwak","melee"]}]})
        const guard=unit("guard",other,1,0)
        const second=unit("second",other,0,1,{maxHP:40})
        const app=new App({combatants:[actor,guard,second],options:{seed:"focus",iterations:1,maxRounds:1,
            useInitiative:false,useTacticalVariance:false,showDebugRun:true}})
        app.tools.workerCount=0
        await app._renderHTML()
        const play=async level=>{
            const target=new HTMLInputElement({type:"range",value:String(level),dataset:{option:team+"TacticalIntelligence"},
                closest:()=>({querySelector:()=>null})})
            listeners.input({target,type:"input"})
            await click("start-simulation")
            assert.equal(app.summary?.completed,1)
            assert.equal(app.simOptions[other+"TacticalIntelligence"],6)
            const r=app.controller.replay(0)
            const attack=r.debugLog.find(line=>line.includes("[attack] striker ->"))
            assert.ok(attack,JSON.stringify(r.debugLog.slice(0,4)))
            return attack.match(/striker -> (guard|second)/)?.[1]
        }
        for(const [i,[hp,ac]] of matches.entries()) {
            second.currentHP=hp
            second.AC=ac
            assert.deepEqual([await play(i),await play(i+1)],["guard","second"],team+" "+i+"/"+(i+1))
            assert.equal(second.currentHP,hp)
        }
    }
})

test("the intelligence tooltip follows the actual setting, including a disabled variance and the separate basic levels",async()=>{
    const app=panel({enemyTacticalIntelligence:9,partyTacticalIntelligence:10,useTacticalVariance:true})
    await app._renderHTML()
    const hints=()=>app.renderContent().match(/<label class="ttg-sim-slider" title="[^"]+/g)
    const [enemy,party]=hints()
    assert.match(enemy,/Планирование 82%/)
    assert.match(enemy,/действий ±4%, целей ±5%/)
    assert.match(enemy,/11% раундов.*защитник/)
    assert.match(enemy,/укрыти/)
    assert.match(party,/Планирование 100%/)
    assert.match(party,/без разброса/i)
    assert.match(party,/лист.*без знания карты/i)
    assert.doesNotMatch(enemy,/знает позиции/i)
    const previous=app.renders
    const output={},label={querySelector:()=>output}
    const move=value=>listeners.input({target:new HTMLInputElement({type:"range",value:String(value),
        dataset:{option:"enemyTacticalIntelligence"},closest:()=>label}),type:"input"})
    move(0)
    assert.match(label.title,/танк/)
    move(1)
    assert.match(label.title,/добива/)
    move(5)
    assert.match(label.title,/56% раундов.*защитник/)
    assert.doesNotMatch(label.title,/за укрытие/)
    move(10)
    assert.match(label.title,/знает позиции.*лист/i)
    assert.doesNotMatch(label.title,/% раундов/)
    move(9)
    assert.match(label.title,/Планирование 82%/)
    assert.equal(output.textContent,"9/10")
    assert.equal(app.renders,previous)
    change("useTacticalVariance",false)
    assert.match(hints()[0],/без разброса/i)
    assert.doesNotMatch(hints()[0],/±/)
    assert.doesNotMatch(hints()[0],/% раундов/)
    move(4)
    assert.match(label.title,/ближн.*защитник/)
    assert.doesNotMatch(label.title,/% раундов/)
    assert.equal(app.simOptions.partyTacticalIntelligence,10)
})

test("real 9/10 replays change a spell target or spell before any divergent roll and verify the later cast",
    {skip:!existsSync(packDirectory)},async()=>{
    const {exerciseMedium,mediumPreset}=await import("../tools/combat-medium.mjs")
    for(const [label,team,actor,round,names] of [
        ["lich/2/dark","enemy","npc0-0",4,["Fireball","Disintegrate"]],
        ["archmage/1/door","party","sorcerer-0",2,["Scorching Ray","Fire Bolt"]]
    ]) {
        const app=panel()
        await app._renderHTML()
        const [row]=await exerciseMedium({profile:"window",filter:label,trial:true,weaponKit:"starting",inspect:(r,_p,s)=>{
            const example=mediumPreset(r,s)
            Object.assign(example.options,{iterations:2,useTacticalVariance:false})
            app.jsonBuffer=JSON.stringify(example)
        }})
        assert.deepEqual(row.issues,[])
        await click("import-json")
        const run=async value=>{
            const target=new HTMLInputElement({type:"range",value:String(value),dataset:{option:team+"TacticalIntelligence"},
                closest:()=>({querySelector:()=>null})})
            listeners.input({target,type:"input"})
            await click("start-simulation")
            assert.equal(app.summary.completed,2)
            const replay=app.controller.replay(1)
            const e=replay.events.find(t=>t.type==="action" && t.actorId===actor && t.round===round)
            assert.ok(e,label)
            return {e,events:replay.events,seed:app.controller.seed}
        }
        const a=await run(9),b=await run(10)
        assert.equal(a.seed,b.seed)
        assert.deepEqual([a.e.name,b.e.name],names)
        if(team==="party") {
            const prefix=a.events.indexOf(a.e)
            assert.ok(prefix>0)
            assert.deepEqual(a.events.slice(0,prefix),b.events.slice(0,prefix))
            assert.ok(a.e.slot>0 && !b.e.slot)
        } else {
            // The sheet now changes the lich's very first ray, before round four.
            const first=r=>r.events.find(e=>e.type==="action" && e.actorId===actor)
            const prefix=a.events.indexOf(first(a))
            assert.ok(prefix>0)
            assert.deepEqual(a.events.slice(0,prefix),b.events.slice(0,prefix))
            assert.equal(b.events.indexOf(first(b)),prefix)
            assert.deepEqual([a,b].map(r=>[first(r).round,first(r).name,first(r).targetId]),
                [[1,"Ray of Frost","monk-0"],[1,"Ray of Frost","warlock-0"]])
            assert.equal(b.e.slot,6)
            assert.equal(b.e.targetId,"paladin-0")
            assert.ok(b.events.some(e=>e.type==="damage" && e.round===round && e.actorId===actor &&
                e.targetId===b.e.targetId && e.amount>0))
        }
    }
})

test("a locked route, no contact and a mixed series explain their denominators without a fake risk score",async()=>{
    const {captureScene}=await import("../scripts/scene/scene.mjs")
    const make=(id,x,team,start=true)=>new CombatantModel({id,team,name:id,position:{x,y:1,levelId:"",elevation:0},
        maxHP:21,start,actions:[{name:"Hit",type:"damage",range:5,damageFormula:"30"}]})
    const scene=captureScene({id:"locked",width:800,height:400,grid:{type:1,size:100,distance:5,units:"ft"},
        walls:[{id:"gate",c:[300,0,300,400],move:1,sight:1,sound:1,light:1,door:1,ds:2}],
        environment:{globalLight:{enabled:true,bright:true}}})
    const actor=make("hero",1,"party"),foe=make("guard",5,"enemy")
    const app=new App({combatants:[actor,foe],options:{seed:"locked",iterations:3,maxRounds:3,showDebugRun:true}})
    app.scene=scene
    app.tools.workerCount=0
    await app._renderHTML()
    await click("start-simulation")
    assert.equal(app.summary.timeouts,3)
    assert.match(app.renderContent(),/Без победителя/)
    assert.doesNotMatch(app.renderResults(),/Умеренно|риск \d|нестабильность \d/)
    assert.match(app.renderResults(),/Победитель определён в 0 из 3/)
    assert.match(app.tools.results(),/data-kind="loss"\s+disabled/)
    const timed=app.controller.replay(0)
    assert.match(app.tools.results(),/data-kind="timeout"/)
    assert.equal(app.summary.resolvedInThreeOrFour,0)
    assert.match(app.renderResults(),/Победа за 3–4 раунда[\s\S]{0,90}0 \/ 3/)
    let opened
    app.openBattleReplayWindow=()=>{opened=app.replayData()}
    app.tools.number=3
    await click("replay-run",{kind:"timeout"})
    assert.equal(app.tools.number,1)
    assert.deepEqual(opened.events,timed.events)
    assert.ok(opened.events.some(e=>e.type==="finish" && e.winner==="timeout"))
    assert.match(app.tools.results(),/Бой № 1.*без урона подряд — 3/)
    app.tools.number=2
    assert.match(app.tools.results(),/Бой № 1/)
    assert.doesNotMatch(app.renderResults(),/Дольше 10 раундов/)
    foe.start=false
    await click("start-simulation")
    assert.equal(app.summary.noContact,3)
    assert.equal(app.summary.timeouts,0)
    assert.equal(app.summary.danger.label,"Нет контакта")
    assert.doesNotMatch(app.renderResults(),/риск \d|нестабильность \d/)
    assert.doesNotMatch(app.tools.results(),/data-kind="timeout"|без урона подряд/)
    assert.throws(()=>app.controller.replayIndex("timeout"))
    const empty=app.controller.replay(0)
    const sim=new EncounterSimulator({combatants:[actor,make("guard",2,"enemy")],options:app.simOptions})
    const resolved=sim.runOnce(0)
    assert.ok(["party","enemy"].includes(resolved.winner))
    app.summary=sim.aggregateResults([empty,timed,resolved])
    const partial=app.renderResults()
    assert.match(partial,/Победитель определён в 1 из 3/)
    assert.match(partial,/Предварительно/)
    assert.match(partial,/всех 3 прогонов/)
    app.summary=sim.runMany({iterations:100})
    assert.match(app.renderResults(),/риск \d/)
    assert.doesNotMatch(app.renderResults(),/Предварительно|Победитель определён в 0 из/)
})

test("scene limitations and missing monster actions are visible before any dice are rolled",{skip:!existsSync(packDirectory)},async()=>{
    const {captureScene}=await import("../scripts/scene/scene.mjs")
    const app=panel()
    const gorgon=await monster("Gorgon"),shrieker=await monster("Shrieker"),spider=await monster("Phase Spider")
    app.combatants=[app.combatants[0],gorgon,shrieker,{...spider,excluded:true}]
    app.scene=captureScene({id:"bedroom",width:700,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        walls:[{id:"w",c:[300,0,300,500],flags:{"wall-height":{bottom:0,top:5}}}],
        regions:[{id:"trap",name:"<Trap>",shapes:[{type:"rectangle",x:0,y:0,width:500,height:500}],
            behaviors:[{type:"executeMacro",system:{}}]}]})
    const text=app.tools.render()
    assert.match(text,/Gorgon · Petrifying Breath — нет отдельного действия/)
    assert.match(text,/Shrieker · Shriek — нет отдельного действия/)
    assert.match(text,/Базовая атака/)
    assert.doesNotMatch(text,/Ethereal Jaunt|<Trap>/)
    assert.match(text,/Вертикальные ограничения/)
    assert.match(text,/&lt;Trap&gt;.*executeMacro/)
    assert.equal(app.summary,null)
    assert.equal(gorgon.actions.some(a=>a.name==="Petrifying Breath" && a.executable),false)
    const preset=app.buildPreset()
    app.loadPreset(JSON.stringify(preset))
    assert.match(app.tools.render(),/Gorgon · Petrifying Breath — нет отдельного действия/)
    const battle=new EncounterSimulator({combatants:[app.combatants[0],gorgon],options:{seed:"warnings",maxRounds:1}})
    assert.ok(battle.runOnce().warnings.some(w=>w.includes("Petrifying Breath")))
})

test("mutual elimination cannot be mistaken for a round limit, even on the last round",async()=>{
    const {frameLabel}=await import("../scripts/combat/replay-labels.mjs")
    const {validResult,expectedParticipants}=await import("../scripts/combat/run-result.mjs")
    for (const maxRounds of [10,1]) {
        const blast={name:"Burst",type:"damage",range:5,areaSize:20,isAoE:true,aoeShape:"sphere",targetCount:10,
            tags:["aoe"],damageFormula:"30"}
        const combatants=["party","enemy"].map((team,x)=>new CombatantModel({id:team,team,name:team,
            maxHP:5,speed:0,initiativeBonus:12-x*10,position:{x,y:0},actions:x?[]:[blast]}))
        const options={iterations:2,maxRounds,useDeathSaves:true,useInitiative:false,seed:"mutual",showDebugRun:true}
        const app=new App({combatants,options})
        app.tools.workerCount=0
        await app._renderHTML()
        await click("start-simulation")
        const run=app.controller.replay(0)
        assert.equal(run.rounds,1)
        assert.ok(run.party[0].dead && run.enemies[0].dead)
        assert.equal(run.winner,"timeout")
        assert.equal(run.timeout,true)
        assert.equal(run.winnerReason,"bothSidesOut")
        const sim=new EncounterSimulator({combatants,options})
        assert.ok(validResult(run,maxRounds,expectedParticipants(sim)))
        assert.match(frameLabel(run.events.at(-1)),/Обе стороны выбыли/)
        assert.equal(app.summary.timeouts,2)
        assert.equal(app.summary.bothSidesOut,2)
        assert.equal(app.summary.roundLimits,0)
        assert.equal(app.summary.roundLimitRate,0)
        assert.match(app.renderResults(),/Обе стороны выбыли/)
        assert.doesNotMatch(app.renderResults(),/достигнут лимит|Лимит раундов остановил|data-kind="timeout"/i)
        assert.throws(()=>app.controller.replayIndex("timeout"))
        const stats=sim.createStats(3)
        stats.add(run,0)
        stats.add({...run,winnerReason:"timeout"},1)
        stats.add({...run,timeout:false,winner:"party",winnerReason:"enemiesEliminated"},2)
        const summary=stats.summary()
        assert.equal(stats.timeout,1)
        assert.equal(summary.bothSidesOut,1)
        assert.equal(summary.roundLimits,1)
        assert.equal(summary.timeouts,2)
        assert.ok(Math.abs(summary.roundLimitRate-100/3)<.01)
    }
})

test("limit replay reports the last effective round of both sides without treating immunity as damage",
    {skip:!existsSync(packDirectory)},async t=>{
    const {exerciseMedium,mediumPreset}=await import("../tools/combat-medium.mjs")
    const app=panel()
    await app._renderHTML()
    const [row]=await exerciseMedium({profile:"window",filter:"lich/0/open",trial:true,weaponKit:"starting",inspect:(r,_p,s)=>{
        app.jsonBuffer=JSON.stringify(mediumPreset(r,s))
    }})
    assert.deepEqual(row.issues,[])
    await click("import-json")
    change("iterations",1)
    change("enemyTacticalIntelligence",8,"range")
    change("partyTacticalIntelligence",8,"range")
    change("showDebugRun",false)
    app.openBattleReplayWindow=()=>{}
    change("maxRounds",10)
    await click("start-simulation")
    assert.equal(app.summary.roundLimits,1)
    await click("replay-run",{kind:"timeout"})
    assert.match(app.tools.results(),/раундов с уроном — 10 из 10.*Группа.*по врагам.*раунд 2 .*иммунитет.*38.*Враги.*по группе.*раунд 10/)
    change("maxRounds",30)
    assert.doesNotMatch(app.tools.results(),/иммунитет.*38/)
    await click("start-simulation")
    assert.equal(app.summary.roundLimits,0)
    assert.equal(app.summary.enemyWins,1)

    // Pin the historical 30-round replay as well. The cleric passes once on
    // Spiritual Weapon and casts Bless, as in the original encounter.
    const choose=EncounterSimulator.prototype.chooseAction
    let passes=0
    t.mock.method(EncounterSimulator.prototype,"chooseAction",function(state,actor,opts) {
        const choice=choose.call(this,state,actor,opts)
        if(state.round===2 && actor.baseId==="cleric" && opts?.phase==="preAction" &&
            choice?.srd?.key==="spiritual-weapon") {passes++;return null}
        if(state.round===2 && actor.baseId==="cleric" && opts?.slot==="action" && !opts.immediate){
            assert.equal(choice?.srd?.key,"fire-storm")
            const bless=actor.actions.find(a=>a.srd?.key==="bless")
            assert.ok(this.isActionAvailable(bless,state.options,actor) && this.canActionAffectAnyTarget(state,actor,bless))
            return bless
        }
        return choice
    })
    await click("start-simulation")
    assert.equal(passes,1)
    assert.equal(app.summary.roundLimits,1)
    await click("replay-run",{kind:"timeout"})
    assert.equal(passes,2)
    assert.match(app.tools.results(),/раундов с уроном — 28 из 30.*Группа.*по врагам.*раунд 1 .*иммунитет.*88.*Враги.*по группе.*раунд 30/)
    change("maxRounds",10)
    assert.doesNotMatch(app.tools.results(),/иммунитет.*88/)
})

test("the published 5 vs 5 snapshots produce the same party, results and replays through the panel as in the measurements",async()=>{
    const {readFileSync}=await import("node:fs")
    const {readFive}=await import("../tools/combat-five.mjs")
    const app=panel()
    await app._renderHTML()
    for(const key of ["open","goblins","control"]){
        const raw=readFileSync(new URL("../docs/combat-five/"+key+".json",import.meta.url),"utf8")
        const p=readFive(raw)
        app.jsonBuffer=raw
        await click("import-json")
        assert.equal(app.scene?.tokens.length,10)
        assert.equal(app.scene.walls.length,key==="goblins"?5:0)
        assert.equal(app.combatants.filter(t=>t.hero).length,5)
        assert.equal(app.simOptions.partyTacticalIntelligence,5)
        assert.equal(app.simOptions.enemyTacticalIntelligence,5)
        assert.equal(app.simOptions.seed,p.options.seed)
        assert.equal(Number(app.tools.workerCount),0)
        change("iterations",2)
        for(let level=0;level<=10;level++){
            const target=new HTMLInputElement({type:"range",value:String(level),
                dataset:{option:"enemyTacticalIntelligence"},closest:()=>({querySelector:()=>null})})
            listeners.input({target,type:"input"})
            assert.equal(app.simOptions.enemyTacticalIntelligence,level)
            assert.equal(app.simOptions.partyTacticalIntelligence,5)
            const before=JSON.stringify(app.buildPreset())
            const sim=new EncounterSimulator({...p,options:{...p.options,enemyTacticalIntelligence:level}})
            await click("start-simulation")
            assert.equal(app.summary?.completed,2)
            let wins=0
            for(let i=0;i<2;i++){
                const expected=sim.runOnce(i)
                const replay=app.controller.replay(i)
                assert.equal(replay.winner,expected.winner)
                assert.equal(replay.rounds,expected.rounds)
                assert.deepEqual(replay.party,expected.party)
                assert.deepEqual(replay.enemies,expected.enemies)
                wins+=Number(expected.winner==="enemy")
            }
            assert.equal(app.summary.enemyWins,wins)
            assert.equal(JSON.stringify(app.buildPreset()),before)
        }
    }
})

test("party intelligence alone controls the imported ability pair and replays every slider position",async()=>{
    const {readFileSync}=await import("node:fs")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {makeVariant}=await import("../tools/party-progression.mjs")
    const raw=JSON.parse(readFileSync(new URL("../docs/combat-five/goblins.json",import.meta.url)))
    const app=panel()
    await app._renderHTML()
    const choices=new Set()
    for(const without of [null,{id:"wizard",key:"magic-missile"}]){
        app.jsonBuffer=JSON.stringify(makeVariant(raw,5,without))
        await click("import-json")
        const p=readPreset(app.jsonBuffer,true)
        change("iterations",1)
        for(let iq=0;iq<=10;iq++){
            const target=new HTMLInputElement({type:"range",value:String(iq),
                dataset:{option:"partyTacticalIntelligence"},closest:()=>({querySelector:()=>null})})
            listeners.input({target,type:"input"})
            assert.equal(app.simOptions.partyTacticalIntelligence,iq)
            assert.equal(app.simOptions.enemyTacticalIntelligence,5)
            const before=JSON.stringify(app.buildPreset())
            const expected=new EncounterSimulator({...p,options:{...p.options,partyTacticalIntelligence:iq}}).runOnce(0)
            await click("start-simulation")
            assert.equal(app.summary?.completed,1)
            const replay=app.controller.replay(0)
            assert.equal(replay.winner,expected.winner)
            assert.equal(replay.rounds,expected.rounds)
            assert.deepEqual(replay.party,expected.party)
            assert.deepEqual(replay.enemies,expected.enemies)
            assert.equal(JSON.stringify(app.buildPreset()),before)
            const casts=replay.party.find(a=>a.baseId==="wizard").actionUses["Magic Missile"]??0
            if(without)assert.equal(casts,0)
            else {
                // At 1 the rogue now opens with the first available ranged
                // attack on the sheet. The wizard pays once per round.
                assert.equal(casts,iq===1?2:1)
                if(iq===1){
                    assert.equal(replay.rounds,2)
                    assert.equal(replay.party.find(a=>a.baseId==="wizard").resourceUses["Ячейка 1 ур."],2)
                    assert.ok(replay.party.find(a=>a.baseId==="rogue").actionUses.Shortbow>0)
                }
                choices.add(JSON.stringify(replay.party.find(a=>a.baseId==="wizard").actionUses))
            }
        }
    }
    assert.ok(choices.size>1)
})
