import test from "node:test"
import assert from "node:assert/strict"

import {feat,weapon,equipped} from "./equipment.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {trainedSneak} from "../../scripts/origins/training.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const save=entry=>readPreset(JSON.stringify({combatants:[entry]}),true).combatants[0]
const race=id=>({id:"race",type:"race",name:"Актёр",system:{},flags:{"rebreya-main":{sourceType:"race",raceId:id}}})
const bad=actor=>assert.throws(()=>save(actor),/Некорректные данные/)

test("По Плутовской подготовке важен уровень получения. Main не должен молча прибавлять скрытый урон с первого уровня",()=>{
    for(const [level,expected] of [[4,5],[8,4],[16,2],[20,1],[undefined,1]]){
        const f=feat(2267)
        f.flags["rebreya-main"].level=level
        const a=equipped([weapon(),f],20).actor
        assert.equal(trainedSneak(a,0),expected,level)
        assert.equal(trainedSneak(save(a),0),expected)
        if(!level)assert.ok(a.warnings.some(w=>/уровень получения/i.test(w)))
    }
    const f=feat(2267)
    f.flags.dnd5e={advancementOrigin:"class1.improvement"}
    const doc=equipped([weapon(),f],20).doc
    doc.items.find(i=>i.id==="class1").system.advancement={improvement:{type:"AbilityScoreImprovement",level:16}}
    const a=Adapter.fromActor(doc,{team:"party"})
    assert.equal(trainedSneak(a,0),2)
})
test("Гибрид из отдельной подтверждённой способности пака сохраняет выбранную стихию, без выдачи соседних даров",()=>{
    const parent=rebreyaRaces.find(x=>x.mainId==="гении")
    const f={id:"water",type:"feat",name:"Дар",system:{},flags:{"rebreya-main":{
        sourceType:"raceFeature",raceId:parent.mainId,featureId:parent.features[0].mainId,choices:{element:"water"}}}}
    const a=equipped([weapon(),f]).actor
    assert.equal(a.srd.origins.id,"main")
    assert.deepEqual(Object.keys(a.srd.origins.rules).sort(),["absorb","hinder"])
    assert.deepEqual(save(a).srd.origins,a.srd.origins)
})
test("Пресет сохраняет только допустимую расовую черту и возраст владения в границах реального уровня",()=>{
    const hero=()=>save(equipped([weapon(),race("гоблины"),feat(2501)],8).actor)
    const a=hero()
    a.srd.origins.id=rebreyaRaces.find(x=>x.mainId==="люди").id
    bad(a)
    const b=hero()
    b.srd.origins.rules.improvise[0].taken=9
    bad(b)
    const c=hero()
    c.srd.origins.rules.improvise.push({...c.srd.origins.rules.improvise[0],owner:"duplicate"})
    bad(c)
    const d=save(equipped([weapon(),feat(163,{meal:"self"})],4).actor)
    d.level=3
    bad(d)
    const e=save(equipped([weapon(),feat(2267)],10).actor)
    e.srd.origins.rules["sneak-attack"][0].taken=1
    bad(e)
})
