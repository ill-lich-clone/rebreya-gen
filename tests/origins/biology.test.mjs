import test from "node:test"
import assert from "node:assert/strict"

import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {resolveParts} from "../../scripts/origins/selection.mjs"

const ability=(id,level=6,answers={})=>{
    const row=typeof id==="number"?dndsuRaces.find(r=>r.id==="dndsu-"+id):rebreyaRaces.find(r=>r.mainId===id)
    const parts=resolveParts(row,row.id,(key,_label,pool)=>answers[key.slice(row.id.length+1)]??pool[0].id,level)
    return parts.flatMap(p=>p.effects??[])
}
const air=(id,answers)=>ability(id,6,answers).find(e=>e.key==="respiration")
test("Плавание, дыхание под водой и задержка дыхания задаются отдельно для каждой книги",()=>{
    for(const id of [169,178,188,304,310])assert.equal(air(id)?.mode,"amphibious",String(id))
    for(const id of [174,191,193,"железорождённые"])assert.equal(air(id)?.mode,"none",String(id))
    for(const [id,time] of [[179,150],[300,150],[184,600],[309,600],[217,600]]){
        assert.equal(air(id)?.mode,"hold",String(id))
        assert.equal(air(id)?.rounds,time)
    }
    assert.equal(air(162)?.mode,"skin")
    assert.equal(air(162)?.rounds,600)
    assert.equal(air(92),undefined)
})
test("Водная и воздушная ветки не обмениваются дыханием, Паучье лазание включается с 3-го уровня",()=>{
    for(const id of [102,291]){
        assert.equal(air(id,{variant:"water"})?.mode,"amphibious")
        assert.equal(air(id,{variant:"air"})?.mode,"endless")
        assert.equal(air(id,{variant:"fire"}),undefined)
    }
    assert.ok(!ability(191,2).some(e=>e.key==="spider-grip"))
    assert.ok(ability(191,3).some(e=>e.key==="spider-grip"))
})

import {aquaticRespiration,needsAir} from "../../scripts/scene/water.mjs"
import {breath} from "../../scripts/srd/underwater.mjs"
function submerged(id,answers){
    return {srdWhelm:true,abilityMods:{con:1},srd:{origins:{rules:{respiration:[air(id,answers)]}}},currentHP:10}
}
test("Проверка дыхания в элементале воды различает отсутствие дыхания, амфибию и запас воздуха",()=>{
    const a=submerged(188),b=submerged(191),c=submerged(179)
    assert.equal(aquaticRespiration(a),true)
    assert.equal(needsAir(a),false)
    a.srdSmother=b.srdSmother=true
    assert.equal(needsAir(a),true)
    assert.equal(needsAir(b),false)
    assert.equal(aquaticRespiration(c),false)
    breath({actor:c},"end")
    assert.equal(c.srdBreath.left,149)
    c.srdWhelm=null
    breath({actor:c},"end")
    assert.equal(c.srdBreath,undefined)
    const t=submerged(309)
    breath({actor:t},"start")
    assert.equal(t.srdBreath.left,600)
})
test("Час Ведалкена расходуется только под водой и не обновляется при всплытии",()=>{
    const a=submerged(162)
    a.skinBreathSpent=599
    a.srdWhelm=false
    breath({actor:a},"end")
    a.srdWhelm=true
    assert.equal(aquaticRespiration(a),true)
    breath({actor:a},"end")
    assert.equal(a.skinBreathSpent,600)
    assert.equal(aquaticRespiration(a),false)
    breath({actor:a},"start")
    assert.equal(a.srdBreath.left,20)
})
test("Дженази воздуха может задерживать дыхание пока дееспособен",()=>{
    const a=submerged(291,{variant:"air"})
    breath({actor:a,sim:{canAct:()=>true}},"end")
    assert.equal(a.srdBreath,undefined)
    breath({actor:a,sim:{canAct:()=>false}},"end")
    assert.equal(a.srdBreath.left,19)
})

import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
test("Вертикальный путь по стене не открывается от одной скорости лазания",()=>{
    const world=createSceneRuntime(captureScene({width:1200,height:1200,grid:{size:100,distance:5,type:1,units:"ft"},
        levels:[{id:"base",elevation:{bottom:0,top:50}}],walls:[{id:"wall",c:[100,0,100,1200],move:20,sight:20}]}))
    const a={id:"a",size:{width:1,height:1},position:{x:1,y:2,levelId:"base",elevation:0},movement:{walk:35,climb:35}}
    const b={...a,id:"b",position:{...a.position,x:2,elevation:20}}
    const path=()=>world.path(a,b,5,[a,b])
    assert.ok(!path().some(p=>p.climb))
    a.srd={origins:{rules:{"spider-grip":[{}]}}}
    assert.ok(path().some(p=>p.climb))
})

import {zoneTrigger} from "../../scripts/srd/actions.mjs"
test("Зловонное облако действует на амфибию в воздухе, но не на существо без дыхания",()=>{
    const lost=[]
    const position={x:1,y:1}
    const ctx={sim:{saveRollMode:()=>({autoFail:true}),spendTurnAction:t=>lost.push(t.id)},
        key:"stinking-cloud",state:{},rule:{ability:"con"},action:{saveDC:14}}
    for(const id of [188,174,191,193]){
        const t={...submerged(id),id,srdWhelm:false,immunities:[],position}
        zoneTrigger(ctx,{zone:{position,radius:20}},t,"start")
    }
    assert.deepEqual(lost,[188])
})

import {checkMode} from "../../scripts/srd/checks.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
test("Восприимчивый сохраняет Восприятие при слабом заслонении, пока видит и слышит",()=>{
    const {effects}=featByHeading.get(139)
    const subject={position:{x:1,y:0}}
    const a={conditions:[],srd:{features:{},origins:{rules:{perceptive:effects}}}}
    const sight={skill:"prc",activity:"sight",subject}
    const world={illumination:()=>"dim",distance:()=>5,lightlyObscured:()=>false}
    const mode=opts=>checkMode({state:{options:{},world}},a,"wis",opts)
    assert.ok(!mode(sight).disadvantage)
    assert.ok(mode({...sight,disadvantage:true}).disadvantage)
    a.conditions=[{id:"deafened"}]
    assert.ok(mode(sight).disadvantage)
    world.illumination=()=>"bright"
    world.lightlyObscured=()=>true
    assert.ok(mode(sight).disadvantage)
    a.conditions=[]
    assert.ok(!mode(sight).disadvantage)
})
