import test from "node:test"
import assert from "node:assert/strict"

import {magic} from "./magic.mjs"
import {rule,strike} from "./fixture.mjs"
import {offerTemporaryHP} from "../../scripts/combat/temporary-hp.mjs"
import {effect,canSee} from "../../scripts/srd/core.mjs"
import {srdActionScore} from "../../scripts/srd/effects.mjs"
const retaliate=(c,hit=c.action)=>c.sim.resolveAttackDamage(c.state,c.target,c.actor,hit,c.roller,c.roundStats)
test("Доспех Агатиса отражает холод при попадании вблизи до исчерпания именно его временных хитов",()=>{
    for(const replacement of [false,true]){
        const c=magic("armor-of-agathys")
        assert.ok(c.cast())
        assert.equal(c.actor.tempHP,5)
        if(replacement)offerTemporaryHP(c.actor,6)
        const hp=c.target.currentHP
        assert.ok(retaliate(c))
        if(replacement)assert.equal(c.target.currentHP,hp)
        else assert.equal(c.target.currentHP,hp-5)
        assert.equal(c.actor.tempHP,0)
        retaliate(c)
        assert.equal(c.target.currentHP,hp-(replacement?0:5))
    }
})
test("Защита от оружия: постоянный вариант за действие, у дженази ещё и бонусный за БМ",()=>{
    const c=magic("blade-ward",{rules:[rule("quick-ward",{uses:"pb"})]})
    assert.equal(c.spells.length,2)
    const quick=c.spells.find(a=>a.actionSlot==="bonus")
    assert.ok(srdActionScore({...c,action:quick})>0)
    assert.ok(c.cast(quick))
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.pools["origin:quick-ward"],2)
    retaliate(c)
    assert.equal(c.actor.currentHP,117)
    retaliate(c,strike({tags:["spell","rsak","ranged"]}))
    assert.equal(c.actor.currentHP,110)
    c.step(c.actor,"end")
    c.step()
    assert.ok(effect(c.actor,"blade-ward"))
    c.step(c.actor,"end")
    assert.ok(!effect(c.actor,"blade-ward"))
    c.step()
    assert.ok(c.cast())
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.pools["origin:quick-ward"],2)
    assert.equal(magic("blade-ward").spells.length,1)
})
test("Палящая кара ждёт попадания вблизи, наносит огонь в начале хода и снимается спасброском",()=>{
    const c=magic("searing-smite")
    assert.ok(c.cast())
    c.target.AC=40
    c.attempt()
    c.target.AC=10
    c.attempt(c.target,strike({tags:["weaponAttack","rwak","ranged"]}))
    assert.equal(c.target.currentHP,113)
    c.attempt()
    assert.equal(c.target.currentHP,102)
    c.attempt()
    assert.equal(c.target.currentHP,95)
    c.step(c.target)
    assert.equal(c.target.currentHP,91)
    c.target.saveBonuses.con=30
    c.step(c.target)
    assert.equal(c.target.currentHP,91)
    assert.ok(!c.actor.concentration)
})
test("Клеймящая кара срабатывает на дальнобойную атаку и не раскрывает цель после окончания концентрации",()=>{
    const c=magic("branding-smite")
    assert.ok(c.cast())
    c.target.position.x=6
    c.attempt(c.target,strike({tags:["weaponAttack","rwak","ranged"],range:60}))
    assert.equal(c.target.currentHP,105)
    c.target.invisible=true
    assert.ok(canSee(c,c.actor,c.target))
    c.end()
    assert.ok(!canSee(c,c.actor,c.target))
})
test("Стихийное оружие усиливает только выбранный немагический предмет и не складывается с магическим бонусом",()=>{
    const c=magic("elemental-weapon")
    c.action.sourceId="weapon1"
    assert.ok(c.cast())
    c.target.AC=20
    c.attempt()
    assert.equal(c.target.currentHP,110)
    c.attempt(c.target,strike({sourceId:"weapon2"}))
    assert.equal(c.target.currentHP,110)
    c.end()
    c.step()
    c.action.tags.push("magicWeapon")
    assert.ok(!c.cast(c.slot))
})
