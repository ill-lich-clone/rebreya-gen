import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {checkAdvantage} from "../../scripts/origins/rolls.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {criticalRange} from "../../scripts/origins/precision.mjs"

const hunter=(uses=1)=>{
    const c=battle(rule("hunter-mark",{uses}),rule("hunter-base",{ability:"wis"}))
    c.damage=(t=c.target,a=c.action)=>{
        const before=t.currentHP
        c.attempt(t,a)
        return before-t.currentHP
    }
    c.roll(.5)
    return c
}
const shot=strike({tags:["spell","rsak"],damageType:"fire",range:120})
test("Метка егеря тратится только на попадание. Одна кость в свой ход, концентрация и РКУ зависят от уровня",()=>{
    for(const [level,amount,crit] of [[1,4,0],[5,5,0],[6,5,1],[11,6,1],[17,7,1]]){
        const c=hunter(),{actor:a,target:t}=c
        a.level=level
        c.roll(0)
        assert.equal(c.damage(),0)
        assert.equal(a.pools["origin:hunter-mark"],1)
        c.roll(.5)
        assert.equal(c.damage(),7+amount)
        assert.equal(a.pools["origin:hunter-mark"],0)
        assert.equal(a.concentration?.id,effect(a,"origin-hunt").concentrationId)
        assert.equal(a.bonusSpent,false)
        assert.equal(c.damage(),7)
        assert.equal(criticalRange(c,t,{}),crit)
        assert.equal(criticalRange({...c,action:shot},t,{}),0)
        assert.ok(checkAdvantage(a,"wis",{subject:t}))
        assert.ok(!checkAdvantage(a,"int",{subject:t}))
        c.turn(t)
        c.state.turn.actor=t
        assert.equal(c.damage(),7)
        c.state.turn.actor=a
        c.next()
        assert.equal(c.damage(),7+amount)
        c.sim.endConcentration(c.state,a,{reason:"провал"})
        assert.equal(c.damage(),7)
        assert.ok(!effect(a,"origin-hunt"))
    }
})
test("Метка переходит после падения только на следующем своём ходу по попаданию оружием",()=>{
    const c=hunter(2),t2=c.enemy("other")
    c.target.currentHP=1
    c.damage()
    assert.equal(c.damage(t2),7)
    assert.equal(c.actor.pools["origin:hunter-mark"],1)
    c.next()
    assert.equal(c.damage(t2,shot),7)
    assert.equal(c.damage(t2),12)
    assert.equal(c.actor.pools["origin:hunter-mark"],1)
    assert.equal(effect(c.actor,"origin-hunt").foe,t2)
    c.sim.endConcentration(c.state,c.actor,{reason:"провал"})
    c.next()
    assert.equal(c.damage(t2,shot),12)
    assert.equal(c.actor.pools["origin:hunter-mark"],0)
})
test("Егерь не срывает другое заклинание и не сохраняет концентрацию по прошествии минуты",()=>{
    const c=hunter()
    c.actor.concentration={id:"other"}
    assert.equal(c.damage(),7)
    assert.equal(c.actor.pools["origin:hunter-mark"],1)
    c.actor.concentration=null
    assert.equal(c.damage(),12)
    for(let i=0;i<10;i++)c.next()
    assert.ok(!c.actor.concentration)
    assert.equal(c.damage(),7)
})
test("Неутомимый даёт временные хиты за бонусное действие. Передышка тратит одну кость хитов",()=>{
    const c=battle(rule("tireless",{uses:"pb"}),rule("respite",{uses:1}),rule("hunter-base",{ability:"wis"}))
    c.roll(.5)
    c.actor.pools["hd:d8"]=2
    c.actor.currentHP=60
    assert.ok(c.get("tireless"))
    c.resolve("tireless")
    assert.equal(c.actor.tempHP,9)
    assert.equal(c.actor.pools["origin:tireless"],2)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.ok(c.actor.bonusSpent)
    c.next()
    c.resolve("respite")
    assert.equal(c.actor.pools["hd:d8"],1)
    assert.equal(c.actor.currentHP,67)
    assert.equal(c.actor.pools["origin:respite"],0)
    assert.ok(c.actor.bonusSpent)
})
