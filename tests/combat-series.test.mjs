import test from "node:test"
import assert from "node:assert/strict"
import { Worker } from "node:worker_threads"
import { EncounterSimulator,selectBestPartyDebugResult,CombatActionModel } from "../scripts/combat-simulator.mjs"
import { SeriesController } from "../scripts/combat/series.mjs"
import { captureScene } from "../scripts/scene/scene.mjs"
const options={seed:"battle",useDeathSaves:true,showDebugRun:true,maxRounds:6}
const actors=["party","enemy"].map((team,i)=>({team,id:team,name:team,position:{x:i+1,y:2},maxHP:12,AC:14,
    actions:[{type:"attack",name:"Sword",range:5,attackBonus:4,damageFormula:"1d8+3",tags:["melee"]}]}))
const scene=captureScene({id:"test",width:800,height:500,grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:true}}})
const simulator=new EncounterSimulator({combatants:actors,options,scene})
const rows=Array.from({length:30},(_,i)=>simulator.runOnce(i))
const expected=simulator.aggregateResults(rows,30)
assert.deepEqual([expected.partyWins,expected.enemyWins,expected.timeouts,expected.tpk,expected.medianRounds],[14,7,9,4,4.5])
test("a recovered hero can attack on the same turn, changing the deterministic outcome of two duels",()=>{
    for (const [index,round] of [[14,5],[15,2]]) {
        const {debugLog,winner}=rows[index]
        const at=debugLog.findIndex(line=>line.includes("nat20, returns to 1 HP"))
        assert.ok(at>=0)
        assert.ok(debugLog[at+1].startsWith(`Раунд ${round}: [attack] party`))
        assert.equal(winner,"timeout")
    }
})
test("incremental results and arbitrary replays equal all 30 original runs, with no log retained per result", async()=>{
    const controller=new SeriesController({simulator,iterations:30,workerCount:0})
    const {summary}=await controller.start()
    assert.deepEqual(summary,expected)
    assert.deepEqual(controller.replay("best"),selectBestPartyDebugResult(rows))
    for (const i of [0,3,29]) assert.deepEqual(controller.replay(i),rows[i])
    assert.equal(controller.replay("loss").winner,"enemy")
    assert.ok(controller.replay("typical"))
    assert.equal(controller.results,undefined)
    assert.throws(()=>controller.replay(30))
})
function fakeWorkers(fail=false) {
    const workers=[]
    const factory=()=>{
        const worker={terminate(){this.stopped=true}, postMessage(message){
            if(message.type==="init") this.sim=new EncounterSimulator(message.input)
            else {
                const {series,index,end}=message
                setTimeout(()=>{
                    for(let i=index;i<end;i++){
                        const data={series,index:i,type:"result",result:this.sim.runOnce(i)}
                        this.onmessage?.({data:{...data,series:"old"}})
                        this.onmessage?.({data})
                        this.onmessage?.({data})
                        if (fail && !this.failed) { this.failed=true; this.onerror?.({message:"failed"});break }
                    }
                },index===0?18:0)
            }
        }}
        workers.push(worker)
        return worker
    }
    return {factory,workers}
}
test("out-of-order ranges, duplicate messages, stale series and partial failures only count once",async()=>{
    for (const fail of [false,true]) {
        const {factory,workers}=fakeWorkers(fail)
        const progress=[]
        const controller=new SeriesController({simulator,iterations:30,workerFactory:factory,workerCount:3,chunkSize:3,onProgress:p=>progress.push(p.completed)})
        const outcome=await controller.start()
        assert.deepEqual(outcome.summary,expected)
        assert.equal(outcome.completed,30)
        assert.equal(outcome.fallback,fail)
        assert.ok(workers.length>1 && workers.every(w=>w.stopped))
        assert.deepEqual(progress,progress.slice().sort((a,b)=>a-b))
        assert.deepEqual(controller.replay("best"),selectBestPartyDebugResult(rows))
    }
})
test("cancellation terminates workers and ignores queued answers",async()=>{
    const {factory,workers}=fakeWorkers()
    const controller=new SeriesController({simulator,iterations:30,workerFactory:factory,workerCount:2})
    const first=controller.start()
    controller.cancel()
    assert.equal((await first).cancelled,true)
    assert.ok(workers.every(w=>w.stopped))
    await new Promise(resolve=>setTimeout(resolve,35))
    assert.equal(controller.completed,0)
})
function isolatedWorker(url) {
    const worker=new Worker(new URL("./fixtures/combat-node-worker.mjs",import.meta.url),{workerData:url.href})
    worker.on("message", data=>worker.onmessage?.({data}))
    worker.on("error", e=>worker.onerror?.(e))
    return worker
}
test("one real isolated module worker matches the same snapshot and global indices",async()=>{
    const controller=new SeriesController({simulator,iterations:30,workerFactory:isolatedWorker,workerCount:1})
    const outcome=await controller.start()
    assert.equal(outcome.fallback,false)
    assert.deepEqual(outcome.summary,expected)
    assert.deepEqual(controller.replay(1),rows[1])
})
test("100000 short results only accumulate bounded counters",()=>{
    const controller=new SeriesController({simulator,iterations:100000,workerCount:0})
    for(let i=0;i<100000;i++) controller.stats.add(rows[i%rows.length],i)
    assert.ok(JSON.stringify(controller.stats.summary()).length<12000)
    assert.equal(controller.stats.summary().completed,100000)
})
test("individual battles can be suspended at a turn boundary without changing the result",()=>{
 const steps=simulator.steps(3)
 let step=steps.next(),turns=0
 while(!step.done){turns++;step=steps.next()}
 assert.ok(turns)
 assert.deepEqual(step.value,rows[3])
})

function testWorker() {
    return {postMessage(m){if(m.type==="init")this.input=m.input;else this.request=m},
        reply(result,index=this.request.index){this.onmessage?.({data:{type:"result",series:this.request.series,index,result}})},
        terminate(){this.stopped=true}}
}
test("a malformed partial worker result never increments counters and local recovery runs only the missing indices",async()=>{
    for (const corrupt of [r=>{delete r.party},r=>r.enemies.push(null),r=>{delete r.party[0].resourceUses},
        r=>r.party[0].currentHP=NaN,r=>r.party[0].initialHP=999,r=>{delete r.party[0].initialHP},r=>r.party[0].resourcesUsed="0",r=>r.party[0].actionUses.bad=Infinity,
        r=>r.warnings=[{}],r=>r.roundStats=[null],r=>r.winner="invalid",r=>r.rounds=-1]) {
        const worker=testWorker()
        const c=new SeriesController({simulator,iterations:3,workerCount:1,workerFactory:()=>worker,chunkSize:3})
        const runs=[],steps=c.simulator.steps.bind(c.simulator)
        c.simulator.steps=(i,...args)=>{runs.push(i);return steps(i,...args)}
        const pending=c.start()
        worker.reply(rows[0],0)
        const result=structuredClone(rows[1])
        corrupt(result)
        worker.reply(result,1)
        const counted=c.completed
        if(!c.fallback) c.cancel()
        const done=await pending
        assert.equal(counted,1)
        assert.ok(done.fallback)
        assert.deepEqual(runs,[1,2])
        assert.deepEqual(done.summary,simulator.aggregateResults(rows.slice(0,3),3))
        assert.equal(c.received.reduce((n,b)=>n+b,0),3)
        assert.ok(worker.stopped)
    }
})
test("a damaged single-result series recovers once and any internal aggregation exception terminates explicitly",async()=>{
    for(const internal of [false,true]) {
        const worker=testWorker()
        const c=new SeriesController({simulator,iterations:1,workerCount:1,workerFactory:()=>worker})
        if(internal) c.stats.add=()=>{c.stats.totals.completed++;throw Error("bad aggregator")}
        const pending=c.start()
        const stop=setTimeout(()=>c.cancel(),500)
        try {
            worker.reply(internal?rows[0]:{winner:"party",rounds:1})
            if(internal) {
                await assert.rejects(pending,/bad aggregator/)
                assert.equal(c.fallback,false)
            } else {
                const done=await pending
                assert.equal(done.completed,1)
                assert.equal(done.cancelled,false)
                assert.equal(done.fallback,true)
                assert.deepEqual(done.summary,simulator.aggregateResults(rows.slice(0,1),1))
            }
            assert.ok(worker.stopped)
        } finally {clearTimeout(stop)}
    }
})
test("lightweight progress avoids building rankings, full progress remains compatible",async()=>{
    for(const progressSummary of [false,true]) {
        const progress=[]
        const c=new SeriesController({simulator,iterations:4,workerCount:0,progressSummary,
            onProgress:p=>{progress.push(p);c.lastUpdate=-Infinity}})
        let summaries=0
        const summarize=c.stats.summary.bind(c.stats)
        c.stats.summary=()=>{summaries++;return summarize()}
        const done=await c.start()
        assert.deepEqual(progress.map(p=>p.percent),[25,50,75,100])
        assert.equal(summaries,progressSummary?4:1)
        assert.ok(progress.every(p=>progressSummary?p.summary.completed===p.completed:!p.summary))
        assert.deepEqual(done.summary,c.progress().summary)
    }
})
test("cancellable replay uses a single worker, keeps the series intact, and ignores late answers",async()=>{
    const workers=[]
    const c=new SeriesController({simulator,iterations:1,workerCount:1,workerFactory:()=>{
        const w=testWorker();workers.push(w);return w
    }})
    const ready=c.start()
    workers[0].reply(rows[0])
    const outcome=await ready
    const first=c.replayAsync("best")
    const stale=workers[1].onmessage
    const next=c.replayAsync(0)
    assert.equal(await first,null)
    assert.ok(workers[1].stopped)
    assert.equal(workers[2].input.options.showDebugRun,true)
    stale({data:{type:"result",series:workers[1].request.series,index:0,result:rows[1]}})
    workers[2].reply(rows[0])
    assert.deepEqual(await next,rows[0])
    assert.ok(workers[2].stopped)
    const fallback=c.replayAsync(0)
    workers[3].onerror({message:"unavailable"})
    assert.deepEqual(await fallback,rows[0])
    const last=c.replayAsync(0)
    c.cancel()
    assert.equal(await last,null)
    assert.ok(workers.every(w=>w.stopped))
    assert.equal(c.cancelled,false)
    assert.deepEqual(c.progress().summary,outcome.summary)
})
test("local replay yields before starting, is cancellable and reproduces recorded debug events",async()=>{
    const c=new SeriesController({simulator,iterations:2,workerCount:0})
    await c.start()
    const abort=c.replayAsync(1)
    c.cancel()
    assert.equal(await abort,null)
    assert.deepEqual(await c.replayAsync(1),rows[1])
    await assert.rejects(c.replayAsync(2),RangeError)
})

test("debug frames share stable snapshot rows while tracking health, dimensions, position, light and door changes",()=>{
    const source=new EncounterSimulator({combatants:actors,options,scene})
    const {party,enemies}=source.runOnce(0)
    const list=[...party,...enemies], target=list[1]
    let light="bright"
    const world={doors:new Map([["door",false]]),extinguished:new Set(),illumination:()=>light}
    const state={round:1,options,world,combatants:list}
    for(let i=0;i<40;i++) source.emit(state,"pause",null)
    const first=state.events[0]
    assert.equal(new Set(state.events.flatMap(e=>e.tokens)).size,2)
    assert.equal(new Set(state.events.map(e=>e.doors)).size,1)
    const oldPos=target.position.x, oldWidth=target.size.width
    target.currentHP++
    target.size.width++
    target.position.x++
    source.emit(state,"change",null)
    const changed=state.events.at(-1)
    assert.equal(changed.tokens[0],first.tokens[0])
    assert.notEqual(changed.tokens[1],first.tokens[1])
    assert.equal(first.tokens[1].size.width,oldWidth)
    assert.equal(first.tokens[1].position.x,oldPos)
    world.doors.set("door",true)
    world.extinguished.add("candle")
    light="dim"
    source.emit(state,"door",null)
    assert.equal(first.doors.door,false)
    assert.deepEqual(first.extinguished,[])
    assert.equal(state.events.at(-1).doors.door,true)
    assert.equal(state.events.at(-1).tokens[1].illumination,"dim")
})

test("summons reproduce by global index across local replay, reversed batches and recovery with no source mutations",async()=>{
    const {prepare}=await import("./srd/summon-fixture.mjs")
    const {expectedParticipants,validResult}=await import("../scripts/combat/run-result.mjs")
    for (const [key,slot] of [["conjure-animals",3],["conjure-woodland-beings",4]]) {
        const c=prepare(key,{slot,scene:{x:9}})
        c.actor.initiativeBonus=24
        c.actor.saveBonuses.con=18
        c.target.maxHP=c.target.currentHP=170
        const sim=new EncounterSimulator({combatants:[c.actor,c.target],scene:c.state.scene,
            options:{seed:"round-trip",maxRounds:3,useInitiative:false,showDebugRun:true}})
        const before=JSON.stringify({actors:sim.combatants,scene:sim.scene})
        const rows=Array.from({length:6},(_,i)=>sim.runOnce(i))
        const inputs=expectedParticipants(sim)
        assert.ok(rows.every(r=>validResult(r,3,inputs)))
        assert.ok(rows.every(r=>r.summons?.length && r.party.length===1))
        assert.ok(rows.some(r=>r.summons.some(t=>t.damageDealt>0 && t.turns>0)))
        const profiles=new Set(rows.map(r=>r.summons[0].summonProfile))
        assert.ok(profiles.size>=2)
        const stats=sim.createStats(6)
        for (let i=5;i>=0;--i) stats.add(rows[i],i)
        const summary=sim.aggregateResults(rows,6)
        assert.deepEqual(stats.summary(),summary)
        assert.equal(summary.summonStats.reduce((n,g)=>n+g.count,0),rows.reduce((n,r)=>n+r.summons.length,0))
        assert.equal(summary.summonStats.reduce((n,g)=>n+g.damageDealt,0),rows.flatMap(r=>r.summons).reduce((n,r)=>n+r.damageDealt,0))
        assert.equal(summary.partyStats.length,1)
        const {factory}=fakeWorkers(true)
        const controller=new SeriesController({simulator:sim,iterations:6,workerFactory:factory,workerCount:1,chunkSize:3})
        const out=await controller.start()
        assert.ok(out.fallback)
        assert.deepEqual(out.summary,summary)
        assert.deepEqual(controller.replay(3),rows[3])
        const isolated=new SeriesController({simulator:sim,iterations:6,workerFactory:isolatedWorker,workerCount:1,chunkSize:3})
        const completed=await isolated.start()
        assert.equal(completed.fallback,false)
        assert.deepEqual(completed.summary,summary)
        assert.deepEqual(isolated.replay(3),rows[3])
        assert.equal(JSON.stringify({actors:sim.combatants,scene:sim.scene}),before)
    }
})

test("group forms preserve scene, individual choices and one turn per round across replays",async()=>{
    const {verticalScene}=await import("./srd/vertical-scene.mjs")
    const {fighter}=await import("./srd/duel.mjs")
    const {expectedParticipants,validResult}=await import("../scripts/combat/run-result.mjs")
    for (const key of ["giant-insect","animal-shapes"]) {
        const creatures=[0,1].map(n=>{
            const t=fighter("ally"+n,"party",[],{position:{x:4+n*2,y:3,elevation:0,levelId:"base"},currentHP:1})
            Object.assign(t.srd,{kind:"beast",species:"spider"})
            return t
        })
        const c=verticalScene([key],{x:9,extra:creatures})
        c.actor.initiativeBonus=20
        c.actor.saveBonuses.con=14
        c.target.maxHP=c.target.currentHP=240
        if(key==="animal-shapes") c.action.srd.formProfiles={ally0:"giant-scorpion",ally1:"giant-owl"}
        const sim=new EncounterSimulator({combatants:c.state.combatants,scene:c.state.scene,
            options:{seed:"giants",maxRounds:3,useInitiative:false,showDebugRun:true}})
        const before=JSON.stringify({actors:sim.combatants,scene:sim.scene})
        const inputs=expectedParticipants(sim)
        const rows=Array.from({length:4},(_,i)=>sim.runOnce(i))
        for (const row of rows) {
            assert.ok(validResult(row,3,inputs),key)
            assert.equal(row.events.filter(e=>e.type==="transform").length,2)
            assert.equal(row.party.length,3)
            assert.ok(row.party.every(t=>t.turns===3))
            assert.equal(row.summons?.length??0,0)
            const order=row.events.filter(e=>e.type==="turn").map(e=>e.actorId)
            assert.equal(order.length,12)
            if (key==="giant-insect") assert.deepEqual(order.slice(0,4),["caster-0","ally0-0","ally1-0","enemy-0"])
            else assert.equal(new Set(row.events.filter(e=>e.type==="transform").map(e=>e.form)).size,2)
        }
        const stats=sim.createStats(4)
        for(let i=3;i>=0;i--) stats.add(rows[i],i)
        const controller=new SeriesController({simulator:sim,iterations:4,workerFactory:isolatedWorker,workerCount:1,chunkSize:2})
        const completed=await controller.start()
        assert.equal(completed.fallback,false)
        assert.deepEqual(completed.summary,stats.summary())
        assert.deepEqual(controller.replay(2),rows[2])
        assert.equal(JSON.stringify({actors:sim.combatants,scene:sim.scene}),before)
    }
})

test("item tables and summoned warriors are identical on a single worker and on fallback at an arbitrary seed",async t=>{
    const {readPacks,packDirectory}=await import("./heroes/srd-fixture.mjs")
    const {existsSync}=await import("node:fs")
    if (!existsSync(packDirectory)) return t.skip("requires installed SRD items")
    const {FoundryActorAdapter}=await import("../scripts/foundry-actor-adapter.mjs")
    const {expectedParticipants,validResult}=await import("../scripts/combat/run-result.mjs")
    const {verticalScene}=await import("./srd/vertical-scene.mjs")
    const {items}=await readPacks(["items"])
    for(const key of ["bag-of-tricks-rust","elemental-gem-of-water","iron-horn-of-valhalla",
        "figurine-of-wondrous-power-golden-lions","figurine-of-wondrous-power-onyx-dog"]) {
        const c=verticalScene([],{x:9})
        const doc=structuredClone(items.find(i=>i.system.identifier===key))
        doc.id=doc._id
        doc._stats.compendiumSource="Compendium.dnd5e.items.Item."+doc.id
        const hero=FoundryActorAdapter.fromActor({id:"carrier",name:"Hero",type:"character",items:[doc],
            system:{attributes:{hp:{value:70,max:70}},traits:{weaponProf:{value:["mar"]}}}},
            {team:"party",source:{position:{...c.actor.position}}})
        hero.initiativeBonus=22
        c.target.actions=[]
        c.target.baseMaxHP=c.target.maxHP=c.target.currentHP=1000
        const sim=new EncounterSimulator({combatants:[hero,c.target],scene:c.state.scene,
            options:{seed:"wondrous",maxRounds:2,useInitiative:false,showDebugRun:true}})
        const before=JSON.stringify({hero,scene:sim.scene,doc})
        const rows=Array.from({length:3},(_,i)=>sim.runOnce(i))
        const summary=sim.aggregateResults(rows,3)
        assert.ok(rows.every(r=>r.summons?.length && validResult(r,2,expectedParticipants(sim))),key)
        if (key.startsWith("iron-")) assert.ok(rows.every(r=>r.summons.length>=10))
        if (key.startsWith("bag-")) assert.ok(rows.every(r=>r.summons.length===2))
        if (key.endsWith("-lions")) {
            assert.ok(rows.every(r=>r.summons.length===2 && r.summons.every(t=>t.summonSize===2 && t.summonProfile==="lion")))
            const expected=expectedParticipants(sim)
            const [one,two]=hero.actions.filter(a=>a.srd?.key===key)
            assert.equal(two.costs[0].cost,2)
            for (const fake of ["wrongFigure","wrongPrice","lost","actions","planned","single","copy"]) {
                const r=structuredClone(rows[0]), p=r.party[0]
                const ledger=p.summonLedger[0]
                if (fake==="wrongFigure") r.summons[0].summonProfile="griffon"
                if (fake==="wrongPrice") p.summonCosts["uses:"+doc.id]=1
                if (fake==="lost") r.summons.pop()
                if (fake==="actions") delete p.actionUses[two.name]
                if (fake==="planned") ledger.planned=1
                if (fake==="single") {
                    for(const t of r.summons) t.summonAction=one.id
                    ledger.actionId=one.id
                    p.actionUses[one.name]=1
                }
                if (fake==="copy") r.summons[0].summonAction="copy"
                assert.equal(validResult(r,2,expected),false,fake)
            }
        }
        const recovery=fakeWorkers(true)
        for(const factory of [recovery.factory,isolatedWorker]) {
            const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
            const out=await runner.start()
            assert.equal(out.fallback,factory===recovery.factory)
            assert.deepEqual(out.summary,summary)
            assert.deepEqual(runner.replay(1),rows[1])
        }
        assert.equal(JSON.stringify({hero,scene:sim.scene,doc}),before)
    }
})

test("a warded pack remains alive but absent in the summary, one-worker run and replay",async()=>{
    const {prepare}=await import("./srd/summon-fixture.mjs")
    const {expectedParticipants,validResult}=await import("../scripts/combat/run-result.mjs")
    const c=prepare("conjure-animals",{slot:3,count:4,profile:"wolf",scene:{x:9,enemy:["antimagic-field"]}})
    c.actor.initiativeBonus=24
    c.target.initiativeBonus=12
    c.actor.saveBonuses.con=18
    c.target.maxHP=c.target.currentHP=170
    const sim=new EncounterSimulator({combatants:[c.actor,c.target],scene:c.state.scene,
        options:{seed:"ward",maxRounds:3,useInitiative:false,showDebugRun:true}})
    const input=JSON.stringify({actors:sim.combatants,scene:sim.scene})
    const expected=expectedParticipants(sim)
    const rows=Array.from({length:3},(_,i)=>sim.runOnce(i))
    for (const r of rows) {
        assert.ok(validResult(r,3,expected))
        assert.equal(r.summons.length,4)
        assert.equal(r.events.filter(e=>e.type==="suppressSummon").length,4)
        assert.ok(r.summons.every(t=>t.suppressed && !t.engaged && !t.dead && t.survived && !t.banished &&
            t.turns===0 && !t.fellToZero && t.initialHP===t.currentHP))
    }
    for (const change of ["absent","engaged","banished","normal","unpaid","noSlot","noTotal","countered","wrongField","wrongSource","duplicate"]) {
        const r=structuredClone(rows[0])
        if (change==="absent") delete r.summons[0].suppressed
        if (change==="engaged") r.summons[0].engaged=true
        if (change==="banished") r.summons[0].banished=true
        if (change==="normal") r.party[0].suppressed=true
        const caster=r.enemies[0]
        if (change==="unpaid") caster.actionUses={}
        if (change==="noSlot") {
            caster.resourceUses={}
            caster.resourcesUsed=0
        }
        if (change==="noTotal") caster.resourcesUsed=0
        if (change==="countered") delete caster.summonLedger
        if (change==="wrongField") r.summons[0].suppressedBy="never-created"
        if (change==="wrongSource") caster.summonLedger[0].actionId="unrelated"
        if (change==="duplicate") caster.summonLedger.push({...caster.summonLedger[0]})
        assert.ok(!validResult(r,3,expected),change)
    }
    const summary=sim.aggregateResults(rows,3)
    assert.equal(summary.summonStats[0].suppressed,12)
    const worker=new SeriesController({simulator:sim,iterations:3,workerFactory:isolatedWorker,workerCount:1,chunkSize:2})
    const result=await worker.start()
    assert.ok(!result.fallback)
    assert.deepEqual(result.summary,summary)
    assert.deepEqual(worker.replay(1),rows[1])
    assert.equal(JSON.stringify({actors:sim.combatants,scene:sim.scene}),input)
})

test("armor keeps one damage type across run indices, worker calculation, fallback and replay",async()=>{
    const {fighter}=await import("./srd/duel.mjs")
    const armor={type:"equipment",name:"Опасный <тег>",id:"owned",_stats:{compendiumSource:"Compendium.dnd5e.items.Item.698gLyJ4JKVVMF53"},
        system:{type:{value:"light",baseItem:"padded"},identifier:"padded-armor-of-resistance",attunement:"required",equipped:true,attuned:true}}
    const hero=fighter("party","party",[armor],{AC:5})
    const ward=hero.srd.wards.resistanceArmor
    const foe={...actors[1],maxHP:250,position:{x:2,y:1},actions:[{...actors[1].actions[0],
        damageFormula:"11",damageType:ward.rolled,attackBonus:30}]}
    const sim=new EncounterSimulator({combatants:[hero,foe],options:{...options,maxRounds:1}})
    const rows=[0,1,2,3].map(i=>sim.runOnce(i))
    assert.ok(rows.some(r=>r.party[0].currentHP===115))
    assert.ok(rows.every(r=>r.party[0].currentHP>=115))
    const recovery=fakeWorkers(true)
    for (const factory of [isolatedWorker,recovery.factory]) {
        const runner=new SeriesController({simulator:sim,iterations:4,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,4))
        assert.deepEqual(runner.replay(3),rows[3])
    }
    assert.equal(ward.type,ward.rolled)
})

test("size choices and positions survive one worker, replay and fallback",async()=>{
    const {verticalScene,attack}=await import("./srd/vertical-scene.mjs")
    const c=verticalScene(["enlarge-reduce"],{x:4})
    c.action.srd.sizeMode="reduce"
    c.target.actions=[attack(5)]
    c.target.saveBonuses.con=-10
    const sim=new EncounterSimulator({scene:c.state.scene,combatants:[c.actor,c.target],options:{...options,maxRounds:2,useInitiative:false}})
    const initial=JSON.stringify(sim.combatants)
    const rows=[0,1,2].map(i=>sim.runOnce(i))
    assert.ok(rows.some(r=>r.party[0].actionUses[c.action.name]))
    const recovery=fakeWorkers(true)
    for (const factory of [isolatedWorker,recovery.factory]) {
        const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
        assert.deepEqual(runner.replay(2),rows[2])
    }
    assert.equal(JSON.stringify(sim.combatants),initial)
})

test("a glove reaction takes a single roll and survives worker transport, replay and fallback",async()=>{
    const {fighter}=await import("./srd/duel.mjs")
    const glove={type:"equipment",id:"owned",_stats:{compendiumSource:"Compendium.dnd5e.items.Item.otYAEwhsANKHZAmk"},
        system:{type:{value:"clothing"},equipped:true,attunement:"required",attuned:true,activities:{
            one:{_id:"dnd5eactivity000",type:"utility",activation:{type:"reaction",value:1},consumption:{targets:[]}}}}}
    const hero=fighter("party","party",[glove],{AC:5})
    const foe={...actors[1],maxHP:250,position:{x:5,y:1},actions:[{type:"attack",range:120,name:"Shot",
        tags:["weaponAttack","ranged","projectile"],damageFormula:"14",damageType:"piercing",attackBonus:30}]}
    const sim=new EncounterSimulator({combatants:[hero,foe],options:{...options,maxRounds:1}})
    const before=JSON.stringify(sim.combatants)
    const rows=[0,1,2,3].map(i=>sim.runOnce(i))
    const hits=rows.filter(r=>r.party[0].currentHP<120)
    assert.ok(hits.length>0)
    assert.ok(hits.every(r=>r.party[0].currentHP>=109 && r.party[0].currentHP<=118))
    const recovery=fakeWorkers(true)
    for (const factory of [isolatedWorker,recovery.factory]) {
        const runner=new SeriesController({simulator:sim,iterations:4,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,4))
        assert.deepEqual(runner.replay(2),rows[2])
    }
    assert.equal(JSON.stringify(sim.combatants),before)
})

test("archery bracers, a war wand and paid shots survive one worker, recovery and replay",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const data=await readPacks(["items","spells"])
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const gear=(key,pack="items")=>{
        const doc=structuredClone(data[pack].find(i=>i.system.identifier===key))
        doc.id=key
        doc._stats={compendiumSource:"Compendium.dnd5e."+pack+".Item."+doc._id}
        Object.assign(doc.system,{equipped:true,attuned:true,quantity:1,prepared:1,identified:true})
        return doc
    }
    const heroes=["archer","caster"].map((id,i)=>{
        const items=i ? [gear("wand-of-the-war-mage-3"),gear("fire-bolt","spells")] :
            [gear("longbow"),gear("arrow-1"),gear("bracers-of-archery")]
        const hero=imported({id,name:id,type:"character",items,system:{details:{level:5},traits:{weaponProf:{value:[]}},
            abilities:{int:{value:14,mod:2},dex:{value:14,mod:2}},attributes:{spellcasting:"int",prof:3,hp:{max:50,value:50}}}})
        hero.position.y+=i
        return hero
    })
    assert.equal(heroes[0].actions.find(a=>a.sourceId==="longbow").attackBonus,5)
    assert.equal(heroes[1].srd.warWands[0].bonus,3)
    const sim=new EncounterSimulator({combatants:[...heroes,{...actors[1],maxHP:250,position:{x:12,y:2}}],
        options:{...options,maxRounds:1,useInitiative:false}})
    const before=JSON.stringify(sim.combatants)
    const rows=[0,1,2,3].map(i=>sim.runOnce(i))
    assert.ok(rows.every(r=>r.party.find(a=>a.name==="archer").resourcesUsed===1))
    assert.ok(rows.every(r=>r.party.find(a=>a.name==="caster").actionUses["Fire Bolt"]))
    const recovery=fakeWorkers(true)
    for(const factory of [isolatedWorker,recovery.factory]){
        const runner=new SeriesController({simulator:sim,iterations:4,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,4))
        assert.deepEqual(runner.replay(1),rows[1])
    }
    assert.equal(JSON.stringify(sim.combatants),before)
})

test("a wounded caster keeps raw and prepared item results stable over worker and fallback replay",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const data=await readPacks(["items","spells"])
    const gear=(key,pack="items")=>{
        const g=structuredClone(data[pack].find(i=>i.system.identifier===key))
        g.id=key
        g._stats={compendiumSource:"Compendium.dnd5e."+pack+".Item."+g._id}
        Object.assign(g.system,{quantity:1,equipped:true,identified:true,attuned:true,prepared:1})
        return g
    }
    const items=[gear("headband-of-intellect"),gear("amulet-of-health"),gear("ioun-stone-of-agility"),
        gear("fire-bolt","spells"),{type:"class",system:{identifier:"wizard",levels:5}}]
    const doc={type:"character",id:"h",name:"Mage",items,system:{details:{level:5},
        abilities:{int:{value:14,mod:2},dex:{value:14,mod:2},con:{value:14,mod:2}},
        attributes:{spellcasting:"int",prof:3,spelldc:13,ac:{calc:"default"},hp:{value:20,max:30}}}}
    const hero=imported(doc)
    doc._source={system:structuredClone(doc.system)}
    doc.system.abilities={int:{value:19,mod:4},dex:{value:16,mod:3},con:{value:19,mod:4}}
    Object.assign(doc.system.attributes,{hp:{value:30,max:40},spelldc:15})
    const prepared=imported(doc)
    assert.deepEqual([hero.AC,hero.srd.spellDC,hero.currentHP,hero.maxHP],[13,15,30,40])
    const foe={...actors[1],maxHP:220,position:{x:7,y:2},actions:[{...actors[1].actions[0],id:"enemy-strike"}]}
    const make=user=>new EncounterSimulator({combatants:[user,foe],
        options:{...options,maxRounds:3,useInitiative:false}})
    const sim=make(hero),reference=make(prepared)
    const before=JSON.stringify(sim.combatants)
    const rows=[0,1,2,3].map(i=>sim.runOnce(i))
    for(let i=0;i<4;i++)assert.deepEqual(reference.runOnce(i),rows[i])
    const recovery=fakeWorkers(true)
    for(const factory of [isolatedWorker,recovery.factory]){
        const runner=new SeriesController({simulator:sim,iterations:4,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,4))
        assert.deepEqual(runner.replay(2),rows[2])
    }
    assert.equal(JSON.stringify(sim.combatants),before)
})

test("Contagion replays the third save outcome, both chosen and automatic, in worker and fallback",async()=>{
    const {setup}=await import("./srd/duel.mjs")
    const {frameLabel}=await import("../scripts/combat/replay-labels.mjs")
    for(const [mode,save,name] of [[null,-10,"Гниение плоти"],["seizure",-10,"Припадок"],["mindfire",30,"выздоровление"]]){
        const {actor,target,action}=setup(["contagion"])
        target.saveBonuses.con=save
        target.AC=6
        if(mode)action.srd.disease=mode
        actor.spellSlots={5:{value:1,max:1}}
        const sim=new EncounterSimulator({combatants:[actor,target],options:{...options,seed:"sickness",maxRounds:5,useInitiative:false}})
        const before=JSON.stringify(sim.combatants)
        const rows=[0,1,2].map(i=>sim.runOnce(i))
        const labels=rows[0].events.filter(e=>e.name?.startsWith("Заражение —"))
        assert.equal(labels.length,1)
        assert.ok(frameLabel(labels[0]).includes(name))
        assert.equal(labels[0].round,3)
        const recovery=fakeWorkers(true)
        for(const factory of [isolatedWorker,recovery.factory]) {
            const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
            const out=await runner.start()
            assert.equal(out.fallback,factory===recovery.factory)
            assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
            assert.deepEqual(runner.replay(0),rows[0])
        }
        assert.equal(JSON.stringify(sim.combatants),before)
    }
})

test("movement items in a saved preset allow the same first-round melee attack in a worker after crossing a flooded thicket",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {items}=await readPacks(["items"])
    const gear=["boots-of-striding-and-springing","gloves-of-swimming-and-climbing","ring-of-free-action"].map(k=>{
        const d=structuredClone(items.find(i=>i.system.identifier===k))
        d.id=d._id
        d._stats.compendiumSource="Compendium.dnd5e.items.Item."+d.id
        Object.assign(d.system,{attuned:true,equipped:true,identified:true,quantity:1})
        return d
    })
    const scene=captureScene({id:"swim",width:1200,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},regions:[{id:"lake",shapes:[{type:"rectangle",x:0,y:0,width:1200,height:500}],
            flags:{"rebreya-gen":{water:{depth:50,surface:10}}},behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]}]})
    const duel=items=>{
        const pc=imported({type:"character",name:"A",id:"A",items,system:{attributes:{hp:{value:40,max:40},movement:{walk:25,units:"ft"}}}})
        const combatants=[{...pc,actions:actors[0].actions,position:{x:1,y:2}},
            {...actors[1],position:{x:8,y:2},start:true}]
        const copy=readPreset(JSON.stringify({version:2,scene,combatants,options:{...options,useInitiative:false,maxRounds:1}}),true)
        return new EncounterSimulator(copy)
    }
    const sim=duel(gear)
    const initial=JSON.stringify(sim.combatants)
    const rows=[0,1].map(i=>sim.runOnce(i))
    assert.equal(rows[0].party[0].actionUses.Sword,1)
    for(const removed of gear) assert.ok(!duel(gear.filter(g=>g!==removed)).runOnce(0).party[0].actionUses.Sword,removed.system.identifier)
    const runner=new SeriesController({simulator:sim,iterations:2,workerFactory:isolatedWorker,workerCount:1,chunkSize:1})
    const out=await runner.start()
    assert.ok(!out.fallback)
    assert.deepEqual(out.summary,sim.aggregateResults(rows,2))
    assert.deepEqual(runner.replay(1),rows[1])
    assert.equal(JSON.stringify(sim.combatants),initial)
})

test("a preset with a lowered or raised manta hood spends exactly the expected number of actions on one worker",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {items}=await readPacks(["items"])
    const d=structuredClone(items.find(i=>i.system.identifier==="cloak-of-the-manta-ray"))
    d.id=d._id
    d._stats.compendiumSource="Compendium.dnd5e.items.Item."+d.id
    Object.assign(d.system,{equipped:true,identified:true,quantity:1})
    const scene=captureScene({id:"lake",width:1200,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},regions:[{id:"lake",shapes:[{type:"rectangle",x:0,y:0,width:1200,height:500}],
            flags:{"rebreya-gen":{water:{depth:50,surface:10}}}}]})
    const pc=imported({type:"character",name:"A",id:"A",items:[d],system:{attributes:{hp:{value:40,max:40},movement:{walk:30,units:"ft"}}}})
    const action=pc.actions.find(a=>a.srd?.key==="adjust-hood")
    assert.ok(action)
    pc.actions=[action,...actors[0].actions]
    const combatants=[pc,{...actors[1],position:{x:10,y:2},start:true}]
    for (const up of [true,false]){
        action.srd.hoodUp=up
        const copy=readPreset(JSON.stringify({version:2,scene,combatants,options:{...options,useInitiative:false,maxRounds:2,
            useTacticalVariance:false}}),true)
        const sim=new EncounterSimulator(copy)
        const before=JSON.stringify(sim.combatants)
        const rows=[0,1].map(i=>sim.runOnce(i))
        assert.equal(rows[0].party[0].actionUses[action.name] || 0,up?0:1)
        if (up) assert.ok(rows[0].party[0].actionUses.Sword)
        const runner=new SeriesController({simulator:sim,iterations:2,workerFactory:isolatedWorker,workerCount:1,chunkSize:1})
        const out=await runner.start()
        assert.ok(!out.fallback)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,2))
        assert.deepEqual(runner.replay(1),rows[1])
        assert.equal(JSON.stringify(sim.combatants),before)
    }
})

test("bloodied SRD swarm presets preserve zero reach and dynamic dice on one worker, fallback and replay",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {imported,opponent}=await import("../tools/combat-origin-context.mjs")
    const {monsters}=await readPacks(["monsters"])
    const rat=monsters.find(d=>d.system.identifier==="swarm-of-rats")
    const source=JSON.stringify(rat)
    const a=imported({...rat,id:rat._id,items:rat.items.map(i=>({...i,id:i._id}))})
    a.currentHP=a.maxHP/2
    const b=opponent("victim",4)
    b.AC=1
    b.start=true
    const data=readPreset(JSON.stringify({version:2,scene,combatants:[a,b],options:{...options,maxRounds:1,
        seed:"swarm-2014-actual",useInitiative:false,useTacticalVariance:false}}),true)
    const sim=new EncounterSimulator(data)
    const before=JSON.stringify(sim.combatants)
    const rows=[0,1,2].map(i=>sim.runOnce(i))
    const name=a.actions.find(t=>t.srd?.bloodiedDice).name
    assert.equal(rows[0].party[0].actionUses[name],1)
    assert.ok(rows[0].debugLog.some(x=>x.includes("1d6")),rows[0].debugLog.slice(-5).join(" "))
    for (const [factory,fail] of [[isolatedWorker,false],[fakeWorkers(true).factory,true]]) {
        const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:1})
        const out=await runner.start()
        assert.equal(!!out.fallback,fail)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
        assert.deepEqual(runner.replay(0),rows[0])
        assert.equal(JSON.stringify(sim.combatants),before)
    }
    assert.equal(JSON.stringify(rat),source)
})

test("a real duergar in marked sunlight pays to enlarge once then attacks in the preset and one isolated worker",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {readPreset}=await import("../scripts/combat/preset.mjs")
    const {imported,opponent}=await import("../tools/combat-origin-context.mjs")
    const {monsters}=await readPacks(["monsters"])
    const doc=monsters.find(d=>d._id==="iGBdQA3IuKsurcUy")
    const source=JSON.stringify(doc)
    const dwarf=imported({...doc,id:doc._id,items:doc.items.map(i=>({...i,id:i._id}))})
    const area=captureScene({id:"dawn",width:1000,height:600,grid:{type:1,size:100,distance:5,units:"ft"},
        flags:{"rebreya-gen":{sunlight:true}},environment:{globalLight:{enabled:true,bright:true}}})
    const enemy=opponent("guard",5)
    enemy.start=true
    enemy.AC=6
    const data=readPreset(JSON.stringify({version:2,scene:area,combatants:[dwarf,enemy],options:{...options,maxRounds:4,
        seed:"cave-dawn",useInitiative:false,useTacticalVariance:false}}),true)
    const sim=new EncounterSimulator(data),before=JSON.stringify(sim.combatants)
    const rows=[0,1,2].map(i=>sim.runOnce(i))
    for (const row of rows) {
        const {actionUses}=row.party[0]
        assert.equal(actionUses.Enlarge,1,row.debugLog.slice(0,6).join(" "))
        assert.ok(!actionUses.Invisibility)
        assert.equal(actionUses["War Pick"],3)
        assert.ok(row.debugLog.some(s=>/солнечному свету/.test(s)))
    }
    assert.ok(rows.some(r=>r.debugLog.some(s=>s.includes("2d8"))))
    const controller=new SeriesController({simulator:sim,iterations:3,workerFactory:isolatedWorker,workerCount:1,chunkSize:1})
    const out=await controller.start()
    assert.ok(!out.fallback)
    assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
    assert.deepEqual(controller.replay(2),rows[2])
    assert.equal(JSON.stringify(sim.combatants),before)
    assert.equal(JSON.stringify(doc),source)
})

test("commanded force objects keep their four actual modes and deterministic position frames across worker and fallback",async()=>{
    const {hand}=await import("./srd/arcane-hand-fixture.mjs")
    for(const mode of ["fist","grasp","push","guard"]){
        const c=hand({mode})
        const sim=new EncounterSimulator({scene:c.state.scene,combatants:[c.actor,c.target],
            options:{...options,seed:"fist",maxRounds:4,useInitiative:false}})
        const old=JSON.stringify(sim.combatants)
        const rows=[0,1].map(i=>sim.runOnce(i))
        const commands=rows[0].events.filter(e=>e.type==="spellPosition")
        assert.equal(commands.length,mode==="guard"?1:4)
        assert.ok(commands.every(e=>e.mode===mode && e.key==="arcane-hand" && e.hp===c.actor.maxHP))
        assert.equal(rows[0].events.filter(e=>e.type==="summon").length,0)
        const recovery=fakeWorkers(true)
        for (const factory of [isolatedWorker,recovery.factory]){
            const runner=new SeriesController({simulator:sim,iterations:2,workerFactory:factory,workerCount:1,chunkSize:1})
            const out=await runner.start()
            assert.equal(out.fallback,factory===recovery.factory)
            assert.deepEqual(out.summary,sim.aggregateResults(rows,2))
            assert.deepEqual(runner.replay(0),rows[0])
        }
        assert.equal(JSON.stringify(sim.combatants),old)
    }
})

test("Ring of Evasion uses three individual charges across four turns in a worker, recovery and replay",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {items}=await readPacks(["items"])
    const ring=items.find(i=>i.system.identifier==="ring-of-evasion")
    ring.id="daily"
    ring._stats.compendiumSource="Compendium.dnd5e.items.Item."+ring._id
    Object.assign(ring.system,{equipped:true,attuned:true,identified:true})
    const hero=imported({id:"hero",name:"hero",type:"character",items:[ring],
        system:{attributes:{hp:{max:100,value:100},movement:{speeds:{walk:0}}}}})
    hero.speed=0
    const foe={...actors[1],maxHP:200,currentHP:200,position:{x:6,y:2},actions:[{
        type:"save",saveDC:40,saveAbility:"dex",tags:["saveHalf"],damageType:"fire",
        damageFormula:"10",range:60,id:"ember",name:"Угольки"}]}
    const sim=new EncounterSimulator({combatants:[hero,foe],options:{...options,maxRounds:4,useInitiative:false}})
    const before=JSON.stringify(sim.combatants)
    const rows=[0,1,2].map(i=>sim.runOnce(i))
    for(const r of rows){
        assert.equal(r.events.filter(e=>e.type==="itemReaction").length,3)
        assert.equal(r.party[0].resourceUses["uses:daily"],3)
        assert.equal(r.party[0].currentHP,75)
    }
    const recovery=fakeWorkers(true)
    for(const factory of [isolatedWorker,recovery.factory]){
        const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
        assert.deepEqual(runner.replay(1),rows[1])
    }
    assert.equal(JSON.stringify(sim.combatants),before)
})

test("speed boots preserve one bonus and charge in single-worker replay and recovery",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {items}=await readPacks(["items"])
    const gear=items.find(i=>i.system.identifier==="boots-of-speed")
    gear.id="heels"
    gear._stats.compendiumSource="Compendium.dnd5e.items.Item."+gear._id
    Object.assign(gear.system,{equipped:true,attuned:true,identified:true})
    const hero=imported({id:"hero",name:"hero",type:"character",items:[gear],
        system:{attributes:{hp:{max:100,value:100},movement:{speeds:{walk:15}}}}})
    hero.actions.push(new CombatActionModel({...actors[0].actions[0],id:"strike",damageFormula:"7"}))
    const foe={...actors[1],position:{x:7,y:2},maxHP:100,currentHP:100}
    const sim=new EncounterSimulator({combatants:[hero,foe],options:{...options,maxRounds:2,useInitiative:false},scene})
    const before=JSON.stringify(sim.combatants)
    const rows=[0,1,2].map(i=>sim.runOnce(i))
    for(const r of rows){
        assert.equal(r.party[0].resourcesUsed,1)
        assert.equal(r.party[0].actionUses[gear.name],1)
        assert.ok(r.party[0].actionUses.Sword)
        assert.ok(!r.party[0].actionUses.Dash)
    }
    const recovery=fakeWorkers(true)
    for(const factory of [isolatedWorker,recovery.factory]){
        const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
        const out=await runner.start()
        assert.equal(out.fallback,factory===recovery.factory)
        assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
        assert.deepEqual(runner.replay(1),rows[1])
    }
    assert.equal(JSON.stringify(sim.combatants),before)
})

test("seeded blade effects add 3d6 or consume just one charge on the kill, in replay and recovered worker",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {items}=await readPacks(["items"])
    for (const key of ["longsword-of-life-stealing","nine-lives-stealer-longsword","longsword-of-wounding"]) {
        const fatal=key.startsWith("nine-")
        const blade=items.find(i=>i.system.identifier===key)
        blade.id=blade._id
        blade._stats={compendiumSource:"Compendium.dnd5e.items.Item."+blade._id}
        Object.assign(blade.system,{quantity:1,proficient:1,equipped:true,attuned:true,identified:true})
        const actor=imported({id:"user",name:"H",type:"character",items:[blade],system:{details:{level:5},
            attributes:{prof:3,hp:{value:90,max:90},ac:{calc:"default"}},abilities:{str:{value:14,mod:2},dex:{value:14,mod:2}}}})
        const foe={id:"enemy",team:"enemy",maxHP:fatal?99:500,saveBonuses:{con:-7},name:"enemy",position:{x:3,y:2},
            actions:[{name:"punch",type:"attack",tags:["melee"],range:5,attackBonus:20,damageFormula:"1"}]}
        const sim=new EncounterSimulator({combatants:[actor,foe],options:{seed:"edge",maxRounds:1,useInitiative:false,showDebugRun:true}})
        const before=JSON.stringify(sim.combatants)
        const rows=[0,1,2].map(i=>sim.runOnce(i))
        const hero=rows[0].party[0]
        if (fatal) {
            assert.equal(hero.damageDealt,19)
            assert.equal(hero.kills,1)
            assert.equal(hero.resourcesUsed,1)
            assert.equal(hero.resourceUses["uses:"+blade.id],1)
            assert.equal(rows[0].winner,"party")
            assert.ok(rows.slice(1).every(r=>r.party[0].resourcesUsed===0))
        } else if (key.endsWith("-of-wounding")) {
            assert.equal(hero.damageDealt,21)
            assert.equal(hero.resourcesUsed,0)
            assert.equal(rows[0].debugLog.filter(l=>l.includes("4 урона (Longsword of Wounding — раны)")).length,1)
        } else {
            assert.equal(hero.damageDealt,32)
            assert.equal(hero.currentHP,90)
            assert.equal(hero.resourcesUsed,0)
            assert.equal(rows[0].debugLog.filter(l=>l.includes("15 necrotic (3d6)")).length,1)
        }
        const recovery=fakeWorkers(true)
        for(const factory of [isolatedWorker,recovery.factory]){
            const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
            const out=await runner.start()
            assert.equal(out.fallback,factory===recovery.factory)
            assert.deepEqual(out.summary,sim.aggregateResults(rows,3))
            assert.deepEqual(runner.replay(0),rows[0])
        }
        assert.equal(JSON.stringify(sim.combatants),before)
    }
})

test("item triggers keep line targets, cursed team damage and natural 20 results in replay and fallback",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory,readPacks}=await import("./heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("Нет установленного пака")
    const {imported}=await import("../tools/combat-origin-context.mjs")
    const {items}=await readPacks(["items"])
    function replayFight(items,key) {
     const doc=structuredClone(items.find(i=>i.system.identifier===key))
     doc.id=doc._id
     doc._stats={compendiumSource:"Compendium.dnd5e.items.Item."+doc._id}
     Object.assign(doc.system,{quantity:1,proficient:1,equipped:true,attuned:true,identified:true})
     const actor=imported({id:"hero",type:"character",name:"hero",items:[doc],system:{details:{level:5},
     attributes:{prof:3,hp:{value:90,max:90},ac:{calc:"default"}},abilities:{str:{value:14,mod:2},dex:{value:14,mod:2}}}})
     const axe=key==="berserker-battleaxe",bolt=key==="javelin-of-lightning"
     const friend={id:"ally",team:"party",name:"ally",maxHP:90,AC:2,speed:0,position:{x:2,y:3},actions:[]}
     const foe=(id,x,initiativeBonus)=>({id,team:"enemy",name:id,maxHP:500,speed:0,position:{x,y:2},AC:5,
     initiativeBonus,srd:{kind:"humanoid"},actions:[{type:"attack",name:"punch",tags:["melee","weaponAttack"],
     range:10,attackBonus:20,damageFormula:"1",damageType:"bludgeoning"}]})
     const combatants=axe?[foe("enemy",4,42),actor,friend]:bolt?[actor,foe("front",5,0),foe("rear",9,0)]:[actor,foe("enemy",3,0)]
     return new EncounterSimulator({combatants,options:{seed:"edge",maxRounds:1,useInitiative:axe,useTacticalVariance:false,showDebugRun:true}})
    }
    for(const key of ["javelin-of-lightning","berserker-battleaxe","vorpal-longsword"]) {
        const sim=replayFight(items,key)
        const snapshot=JSON.stringify(sim.combatants)
        const rows=[0,1,2].map(i=>sim.runOnce(i))
        const hero=rows[0].party[0]
        if (key==="javelin-of-lightning") {
            assert.equal(hero.damageDealt,36)
            assert.equal(hero.resourcesUsed,2)
            assert.equal(rows[0].debugLog.filter(s=>s.includes("[save] front")).length,1)
            assert.equal(rows[0].debugLog.filter(s=>s.includes("[attack] hero -> rear")).length,1)
        } else if(key==="berserker-battleaxe") {
            assert.deepEqual(rows.map(r=>r.party[1].currentHP),[90,90,84])
            assert.equal(rows[2].debugLog.filter(s=>s.includes("[attack] hero -> ally")).length,1)
        } else {
            assert.equal(hero.kills,1)
            assert.equal(hero.damageDealt,20)
            assert.equal(rows[0].winner,"party")
        }
        const recovery=fakeWorkers(true)
        for (const factory of [isolatedWorker,recovery.factory]) {
            const runner=new SeriesController({simulator:sim,iterations:3,workerFactory:factory,workerCount:1,chunkSize:2})
            const result=await runner.start()
            assert.equal(result.fallback,factory===recovery.factory)
            assert.deepEqual(result.summary,sim.aggregateResults(rows,3))
            for(const n of [2,0,1]) assert.deepEqual(runner.replay(n),rows[n])
        }
        assert.equal(JSON.stringify(sim.combatants),snapshot)
    }
})
