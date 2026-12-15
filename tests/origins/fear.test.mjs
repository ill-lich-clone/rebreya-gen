import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {applyCondition,attach,has,save} from "../../scripts/srd/core.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
const morale=(c,t=c.target)=>c.sim.rollActiveSaveBonus(c.state,t,"wis",c.roller).total

test("Деморализующий удар вызывает численный Испуг 3 или 1 и тратит заряд раз в ход",()=>{
    for(const [succeeds,n] of [[false,3],[true,1]]){
        const c=battle(rule("demoralize",{uses:3}))
        c.roll(succeeds?.85:.1)
        const attack=strike({attackBonus:20})
        assert.ok(c.attempt(c.target,attack))
        assert.ok(has(c.target,"frightened"))
        assert.equal(c.actor.pools["origin:demoralize"],2)
        assert.equal(c.target.conditions.find(d=>d.id==="frightened").fearValue,n)
        assert.ok(!checkMode(c,c.target,"wis",{}).disadvantage)
        assert.equal(morale(c),0)
        const other=c.enemy("other")
        c.attempt(other,attack)
        assert.equal(c.actor.pools["origin:demoralize"],2)
        // 7 + 8 against AC 13. The stronger penalty changes the result.
        c.roll(.31)
        const own=strike()
        assert.equal(c.sim.resolveAttackDamage(c.state,c.target,c.actor,own,c.roller,c.roundStats),succeeds)
        c.state.srdTurn+=2
        c.event(c,"end")
        assert.ok(!has(c.target,"frightened"))
    }
})
test("Ужас бесстрашных преодолевает иммунитет только для своего источника, добавляет единицу Испуга",()=>{
    const c=battle(rule("fear-master"))
    c.target.conditionImmunities.push("frightened")
    assert.ok(!applyCondition({...c,actor:c.ally("friend")},c.target,"frightened"))
    assert.ok(applyCondition(c,c.target,"frightened"))
    assert.equal(c.target.conditions.at(-1).fearValue,3)
    assert.ok(c.target.conditionImmunities.includes("frightened"))
})
test("Храброе сердце награждает за успешный спасбросок от Испуга, не от других эффектов",()=>{
    const c=battle(rule("courage",{uses:3}))
    c.roll(.95)
    const foe={...c,actor:c.target,action:strike({conditionPayload:{id:"frightened",supported:true}})}
    assert.ok(save({...foe,action:c.action},c.actor,"wis",12))
    assert.equal(c.actor.tempHP,0)
    assert.ok(save(foe,c.actor,"wis",12))
    assert.equal(c.actor.tempHP,c.actor.level)
    assert.equal(c.actor.pools["origin:courage"],3)
})
test("Отринуть страх прибавляет БМ реакцией, неудача позволяет приблизиться к источнику и нанести дополнительный урон",()=>{
    const c=battle(rule("courage",{uses:3}))
    const friend=c.ally("friend",{position:{x:1,y:1}})
    rememberDefenders(c.state,c.actor)
    c.roll(.45)
    const foe={...c,actor:c.target,action:strike({conditionPayload:{id:"frightened",supported:true}})}
    assert.ok(save(foe,friend,"wis",16))
    assert.equal(c.actor.pools["origin:courage"],2)
    assert.equal(c.actor.reactionAvailable,false)
    c.actor.reactionAvailable=true
    assert.ok(!save(foe,friend,"wis",22))
    assert.ok(applyCondition(foe,friend,"frightened"))
    attach(foe,friend,{key:"bravery-test",condition:"frightened",remaining:1})
    const hp=c.target.currentHP
    c.roll(.5)
    c.sim.resolveAttackDamage(c.state,friend,c.target,strike(),c.roller,c.roundStats)
    assert.equal(hp-c.target.currentHP,9)
    friend.position.x=6
    c.sim.moveTowardTargetRange(c.state,friend,c.target,5,c.roller,c.roundStats)
    assert.equal(c.sim.distance(c.state,friend,c.target),5)
})

test("Ужас бесстрашных работает до выбора целей и при попадании, иммунитет на листе остаётся",()=>{
    for(const master of [false,true]){
        const c=battle(rule("daunting-roar",{reb:true,uses:1,range:15,dc:20}),...master?[rule("fear-master")]:[])
        c.target.conditionImmunities=["frightened"]
        c.roll(0)
        assert.ok(c.get("daunting-roar","bonus"))
        assert.equal(!!c.resolve("daunting-roar","bonus"),master)
        assert.equal(has(c.target,"frightened"),master)
        assert.deepEqual(c.target.conditionImmunities,["frightened"])
    }
})
test("обычное состояние D&D сохраняет помеху, численный штраф Ребреи не действует вне поля зрения",()=>{
    const c=battle(rule("demoralize",{uses:1}))
    const t=c.target
    const foe={...c,actor:t}
    assert.ok(applyCondition(foe,c.actor,"frightened"))
    assert.equal(c.actor.conditions[0].fearValue,2)
    c.actor.senses={}
    t.hidden=true
    const a=strike({attackBonus:3})
    c.state.options.useAdvantage=false
    c.roll(.45)
    assert.ok(c.attempt(t,a))
    const other=c.ally("notReb")
    t.hidden=false
    c.state.options.useAdvantage=true
    assert.ok(applyCondition(foe,other,"frightened"))
    assert.equal(other.conditions[0].fearValue,undefined)
    assert.ok(checkMode(c,other,"wis",{}).disadvantage)
})
