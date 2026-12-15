import test from "node:test"
import assert from "node:assert/strict"
import { DiceRoller } from "../../scripts/combat-simulator.mjs"
import { applyCondition, attach, detach, effect, has } from "../../scripts/srd/core.mjs"
import { resolveSrdAction, srdActionScore, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { fighter, item, setup } from "./duel.mjs"

const lay="lay-on-hands"
const pool="uses:"+lay
function ailment(ctx,target,key,id) {
    const curse={...ctx,actor:ctx.target,action:{id:key,name:key,tags:["spell"],srd:{key}}}
    if (id) assert.ok(applyCondition(curse,target,id))
    return attach(curse,target,{key,condition:id || "",remaining:10})
}

test("Lay on Hands cures a poison and a disease for five points each even when HP is full",()=>{
    for (const [left,count] of [[4,0],[5,1],[9,1],[10,2],[11,2]]) {
        const ctx=setup([item(lay,{uses:{max:15,spent:15-left}})])
        ctx.action=ctx.actor.actions.find(a=>a.srd?.key===lay)
        ctx.actor.conditions=[{id:"poisoned"},{id:"diseased"}]
        assert.equal(srdActionScore(ctx)>0,!!count)
        assert.equal(resolveSrdAction(ctx),!!count)
        assert.equal(ctx.actor.pools[pool],left-count*5)
        assert.equal(ctx.actor.conditions.length,2-count)
        assert.equal(ctx.actor.currentHP,120)
        assert.equal(ctx.actor.resourcesUsed,count*5)
    }
})
test("Lay on Hands still prioritizes a downed ally over curing the paladin's own poison",()=>{
    const ally=fighter("ally","party",[],{currentHP:0})
    const ctx=setup([lay],[],[ally])
    ctx.actor.conditions=[{id:"poisoned"}]
    ctx.actor.pools[pool]=5
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ally.currentHP,5)
    assert.ok(has(ctx.actor,"poisoned"))
})
test("Lesser Restoration, Heal, Mass Heal and Lay on Hands remove Contagion and its vulnerability",()=>{
    for(const key of ["lesser-restoration","heal","mass-heal",lay]) {
        const ctx=setup([key],["contagion"])
        const action=ctx.target.actions.find(a=>a.srd?.key==="contagion")
        assert.ok(resolveSrdAction({...ctx,actor:ctx.target,action,roller:new DiceRoller(()=>0.7)}))
        assert.ok(effect(ctx.actor,"contagion"))
        assert.ok(ctx.actor.activeEffects.some(e=>e.kind==="contagion"))
        assert.ok(srdActionScore(ctx)>0,key)
        assert.ok(resolveSrdAction(ctx))
        assert.ok(!effect(ctx.actor,"contagion"))
        assert.ok(!ctx.actor.activeEffects.some(e=>e.kind==="contagion"))
        if (key===lay) assert.equal(ctx.actor.pools[pool],50)
    }
})
test("disease immunity applies to Contagion but only poison immunity also prevents poison",()=>{
    for (const key of ["purity-of-body","natures-ward","divine-health"]) {
        const ctx=setup(["contagion"],[key])
        assert.equal(srdTargets(ctx).length,0,key)
        assert.equal(resolveSrdAction(ctx),false)
        assert.equal(applyCondition(ctx,ctx.target,"poisoned"),key==="divine-health")
    }
})
test("Nature's Ward only protects against charm and fear by fey and elementals",()=>{
    for (const id of ["charmed","frightened"]) for (const type of ["fey","elemental","humanoid"]) {
        const ctx=setup(["hold-person"],["natures-ward"])
        ctx.actor.srd.kind=type
        assert.equal(applyCondition(ctx,ctx.target,id),type==="humanoid")
    }
})
test("a cure removes the matching effect including its repeat save and leaves unrelated afflictions",()=>{
    const ctx=setup(["lesser-restoration"])
    const paralysis=ailment(ctx,ctx.actor,"hold-person","paralyzed")
    const blind=ailment(ctx,ctx.actor,"blindness-deafness","blinded")
    const ally=fighter("helper","party",["lesser-restoration"])
    ctx.state.combatants.push(ally)
    assert.ok(resolveSrdAction({...ctx,actor:ally,action:ally.actions[0]}))
    assert.ok(paralysis.removed)
    assert.ok(!has(ctx.actor,"paralyzed"))
    assert.ok(!blind.removed && has(ctx.actor,"blinded"))
    assert.ok(resolveSrdAction(ctx))
    assert.ok(blind.removed)
})
test("Greater Restoration removes only one curse or reduction and repairs max HP when exhaustion drops below four",()=>{
    const ctx=setup(["greater-restoration"])
    const curse=ailment(ctx,ctx.actor,"bestow-curse")
    assert.ok(resolveSrdAction(ctx))
    assert.ok(curse.removed)
    ctx.actor.conditions=[{id:"exhaustion",level:4}]
    ctx.actor.currentHP=ctx.actor.maxHP=60
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.conditions[0].level,3)
    assert.equal(ctx.actor.maxHP,120)
    assert.equal(ctx.actor.currentHP,60)
})
test("Aid keeps the extra maximum through condition ticks and removes the increase exactly once",()=>{
    const ctx=setup(["aid"])
    assert.ok(resolveSrdAction(ctx))
    const entry=effect(ctx.actor,"aid")
    assert.equal(ctx.actor.maxHP,125)
    ctx.sim.expireActiveEffects(ctx.actor,ctx.state,ctx.roller)
    assert.equal(ctx.actor.maxHP,125)
    assert.equal(ctx.actor.currentHP,125)
    detach(ctx,entry)
    assert.equal(ctx.actor.maxHP,120)
    assert.equal(ctx.actor.currentHP,120)
    ctx.sim.expireActiveEffects(ctx.actor,ctx.state,ctx.roller)
    assert.equal(ctx.actor.maxHP,120)
})
test("Contagion counts end-of-turn saves with the current roller and stops after three successes",()=>{
    const ctx=setup(["contagion"])
    assert.ok(resolveSrdAction({...ctx,roller:new DiceRoller(()=>0.7)}))
    const disease=effect(ctx.target,"contagion")
    for (const roll of [0.1,0.9,0.9,0.9]) {
        srdEvent({...ctx,actor:ctx.target,roller:new DiceRoller(()=>roll)},"end")
    }
    assert.equal(disease.failures,1)
    assert.equal(disease.successes,3)
    assert.ok(disease.removed)
})
