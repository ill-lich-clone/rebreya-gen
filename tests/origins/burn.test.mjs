import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {fighter} from "../srd/duel.mjs"

function ashes(duration="long"){
    const c=battle(rule("burn-body",{duration}))
    const a=c.actor
    Object.assign(a.srd,{strength:12,constitution:14,load:165,carryingCapacity:180})
    a.saveBonuses.con=6
    a.currentHP=77
    a.spellSlots={}
    const spell=fighter("spells","party",["magic-missile"]).actions[0]
    a.actions.push(spell)
    c.pay=()=>c.sim.consumeAction(a,spell)
    return c
}
const levels=a=>Object.entries(a.spellSlots).flatMap(([k,v])=>Array(v.value).fill(Number(k)))
test("Сожжение тела оплачивает ячейку из таблицы, одновременно меняет грузоподъёмность, атаки, спасброски и текущие с максимальными хитами",()=>{
    const c=ashes(),a=c.actor
    const attack=c.action.attackBonus
    assert.ok(c.get("burn-body","2"))
    assert.ok(c.resolve("burn-body","2"))
    assert.deepEqual(levels(a),[1,5])
    assert.deepEqual([a.srd.strength,a.srd.constitution,a.abilityMods.str,a.abilityMods.con],[10,12,0,1])
    assert.equal(a.saveBonuses.con,5)
    assert.equal(c.action.attackBonus,attack-1)
    assert.equal(a.srd.carryingCapacity,150)
    assert.ok(a.srd.overCapacity)
    assert.deepEqual([a.currentHP,a.maxHP,a.bonusSpent],[72,115,true])
    c.next()
    assert.ok(!c.resolve("burn-body","1"))
    c.pay()
    assert.ok(!c.resolve("burn-body","1"))
    c.pay()
    assert.ok(c.resolve("burn-body","1"))
    assert.deepEqual(levels(a),[3])
    assert.deepEqual([a.currentHP,a.maxHP],[67,110])
})
test("Временное сожжение не опускает характеристики ниже 2 и не восстанавливает потерянные хиты при истечении",()=>{
    const c=ashes("minutes"),a=c.actor
    assert.ok(!c.get("burn-body","1"))
    a.srd.strength=5
    assert.ok(!c.resolve("burn-body","4"))
    a.srd.strength=12
    assert.ok(c.resolve("burn-body","4"))
    const e=a.srdEffects.find(e=>e.burn===4)
    assert.equal(e.remaining,100)
    assert.deepEqual(levels(a),[2])
    detach(c,e)
    assert.deepEqual([a.currentHP,a.maxHP,a.srd.strength,a.srd.constitution,a.saveBonuses.con],[67,120,12,14,6])
    assert.equal(a.srd.carryingCapacity,180)
    assert.ok(!a.srd.overCapacity)
})
test("Каждая строка таблицы конвертирует всю ману, не создавая ячеек выше пятой",()=>{
    for(const [d,row] of Object.entries({long:[5,9,13],short:[0,3,5],minutes:[0,0,3],permanent:[14,18,30]})){
        for(const [i,k] of ["1","2","4"].entries()){
            const c=ashes(d)
            if(!row[i]){assert.ok(!c.get("burn-body",k));continue}
            assert.ok(c.resolve("burn-body",k))
            assert.equal(levels(c.actor).reduce((n,x)=>n+[0,2,3,5,6,7][x],0),row[i])
        }
    }
})

test("Полное исцеление возвращает характеристики до лечения, но не снимает жертву, требующую суток",()=>{
    for(const d of ["long","permanent"]){
        const c=ashes(d),a=c.actor
        assert.ok(c.resolve("burn-body","2"))
        const priest=fighter("healer","party",["heal"])
        c.state.combatants.push(priest)
        assert.ok(c.sim.resolveTurnAction(c.state,priest,priest.actions[0],c.roller,c.roundStats))
        const normal=d==="long"
        assert.equal(a.srd.strength,normal?12:10)
        assert.equal(a.srd.constitution,normal?14:12)
        assert.equal(a.maxHP,normal?120:115)
        assert.equal(a.currentHP,a.maxHP)
        assert.ok(a.burnSlots.length)
    }
})
