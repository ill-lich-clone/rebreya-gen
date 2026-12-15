import test from "node:test"
import assert from "node:assert/strict"

import {criticalRange} from "../../scripts/origins/precision.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
function profile(){
    const actor={id:"hero",team:"party",abilityMods:{int:2,wis:4},currentHP:20,maxHP:20,conditions:[],
        srd:{origins:{rules:{anatomy:[{kind:"beast"},{kind:"dragon"}]}},features:{},criticalThreshold:20}}
    const target={id:"dragon",team:"enemy",currentHP:100,srd:{kind:"dragon"},conditions:[]}
    const action={id:"ray",type:"attack",tags:["spell","rsak","ranged"],damageType:"cold"}
    const state={options:{useAdvantage:true},srdTurn:1,turn:{actor},combatants:[actor,target]}
    return {actor,target,action,state}
}
test("Анатомия раскрывает крит на 19 только по изученным типам и не удваивает диапазон чемпиона",()=>{
    const c=profile()
    assert.equal(criticalRange(c,c.target,{}),1)
    c.target.srd.kind="ooze"
    assert.equal(criticalRange(c,c.target,{}),0)
    c.target.srd.kind="beast"
    c.actor.srd.criticalThreshold=19
    c.action.tags=["weaponAttack","mwak"]
    assert.equal(criticalRange(c,c.target,{}),0)
})
test("Дополнительный урон от Анатомии срабатывает один раз за ход и не тратится на чужой тип",()=>{
    const c=profile()
    const hit=kind=>{
        c.target.srd.kind=kind
        return srdEvent(c,"attack",{target:c.target,action:c.action,attackPart:c.action})
    }
    assert.deepEqual(hit("undead"),[])
    assert.deepEqual(hit("dragon"),[{formula:"4",type:"cold"}])
    assert.deepEqual(hit("beast"),[])
    c.state.srdTurn++
    assert.deepEqual(hit("beast"),[{formula:"4",type:"cold"}])
})
