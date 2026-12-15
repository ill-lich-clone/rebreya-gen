import test from "node:test"
import assert from "node:assert/strict"
import {setup} from "./duel.mjs"
import {attack,verticalScene} from "./vertical-scene.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {spellHit} from "../../scripts/srd/special.mjs"
import {attach,detach,effect} from "../../scripts/srd/core.mjs"

function shape(ctx) {
    const {target,actor}=ctx
    const form={...ctx,key:"polymorph",actor:target,action:{id:"shape",name:"Shape",spellLevel:4,tags:["spell"],srd:{key:"polymorph"}},rule:{rounds:10}}
    assert.ok(transform(form,actor))
    return effect(actor,"polymorph")
}
function spell(ctx,total,cover=0) {
    const {actor,target,state}=ctx
    const world=state.world
    if (cover) state.world={...world,cover:()=>cover}
    try {
        return spellHit({...ctx,actor:target,roller:{d20:()=>10},action:{attackBonus:total-10}},actor)
    } finally {state.world=world}
}
function strike(ctx,total,cover) {
    const {actor,target,state,sim,roundStats,roller}=ctx
    const a=attack(5)
    a.attackBonus=a.attacks[0].attackBonus=total-5
    state.world={cover:()=>cover,canSee:()=>true,canSense:()=>true,lineOfEffect:()=>true}
    try {
        const hp=actor.currentHP
        sim.resolveAttackDamage(state,target,actor,a,roller,roundStats,a.attacks[0])
        return actor.currentHP<hp
    } finally {delete state.world}
}
test("Barkskin applies to final AC including cover, Shield, and a new or restored body",()=>{
    const ctx=setup(["barkskin"])
    ctx.actor.AC=10
    ctx.actor.saveBonuses.con=20
    assert.ok(resolveSrdAction(ctx))
    for (const run of [spell,strike]) {
        assert.ok(!run(ctx,15,2))
        assert.ok(run(ctx,16,2))
    }
    ctx.actor.tempACBonus=5
    assert.ok(spell(ctx,16))
    assert.ok(!spell(ctx,16,2))
    ctx.actor.tempACBonus=0
    const form=shape(ctx)
    assert.ok(!spell(ctx,15))
    assert.ok(spell(ctx,16))
    detach(ctx,form)
    assert.ok(!spell(ctx,15))
    assert.ok(spell(ctx,16))
})
test("Mage Armor uses the new body's Dexterity and never adds to Barkskin as a flat bonus",()=>{
    const ctx=setup(["mage-armor","barkskin"])
    ctx.actor.AC=10
    ctx.actor.abilityMods.dex=4
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!spell(ctx,16))
    assert.ok(spell(ctx,17))
    const form=shape(ctx)
    const actual=Math.max(ctx.actor.AC,13+ctx.actor.abilityMods.dex)
    assert.ok(!spell(ctx,actual-1))
    assert.ok(spell(ctx,actual))
    detach(ctx,form)
    assert.ok(!spell(ctx,16))
    assert.ok(spell(ctx,17))
    const extra=attach({...ctx,action:{id:"bark"}},ctx.actor,{key:"barkskin"})
    ctx.actor.abilityMods.dex=1
    assert.ok(!spell(ctx,15))
    assert.ok(spell(ctx,16))
    detach(ctx,extra)
    assert.ok(spell(ctx,14))
})
test("Shield is not used against a missed spell or a hit it could not prevent over Barkskin",()=>{
    const ctx=verticalScene(["barkskin","shield"],{x:2})
    const {actor}=ctx
    actor.AC=10
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!spell(ctx,14))
    assert.ok(actor.reactionAvailable)
    assert.ok(spell(ctx,16))
    assert.ok(actor.reactionAvailable)
    assert.equal(actor.spellSlots[1].value,2)
    assert.ok(!spell(ctx,16,2))
    assert.equal(actor.spellSlots[1].value,1)
})
test("expired Alter Self and follow-up actions cannot return from the saved body",()=>{
    const ctx=setup(["alter-self"])
    const {actor,sim,state}=ctx
    assert.ok(resolveSrdAction(ctx))
    const natural=actor.actions.find(a=>a.id.endsWith("-natural"))
    const follow=attack()
    const link=attach({...ctx,action:{id:"test"}},actor,{key:"test",follow})
    actor.actions.push(follow)
    assert.ok(natural)
    const form=shape(ctx)
    sim.endConcentration(state,actor)
    detach(ctx,link)
    detach(ctx,form)
    assert.ok(!actor.actions.includes(natural))
    assert.ok(!actor.actions.includes(follow))
    assert.ok(actor.actions.includes(ctx.action))
})
