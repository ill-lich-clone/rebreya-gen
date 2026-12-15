import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {fighter,setup} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {has} from "../../scripts/srd/core.mjs"
import {srdActionScore} from "../../scripts/srd/effects.mjs"

const attack=(ranged=true,damage=4)=>new CombatActionModel({
    id:ranged?"shot":"slash",name:ranged?"shot":"slash",type:"attack",attackBonus:6,range:ranged?100:5,
    damageFormula:String(damage),damageType:"piercing",tags:["weaponAttack",...(ranged?["ranged","rwak"]:["melee","mwak"])]
})
function roll({sim,state,actor,target,roller,roundStats},action) {
    let mode
    roller.d20Result=m=>{mode=m;return {value:15,rolls:[15],mode:"normal"}}
    sim.resolveAttackDamage(state,actor,target,action,roller,roundStats,action.attacks[0])
    return mode
}
test("prone gives advantage up close and disadvantage at a distance irrespective of attack type",()=>{
    for(const close of [true,false]) {
        const c=setup([])
        c.target.position.x=close?2:4
        c.target.conditions.push({id:"prone"})
        const m=roll(c,attack(false))
        assert.equal(m.advantage,close)
        assert.equal(m.disadvantage,!close)
        const ranged=roll(c,attack())
        assert.equal(ranged.advantage,close)
        assert.ok(ranged.disadvantage)
    }
})
test("an archer threatened by another enemy loses Sneak Attack while a blind, incapacitated or neutral bystander does not interfere",()=>{
    for (const kind of ["hostile","blind","neutral","incapacitated","away","unaware","exception"]) {
        const ally=fighter("ally","party"), enemy=fighter("guard","enemy")
        const c=setup(["sneak-attack"],[],[ally,enemy])
        c.actor.srd.classes={rogue:5}
        c.target.position.x=8
        ally.position.x=7
        enemy.reactionAvailable=false
        if (kind==="neutral") enemy.team="neutral"
        if (kind==="blind") enemy.conditions.push({id:"blinded"})
        if (kind==="incapacitated") enemy.conditions.push({id:"incapacitated"})
        if (kind==="away") enemy.position.x=3
        if (kind==="unaware") enemy.engaged=false
        if (kind==="exception") c.actor.srd.closeRanged=true
        const hp=c.target.currentHP
        assert.equal(roll(c,attack()).disadvantage,kind==="hostile",kind)
        assert.equal(hp-c.target.currentHP,kind==="hostile"?4:10,kind)
    }
})
test("close attack pressure uses line of sight, includes spells, respects the toggle and stacks with advantage only once",()=>{
    for (const kind of ["wall","clear","toggle","unconscious","paralyzed"]) {
        const walls=kind==="wall"?[{id:"w",c:[200,0,200,1500],move:0,sight:20}]:[]
        const c=verticalScene(["fire-bolt"],{x:2,walls})
        if (kind==="toggle") c.state.options.useAdvantage=false
        if (kind==="unconscious" || kind==="paralyzed") c.target.conditions.push({id:kind})
        const m=roll(c,attack())
        if (kind==="wall") assert.ok(!m || !m.disadvantage)
        else {
            assert.equal(m.disadvantage,kind==="clear",kind)
            assert.equal(m.criticalOnHit,["unconscious","paralyzed"].includes(kind))
        }
        if (kind==="clear") {
            const close=srdActionScore(c)
            let spell
            c.roller.d20Result=mode=>{spell=mode;return {value:12,rolls:[12],mode:"normal"}}
            assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
            assert.ok(spell.disadvantage)
            c.target.position.x=4
            assert.ok(srdActionScore(c)>close)
        }
    }
})
test("equal equipment choices favor a usable melee attack over a slightly stronger shot at point blank",()=>{
    const c=setup([])
    c.actor.actions=[attack(true,10),attack(false,9)]
    assert.equal(c.sim.chooseAction(c.state,c.actor).id,"slash")
    c.target.conditions.push({id:"blinded"})
    assert.equal(c.sim.chooseAction(c.state,c.actor).id,"shot")
})
test("a creature stands for half its effective speed once, retains the action, and stays prone if it cannot pay",()=>{
    for(const kind of ["normal","held","haste","spent","no speed","exhausted"]) {
        const {state,sim,actor}=setup([])
        actor.conditions.push({id:"prone"})
        actor.speed=30
        if (kind==="held") actor.conditions.push({id:"grappled"})
        if (kind==="haste") actor.activeEffects.push({kind:"haste"})
        if (kind==="spent") actor.movementSpent=16
        if (kind==="no speed") actor.speed=0
        if (kind==="exhausted") actor.conditions.push({id:"exhaustion",level:2})
        const ok=["normal","haste","exhausted"].includes(kind)
        assert.equal(sim.standUp(state,actor),ok,kind)
        assert.equal(has(actor,"prone"),!ok)
        assert.ok(!sim.standUp(state,actor))
        assert.equal(actor.actionSlotsRemaining,1)
        if (ok) assert.equal(actor.movementSpent,kind==="haste"?30:kind==="normal"?15:7.5)
        if (kind==="held") {
            actor.conditions=actor.conditions.filter(c=>c.id!=="grappled")
            assert.ok(sim.standUp(state,actor))
        }
    }
})
test("the AI stands before attacking on its next turn without paying for a dash",()=>{
    const {state,sim,actor,target,roller,roundStats}=verticalScene([],{x:2})
    actor.conditions.push({id:"prone"})
    actor.actions=[attack(false)]
    const hp=target.currentHP
    assert.ok(sim.runTurn(state,actor,roller,roundStats))
    assert.ok(!has(actor,"prone"))
    assert.equal(actor.movementSpent,15)
    assert.ok(!actor.actionUses.Dash)
    assert.equal(actor.actionUses.slash,1)
    assert.ok(target.currentHP<=hp)
})

test("comparing attacks does not reparse unrelated effect formulas or change random draws, including a legacy effect",()=>{
    const c=setup([])
    const {state,actor,sim,target}=c
    actor.actions=[attack(true,10),attack(false,9)]
    target.position.x=3
    let reads=0, draws=0
    const buff={kind:"bless",get weaponDamageParts(){reads++;return [{formula:"1d4"}]}}
    state.options.useTacticalVariance=true
    state.options.decisionVariance=.1
    state.options.partyTacticalIntelligence=5
    state.tacticalRng=()=>{draws++;return .5}
    actor.activeEffects.push(buff)
    const first=sim.chooseAction(state,actor)
    assert.equal(first.id,"shot")
    assert.equal(draws,3)
    assert.equal(reads,0)
    target.activeEffects.push({type:"reckless-attack"})
    assert.equal(roll(c,attack()).advantage,true)
    assert.equal(draws,3)
})
