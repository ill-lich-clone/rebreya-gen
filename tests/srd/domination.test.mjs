import assert from "node:assert/strict"
import test from "node:test"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction,srdEvent,srdTargets,srdActionScore } from "../../scripts/srd/effects.mjs"
import { attach,detach,effect,spendReaction } from "../../scripts/srd/core.mjs"
import { setup,fighter } from "./duel.mjs"

function controlled(key="dominate-person") {
    const opponent=fighter("enemy2","enemy",[],{position:{x:3,y:1},AC:5})
    const ctx=setup([key],["shield"],[opponent])
    const {target,state}=ctx
    target.srd.kind=key==="dominate-beast"?"beast":"humanoid"
    const natural=new CombatActionModel({id:"natural",name:"natural",type:"attack",
        attackBonus:14,damageFormula:"4",range:5,tags:["weaponAttack","melee"]})
    const limited=new CombatActionModel({id:"limited",name:"limited",type:"attack",
        attackBonus:14,damageFormula:"24",range:5,uses:1,usesRemaining:1,tags:["weaponAttack","melee"]})
    target.actions.push(natural,limited)
    state.srdTurn=1
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.team,"party")
    const direct=ctx.actor.actions.find(a=>a.srd?.key==="precise-control")
    return {...ctx,opponent,direct,natural,limited}
}
function takeOver(ctx) {
    const {state,actor,direct}=ctx
    state.round++
    actor.actionSlotsRemaining=1
    srdEvent(ctx,"start")
    const turn={...ctx,action:direct}
    assert.ok(direct)
    assert.ok(srdActionScore(turn)>0)
    assert.ok(resolveSrdAction(turn))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
    srdEvent(ctx,"end")
}
test("the free command directs an ordinary attack without spending a rare ability",()=>{
    const ctx=controlled()
    const {actor,target,state,sim,roller,roundStats,opponent,limited}=ctx
    const uses=structuredClone(actor.actionUses)
    sim.runTurn(state,target,roller,roundStats)
    assert.equal(opponent.damageTaken,4)
    assert.equal(limited.usesRemaining,1)
    assert.deepEqual(actor.actionUses,uses)
    assert.equal(actor.currentHP,120)
})
test("precise control commits the caster's action and authorizes one selected limited ability until their following turn ends",()=>{
    for(const key of ["dominate-beast","dominate-person","dominate-monster"]) {
        const ctx=controlled(key)
        const {actor,target,state,sim,roller,roundStats,opponent,limited,direct}=ctx
        const slots=structuredClone(actor.spellSlots)
        takeOver(ctx)
        assert.ok(effect(target,"precise-control"))
        assert.ok(!srdTargets({...ctx,action:direct}).length)
        sim.runTurn(state,target,roller,roundStats)
        assert.equal(opponent.damageTaken,24)
        assert.equal(limited.usesRemaining,0)
        assert.deepEqual(actor.spellSlots,slots)
        state.round++
        srdEvent(ctx,"start")
        assert.ok(effect(target,"precise-control"))
        srdEvent(ctx,"end")
        assert.ok(!effect(target,"precise-control") && effect(target,key))
        assert.equal(target.team,"party")
    }
})
test("an ordered reaction uses both reactions. Without a controller's reaction it spends neither slot nor victim reaction",()=>{
    for(const ready of [false,true]) {
        const ctx=controlled()
        takeOver(ctx)
        const {actor,target}=ctx
        actor.reactionAvailable=ready
        const result=spendReaction(ctx,target,"shield")
        assert.equal(!!result,ready)
        assert.equal(target.reactionAvailable,!ready)
        assert.ok(!actor.reactionAvailable)
        assert.equal(target.spellSlots[1].value,2-Number(ready))
    }
})
test("ordered opportunity attacks cannot be paid by the controlled creature alone",()=>{
    const ctx=controlled()
    takeOver(ctx)
    const {actor,target,state,sim,roller,roundStats,opponent}=ctx
    actor.reactionAvailable=false
    sim.resolveOpportunityAttacks(state,opponent,opponent.position,{x:6,y:1},roller,roundStats)
    assert.equal(opponent.damageTaken,0)
    assert.ok(target.reactionAvailable)
    actor.reactionAvailable=true
    sim.resolveOpportunityAttacks(state,opponent,opponent.position,{x:6,y:1},roller,roundStats)
    assert.ok(opponent.damageTaken>0)
    assert.ok(!actor.reactionAvailable && !target.reactionAvailable)
})
test("a fresh save against damage breaks control, returns the team and removes the controller's command immediately",()=>{
    const ctx=controlled()
    takeOver(ctx)
    const {actor,target,state,sim,roller,roundStats,direct,opponent,natural}=ctx
    roller.d20=()=>20
    sim.applyDamage(state,opponent,target,natural,4,roundStats,{roller})
    assert.equal(target.team,"enemy")
    assert.ok(!actor.concentration && !actor.actions.includes(direct))
    assert.ok(!effect(target,"precise-control"))
    actor.reactionAvailable=false
    assert.ok(spendReaction(ctx,target,"shield"))
})
test("a suppressed charm temporarily suspends both the command and the borrowed reaction requirement",()=>{
    const ctx=controlled()
    takeOver(ctx)
    const {actor,target,direct,state}=ctx
    const mind=attach({...ctx,actor:target,action:{id:"mind",tags:["spell"]}},target,{key:"mind-blank"})
    srdEvent({...ctx,actor:target},"move")
    assert.equal(target.team,"enemy")
    actor.reactionAvailable=false
    assert.ok(spendReaction(ctx,target,"shield"))
    detach(ctx,mind)
    srdEvent({...ctx,actor:target},"move")
    assert.equal(target.team,"party")
    ctx.sim.endConcentration(state,actor)
    assert.ok(!actor.actions.includes(direct))
})

test("full control prevents a monster taking an uncommanded legendary action",()=>{
    const ctx=controlled("dominate-monster")
    takeOver(ctx)
    const {target,state,sim,roller,roundStats,opponent}=ctx
    target.legendaryActionsRemaining=1
    target.actions.push(new CombatActionModel({id:"legend",name:"legend",type:"attack",
        actionSlot:"legendary",attackBonus:14,damageFormula:"10",range:5,tags:["weaponAttack","melee"]}))
    sim.resolveLegendaryActions(state,opponent,roller,roundStats)
    assert.equal(target.legendaryActionsRemaining,1)
    assert.equal(opponent.damageTaken,0)
    detach(ctx,effect(target,"precise-control"))
    sim.resolveLegendaryActions(state,opponent,roller,roundStats)
    assert.equal(target.legendaryActionsRemaining,0)
    assert.equal(opponent.damageTaken,10)
})
