import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule} from "./fixture.mjs"
import {has,applyCondition} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {recordHide} from "../../scripts/srd/monster-detection.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
const world=(options={})=>createSceneRuntime(captureScene({id:"lane",width:1200,height:100,
    grid:{size:100,distance:5,type:1,units:"ft",diagonals:0},environment:{globalLight:{enabled:true,bright:true}},...options}))
const region=(x,type,magical=false)=>({id:String(x),shapes:[{type:"rectangle",x,y:0,width:100,height:100}],
    behaviors:[{type:"dnd5e.difficultTerrain",system:{magical,types:[type]}}]})
test("Ползун сохраняет полную скорость лёжа, захват по-прежнему обездвиживает",()=>{
    const c=battle(rule("crawl"))
    for(const a of [c.actor,c.target]){
        const speed=c.sim.fullMovement(a)
        assert.ok(speed>0)
        a.conditions=[{id:"prone"}]
        assert.equal(c.sim.fullMovement(a),a===c.actor?speed:Math.floor(speed/10)*5)
        a.conditions.push({id:"grappled"})
        assert.equal(c.sim.fullMovement(a),0)
    }
})
test("Пикировщик предотвращает падение реакцией с временным штрафом к КД",()=>{
    const c=battle(rule("recover-flight",{ac:-2}))
    const {actor:a,target}=c,base=getArmorClass(a)
    a.flying=true
    a.position.elevation=30
    const foe={...c,actor:target}
    assert.ok(!applyCondition(foe,a,"prone"))
    assert.equal(a.reactionAvailable,false)
    assert.equal(a.position.elevation,30)
    assert.equal(getArmorClass(a),base-2)
    c.state.srdTurn++
    c.event(c,"end")
    assert.equal(getArmorClass(a),base)
    assert.ok(!has(a,"prone"))
})
test("Акробат пересекает трудную местность после успешной проверки только до конца хода",()=>{
    for(const pass of [true,false]){
        const c=battle(rule("acrobat",{dc:15}))
        const {actor:a,target:t}=c
        const w=c.state.world=world({regions:[region(100,"plants")]})
        a.position={x:0,y:0};a.strength=1
        t.position={x:2,y:0}
        const cost=()=>w.path(a,t,5,[a,t])[0]?.cost
        c.roll(pass?.95:.05)
        assert.equal(cost(),10)
        assert.ok(c.get("acrobat"))
        assert.ok(c.resolve("acrobat"))
        assert.ok(a.bonusSpent)
        assert.equal(cost(),pass?5:10)
        c.event(c,"end")
        assert.equal(cost(),10)
    }
})
test("Работа ног требует реакцию и проверку Сл 15, Мельница поражает соседей, провал сбивает с ног",()=>{
    for(const pass of [true,false]){
        const c=battle(rule("acrobat",{dc:15}))
        const {actor:a,target:t,state}=c,hp=t.currentHP
        c.roll(0)
        state.roller=c.roller
        let first=true
        c.roller.d20=()=>{if(pass && first){first=false;return 18}return 1}
        assert.equal(applyCondition({...c,actor:t},a,"prone"),!pass)
        assert.equal(has(a,"prone"),!pass)
        assert.equal(a.reactionAvailable,false)
        assert.equal(t.currentHP<hp,pass)
    }
})
test("Смекалистость обнаруживает спрятавшегося противника по памяти бонусным действием",()=>{
    const c=battle(rule("quick-search"))
    const {actor:a,target:t,state}=c
    state.world=world()
    a.position.y=t.position.y=0
    t.sneaking=true
    t.sneakingFrom=new Set([a.id])
    recordHide(state,t,10)
    a.memory=new Map()
    c.roll(.9)
    assert.ok(c.get("quick-search"))
    assert.ok(!c.resolve("quick-search"))
    a.memory.set(t.id,{id:t.id,position:{...t.position},size:{...t.size}})
    assert.ok(c.resolve("quick-search"))
    assert.equal(a.actionSlotsRemaining,1)
    assert.equal(a.bonusSpent,true)
    assert.ok(!t.sneaking)
})

test("Работа ног выбирает Змея без провокации, Свайп при союзнике или Твист без агрессора",()=>{
    for(const style of ["snake","swipe","twist"]){
        const c=battle(rule("acrobat",{dc:15}))
        const {actor:a,target:t,state,sim}=c
        if(style==="snake")a.currentHP=10
        if(style==="swipe")c.ally("friend")
        if(style==="twist")t.position.x=8
        const source=style==="twist"?a:t
        c.roll(.1)
        state.roller=c.roller
        let first=true
        c.roller.d20=()=>{if(first){first=false;return 18}return 1}
        assert.ok(!applyCondition({...c,actor:source},a,"prone"))
        if(style==="snake"){
            assert.equal(sim.distance(state,t,a),10)
            assert.equal(t.reactionAvailable,true)
            assert.equal(a.currentHP,10)
        }
        if(style==="swipe"){
            assert.equal(sim.rollActiveSaveBonus(state,t,"wis",c.roller).total,-2)
            assert.equal(sim.rollActiveSaveBonus(state,t,"wis",c.roller).total,0)
        }
        if(style==="twist"){
            assert.equal(check(c,a,"dex",20,{total:0}),3)
            assert.equal(check(c,a,"dex",20,{total:0}),1)
        }
    }
})

test("Штраф за остановку падения применяется после подстановки базового КД Доспехов мага",()=>{
    const c=battle(rule("recover-flight",{ac:-2}))
    const {actor:a}=c
    a.AC=10
    a.flying=true
    a.srdEffects=[{key:"mage-armor"}]
    const base=getArmorClass(a)
    assert.ok(!applyCondition({...c,actor:c.target},a,"prone"))
    a.srdEffects.reverse()
    assert.equal(getArmorClass(a),base-2)
})
