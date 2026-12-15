import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add} from "./fixture.mjs"
import {canSee,has} from "../../scripts/srd/core.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {jumpProfile} from "../../scripts/scene/jump.mjs"

test("Божественные глаза и Разбрасывание видят невидимого в своём радиусе и завершаются в разные ходы",()=>{
    for(const [key,sense,range] of [["true-sight","truesight",10],["ash-sense","blindsight",30]]){
        const c=battle(rule(key,{uses:1,range:10}))
        c.target.invisible=true
        c.actor.senses[sense]=5
        c.target.position.x=1+range/5
        assert.ok(!canSee(c,c.actor,c.target))
        assert.ok(c.resolve(key))
        assert.equal(c.actor.bonusSpent,true)
        assert.ok(canSee(c,c.actor,c.target))
        c.target.position.x++
        assert.ok(!canSee(c,c.actor,c.target))
        c.event(c,"end")
        assert.equal(c.actor.senses[sense],key==="true-sight"?10:5)
        c.state.srdTurn++
        c.next()
        c.event(c,"end")
        assert.equal(c.actor.senses[sense],5)
    }
})
test("Пепельный щит расходует заряд и реакцию только если +2 отменяют попадание",()=>{
    for(const [ac,blocked] of [[19,true],[18,true],[17,false],[20,false],[1,false]]){
        const c=battle()
        add(c.target,rule("ash-shield",{uses:2}))
        c.target.AC=ac
        c.target.reactionAvailable=true
        c.roll(.5)
        assert.equal(c.attempt(),ac<18)
        assert.equal(c.target.pools["origin:ash-shield"],blocked?1:2)
        assert.equal(c.target.reactionAvailable,!blocked)
    }
})
test("Взмах — бонусное действие или замена удара, ослепление действует до конца следующего хода",()=>{
    for(const v of ["attack","bonus"]){
        const c=battle(rule("ash-blind",{uses:2}))
        c.roll(.05)
        c.target.saveBonuses.con=-10
        assert.ok(c.resolve("ash-blind",v))
        assert.equal(c.actor.bonusSpent,v==="bonus")
        assert.equal(c.actor.actionSlotsRemaining,v==="bonus"?1:0)
        assert.ok(has(c.target,"blinded"))
        c.event(c,"end")
        assert.ok(has(c.target,"blinded"))
        c.state.srdTurn++
        c.next()
        c.event(c,"end")
        assert.ok(!has(c.target,"blinded"))
    }
})
test("Зрелищный прыжок использует один к8 на прыжок, поиск пути не перебрасывает его",()=>{
    const c=battle(rule("mirthful-leaps",{die:8}))
    c.state.world={supportsJumps:true}
    const profile=()=>jumpProfile(c.actor,false)
    const initial=profile()
    c.roll(.5)
    c.turn(c.actor)
    for(const k of ["long","standing","high","vertical"])assert.equal(profile()[k],initial[k]+5)
    c.roll(0)
    assert.equal(profile().long,initial.long+5)
    c.event({...c,jump:true},"move")
    assert.equal(profile().long,initial.long+1)
})
test("Вернётся ровно одна ступень истощения с пересчётом максимума хитов и без лечения",()=>{
    const c=battle(rule("recover-exhaustion",{uses:1}))
    assert.ok(!c.resolve("recover-exhaustion"))
    c.actor.conditions.push({id:"exhaustion",level:4})
    c.sim.refreshMaximumHP(c.actor)
    assert.equal(c.actor.maxHP,60)
    assert.ok(c.resolve("recover-exhaustion"))
    assert.equal(c.actor.conditions[0].level,3)
    assert.equal(c.actor.maxHP,120)
    assert.equal(c.actor.currentHP,60)
    assert.equal(c.actor.bonusSpent,true)
})
test("Боязнь воды не меняет спасброски и длится до начала следующего хода после выхода",()=>{
    const c=battle(rule("water-fear"))
    let wet=true
    c.state.world={waterAt:()=>wet?{full:true}:null,hasWater:true}
    const mode=()=>checkMode(c,c.actor,"dex")
    c.turn(c.actor)
    assert.equal(mode().disadvantage,true)
    assert.equal(c.sim.saveRollMode(c.actor,"dex",c.state).disadvantage,false)
    wet=false
    c.event(c,"move")
    assert.equal(mode().disadvantage,true)
    c.turn(c.actor)
    assert.equal(mode().disadvantage,false)
})
test("Панцирь-хамелеон требует действие, даёт преимущество при попытке спрятаться в том же окружении",()=>{
    const c=battle(rule("chameleon"))
    const mode=()=>checkMode(c,c.actor,"dex",{skill:"ste",activity:"hide"})
    assert.ok(!mode().advantage)
    assert.ok(c.resolve("chameleon"))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.ok(mode().advantage)
    assert.ok(!checkMode(c,c.actor,"dex",{skill:"acr"}).advantage)
})
