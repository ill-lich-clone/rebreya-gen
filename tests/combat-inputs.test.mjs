import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,EncounterSimulator} from "../scripts/combat-simulator.mjs"

globalThis.foundry={applications:{api:{ApplicationV2:class { render(){} }}}}
globalThis.game={user:{isGM:true},settings:{get(){return {}}},system:{id:"dnd5e"}}
globalThis.ui={notifications:{info(){},warn(){},error(){}}}
globalThis.Element=class {
    constructor(action,fields={}){this.dataset={action,index:"0",...fields}}
    closest(){return this}
}
const {EncounterSimulatorApp:App}=await import("../scripts/encounter-simulator-app.mjs")
const actor={name:"NPC",uuid:"Actor.NPC",type:"npc",items:[],system:{attributes:{hp:{max:20,value:20}}}}
const source={id:"scene",name:"Field",grid:{type:1,size:100,units:"ft",distance:5},width:600,height:400,
    tokens:[{id:"a",name:"A",actor,x:100,y:100,disposition:1},{id:"b",name:"B",actor,x:200,y:100,disposition:-1}]}
globalThis.canvas={scene:source,tokens:{controlled:[]}}
const click=(app,name,extras)=>app.onClick({target:new Element(name,extras),preventDefault(){}})
const field=(key,value)=>({value,dataset:{index:"0",combatantField:key}})
function finished(app) {
    app.summary={completed:9}
    app.controller={cancel(){},stats:{},input:{combatants:[]}}
    app.progress={running:false,completed:9,total:9,percent:100}
    app.events=[{}]
    app.debugLog=["old"]
    return app
}

test("failed scene import is transactional even if only the second hero cannot fit",async()=>{
    const app=finished(new App())
    app.scene={id:"old"}
    app.combatants=[new CombatantModel({id:"h1",hero:true}),new CombatantModel({id:"h2",hero:true})]
    app.removedTokens.set("old-token",{id:"old-token"})
    const previous=app.combatants, snapshot=structuredClone(previous), result=app.summary
    canvas.scene={...source,width:300,height:100,tokens:source.tokens.map((t,i)=>({...t,x:i*100,y:0}))}
    try {await assert.rejects(app.tools.command("import-scene"),/свободной/)}
    finally {canvas.scene=source}
    assert.equal(app.scene.id,"old")
    assert.equal(app.combatants,previous)
    assert.deepEqual(structuredClone(previous),snapshot)
    assert.ok(app.removedTokens.has("old-token"))
    assert.equal(app.summary,result)
})
test("malformed presets preserve all current inputs, removed token references, run and replay",async()=>{
    const app=new App()
    await app.tools.command("import-scene")
    await click(app,"remove-combatant")
    finished(app)
    const before=structuredClone(app.buildPreset()), controller=app.controller
    const warn=console.warn
    console.warn=()=>{}
    try{
        for(const value of [{},{combatants:{}},{combatants:[null]},{version:2,scene:{},combatants:[]},
            {version:999,combatants:[]},{combatants:[{team:"enemy",actions:[null]}]},
            {...app.buildPreset(),removedTokens:[app.combatants[0]]}]) {
            app.loadPreset(JSON.stringify(value))
            assert.equal(app.controller,controller)
            assert.deepEqual(structuredClone(app.buildPreset()),before)
            assert.ok(app.removedTokens.has("a"))
            assert.equal(app.progress.completed,9)
        }
    } finally{console.warn=warn}
})
test("a removed scene participant can be restored from the imported snapshot without re-reading the Actor",async()=>{
    const app=new App()
    await app.tools.command("import-scene")
    app.combatants[0].name="A changed"
    app.combatants[0].currentHP=7
    await click(app,"remove-combatant")
    const newer=new App()
    newer.loadPreset(JSON.stringify(app.buildPreset()))
    canvas.tokens.controlled=[{id:"a"}]
    try { await click(newer,"import-selected") } finally {canvas.tokens.controlled=[]}
    assert.equal(newer.combatants.length,2)
    assert.equal(newer.combatants[1].name,"A changed")
    assert.equal(newer.combatants[1].currentHP,7)
    assert.equal(newer.removedTokens.size,0)
})
test("HP changes track a full combatant, cap wounds, preserve zero and honor exhaustion after recalculation",()=>{
    for(const [hp,to,expected] of [[30,100,100],[30,10,10],[11,60,11],[20,8,8],[0,80,0]]) {
        const actor=new CombatantModel({maxHP:30,currentHP:hp})
        const app=new App({combatants:[actor]})
        app.updateCombatant(field("maxHP",to))
        assert.equal(actor.currentHP,expected)
        assert.equal(actor.baseMaxHP,to)
        new EncounterSimulator({combatants:[actor]}).refreshMaximumHP(actor)
        assert.equal(actor.maxHP,to)
        assert.equal(actor.currentHP,expected)
    }
    const tired=new CombatantModel({maxHP:60,conditions:[{id:"exhaustion",level:4}]})
    new App({combatants:[tired]}).updateCombatant(field("maxHP",20))
    assert.equal(tired.baseMaxHP,40)
    new EncounterSimulator({combatants:[tired]}).refreshMaximumHP(tired)
    assert.equal(tired.currentHP,20)
    assert.equal(tired.maxHP,20)
})
test("intermediate keystrokes cannot heal a wounded character",()=>{
    const actor=new CombatantModel({maxHP:30,currentHP:12})
    const app=new App({combatants:[actor]})
    const input=field("maxHP","6")
    app.updateCombatant(input,"input")
    input.value="60"
    app.updateCombatant(input,"input")
    app.updateCombatant(input,"change")
    assert.equal(actor.maxHP,60)
    assert.equal(actor.currentHP,12)
})
test("simulation-affecting changes invalidate one result and its replay without closing the currently edited details",async()=>{
    for(const update of [app=>app.updateOption({type:"number",value:"50",dataset:{option:"iterations"}}),
        app=>app.updateCombatant(field("team","enemy")),app=>app.updateCombatant(field("AC",21)),
        app=>app.updateAction({dataset:{index:"0",actionField:"saveDC"},value:"21"}),
        app=>app.tools.input({dataset:{position:"x",index:"0"},value:"3"}),
        app=>click(app,"toggle-combatant"),app=>click(app,"remove-combatant"),
        app=>click(app,"set-iterations",{value:"200"}),app=>click(app,"add-manual")]){
        const app=new App()
        await app.tools.command("import-scene")
        app.expandedCombatants.add("0")
        let invalidated=0
        app.battleReplayWindow={updateData(){invalidated++}}
        finished(app)
        await update(app)
        assert.equal(app.summary,null)
        assert.equal(app.controller,null)
        assert.deepEqual(app.events,[])
        assert.deepEqual(app.debugLog,[])
        assert.equal(app.progress.completed,0)
        assert.equal(app.progress.total,app.simOptions.iterations)
        assert.equal(invalidated,1)
        if(app.combatants.length===2) assert.ok(app.expandedCombatants.has("0"))
    }
})
test("unchanged fields and selecting a replay number keep the recorded result",async()=>{
    const app=new App()
    await app.tools.command("import-scene")
    finished(app)
    app.updateCombatant(field("AC",String(app.combatants[0].AC)))
    app.tools.input({dataset:{position:"x",index:"0"},value:"1"})
    app.tools.input({dataset:{series:"run"},value:"2"})
    assert.equal(app.summary.completed,9)
    assert.equal(app.progress.completed,9)
})

test("an edit clears both the danger title and the result panel without rerendering the input form",()=>{
    const app=finished(new App({combatants:[new CombatantModel({team:"party",AC:10})]}))
    const label={textContent:"old"}, results={outerHTML:"previous"}
    app.element={querySelector:selector=>({".ttg-sim-results":results,".ttg-sim__title span":label})[selector]}
    app.refresh=()=>assert.fail("must preserve input focus")
    app.updateCombatant(field("AC","13"))
    assert.doesNotMatch(label.textContent,/old/)
    assert.match(results.outerHTML,/Запустите симуляцию/)
    results.outerHTML="same"
    app.updateCombatant(field("AC","14"))
    assert.equal(results.outerHTML,"same")
})
test("a loaded injured participant keeps their HP, quantity limit and maximum through a new run",()=>{
    const app=new App()
    app.loadPreset(JSON.stringify({version:1,combatants:[{team:"party",maxHP:20,currentHP:70}]}))
    assert.equal(app.combatants[0].currentHP,20)
    app.updateCombatant(field("quantity","5000"))
    assert.equal(app.combatants[0].quantity,99)
    app.updateOption({type:"number",value:"5000",dataset:{option:"maxRounds"}})
    assert.equal(app.simOptions.maxRounds,100)
})

test("calculating, importing, leaving a scene and completing a series do not upload a private debug file",async()=>{
    const app=new App({options:{iterations:1,maxRounds:1,showDebugRun:false}})
    app.tools.workerCount=0
    app.syncProgress=()=>{}
    const calls=[]
    app.writeDebugActionFile=async options=>{calls.push(options)}
    try {
        await app.importEncounter({party:[{id:"hero",name:"Hero"}],monsters:[{id:"orc",name:"Orc"}]})
        canvas.tokens.controlled=[source.tokens[0]]
        await click(app,"import-selected")
        app.scene={id:"private"}
        await click(app,"leave-scene")
        await app.startSimulation()
        assert.equal(app.progress.completed,1)
        assert.deepEqual(calls,[])
        await click(app,"export-debug-actions")
        assert.deepEqual(calls,[undefined])
    }finally{canvas.tokens.controlled=[]}
})

test("an explicit debug snapshot names only the imported scene, even after the GM switches scenes",async()=>{
    const app=new App()
    app.scene={id:"first",name:"Private"}
    assert.equal(app.buildDebugActionSnapshot().scene.id,"first")
    app.scene=null
    assert.equal(app.buildDebugActionSnapshot().scene.id,"")
})

test("manual rows and linked token copies retain separate identities without a scene",async()=>{
    const app=new App()
    try{
        await click(app,"add-manual")
        await click(app,"add-manual")
        canvas.tokens.controlled=source.tokens
        await click(app,"import-selected")
        await click(app,"import-selected")
        assert.equal(app.combatants.length,6)
        for(const key of ["id","baseId"])assert.equal(new Set(app.combatants.map(c=>c[key])).size,6)
        assert.deepEqual(app.combatants.slice(2).map(c=>c.tokenId),["a","b","a","b"])
        const data=app.buildPreset()
        data.combatants[1].id=data.combatants[0].id
        data.combatants[1].baseId=data.combatants[0].baseId
        app.loadPreset(JSON.stringify(data))
        assert.equal(new Set(app.combatants.map(c=>c.id)).size,6)
    }finally{canvas.tokens.controlled=[]}
})

test("off-scene replay keeps two equal names, stack copies and the final result when the text panel is clipped",()=>{
    const app=new App()
    const sim=new EncounterSimulator({combatants:[
        {id:"a",team:"party",name:"Twin",quantity:2,maxHP:80,position:{x:3,y:4},passiveEffects:[{kind:"test",auraRadius:10}]},
        {id:"b",team:"enemy",name:"Twin",maxHP:80,position:{x:8,y:4}},
        {id:"c",team:"enemy",name:"Twin",maxHP:80,position:{x:9,y:4}}
    ],options:{seed:"arena",maxRounds:2,showDebugRun:true}})
    app.combatants=sim.combatants
    const result=sim.runOnce()
    app.events=result.events
    app.debugLog=result.debugLog.slice(0,1)
    const data=app.replayData()
    assert.equal(data.events?.[0]?.type,"start")
    assert.equal(data.events.at(-1).type,"finish")
    assert.equal(data.debugLog.length,data.events.length)
    const replay=app.createBattleReplayWindow()
    replay.frameIndex=data.events.findIndex(e=>e.type==="turn" && e.actorId==="b-0")
    assert.ok(replay.frameIndex>0)
    const frame=replay.currentReplay()
    const html=replay.renderMapContent(frame)
    assert.equal(frame.tokens.length,4)
    assert.equal(new Set(frame.tokens.map(c=>c.id)).size,4)
    assert.equal(frame.auras.length,2)
    assert.equal((html.match(/ is-active/g)??[]).length,1)
    assert.match(html,/data-token-id="b-0"/)
    replay.frameIndex=data.events.length-1
    assert.equal(replay.currentReplay().event.winner,result.winner)
})

test("off-scene replay records moves, HP and template geometry instead of inferring them from names",()=>{
    const app=new App()
    const sim=new EncounterSimulator({combatants:["party","enemy"].map((team,i)=>({
        team,id:team,name:"Twin",maxHP:100,position:{x:4+i*4,y:4},
        actions:[{type:"attack",attackBonus:30,range:5,name:"Hit",damageFormula:"6",tags:["melee"]}]
    })),options:{showDebugRun:true,maxRounds:1,seed:"move"}})
    const result=sim.runOnce()
    const step=result.events.find(e=>e.type==="move")
    assert.ok(step)
    assert.deepEqual(step.tokens.find(c=>c.id===step.actorId).position,step.position)
    const hit=result.events.find(e=>e.type==="damage")
    assert.equal(hit.tokens.find(c=>c.id===hit.targetId).hp,100-hit.amount)
    const [actor,target]=sim.expandCombatants()
    const state={round:1,combatants:[actor,target],options:sim.options,log:[],events:[]}
    sim.logTemplatePlacement(state,actor,{name:"Pulse",isAoE:true,aoeShape:"sphere",areaSize:10},
        {center:{x:7,y:4},targets:[target]})
    app.combatants=sim.combatants
    app.events=state.events
    const replay=app.createBattleReplayWindow()
    assert.equal(replay.currentReplay().templates[0].sizeFeet,10)
    assert.match(replay.renderMapContent(),/ttg-battle-template/)
})

test("structured replay escapes token and log content without creating a temporary DOM per value",()=>{
    const app=new App()
    const label='"><img src=x onerror="bad">&'
    app.events=[{type:"turn",round:2,actorId:label,tokens:[{id:label,name:label,team:"enemy",hp:3,
        position:{x:1,y:1},size:{width:1,height:1}}]}]
    const replay=app.createBattleReplayWindow()
    const html=replay.renderMapContent()+replay.renderLogItems()
    assert.doesNotMatch(html,/<img src=x/)
    assert.match(html,/data-token-id="&quot;&gt;&lt;img/)
    assert.match(html,/&amp;/)
})

test("missing optional arrays in v2 are restored before rendering a preset and starting the next battle",async()=>{
    const app=new App()
    await app.tools.command("import-scene")
    const raw=structuredClone(app.buildPreset())
    for(const key of ["levels","warnings","lights","walls","tiles","objects","regions"])delete raw.scene[key]
    app.loadPreset(JSON.stringify(raw))
    assert.ok(Array.isArray(app.scene.warnings))
    assert.ok(Array.isArray(app.scene.levels))
    assert.doesNotThrow(()=>app.renderContent())
    assert.doesNotThrow(()=>new EncounterSimulator({combatants:app.combatants,scene:app.scene,options:{maxRounds:2}}).runOnce())
    const broken=structuredClone(raw)
    broken.scene.regions=[{id:"lake",behaviors:[null],shapes:null}]
    const safe=app.scene
    const warn=console.warn
    console.warn=()=>{}
    try {app.loadPreset(JSON.stringify(broken))} finally {console.warn=warn}
    assert.equal(app.scene,safe)
})

test("editing exhausted maximum HP reverses the prepared modifier once through clone and refresh",()=>{
    for (const [extra,from,hp,to,base] of [[10,60,35,25,40],[-6,60,0,25,56],[10,60,17,25,40]]) {
        const actor=new CombatantModel({baseMaxHP:from,hpAdjustment:extra,maxHP:from,currentHP:hp,
            conditions:[{id:"exhaustion",level:4}]})
        new App({combatants:[actor]}).updateCombatant(field("maxHP",to))
        assert.equal(actor.baseMaxHP,base)
        const copy=new CombatantModel(actor)
        new EncounterSimulator({combatants:[copy]}).refreshMaximumHP(copy)
        assert.equal(copy.maxHP,to)
        assert.equal(copy.currentHP,hp===35?to:hp)
        assert.equal(copy.hpAdjustment,extra)
    }
})

test("without a scene the selected friendly NPC and hostile player keep their dispositions",async()=>{
    const app=new App()
    try {
        canvas.tokens.controlled=[{...source.tokens[0],actor:{...actor,type:"npc"}},
            {...source.tokens[1],actor:{...actor,type:"character"}}]
        await click(app,"import-selected")
        assert.deepEqual(app.combatants.map(c=>c.team),["party","enemy"])
    } finally {canvas.tokens.controlled=[]}
})
