import test from "node:test"
import assert from "node:assert/strict"
import { createSceneRuntime,captureScene } from "../../scripts/scene/scene.mjs"
import { DiceRoller } from "../../scripts/combat-simulator.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { resolveSrdAction, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { applyCondition, effect, has } from "../../scripts/srd/core.mjs"
import { checkMode } from "../../scripts/srd/checks.mjs"
import { fighter, setup } from "./duel.mjs"

function room(key="eyebite",others=[]) {
    const ctx=setup([key,...(key==="draconic-presence"?["font-of-magic"]:[])],[],others)
    const {state,target}=ctx
    state.srdTurn=1
    target.position.x=6
    state.world=createSceneRuntime(captureScene({id:"room",width:4500,height:900,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:true,bright:true}},
        walls:[{id:"wall",c:[1500,0,1500,900],move:20,sound:20,sight:20,light:20}]}))
    for (const c of state.combatants) {c.engaged=true;attachWorld(state,c)}
    state.world.setTokens(state.combatants)
    return ctx
}
const phase=(ctx,who,when="start",roll=4)=>srdEvent({...ctx,actor:who,roller:new DiceRoller(()=>(roll-.5)/20)},when)
const dragon=(others=[])=>room("draconic-presence",others)
test("Draconic Presence costs five points, applies on a hostile start including later entrants and lasts out of range",()=>{
    const later=fighter("later","enemy",[],{position:{x:20,y:1}})
    const ally=fighter("ally","party",[],{position:{x:4,y:2}})
    const ctx=dragon([later,ally])
    const {actor,target,sim,state}=ctx
    const pool=actor.srd.poolKeys["font-of-magic"]
    actor.pools[pool]=5
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.pools[pool],0)
    assert.ok(actor.concentration && !has(target,"frightened"))
    phase(ctx,later)
    phase(ctx,ally)
    assert.ok(!has(later,"frightened") && !has(ally,"frightened"))
    phase(ctx,target)
    assert.ok(has(target,"frightened"))
    later.position.x=8
    phase(ctx,later,"move")
    assert.ok(!has(later,"frightened"))
    phase(ctx,later)
    assert.ok(has(later,"frightened"))
    later.position.x=30
    phase(ctx,later,"start",20)
    assert.ok(has(later,"frightened"))
    sim.endConcentration(state,actor)
    assert.ok(!has(target,"frightened") && !has(later,"frightened"))
    assert.ok(!resolveSrdAction(ctx))
})
test("a Draconic Presence save ends only this source and prevents another attempt within 24 hours",()=>{
    const ctx=dragon()
    const {actor,target,sim,state,action}=ctx
    assert.ok(resolveSrdAction(ctx))
    phase(ctx,target)
    assert.ok(has(target,"frightened"))
    phase(ctx,target,"start",20)
    assert.ok(!has(target,"frightened"))
    phase(ctx,target)
    assert.ok(!has(target,"frightened"))
    sim.endConcentration(state,actor)
    assert.deepEqual(srdTargets(ctx),[])
    assert.ok(!resolveSrdAction(ctx))
    state.round+=14400
    assert.ok(srdTargets(ctx).includes(target))
    assert.ok(sim.isActionAvailable(action,state.options,actor))
})
test("Draconic Presence chooses awe against fear immunity and ignores enemies immune to both",()=>{
    const ctx=dragon()
    ctx.target.conditionImmunities=["frightened","charmed"]
    assert.deepEqual(srdTargets(ctx),[])
    ctx.target.conditionImmunities=["frightened"]
    assert.ok(resolveSrdAction(ctx))
    phase(ctx,ctx.target)
    assert.ok(has(ctx.target,"charmed") && !has(ctx.target,"frightened"))
})
test("an aura ending after ten rounds cleans all conditions and does not erase a different source of fear",()=>{
    const ctx=dragon()
    const {actor,target}=ctx
    assert.ok(resolveSrdAction(ctx))
    phase(ctx,target)
    const friend=fighter("independent","party")
    assert.ok(applyCondition({...ctx,actor:friend},target,"frightened",{id:"fear",tags:["spell"]}))
    for(let i=0;i<10;i++) phase(ctx,actor)
    assert.ok(!actor.concentration)
    assert.deepEqual(target.conditions.filter(c=>c.id==="frightened").map(c=>c.sourceCombatantId),["independent"])
})
const follow=ctx=>ctx.actor.actions.find(a=>a.srd?.key==="eyebite" && a.srd.follow)
test("Eyebite remembers a successful initial save only within the current casting",()=>{
    const ctx=room()
    const {actor,target,sim,state}=ctx
    target.saveBonuses.wis=30
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.spellSlots[6].value,1)
    assert.ok(actor.concentration && follow(ctx))
    const old=follow(ctx)
    assert.deepEqual(srdTargets({...ctx,action:old}),[])
    target.saveBonuses.wis=0
    sim.endConcentration(state,actor)
    assert.ok(!follow(ctx))
    assert.ok(resolveSrdAction(ctx))
    assert.ok(has(target,"unconscious"))
    assert.deepEqual(srdTargets({...ctx,action:old}),[])
})
test("Eyebite sleepers can be shaken awake or woken by damage, the caster can spend another action but no slot",()=>{
    const helper=fighter("helper","enemy",[],{position:{x:6,y:2},maxHP:200})
    const ctx=room("eyebite",[helper])
    const {actor,target,state,sim,roller,roundStats}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.ok(has(target,"unconscious"))
    const again=follow(ctx)
    assert.ok(!srdTargets({...ctx,action:again}).includes(target))
    assert.ok(srdEvent({...ctx,actor:helper},"wakeAlly"))
    assert.equal(helper.actionSlotsRemaining,0)
    assert.ok(!has(target,"unconscious"))
    actor.actionSlotsRemaining=1
    phase(ctx,actor)
    assert.ok(resolveSrdAction({...ctx,action:again}))
    assert.ok(has(target,"unconscious"))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.spellSlots[6].value,1)
    sim.applyDamage(state,actor,target,{name:"damage",tags:[]},1,roundStats,{adjusted:true,roller})
    assert.ok(!has(target,"unconscious") && actor.concentration)
    actor.saveBonuses.con=30
    sim.applyDamage(state,target,actor,{name:"damage",tags:[]},1,roundStats,{adjusted:true,roller})
    assert.equal(follow(ctx),again)
})
test("Eyebite panic ends only at 60 feet or more outside sight, and is not removed by damage",()=>{
    const ctx=room()
    const {actor,target,state,sim,roller,roundStats}=ctx
    target.conditionImmunities=["unconscious"]
    assert.ok(resolveSrdAction(ctx))
    assert.ok(has(target,"frightened") && effect(target,"eyebite").directive==="fear")
    sim.applyDamage(state,actor,target,{name:"damage",tags:[]},1,roundStats,{adjusted:true,roller})
    target.position.x=13
    phase(ctx,target,"move")
    assert.ok(has(target,"frightened"))
    target.position.x=16
    phase(ctx,target,"move")
    assert.ok(!has(target,"frightened"))
})
test("Eyebite sickened imposes disadvantage on attacks and ability checks until a successful end save",()=>{
    const ctx=room()
    const {actor,target}=ctx
    target.conditionImmunities=["unconscious","frightened"]
    assert.ok(resolveSrdAction(ctx))
    const mode={}
    const trying={...ctx,actor:target}
    srdEvent(trying,"attackMode",{mode,target:actor,action:{tags:[]}})
    assert.ok(mode.disadvantage && checkMode(trying,target,"wis").disadvantage)
    phase(ctx,target,"end",20)
    assert.ok(!effect(target,"eyebite") && !checkMode(trying,target,"wis").disadvantage)
    assert.ok(!srdTargets({...ctx,action:follow(ctx)}).includes(target))
})
test("a late Eyebite target cannot retain the condition after the casting expires",()=>{
    const ctx=room()
    const {actor,target,state,sim,roller,roundStats}=ctx
    assert.ok(resolveSrdAction(ctx))
    sim.applyDamage(state,actor,target,{name:"damage",tags:[]},1,roundStats,{adjusted:true,roller})
    for (let i=0;i<9;i++) phase(ctx,actor)
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...ctx,action:follow(ctx)}))
    phase(ctx,actor)
    assert.ok(!actor.concentration && !has(target,"unconscious") && !follow(ctx))
})
