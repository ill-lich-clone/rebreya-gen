import test from "node:test"
import assert from "node:assert/strict"

import {inspectMainPacks} from "../../tools/origin-packs.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"

const make=(row,sourceType,ids)=>({_id:row.packId,name:"Перевод",type:sourceType==="race"?"race":"feat",
    flags:{"rebreya-main":{sourceType,...ids}},system:{}})
function sample(){
    const race=rebreyaRaces.find(r=>r.mainId==="гоблины")
    const feature=race.features.find(f=>f.effects?.some(e=>e.key==="fury-small"))
    const gift=featByHeading.get(779)
    const charged=make(feature,"raceFeature",{raceId:race.mainId,featureId:feature.mainId})
    charged.system.uses={spent:0,max:"@prof"}
    return {
        "rebreya-races":[make(race,"race",{raceId:race.mainId})],
        "rebreya-race-features":[charged],
        "rebreya-feats":[make(gift,"feat",{featId:gift.id})]
    }
}

test("Проверка паков Main сверяет флаги и UUID, расходы, повтор боя и неполный каталог",()=>{
    const data=sample(),before=structuredClone(data)
    const r=inspectMainPacks(data,2)
    assert.deepEqual(data,before)
    assert.deepEqual(r.errors,[])
    assert.equal(r.checked,3)
    assert.equal(r.replayed,3)
    assert.equal(r.spending,1)
    assert.equal(r.missing.length,584)
    assert.deepEqual(r.needsChoice,[featByHeading.get(779).id])
    assert.equal(r.ok,false)
})

test("Несогласованные признаки документа, повтор и неизвестная запись не считаются рабочими",()=>{
    const data=sample()
    data["rebreya-races"].push(data["rebreya-races"][0])
    data["rebreya-feats"][0].flags["rebreya-main"].featId=featByHeading.get(671).id
    data["rebreya-race-features"][0]._id="missingTrait0000"
    const r=inspectMainPacks(data,0)
    assert.equal(r.checked,1)
    assert.equal(r.replayed,0)
    assert.equal(r.errors.length,3)
    assert.ok(r.errors.some(e=>e.issue==="duplicate"))
    assert.ok(r.errors.some(e=>e.issue==="mismatch"))
    assert.ok(r.errors.some(e=>e.issue==="unknown"))
    assert.equal(r.ok,false)
})

test("Ссылка на пак не скрывает пропажу обязательной метки Main при сверке",()=>{
    const data=sample(),item=data["rebreya-feats"][0]
    delete item.flags["rebreya-main"]
    item._stats={compendiumSource:"Compendium.world.rebreya-feats.Item."+item._id}
    const r=inspectMainPacks(data,0)
    assert.equal(r.checked,2)
    assert.deepEqual(r.errors,[{pack:"rebreya-feats",id:item._id,issue:"mismatch"}])
})
