import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { blessFields } from "../../scripts/combat/bless.mjs"
import { resolveSrdAction, srdTargets } from "../../scripts/srd/effects.mjs"
import { attach, effect } from "../../scripts/srd/core.mjs"
import { fighter, setup } from "./duel.mjs"

function group(kind="bless",level=1) {
    const ally=fighter("ally","enemy",[],{position:{x:2,y:2},currentHP:40})
    const ctx=setup(["dispel-magic"],[],[ally])
    const {sim,state,target,roller}=ctx
    const fields=blessFields()
    const action=new CombatActionModel({...fields,id:kind,name:kind,tags:["spell",kind],spellLevel:1,
        effect:{...fields.effect,kind,skipTurnOnEnd:kind==="haste"}})
    sim.resolveEffectAction(state,target,action,roller,level)
    return {...ctx,ally}
}
test("dispelling Bless targets a single affected creature, concentration ends on the last one",()=>{
    const ctx=group()
    const {ally,target}=ctx
    assert.equal(srdTargets(ctx)[0],ally)
    assert.equal(ally.activeEffects[0].kind,"bless")
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ally.activeEffects.length,0)
    assert.ok(target.concentration)
    assert.equal(target.activeEffects[0].kind,"bless")
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.concentration,null)
    assert.equal(target.activeEffects.length,0)
    assert.equal(ctx.actor.spellSlots[3].value,0)
})
test("upcast costs determine the dispel DC and a failed check leaves every target intact",()=>{
    const ctx=group("bless",5)
    let rolls=0
    ctx.roller.d20=()=>{rolls++;return 9}
    assert.ok(resolveSrdAction(ctx))
    assert.equal(rolls,1)
    assert.equal(ctx.ally.activeEffects[0].kind,"bless")
    assert.equal(ctx.target.activeEffects[0].kind,"bless")
    assert.ok(ctx.target.concentration)
})
test("ending Haste on one target creates its lost turn exactly once",()=>{
    const ctx=group("haste",3)
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(ctx.ally.activeEffects.map(e=>e.kind),["skip-turn"])
    assert.equal(ctx.target.activeEffects[0].kind,"haste")
    ctx.sim.endConcentration(ctx.state,ctx.target)
    for (const target of [ctx.target,ctx.ally]) assert.deepEqual(target.activeEffects.map(e=>e.kind),["skip-turn"])
})
test("a spell on a different creature does not make the caster a valid dispel target",()=>{
    const ctx=group()
    const {ally,target}=ctx
    target.activeEffects=[]
    assert.deepEqual(srdTargets(ctx).map(t=>t.id),[ally.id])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.concentration,null)
})
test("dispel on an ally removes hostile SRD magic without interrupting unrelated allied concentration",()=>{
    const ally=fighter("ally","party",["stoneskin"],{position:{x:1,y:2}})
    const ctx=setup(["dispel-magic"],["hold-person"],[ally])
    const {target}=ctx
    // Only the victim carries the enemy spell. An unrelated ally maintains another one.
    const action=target.actions[0]
    const held=attach({...ctx,actor:target,action},ctx.actor,{condition:"paralyzed"})
    ctx.actor.conditions=[{id:"paralyzed",sourceCombatantId:target.id,sourceActionId:action.id}]
    ally.actions.push(ctx.action)
    ally.concentration={id:"other"}
    assert.ok(resolveSrdAction({...ctx,actor:ally}))
    assert.ok(held.removed)
    assert.equal(ctx.actor.conditions.length,0)
    assert.equal(ally.concentration.id,"other")
})
test("Cleansing Touch picks the harmful effect and leaves the ally's beneficial spell alone",()=>{
    const ctx=setup(["restoring-touch"],["hold-person"])
    const {actor,target}=ctx
    attach({...ctx,actor,action:{id:"hero",tags:["spell"],spellLevel:1}},actor,{key:"heroism"})
    const hold=attach({...ctx,actor:target,action:target.actions[0]},actor,{key:"hold-person"})
    assert.ok(resolveSrdAction(ctx))
    assert.ok(hold.removed)
    assert.ok(effect(actor,"heroism"))
})
