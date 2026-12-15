import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {effect,has,detach} from "../../scripts/srd/core.mjs"
import {resolveSrdAction,srdTargets,srdEvent} from "../../scripts/srd/effects.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"

function next(ctx) {
    ctx.state.srdTurn++
    ctx.actor.actionSlotsRemaining=1
    return {...ctx,action:ctx.actor.actions.find(a=>a.srd?.key==="adjust-levitation")}
}
test("Levitate charges a separate action for another creature, never a second slot, and respects range and headroom",()=>{
    const ctx=verticalScene(["levitate"],{ceiling:58})
    const {actor,target,state,sim}=ctx
    target.depth=2
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.position.elevation,20)
    assert.equal(target.speed,0)
    const slots=structuredClone(actor.spellSlots)
    const follow=next(ctx)
    assert.ok(follow.action)
    assert.ok(resolveSrdAction(follow))
    assert.equal(target.position.elevation,40)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.deepEqual(actor.spellSlots,slots)
    actor.actionSlotsRemaining=1
    assert.ok(!resolveSrdAction(follow))
    assert.ok(resolveSrdAction(next(ctx)))
    assert.equal(target.position.elevation,48)
    assert.ok(!srdTargets(next(ctx)).length)
    const down=next(ctx)
    down.action.srd.direction=-1
    assert.ok(resolveSrdAction(down))
    assert.equal(target.position.elevation,28)
    actor.position.x=23
    assert.ok(!srdTargets(next(ctx)).length)
    sim.endConcentration(state,actor)
    assert.equal(target.position.elevation,0)
    assert.equal(target.currentHP,120)
    assert.equal(target.speed,30)
    assert.ok(!actor.actions.includes(follow.action))
})
test("the 500 lb limit includes an explicitly weighed caster and ignores no wall or closed door",()=>{
    const ctx=verticalScene(["levitate"])
    ctx.target.srd.weight=501
    assert.ok(!srdTargets(ctx).includes(ctx.target))
    ctx.target.srd.weight=500
    assert.ok(srdTargets(ctx).includes(ctx.target))
    const self=verticalScene(["ascendant-step"])
    self.actor.srd.weight=501
    assert.ok(!srdTargets(self).length)
    const blocked=verticalScene(["levitate"],{walls:[{id:"d",c:[300,0,300,1500],move:20,sight:20,door:1,ds:0}]})
    assert.ok(!srdTargets(blocked).includes(blocked.target))
    assert.equal(blocked.state.world.doors.get("d"),false)
})
test("Ascendant Step changes altitude on a later turn using movement but no slot or action",()=>{
    const ctx=verticalScene(["ascendant-step"])
    const {actor,sim,state,roller,roundStats}=ctx
    const strike=attack(5)
    actor.actions.push(strike)
    const slots=structuredClone(actor.spellSlots)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.position.elevation,20)
    next(ctx)
    actor.movementSpent=0
    sim.prepareMovementForAction(state,actor,strike,roller,roundStats)
    assert.equal(actor.position.elevation,5)
    assert.equal(actor.movementSpent,15)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.deepEqual(actor.spellSlots,slots)
    assert.ok(!actor.actions.some(a=>a.srd?.key==="adjust-levitation"))
})
test("a levitated target can pull along a reachable wall at climbing cost, never across open air",()=>{
    const wall={id:"wall",c:[0,200,2400,200],move:20,sight:20}
    const ctx=verticalScene(["levitate"],{walls:[wall]})
    const {state,target}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.speed,30)
    const path=state.world.path(target,{position:{...target.position,x:10}},0,state.combatants)
    assert.ok(path.length)
    assert.equal(path[0].cost,10)
    const open=state.world.path(target,{position:{...target.position,y:8}},0,state.combatants)
    assert.ok(!open.some(p=>p.y>3))
    target.position.y=8
    srdEvent({...ctx,actor:target},"move")
    assert.equal(target.speed,0)
    detach(ctx,effect(target,"levitate"))
    assert.equal(target.speed,30)
})
test("Reverse Gravity hits the real ceiling, checks handholds and lands on the same level",()=>{
    const ctx=verticalScene(["reverse-gravity"],{ceiling:30})
    const {actor,target,sim,state}=ctx
    actor.anchored=true
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.position.elevation,0)
    assert.equal(target.position.elevation,25)
    assert.equal(target.damageTaken,4)
    assert.ok(has(target,"prone"))
    sim.endConcentration(state,actor)
    assert.equal(target.position.elevation,0)
    assert.equal(target.damageTaken,8)
    const supported=verticalScene(["reverse-gravity"],{walls:[{id:"wall",c:[400,200,900,200],move:20,sight:20}]})
    supported.roller.d20=()=>20
    assert.ok(resolveSrdAction(supported))
    assert.equal(supported.target.position.elevation,0)
    assert.equal(supported.actor.position.elevation,100)
})
test("Reverse Gravity uses the cylinder's floor and ceiling when another creature enters and leaves",()=>{
    const extra=fighter("extra","enemy",[],{position:{x:19,y:2,elevation:0,levelId:"base"}})
    const ctx=verticalScene(["reverse-gravity"],{extra:[extra]})
    ctx.actor.anchored=true
    assert.ok(resolveSrdAction(ctx))
    const move=()=>srdEvent({...ctx,actor:extra},"move")
    assert.equal(extra.position.elevation,0)
    extra.position={...extra.position,x:9,elevation:105}
    move()
    assert.equal(extra.position.elevation,105)
    extra.position.elevation=15
    move()
    assert.equal(extra.position.elevation,100)
    extra.position.x=19
    move()
    assert.equal(extra.position.elevation,15)
    assert.equal(extra.damageTaken,16)
    ctx.sim.endConcentration(ctx.state,ctx.actor)
    assert.equal(extra.damageTaken,16)
})
test("capture reads an authored token weight, anchors and handholds without mutating actor data",()=>{
    const actor={flags:{"rebreya-gen":{weight:540}}}
    const tokens=[{id:"heavy",actor,x:0,y:0,flags:{"rebreya-gen":{anchored:true,handhold:true}}},
        {id:"override",actor,x:100,y:0,flags:{"rebreya-gen":{weight:360}}}]
    const scene=captureScene({width:200,height:200,grid:{size:100,distance:5},tokens})
    const [heavy,override]=scene.tokens
    assert.equal(heavy.weight,540)
    assert.ok(heavy.anchored && heavy.handhold)
    assert.equal(override.weight,360)
    assert.equal(actor.flags["rebreya-gen"].weight,540)
})

test("a loose object uses its own 500 pound limit, position and duration, never a holder's turn or hit points",()=>{
    const ctx=verticalScene(["levitate"])
    const {actor,sim,state,action}=ctx
    const loose={id:"crate",weight:500,team:"enemy",size:{width:1,height:1},position:{x:4,y:4,levelId:"base",elevation:0}}
    state.srdObjects=[loose]
    action.srd.objectId="crate"
    loose.weight=501
    assert.ok(!srdTargets(ctx).length)
    loose.weight=500
    assert.ok(resolveSrdAction(ctx))
    assert.equal(loose.position.elevation,20)
    assert.ok(resolveSrdAction(next(ctx)))
    assert.equal(loose.position.elevation,40)
    sim.endConcentration(state,actor)
    assert.equal(loose.position.elevation,0)
    assert.equal(loose.currentHP,undefined)
    assert.ok(!loose.srdSuspended)
})
test("Reverse Gravity carries unanchored objects, leaves fixed objects in place and restores the landing position",()=>{
    const ctx=verticalScene(["reverse-gravity"])
    const {state,actor,sim}=ctx
    const box={id:"box",weight:640,position:{x:4,y:4,levelId:"base",elevation:0},size:{width:1,height:1}}
    const fixed={...box,id:"fixed",anchored:true,position:{...box.position,x:6}}
    state.srdObjects=[box,fixed]
    assert.ok(resolveSrdAction(ctx))
    assert.equal(box.position.elevation,100)
    assert.equal(fixed.position.elevation,0)
    sim.endConcentration(state,actor)
    assert.equal(box.position.elevation,0)
})

const gate={id:"gate",c:[500,0,500,1500],move:20,sight:20,sound:20,light:20,door:1,ds:0}
function overFloor(walls=[gate],regions=[]) {
    const c=verticalScene(["ascendant-step"],{x:7,walls,regions})
    const {sim,state,actor,roller,roundStats}=c
    const strike=attack(60)
    actor.actions.push(strike)
    assert.ok(resolveSrdAction(c))
    assert.equal(actor.position.elevation,20)
    assert.equal(actor.speed,0)
    assert.ok(actor.concentration?.id)
    c.search=(action=strike)=>sim.prepareMovementForAction(state,actor,action,roller,roundStats)
    return c
}

test("a caster floating away from handholds can end its own Levitate to investigate a door",()=>{
    for(const unarmed of [true,false]) {
        const c=overFloor()
        const {actor,state}=c
        const price=structuredClone(actor.spellSlots)
        const hp=actor.currentHP
        next(c)
        actor.movementSpent=5
        assert.ok(c.search(unarmed ? null : undefined))
        assert.equal(actor.concentration,null)
        assert.equal(effect(actor,"levitate"),undefined)
        assert.equal(actor.position.elevation,0)
        assert.equal(actor.speed,30)
        assert.equal(actor.currentHP,hp)
        assert.ok(actor.movementSpent>5 && actor.movementSpent<=30)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.equal(actor.actionUses.Dash,undefined)
        assert.deepEqual(actor.spellSlots,price)
        assert.ok(state.world.doors.get("gate"))
        assert.equal(state.scene.walls[0].ds,0)
    }
})

test("a voluntary end is only possible on a later turn with a lead, own control and a clear landing",()=>{
    for(const reason of ["new","foreign","other spell","block","overhead","danger","grappled","no lead","restrained","visible"]) {
        const c=overFloor(["no lead","visible"].includes(reason)?[]:[gate])
        const {actor,state,target}=c
        const entry=effect(actor,"levitate")
        if (reason!=="new") next(c)
        if (reason==="foreign") entry.actor=target
        if (reason==="other spell") actor.concentration={id:"different"}
        if (reason==="grappled" || reason==="restrained") actor.conditions.push({id:reason})
        if (reason==="no lead") target.hidden=true
        if (reason==="block" || reason==="overhead") {
            state.combatants.push(fighter("under","party",[],{position:{...actor.position,elevation:reason==="block"?0:10}}))
            state.world.setTokens(state.combatants)
        }
        if (reason==="danger") state.world.hazards.push({contains:p=>p.elevation===0})
        const id=actor.concentration.id
        c.search(reason==="visible"?null:undefined)
        assert.equal(actor.concentration?.id,id,reason)
        assert.equal(effect(actor,"levitate"),entry,reason)
        assert.equal(actor.position.elevation,20,reason)
    }
})

test("the full descent avoids thin elevated hazards and spell zones directly below the caster",()=>{
    for(const kind of ["region","zone","above","aside"]) {
        const region={id:"embers",flags:{"rebreya-gen":{hazard:true}},
            elevation:kind==="above"?{bottom:35,top:40}:{bottom:7.25,top:7.75},
            shapes:[{type:"rectangle",x:kind==="aside"?900:100,y:200,width:100,height:100}]}
        const c=overFloor([gate],kind==="zone"?[]:[region])
        const {actor,state}=c
        if(kind==="zone") {
            state.srdZones=[{key:"moonbeam",actor:c.target,rule:{damage:"radiant"},
                zone:{shape:"cylinder",height:5,position:{...actor.position,elevation:10},radius:5}}]
        }
        next(c)
        c.search()
        const blocked=kind==="region" || kind==="zone"
        assert.equal(!!actor.concentration,blocked,kind)
        assert.equal(actor.position.elevation,blocked?20:0,kind)
    }
})
