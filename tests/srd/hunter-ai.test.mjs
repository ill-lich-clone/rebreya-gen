import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {fighter,setup} from "./duel.mjs"
import {moveMarkChoice} from "../../scripts/combat/hunters-mark.mjs"

export function hunter() {
    const open=fighter("open","enemy",[],{position:{x:6,y:1},AC:12})
    const ctx=setup([],[],[open])
    const {sim,actor,state,target,roller,roundStats}=ctx
    target.position.x=5
    target.AC=18
    state.turn=ctx
    state.options.useTacticalVariance=false
    state.srdTurn=1
    actor.turnSpellCast={}
    const mark=new CombatActionModel({id:"mark",name:"mark",type:"effect",actionSlot:"bonus",tags:["spell"],
        targetCount:1,targetMode:"enemy",range:90,consumesSpellSlot:true,spellLevel:1,srd:{key:"hunters-mark"},
        effect:{kind:"hunters-mark",durationRounds:600,targetTeam:"enemy",applyToCaster:true,
            concentration:true,weaponDamageParts:[{formula:"1d6",type:""}]}})
    const bow=new CombatActionModel({type:"attack",name:"bow",id:"bow",attackCount:2,range:120,
        attackBonus:6,damageFormula:"1d8 + 3",damageType:"piercing",tags:["ranged","weaponAttack","extraAttack"]})
    actor.actions=[mark,bow]
    const cast=a=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    return {...ctx,cast,mark,bow,open}
}

test("a hunter prefers the foe its bow can hit for both marking and shooting",()=>{
    const {sim,state,actor,cast,mark,bow,target,open}=hunter()
    assert.ok(cast(mark))
    assert.equal(actor.concentration.mark.targetId,open.id)
    assert.equal(sim.chooseTargets(state,actor,bow)[0],open)
    target.AC=11
    assert.equal(sim.chooseTargets(state,actor,bow)[0],open)
    target.AC=5
    open.AC=27
    assert.equal(sim.chooseTargets(state,actor,bow)[0],target)
})
test("transfer costs the bonus only and ignores a less accessible foe with more HP",()=>{
    const {sim,state,actor,cast,mark,bow,target,open,roller,roundStats}=hunter()
    const victim=fighter("gone","enemy",[],{position:{x:4,y:2},AC:5,currentHP:4})
    state.combatants.push(victim)
    target.AC=open.AC=28
    assert.ok(cast(mark))
    assert.equal(actor.concentration.mark.targetId,victim.id)
    const slots=actor.spellSlots[1].value
    sim.applyDamage(state,actor,victim,{name:"hit"},4,roundStats,{roller})
    actor.bonusSpent=false
    assert.ok(!moveMarkChoice(sim,state,actor))
    state.srdTurn++
    actor.turnSpellCast={}
    target.AC=18
    open.AC=12
    open.currentHP=90
    assert.ok(cast(moveMarkChoice(sim,state,actor)))
    assert.equal(actor.concentration.mark.targetId,open.id)
    assert.equal(actor.spellSlots[1].value,slots)
    assert.ok(actor.bonusSpent)
    assert.equal(sim.chooseTargets(state,actor,bow)[0],open)
})
test("when the bow is empty hunter's mark follows an available melee attack, not the distant enemy",()=>{
    const {actor,cast,bow,target,open,mark}=hunter()
    const sword=new CombatActionModel({type:"attack",id:"sword",name:"sword",range:5,attackBonus:4,
        damageFormula:"1d6 + 2",tags:["weaponAttack","melee"]})
    actor.actions.push(sword)
    bow.srd={ammunition:[{key:"arrows",cost:1,remaining:4}]}
    actor.pools.arrows=0
    open.position.x=2
    open.AC=19
    target.AC=9
    assert.ok(cast(mark))
    assert.equal(actor.concentration.mark.targetId,open.id)
})
test("the mark's extra damage follows the damage type and immunity of the weapon attack",()=>{
    const {actor,cast,mark,sim,state,bow,roller,roundStats}=hunter()
    assert.ok(cast(mark))
    const victim=state.combatants.find(t=>t.id===actor.concentration.mark.targetId)
    victim.immunities=["piercing"]
    roller.d20Result=()=>({value:19,rolls:[19],mode:"normal"})
    sim.resolveAttackDamage(state,actor,victim,bow,roller,roundStats,bow.attacks[0])
    assert.equal(victim.damageTaken,0)
})
