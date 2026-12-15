import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {attach} from "../../scripts/srd/core.mjs"
import {observe} from "../../scripts/combat/scene-combat.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"

test("the last visible enemy drops concentration, opens sight and alerts sentries before victory exactly once",()=>{
    const watch=fighter("guard","enemy",[],{position:{x:21,y:2,levelId:"base",elevation:0}})
    const ctx=verticalScene(["fire-bolt"],{extra:[watch]})
    const {sim,state,actor,target,action,roller,roundStats}=ctx
    target.concentration={id:"fog"}
    attach({...ctx,actor:target,concentrationId:"fog"},target,{key:"fog-cloud",
        zone:{kind:"fog",position:{x:11,y:2,elevation:0,levelId:"base"},radius:10}})
    watch.engaged=false
    observe(sim,state)
    assert.equal(watch.engaged,false)
    assert.equal(state.world.canSense(watch,actor),false)
    sim.applyDamage(state,actor,target,action,999,roundStats,{roller})
    assert.equal(target.dead,true)
    assert.equal(state.srdZones.length,0)
    let checks=0
    const sense=state.world.canSense
    state.world.canSense=(listener,t)=>{if(listener===watch)checks++;return sense(listener,t)}
    for(let i=0;i<100;i++)assert.equal(sim.getWinner(state),null)
    assert.equal(watch.engaged,true)
    assert.equal(watch.joinedRound,state.round)
    assert.equal(checks,1)
})

test("a hostile control effect enrolls a neutral on the other side before the next initiative round",()=>{
    for (const spell of ["entangle","faerie-fire","hypnotic-pattern"]) {
        const neutral=fighter("innocent","neutral",[],{position:{x:6,y:2,levelId:"base"}})
        const ctx=verticalScene([spell],{extra:[neutral]})
        assert.equal(neutral.engaged,false)
        assert.ok(resolveSrdAction(ctx))
        assert.ok(neutral.srdEffects?.some(e=>e.key===spell),spell)
        assert.equal(neutral.engaged,true,spell)
        assert.equal(neutral.team,"enemy")
        assert.equal(neutral.joinedRound,ctx.state.round)
        assert.ok(ctx.sim.getTurnOrder(ctx.state).includes(neutral))
    }
})
test("a successful save, immunity or an inaccessible plane does not conscript a bystander",()=>{
    for (const props of [{saveBonuses:{str:100}},{conditionImmunities:["restrained"]},{srdIsolated:true},{srdEffects:[{key:"resilient-sphere"}]}]) {
        const neutral=fighter("innocent","neutral",[],{position:{x:6,y:2,levelId:"base"}})
        Object.assign(neutral,props)
        const ctx=verticalScene(["entangle"],{extra:[neutral]})
        assert.ok(resolveSrdAction(ctx))
        assert.equal(neutral.engaged,false)
        assert.equal(neutral.team,"neutral")
        assert.ok(!neutral.conditions.some(c=>c.id==="restrained"))
    }
})
