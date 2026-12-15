import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readPacks,packDirectory,heroPackMap } from "./heroes/srd-fixture.mjs"
globalThis.foundry={applications:{api:{ApplicationV2:class{render(){} _onClose(){}}}}}
globalThis.document={createElement(){return {set textContent(s){this.innerHTML=String(s).replaceAll("<","&lt;")}}}}
globalThis.ui={notifications:{info(){},warn(){},error(){}}}
globalThis.game={user:{isGM:true},settings:{get(){return {}}},system:{id:"dnd5e"}}
const { EncounterSimulatorApp:App }=await import("../scripts/encounter-simulator-app.mjs")
const actor={name:"NPC",uuid:"Actor.NPC",type:"npc",items:[],system:{attributes:{hp:{max:20,value:20}}}}
const source={id:"scene",name:"Home",grid:{type:1,size:100,units:"ft",distance:5},width:2000,height:1000,
    environment:{globalLight:{enabled:true}},tokens:[{id:"a",name:"A",actor,x:100,y:100,disposition:1},{id:"b",name:"B",actor,x:200,y:100,disposition:-1}]}
globalThis.canvas={scene:source}

test("GM imports and refreshes once per token, ordinary players cannot snapshot hidden documents",async()=>{
    const before=structuredClone(source)
    const app=new App()
    await app.tools.command("import-scene")
    await app.tools.command("import-scene")
    assert.equal(app.combatants.length,2)
    assert.deepEqual(before,source)
    assert.match(app.renderContent(),/data-position="levelId"/)
    assert.match(app.renderContent(),/data-position="start"/)
    const preset=app.buildPreset()
    const copy=new App()
    copy.loadPreset(JSON.stringify(preset))
    assert.equal(copy.scene.id,"scene")
    copy.loadPreset(JSON.stringify({version:1,combatants:[{name:"NPC",team:"enemy"}]}))
    assert.equal(copy.scene,null)
    assert.equal(copy.combatants.length,1)
    game.user.isGM=false
    try { await assert.rejects(new App().tools.command("import-scene"),/мастер/) }
    finally { game.user.isGM=true }
})
test("temporary hero stays private and can be added, changed and saved only once",{skip:!existsSync(packDirectory)},async()=>{
    const data=await readPacks()
    game.packs=heroPackMap(data)
    let saves=0
    globalThis.CONFIG={Actor:{documentClass:class {
        constructor(source){Object.assign(this,source);this.items.forEach(i=>i.id=i._id)}
        toObject(){return structuredClone({...this})}
        static async create(s){saves++;return {name:s.name}}
    }}}
    const app=new App()
    const tools=app.tools
    await tools.command("import-scene")
    await tools.command("load-heroes")
    tools.choose("classId","wizard")
    tools.choose("level","20")
    assert.match(app.renderContent(),/Оружие — По уровню \(\+3\)/)
    tools.choose("weaponKit","starting")
    await tools.command("preview-hero")
    assert.equal(tools.actor.items.find(i=>i.type==="weapon").name,"Quarterstaff")
    assert.match(app.renderContent(),/Оружие — Стартовое/)
    tools.choose("weaponKit","level")
    assert.equal(tools.actor,null)
    await tools.command("preview-hero")
    assert.equal(tools.actor.items.find(i=>i.type==="weapon").name,"Quarterstaff +3")
    tools.choose("level","3")
    assert.match(app.renderContent(),/Оружие — По уровню \(\+1\)/)
    await tools.command("preview-hero")
    assert.equal(tools.actor.items.find(i=>i.type==="weapon").name,"Quarterstaff +1")
    tools.choose("level","20")
    const earlier = tools.descriptors.find(d => d.options.length > 1)
    const later = tools.descriptors.findLast(d => d.options.length > 1 && d.id !== earlier.id)
    const custom = later.options.find(o => o.id !== later.value).id
    tools.choose(later.id, custom)
    tools.choose(earlier.id, earlier.options.find(o => o.id !== earlier.value).id)
    const updated = tools.descriptors.find(d => d.id === later.id)
    assert.ok(updated.options.some(o => o.id === custom))
    assert.equal(updated.value, custom, "preserve independent later selections")
    await tools.command("preview-hero")
    assert.equal(tools.actor.type,"character")
    assert.match(app.renderContent(),/data-hero-choice=/)
    await tools.command("add-hero")
    await tools.command("import-scene")
    assert.equal(app.combatants.length,3)
    assert.equal(saves,0)
    assert.ok(app.combatants.at(-1).position)
    assert.equal(app.combatants.at(-1).level,20)
    await Promise.all([tools.command("save-hero"),tools.command("save-hero")])
    assert.equal(saves,1)
    tools.choose("level","1")
    assert.equal(tools.actor,null)
})
test("trial kit notices survive adding the hero and are escaped like rule warnings",()=>{
    const app=new App()
    const draft={name:"Герой",srd:{coverage:[{name:"<Проекция>",available:true,status:"active",notice:"один комплект компонентов только для пробного боя"}]},actions:[]}
    app.tools.preview=draft
    assert.match(app.tools.render(),/&lt;Проекция&gt; — один комплект/)
    app.tools.preview=null
    app.combatants.push(draft)
    assert.match(app.tools.render(),/&lt;Проекция&gt; — один комплект/)
})
test("the UI selects a numbered scene replay, reports disabled mortality and cancels when closed",async()=>{
    const app=new App({options:{iterations:3,maxRounds:1,seed:"ui"}})
    app.tools.workerCount=0
    await app.tools.command("import-scene")
    await app.startSimulation()
    assert.equal(app.summary.completed,3)
    assert.doesNotMatch(app.renderResults(),/Без смертей|TPK/)
    assert.match(app.renderResults(),/data-action="replay-run"/)
    app.tools.replay(1)
    const window=app.createBattleReplayWindow()
    assert.match(window.renderContent(),/data-scene-frame/)
    app.simOptions.iterations=10000
    const pending=app.startSimulation()
    app._onClose()
    await pending
    assert.equal(app.progress.running,false)
    assert.equal(app.controller?.completed??0,0)
})
test("re-adding selected linked tokens restores their snapshot and preserves distinct actor identities",async()=>{
 const app=new App()
 await app.tools.command("import-scene")
 globalThis.Element=class {
  constructor(action,index){this.dataset={action,index}}
  closest(){return this}
 }
 const click=(action,index)=>app.onClick({target:new Element(action,index),preventDefault(){}})
 canvas.tokens={controlled:source.tokens.map(t=>({...t,x:1900,y:900}))}
 for(const index of [1,0]) await click("remove-combatant",index)
 await click("import-selected")
 await click("import-selected")
 assert.deepEqual(app.combatants.map(c=>c.id),["a","b"])
 assert.deepEqual(app.combatants.map(c=>c.position.x),[1,2])
 assert.equal(app.combatants.filter(c=>!c.excluded).length,2)
})

test("public simulator launcher opens a new app without a receiver or previous tools", async () => {
    const { openEncounterSimulator } = await import("../scripts/encounter-simulator-app.mjs")
    const original = globalThis.requestAnimationFrame
    globalThis.requestAnimationFrame = () => 1
    try {
        const app = await openEncounterSimulator()
        assert.ok(app instanceof App)
        assert.equal(app.scene, null)
        assert.deepEqual(app.combatants, [])
        assert.ok(app.tools)
    } finally {
        globalThis.requestAnimationFrame = original
    }
})

test("series displays NPC ammunition per participant and hides rows for absent stocks",async()=>{
    const app=new App({options:{iterations:1,maxRounds:1,seed:"ui-ammo"}})
    app.tools.workerCount=0
    await app.tools.command("import-scene")
    await app.startSimulation()
    assert.doesNotMatch(app.renderResults(),/Боезапас/)
    const enemy=app.summary.enemyStats[0]
    enemy.name="<Страж>"
    enemy.ammunition={
        thrown:{label:"Метательные снаряды",formula:"1к6+2",averageInitial:4.5,averageFired:3.25,averageRemaining:1.25,emptyRate:25}
    }
    const html=app.renderResults()
    const start=html.indexOf("Боезапас")
    assert.ok(start>=0)
    const table=html.slice(start,html.indexOf("</table>",start))
    assert.match(table,/&lt;Страж&gt;/)
    assert.doesNotMatch(table,/<Страж>/)
    assert.match(table,/Метательные снаряды.*1к6\+2/)
    assert.match(table,/4,5[\s\S]*3,3[\s\S]*1,3[\s\S]*25%/)
})

test("a numbered replay from an installed Scout and the app's series table show the same arrow count",
    {skip:!existsSync(packDirectory)},async()=>{
    const {rawMonster}=await import("./srd/monster-fixture.mjs")
    const scout=await rawMonster("Scout")
    const original=structuredClone(scout)
    const current=canvas.scene
    canvas.scene={...source,tokens:[source.tokens[0],{...source.tokens[1],name:"Разведчик",actor:scout,x:1300}]}
    try {
        const app=new App({options:{iterations:1,maxRounds:1,seed:"учёт стрел"}})
        app.tools.workerCount=0
        await app.tools.command("import-scene")
        await app.startSimulation()
        const stock=app.summary.enemyStats[0].ammunition.arrows
        assert.ok(stock.averageFired>0)
        assert.match(app.renderResults(),/Стрелы и болты \(2к8\+4\)/)
        app.tools.replay(0)
        assert.equal(app.tools.number,1)
        const view=app.createBattleReplayWindow()
        const shots=view.events.filter(e=>e.type==="shot")
        assert.equal(shots.length,stock.averageFired)
        view.frameIndex=view.events.indexOf(shots.at(-1))
        const text="Стрелы и болты "+stock.averageRemaining+"/"+stock.averageInitial
        assert.ok(view.debugLog[view.frameIndex].includes(text))
        assert.ok(view.renderMapContent(view.currentReplay()).includes(text))
        assert.deepEqual(scout,original)
    } finally {canvas.scene=current}
})

test("a captured scene with marked sunlight cannot claim night and location remains three-state",async()=>{
    const app=new App()
    const flags={"rebreya-gen":{sunlight:true,night:true}}
    const scene={...source,flags}
    canvas.scene=scene
    try {
        await app.tools.command("import-scene")
        assert.ok(app.scene.globalLight.sunlight)
        assert.ok(!app.scene.night)
        assert.equal(app.scene.outdoors,undefined)
        assert.match(app.tools.render(),/солнечн/i)
        app.tools.input({dataset:{series:"night"},value:"true"})
        assert.ok(!app.scene.night)
        assert.ok(flags["rebreya-gen"].night)
        app.tools.input({dataset:{series:"outdoors"},value:"false"})
        assert.equal(app.scene.outdoors,false)
        assert.equal(flags["rebreya-gen"].outdoors,undefined)
        const preset=app.buildPreset()
        app.loadPreset(JSON.stringify({...preset,scene:{...preset.scene,night:true}}))
        assert.ok(!app.scene.night)
    } finally {canvas.scene=source}
})

test("Отложенные ответы относятся только к выбранному герою", {skip:!existsSync(packDirectory)}, async t=>{
    const app=new App()
    const {tools}=app
    const created=[], messages=[]
    const Input=globalThis.HTMLInputElement
    globalThis.HTMLInputElement=class {}
    t.after(()=>{globalThis.HTMLInputElement=Input})
    const nameField=Object.assign(new HTMLInputElement(),{dataset:{hero:"name"},value:"",closest:()=>null})
    let renders=0
    app.refresh=()=>renders++
    function typeName(value){
        nameField.value=value
        app.onInput({type:"input",target:nameField})
    }
    const save=Promise.withResolvers()
    const read=Promise.withResolvers()
    const started=Promise.withResolvers()
    const original={packs:game.packs,config:globalThis.CONFIG,notify:ui.notifications.info}
    game.packs=heroPackMap(await readPacks())
    const pack=game.packs.get("dnd5e.items")
    const get=pack.getDocuments
    pack.getDocuments=async query=>{started.resolve();await read.promise;return get(query)}
    globalThis.CONFIG={Actor:{documentClass:class {
        constructor(s){Object.assign(this,s);this.items.forEach(i=>i.id=i._id)}
        toObject(){return structuredClone({...this})}
        static async create(s){created.push(s.name);await save.promise;return {name:s.name}}
    }}}
    ui.notifications.info=s=>messages.push(s)
    t.after(()=>{game.packs=original.packs;globalThis.CONFIG=original.config;ui.notifications.info=original.notify})
    await tools.command("load-heroes")
    tools.choose("level","11")
    await t.test("смена комплекта до ответа пака отменяет старый предпросмотр",async()=>{
        const building=tools.command("preview-hero")
        await started.promise
        tools.input({dataset:{heroChoice:"weaponKit"},value:"starting"})
        read.resolve()
        await building
        const before=app.combatants.length
        await tools.command("add-hero")
        assert.equal(app.combatants.length,before)
        assert.ok(!tools.actor && !tools.preview)
        assert.doesNotMatch(app.renderContent(),/data-action="(?:add|save)-hero"/)
    })
    await t.test("ввод имени без потери фокуса отменяет предпросмотр ещё до change",async()=>{
        tools.choose("weaponKit","level")
        const previous=tools.descriptors
        const count=renders
        const building=tools.command("preview-hero")
        typeName("Но")
        typeName("Новое")
        await building
        assert.ok(!tools.actor && !tools.preview)
        assert.equal(tools.options.name,"Новое")
        assert.ok(previous===tools.descriptors)
        assert.equal(renders,count)
        await tools.command("preview-hero")
        assert.equal(tools.actor.name,"Новое")
        typeName("Новое имя")
        await tools.command("save-hero")
        assert.deepEqual(created,[])
        assert.ok(!tools.actor && !tools.preview)
    })
    await t.test("явно выбранное стартовое оружие сохраняется на следующем доступном уровне",async()=>{
        tools.choose("weaponKit","starting")
        tools.choose("level","6")
        await tools.command("preview-hero")
        assert.equal(tools.actor.flags["rebreya-gen"].hero.choices.weaponKit,"starting")
        assert.equal(tools.actor.items.find(i=>i.type==="weapon").name,"Longsword")
    })
    await t.test("завершение сохранения уведомляет о старом герое и не помечает новый черновик",async()=>{
        tools.choose("name","Первый")
        tools.choose("weaponKit","level")
        await tools.command("preview-hero")
        const saving=tools.command("save-hero")
        const count=renders
        typeName("Второй")
        save.resolve()
        await saving
        assert.deepEqual(created,["Первый"])
        assert.match(messages[0],/Первый/)
        assert.equal(tools.saved?.name,undefined)
        assert.equal(renders,count)
        assert.equal(tools.actor,null)
        await tools.command("preview-hero")
        assert.equal(tools.actor.name,"Второй")
        assert.equal(tools.actor.items.find(i=>i.type==="weapon").name,"Longsword +2")
        await tools.command("save-hero")
        assert.deepEqual(created,["Первый","Второй"])
    })
})

test("подпись оружия в группе отличает старый снимок, стартовый и новый комплекты",()=>{
    const source=new App()
    const row={id:"demo",name:"Герой",team:"party",currentHP:22,maxHP:22,AC:13,hero:true,level:11,
        srd:{choices:{}},actions:[{name:"Выстрел",type:"attack",damageFormula:"1d8 + 3",tags:["weaponAttack"]}]}
    for(const [kit,plus,label] of [[null,null,"Оружие из снимка"],["starting",null,"Стартовое оружие"],
        ["level",3,"Оружие +3"],["level",1,"Оружие +1"],["level",null,"Оружие из снимка"]]) {
        const c=structuredClone(row)
        if(kit)c.srd.choices.weaponKit=kit
        if(plus)c.actions[0].srd={weaponBonus:plus}
        const preset={...source.buildPreset(),combatants:[c]}
        const app=new App()
        app.loadPreset(JSON.stringify(preset))
        const before=JSON.stringify(app.buildPreset())
        assert.ok(app.renderCombatants().includes(label),label)
        if(!plus) assert.doesNotMatch(app.renderCombatants(),/Оружие \+3/)
        assert.equal(JSON.stringify(app.buildPreset()),before)
        app.combatants[0].hero=false
        assert.ok(!app.renderCombatants().includes(label))
    }
})
