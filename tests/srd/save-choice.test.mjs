import test from "node:test"
import assert from "node:assert/strict"
import { item,fighter,setup } from "./duel.mjs"
import { resolveSrdAction,srdEvent,srdActionScore,srdTargets } from "../../scripts/srd/effects.mjs"
import { effect,has } from "../../scripts/srd/core.mjs"

function area(key,plan,allies=[]) {
    const ctx=setup([item(key,{school:"evo"}),"font-of-magic",...plan],[],allies)
    ctx.sim.chooseTargets=()=>[ctx.target,ctx.actor,...allies]
    const get=meta=>ctx.actor.actions.find(a=>a.srd?.key===key && a.srd?.metamagic===meta)
    return {...ctx,get,cast:meta=>resolveSrdAction({...ctx,action:get(meta)})}
}
const support=(id,hp=120)=>fighter(id,"party",[],{position:{x:2,y:2},currentHP:hp})

test("Sculpt Spells only protects visible others, never the wizard",()=>{
    const ally=support("ally"),hidden=support("hidden")
    hidden.hidden=true
    const ctx=area("fireball",["sculpt-spells"],[ally,hidden])
    assert.ok(ctx.cast())
    assert.equal(ctx.actor.currentHP,104)
    assert.equal(ally.currentHP,120)
    assert.equal(hidden.currentHP,104)
    assert.equal(ctx.target.currentHP,104)
})

test("Sculpt Spells uses 1 + actual slot choices and prioritizes the endangered allies",()=>{
    const allies=Array.from({length:6},(_,index)=>support("friend"+index,index===5?3:120))
    const ctx=area("fireball",["sculpt-spells"],allies)
    ctx.actor.spellSlots[3].value=0
    ctx.sim.chooseTargets=()=>[...allies,ctx.target]
    assert.ok(ctx.cast())
    assert.equal(allies[5].currentHP,3)
    assert.equal(allies.filter(a=>a.currentHP===102).length,1)
})

test("Sculpt Spells protects an evocation zone's initial save but not a later burn with no saving throw",()=>{
    const ally=support("ally")
    const ctx=area("wall-of-fire",["sculpt-spells"],[ally])
    ctx.actor.position.x=14
    assert.ok(ctx.cast())
    assert.equal(ally.currentHP,120)
    ctx.state.srdTurn=2
    srdEvent({...ctx,actor:ally},"end")
    assert.equal(ally.currentHP,110)
})

test("Careful Spell grants half damage on a successful save at casting, not on future rounds",()=>{
    const ally=support("ally")
    const ctx=area("insect-plague",["careful-spell"],[ally])
    ctx.actor.position.x=14
    assert.ok(ctx.get("careful-spell"))
    assert.ok(ctx.cast("careful-spell"))
    assert.equal(ally.currentHP,114)
    assert.equal(ctx.target.currentHP,108)
    ctx.state.srdTurn=2
    srdEvent({...ctx,actor:ally},"end")
    assert.equal(ally.currentHP,102)
})

test("Careful Spell has one shared set of chosen creatures, and the AI does not charge it to avoid zero friendly saves",()=>{
    const allies=[support("a"),support("b",3)]
    const ctx=area("fireball",["careful-spell"],allies)
    ctx.actor.abilityMods.cha=1
    const score=action=>srdActionScore({...ctx,action})
    ctx.sim.chooseTargets=()=>[ctx.target]
    assert.equal(score(ctx.get("careful-spell")),0)
    ctx.sim.chooseTargets=()=>[ctx.target,...allies]
    assert.ok(ctx.cast("careful-spell"))
    assert.equal(allies[0].currentHP,104)
    assert.equal(allies[1].damageTaken,8)
    assert.equal(ctx.actor.pools["uses:font-of-magic"],10)
})

test("Heightened Spell is held for the chosen creature's first deferred save in a zone",()=>{
    const other=fighter("other","enemy",[],{position:{x:3,y:1}})
    const ctx=area("web",["heightened-spell"],[other])
    ctx.actor.position.x=11
    const modes=[]
    ctx.roller.d20=mode=>{modes.push(!!mode.disadvantage);return 20}
    assert.ok(ctx.cast("heightened-spell"))
    assert.deepEqual(modes,[])
    for(const actor of [other,ctx.target,ctx.target]) srdEvent({...ctx,actor},"start")
    assert.deepEqual(modes,[false,true,false])
    assert.ok(!has(ctx.target,"restrained"))
    assert.equal(ctx.actor.pools["uses:font-of-magic"],8)
})

test("a Potent Cantrip deals half on success with no failed-save rider and no effect on a creature that cannot hear it",()=>{
    const ctx=area("vicious-mockery",["potent-cantrip"])
    ctx.target.saveBonuses.wis=30
    assert.ok(ctx.cast())
    assert.equal(ctx.target.currentHP,119)
    assert.ok(!effect(ctx.target,"vicious-mockery"))
    ctx.target.conditions=[{id:"deafened"}]
    assert.deepEqual(srdTargets({...ctx,action:ctx.get()}),[])
})

test("Heightened Spell is worth using against a dangerous single save but not against automatic failures",()=>{
    const ctx=area("disintegrate",["heightened-spell"])
    const score=action=>srdActionScore({...ctx,action})
    assert.ok(score(ctx.get("heightened-spell"))>score(ctx.get()))
    ctx.target.conditions=[{id:"paralyzed"}]
    assert.equal(score(ctx.get("heightened-spell")),0)
})

test("Delayed Blast Fireball stores visible allies at casting, does not protect a late arrival and keeps friendly fire on the caster",()=>{
    const friend=support("one"),late=support("two")
    late.position.x=10
    const ctx=area("delayed-blast-fireball",["sculpt-spells"],[friend,late])
    assert.ok(ctx.cast())
    friend.hidden=true
    late.position.x=2
    ctx.state.srdTurn=3
    ctx.sim.endConcentration(ctx.state,ctx.actor,{reason:"test"})
    assert.equal(friend.currentHP,120)
    assert.equal(late.currentHP,96)
    assert.equal(ctx.actor.currentHP,96)
})

test("the first end-of-turn saving throw against Power Word Stun is eligible for Heightened Spell",()=>{
    const ctx=area("power-word-stun",["heightened-spell"])
    const modes=[]
    ctx.roller.d20=mode=>{modes.push(Boolean(mode.disadvantage));return 1}
    assert.ok(ctx.get("heightened-spell"))
    assert.ok(ctx.cast("heightened-spell"))
    assert.deepEqual(modes,[])
    for(let turn=2;turn<=3;turn++) {
        ctx.state.srdTurn=turn
        srdEvent({...ctx,actor:ctx.target},"end")
    }
    assert.deepEqual(modes,[true,false])
})

test("Careful Spell cannot be spent on a save delayed until another creature's turn",()=>{
    const ctx=area("web",["careful-spell"])
    assert.ok(!ctx.get("careful-spell"))
})

test("careful spell scores the actual wall footprint, not only its primary enemy",()=>{
    for(const key of ["wall-of-ice","wind-wall","storm-of-vengeance"]){
        const friend=support("friend")
        const ctx=area(key,["careful-spell"],[friend])
        ctx.actor.position.x=key==="storm-of-vengeance" ? 81 : 10
        const score=meta=>srdActionScore({...ctx,action:ctx.get(meta)})
        assert.ok(score("careful-spell")>score(),key)
        friend.position.x=120
        assert.equal(score("careful-spell"),0)
    }
})

test("the AI cannot prefer a paid save option without a valid trigger just because a target is out of range",()=>{
    for (const [key,meta] of [["fireball","careful-spell"],["disintegrate","heightened-spell"]]) {
        const ctx=area(key,[meta])
        ctx.target.position.x=42
        ctx.target.conditions.push({id:"stunned"})
        assert.equal(srdActionScore({...ctx,action:ctx.get(meta)}),0)
        assert.ok(srdActionScore({...ctx,action:ctx.get()})>0)
    }
})
