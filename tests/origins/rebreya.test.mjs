import test from "node:test"
import assert from "node:assert/strict"
import {rebreyaRaces,rebreyaFeatures} from "../../scripts/origins/rebreya.mjs"

test("World origins are distinct from the 2014 books, all 131 pack grants have an owner",()=>{
    assert.equal(rebreyaRaces.length,34)
    assert.equal(rebreyaRaces.filter(r=>r.mythic).length,7)
    assert.equal(new Set(rebreyaRaces.map(r=>r.packId)).size,34)
    assert.equal(new Set(rebreyaFeatures.map(f=>f.packId)).size,131)
    assert.equal(new Set(rebreyaFeatures.map(f=>f.mainId)).size,131)
    for(const f of rebreyaFeatures) assert.ok(rebreyaRaces.some(r=>r.mainId===f.raceId),f.mainId)
    const g=rebreyaRaces.find(r=>r.name==="Гоблины")
    assert.equal(g.size,"sm")
    assert.equal(g.senses.darkvision,60)
    const fury=g.features.flatMap(f=>f.effects??[]).find(e=>e.key==="fury-small")
    assert.deepEqual([fury.amount,fury.uses,fury.oncePerTurn,fury.recovery],["2pb","pb",true,"lr"])
})

test("The beta text wins when pack advancements are stale or overlapping",()=>{
    const byName=name=>rebreyaRaces.find(r=>r.name===name)
    assert.deepEqual(byName("Полуэльфы").flex,[2,1,1])
    assert.deepEqual(byName("Кобольды").flex,[2])
    assert.equal(byName("Полурослики").size,"sm")
    assert.equal(byName("Големы").speed.walk,25)
    const tar=JSON.stringify(byName("Таргулы"))
    assert.match(tar,/Древний/)
    assert.match(tar,/flight/)
    assert.ok(byName("Гении").racialFeats.includes(2551))
    assert.ok(byName("Леониды").racialFeats.includes(2664))
    assert.equal(byName("Синтеты").inherit,true)
})
