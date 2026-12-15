import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {add,rule,strike} from "./fixture.mjs"
import {canHear,has} from "../../scripts/srd/core.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {check} from "../../scripts/srd/checks.mjs"

test("Девять жизней. Провал оставляет заряд, успешный спасбросок требует Сл 15 − БМ и оставляет 1 хит",()=>{
    for(const [roll,hp,remaining] of [[.5,0,1],[.55,1,0]]){
        const c=battle(rule("nine-lives",{uses:1,dc:"15-pb",save:"con"}))
        c.actor.saveBonuses.con=0
        c.actor.currentHP=6
        c.roll(roll)
        c.hurt(7)
        assert.equal(c.actor.currentHP,hp)
        assert.equal(c.actor.pools["origin:nine-lives"],remaining)
    }
    const c=battle(rule("nine-lives",{uses:1,dc:"15-pb",save:"con"}))
    c.roll(.95)
    c.hurt(c.actor.maxHP*2)
    assert.equal(c.actor.currentHP,0)
    assert.equal(c.actor.pools["origin:nine-lives"],1)
})
test("Второй шанс меняет попадание на промах, не расходуется на промах, возвращается при новой инициативе",()=>{
    const c=battle()
    add(c.target,rule("second-chance",{uses:1}))
    c.roll(0)
    c.attempt()
    assert.equal(c.target.pools["origin:second-chance"],1)
    const rolls=[.9,.04]
    c.roller=new DiceRoller(()=>rolls.shift()??.5)
    c.attempt()
    assert.equal(c.target.currentHP,120)
    assert.equal(c.target.pools["origin:second-chance"],0)
    assert.equal(c.target.reactionAvailable,false)
    c.sim.rollInitiative(c.state,c.roller)
    assert.equal(c.target.pools["origin:second-chance"],1)
})
test("Исчезновение после урона тратит реакцию и прерывается при первой атаке, даже промахе",()=>{
    const c=battle(rule("fade-away",{uses:1}))
    c.hurt(1)
    assert.ok(has(c.actor,"invisible"))
    assert.equal(c.actor.pools["origin:fade-away"],0)
    c.roll(0)
    c.attempt()
    assert.ok(!has(c.actor,"invisible"))
})
test("Бездонная удача перебрасывает единицу союзника и до конца следующего хода отключает личную Удачу",()=>{
    const c=battle()
    const t=add(c.ally("friend"),rule("bountiful-luck"))
    t.srd.features.lucky=true
    const dice=[0,.75]
    c.roller=new DiceRoller(()=>dice.shift()??.5)
    c.attempt()
    assert.equal(c.target.currentHP,113)
    assert.equal(t.reactionAvailable,false)
    const rerolls=()=>{
        const mode={}
        c.event({...c,actor:t},"saveMode",{ability:"wis",mode,action:c.action})
        return !!mode.rerollOne
    }
    assert.ok(!rerolls())
    c.turn(t)
    assert.ok(!rerolls())
    c.event({...c,actor:t},"end")
    assert.ok(rerolls())
})
test("Кошачья грация расходует Кошачье проворство, давая Отход без траты бонусного действия",()=>{
    const c=battle(rule("feline-agility"),rule("cat-disengage"))
    assert.ok(c.sim.bonusMovement(c.actor,true))
    assert.equal(c.actor.bonusSpent,false)
    assert.equal(c.actor.disengaged,true)
    c.next()
    assert.ok(!c.sim.bonusMovement(c.actor,true))
    c.event(c,"end")
    c.next()
    assert.ok(c.sim.bonusMovement(c.actor,true))
})
test("Сущность рептилии регенерирует в начале будущих ходов только при положительных хитах",()=>{
    const c=battle(rule("reptile-regeneration",{uses:1,formula:"1d4",bonus:"pb"}))
    c.roll(.5)
    c.actor.currentHP=50
    assert.equal(c.get("reptile-regeneration")?.actionSlot,"bonus")
    c.resolve("reptile-regeneration")
    assert.equal(c.actor.currentHP,50)
    c.next()
    assert.equal(c.actor.currentHP,56)
    c.actor.currentHP=0
    c.next()
    assert.equal(c.actor.currentHP,0)
})
test("Удар по шипам при захвате срабатывает в начале хода и прекращается после освобождения",()=>{
    const c=battle(rule("barbs",{damage:"piercing",formula:"1d6"}))
    c.roll(.5)
    c.actor.srdHold={target:c.target}
    assert.ok(c.get("barbs","bonus"))
    c.resolve("barbs","bonus")
    assert.equal(c.target.currentHP,120)
    c.next()
    assert.equal(c.target.currentHP,116)
    delete c.actor.srdHold
    c.next()
    assert.equal(c.target.currentHP,116)
})
test("Выносливость голиафов не создаёт заряды камня и усиливает Уклонение",()=>{
    const c=battle(rule("goliath-endurance"))
    c.hurt(8)
    assert.equal(c.actor.currentHP,112)
    c.sim.tryDodge(c.state,c.actor)
    for(const key of ["con","str","dex","wis"])assert.equal(c.sim.saveRollMode(c.actor,key,c.state).advantage,key!=="wis")
})
