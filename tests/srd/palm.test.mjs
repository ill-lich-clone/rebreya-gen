import test from "node:test"
import assert from "node:assert/strict"
import { setup,fighter } from "./duel.mjs"
import { attach,effect,has } from "../../scripts/srd/core.mjs"
import { srdEvent,resolveSrdAction,srdTargets } from "../../scripts/srd/effects.mjs"
import { captureScene } from "../../scripts/scene/capture.mjs"
import { createSceneRuntime } from "../../scripts/scene/scene.mjs"

const keys=["quivering-palm","monks-focus"]
const openHand={id:"hand",name:"unarmed",type:"attack",tags:["weaponAttack","unarmed","melee"]}
function mark(ctx,target=ctx.target) {
    srdEvent(ctx,"attack",{target,action:openHand,attackPart:openHand})
}
function duel(){
    const ctx=setup(keys)
    mark(ctx)
    return ctx
}
test("an existing mark can be ended anywhere on the same plane even through walls and darkness",()=>{
    const ctx=duel()
    const {actor,target,state}=ctx
    target.position={x:100,y:2}
    state.scene=captureScene({width:12000,height:1200,grid:{size:100,units:"ft",type:1,distance:5},
        walls:[{id:"x",c:[1000,0,1000,1200],move:1,sight:1}]})
    state.world=createSceneRuntime(state.scene)
    assert.equal(state.world.lineOfEffect(actor,target),false)
    target.srdIsolated=true
    assert.equal(resolveSrdAction(ctx),false)
    target.srdIsolated=false
    assert.deepEqual(srdTargets(ctx).map(t=>t.id),[target.id])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.dead,true)
    assert.equal(actor.pools["uses:monks-focus"],8)
    assert.ok(!effect(target,"palm-mark") && !actor.srdPalm)
})

test("a failed Quivering Palm save reduces hit points to zero without damage, temporary HP loss or Death Ward",()=>{
    const ctx=duel()
    const {actor,target,state,sim}=ctx
    target.team="party";actor.team="enemy"
    target.tempHP=9
    target.concentration={id:"hero"}
    const ward=attach({...ctx,actor:target,action:{id:"ward",tags:["spell"],srd:{key:"death-ward"}}},target)
    const events=[]
    sim.emit=(_,kind)=>events.push(kind)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.currentHP,0)
    assert.equal(target.lifeState,"unstable")
    assert.ok(has(target,"unconscious") && !target.dead)
    assert.equal(target.concentration,null)
    assert.equal(target.tempHP,9)
    assert.equal(target.damageTaken,0)
    assert.equal(actor.damageDealt,0)
    assert.equal(ctx.roundStats.enemyDamage,0)
    assert.equal(state.firstPartyDropRound,1)
    assert.ok(!events.includes("damage"))
    assert.ok(!ward.removed)
})
test("a successful save still takes 10d10 necrotic, respects resistance and ends the mark",()=>{
    const ctx=duel()
    ctx.target.saveBonuses.con=30
    ctx.target.resistances=["necrotic"]
    const amount=Math.floor(ctx.roller.roll("10d10")/2)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,120-amount)
    assert.equal(ctx.target.damageTaken,amount)
    assert.ok(!effect(ctx.target,"palm-mark"))
})

test("each monk may mark one creature, changing their own mark leaves a different monk's mark intact",()=>{
    const ctx=duel()
    const second=fighter("monk","party",keys)
    const other=fighter("other","enemy")
    ctx.state.combatants.push(second,other)
    mark({...ctx,actor:second})
    assert.equal(ctx.target.srdEffects.filter(e=>e.key==="palm-mark").length,2)
    mark(ctx,other)
    assert.equal(ctx.actor.pools["uses:monks-focus"],5)
    assert.ok(ctx.actor.srdPalm && second.srdPalm)
    assert.equal(effect(ctx.target,"palm-mark").actor,second)
    assert.deepEqual(srdTargets(ctx).map(t=>t.id),["other"])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,120)
    assert.equal(other.currentHP,0)
    assert.ok(resolveSrdAction({...ctx,actor:second,action:second.actions.find(a=>a.srd?.key===keys[0])}))
    assert.equal(ctx.target.currentHP,0)
})

test("dropping the active form to zero restores the original body without damaging it",()=>{
    const ctx=setup(keys,["wild-shape"])
    assert.ok(resolveSrdAction({...ctx,actor:ctx.target,action:ctx.target.actions.find(a=>a.srd?.key==="wild-shape")}))
    assert.ok(effect(ctx.target,"wild-shape"))
    mark(ctx)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,120)
    assert.ok(!effect(ctx.target,"wild-shape") && !ctx.target.dead)
    assert.equal(ctx.actor.damageDealt,0)
})
