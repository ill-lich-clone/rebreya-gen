import test from "node:test"
import assert from "node:assert/strict"

import {rule,strike,add} from "./fixture.mjs"
import {battle} from "./battle.mjs"
import {setup} from "../srd/duel.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {prepareGuards} from "../../scripts/srd/guards.mjs"
import {resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"

const war=rule("war-caster"),slayer=rule("mage-slayer",{uses:1})
const start=c=>prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
test("Боевой заклинатель и Убийца магов действуют на концентрацию только после урона. Преимущество и помеха гасят друг друга",()=>{
    for(const [guard,enemy,adv,dis] of [[false,true,false,true],[true,false,true,false],[true,true,true,true],[false,false,false,false]]){
        const c=battle(...guard?[war]:[])
        if(enemy)add(c.target,slayer)
        c.actor.concentration={id:"test",level:2}
        const modes=[]
        c.roller.d20=mode=>{modes.push(mode);return 20}
        c.hurt(7)
        assert.equal(!!modes.at(-1).advantage,adv)
        assert.equal(!!modes.at(-1).disadvantage,dis)
        c.state.options.useAdvantage=false
        c.hurt(7)
        assert.ok(!modes.at(-1).advantage && !modes.at(-1).disadvantage)
    }
})
test("Легендарный убийца меняет ровно один провал ментального спасброска на успех",()=>{
    const c=battle(slayer)
    const failed=ability=>c.event(c,"saveFailed",{roll:2,dc:23,mode:{},bonus:2,ability})
    assert.ok(!failed("dex"))
    assert.ok(failed("cha"))
    assert.ok(!failed("wis"))
    assert.equal(c.actor.pools["origin:mage-slayer"],0)
})
function magic(){
    const c=setup(["magic-missile"])
    c.actor.actionSlotsRemaining=1
    c.actor.turnSpellCast={bonusSpell:false,actionLeveled:false,reactionSpell:false}
    c.state.turn={actor:c.actor}
    add(c.target,slayer)
    c.target.actions=[strike({attackBonus:20})]
    c.actor.AC=12
    c.roller=new DiceRoller(()=>.1)
    start(c)
    return c
}
test("Провал проверки при Ломающем заклинания сохраняет действие, но тратит ячейку. Без второй реакции заклинание проходит",()=>{
    const c=magic(),{actor:a,target:t}=c
    assert.ok(resolveSrdAction(c))
    assert.equal(t.reactionAvailable,false)
    assert.ok(a.currentHP<120)
    assert.equal(a.spellSlots[1].value,1)
    assert.equal(a.actionSlotsRemaining,1)
    assert.equal(a.turnSpellCast.actionLeveled,false)
    assert.equal(t.currentHP,120)
    assert.ok(resolveSrdAction(c))
    assert.equal(a.spellSlots[1].value,0)
    assert.equal(a.actionSlotsRemaining,0)
    assert.ok(t.currentHP<120)
})
test("Успешная проверка, недосягаемость или скрытые компоненты дают завершить заклинание",()=>{
    for(const mode of ["success","far","subtle","miss"]){
        const c=magic()
        if(mode==="far")c.target.position.x=5
        if(mode==="subtle")c.action.srd={...c.action.srd,componentless:true,material:false}
        if(mode==="success")c.roller=new DiceRoller(()=>.8)
        if(mode==="miss")c.target.actions=[strike({attackBonus:-5})]
        assert.ok(resolveSrdAction(c))
        assert.equal(c.actor.actionSlotsRemaining,0,mode)
        assert.ok(c.target.currentHP<120,mode)
        assert.equal(c.target.reactionAvailable,["far","subtle"].includes(mode),mode)
    }
})
test("Боевой заклинатель бьёт уходящую цель единственной атакой заклинанием. Область и многолучевые исключены",()=>{
    for(const variant of ["burst","regular","multiple","cantrip"]){
        const c=battle(...variant==="regular"?[]:[war])
        const bolt=strike({id:"touch",name:"Электрошок",damageFormula:"3d10",damageType:"lightning",
            tags:["spell","cantrip","msak"],isAoE:variant==="burst",targetCount:variant==="multiple"?2:1})
        c.actor.actions.push(bolt)
        c.roll(.5)
        c.state.turn.actor=c.target
        c.sim.resolveOpportunityAttacks(c.state,c.target,c.target.position,{x:4,y:1},c.roller,c.roundStats,false)
        assert.equal(c.target.currentHP,120-(variant==="cantrip"?18:7),variant)
        assert.equal(c.actor.reactionAvailable,false)
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})

test("Боевой заклинатель использует SRD Нанесение ран по уходящей цели, не задевает соседей и платит одну ячейку",()=>{
    const c=setup(["inflict-wounds","fireball","scorching-ray"])
    add(c.actor,war)
    c.actor.actions.unshift(strike())
    c.actor.actionSlotsRemaining=1
    c.actor.bonusSpent=true
    c.state.turn={actor:c.target}
    const other=battle().target
    other.id="other"
    other.currentHP=1
    c.state.combatants.unshift(other)
    c.sim.resolveOpportunityAttacks(c.state,c.target,c.target.position,{x:4,y:1},new DiceRoller(()=>.6),c.roundStats,false)
    assert.equal(c.target.currentHP,99)
    assert.equal(c.actor.spellSlots[1].value,1)
    assert.equal(c.actor.spellSlots[2].value,2)
    assert.equal(c.actor.spellSlots[3].value,2)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.reactionAvailable,false)
    assert.equal(other.currentHP,1)
})
