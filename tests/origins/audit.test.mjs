import test from "node:test"
import assert from "node:assert/strict"

import {auditOrigins} from "../../tools/origin-audit.mjs"
import {classTrials} from "../../tools/origin-trials.mjs"
import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"

test("Обход покрывает обычные, усиленные и вложенные выборы, без HB, без смешивания книг и архива",()=>{
    const report=auditOrigins()
    assert.deepEqual(report.unaccounted,[])
    assert.equal(report.hb,0)
    assert.equal(report.catalog.dndsu,84)
    assert.equal(report.catalog.rebreya,34)
    assert.equal(report.catalog.mythic,7)
    assert.equal(report.catalog.rebreyaFeatures,131)
    assert.deepEqual(report.catalog.feats,{active:400,draft:10,deprecated:6,legacy:11})
    assert.equal(report.catalog.packedFeats,422)
    assert.ok(report.effects["untrained-check"])
    assert.ok(report.effects["fury-small"].evidence.length)
    assert.ok(report.effects.infusions.limit)
    assert.equal(report.effects["rest-medic"].status,"sheet")
    assert.equal(report.effects.legend.status,"manual")
    assert.equal(report.effects["joint-spells"].status,"partial")
    assert.ok(Object.keys(report.effects).length>=409)
})
test("Новая карточка или решение без реализации и оснований не проходит аудит молча",()=>{
    const fake=structuredClone(dndsuRaces[0])
    fake.book="HB"
    fake.choices=[{id:"x",options:[],enhanced:[{id:"x",effects:[{key:"unknown-effect"}]}]}]
    const report=auditOrigins({dndsu:[fake]})
    assert.equal(report.hb,1)
    assert.ok(report.unaccounted.some(e=>e.key==="unknown-effect"))
})
test("Полная приёмка включает 1384 разрешённые пары на каждом уровне, запрещённых сочетаний нет",()=>{
    const trials=Array.from(classTrials([1,20]))
    assert.equal(trials.length,2768)
    assert.equal(new Set(trials.map(x=>[x.choices.race,x.classId,x.level].join("."))).size,trials.length)
    const golems=trials.filter(x=>x.choices.race==="rebreya-"+auditGolem())
    assert.equal(golems.length,10)
    assert.ok(golems.every(x=>x.classId!=="rogue" && x.choices.mythic==="yes"))
})
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
const auditGolem=()=>rebreyaRaces.find(r=>r.name==="Големы").packId

import {describeParts,explainParts} from "../../scripts/origins/coverage.mjs"
test("Справка не показывает удалённый эффект и заклинание будущего уровня",()=>{
    const parts=[{name:"Тест",effects:[{key:"legend"},{key:"brave"}],spells:[{at:3,id:"shape-water"}]}]
    const removed=new Set(["legend"])
    assert.deepEqual(explainParts(parts,removed,1),[{status:"combat",limits:[]}])
    const html=describeParts(parts,{removed},3)
    assert.match(html,/Решает мастер/)
    assert.doesNotMatch(html,/сведений о противнике/)
})

import {checkConsumable} from "../../tools/origin-consumables.mjs"
test("Аудит одноразовых заклинаний проверяет конкретный предмет, расход и запрет второго применения",()=>{
    const item={_id:"one",system:{identifier:"magic-missile"},flags:{"rebreya-gen":{origin:{gem:1}}}}
    const action={sourceId:"one",srd:{gem:{}},costs:[{key:"uses:one",cost:1,remaining:1}],executable:true}
    const input={hero:{pools:{"uses:one":1,"uses:two":1},actions:[action]},sheet:{items:[item]}}
    const check=()=>checkConsumable(input,"gem","magic-missile")
    assert.equal(check(),"combat")
    assert.equal(input.hero.pools["uses:one"],1)
    action.consumesSpellSlot=true
    assert.throws(check)
    action.consumesSpellSlot=false
    action.costs[0].key="uses:two"
    assert.throws(check)
    action.costs[0].key="uses:one"
    input.hero.pools["uses:one"]=2
    assert.throws(check)
    action.sourceId="other"
    assert.throws(check)
})
