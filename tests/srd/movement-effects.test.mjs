import test from "node:test"
import assert from "node:assert/strict"
import {setup} from "./duel.mjs"
import {applyCondition,attach,detach,effect,has} from "../../scripts/srd/core.mjs"
import {resolveSrdAction,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

function cast(ctx,key,actor=ctx.target) {
    actor.bonusSpent=false
    actor.actionSlotsRemaining=1
    actor.turnSpellCast=false
    actor.turnBonusSpellCast=false
    const action=actor.actions.find(a=>a.srd?.key===key)
    assert.ok(action,key)
    assert.ok(resolveSrdAction({...ctx,actor,action}),key)
    return effect(ctx.target,key)
}
function freedom(ctx,target=ctx.target) {
    return attach({...ctx,actor:target,action:{id:"freedom",srd:{key:"freedom-of-movement"},tags:["spell"]}},target)
}
test("Longstrider and Ray of Frost keep their own durations and end in either order",()=>{
    for(const frostFirst of [true,false]) {
        const ctx=setup(["ray-of-frost"],["longstrider"])
        const stride=cast(ctx,"longstrider")
        const cold=cast(ctx,"ray-of-frost",ctx.actor)
        assert.ok(stride && cold)
        assert.equal(ctx.target.speed,30)
        detach(ctx,frostFirst?cold:stride)
        assert.equal(ctx.target.speed,frostFirst?40:20)
        detach(ctx,frostFirst?stride:cold)
        assert.equal(ctx.target.speed,30)
    }
})
test("Fly grants a separate speed and ends without undoing Longstrider",()=>{
    for(const first of ["fly","longstrider"]) {
        const ctx=setup([],["longstrider","fly"])
        const firstSpell=cast(ctx,first)
        const second=cast(ctx,first==="fly"?"longstrider":"fly")
        assert.equal(ctx.target.speed,70)
        assert.equal(ctx.target.movement.walk,40)
        assert.equal(ctx.target.movement.fly,70)
        detach(ctx,effect(ctx.target,"fly"))
        assert.equal(ctx.target.speed,40)
        assert.equal(ctx.target.movement.fly,0)
        detach(ctx,first==="fly"?second:firstSpell)
        assert.equal(ctx.target.speed,30)
        assert.equal(ctx.target.movement.walk,30)
    }
})
test("Freedom ignores only the movement part of Slow and Ray of Frost, whichever effect expires first",()=>{
    const ctx=setup(["slow","ray-of-frost"],["freedom-of-movement"])
    const {target,actor}=ctx
    const slowing=cast(ctx,"slow",actor)
    assert.equal(target.speed,15)
    const protect=cast(ctx,"freedom-of-movement")
    assert.equal(target.speed,30)
    assert.equal(target.AC,11)
    assert.ok(!target.reactionAvailable && target.srdSlowed)
    const cold=cast(ctx,"ray-of-frost",actor)
    assert.equal(target.speed,30)
    assert.ok(target.damageTaken>0)
    detach(ctx,protect)
    assert.equal(target.speed,10)
    detach(ctx,slowing)
    assert.equal(target.AC,13)
    assert.equal(target.speed,20)
    detach(ctx,cold)
    assert.equal(target.speed,30)
})
test("the same protection covers existing and new magical conditions without erasing physical sources",()=>{
    const ctx=setup(["hold-person"],["freedom-of-movement"])
    const {actor,target,state,sim}=ctx
    target.srd.kind="humanoid"
    const hold=cast(ctx,"hold-person",actor)
    assert.ok(!sim.canAct(target))
    const guard=freedom(ctx)
    assert.ok(sim.canAct(target))
    assert.ok(!srdTargets(ctx).includes(target))
    const payload={id:"restrained",supported:true}
    const magic={id:"device",tags:["magicItem"],conditionPayload:payload}
    assert.equal(sim.applyCondition(state,actor,target,magic),false)
    assert.ok(sim.applyCondition(state,actor,target,{...magic,id:"net",tags:[]}))
    assert.ok(has(target,"restrained"))
    assert.equal(applyCondition(ctx,target,"paralyzed"),false)
    detach(ctx,guard)
    assert.ok(has(target,"paralyzed"))
    detach(ctx,hold)
    assert.ok(has(target,"restrained"))
})
test("an ordinary restraint costs five feet to escape and a nonmagical paralysis still prevents acting",()=>{
    const ctx=setup(["hold-person"])
    const {target}=ctx
    assert.ok(applyCondition(ctx,target,"restrained",{id:"net",tags:[]}))
    freedom(ctx)
    srdEvent({...ctx,actor:target},"start")
    assert.equal(target.movementSpent,5)
    assert.ok(!has(target,"restrained"))
    assert.ok(applyCondition(ctx,target,"paralyzed",{id:"poison",tags:[]}))
    assert.ok(!ctx.sim.canAct(target))
})
function route(behaviors) {
    const ctx=setup(["freedom-of-movement"])
    const {actor,target,state}=ctx
    target.position.x=5
    state.scene=captureScene({width:700,height:300,grid:{type:1,size:100,distance:5,units:"ft"},
        regions:[{id:"strip",shapes:[{type:"rectangle",x:200,y:0,width:100,height:300}],behaviors}]})
    state.world=createSceneRuntime(state.scene)
    state.world.setTokens(state.combatants)
    return {...ctx,path:()=>state.world.path(actor,target,5)}
}
test("Freedom invalidates cached terrain cost for ordinary, magical and spell terrain without opening a blocked region",()=>{
    for(const magical of [true,false]) {
        const ctx=route([{type:"dnd5e.difficultTerrain",system:{magical}}])
        assert.equal(ctx.path()[0].cost,10)
        const guard=freedom(ctx,ctx.actor)
        assert.equal(ctx.path()[0].cost,5)
        detach(ctx,guard)
        assert.equal(ctx.path()[0].cost,10)
    }
    const ctx=route([])
    const field=attach({...ctx,action:{id:"area",srd:{key:"web"},tags:["spell"]}},ctx.target,{
        zone:{kind:"difficultTerrain",radius:30,position:{x:2,y:1}}})
    assert.equal(ctx.path()[0].cost,10)
    freedom(ctx,ctx.actor)
    assert.equal(ctx.path()[0].cost,5)
    assert.ok(!field.removed)
    const blocked=route([{type:"modifyMovementCost",system:{difficulties:{walk:null}}}])
    freedom(blocked,blocked.actor)
    assert.ok(!blocked.path().some(step=>step.x>=2))
})
