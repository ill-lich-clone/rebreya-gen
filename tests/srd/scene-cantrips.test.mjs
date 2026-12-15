import test from "node:test"
import assert from "node:assert/strict"
import {srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"

const flame=(id="torch",x=250,type="torch")=>({id,x,y:250,config:{bright:30,animation:{type}}})
const cast=(c,action=c.action)=>c.sim.resolveTurnAction(c.state,c.actor,action,c.roller,c.roundStats)
const camp=(key,opts={})=>{
    const c=verticalScene([key],{globalLight:false,lights:[flame()],x:5,...opts})
    c.actor.senses.darkvision=60
    return c
}
test("a fire cantrip changes sight for a real advantage, declines a useless cast in daylight or under a second lamp",()=>{
    for(const key of ["druidcraft","prestidigitation"]) for(const kind of ["night","day","lamp","darkvision","friend"]) {
        const extra=kind==="friend"?[fighter("ally","party",[],{position:{x:1,y:3,levelId:"base"}})]:[]
        const c=camp(key,{globalLight:kind==="day",extra,lights:kind==="lamp"?[flame(),flame("lamp",350,"none")]:[flame()]})
        const {state,actor,target}=c
        if (kind==="darkvision") target.senses.darkvision=60
        const s=structuredClone(state.scene)
        const before=state.world.sightRevision
        assert.equal(srdActionScore(c)>0,kind==="night",key+"/"+kind)
        assert.equal(state.world.extinguished.size,0)
        assert.equal(state.world.sightRevision,before)
        assert.equal(state.world.canSee(target,actor),true)
        if (kind==="night") {
            assert.ok(cast(c))
            assert.ok(state.world.sightRevision>before)
            assert.ok(state.world.canSee(actor,target))
            assert.ok(!state.world.canSee(target,actor))
            assert.equal(srdActionScore(c),0)
        }
        assert.deepEqual(state.scene,s)
    }
})
test("a carrier's flame moves with the token, can be relit and obeys range, level, walls, and GM hiding",()=>{
    for (const mode of ["near","far","wall","hidden","negative","level"]) {
        const walls=mode==="wall"?[{id:"w",c:[200,0,200,1500],move:20,sight:0}]:[]
        const c=camp("prestidigitation",{lights:[],x:3,walls})
        const {actor,target,state}=c
        target.light={flame:true,bright:30,dim:30,negative:mode==="negative",angle:360}
        if (mode==="far") target.position.x=4
        if (mode==="hidden") target.hidden=true
        if (mode==="level") target.position.levelId="upstairs"
        state.world.setTokens(state.combatants)
        if (mode!=="near") {
            assert.deepEqual(srdTargets(c),[],mode)
            continue
        }
        assert.equal(state.world.illumination(actor),"bright")
        assert.ok(cast(c))
        assert.ok(state.world.extinguished.has(target.id))
        assert.equal(state.world.illumination(actor),"dark")
        actor.senses.darkvision=0
        actor.memory.set(target.id,{position:{...target.position},size:target.size})
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        state.srdTurn++
        target.position.x=2
        assert.ok(cast(c))
        assert.equal(state.world.illumination(actor),"bright")
        assert.ok(state.world.canSee(actor,target))
        assert.equal(state.world.extinguished.size,0)
    }
})
test("explicit fire control cannot change an unrelated lamp, has no effect through walls, and preserves the snapshot",()=>{
    const c=camp("druidcraft",{lights:[flame(),flame("far",850),flame("plain",350,"none"),flame("flame",450)],
        walls:[{id:"w",c:[400,0,400,1500],move:20,sight:20}]})
    const {state,actor,action}=c
    for(const id of ["plain","flame","far","missing"]) {
        action.srd.lightId=id
        assert.ok(!cast(c))
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(state.world.extinguished.size,0)
    }
    action.srd.lightId="torch"
    action.srd.ignite=true
    assert.ok(!cast(c))
    action.srd.ignite=false
    assert.ok(cast(c))
    assert.deepEqual([...state.world.extinguished],["torch"])
    assert.equal(state.scene.lights.length,4)
})

import {effect} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
const gate=(id="door",x=500,extra={})=>({id,door:1,ds:0,move:20,sight:20,light:20,c:[x,0,x,1500],...extra})
const room=(key,opts={})=>verticalScene([key],{x:12,walls:[gate()],...opts})
const again=c=>{
    c.state.round++
    c.actor.turnActionSpent=c.actor.bonusSpent=false
    c.actor.actionSlotsRemaining=1
    c.actor.turnSpellCast={}
    srdEvent(c,"start")
}
test("Mage Hand appears for one action and operates the door on a later action, without casting again",()=>{
    const c=room("mage-hand")
    const {actor,state}=c
    const initial=structuredClone(state.scene)
    assert.ok(cast(c))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!state.world.doors.get("door"))
    const hand=effect(actor,"mage-hand")
    assert.ok(hand?.follow)
    assert.equal(hand.remaining,10)
    assert.ok(!cast(c,hand.follow))
    again(c)
    assert.equal(srdActionScore(c),0)
    assert.ok(srdActionScore({...c,action:hand.follow})>0)
    assert.ok(cast(c,hand.follow))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
    assert.ok(!actor.turnSpellCast.actionLeveled)
    assert.ok(state.world.doors.get("door"))
    assert.deepEqual(state.scene,initial)
})
test("the hand loses control when passing out of 30 feet, on expiry or across a wall",()=>{
    for (const how of ["distance","time","wall"]) {
        const c=room("mage-hand",{walls:[gate(),gate("far",700,{ds:2})]})
        assert.ok(cast(c))
        const hand=effect(c.actor,"mage-hand")
        assert.ok(hand)
        if (how==="time") for(let i=0;i<10;i++) again(c)
        if (how==="distance") {
            c.actor.position.x=16
            srdEvent(c,"move")
        }
        if (how==="wall") {
            again(c)
            hand.follow.srd.doorId="far"
        } else {
            assert.ok(!effect(c.actor,"mage-hand"))
            assert.ok(!c.actor.actions.includes(hand.follow))
        }
        assert.ok(!cast(c,hand.follow))
        assert.ok(!c.state.world.doors.get("door"))
    }
})
test("Unseen Servant needs a free bonus action for a command and only the original cast spends a slot",()=>{
    const c=room("unseen-servant")
    const {actor,state}=c
    assert.ok(cast(c))
    assert.equal(actor.spellSlots[1].value,1)
    assert.ok(!state.world.doors.get("door"))
    const order=effect(actor,"unseen-servant")?.follow
    assert.equal(order?.actionSlot,"bonus")
    actor.bonusSpent=true
    assert.ok(!cast(c,order))
    actor.bonusSpent=false
    assert.ok(cast(c,order))
    assert.ok(actor.bonusSpent)
    assert.equal(actor.spellSlots[1].value,1)
    assert.ok(state.world.doors.get("door"))
})
test("Thaumaturgy can slam a clear door to cover a wounded caster, but cannot shut it on an ally or seal them outside",()=>{
    for (const kind of ["clear","ally","occupied","secret","locked","well"]) {
        const extra=kind==="ally" || kind==="occupied" ? [fighter("friend","party",[],{
            position:{x:kind==="ally"?6:4.5,y:3,elevation:0,levelId:"base"}})] : []
        const c=room("thaumaturgy",{extra,walls:[gate("door",500,{ds:kind==="locked"?2:1,door:kind==="secret"?2:1})]})
        const {actor,state}=c
        if (kind!=="well") actor.currentHP=15
        assert.equal(srdActionScore(c)>0,kind==="clear",kind)
        if (kind==="clear") {
            assert.ok(cast(c))
            assert.ok(!state.world.doors.get("door"))
            assert.ok(!state.world.canSee(actor,c.target))
        }
    }
})
test("automatic movement still opens adjacent doors for free, without a spell or a helper",()=>{
    for(const key of ["mage-hand","thaumaturgy","unseen-servant"]) {
        const c=room(key,{walls:[gate("door",200)]})
        assert.equal(srdActionScore(c),0)
        assert.ok(!cast(c))
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.actor.spellSlots[1].value,2)
    }
})

test("ordinary full turns include the servant's order or wait a round for the hand, and no extra slot is consumed",()=>{
    for(const key of ["unseen-servant","mage-hand","thaumaturgy"]) {
        const c=room(key)
        const {sim,state,actor,roller,roundStats}=c
        actor.speed=0
        const play=()=>sim.runTurn(state,actor,roller,roundStats)
        assert.ok(play())
        if (key==="mage-hand") {
            assert.ok(!state.world.doors.get("door"))
            state.round++
            assert.ok(play())
        }
        assert.ok(state.world.doors.get("door"),key)
        assert.equal(actor.spellSlots[1].value,key==="unseen-servant"?1:2)
        assert.equal(actor.actionSlotsRemaining,0)
    }
})
test("an existing servant can take a second order within 15 feet, never teleporting across a room",()=>{
    for (const x of [700,1000]) {
        const c=room("unseen-servant",{x:16,walls:[gate(),gate("next",x)]})
        assert.ok(cast(c))
        const helper=effect(c.actor,"unseen-servant"), order=helper.follow
        assert.ok(cast(c,order))
        again(c)
        assert.equal(cast(c,order),x===700)
        assert.equal(c.state.world.doors.get("next"),x===700)
        assert.equal(c.actor.spellSlots[1].value,1)
    }
})
