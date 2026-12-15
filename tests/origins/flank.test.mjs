import test from "node:test"
import assert from "node:assert/strict"

import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import * as helpers from "../../scripts/origins/intervention.mjs"
const unit=(x,y=1,team="party",trained=false)=>({
    team,id:x+"-"+y,position:{x,y},size:{width:1,height:1},AC:15,conditions:[],currentHP:15,
    pools:{practice:2},resourceUses:{},resourcesUsed:0,srd:{features:{},...trained&&{origins:{rules:{"flank-expert":[{resource:"practice"}]}}}}
})
function squad(trained=true){
    const a=unit(0,1,"party",trained),b=unit(2),t=unit(1,1,"enemy",!trained)
    const state={combatants:[a,b,t],turn:{actor:a}},sim={
        canAct:t=>t.currentHP>0 && !t.stunned,
        distance:(_,p,q)=>5*Math.max(Math.abs(p.position.x-q.position.x),Math.abs(p.position.y-q.position.y))}
    for(const row of state.combatants)rememberDefenders(state,row)
    const recalc=(actor=a,phase="start")=>helpers.flankBoundary({actor,state,sim},phase)
    return {a,b,t,sim,state,recalc}
}
test("Эксперт окружения снижает КД на 3 и спасброски Ловкости на 2 только с противоположных сторон",()=>{
    const {a,b,t,sim,state,recalc}=squad()
    recalc()
    assert.equal(getArmorClass(t),12)
    assert.equal(srdEvent({actor:t,state,sim},"save",{ability:"dex"}),-2)
    assert.equal(srdEvent({actor:t,state,sim},"save",{ability:"wis"}),0)
    b.position={x:1,y:0}
    recalc(b,"move")
    assert.equal(getArmorClass(t),15)
    a.position={x:0,y:0}
    b.position={x:2,y:2}
    recalc(a,"move")
    assert.equal(getArmorClass(t),12)
    b.currentHP=0
    recalc(b,"inactive")
    assert.equal(getArmorClass(t),15)
})
test("Угол, стена, недееспособность и открытая позиция запрещают участие",()=>{
    for(const denial of ["corner","wall","open","stun"]){
        const {a,b,t,state,recalc}=squad()
        if(denial==="corner")b.position={x:0,y:2}
        if(denial==="wall")state.world={lineOfEffect:u=>u!==b}
        if(denial==="stun")a.stunned=true
        if(denial==="open")a.originOpen=true
        recalc()
        assert.equal(getArmorClass(t),15,denial)
    }
})
test("Стойка Эксперта не расходуется до угрозы, затем закрывает цель на один круг",()=>{
    const {a,b,t,state,recalc}=squad(false)
    b.position.x=3
    recalc(t)
    assert.equal(t.pools.practice,2)
    b.position.x=2
    recalc()
    assert.equal(getArmorClass(t),13)
    state.turn={actor:t}
    recalc(t)
    assert.equal(t.pools.practice,1)
    assert.equal(getArmorClass(t),15)
    recalc(a,"move")
    assert.equal(getArmorClass(t),15)
    t.pools.practice=0
    recalc(t)
    assert.equal(getArmorClass(t),13)
})
