import test from "node:test"
import assert from "node:assert/strict"
import {rebreyaFeats} from "../../scripts/origins/feats.mjs"

test("Current authored feats replace stale pack entries without losing import identity",()=>{
    const docs=rebreyaFeats.filter(f=>f.status!=="legacy")
    assert.equal(docs.length,416)
    assert.equal(new Set(docs.map(f=>f.ix)).size,416)
    assert.equal(rebreyaFeats.filter(f=>f.packId).length,422)
    assert.equal(new Set(rebreyaFeats.map(f=>f.id)).size,427)
    assert.equal(docs.filter(f=>f.status==="deprecated").length,6)
    assert.deepEqual(docs.filter(f=>!f.packId).map(f=>f.ix).sort((a,b)=>a-b),[1308,2904,2907,2910,2913])
    assert.equal(rebreyaFeats.find(f=>f.name==="Светское образование").status,"legacy")
    assert.equal(docs.find(f=>f.ix===2904).section,"cultural")
    assert.ok(docs.some(f=>f.section==="racial" && f.requires?.races?.length))
    assert.ok(docs.some(f=>f.section==="multiclass" && f.requires?.feats?.length))
    assert.ok(docs.some(f=>f.section==="fightingStyle"))
    assert.ok(docs.every(f=>f.id && f.name && f.section && f.status))
})

test("New culture tags, limits and earlier child identifiers come from the author's current document",()=>{
    const get=ix=>rebreyaFeats.find(f=>f.ix===ix)
    assert.deepEqual(get(2904).requires.countries,["Теократия","Понтвания","Гудад"])
    assert.equal(get(71).choices[0].options.length,8)
    assert.equal(get(241).choices[0].options.length,3)
    assert.equal(get(1802).outsideMajorLimit,true)
    assert.equal(get(1356).effects[0].uses,"pb")
    assert.equal(get(1356).effects[0].timing,"before")
    assert.equal(get(671).effects.find(e=>e.key==="initiative").bonus,"pb")
    assert.equal(get(2534).requires.level,6)
    assert.equal(get(2315).requires.level,4)
    assert.equal(get(2087).tier,"minor")
    assert.equal(get(2220).tier,"general")
    assert.equal(get(2258).tier,"major")
})

test("Authored combat formulas use proficiency and legal grants, including class chains",()=>{
    const get=ix=>rebreyaFeats.find(f=>f.ix===ix)
    const effect=(ix,key)=>get(ix).effects.find(e=>e.key===key)
    assert.equal(get(123).walkBonus,5)
    assert.deepEqual(get(1430).choices[0].options.map(o=>o.hpPerLevel??0),[2,1,0])
    assert.deepEqual(get(2026).requires.feats,[2021])
    assert.deepEqual(get(2262).requires.feats,[2250])
    assert.equal(get(2262).requires.level,19)
    assert.equal(get(2087).requires.excludedClass,"cleric")
    assert.equal(effect(927,"absorb").amount,"pb")
    assert.equal(effect(1701,"power-attack").damage,"2pb")
    assert.equal(effect(1453,"power-attack").penalty,"pb")
    assert.equal(effect(2765,"archery").bonus,"half-pb")
    assert.deepEqual(get(2358).naturalAC,{base:13,ability:"dex"})
    assert.deepEqual(get(2835).skills,["ins"])
    assert.equal(get(2621).skillChoice.count,1)
    assert.equal(get(2426).keepRacialAbility,true)
    assert.deepEqual(get(1802).mana,[2,3,5,6,7,9,10,11,13])
    for(const entry of rebreyaFeats){
        for(const index of entry.requires?.feats??[])assert.ok(get(index),entry.id)
        if(entry.section==="cultural")assert.ok(entry.requires.countries.length>0)
    }
})
