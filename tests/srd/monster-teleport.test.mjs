import test from "node:test"
import assert from "node:assert/strict"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {canSee,attach,detach,has} from "../../scripts/srd/core.mjs"
import {srdEvent,resolveSrdAction,srdTargets} from "../../scripts/srd/effects.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const pack=existsSync(packDirectory)?test:test.skip
const key="monster-teleport"
const solo=[["Marilith",0],["Nalfeshnee",0],["Balor",0],["Solar",1],["Androsphinx",2],["Gynosphinx",2]]
const pos=(x,y=2,z=0)=>({x,y,elevation:z,levelId:"base"})
const wall={id:"gate",c:[900,0,900,1500],move:20,sight:20,door:1,ds:0}
const trial=(npc,opts={})=>power(npc,key,{x:21,...opts})
const ally=(id,x,y,props={})=>fighter(id,"party",[],{position:pos(x,y),engaged:true,...props})
const destination=(c,p)=>{c.action.srd.destination=p;return c}
const within=(c,t,p,n)=>c.sim.distance(c.state,t,{position:p,size:{width:1,height:1}})<=n

for(const [name,legendary] of solo){
    pack(name+" can teleport across a transparent obstruction using only its own action type",async()=>{
        const c=trial(await monster(name),{walls:[{...wall,door:0,sight:0}]})
        const {actor,sim,action,state,target}=c
        assert.ok(action && c.available())
        assert.equal(action.range,120)
        assert.equal(action.actionSlot,legendary?"legendary":"action")
        assert.equal(action.legendaryCost,legendary || 1)
        assert.ok(!action.tags.includes("spell") && !action.consumesSpellSlot)
        assert.ok(!state.world.lineOfEffect(actor,target) && canSee(c,actor,target))
        destination(c,pos(15))
        actor.srdRunUp={feet:15,position:actor.position}
        const hp=target.currentHP
        const left=actor.movementSpent=10
        if (legendary) {
            actor.legendaryActionsRemaining=legendary-1
            assert.ok(!sim.chooseLegendaryAction(state,actor)?.srd?.teleport)
            actor.legendaryActionsRemaining=legendary
            sim.resolveLegendaryActions(state,target,dice(.6),c.roundStats)
            assert.equal(actor.legendaryActionsRemaining,0)
            assert.equal(actor.actionSlotsRemaining,1)
        } else {
            assert.ok(c.use())
            assert.equal(actor.actionSlotsRemaining,0)
        }
        assert.equal(actor.position.x,15)
        assert.equal(actor.movementSpent,left)
        assert.ok(!actor.srdRunUp)
        assert.equal(target.currentHP,hp)
        assert.equal(actor.resourcesUsed,0)
    })

    pack(name+" respects doors, occupied footprints, floor height and the sight requirement",async()=>{
        const c=trial(await monster(name),{walls:[wall]})
        const {actor,state}=c
        assert.ok(c.action)
        const scene=structuredClone(state.scene)
        destination(c,pos(15))
        assert.equal(c.score(),0)
        assert.ok(!c.use())
        assert.ok(state.world.door("gate",true,actor,state.combatants,100))
        for(const p of [pos(21),pos(-1),pos(23.8),pos(14,2,149),{...pos(14),levelId:"wrong"},{x:NaN,y:4}]){
            destination(c,p)
            assert.ok(!c.use())
            assert.equal(actor.actionSlotsRemaining,1)
        }
        destination(c,pos(15))
        assert.ok(c.candidates().length)
        assert.deepEqual(state.scene,scene)
    })
}

pack("teleport uses the documented source and configured distance, preserving unrelated activities",async()=>{
    const d=await rawMonster("Marilith")
    function build(patch) {
        const sheet=structuredClone(d)
        const i=sheet.items.find(o=>o.system.identifier==="teleport")
        const a=Object.values(i.system.activities)[0]
        patch(i,a,sheet)
        return trial(FoundryActorAdapter.fromActor(sheet,{team:"party"}))
    }
    for (const patch of [
        (i,a)=>a.disabled=true,
        (i,a)=>a.activation.type="bonus",
        (i,a)=>a._id="somewhereElse",
        i=>i.system.source.rules="2024",
        i=>i._stats.compendiumSource="Compendium.foreign.monsterfeatures.PPzVD90vab60FqCt",
        (i,a,s)=>s._stats={compendiumSource:"Compendium.dnd5e.monsters.Actor.G9PENY6nw0xRxCJW"}
    ]) assert.ok(!build(patch).action)
    const c=build((i,a)=>a.range.value="20")
    assert.equal(c.action.range,20)
    destination(c,pos(15))
    assert.ok(!c.use())
    destination(c,pos(5))
    assert.ok(c.use())
})

test("a summoned unicorn transports three visible willing allies to known ground, once only",()=>{
    const extra=[ally("one",3,2),ally("two",3,3),ally("three",2,4),ally("four",1,4)]
    const c=trial("unicorn",{extra,walls:[wall]})
    const {actor,action,state}=c
    assert.ok(action)
    assert.equal(action.range,5280)
    destination(c,pos(15))
    action.srd.passengerIds=extra.slice(0,3).map(a=>a.id)
    const before=structuredClone(state.scene)
    const positions=[]
    const move=c.sim.moved.bind(c.sim)
    c.sim.moved=(...args)=>{
        positions.push([actor,...extra.slice(0,3)].map(t=>t.position.x))
        return move(...args)
    }
    assert.ok(c.use())
    assert.equal(actor.position.x,15)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(positions.length,4)
    assert.ok(positions.every(row=>row.every(x=>x>9)))
    for (const t of [actor,...extra.slice(0,3)]) {
        assert.ok(state.world.canPlace(t,t.position))
        assert.ok(c.sim.distance(state,t,actor)<=5)
    }
    assert.equal(extra[3].position.x,1)
    c.next()
    assert.ok(!c.available() && !c.use())
    assert.deepEqual(state.scene,before)
})

test("impossible passenger declarations cannot spend a unicorn's daily use",()=>{
    const extra=[ally("close",3,2),ally("far",6,1),ally("dead",3,3,{currentHP:0,dead:true}),ally("hidden",2,4,{hidden:true})]
    const c=trial("unicorn",{extra})
    destination(c,pos(15))
    for (const ids of [["close","close"],["missing"],["far"],["dead"],["hidden"],[c.target.id],[c.actor.id],["1","2","3","4"],"close"]){
        c.action.srd.passengerIds=ids
        assert.ok(!c.use(),String(ids))
        assert.equal(c.actor.resourcesUsed,0)
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})

test("unnoticed obstruction consumes the attempt without telefragging or revealing its occupant",()=>{
    const unseen=ally("unseen",15,3,{hidden:true})
    const c=trial("unicorn",{extra:[unseen]})
    destination(c,pos(15))
    const hp=c.actor.currentHP
    assert.ok(c.candidates().length && c.use())
    assert.equal(c.actor.position.x,1)
    assert.equal(c.actor.currentHP,hp)
    assert.equal(c.actor.resourcesUsed,1)
    assert.ok(unseen.hidden)
})

pack("a unicorn's actual sheet shares its daily price with the summoned copy's rule",async()=>{
    const c=trial(await monster("Unicorn"))
    assert.equal(c.action.srd.key,key)
    assert.equal(c.action.range,5280)
    destination(c,pos(14))
    assert.ok(c.use())
    assert.equal(c.actor.resourcesUsed,1)
    c.next()
    assert.ok(!c.use())
})

pack("a melee monster closes a large gap exactly once and prefers walking and attacking nearby",async()=>{
    const c=trial(await monster("Marilith"))
    const {sim,state,actor,target}=c
    const place=state.world.placement.bind(state.world)
    let builds=0,probes=0
    state.world.placement=(...args)=>{
        const f=place(...args)
        ++builds
        return p=>{probes++;return f(p)}
    }
    assert.ok(sim.playTurn(state,actor,dice(.75),c.roundStats))
    assert.ok(actor.actionUses[c.action.name]===1 && sim.distance(state,actor,target)<=10)
    assert.equal(actor.movementSpent,0)
    assert.ok(builds<=3 && probes<=100,"unexpected search size "+builds+"/"+probes)
    assert.equal(c.score(),0)
    const near=trial(await monster("Marilith"),{x:7})
    assert.equal(near.score(),0)
    const hp=near.target.currentHP
    assert.ok(near.sim.playTurn(near.state,near.actor,dice(.6),near.roundStats))
    assert.ok(near.target.currentHP<hp && !near.actor.actionUses[near.action.name])
})

pack("without a legal landing the search is bounded, and creatures cannot use unseen enemies as beacons",async()=>{
    const c=trial(await monster("Marilith"))
    let calls=0
    c.state.world.placement=()=>()=>{++calls;return false}
    assert.ok(!c.candidates().length)
    assert.ok(calls>0 && calls<=100,calls)
    calls=0
    c.target.hidden=true
    assert.ok(!c.candidates().length)
    assert.equal(calls,0)
})

pack("a monster escapes a grapple, moving its own light without an opportunity attack",async()=>{
    const c=trial(await monster("Nalfeshnee"),{x:3})
    const {actor,target,action}=c
    target.actions=[]
    const source={...c,actor:target,action:{id:"hold",type:"attack",range:5,tags:[]}}
    actor.conditions.push({id:"grappled",sourceActionId:"hold",sourceCombatantId:target.id})
    target.srdHold=attach(source,actor,{key:"grapple",condition:"grappled",reach:5,onDetach(){delete target.srdHold}})
    const glow=attach({...c,actor,action:{id:"lamp",tags:[]}},actor,
        {key:"light",zone:{kind:"light",radius:10,position:{...actor.position}},follows:true,anchor:actor})
    let attacks=0
    c.sim.resolveAttackDamage=()=>{attacks++;return true}
    assert.ok(c.score()>0)
    assert.ok(c.use())
    assert.equal(attacks,0)
    assert.ok(!target.srdHold && !has(actor,"grappled"))
    assert.deepEqual(glow.zone.position,actor.position)
    assert.ok(!actor.actionUses["Multiattack"] && actor.actionUses[action.name]===1)
})

test("a unicorn retreats with a wounded friend but cannot infer an enemy behind a closed gate",()=>{
    const passenger=ally("hurt",2,4,{currentHP:5})
    const c=trial("unicorn",{x:3,extra:[passenger]})
    assert.ok(c.score()>0)
    assert.ok(c.use())
    assert.ok(c.sim.distance(c.state,c.actor,c.target)>=20)
    assert.ok(c.sim.distance(c.state,passenger,c.actor)<=5)
    const other=trial("unicorn",{walls:[wall]})
    other.actor.currentHP=5
    assert.ok(!other.candidates().length)
    assert.ok(!other.use())
    assert.equal(other.actor.resourcesUsed,0)
})

test("the unicorn and passengers check their own escape from a forcecage after the price is paid",()=>{
    for(const [self,guest] of [[false,true],[true,false],[true,true]]) {
        const mate=ally("trapped",3,2)
        const mage=fighter("mage","enemy",["forcecage"],{position:pos(8),engaged:true})
        const c=trial("unicorn",{extra:[mate,mage]})
        const {actor,action}=c
        mage.engaged=true
        const cage=mage.actions.find(a=>a.srd?.key==="forcecage")
        cage.srd.forceMode="cage"
        assert.ok(resolveSrdAction({...c,actor:mage,action:cage}))
        actor.saveBonuses.cha=self?40:-30
        mate.saveBonuses.cha=guest?40:-30
        destination(c,pos(16))
        action.srd.passengerIds=[mate.id]
        assert.ok(c.use())
        assert.equal(actor.resourcesUsed,1)
        assert.equal(actor.position.x,self?16:1)
        assert.equal(mate.position.x!==3,self && guest)
    }
})

test("antimagic blocks the origin and destination without wasting the daily charge",()=>{
    const mage=fighter("magic","enemy",["antimagic-field"],{position:pos(14),engaged:true})
    const c=trial("unicorn",{extra:[mage]})
    const {state,actor,sim}=c
    mage.engaged=true
    destination(c,pos(15))
    const action=mage.actions.find(a=>a.srd?.key==="antimagic-field")
    assert.ok(resolveSrdAction({...c,actor:mage,action}))
    assert.ok(c.available() && !c.use())
    mage.position=pos(3)
    sim.moved(state,mage,c.roller,c.roundStats,5)
    assert.ok(!c.available() && !c.use())
    assert.equal(actor.resourcesUsed,0)
    sim.endConcentration(state,mage,{reason:"test"})
    assert.ok(c.use())
})

test("presets reject invalid destinations and duplicate travelers on a unicorn",()=>{
    const c=trial("unicorn")
    const parse=srd=>readPreset(JSON.stringify({combatants:[{actions:[{...c.action,srd:{...c.action.srd,...srd}}]}]}),true)
    assert.doesNotThrow(()=>parse({destination:pos(10),passengerIds:["ally"]}))
    for (const bad of [{destination:{x:"1",y:0}},{destination:{...pos(4),levelId:4}},
        {passengerIds:["a","b","c","d"]},{passengerIds:["dup","dup"]},{passengerIds:[""]}])
        assert.throws(()=>parse(bad))
})

for(const name of ["Marilith","Balor"]) pack(name+" measures transfer distance from the same point of its footprint",async()=>{
    const c=trial(await monster(name))
    c.action.range=20
    destination(c,pos(6))
    assert.ok(!c.use(),"a five-cell shift exceeds twenty feet")
    assert.equal(c.actor.actionSlotsRemaining,1)
    destination(c,pos(5))
    assert.ok(c.use())
    assert.equal(c.actor.position.x,5)
})

test("grounded unicorn and passenger fall after appearing above a floor, one reaction can save both",()=>{
    for(const protect of [false,true]){
        const mage=fighter("mage","party",protect?["feather-fall"]:[],{position:pos(3),engaged:true})
        const c=trial("unicorn",{extra:[mage]})
        const {actor,action}=c
        const before=[actor.currentHP,mage.currentHP]
        destination(c,pos(14,2,30))
        action.srd.passengerIds=[mage.id]
        assert.ok(c.use())
        for(const [i,t] of [actor,mage].entries()){
            assert.ok(t.position.x>10)
            assert.equal(t.position.elevation,0)
            assert.equal(t.currentHP<before[i],!protect)
            assert.equal(!!has(t,"prone"),!protect)
        }
        assert.equal(mage.reactionAvailable===false,protect)
    }
})

pack("a balor can take flight when teleporting upwards, then land again",async()=>{
    const c=trial(await monster("Balor"))
    const {actor}=c
    const hp=actor.currentHP
    destination(c,pos(9,2,30))
    assert.ok(c.use())
    assert.equal(actor.position.elevation,30)
    assert.ok(actor.flying)
    assert.equal(actor.currentHP,hp)
    c.next()
    destination(c,pos(12))
    assert.ok(c.use())
    assert.equal(actor.position.elevation,0)
    assert.ok(!actor.flying)
})
