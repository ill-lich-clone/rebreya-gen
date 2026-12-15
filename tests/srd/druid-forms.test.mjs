import test from "node:test"
import assert from "node:assert/strict"
import {fighter,setup} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {importChecks} from "../../scripts/srd/checks.mjs"
import {hitPointPool} from "../../scripts/srd/hit-point-pool.mjs"
const druid=n=>({type:"class",system:{identifier:"druid",levels:n}})
const cast=(ctx,key)=>resolveSrdAction({...ctx,action:ctx.actor.actions.find(a=>a.srd?.key===key)})
function next(ctx) {
    ctx.state.round++
    ctx.state.srdTurn++
    ctx.actor.turnSpellCast=null
    ctx.actor.actionSlotsRemaining=1
    ctx.actor.turnActionSpent=ctx.actor.bonusSpent=false
}
test("Wild Shape allows control of an existing spell but not a new cast, and expiry cleans both profiles",()=>{
    for(const key of ["call-lightning","moonbeam","flaming-sphere"]) {
        const ctx=verticalScene([key,"wild-shape","healing-word",druid(5)],{x:7})
        const {actor,sim,state}=ctx
        assert.ok(cast(ctx,key),key)
        const follow=actor.actions.find(a=>a.srd?.follow)
        assert.ok(follow,key)
        const concentration=actor.concentration
        const left=actor.spellSlots[ctx.action.spellLevel].value
        next(ctx)
        assert.ok(cast(ctx,"wild-shape"))
        assert.equal(actor.concentration,concentration)
        assert.ok(actor.actions.includes(follow),key)
        assert.ok(!actor.actions.some(a=>a.tags.includes("spell")))
        next(ctx)
        if (key==="call-lightning") {
            const hp=ctx.target.currentHP
            assert.ok(resolveSrdAction({...ctx,action:follow}))
            assert.ok(ctx.target.currentHP<hp)
            assert.equal(actor.spellSlots[ctx.action.spellLevel].value,left)
        }
        sim.endConcentration(state,actor)
        assert.ok(!actor.actions.includes(follow))
        detach(ctx,actor.srdEffects.find(e=>e.form))
        assert.ok(!actor.actions.includes(follow))
        assert.ok(actor.actions.some(a=>a.srd?.key==="healing-word"))
    }
})
test("magical sleep costs the animal's HP and reverts only Wild Shape, preserving sleep on the original body",()=>{
    for (const key of ["wild-shape","polymorph"]) {
        const ctx=setup([key,druid(2)],["sleep"])
        const {actor,target}=ctx
        actor.cr="1/4"
        const before=actor.currentHP
        const caster=key==="polymorph"?fighter("friend","party",["polymorph"]):actor
        if (caster!==actor) {
            ctx.state.combatants.push(caster)
            actor.currentHP=before-1
        }
        const action=caster.actions.find(a=>a.srd?.key===key)
        assert.ok(resolveSrdAction({...ctx,actor:caster,action}))
        assert.equal(actor.currentHP,11)
        const sleep={...ctx,actor:target,action:target.actions.find(a=>a.srd?.key==="sleep"),key:"sleep"}
        assert.equal(hitPointPool(sleep,[actor],10).affected,0)
        assert.equal(hitPointPool(sleep,[actor],11).affected,1)
        assert.equal(actor.currentHP,key==="wild-shape"?before:11)
        assert.ok(actor.conditions.some(e=>e.id==="unconscious"))
        assert.equal(actor.srdEffects.some(e=>e.form),key!=="wild-shape")
    }
})
test("bear checks use its own Strength and Dexterity plus druid training, including a higher Perception bonus",()=>{
    for (const trained of [false,true]) {
        const ctx=setup(["wild-shape",druid(8)])
        const {actor}=ctx
        actor.abilityMods.str=-1
        actor.strength=8
        actor.abilityMods.dex=2
        actor.proficiencyBonus=3
        const skills=trained ? {ath:{value:1,total:2},prc:{value:1,total:7},ste:{value:2,total:8}} : {}
        importChecks(actor,{skills})
        actor.passivePerception=trained?17:14
        const original=actor.srd
        assert.ok(cast(ctx,"wild-shape"))
        assert.equal(actor.srd.grappleBonus,trained?7:4)
        assert.equal(actor.srd.escapeBonus,trained?7:4)
        assert.equal(actor.srd.skills.acr.total,0)
        assert.equal(actor.srd.skills.ste.total,trained?6:0)
        assert.equal(actor.strength,19)
        assert.equal(actor.srd.strength,19)
        assert.equal(actor.passivePerception,trained?17:16)
        assert.equal(original.skills.acr.total,2)
        detach(ctx,actor.srdEffects.find(e=>e.form))
        assert.equal(actor.srd,original)
        assert.equal(actor.strength,8)
        assert.equal(actor.passivePerception,trained?17:14)
    }
})

test("Wild Shape may choose a smaller known beast when the ceiling is low but a named form stays binding",()=>{
    for(const mode of ["known","forbidden","explicit"]) {
        const c=verticalScene(["wild-shape",druid(8)],{ceiling:5})
        const {actor,action}=c
        actor.srd.seenBeasts=mode==="forbidden"?["brown-bear"]:["brown-bear","wolf"]
        if (mode==="explicit") action.srd.formProfile="brown-bear"
        actor.actionSlotsRemaining=1
        const before=actor.pools["uses:wild-shape"]
        assert.equal(cast(c,"wild-shape"),mode==="known",mode)
        if(mode==="known") {
            assert.equal(actor.srd.species,"wolf")
            detach(c,actor.srdForm)
        }
        assert.equal(actor.pools["uses:wild-shape"],before-Number(mode==="known"))
        assert.equal(actor.actionSlotsRemaining,Number(mode!=="known"))
    }
})
