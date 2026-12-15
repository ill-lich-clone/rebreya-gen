import assert from "node:assert/strict"
import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory,readPacks} from "../heroes/srd-fixture.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {srdTargets} from "../../scripts/srd/effects.mjs"
import {summonIndex} from "../../scripts/srd/summon-catalog.mjs"
import {hand} from "./arcane-hand-fixture.mjs"
import {prepare} from "./summon-fixture.mjs"

const key="arcane-hand",id="iHj5Tkm6HRgXuaWP",uuid="Compendium.dnd5e.monsters.Actor."+id

test("the 2014 spell references exactly the dependent force object, never a standalone creature",
    {skip:!existsSync(packDirectory)},async()=>{
    const {spells,monsters}=await readPacks(["spells","monsters"])
    const spell=spells.find(o=>o._id==="a2KJHCIbY5Mi4Dmn")
    const source=monsters.find(o=>o._id===id)
    assert.ok(!summonIndex.some(p=>p.id===id))
    assert.equal(source.system.attributes.hp.max,0)
    assert.equal(source.prototypeToken.width,2)
    assert.equal(source.prototypeToken.height,2)
    assert.equal(source.system.attributes.ac.flat,20)
    assert.equal(source.system.abilities.str.value,26)
    assert.equal(source.system.abilities.dex.value,10)
    assert.deepEqual(source.items.map(i=>i.system.identifier).sort(),
        ["clenched-fist","forceful-hand","grasping-hand","interposing-hand"])
    const activity=spell.system.activities.dnd5eactivity000
    assert.equal(activity.profiles[0].uuid,uuid)
    assert.equal(activity.bonuses.hp,"@attributes.hp.max")
    const read=(edit=()=>{})=>{
        const s=structuredClone(spell)
        s.id=s._id
        s.system.prepared=1
        s._stats.compendiumSource="Compendium.dnd5e.spells.Item."+s._id
        s.name="Локализация"
        edit(s,s.system.activities.dnd5eactivity000)
        const original=JSON.stringify(s)
        const caster=imported({type:"character",id:"caster",items:[s],system:{details:{level:11},attributes:{
            spellcasting:"int",hp:{value:17,max:42}},abilities:{int:{value:16}},spells:{spell5:{value:1,max:2}}}})
        assert.equal(JSON.stringify(s),original)
        return caster.actions.find(a=>a.srd?.key===key && a.executable && !a.disabled)
    }
    assert.equal(read()?.srd?.handSource,uuid)
    for(const change of [(s,a)=>a.profiles[0].uuid=uuid.replace("dnd5e","other"),(s,a)=>a.disabled=true,
        (s,a)=>a.profiles.push({...a.profiles[0],uuid:"Other"}),(s,a)=>a.bonuses.hp="99",
        s=>s.system.source.rules="2024",s=>s._stats.compendiumSource="Compendium.invalid.spells.Item."+s.id]) {
        assert.ok(!read(change),String(change))
    }
})

test("a Large hand is a separate controlled object with the caster's max HP, not a combatant or a blocker",()=>{
    for(const scene of [null,{}]){
        const c=hand({scene,mode:"fist"})
        const {state,actor,target,sim}=c
        const before=JSON.stringify(state.scene)
        actor.currentHP=7
        const n=state.combatants.length
        assert.ok(c.cast())
        const t=c.object()
        assert.ok(t)
        assert.equal(c.slot(),0)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(c.entry().remaining,10)
        assert.equal(t.sourceUuid,uuid)
        assert.equal(t.hp,actor.maxHP)
        assert.equal(t.AC,20)
        assert.deepEqual(t.size,{width:2,height:2})
        assert.equal(t.depth,2)
        assert.equal(t.abilityMods.str,8)
        assert.equal(t.abilityMods.dex,0)
        assert.equal(state.combatants.length,n)
        assert.ok(actor.concentration && c.entry().concentrationId===actor.concentration.id)
        assert.equal(state.srdHands.size,1)
        assert.ok(sim.distance(state,actor,t)<=120)
        assert.ok(sim.distance(state,t,target)<=5)
        assert.equal(target.currentHP,296)
        if (state.world) {
            assert.ok(state.world.canPlace(t,t.position,state.combatants))
            assert.ok(state.world.canPlace(target,t.position,[]))
        }
        sim.endConcentration(state,actor)
        assert.equal(c.entry(),undefined)
        assert.ok(!state.srdHands?.size)
        assert.ok(!actor.actions.some(a=>a.srd?.follow))
        assert.equal(JSON.stringify(state.scene),before)
    }
})

test("too little space, an invisible destination, a sealed chamber or a wrong profile refuses before payment",()=>{
    const box=[[0,200,2400,200],[0,300,2400,300]].map((c,i)=>({id:"closed"+i,move:20,sight:20,c}))
    for(const scene of [{ceiling:9},{globalLight:false},{walls:box},{walls:[{id:"solid",c:[400,0,400,1500],move:20,sight:20}]},
        {invalid:true}]){
        const c=hand({scene})
        if(scene.invalid)c.action.srd.handSource="Compendium.dnd5e.monsters.Actor.Wrong"
        const previous=c.actor.concentration={id:"prior"}
        assert.equal(c.cast(),false,JSON.stringify(scene))
        assert.equal(c.slot(),1)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(c.actor.concentration===previous)
        assert.equal(c.entry(),undefined)
        assert.ok(!c.state.srdHands?.size)
    }
})

test("previews have no effects, the companion does not share state between runs",()=>{
    const a=hand(),b=hand()
    for(let i=0;i<3;i++) assert.ok(srdTargets(a).includes(a.target))
    assert.ok(!a.state.srdHands)
    assert.equal(a.slot(),1)
    assert.ok(a.cast() && b.cast())
    assert.ok(a.object()!==b.object())
    a.object().hp=1
    assert.equal(b.object().hp,b.actor.maxHP)
})

test("one fist on creation, later one bonus command per turn, no recast even when upcast, expired or out of actions",()=>{
    for(const slot of [5,6,7,8,9]) {
        const c=hand({mode:"fist",slot})
        const dice=4+(slot-5)*2
        assert.ok(c.cast())
        const {actor,target,sim,state}=c
        const cmd=c.entry().follow
        assert.equal(cmd.actionSlot,"bonus")
        assert.equal(target.currentHP,300-dice)
        assert.equal(c.command(),false)
        assert.ok(!actor.bonusSpent)
        c.next()
        actor.bonusSpent=true
        assert.equal(c.command(),false)
        actor.bonusSpent=false
        actor.actionSlotsRemaining=0
        c.roller.die=n=>n===20?20:1
        assert.ok(c.command())
        assert.ok(actor.bonusSpent)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(c.slot(),0)
        assert.equal(target.currentHP,300-3*dice)
        actor.bonusSpent=false
        assert.equal(c.command(),false)
        assert.equal(c.entry().remaining,10)
        sim.endConcentration(state,actor)
        c.next()
        assert.equal(c.use(cmd),false)
        assert.equal(c.slot(),0)
    }
})

test("a subsequent command can move sixty feet toward a new creature and targets from the edge at five, never ten",()=>{
    for(const scene of [{},null]) {
        const c=hand({mode:"fist",scene})
        const {actor,state,sim,target}=c
        if (!scene) target.position.x=7
        assert.ok(c.cast())
        const obj=c.object(),start={...obj,position:{...obj.position}}
        const next={...target,id:"second",name:"second",currentHP:100,position:{...target.position,x:start.position.x+15}}
        target.dead=true
        state.combatants.push(next)
        state.world?.setTokens(state.combatants)
        c.next()
        assert.ok(c.command())
        assert.equal(sim.distance(state,start,obj),55) // nearest cells of two Large footprints
        assert.equal(obj.position.x-start.position.x,12)
        assert.equal(sim.distance(state,obj,next),10)
        assert.equal(next.currentHP,100)
        assert.ok(actor.bonusSpent)
        c.next()
        assert.ok(c.command())
        assert.equal(sim.distance(state,obj,next),5)
        assert.equal(next.currentHP,96)
        assert.equal(c.slot(),0)
    }
})

test("a target beyond casting range can be reached with movement on the casting turn",()=>{
    const c=hand({mode:"fist",scene:null})
    c.target.position.x=37
    assert.ok(c.cast())
    assert.equal(c.target.currentHP,296)
    assert.ok(c.object().position.x>=35)
    const far=hand({mode:"fist",scene:null})
    far.target.position.x=41
    assert.equal(far.cast(),false)
    assert.equal(far.slot(),1)
})

test("cannot open doors or cross walls or levels, can travel vertically and change directions",()=>{
    for(const door of [0,1,2]) {
        const c=hand({mode:"fist",scene:{walls:[{id:"closed",c:[900,0,900,1500],move:20,sight:0,door,ds:0}]}})
        assert.ok(c.cast())
        const at={...c.object().position}
        c.target.position.x=11
        c.next()
        assert.equal(c.command(),false)
        assert.ok(!c.actor.bonusSpent && !c.state.world.doors.get("closed"))
        assert.deepEqual(c.object().position,at)
        assert.equal(c.target.currentHP,296)
    }
    const c=hand({mode:"fist"})
    assert.ok(c.cast())
    c.next()
    c.target.position.levelId="other"
    assert.ok(!c.command())
    c.target.position.levelId="base"
    c.target.position.elevation=70
    assert.ok(c.command())
    assert.equal(c.object().position.elevation,60)
    assert.equal(c.target.currentHP,296)
    c.next()
    assert.ok(c.command())
    assert.equal(c.object().position.elevation,65)
    assert.equal(c.target.currentHP,292)
})

test("a selected known object uses its own AC and HP, never redirects to a creature when absent or destroyed",()=>{
    const tile={id:"panel",width:100,height:100,x:600,y:400,flags:{"rebreya-gen":{object:{name:"Panel",weight:25,ac:16,hp:6}}}}
    const c=hand({mode:"fist",objectId:"tile:panel",scene:{tiles:[tile]}})
    const {state,target}=c,object=state.srdObjects[0]
    const saved=JSON.stringify(state.scene)
    assert.equal(object.AC,16)
    c.roller.die=n=>n===20?5:1
    assert.ok(c.cast())
    assert.equal(object.hp,6)
    c.next()
    c.roller.die=n=>n===20?15:1
    assert.ok(c.command())
    assert.equal(object.hp,2)
    c.next()
    assert.ok(c.command())
    assert.ok(!state.srdObjects.includes(object))
    c.next()
    assert.equal(c.command(),false)
    assert.ok(!c.actor.bonusSpent)
    assert.equal(target.currentHP,300)
    assert.equal(JSON.stringify(state.scene),saved)
    const missing=hand({mode:"fist",objectId:"tile:panel"})
    assert.equal(missing.cast(),false)
    assert.equal(missing.slot(),1)
})

test("the older projections keep their own prices, reach and position model",()=>{
    for (const [spell,slot] of [["spiritual-weapon",2],["arcane-sword",7]]) {
        const c=prepare(spell,{slot,scene:{x:5}})
        c.target.AC=1
        c.roller.die=n=>n===20?15:1
        assert.ok(c.cast(),spell)
        const entry=c.actor.srdEffects.find(e=>e.key===spell)
        const first=c.target.currentHP
        assert.ok(first<c.target.maxHP)
        assert.equal(entry.position.x,5)
        assert.ok(!c.state.srdHands)
        c.next()
        c.target.position.x=12
        assert.ok(c.sim.resolveTurnAction(c.state,c.actor,entry.follow,c.roller,c.roundStats))
        assert.equal(entry.position.x,9)
        assert.equal(c.target.currentHP,first)
        assert.equal(c.actor.spellSlots[slot].value,0)
    }
})

test("an automatic hand selects between damage, protection, releasing an ally and stopping a fast archer",async()=>{
    const {attack}=await import("./vertical-scene.mjs")
    for (const mode of ["fist","push","guard","grasp"]) {
        const c=hand()
        if (mode==="guard") c.actor.currentHP=25
        if (mode==="push") c.target.srdHold={target:c.actor}
        if (mode==="grasp") {
            c.target.speed=50
            c.target.actions=[attack(120)]
        }
        assert.ok(c.cast())
        assert.equal(c.entry().mode,mode)
        if (mode==="push")assert.equal(c.target.position.x,13)
        if (mode==="grasp"){
            c.next()
            assert.ok(c.command())
            assert.equal(c.target.currentHP,293)
        }
        if (mode==="guard")assert.equal(c.state.world.cover(c.target,c.actor),2)
        if (mode==="fist")assert.equal(c.target.currentHP,296)
    }
    const finish=hand()
    finish.target.currentHP=3
    finish.actor.currentHP=15
    assert.ok(finish.cast())
    assert.equal(finish.entry().mode,"fist")
})

test("changing commands updates the frame and releases the old enemy on the same turn",async()=>{
    const {frameLabel}=await import("../../scripts/combat/replay-labels.mjs")
    const {fighter}=await import("./duel.mjs")
    const other=fighter("other","enemy",[])
    other.position={x:8,y:8,elevation:0,levelId:"base"}
    other.start=true
    const c=hand({mode:"guard",extra:[other]})
    c.state.options.showDebugRun=true
    other.hidden=true
    assert.ok(c.cast())
    assert.ok(c.entry().guard===c.target)
    c.next()
    c.target.hidden=true
    other.hidden=false
    assert.ok(c.command("guard"))
    assert.ok(c.entry().guard===other)
    assert.ok(!c.target.srdGuards)
    assert.equal(c.state.world.cover(other,c.actor),2)
    c.next()
    assert.ok(c.command("push","e"))
    assert.ok(!other.srdGuards)
    const frames=c.state.events.filter(e=>e.type==="spellPosition")
    assert.equal(frames.length,3)
    assert.equal(frames[2].mode,"push")
    assert.ok(frameLabel(frames[0]).includes("Преграждающая длань"))
    const label=frameLabel(frames[2])
    assert.ok(label.includes("Могучая длань") && label.includes("120") && label.includes(String(c.object().position.x)),label)
})

test("the spell probe on a single level verifies a real controlled object as well as damage",async()=>{
    const {testEncounter,snapshot,outcomes,trigger,expectedOutcome}=await import("../../tools/combat-spell-checks.mjs")
    for(const mode of ["guard","fist"]) {
        const {actor,action}=hand({mode})
        const c=testEncounter(actor,action,key),before=snapshot(c),row={}
        assert.ok(trigger(c,[],row),mode)
        const e=actor.srdEffects.find(e=>e.key===key)
        assert.equal(e.mode,mode)
        if (mode==="guard") {
            assert.ok(e.screen)
            assert.equal(c.state.world.cover(c.target,actor),2)
            continue
        }
        assert.equal(expectedOutcome(key),"damage")
        assert.ok(outcomes(c,before).includes("damage"))
        const frame=c.state.events.find(e=>e.type==="spellPosition")
        for (const [source,prop,value] of [[e.hand,"hp",1],[e.hand,"sourceUuid","fake"],[e.hand,"AC",10],[e,"follow",null],
            [e.hand,"position",{x:18,y:5}],[frame,"mode","guard"],[actor,"concentration",null]]) {
            const old=source[prop]
            source[prop]=value
            assert.ok(!outcomes(c,before).includes("damage"),prop)
            source[prop]=old
        }
        assert.ok(outcomes(c,before).includes("damage"))
    }
})

test("AI uses control against force immunity and can attack a selected prop, preparing placement just once per turn",async()=>{
    const {srdActionScore}=await import("../../scripts/srd/effects.mjs")
    const tile={id:"d",width:100,height:100,x:600,y:400,flags:{"rebreya-gen":{object:{name:"Box",weight:25,ac:14,hp:60}}}}
    for(const mode of ["grasp","guard","push","fist"]){
        const c=hand({mode,scene:{tiles:[tile]},objectId:mode==="fist"?"tile:d":undefined})
        const {state,sim,actor,roller,roundStats}=c
        c.target.immunities=["force"]
        const score=srdActionScore({...c})
        assert.ok(Number.isFinite(score) && score>0,mode+" "+score)
        let count=0
        const place=state.world.placement
        state.world.placement=(...args)=>{count++;return place(...args)}
        sim.takeTurn(state,actor,roller,roundStats)
        assert.equal(count,1,mode)
        assert.equal(c.entry()?.mode,mode)
        assert.equal(c.slot(),0)
        if (mode==="fist") assert.equal(state.srdObjects[0].hp,56)
        if (mode==="guard") {
            c.next()
            const cmd=c.entry().follow
            assert.equal(srdActionScore({...c,action:cmd}),0)
            assert.ok(!actor.bonusSpent && c.entry().screen)
        }
    }
})

test("automatic control keeps a finishing squeeze against force immunity, honoring the resistance setting",async()=>{
    const {srdActionScore}=await import("../../scripts/srd/effects.mjs")
    for (const enabled of [true,false]) {
        const c=hand()
        c.state.options.useResistances=enabled
        c.target.immunities=["force"]
        if (!enabled) {
            assert.ok(c.cast())
            assert.equal(c.entry().mode,"fist")
            assert.equal(c.target.currentHP,296)
            continue
        }
        assert.ok(srdActionScore({...c})>0)
        assert.ok(c.cast())
        assert.equal(c.entry().mode,"grasp")
        c.next()
        c.target.currentHP=7
        assert.ok(srdActionScore({...c,action:c.entry().follow})>0)
        assert.ok(c.command())
        assert.equal(c.target.currentHP,0)
        assert.equal(c.entry().mode,"grasp")
        assert.ok(c.actor.bonusSpent)
    }
})
