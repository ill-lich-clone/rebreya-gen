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
