import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {check} from "../../scripts/srd/checks.mjs"
import {effect,has,save} from "../../scripts/srd/core.mjs"
import {srdActionScore} from "../../scripts/srd/targets.mjs"
test("Жертва жизни списывает чистый урон по уровню. Дар тратится один раз на попадание, атаку или физический спасбросок",()=>{
    const create=()=>{
        const c=battle(rule("life-offering"))
        c.actor.immunities=["necrotic"]
        c.roll(.5)
        assert.ok(c.resolve("life-offering","bonus"))
        assert.equal(c.actor.currentHP,115)
        assert.ok(c.actor.bonusSpent)
        c.next()
        assert.ok(!c.resolve("life-offering","bonus"))
        return c
    }
    const c=create()
    assert.ok(c.attempt())
    assert.equal(c.target.currentHP,103)
    c.attempt()
    assert.equal(c.target.currentHP,96)
    const d=create()
    const poor=strike({attackBonus:0})
    assert.ok(d.attempt(d.target,poor))
    assert.equal(d.target.currentHP,113)
    assert.ok(!d.attempt(d.target,poor))
    const f=create()
    f.target.saveBonuses.wis=f.target.saveBonuses.str=0
    assert.ok(save(f,f.target,"wis",10))
    assert.ok(!save(f,f.target,"str",10))
    assert.ok(save(f,f.target,"str",10))
})
test("Жертва жизни в малом запасе хитов не предлагается ИИ, вторая атака после обмена бьёт с даром",()=>{
    const c=battle(rule("life-offering"))
    c.actor.currentHP=4
    assert.ok(c.get("life-offering","bonus"))
    assert.equal(srdActionScore({...c,action:c.get("life-offering","bonus")}),0)
    assert.ok(!c.resolve("life-offering","bonus"))
})
test("Исполнитель усиливает один к20 союзника, отнимает у противника и прекращает выступления после двух провалов подряд",()=>{
    const c=battle(rule("perform"))
    const a=c.ally("partner")
    c.roll(.95)
    assert.ok(c.resolve("perform","ally-bonus"))
    c.roll(.5)
    assert.equal(check(c,a,"str",14),15)
    assert.equal(check(c,a,"str",14),12)
    c.next()
    assert.ok(c.resolve("perform","enemy-bonus"))
    assert.equal(c.sim.rollActiveSaveBonus(c.state,c.target,"wis",c.roller).total,-2)
    assert.equal(c.sim.rollActiveSaveBonus(c.state,c.target,"wis",c.roller).total,0)
    c.next()
    assert.ok(c.resolve("perform","enemy-bonus"))
    c.next()
    assert.ok(!c.resolve("perform","ally-bonus"))
})
test("Живая ненависть даёт бонус лишь на выбранную цель, её падение запускает проверку контроля",()=>{
    for(const roll of [0,.95]){
        const c=battle(rule("faith-defense",{uses:1}))
        const other=c.enemy("other")
        c.roll(.5)
        assert.ok(c.resolve("faith-defense"))
        const weapon=strike({attackBonus:1})
        assert.ok(c.attempt(c.target,weapon))
        assert.ok(!c.attempt(other,weapon))
        c.roll(roll)
        c.target.currentHP=0
        c.event({...c,actor:c.target},"drop")
        assert.equal(!!c.actor.originHatred?.rage,!roll)
        assert.equal(c.actor.pools["origin:faith-defense"],0)
    }
})
test("Телекинетический напор валит до 10 целей. Провал запрещает встать до успешного повтора или потери концентрации",()=>{
    const c=battle(rule("telekinesis",{uses:1}))
    c.roll(.2)
    const free=c.enemy("passed")
    free.saveBonuses.str=30
    const others=Array.from({length:9},(_,i)=>c.enemy("extra"+i))
    assert.ok(c.resolve("telekinesis"))
    assert.ok(c.actor.concentration)
    assert.ok(has(c.target,"prone"))
    assert.ok(c.sim.standUp(c.state,free))
    assert.ok(!c.sim.standUp(c.state,c.target))
    assert.ok(!has(others[8],"prone"))
    c.target.saveBonuses.str=30
    c.state.srdTurn++
    c.event({...c,actor:c.target},"end")
    assert.ok(c.sim.standUp(c.state,c.target))
    assert.ok(!c.sim.standUp(c.state,others[0]))
    c.sim.endConcentration(c.state,c.actor)
    assert.ok(c.sim.standUp(c.state,others[0]))
    assert.equal(c.actor.pools["origin:telekinesis"],0)
})

test("Обмен атаки на Жертву жизни оставляет ровно один удар из двух и использует дар на попадание",()=>{
    const c=battle(rule("life-offering"))
    const part=c.action.attacks[0]
    c.actor.actions=[strike({attacks:[part,part],attackCount:2,tags:[...c.action.tags,"extraAttack"]})]
    c.prepare()
    c.roll(.5)
    assert.ok(c.resolve("life-offering","attack"))
    assert.equal(c.actor.currentHP,115)
    assert.equal(c.target.currentHP,103)
    assert.ok(!c.actor.bloodGift)
    assert.ok(!c.actor.bonusSpent)
})
