import test from "node:test"
import assert from "node:assert/strict"

import {feat,equipped} from "./equipment.mjs"
import {originRule,originRules,expend,charged} from "../../scripts/origins/rules.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const race=k=>rebreyaRaces.find(r=>r.mainId===k)
const species=k=>({type:"race",id:"race",flags:{"rebreya-main":{sourceType:"race",raceId:k}},system:{}})
const feature=(row,choices)=>({type:"feat",id:row.packId,name:"Особенность",system:{},
    flags:{"rebreya-main":{sourceType:"raceFeature",featureId:row.mainId,raceId:row.raceId,choices}}})
function spend(item,activity,spent,max="@prof"){
    const flag=item.flags["rebreya-main"].sourceType==="feat"?true:"race-feature-activity"
    const acts=item.system.activities??={}
    acts[activity]={_id:activity,type:"utility",uses:{spent,max},
        consumption:{targets:[{type:"activityUses",value:"1"}]},flags:{"rebreya-main":{automation:flag}}}
    return item
}
const left=(actor,key)=>actor.pools[originRule(actor,key)?.resource]
const replay=actor=>readPreset(JSON.stringify({version:2,combatants:[actor]}),true).combatants[0]

test("Расход Main на уровне действия не возвращается при импорте, повторе или клонировании",()=>{
    const item=spend(feature(race("орки").features[1]),"15dhru5d4rxhm000",2)
    spend(item,"wu6g3s14r3yt0000",1)
    spend(item,"extra",1)
    delete item.system.activities.extra.flags
    const copy=structuredClone(item)
    const {actor}=equipped([species("орки"),item])
    assert.equal(left(actor,"adrenaline"),1)
    const clone=actor.cloneForRun(0)
    assert.ok(expend(clone,originRule(clone,"adrenaline")))
    assert.ok(!charged(clone,originRule(clone,"adrenaline")))
    assert.equal(left(replay(actor),"adrenaline"),1)
    assert.equal(left(equipped([species("орки"),item]).actor,"adrenaline"),1)
    assert.deepEqual(item,copy)
})

test("Синхронные счётчики предмета и действия Main учитывают одну и ту же трату один раз",()=>{
    const item=spend(feature(race("гоблины").features[0]),"rgslt42zt9130000",3)
    item.system.uses={max:4,spent:1,value:3}
    const acts=item.system.activities
    item.system.activities=new Map(Object.entries(acts))
    const load=()=>left(equipped([item]).actor,"fury-small")
    assert.equal(load(),1)
    item.system.uses={max:4,spent:3,value:1}
    assert.equal(load(),1)
    acts.rgslt42zt9130000.uses={max:4,value:0}
    assert.equal(load(),0)
})

test("Две силы дара и две силы лозы имеют независимые счётчики Main",()=>{
    const gift=spend(feat(779,{color:"fire"}),"19c89a1241066b4e",1,"1")
    spend(gift,"09ef6b6c13202f4e",2)
    const vine=spend(feat(1889),"7a751b7b9e5af04e",3)
    const {actor}=equipped([gift,vine])
    assert.equal(left(actor,"chromatic-reaction"),2)
    assert.equal(left(actor,"chromatic-infusion"),0)
    assert.equal(left(actor,"infection-control"),1)
    assert.equal(left(actor,"vine-precision"),1)
})

test("Формула из документа и общее число очков учитывают расход в старом паке и в старшей черте",()=>{
    const luck=spend(feat(1356),"edd05cce4e8633c2",2,"3")
    const ki=spend(feat(2190),"b43de285855dfb25",1,2)
    const up=spend(feat(2200),"d24e26293c20b5ef",2,4)
    const magic=spend(feat(2293),"24d553c865c54b7e",3,4)
    const {actor}=equipped([luck,ki,up,feat(2288),magic])
    assert.equal(left(actor,"luck-points"),2)
    assert.equal(left(actor,"ki"),1)
    assert.equal(left(actor,"metamagic"),1)
})

test("У полководца исцеление и помощь при провале тратятся отдельно от инициативы",()=>{
    const item=spend(feat(1377,{orders:"tactics"}),"eaf708492e17beb6",1)
    const load=()=>{const {actor}=equipped([item])
        return Object.fromEntries(originRules(actor,"field-command").map(r=>[r.mode,actor.pools[r.resource]]))}
    assert.deepEqual(load(),{word:0,initiative:1,cry:1})
    spend(item,"830657430e908555",1)
    assert.deepEqual(load(),{word:0,initiative:1,cry:0})
})

test("Кирисан и пепельный берут расход у основной особенности даже при обратном порядке в листе",()=>{
    const path=race("кирисан").features[0]
    const gift=spend(feature(path),"7od0191ej35e2000",2)
    const option=feature(path.choices[0].options[1])
    const apply=l=>equipped([species("кирисан"),option,gift],l).actor
    assert.equal(left(apply(9),"revelation"),2)
    assert.ok(!originRule(apply(1),"revelation"))
    const [,base,...ash]=race("пепельные").features
    const parent=feature(base)
    parent.system.uses={spent:6,max:"2 * @prof"}
    const {actor}=equipped([species("пепельные"),...ash.map(t=>feature(t)),parent])
    assert.deepEqual(["ash-shield","ash-blind","ash-sense"].map(k=>left(actor,k)),[2,2,2])
})

test("Аспекты нефилима на одном Item имеют независимый расход",()=>{
    const item=spend(feature(race("нефилимы").features[0],{"Руки":"healing-hands","Глаза":"true-sight"}),
        "1wotgvc1dvr89n00",1,1)
    const {actor}=equipped([species("нефилимы"),item])
    assert.equal(left(replay(actor),"healing-hands"),0)
    assert.equal(left(actor,"true-sight"),1)
})
