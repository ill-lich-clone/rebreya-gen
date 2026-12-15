import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {fighter,setup} from "./duel.mjs"
import {resolveSrdAction,srdTargets,srdEvent} from "../../scripts/srd/effects.mjs"
import {attach,detach,effect,srdCanTarget,canSee,canHear,nearby} from "../../scripts/srd/core.mjs"

function away(ctx,n=11) {
    ctx.roller.d20=()=>n
    assert.ok(resolveSrdAction(ctx))
    srdEvent(ctx,"end")
    return effect(ctx.actor,"blink")
}
test("Blink uses 11+ at end of turn and separates sight, sound, targeting and occupation by plane",()=>{
    const stay=verticalScene(["blink"])
    assert.ok(!away(stay,10).away)
    const ctx=verticalScene(["blink"])
    const {actor,target,state}=ctx
    const material=structuredClone(actor.position)
    const e=away(ctx)
    assert.ok(e.away)
    assert.ok(canSee(ctx,actor,target) && canHear(ctx,actor,target,30))
    assert.ok(!canSee(ctx,target,actor) && !canHear(ctx,target,actor,30))
    target.senses.seeInvisibility=30
    assert.ok(canSee(ctx,target,actor))
    assert.ok(!srdCanTarget(target,actor,attack()) && !srdCanTarget(actor,target,attack()))
    assert.ok(!nearby(ctx,actor,target,30))
    assert.ok(state.world.canPlace(target,material,state.combatants))
    target.position.x=17
    assert.ok(!canSee(ctx,actor,target))
    target.position=material
    srdEvent(ctx,"start")
    assert.ok(!e.away && srdCanTarget(target,actor,attack()))
    assert.ok(state.world.distance(actor,target)>0 && state.world.distance(actor,target)<=10)
    assert.equal(actor.movementSpent || 0,0)
    assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
})
test("creatures on the same border plane interact even without an active scene",()=>{
    const ctx=setup(["blink"])
    const {actor,target}=ctx
    away(ctx)
    assert.ok(!canSee(ctx,target,actor) && !canHear(ctx,target,actor,60))
    assert.ok(!nearby(ctx,actor,target,30))
    attach({...ctx,actor:target,action:{id:"other",srd:{key:"etherealness"},tags:["spell"]}},target)
    assert.ok(canSee(ctx,target,actor) && canHear(ctx,target,actor,60))
    assert.ok(nearby(ctx,actor,target,30))
    assert.ok(srdCanTarget(actor,target,attack()) && srdCanTarget(target,actor,attack()))
})
test("Blink cannot return through a solid wall. Dispelled mid-phase it returns before the next turn",()=>{
    const wall={id:"wall",c:[200,0,200,1500],move:20,sight:20}
    const ctx=verticalScene(["blink"],{walls:[wall],x:3})
    const {actor,target,state}=ctx
    const e=away(ctx)
    target.position={...actor.position}
    detach(ctx,e)
    assert.ok(actor.position.x<2)
    assert.ok(state.world.distance(actor,target)>0 && state.world.distance(actor,target)<=10)
    assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
    assert.ok(srdCanTarget(target,actor,attack()))
})
test("Blink randomly breaks equal nearest-space ties with the run roller if the 10-foot neighborhood is filled",()=>{
    const land=last=>{
        const ctx=verticalScene(["blink"],{x:16})
        const {actor,state}=ctx
        actor.position.x=6
        actor.position.y=6
        const origin={position:{...actor.position}}
        const e=away(ctx)
        for(let x=4;x<=8;x++) for(let y=4;y<=8;y++) {
            const t=fighter(x+"-"+y,"enemy",[],{position:{x,y,elevation:0,levelId:"base"}})
            state.combatants.push(t)
        }
        state.world.setTokens(state.combatants)
        ctx.roller.die=n=>last?n:1
        detach(ctx,e)
        assert.equal(state.world.distance(origin,actor),15)
        return actor.position
    }
    assert.deepEqual(land(true),land(true))
    assert.notDeepEqual(land(true),land(false))
})
test("Blink is spent without a second transition when cast on the Ethereal Plane",()=>{
    const ctx=verticalScene(["blink"])
    ctx.state.scene.plane="ethereal"
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!effect(ctx.actor,"blink"))
    assert.equal(ctx.actor.spellSlots[3].value,1)
})
test("Etherealness selects up to three at 8th level, ignores material walls, and dismissal costs the caster one action",()=>{
    const extra=[3,4,5].map(x=>fighter("f"+x,"party",[],{position:{x:x-1,y:2,levelId:"base",elevation:0}}))
    const ctx=verticalScene(["etherealness"],{extra,x:6})
    const {actor,target,state}=ctx
    actor.currentHP=15
    actor.spellSlots[7].value=0
    assert.ok(resolveSrdAction(ctx))
    assert.ok(effect(actor,"etherealness"))
    assert.equal(extra.filter(t=>effect(t,"etherealness")).length,2)
    assert.ok(!state.world.canPlace(actor,extra[0].position,state.combatants))
    assert.ok(state.world.canPlace(actor,target.position,state.combatants))
    const stop=actor.actions.find(a=>a.srd?.key==="dismiss-phase")
    assert.ok(stop)
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...ctx,action:stop}))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.spellSlots[8].value,1)
    assert.ok(!effect(actor,"etherealness") && extra.every(t=>!effect(t,"etherealness")))
})
test("Blink creates a voluntary dismissal action which disappears with the spell",()=>{
    const ctx=verticalScene(["blink"])
    away(ctx,10)
    const action=ctx.actor.actions.find(a=>a.srd?.key==="dismiss-phase")
    assert.ok(action)
    ctx.actor.actionSlotsRemaining=1
    assert.ok(srdTargets({...ctx,action}).length)
    assert.ok(resolveSrdAction({...ctx,action}))
    assert.equal(ctx.actor.actionSlotsRemaining,0)
    assert.ok(!effect(ctx.actor,"blink") && !ctx.actor.actions.includes(action))
})

function opposedTravelers() {
    const ctx=verticalScene(["etherealness"],{enemy:["etherealness"],x:2})
    const {actor,target}=ctx
    actor.speed=30
    target.position.elevation=35
    target.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...ctx,actor:target,action:target.actions.find(a=>a.srd?.key==="etherealness")}))
    assert.ok(resolveSrdAction(ctx))
    actor.actionSlotsRemaining=1
    actor.movementSpent=0
    actor.actions.push(attack(5))
    return ctx
}
test("two travelers can close vertically by paying twice the elevation and fall on material return",()=>{
    const {actor,sim,state,roller,roundStats}=opposedTravelers()
    const move=()=>sim.prepareMovementForAction(state,actor,actor.actions.at(-1),roller,roundStats)
    assert.ok(move())
    assert.equal(actor.position.elevation,15)
    assert.equal(actor.movementSpent,30)
    assert.equal(sim.canActionAffectAnyTarget(state,actor,actor.actions.at(-1)),false)
    actor.movementSpent=0
    actor.actionSlotsRemaining=1
    assert.ok(move())
    assert.equal(actor.position.elevation,30)
    assert.equal(actor.movementSpent,30)
    assert.ok(sim.canActionAffectAnyTarget(state,actor,actor.actions.at(-1)))
    const end=actor.actions.find(a=>a.srd?.key==="dismiss-phase")
    assert.ok(sim.resolveTurnAction(state,actor,end,roller,roundStats))
    assert.equal(actor.position.elevation,0)
    assert.ok(actor.currentHP<actor.maxHP)
    assert.ok(actor.conditions.some(c=>c.id==="prone"))
})
test("AI returns only when a material spot is safe, spends the action and avoids a repeated escape loop",()=>{
    const ctx=verticalScene(["etherealness"],{x:8})
    const {actor,target,sim,state}=ctx
    actor.currentHP=5
    assert.ok(resolveSrdAction(ctx))
    actor.actionSlotsRemaining=1
    const end=actor.actions.find(a=>a.srd?.key==="dismiss-phase")
    const pick=()=>sim.chooseAction(state,actor)
    assert.notEqual(pick(),end)
    state.round++
    state.srdTurn++
    const old=target.position
    target.position={...actor.position}
    assert.notEqual(pick(),end)
    target.position=old
    assert.equal(pick(),end)
    assert.ok(resolveSrdAction({...ctx,action:end}))
    actor.actionSlotsRemaining=1
    state.round++
    assert.notEqual(pick(),ctx.action)
})
test("static areas stay on their plane when the caster changes planes",()=>{
    const ctx=verticalScene(["etherealness","silence"],{x:2})
    const {actor,state,target}=ctx
    const silence=actor.actions.find(a=>a.srd?.key==="silence")
    const {zone}=attach({...ctx,action:silence},actor,{zone:{position:{...actor.position},kind:"silence",radius:20}})
    assert.ok(target.srdSilenced && actor.srdSilenced)
    assert.ok(resolveSrdAction({...ctx,action:{...ctx.action,constructor:ctx.action.constructor,srd:{...ctx.action.srd,vocal:false}}}))
    assert.equal(actor.srdSilenced,false)
    srdEvent({...ctx,actor:target},"move")
    assert.ok(target.srdSilenced)
    assert.deepEqual(zone.position,{...target.position,x:1})
})

test("a fog or silence field created on the Border affects that plane only",()=>{
    const {actor,target,state}=opposedTravelers()
    target.position.elevation=0
    target.position.x=10
    const position={x:5,y:2,elevation:0,levelId:"base"}
    const scene=state.world
    const a={position:actor.position,size:actor.size},b={position:target.position,size:target.size}
    scene.setZones(["fog","silence"].map(kind=>({kind,etherealPlane:true,position,radius:10})))
    assert.ok(scene.canSee(a,b))
    assert.ok(scene.canHear(a,b,60))
    assert.equal(scene.canSee(actor,target),false)
    assert.equal(scene.canHear(actor,target,60),false)
    scene.setZones([])
    assert.ok(scene.canHear(actor,target,60))
    assert.ok(scene.canSee(actor,target))
})
