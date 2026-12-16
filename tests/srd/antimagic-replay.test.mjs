import test from "node:test"
import assert from "node:assert/strict"
import {Worker} from "node:worker_threads"
import {fighter} from "./duel.mjs"
import {arena,attack,warder} from "./antimagic-fixture.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {SeriesController} from "../../scripts/combat/series.mjs"
import {srdRule} from "../../scripts/srd/rules.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"

function worker(url){
    const w=new Worker(new URL("../fixtures/combat-node-worker.mjs",import.meta.url),{workerData:url.href})
    w.on("message",data=>w.onmessage?.({data}))
    w.on("error",e=>w.onerror?.(e))
    return w
}

test("две копии одинакового бойца в независимых снимках не разделяют состояние поля",()=>{
    const original=fighter("same","party",[],{AC:12,activeEffects:[{kind:"effect",acBonus:2,system:{magical:true}}]})
    const before=JSON.stringify(original)
    const left=arena({hero:original.cloneForRun(),x:3}),right=arena({hero:original.cloneForRun(),x:3})
    const read=()=>[original,left.hero,right.hero].map(t=>getArmorClass(t))
    const f=left.field()
    assert.deepEqual(read(),[14,12,14])
    right.field()
    left.remove(f)
    assert.deepEqual(read(),[14,14,12])
    assert.equal(JSON.stringify(original),before)
})

test("пресет с полем меняет попадания по тегу, одна рабочая копия и повтор воспроизводят результат со всеми расходами",async()=>{
    const hero=fighter("hero","party",[],{position:{x:3,y:3},initiativeBonus:0,actions:[attack],
        activeEffects:[{kind:"gift",magical:true,attackBonusFormula:"20",durationRounds:4}]})
    const mage=warder()
    mage.initiativeBonus=30
    mage.AC=27
    const input=JSON.stringify({version:2,scene:arena().state.scene,combatants:[hero,mage],
        options:{seed:"annul",maxRounds:1,showDebugRun:true,useInitiative:false,useTacticalVariance:false}})
    const data=readPreset(input,true)
    const sim=new EncounterSimulator(data)
    const before=JSON.stringify({roster:sim.combatants,scene:sim.scene})
    const ordinary=readPreset(input,true)
    ordinary.combatants[0].activeEffects[0].magical=false
    const control=new EncounterSimulator(ordinary)
    const indices=[0,1,2,3,4,5,6,7]
    const rows=indices.map(i=>sim.runOnce(i))
    const comparison=indices.map(i=>control.runOnce(i))
    for (const r of rows) assert.ok(JSON.stringify(r.enemies[0].actionUses).includes("antimagic-field"))
    assert.ok(rows.some((r,i)=>r.enemies[0].currentHP>comparison[i].enemies[0].currentHP))
    for (const workerCount of [0,1]){
        const series=new SeriesController({simulator:sim,workerFactory:worker,workerCount,chunkSize:2,iterations:indices.length})
        const result=await series.start()
        assert.equal(result.fallback,false)
        assert.deepEqual(result.summary,sim.aggregateResults(rows,indices.length))
        for(const i of [0,3,7])assert.deepEqual(series.replay(i),rows[i])
    }
    assert.equal(JSON.stringify({roster:sim.combatants,scene:sim.scene}),before)
    assert.deepEqual(sim.runOnce(2),rows[2])
})

test("подсказка различает временное подавление магических эффектов и оставшиеся ограничения области",()=>{
    const {missing}=srdRule("antimagic-field")
    assert.match(missing,/магическ[а-яё]*\s+эффект/iu)
    assert.match(missing,/концентрац/iu)
    assert.match(missing,/частичн/iu)
})
