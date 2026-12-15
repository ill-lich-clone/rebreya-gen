import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdEvent } from "../../scripts/srd/effects.mjs"
import { effect } from "../../scripts/srd/core.mjs"
import { createSceneRuntime, captureScene } from "../../scripts/scene/scene.mjs"
import { setup, fighter } from "./duel.mjs"

const sword=(props={})=>new CombatActionModel({name:"Клинок",type:"attack",range:5,
    tags:["weaponAttack","melee","str"],attackBonus:12,damageFormula:"6",damageType:"slashing",...props})
const hit=(ctx,a=sword())=>ctx.sim.resolveAttackDamage(ctx.state,ctx.actor,ctx.target,a,ctx.roller,ctx.roundStats,a.attacks[0])
const ally=(id,team,props={})=>fighter(id,team,[],{position:{x:2,y:2},...props})
const shield=equipped=>({id:"shield",type:"equipment",system:{equipped,type:{value:"shield"}}})

test("Protection requires an equipped shield and one unused reaction within 5 feet",()=>{
    for (const [gear,range,used,expected] of [[[],1,false,false],[[shield(false)],1,false,false],
        [[shield(true)],2,false,false],[[shield(true)],1,true,false],[[shield(true)],1,false,true]]) {
        const guard=fighter("guard","enemy",["protection",...gear],{position:{x:2,y:1+range}})
        const ctx=setup([],[],[guard])
        guard.reactionAvailable=!used
        const mode={}
        srdEvent(ctx,"attackMode",{target:ctx.target,action:sword(),mode})
        assert.equal(!!mode.disadvantage,expected)
        assert.equal(guard.reactionAvailable,!used && !expected)
    }
})
test("Multiattack Defense applies after a hit for zero damage, separately for each attacker",()=>{
    const partner=ally("friend","party")
    const ctx=setup([],["multiattack-defense"],[partner])
    const {actor,target,state}=ctx
    state.srdTurn=1
    const action=sword()
    target.immunities=["slashing"]
    const bonus=a=>srdEvent({...ctx,actor:a},"attackBonus",{action,target,margin:1,d20:9})
    assert.equal(bonus(actor),0)
    assert.ok(hit(ctx,action))
    assert.equal(target.currentHP,target.maxHP)
    assert.equal(bonus(actor),-4)
    assert.equal(bonus(partner),0)
    assert.ok(hit({...ctx,actor:partner},action))
    assert.equal(bonus(actor),-4)
    assert.equal(bonus(partner),-4)
    state.srdTurn++
    assert.equal(bonus(actor),0)
})
test("a miss never enables Multiattack Defense",()=>{
    const ctx=setup([],["multiattack-defense"])
    ctx.target.AC=40
    assert.ok(!hit(ctx))
    assert.equal(srdEvent(ctx,"attackBonus",{target:ctx.target,action:sword(),d20:10,margin:-5}),0)
})
test("Horde Breaker is once on the hunter's turn, not on a reaction, and needs another arrow",()=>{
    for (const [reaction,quantity,expected] of [[true,2,0],[false,1,0],[false,2,6]]) {
        const other=ally("second","enemy")
        const ctx=setup(["horde-breaker"],[],[other])
        const {actor,state,target}=ctx
        state.turn={actor:reaction?target:actor}
        actor.pools.ammo=quantity
        const attack=sword({tags:["ranged","weaponAttack"],range:30,srd:{ammunition:[{key:"ammo",cost:1,remaining:quantity}]}})
        hit(ctx,attack)
        assert.equal(other.maxHP-other.currentHP,expected)
        assert.equal(actor.pools.ammo,quantity-1-Number(expected>0))
        if (expected) {
            hit(ctx,sword())
            assert.equal(other.maxHP-other.currentHP,expected)
        }
    }
})
test("Horde Breaker remains available when the triggering strike defeats its first target",()=>{
    const other=ally("second","enemy")
    const ctx=setup(["horde-breaker"],[],[other])
    ctx.target.currentHP=1
    hit(ctx)
    assert.ok(ctx.target.dead)
    assert.equal(other.currentHP,other.maxHP-6)
})
test("Horde Breaker cannot use Sanctuary to redirect back to the first victim",()=>{
    const other=ally("second","enemy")
    const ctx=setup(["horde-breaker"],[],[other])
    other.srdEffects=[{key:"sanctuary",actor:other,action:{id:"ward",saveDC:30,tags:["spell"]}}]
    hit(ctx)
    assert.equal(ctx.target.currentHP,ctx.target.maxHP-6)
    assert.equal(other.currentHP,other.maxHP)
})
test("a zero damage hit can still trigger Horde Breaker and Giant Killer",()=>{
    const other=ally("second","enemy")
    const ctx=setup(["horde-breaker"],["giant-killer"],[other])
    ctx.target.actions.push(sword())
    ctx.actor.size.width=2
    ctx.target.immunities=["slashing"]
    hit(ctx)
    assert.equal(ctx.target.currentHP,ctx.target.maxHP)
    assert.equal(ctx.actor.currentHP,ctx.actor.maxHP-6)
    assert.equal(other.currentHP,other.maxHP-6)
    assert.ok(!ctx.target.reactionAvailable)
})
test("Stand Against the Tide cannot redirect a friendly or ranged attack",()=>{
    for (const friendly of [true,false]) {
        const other=ally("other","party")
        const ctx=setup([],["stand-against-the-tide"],[other])
        if (friendly) ctx.target.team="party"
        srdEvent(ctx,"miss",{target:ctx.target,action:sword({tags:["weaponAttack",friendly?"melee":"ranged"]})})
        assert.equal(other.currentHP,other.maxHP)
        assert.ok(ctx.target.reactionAvailable)
    }
})
test("Stand Against the Tide repeats the missed part, not the first part of a multiattack",()=>{
    const other=ally("other","party")
    const ctx=setup([],["stand-against-the-tide"],[other])
    const action=sword({attacks:[sword({damageFormula:"2"}),sword({damageFormula:"9"})]})
    srdEvent(ctx,"miss",{target:ctx.target,action,attackPart:action.attacks[1]})
    assert.equal(other.currentHP,other.maxHP-9)
})
test("Divine Strike and Foe Slayer wait for an attack on the user's own turn",()=>{
    const ctx=setup(["divine-strike","foe-slayer"])
    const {actor,target,state}=ctx
    actor.srd.choices={"favoredEnemy-1":"dragon"}
    target.srd.kind="dragon"
    state.turn={actor:target}
    assert.ok(hit(ctx))
    assert.equal(target.currentHP,target.maxHP-6)
    state.turn={actor}
    state.srdTurn=2
    assert.ok(hit(ctx))
    assert.equal(target.currentHP,target.maxHP-12-2-actor.abilityMods.wis)
})
test("Foe Slayer can turn a near miss into a hit and cannot add the bonus twice",()=>{
    const ctx=setup(["foe-slayer"])
    const {actor,target,state}=ctx
    actor.srd.choices={"favoredEnemy-1":"dragon"}
    target.srd.kind="dragon"
    state.turn={actor}
    assert.ok(!hit(ctx,sword({attackBonus:1})))
    assert.ok(hit(ctx,sword({attackBonus:6})))
    assert.equal(target.currentHP,target.maxHP-6)
    assert.ok(hit(ctx))
    assert.equal(target.currentHP,target.maxHP-12)
})
test("Hurl Through Hell follows a spell hit, returns the victim once, and never adds psychic damage to a fiend",()=>{
    for (const kind of ["fiend","humanoid"]) {
        const ctx=setup(["eldritch-blast","hurl-through-hell"])
        const {actor,target,state,sim}=ctx
        target.srd.kind=kind
        state.srdTurn=1
        target.AC=8
        assert.ok(resolveSrdAction(ctx))
        assert.ok(target.srdIsolated && !sim.canAct(target))
        assert.ok(!sim.canTarget(state,actor,target,sword()))
        const hp=target.currentHP
        assert.ok(hp<target.maxHP)
        srdEvent(ctx,"end")
        assert.ok(target.srdIsolated)
        state.srdTurn++
        srdEvent(ctx,"end")
        assert.ok(!target.srdIsolated && sim.canAct(target))
        assert.equal(target.currentHP,hp-(kind==="fiend"?0:30))
        assert.equal(actor.pools[actor.srd.poolKeys["hurl-through-hell"]],0)
        hit(ctx)
        assert.ok(!target.srdIsolated)
    }
})
test("Hurl Through Hell does not consume a use on a miss or require susceptibility to incapacitation",()=>{
    const ctx=setup(["hurl-through-hell"])
    const {actor,target,state,sim}=ctx
    target.conditionImmunities=["incapacitated"]
    state.srdTurn=1
    state.world=createSceneRuntime(captureScene({id:"planes",width:800,height:800,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}}}))
    state.world.setTokens(state.combatants)
    const key=actor.srd.poolKeys["hurl-through-hell"]
    assert.ok(!hit(ctx,sword({attackBonus:0})))
    assert.equal(actor.pools[key],1)
    assert.ok(hit(ctx))
    assert.equal(actor.pools[key],0)
    assert.ok(!sim.canAct(target))
    assert.ok(state.world.canPlace(actor,target.position,state.combatants))
    actor.position={...target.position}
    state.srdTurn++
    srdEvent(ctx,"end")
    assert.ok(sim.canAct(target))
    assert.notDeepEqual([actor.position.x,actor.position.y],[target.position.x,target.position.y])
})
test("Banishment also frees the cell until concentration ends",()=>{
    const ctx=setup(["banishment"])
    const {target,actor,state,sim}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.ok(effect(target,"banishment") && target.srdIsolated)
    sim.endConcentration(state,actor)
    assert.ok(!effect(target,"banishment") && !target.srdIsolated)
})
