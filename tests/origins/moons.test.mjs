import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add} from "./fixture.mjs"
import {magic} from "./magic.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"

test("Красная мантия исправляет низкий бросок атаки или проверки, не спасбросок, и не списывает заряд на успехе",()=>{
    const c=battle(rule("red-moon",{uses:2}))
    c.roll(0)
    assert.equal(check(c,c.actor,"str",1),2)
    assert.equal(check(c,c.actor,"str",9),11)
    assert.equal(c.actor.pools["origin:red-moon"],1)
    c.target.AC=18
    c.attempt()
    assert.equal(c.target.currentHP,116)
    assert.equal(c.actor.pools["origin:red-moon"],0)
    c.attempt()
    assert.equal(c.target.currentHP,116)
})
test("Белая мантия защищает себя или видимого союзника, используя настоящую ячейку и реакцию",()=>{
    for(const [who,gap] of [["self",0],["ally",30],["ally",35]]){
        const c=battle()
        const a=who==="self"?c.actor:c.ally("wizard",{position:{x:1+gap/5,y:1}})
        add(a,rule("white-moon",{attribute:"int"}))
        rememberDefenders(c.state,a)
        c.roll(.5)
        c.hurt(8)
        const ok=gap<=30
        assert.equal(c.actor.currentHP,ok?120:112)
        assert.equal(a.spellSlots[1].value,ok?1:2)
        assert.equal(a.reactionAvailable,!ok)
        c.hurt(8)
        assert.equal(c.actor.currentHP,ok?112:104)
    }
})
test("Чёрная мантия тратит кости хитов за уровень только на провалившую спасбросок цель",()=>{
    for(const [stock,save] of [[2,false],[1,false],[2,true]]){
        const c=magic("aganazzars-scorcher",{rules:[rule("black-moon")]})
        c.actor.pools["hd:d6"]=stock
        if(save)c.target.saveBonuses.dex=50
        c.cast()
        const cost=stock===2 && !save?2:0
        assert.equal(c.actor.pools["hd:d6"],stock-cost)
        assert.equal(c.target.currentHP,120-(save?7:15+4*cost))
    }
})
test("Шёпот требует слуха и доступной реакции для побега, не отнимает перемещение следующего хода",()=>{
    for(const mode of ["fail","deaf","spent","save"]){
        const c=magic("dissonant-whispers")
        c.actor.reactionAvailable=false
        c.target.movementSpent=10
        const before=c.target.position.x
        if(mode==="deaf")c.target.conditions.push({id:"deafened"})
        if(mode==="spent")c.target.reactionAvailable=false
        if(mode==="save")c.target.saveBonuses.wis=40
        c.cast()
        assert.equal(c.target.currentHP,mode==="save"||mode==="deaf"?114:108,mode)
        assert.equal(c.target.position.x,before+(mode==="fail"?6:0),mode)
        assert.equal(c.target.reactionAvailable,mode==="deaf"||mode==="save",mode)
        assert.equal(c.target.movementSpent,10)
    }
})
