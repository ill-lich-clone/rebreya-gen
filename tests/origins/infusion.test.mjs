import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {effect} from "../../scripts/srd/core.mjs"

test("Сопротивление кобольда и Дара цветного дракона действует на последующие попадания до начала хода",()=>{
    for(const limited of [true,false]){
        const c=battle(rule("chromatic-reaction",{types:limited?["fire","cold"]:["fire"],...limited&&{uses:3}}))
        const fire=strike({damageType:"fire"})
        c.hurt(9,fire)
        assert.equal(c.actor.currentHP,116)
        c.hurt(9,fire)
        assert.equal(c.actor.currentHP,112)
        c.hurt(9,strike({damageType:"cold"}))
        assert.equal(c.actor.currentHP,103)
        if(limited)assert.equal(c.actor.pools["origin:chromatic-reaction"],2)
        c.next()
        c.actor.reactionAvailable=false
        c.hurt(9,fire)
        assert.equal(c.actor.currentHP,94)
    }
})
test("Инфузия за бонусное действие усиливает попадания оружием, не влияет на заклинания и не тратит реакций",()=>{
    const c=battle(rule("chromatic-reaction",{types:["acid"],uses:3}),
        rule("chromatic-infusion",{damage:"acid",formula:"1d4",uses:1}))
    c.roll(.5)
    assert.ok(c.get("chromatic-infusion"))
    c.resolve("chromatic-infusion")
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.pools["origin:chromatic-reaction"],3)
    assert.equal(c.actor.pools["origin:chromatic-infusion"],0)
    assert.equal(effect(c.actor,"chromatic-infusion")?.remaining,10)
    c.attempt()
    c.attempt()
    assert.equal(c.target.currentHP,100)
    c.attempt(c.target,strike({tags:["spell","spellAttack","msak"]}))
    assert.equal(c.target.currentHP,93)
})
