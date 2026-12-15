import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {normalDistance} from "../../scripts/origins/strikes.mjs"

const bow=()=>strike({id:"bow",range:120,tags:["weaponAttack","rwak","ranged","dex","martial"]})
function archer(...rules){
    const c=battle(...rules)
    c.actor.actions=[bow()]
    c.target.position={x:5,y:1}
    c.prepare()
    return c
}
const series=(c,...values)=>{c.roller=new DiceRoller(()=>values.shift()??.5)}

test("Смертельное БМ доводит до нуля только после подходящего удара, не срабатывает на большей величине",()=>{
    for(const [start,weapon,left] of [[11,strike(),4],[10,bow(),3],[10,strike(),0]]){
        const c=battle(rule("lethal",{amount:"pb"}))
        c.roll(.5)
        c.target.currentHP=start
        c.attempt(c.target,weapon)
        assert.equal(c.target.currentHP,left)
    }
})
test("Сражение большим оружием поднимает каждую 1 и 2 до 3 только на рукопашном двуручном оружии",()=>{
    for(const [extra,total] of [[[],3],[["twoHanded"],6],[["twoHanded","rwak"],3]]){
        const c=battle(rule("great-weapon-floor",{min:3}))
        series(c,.5,...extra.includes("rwak")?[.5]:[],.01,.2)
        c.attempt(c.target,strike({tags:["weaponAttack","mwak",...extra],damageFormula:"2d6"}))
        assert.equal(c.target.currentHP,120-total)
    }
})
test("Дикий атакующий перебрасывает весь урон оружия, сохраняет лучший из вариантов и не работает повторно в тот же ход",()=>{
    const c=battle(rule("savage-attacker"))
    series(c,.5,0,.99,.5,0,.99)
    c.attempt()
    assert.equal(c.target.currentHP,111)
    c.attempt()
    assert.equal(c.target.currentHP,107)
    c.next()
    series(c,.5,0,.99)
    c.attempt()
    assert.equal(c.target.currentHP,98)
})
test("Невероятная точность заменяет обычный бросок на максимум при первом крите до перерыва",()=>{
    const c=battle(rule("precise-critical"))
    for(const n of [9,5]){
        series(c,.99,0,0)
        const prev=c.target.currentHP
        c.attempt()
        assert.equal(prev-c.target.currentHP,n)
    }
})
test("Прицеливание расходует бонус, удваивает нормальную дальность и снижает порог только следующего выстрела",()=>{
    const c=archer(rule("aim",{criticalRange:2}))
    assert.equal(c.get("aim")?.actionSlot,"bonus")
    c.resolve("aim")
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(normalDistance(c.actor,bow(),30),60)
    c.roll(.85)
    c.attempt(c.target,bow())
    assert.equal(c.target.currentHP,105)
    assert.equal(normalDistance(c.actor,bow(),30),30)
    c.attempt(c.target,bow())
    assert.equal(c.target.currentHP,96)
})
test("Умелый стрелок не страдает от помехи из-за лежащей цели вдалеке",()=>{
    for(const [feat,hp] of [[true,116],[false,120]]){
        const c=archer(...feat?[rule("shoot-prone")]:[])
        c.target.conditions.push({id:"prone"})
        series(c,.5,0)
        c.attempt(c.target,bow())
        assert.equal(c.target.currentHP,hp)
    }
})
test("Поиск слабостей работает на выбранную цель, истекает к концу следующего хода и сочетается с Прицеливанием",()=>{
    const c=archer(rule("weak-spot",{range:60}),rule("aim",{criticalRange:2}))
    assert.ok(c.get("weak-spot"))
    c.resolve("weak-spot")
    assert.equal(c.actor.actionSlotsRemaining,0)
    c.event(c,"end")
    c.next()
    c.resolve("aim")
    series(c,0,.75)
    c.attempt(c.target,bow())
    assert.equal(c.target.currentHP,109)
    series(c,0,.75)
    c.attempt(c.target,bow())
    assert.equal(c.target.currentHP,109)
})
test("Мастер безоружного боя делает природное оружие простым и даёт крупному существу лишнюю кость",()=>{
    const c=battle(rule("natural-attack",{type:"slashing",die:6}),rule("natural-mastery"))
    const a=c.get("natural-attack")
    assert.ok(a.tags.includes("simple"))
    c.actor.srd.sizeRank=3
    c.roll(.5)
    c.attempt(c.target,a)
    assert.equal(c.target.currentHP,120-8-c.actor.abilityMods.str)
})
