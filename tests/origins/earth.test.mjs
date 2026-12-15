import test from "node:test"
import assert from "node:assert/strict"

import {magic} from "./magic.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"

test("Узы земли опускают на 60 футов за раунд без урона, блокируют новый полёт",()=>{
    const c=magic("earthbind")
    const t=c.target
    t.movement={walk:25,fly:80}
    t.speed=80
    t.flying=true
    t.position.elevation=135
    t.srdFlightFloor=5
    assert.ok(c.spell)
    c.cast()
    assert.equal(t.position.elevation,75)
    assert.equal(t.movement.fly,0)
    assert.equal(t.flying,true)
    c.step(t)
    assert.equal(t.position.elevation,75)
    c.state.round++
    c.step()
    assert.equal(t.position.elevation,15)
    c.state.round++
    c.step()
    assert.equal(t.position.elevation,5)
    assert.equal(t.currentHP,t.maxHP)
    assert.ok(!t.flying)
    assert.equal(t.speed,25)
    c.end()
    assert.equal(t.movement.fly,80)
    assert.ok(!t.flying)
})
test("Узы земли не тратятся на пехоту, успешный спасбросок не меняет скорость",()=>{
    const c=magic("earthbind")
    assert.ok(c.spell)
    assert.deepEqual(srdTargets({...c,action:c.spell}),[])
    c.target.movement={walk:25,fly:80}
    c.target.saveBonuses.str=19
    c.cast()
    assert.equal(c.target.movement.fly,80)
    assert.ok(!effect(c.target,"earthbind"))
})
test("Земляная хватка сжимает действием, успешный повторный спасбросок уменьшает урон вдвое",()=>{
    const c=magic("maximilians-earthen-grasp")
    c.cast()
    const t=c.target
    assert.ok(has(t,"restrained"))
    assert.equal(t.currentHP,112)
    const follow=effect(c.actor,"maximilians-earthen-grasp")?.follow
    assert.equal(follow?.actionSlot,"action")
    t.saveBonuses.str=16
    c.step()
    c.cast(follow)
    assert.equal(t.currentHP,108)
    assert.ok(has(t,"restrained"))
    assert.equal(c.actor.actionSlotsRemaining,0)
    c.end()
    assert.ok(!has(t,"restrained"))
    assert.ok(!c.actor.actions.includes(follow))
})
test("Земляная хватка не удерживает две цели и не хватает в воздухе",()=>{
    const c=magic("maximilians-earthen-grasp")
    c.cast()
    const other=c.enemy("second",{saveBonuses:{str:-20}})
    const f=effect(c.actor,"maximilians-earthen-grasp")?.follow
    assert.ok(f)
    c.step()
    c.target.dead=true
    other.flying=true
    other.position.elevation=20
    assert.equal(srdTargets({...c,action:f}).length,0)
    other.flying=false
    other.position.elevation=0
    c.cast(f)
    assert.ok(has(other,"restrained"))
    assert.ok(!has(c.target,"restrained"))
})
