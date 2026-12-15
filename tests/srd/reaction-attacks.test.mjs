import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {setup,fighter} from "./duel.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {attach} from "../../scripts/srd/core.mjs"

function weapon(data={}) {
    return new CombatActionModel({type:"attack",name:"Lash",id:"Lash",sourceId:"item",range:5,
        reach:5,attackBonus:15,damageFormula:"8",tags:["melee","weaponAttack"],...data})
}
function provoke(ctx,to) {
    const {actor,target,sim,state,roller,roundStats}=ctx
    sim.resolveOpportunityAttacks(state,actor,actor.position,to??{x:0,y:1},roller,roundStats)
    return [target.reactionAvailable,actor.damageTaken]
}
test("no reaction or AI threat from a depleted, disarmed, charmed or gaseous attacker or an unreachable target",()=>{
    for(const reason of ["spent","ammo","recharging","costs","disarmed","gaseous-form","charmed","resilient-sphere","bonus","legendary","familiar"]) {
        const ctx=setup([])
        const {actor,target,sim,state}=ctx
        const a=weapon()
        target.actions=[a]
        if(reason==="spent") {a.uses=1;a.usesRemaining=0}
        if(reason==="ammo") a.srd={ammunition:[{key:"ammo",cost:1,remaining:0}]}
        if(reason==="recharging") {a.recharge=6;a.rechargeCharged=false}
        if(reason==="costs") a.costs=[{key:"one",cost:1,remaining:0}]
        if(reason==="disarmed") target.srdDropped=new Set(["item"])
        if(reason==="gaseous-form") attach({...ctx,action:{id:reason}},target,{key:reason})
        if(reason==="resilient-sphere") attach({...ctx,action:{id:reason}},actor,{key:reason})
        if(reason==="charmed") target.conditions=[{id:"charmed",sourceCombatantId:actor.id}]
        if(reason==="legendary" || reason==="bonus") a.actionSlot=reason
        if(reason==="familiar") target.srdFamiliarOf="master"
        assert.equal(sim.getReachThreats(state,actor).length,0,reason)
        assert.deepEqual(provoke(ctx),[true,0],reason)
    }
})
test("a charged melee attack costs one reaction and the actual charge, even on a miss, never an action",()=>{
    for (const hit of [true,false]) {
        const ctx=setup([])
        const {target}=ctx
        const a=weapon({attackBonus:hit?15:-3})
        a.costs=[{key:"charge",remaining:1,label:"Device",cost:1}]
        a.srd={ammunition:[{key:"ammo",remaining:3,cost:1,label:"Ammo"}]}
        target.actions=[a]
        target.actionSlotsRemaining=2
        assert.deepEqual(provoke(ctx),[false,hit?8:0])
        assert.equal(target.actionSlotsRemaining,2)
        assert.ok(!target.bonusSpent)
        assert.equal(target.pools.charge,0)
        assert.equal(target.pools.ammo,2)
        assert.equal(target.actionUses["Opportunity: Lash"],1)
        target.reactionAvailable=true
        assert.deepEqual(provoke(ctx),[true,hit?8:0])
    }
})
test("the legal reach crossed determines the attack even if the longest reach has more damage",()=>{
    const ctx=setup([])
    const {target}=ctx
    const far=weapon({id:"reach",reach:10,damageFormula:"25"})
    far.attacks[0].reach=10
    const near=weapon({id:"near",uses:1,usesRemaining:1})
    target.actions=[far,near]
    assert.deepEqual(provoke(ctx),[false,8])
    assert.equal(near.usesRemaining,0)
})
test("vertical movement uses the map's distance for leaving melee reach",()=>{
    const ctx=verticalScene([],{x:2})
    ctx.target.actions=[weapon()]
    assert.deepEqual(provoke(ctx,{...ctx.actor.position,elevation:20}),[false,8])
})
test("Retaliation does not bypass a prohibited, depleted or unavailable melee weapon",()=>{
    const ctx=setup([],["retaliation"])
    const {actor,target,sim,state,roller,roundStats}=ctx
    const a=weapon({uses:1,usesRemaining:0})
    a.usesRemaining=0
    target.actions=[a]
    const hit=()=>sim.applyDamage(state,actor,target,attack(5),2,roundStats,{roller})
    hit()
    assert.equal(actor.damageTaken,0)
    assert.ok(target.reactionAvailable)
    a.usesRemaining=1
    hit()
    assert.equal(actor.damageTaken,8)
    assert.equal(a.usesRemaining,0)
    assert.ok(!target.reactionAvailable)
})
test("an ordinary dominated attack never automatically spends ki or a spell slot on a hit",()=>{
    const other=fighter("other","enemy",[],{position:{x:3,y:1},AC:5})
    const ctx=setup(["dominate-person"],["monks-focus","stunning-strike","divine-smite"],[other])
    const {target,sim,state,roller,roundStats}=ctx
    target.srd.kind="humanoid"
    target.actions.push(weapon())
    const before=structuredClone(target.pools),slots=structuredClone(target.spellSlots)
    assert.ok(resolveSrdAction(ctx))
    sim.runTurn(state,target,roller,roundStats)
    assert.deepEqual(target.pools,before)
    assert.deepEqual(target.spellSlots,slots)
    assert.equal(other.damageTaken,8)
})

test("Giant Killer checks the actual hand, costs and reaction of a single legal attack",()=>{
    const c=setup([],["giant-killer"])
    const {actor,target,sim,state,roundStats,roller}=c
    actor.srd.sizeRank=3
    const bow=weapon({id:"bow",tags:["ranged","weaponAttack","twoHanded"],range:80,
        srd:{ammunition:[{key:"arrows",cost:1,remaining:1,label:"arrow"}]}})
    const blade=weapon({uses:1,usesRemaining:0})
    target.actions=[bow,blade]
    target.pools.arrows=1
    target.srd.carriesShield=true
    const hit=()=>sim.applyDamage(state,actor,target,attack(5),2,roundStats,{roller})
    hit()
    assert.equal(target.reactionAvailable,true)
    assert.equal(actor.damageTaken,0)
    blade.usesRemaining=1
    hit()
    assert.equal(target.reactionAvailable,false)
    assert.equal(blade.usesRemaining,0)
    assert.equal(actor.damageTaken,8)
    assert.equal(target.pools.arrows,1)
    target.reactionAvailable=true
    target.srd.carriesShield=false
    hit()
    assert.equal(target.reactionAvailable,false)
    assert.equal(target.pools.arrows,0)
    assert.equal(actor.damageTaken,16)
    target.reactionAvailable=true
    hit()
    assert.equal(target.reactionAvailable,true)
})
