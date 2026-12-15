import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule} from "./fixture.mjs"
import {has,canReact,srdAllowed} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {coverBetween} from "../../scripts/scene/interposition.mjs"

const shell=rule("shell",{ac:4,saveAdvantage:["str","con"]})
function turtle(e=shell){
    const c=battle(e)
    c.actor.reactionAvailable=true
    c.actor.movementSpent=0
    c.mode=k=>c.sim.saveRollMode(c.actor,k,c.state)
    c.canAttack=()=>srdAllowed(c.actor,c.action)
    return c
}

test("Панцирная защита стоит действие, даёт +4 к КД, ограничивает скорость, атаки, реакции и изменяет спасброски",()=>{
    const c=turtle()
    assert.ok(c.resolve("shell","enter"))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.ok(has(c.actor,"prone"))
    assert.equal(getArmorClass(c.actor),17)
    assert.ok(c.mode("str").advantage && c.mode("con").advantage)
    assert.ok(c.mode("dex").disadvantage)
    assert.ok(!canReact(c.actor) && !c.canAttack())
    c.actor.movementBonusFeet=30
    assert.equal(c.sim.availableMovement(c.actor),0)
    assert.ok(!c.sim.standUp(c.state,c.actor))
    c.next()
    assert.ok(c.resolve("shell","leave"))
    assert.ok(c.actor.bonusSpent)
    assert.ok(c.canAttack())
    assert.equal(getArmorClass(c.actor),13)
    assert.ok(!c.mode("dex").disadvantage && !c.mode("str").advantage)
})

test("Авторский панцирь даёт укрытие ¾ только снаружи и требует половину скорости при выходе",()=>{
    const c=turtle(rule("shell",{ac:5,cover:.75}))
    assert.ok(c.resolve("shell","enter"))
    assert.equal(coverBetween(c.state,c.target,c.actor),5)
    assert.equal(coverBetween(c.state,c.actor,c.actor),0)
    assert.equal(c.get("shell","leave"),undefined)
    assert.equal(c.mode("str").advantage,false)
    assert.ok(c.mode("dex").disadvantage)
    assert.equal(c.sim.availableMovement(c.actor),0)
    c.next()
    assert.ok(c.sim.standUp(c.state,c.actor))
    assert.equal(c.actor.movementSpent,15)
    assert.equal(c.sim.availableMovement(c.actor),15)
    assert.equal(c.actor.bonusSpent,false)
    assert.equal(coverBetween(c.state,c.target,c.actor),0)
})

test("ИИ самостоятельно выходит из официального панциря до действий следующего хода",()=>{
    const c=turtle()
    c.roll(.6)
    assert.ok(c.resolve("shell","enter"))
    c.sim.runTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(getArmorClass(c.actor),13)
    assert.ok(c.target.currentHP<120)
})
