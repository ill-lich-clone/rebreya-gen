import test from "node:test"
import assert from "node:assert/strict"
import { item,setup,fighter } from "./duel.mjs"
import { resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { effect,detach } from "../../scripts/srd/core.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"

const vocal=key=>item(key,{properties:["vocal","somatic"]})
function rebuke(keys,enemies=[],range=5){
    const ctx=setup([vocal("hellish-rebuke"),"font-of-magic",...keys],enemies)
    ctx.target.position.x=1+range/5
    const modes=[]
    ctx.roller.d20=mode=>{modes.push(!!mode.disadvantage);return 5}
    srdEvent({...ctx,actor:ctx.target},"afterDamage",{target:ctx.actor,action:{id:"strike",type:"attack",tags:[]},damage:5})
    return {...ctx,modes}
}

test("the 60-foot trigger of Hellish Rebuke is independent of Distant Spell",()=>{
    const ctx=rebuke(["distant-spell"],[],65)
    assert.equal(ctx.target.currentHP,120)
    assert.equal(ctx.actor.spellSlots[1].value,2)
    assert.ok(ctx.actor.reactionAvailable)
})

test("a reacting sorcerer can heighten the first save, or avoid a visible counter with Subtle",()=>{
    const a=rebuke(["heightened-spell"])
    assert.deepEqual(a.modes,[true])
    assert.equal(a.actor.pools["uses:font-of-magic"],8)
    const b=rebuke(["subtle-spell"],["counterspell"])
    assert.equal(b.target.currentHP,114)
    assert.ok(b.target.reactionAvailable)
    assert.equal(b.actor.pools["uses:font-of-magic"],10)
    const c=rebuke(["subtle-spell"])
    assert.equal(c.target.currentHP,114)
    assert.equal(c.actor.pools["uses:font-of-magic"],11)
})

test("when a reaction is empowered, a miss or a counter never spends the reroll",()=>{
    for(const enemy of [[],["counterspell"]]){
        const ctx=rebuke(["empowered-spell"],enemy)
        assert.equal(ctx.actor.pools["uses:font-of-magic"],enemy.length?11:10)
        assert.equal(ctx.actor.spellSlots[1].value,1)
        assert.equal(ctx.actor.reactionAvailable,false)
    }
})

test("Shield can be countered even against Magic Missile, provided the countering caster can react",()=>{
    const ctx=setup(["magic-missile","counterspell"],["shield"])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,114)
    assert.equal(ctx.target.reactionAvailable,false)
    assert.equal(ctx.actor.reactionAvailable,false)
    assert.equal(ctx.actor.spellSlots[3].value,1)
    assert.equal(ctx.target.spellSlots[1].value,1)
})

test("a subtle, componentless counterspell prevents a returning counter",()=>{
    const ctx=setup(["magic-missile","counterspell"],[vocal("counterspell"),"font-of-magic","subtle-spell"])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,120)
    assert.equal(ctx.target.pools["uses:font-of-magic"],10)
    assert.equal(ctx.actor.spellSlots[3].value,2)
    assert.ok(ctx.actor.reactionAvailable)
})

test("temporary hit points expire with their own spell and never remove another source's replacement",()=>{
    for(const replace of [false,true]){
        const ctx=setup(["false-life","font-of-magic","extended-spell"])
        const action=ctx.actor.actions.find(a=>a.srd?.metamagic==="extended-spell")
        assert.ok(action)
        assert.ok(resolveSrdAction({...ctx,action}))
        const entry=effect(ctx.actor,"false-life")
        assert.equal(entry.remaining,1200)
        assert.equal(ctx.actor.tempHP,5)
        if (replace) ctx.sim.grantTemporaryHitPoints(ctx.state,ctx.target,ctx.actor,"11","other",ctx.roller)
        ctx.sim.applyDamage(ctx.state,ctx.target,ctx.actor,new CombatActionModel({type:"damage"}),2,ctx.roundStats,{roller:ctx.roller})
        detach(ctx,entry)
        assert.equal(ctx.actor.tempHP,replace?9:0)
    }
})

test("an inspiration or unrelated source on the same actor survives the end of Heroism",()=>{
    const ctx=setup(["heroism"])
    assert.ok(resolveSrdAction(ctx))
    srdEvent(ctx,"start")
    assert.equal(ctx.actor.tempHP,5)
    ctx.sim.grantTemporaryHitPoints(ctx.state,ctx.actor,ctx.actor,"13","other",ctx.roller)
    detach(ctx,effect(ctx.actor,"heroism"))
    assert.equal(ctx.actor.tempHP,13)
})

test("ordinary recasting ends an earlier pair of twinned Foresights together",()=>{
    const ally=fighter("ally","party")
    const ctx=setup(["foresight","font-of-magic","twinned-spell"],[],[ally])
    const twin=ctx.actor.actions.find(a=>a.srd?.metamagic==="twinned-spell")
    const cast=action=>resolveSrdAction({...ctx,action,prepaid:{slot:9}})
    assert.ok(cast(twin))
    assert.ok(effect(ctx.actor,"foresight") && effect(ally,"foresight"))
    const old=effect(ctx.actor,"foresight")
    const newcomer=fighter("third","party")
    ctx.state.combatants.push(newcomer)
    assert.ok(cast(ctx.action))
    assert.ok(old.removed)
    assert.ok(!effect(ctx.actor,"foresight"))
    assert.ok(effect(newcomer,"foresight"))
    assert.ok(!effect(ally,"foresight"))
})

test("counterspelling an invisible caster requires sight before casting breaks Invisibility",()=>{
    for(const sees of [false,true]){
        const ctx=setup(["invisibility","magic-missile"])
        assert.ok(resolveSrdAction(ctx))
        const foe=fighter("counter","enemy",["counterspell"])
        if (sees) foe.senses.seeInvisibility=10
        ctx.state.combatants.push(foe)
        ctx.actor.actionSlotsRemaining=1
        assert.ok(resolveSrdAction({...ctx,action:ctx.actor.actions.find(a=>a.srd?.key==="magic-missile")}))
        assert.equal(foe.reactionAvailable,!sees)
        assert.equal(!!effect(ctx.actor,"invisibility"),false)
    }
})

test("an unseen attacker cannot be rebuked and neither an unseen nor an exhausted counter-caster justifies Subtle",()=>{
    for(const source of ["invisible","hidden","exhausted"]) {
        const ctx=setup([vocal("hellish-rebuke"),"font-of-magic","subtle-spell"],["counterspell"])
        if(source==="invisible") ctx.target.activeEffects=[{kind:"greater-invisibility"}]
        if(source==="hidden") ctx.target.hidden=true
        if(source==="exhausted") ctx.target.spellSlots={}
        srdEvent({...ctx,actor:ctx.target},"afterDamage",{target:ctx.actor,action:{id:"attack",tags:[]},damage:2})
        assert.equal(ctx.actor.pools["uses:font-of-magic"],11)
        assert.equal(ctx.actor.reactionAvailable,source!=="exhausted")
    }
})
