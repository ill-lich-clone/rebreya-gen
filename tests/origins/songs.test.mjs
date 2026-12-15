import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
const song=mode=>rule("war-song",{mode,uses:"pb",pool:"war-song"})
function band(mode,improved=false){
    const c=battle(song(mode),...improved?[rule("greater-song")]:[])
    c.roll(.55)
    c.ally1=c.ally("one",{position:{x:4,y:1}})
    c.ally2=c.ally("two",{position:{x:5,y:1}})
    c.beat=(t,phase="start")=>{
        c.state.srdTurn++
        c.state.turn={actor:t}
        c.event({...c,actor:t},phase)
    }
    c.sing=(v="start")=>c.resolve("war-song",v)
    return c
}

test("Песнь войны даёт +1 начавшим ход в ауре в пределах 5 × БМ и только атакам оружием",()=>{
    const c=band("attack")
    assert.ok(c.sing())
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.target.AC=21
    const hit=(a,s=c.action)=>c.sim.resolveAttackDamage(c.state,a,c.target,s,c.roller,c.roundStats)
    assert.ok(!hit(c.actor))
    c.beat(c.ally1)
    assert.ok(hit(c.ally1))
    assert.ok(!hit(c.ally1,strike({tags:["spell","msak"]})))
    c.beat(c.ally1,"end")
    assert.ok(!hit(c.ally1))
    c.beat(c.ally2)
    assert.ok(!hit(c.ally2))
    c.beat(c.actor)
    assert.ok(hit(c.actor))
})

test("Песнь защиты сохраняет КД при выходе из ауры до начала следующего хода",()=>{
    const c=band("ac")
    assert.ok(c.sing())
    c.beat(c.ally1)
    c.ally1.position.x=8
    c.beat(c.ally1,"end")
    assert.equal(getArmorClass(c.ally1),14)
    c.beat(c.ally1)
    assert.equal(getArmorClass(c.ally1),13)
})
test("Песнь смерти меняет спасбросок прямо сейчас и прекращается при недееспособности певца",()=>{
    const c=band("save")
    const bonus=a=>c.sim.rollActiveSaveBonus(c.state,a,"dex",c.roller).total
    assert.ok(c.sing())
    assert.equal(bonus(c.target),-1)
    assert.equal(bonus(c.actor),0)
    c.target.position.x=5
    assert.equal(bonus(c.target),0)
    c.actor.conditions.push({id:"incapacitated"})
    c.target.position.x=3
    assert.equal(bonus(c.target),0)
    c.actor.conditions=[]
    assert.equal(bonus(c.target),0)
})
test("Песнь доблести усиливается за второе использование и не умножает фиксированный урон на крите",()=>{
    const c=band("damage",true)
    assert.ok(c.sing("strong"))
    assert.equal(c.actor.pools["origin:war-song"],1)
    c.beat(c.ally1)
    c.roll(.999)
    c.sim.resolveAttackDamage(c.state,c.ally1,c.target,c.action,c.roller,c.roundStats)
    assert.equal(c.target.currentHP,120-12-3-2)
    c.beat(c.ally1,"end")
    c.beat(c.actor)
    c.actor.bonusSpent=false
    assert.ok(c.resolve("greater-song","speed-change"))
    assert.equal(c.actor.pools["origin:war-song"],1)
    c.beat(c.ally1)
    assert.equal(c.ally1.speed,35)
    c.beat(c.ally1,"end")
    assert.equal(c.ally1.speed,30)
    detach(c,effect(c.actor,"origin-war-song"))
    assert.equal(c.state.originSongs.size,0)
})
