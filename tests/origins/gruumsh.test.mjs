import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {criticalRange} from "../../scripts/origins/precision.mjs"
import {shoveMargin} from "../../scripts/srd/checks.mjs"
function orc(roll){
    const c=battle(rule("gruumsh",{uses:1}))
    const action=c.get("gruumsh")
    assert.ok(action)
    c.resolve("gruumsh")
    assert.ok(c.actor.bonusSpent)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.pools["origin:gruumsh"],0)
    assert.ok(!c.actor.srdRaging)
    c.roll((roll-.5)/6)
    c.next()
    c.roll(.5)
    return c
}
test("Груумш 1 заставляет атаковать ближайшего, даже союзника, либо потерять действие при успехе Мудрости",()=>{
    for(const resist of [false,true]){
        const c=orc(1)
        c.actor.saveBonuses.wis=resist?5:0
        c.target.position.x=5
        const ally=c.ally("nearest",{position:{x:1,y:2},AC:21})
        c.sim.takeTurn(c.state,c.actor,c.roller,c.roundStats)
        assert.equal(ally.currentHP,resist?120:113)
        assert.equal(c.target.currentHP,120)
        assert.equal(c.actor.actionSlotsRemaining,0)
    }
})
test("Груумш 2 действует до начала следующего хода. 3 ускоряет и запрещает Отход",()=>{
    const c=orc(2)
    const mode={}
    c.event({...c,actor:c.target},"attackMode",{mode,target:c.actor,action:c.action,attackPart:c.action})
    assert.ok(mode.disadvantage)
    c.roll(.42)
    c.next()
    assert.equal(c.sim.fullMovement(c.actor),45)
    assert.equal(c.sim.useDisengageAction(c.actor),false)
    assert.equal(c.actor.actionSlotsRemaining,1)
    const m={}
    c.event({...c,actor:c.target},"attackMode",{mode:m,target:c.actor,action:c.action,attackPart:{...c.action,opportunity:true}})
    assert.ok(!m.disadvantage)
    assert.ok(m.advantage)
    c.event(c,"end")
    assert.equal(c.sim.fullMovement(c.actor),30)
})
test("Груумш 4 даёт численный бонус на толчок. 5 расширяет крит и за промах наносит 1к4 чистого урона",()=>{
    const c=orc(4)
    c.actor.srd.grappleBonus=c.target.srd.escapeBonus=4
    assert.equal(shoveMargin(c,c.actor,c.target),2)
    c.roll(.75)
    c.next()
    assert.equal(criticalRange(c,c.target,{}),1)
    c.roll(0)
    c.attempt()
    assert.equal(c.actor.currentHP,119)
    c.event(c,"end")
    assert.equal(criticalRange(c,c.target,{}),0)
    c.attempt()
    assert.equal(c.actor.currentHP,119)
})
test("На 6 Груумш даёт благословение без проклятия. Состояние исчезает через минуту",()=>{
    const c=orc(6)
    assert.equal(c.event(c,"attackBonus",{d20:10,margin:-2,target:c.target,action:c.action}),2)
    c.roll(0)
    c.attempt()
    assert.equal(c.actor.currentHP,120)
    for(let i=0;i<9;i++)c.next()
    assert.ok(!c.actor.gruumsh)
})
