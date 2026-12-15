import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {attack} from "./vertical-scene.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {srdEvent,resolveSrdAction,srdActionScore} from "../../scripts/srd/effects.mjs"
import {moveObject} from "../../scripts/srd/telekinesis.mjs"
import {dropObject,recoverObject} from "../../scripts/srd/objects.mjs"

const pos=(x,y=2,elevation=0)=>({x,y,levelId:"base",elevation})
const token=(x,y,z)=>({position:pos(x,y,z)})
const tile=(x=2,id="gem",props={})=>({id,x:x*100,y:200,width:100,height:100,flags:{"rebreya-gen":{object:{weight:1,...props}}}})
function lightScene(key,opts={}) {
    const c=verticalScene([key],{globalLight:false,x:12,...opts})
    const {actor,action,target,state,sim,roller,roundStats}=c
    actor.senses={darkvision:120}
    const cast=(args={},other=action,t=actor)=>{
        Object.assign(other.srd,args)
        return resolveSrdAction({...c,actor:t,action:other})
    }
    const source=(k=key)=>state.srdZones?.find(e=>e.key===k)
    const light=(x,y,z)=>state.world.illumination(token(x,y,z))
    const move=(t,x,y=2)=>{
        t.position=pos(x,y)
        sim.moved(state,t,roller,roundStats,5)
    }
    const cover=(covered,t=actor)=>srdEvent({...c,actor:t},"coverLight",{entry:source(),covered})
    return {...c,cast,light,move,cover,source}
}
test("a cast on a loose tile stays at the tile and respects covering, distance and the one interaction per turn",()=>{
    for(const key of ["light","continual-flame","daylight","darkness"]) {
        const {actor,state,cast,source,light,move,cover}=lightScene(key,{tiles:[tile()]})
        const before=structuredClone(state.scene)
        assert.ok(cast({objectId:"tile:gem"}),key)
        assert.equal(source().zone.position.x,2,key)
        if (key==="continual-flame") assert.equal(source().remaining,Infinity)
        const on=key==="darkness"?"magicalDarkness":"bright"
        assert.equal(light(2),on)
        assert.ok(cover(true))
        assert.equal(light(2),"dark")
        assert.ok(!cover(false))
        assert.ok(!source().removed)
        move(actor,19)
        state.srdTurn++
        assert.ok(!cover(false))
        move(actor,1)
        assert.ok(cover(false))
        assert.equal(light(2),on)
        move(actor,21)
        assert.equal(light(21),key==="daylight"?"dim":"dark")
        assert.deepEqual(state.scene,before)
    }
})
test("a named held source follows its owner through disarm and pickup, light can be dismissed for one action",()=>{
    const c=lightScene("light")
    const {actor,state,cast,light,source,move,sim,roller,roundStats}=c
    const baton={sourceId:"rod",name:"Rod",metal:true}
    actor.srd.heldObjects=[baton]
    assert.ok(cast({carrierId:actor.id,heldId:"rod"}))
    move(actor,11)
    assert.equal(light(11),"bright")
    assert.equal(light(1),"dark")
    assert.ok(dropObject(c,actor,baton))
    move(actor,20)
    assert.equal(light(11),"bright")
    assert.equal(light(20),"dark")
    move(actor,10)
    recoverObject(c)
    assert.equal(state.srdObjects.length,0)
    move(actor,1)
    assert.equal(light(1),"bright")
    state.srdTurn++
    actor.actionSlotsRemaining=1
    const dismiss=source().follow
    assert.equal(dismiss.actionSlot,"action")
    assert.equal(srdActionScore({...c,action:dismiss}),0)
    assert.ok(sim.resolveTurnAction(state,actor,dismiss,roller,roundStats))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!source())
    assert.equal(light(1),"dark")
})
test("Light on a hostile item allows Dexterity, Darkness and Daylight refuse another holder's item",()=>{
    for(const key of ["light","darkness","daylight"]) {
        for(const pass of [true,false]) {
            const {target,actor,cast,source,roller,light}=lightScene(key,{x:2})
            target.srd.heldObjects=[{sourceId:"other",name:"Other"}]
            roller.d20=()=>pass ? 20 : 1
            assert.equal(!!cast({carrierId:target.id,heldId:"other"}),key==="light")
            assert.equal(!!source(),key==="light" && !pass)
            assert.equal(light(2),key==="light" && !pass?"bright":"dark")
            if(key!=="light") assert.ok(Object.values(actor.spellSlots).every(s=>s.value===s.max))
        }
    }
})
test("recasting Light replaces its source, no stale dismissal can turn off the new light",()=>{
    const {cast,actor,source,light,state}=lightScene("light",{tiles:[tile()]})
    assert.ok(cast())
    const first=source()
    state.srdTurn++
    assert.ok(cast({objectId:"tile:gem"}))
    assert.ok(first.removed)
    assert.ok(source()!==first)
    assert.equal(state.srdZones.length,1)
    assert.ok(!actor.actions.includes(first.follow))
    assert.ok(!cast({},first.follow))
    assert.equal(light(2),"bright")
})
test("source size, wall obstruction, range and unknown item are checked before payment",()=>{
    for(const which of ["big","far","wall","stale"]) {
        const t=tile(which==="far"?18:2)
        if (which==="big") t.width=400
        const walls=which==="wall"?[{id:"w",c:[200,0,200,1500],move:20,sight:20,light:20}]:[]
        const {actor,cast}=lightScene("light",{tiles:[t],walls})
        assert.ok(!cast({objectId:which==="stale"?"wrong":"tile:gem"}),which)
        assert.ok(!actor.actionSpent)
    }
})
test("darkness travels around the corner inside its radius, without leaking past a sealed light wall",()=>{
    for(const end of [320,1500]) {
        const walls=[{id:"w",c:[700,0,700,end],move:20,sight:20,light:20}]
        const {cast,light,source}=lightScene("darkness",{x:5,walls})
        assert.ok(cast({lightPoint:pos(6)}))
        assert.equal(source().zone.position.x,6)
        assert.equal(light(8),end===320?"magicalDarkness":"dark")
    }
})

test("a light on a breakable prop follows telekinesis and ends when the prop is dispelled or destroyed",()=>{
    for (const key of ["dispel-magic","shatter"]) {
        const c=lightScene("light",{tiles:[tile(2,"gem",{hp:1})],enemy:[key]})
        const {actor,target,state,source,light,cast}=c
        assert.ok(cast({objectId:"tile:gem"}))
        const item=state.srdObjects[0],old=source()
        assert.ok(moveObject(c,{object:item,position:pos(12)}))
        assert.equal(light(12),"bright")
        assert.equal(light(1),"dark")
        actor.position=pos(11)
        target.senses={darkvision:120}
        const action=target.actions.find(a=>a.srd?.key===key)
        state.srdTurn++
        assert.ok(cast(key==="dispel-magic"?{objectId:item.id}:{},action,target),key)
        assert.equal(state.srdObjects.includes(item),key==="dispel-magic")
        assert.ok(old.removed,key)
        assert.ok(!item.srdEffects?.includes(old))
        assert.equal(light(12),"dark")
    }
})
test("a covered light is not dispelled by darkness until it is revealed",()=>{
    const {cast,cover,source,state,target,light}=lightScene("light",{tiles:[tile()],enemy:["darkness"]})
    assert.ok(cast({objectId:"tile:gem"}))
    assert.ok(cover(true))
    state.srdTurn++
    assert.ok(cast({lightPoint:pos(3)},target.actions.find(a=>a.srd?.key==="darkness"),target))
    assert.equal(light(2),"magicalDarkness")
    assert.ok(source())
    state.srdTurn++
    assert.ok(cover(false))
    assert.ok(!source())
    assert.equal(light(2),"magicalDarkness")
})

test("a carried light does not stay behind during banishment or a blink into the Ethereal Plane",()=>{
    for(const key of ["banishment","blink"]) {
        const c=lightScene("light",{enemy:[key]})
        const {cast,target,actor,state,light,roller}=c
        target.position=pos(2)
        target.srd.heldObjects=[{sourceId:"hat"}]
        roller.d20=()=>1
        assert.ok(cast({carrierId:target.id,heldId:"hat"}))
        const spell=target.actions.find(a=>a.srd?.key===key)
        if (key==="banishment") {
            actor.actions.push(spell)
            state.srdTurn++
            assert.ok(cast({},spell))
            assert.ok(target.srdIsolated)
            assert.equal(light(2),"dark")
            c.sim.endConcentration(state,actor,{})
        } else {
            assert.ok(cast({},spell,target))
            roller.d20=()=>15
            srdEvent({...c,actor:target},"end")
            assert.equal(light(2),"dark")
            srdEvent({...c,actor:target},"start")
        }
        assert.equal(light(2),"bright")
    }
})
test("AI saves its action in an already bright room",()=>{
    for(const key of ["light","continual-flame","daylight","dancing-lights"]) {
        assert.equal(srdActionScore(lightScene(key,{globalLight:true})),0,key)
        assert.ok(srdActionScore(lightScene(key))>0,key)
    }
})

test("a darkvision caster lights up a visible foe for two allies, without granting information about hidden enemies",()=>{
    for(const key of ["light","daylight","continual-flame","dancing-lights"]) {
        const extra=[fighter("p1","party"),fighter("p2","party")]
        extra.forEach((p,i)=>{p.position=pos(i+1,3)})
        const c=lightScene(key,{x:6,extra})
        const {sim,actor,state,target,action}=c
        extra.forEach((p,i)=>{
            p.engaged=true
            p.actions.push(attack())
        })
        const strike=new CombatActionModel({id:"hit",name:"hit",type:"attack",range:60,damageFormula:"11",attackBonus:12,tags:["weaponAttack","ranged"]})
        actor.actions.push(strike)
        assert.ok(extra.every(t=>!state.world.canSee(t,target)))
        const assistance=srdActionScore(c)
        assert.equal(sim.immediateAction(state,actor),action,key)
        target.hidden=true
        assert.ok(assistance>srdActionScore({...c}),key)
        target.hidden=false
        extra.forEach(p=>p.senses={darkvision:120})
        assert.equal(sim.immediateAction(state,actor),strike,key)
        extra.forEach(p=>p.senses={})
        assert.ok(c.cast())
        assert.ok(extra.every(t=>state.world.canSee(t,target)),key)
    }
})
