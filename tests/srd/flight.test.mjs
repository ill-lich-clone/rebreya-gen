import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {resolveSrdAction,srdActionScore,srdTargets,srdEvent} from "../../scripts/srd/effects.mjs"
import {attach,detach,effect,has,applyCondition} from "../../scripts/srd/core.mjs"
import {settleFalls} from "../../scripts/srd/falling.mjs"

function ascend(keys=["fly"],options={}) {
    const ctx=verticalScene(keys,options)
    const {actor,sim,state,roller,roundStats}=ctx
    const shot=attack()
    actor.actions.push(shot)
    ctx.target.actions.push(attack(5))
    actor.movementSpent=0
    assert.ok(resolveSrdAction(ctx))
    sim.prepareMovementForAction(state,actor,shot,roller,roundStats)
    return ctx
}
test("Fly gains altitude against a visible ground threat, accounts for token depth and pays movement once",()=>{
    const {actor,sim,state,target}=ascend(["fly"],{ceiling:20})
    assert.equal(actor.position.elevation,15)
    assert.equal(actor.movementSpent,15)
    assert.ok(actor.flying)
    assert.equal(state.world.distance(actor,target),20)
    sim.endConcentration(state,actor)
    assert.equal(actor.position.elevation,0)
    assert.ok(!actor.flying)
    assert.equal(actor.damageTaken,2)
    assert.ok(has(actor,"prone"))
    assert.equal(actor.movement.fly,0)
    assert.equal(actor.movementSpent,15)
})
test("a creature above the caster stops ascent even when there is enough room beyond it",()=>{
    const obstacle=fighter("above","party",[],{position:{x:1,y:2,elevation:10,levelId:"base"}})
    const {actor}=ascend(["fly"],{extra:[obstacle]})
    assert.equal(actor.position.elevation,5)
    assert.equal(actor.movementSpent,5)
    assert.equal(obstacle.position.elevation,10)
})
test("a flying melee attacker descends to attack instead of pathfinding forever on the wrong plane",()=>{
    const {actor,sim,state,target,roller,roundStats}=ascend()
    const melee=attack(5)
    actor.actions.push(melee)
    const height=actor.position.elevation
    assert.ok(height>5)
    actor.movementSpent=0
    sim.prepareMovementForAction(state,actor,melee,roller,roundStats)
    assert.ok(sim.canTarget(state,actor,target,melee))
    assert.ok(actor.movementSpent>=height-5+15)
    assert.ok(actor.movementSpent<=60)
})
test("Dragon Wings requires a bonus action, compatible armor and a second bonus to dismiss",()=>{
    const ctx=verticalScene(["dragon-wings"])
    const {actor}=ctx
    assert.equal(actor.movement.fly,0)
    actor.srd.armored=true
    assert.deepEqual(srdTargets(ctx),[])
    actor.srd.wingOpenings=true
    assert.ok(srdActionScore(ctx)>0)
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.movement.fly,30)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.ok(actor.bonusSpent)
    const fold=actor.actions.find(a=>a.srd?.key==="fold-wings")
    assert.ok(fold)
    actor.bonusSpent=false
    assert.ok(resolveSrdAction({...ctx,action:fold}))
    assert.equal(actor.movement.fly,0)
    assert.ok(actor.bonusSpent && !actor.actions.includes(fold))
})
test("natural wings fail on being knocked prone while a magical Fly spell holds the creature aloft",()=>{
    for(const key of ["dragon-wings","fly"]) {
        const ctx=ascend([key])
        const height=ctx.actor.position.elevation
        assert.ok(height>0)
        assert.ok(applyCondition({...ctx,actor:ctx.target},ctx.actor,"prone",{id:"trip",tags:[]}))
        assert.equal(ctx.actor.position.elevation,key==="fly"?height:0)
    }
})
test("losing Fly triggers the real Feather Fall reaction only after a nonzero fall",()=>{
    const ctx=ascend(["fly","feather-fall"])
    const {sim,state,actor}=ctx
    assert.equal(actor.spellSlots[1].value,2)
    actor.turnSpellCast=null
    sim.endConcentration(state,actor)
    assert.equal(actor.position.elevation,0)
    assert.ok(!actor.reactionAvailable && !has(actor,"prone"))
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(actor.damageTaken,0)
    const grounded=verticalScene(["fly","feather-fall"])
    assert.ok(resolveSrdAction(grounded))
    grounded.sim.endConcentration(grounded.state,grounded.actor)
    assert.ok(grounded.actor.reactionAvailable)
})
test("one Feather Fall catches up to five allies, credits the caster and descends by 60 feet each round",()=>{
    const party=Array.from({length:5},(_,i)=>fighter("p"+i,"party",[],{
        position:{x:i+2,y:2,elevation:135,levelId:"base"},currentHP:i+3}))
    const ctx=verticalScene(["feather-fall"],{extra:party,x:13})
    const {actor}=ctx
    actor.position.elevation=135
    settleFalls({...ctx,event:srdEvent},[actor,...party].map(victim=>({victim,floor:0})))
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(actor.position.elevation,0)
    assert.equal(actor.damageTaken,26)
    for(const victim of party) {
        assert.equal(victim.position.elevation,75)
        const slow=effect(victim,"feather-fall")
        assert.equal(slow.actor,actor)
        assert.equal(slow.action.srd.key,"feather-fall")
        srdEvent({...ctx,actor:victim},"start")
        assert.equal(victim.position.elevation,15)
        srdEvent({...ctx,actor:victim},"start")
        assert.equal(victim.position.elevation,0)
        assert.equal(victim.damageTaken,0)
        assert.ok(!effect(victim,"feather-fall"))
    }
})
test("ending a slowed descent above ground resumes the remaining fall, without charging a second reaction",()=>{
    const ctx=verticalScene(["feather-fall"])
    ctx.actor.position.elevation=90
    settleFalls({...ctx,event:srdEvent},[{victim:ctx.actor,floor:0}])
    const slow=effect(ctx.actor,"feather-fall")
    assert.equal(ctx.actor.position.elevation,30)
    detach(ctx,slow)
    assert.equal(ctx.actor.position.elevation,0)
    assert.equal(ctx.actor.damageTaken,6)
    assert.equal(ctx.actor.spellSlots[1].value,1)
})

test("one lost concentration drops all Fly recipients together and a single reaction protects the group",()=>{
    const ally=fighter("ally","party",[],{position:{x:2,y:2,elevation:0,levelId:"base"}})
    const ctx=verticalScene(["fly","feather-fall"],{extra:[ally]})
    const {actor,state,sim,roller,roundStats}=ctx
    actor.spellSlots[3].value=0
    const ranged=attack()
    actor.actions.push(ranged)
    ally.actions.push(ranged)
    ctx.target.actions.push(attack(5))
    assert.ok(resolveSrdAction(ctx))
    assert.ok(effect(actor,"fly") && effect(ally,"fly"))
    for(const user of [actor,ally]){
        user.movementSpent=0
        sim.prepareMovementForAction(state,user,ranged,roller,roundStats)
        assert.ok(user.position.elevation>=10)
    }
    actor.turnSpellCast=null
    sim.endConcentration(state,actor)
    assert.equal(actor.spellSlots[1].value,1)
    for(const user of [actor,ally]){
        assert.equal(user.position.elevation,0)
        assert.equal(user.damageTaken,0)
        assert.ok(!user.flying)
    }
})
test("a forced fall can be slowed by one ally across the same room but not across a physical wall",()=>{
    const wall={id:"wall",c:[300,0,300,1500],move:20,sight:20}
    const ctx=verticalScene(["feather-fall"],{walls:[wall]})
    ctx.target.team="party"
    ctx.target.position.elevation=25
    settleFalls(ctx,[{victim:ctx.target,floor:0}])
    assert.equal(ctx.target.damageTaken,4)
    assert.ok(ctx.actor.reactionAvailable)
})

test("a flying creature changed into a land form falls onto the new body's hit points",()=>{
    const ctx=verticalScene(["polymorph"])
    const {actor}=ctx
    actor.movement.fly=30
    actor.flying=true
    actor.position.elevation=20
    actor.srdFlightFloor=0
    actor.currentHP=25
    ctx.roller.d20=()=>18 // Maintain concentration after taking the impact in the new body.
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.position.elevation,0)
    assert.equal(actor.currentHP,actor.maxHP-4)
    assert.ok(has(actor,"prone"))
    ctx.sim.endConcentration(ctx.state,actor)
    assert.equal(actor.movement.fly,30)
    assert.equal(actor.currentHP,25)
    assert.ok(!actor.flying)
})
test("a form that loses Slow before changing back does not keep the speed or AC penalty",()=>{
    const ctx=verticalScene(["polymorph","longstrider"],{enemy:["slow"]})
    const {actor,target}=ctx
    const slow=target.actions.find(a=>a.srd?.key==="slow")
    assert.ok(resolveSrdAction({...ctx,actor:target,action:slow}))
    assert.equal(actor.AC,11)
    assert.equal(actor.speed,15)
    assert.ok(resolveSrdAction(ctx))
    const formAC=actor.AC, formSpeed=actor.speed
    detach(ctx,effect(actor,"slow"))
    assert.equal(actor.AC,formAC+2)
    assert.equal(actor.speed,formSpeed*2)
    ctx.sim.endConcentration(ctx.state,actor)
    assert.equal(actor.AC,13)
    assert.equal(actor.speed,30)
})
test("losing the last foot of natural flight speed causes a fall",()=>{
    const ctx=verticalScene(["ray-of-frost"])
    ctx.target.flying=true
    ctx.target.position.elevation=15
    ctx.target.movement.fly=10
    ctx.target.srdFlightFloor=0
    ctx.roller.d20=()=>16
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.position.elevation,0)
    assert.ok(has(ctx.target,"prone"))
})
