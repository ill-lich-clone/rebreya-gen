import test from "node:test"
import assert from "node:assert/strict"

import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {equipped,weapon,feat,shield} from "./equipment.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"

const left=weapon("longsword","1d8",["ver"])
const right=weapon("club","1d4",["lgt"])
const ready=(mode,...items)=>equipped([feat(1472,{technique:mode}),left,...items])
function faces(c,first,second){
    const rolls=[first,second]
    c.roller=new DiceRoller(()=>.5)
    const take=()=>rolls.shift()
    c.roller.d20Result=()=>{const value=take();return {value,rolls:[value]}}
    return rolls
}
test("Атакующий стиль. Два броска в обоих случаях, одно попадание наносит урон попавшего оружия, оба добавляют МУ 1",()=>{
    for(const [one,two,damage] of [[2,3,0],[17,3,8],[2,17,6],[17,17,13],[17,20,23]]){
        const c=ready("attack",right)
        c.start(c.actor)
        const rolls=faces(c,one,two)
        c.resolve(c.get("longsword"))
        assert.equal(rolls.length,0)
        assert.equal(c.target.currentHP,120-damage,[one,two].join("/"))
        assert.ok(!c.actor.bonusSpent)
        const bonus=c.get("club","bonus")
        assert.ok(!bonus || !c.ready(bonus))
    }
})
test("Защитный стиль добавляет половину БМ к КД и оставляет штатную вторую руку",()=>{
    const c=ready("defense",right)
    c.start(c.actor)
    assert.equal(getArmorClass(c.actor),18)
    const rolls=faces(c,17,17)
    c.resolve(c.get("longsword"))
    assert.equal(c.target.currentHP,112)
    assert.equal(rolls.length,1)
    assert.ok(c.ready(c.get("club","bonus")))
})
test("Один предмет, двуручное, убранное оружие и щит не создают воображаемую вторую руку",()=>{
    for(const items of [[],[weapon("glaive","1d10",["two","rch"])],[right,shield],[{...right,system:{...right.system,equipped:false}}]]){
        const c=ready("defense",...items)
        c.start(c.actor)
        assert.equal(getArmorClass(c.actor),16)
        assert.ok(!c.get("club","bonus"))
    }
})
test("В автоматическом режиме раненый меняет стойку в начале хода",()=>{
    const c=ready("auto",right)
    c.start(c.actor)
    assert.equal(getArmorClass(c.actor),16)
    c.actor.currentHP=10
    assert.equal(getArmorClass(c.actor),16)
    c.start(c.actor)
    assert.equal(getArmorClass(c.actor),18)
})
