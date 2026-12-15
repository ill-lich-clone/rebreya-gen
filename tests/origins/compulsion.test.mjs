import test from "node:test"
import assert from "node:assert/strict"

import {magic} from "./magic.mjs"
import {strike} from "./fixture.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"

function duel(){
    const c=magic("compelled-duel")
    assert.equal(c.spell?.actionSlot,"bonus")
    c.cast()
    assert.ok(effect(c.target,"compelled-duel"))
    return c
}
test("Вызов на дуэль накладывает помеху только по другим целям и завершается при атаке другой цели",()=>{
    const c=duel()
    const mode=t=>{
        const mode={}
        c.event({...c,actor:c.target},"attackMode",{mode,target:t,action:c.action})
        return !!mode.disadvantage
    }
    const a=c.ally("a")
    assert.ok(!mode(c.actor))
    assert.ok(mode(a))
    c.attempt(c.enemy("b",{AC:38}))
    assert.ok(!c.actor.concentration)
    assert.ok(!mode(a))
})
test("Вызов на дуэль сохраняется при уроне от самого заклинателя, исчезает от урона союзника",()=>{
    const c=duel()
    c.hit(1)
    assert.ok(c.actor.concentration)
    c.sim.applyDamage(c.state,c.ally("a"),c.target,c.action,1,c.roundStats,{roller:c.roller})
    assert.ok(!c.actor.concentration)
    assert.ok(!effect(c.target,"compelled-duel"))
})
test("Вызов на дуэль разрешает пересечение 30 футов только при успехе и проверяет конец хода заклинателя",()=>{
    const c=duel()
    const t=c.target
    const destination=c.ally("far",{position:{x:14,y:1}})
    const move=()=>c.sim.moveTowardTargetRange(c.state,t,destination,5,c.roller,c.roundStats)
    t.position.x=7
    c.step(t)
    assert.equal(move(),false)
    assert.equal(t.position.x,7)
    assert.equal(t.movementSpent,0)
    t.saveBonuses.wis=20
    assert.equal(move(),true)
    assert.ok(t.position.x>7)
    c.step(t,"end")
    assert.ok(c.actor.concentration)
    c.step()
    c.step(c.actor,"end")
    assert.ok(!c.actor.concentration)
})
test("Корона безумия не действует на не-гуманоидов и завершается после успешного повторного спасброска",()=>{
    const c=magic("crown-of-madness")
    assert.ok(c.spell)
    c.target.srd.kind="undead"
    assert.equal(srdTargets({...c,action:c.spell}).length,0)
    c.target.srd.kind="humanoid"
    c.cast()
    assert.ok(has(c.target,"charmed"))
    c.target.saveBonuses.wis=20
    c.step(c.target,"end")
    assert.ok(!has(c.target,"charmed"))
    assert.ok(!c.actor.concentration)
})
test("Корона безумия вынуждает к одному удару до перемещения и требует поддержания действием",()=>{
    const c=magic("crown-of-madness")
    assert.ok(c.spell)
    c.cast()
    assert.ok(has(c.target,"charmed"))
    const friend=c.enemy("other",{position:{x:3,y:1}})
    const attack=strike()
    c.target.actions=[strike({attacks:[attack,attack]})]
    c.sim.playTurn(c.state,c.target,c.roller,c.roundStats)
    assert.equal(friend.currentHP,113)
    assert.equal(c.actor.currentHP,120)
    assert.equal(c.target.actionSlotsRemaining,0)
    c.actor.actions=[c.action]
    c.sim.playTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.equal(c.target.currentHP,120)
    assert.ok(c.actor.concentration)
    friend.position.x=20
    c.sim.playTurn(c.state,c.actor,c.roller,c.roundStats)
    assert.ok(!c.actor.concentration)
    assert.ok(!has(c.target,"charmed"))
})
