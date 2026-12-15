import test from "node:test"
import assert from "node:assert/strict"
import {setup,fighter} from "./duel.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {effect,attach,detach,isolate,has} from "../../scripts/srd/core.mjs"
import {impact} from "../../scripts/srd/falling.mjs"

const payload=id=>({id:"monster",name:"Stare",conditionPayload:{id,level:1,supported:true}})
test("ordinary non-damaging monster control ends concentration immediately, except for immune targets and lesser conditions",()=>{
    for (const id of ["paralyzed","incapacitated","petrified","stunned","unconscious","poisoned","restrained"]) {
        const ctx=verticalScene(["fly"])
        const {actor,sim,state,target}=ctx
        assert.ok(resolveSrdAction(ctx))
        assert.ok(actor.concentration && effect(actor,"fly"))
        actor.conditionImmunities.push(id)
        assert.equal(sim.applyCondition(state,target,actor,payload(id)),false)
        assert.ok(actor.concentration)
        actor.conditionImmunities.pop()
        assert.equal(sim.applyCondition(state,target,actor,payload(id)),true)
        const allowed=["poisoned","restrained"].includes(id)
        assert.equal(!!actor.concentration,allowed,id)
        assert.equal(!!effect(actor,"fly"),allowed,id)
    }
})
test("fall damage wakes the victim and breaks concentration without crediting the caster or provoking retaliation",()=>{
    const ctx=verticalScene(["dark-ones-blessing"],{enemy:["hellish-rebuke","retaliation"],x:2})
    const {actor,target,roundStats,state}=ctx
    target.actions.push(attack(5))
    state.options.showDebugRun=true
    target.concentration={id:"held"}
    const sleep=attach({...ctx,action:{id:"sleep",srd:{key:"sleep"}}},target,{key:"sleep"})
    impact(ctx,target,30)
    assert.equal(target.damageTaken,6)
    assert.ok(sleep.removed && has(target,"prone"))
    assert.equal(target.concentration,null)
    assert.equal(actor.damageDealt,0)
    assert.equal(actor.damageTaken,0)
    assert.equal(roundStats.partyDamage,0)
    assert.ok(target.reactionAvailable)
    assert.equal(target.spellSlots[1].value,2)
    assert.equal(state.events.find(e=>e.type==="damage").actorId,undefined)
    target.currentHP=1
    impact(ctx,target,20)
    assert.ok(target.dead)
    assert.equal(actor.kills,0)
    assert.equal(actor.tempHP,0)
})
test("loss of magical flight during isolation resolves with the current turn's roller when the creature returns",()=>{
    const ctx=verticalScene(["fly"],{ceiling:20})
    const {actor,target,sim,state,roller,roundStats}=ctx
    const shot=attack()
    actor.actions.push(shot)
    target.actions.push(attack(5))
    actor.movementSpent=0
    assert.ok(resolveSrdAction(ctx))
    sim.prepareMovementForAction(state,actor,shot,roller,roundStats)
    assert.equal(actor.position.elevation,15)
    const maze=attach({...ctx,actor:target,action:{id:"maze",srd:{key:"maze"}}},actor,{key:"maze"})
    isolate(maze)
    sim.endConcentration(state,actor)
    assert.equal(actor.position.elevation,15)
    assert.equal(actor.damageTaken,0)
    detach({...ctx,actor:target,roller:{roll:()=>5}},maze)
    assert.equal(actor.position.elevation,0)
    assert.equal(actor.damageTaken,5)
    assert.ok(!actor.flying && has(actor,"prone"))
})
test("a free order preserves Action Surge even without a map and cannot turn a living enemy into a victory",()=>{
    const ctx=setup(["dominate-person"],["action-surge"])
    const {actor,target,sim,state,roller,roundStats}=ctx
    target.srd.kind="humanoid"
    const pool=target.srd.poolKeys["action-surge"]
    assert.ok(target.pools[pool])
    const before=target.pools[pool]
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.team,actor.team)
    sim.runTurn(state,target,roller,roundStats)
    assert.equal(target.pools[pool],before)
    assert.equal(sim.getWinner(state),null)
    const stats=sim.createRoundStats(state)
    assert.equal(stats.aliveParty,1)
    assert.equal(stats.aliveEnemies,1)
})
test("a downed dominated party member gets death saves, a downed dominated enemy dies",()=>{
    for (const side of ["party","enemy"]) {
        const ctx=setup(["dominate-person"])
        const {actor,target,sim,state,roller,roundStats}=ctx
        state.options.useDeathSaves=true
        if(side==="party") [target.team,actor.team]=[actor.team,target.team]
        target.srd.kind="humanoid"
        assert.ok(resolveSrdAction(ctx))
        assert.notEqual(target.team,side)
        sim.applyDamage(state,actor,target,attack(),target.currentHP,roundStats,{roller})
        assert.equal(target.dead,side==="enemy")
        if (side==="party") {
            assert.equal(target.lifeState,"unstable")
            assert.equal(sim.getWinner(state),null)
            assert.equal(state.firstPartyDropRound,state.round)
            sim.applyDamage(state,actor,target,attack(),2,roundStats,{roller})
            assert.equal(target.deathFailures,1)
            sim.runTurn(state,target,roller,roundStats)
            assert.equal(target.deathFailures,2)
        }
    }
})
test("a dominated combatant contributes statistics to the original team while targeting the controller's opponents",()=>{
    const other=fighter("other","enemy",[],{position:{x:3,y:1},AC:5})
    const ctx=setup(["dominate-person"],[],[other])
    const {target,sim,state,roller,roundStats}=ctx
    target.srd.kind="humanoid"
    target.actions.push(attack(5))
    assert.ok(resolveSrdAction(ctx))
    sim.runTurn(state,target,roller,roundStats)
    assert.equal(other.damageTaken,5)
    assert.equal(roundStats.enemyDamage,5)
    assert.equal(roundStats.partyDamage,0)
})
