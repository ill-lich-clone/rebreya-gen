import test from "node:test"
import assert from "node:assert/strict"

import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {check} from "../../scripts/srd/checks.mjs"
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

import {inspectOrigins} from "../../scripts/origins/snapshot.mjs"

test("Решения двух черт из choiceConfig читаются с основного Item, родственные записи из архива их не удваивают",()=>{
    const title=feat(71)
    const config=title.flags["rebreya-main"].choiceConfig={type:"multiple",
        selectedValues:["polished-etiquette","aristocratic-charm","historical-references"]}
    const old=feat(71)
    old.id="child"
    old.flags["rebreya-main"].featId="aristokratichnost-aristocratic-charm"
    const armor=feat(241)
    armor.flags["rebreya-main"].choiceConfig={type:"single",selectedValue:"med"}
    const items=[title,armor,old]
    const hero=replay(equipped(items).actor)
    assert.equal(originRules(hero,"aristocratic-charm").length,1)
    assert.ok(originRule(hero,"etiquette"))
    assert.ok(originRule(hero,"social-history"))
    assert.equal(inspectOrigins({},items,9).rows.find(r=>r.root.ix===241).parts[1].id,"znatok-dospehov-med")
    config.selectedValues=["aristocratic-charm","aristocratic-charm","wrong"]
    assert.equal(originRules(equipped(items).actor,"aristocratic-charm").length,0)
    assert.ok(!originRule(equipped([old]).actor,"aristocratic-charm"))
})

test("Указанный отдельным предметом вариант важнее оставшегося в родителе старого ответа",()=>{
    const root=race("кирисан").features[0],options=root.choices[0].options
    for(const extra of [0,1]){
        const parent=feature(root,{path:options[extra].id})
        const child=feature(options[0])
        for(const items of [[child,parent],[parent,child]]){
            const f=replay(equipped([species("кирисан"),...items]).actor)
            assert.deepEqual(originRules(f,"revelation").map(r=>r.mode),["shroud"])
        }
    }
    assert.equal(originRule(equipped([species("кирисан"),feature(root,{path:options[2].id})]).actor,"revelation")?.mode,options[2].effects[0].mode)
})

test("Ручной лист нефилима с «Меньшим из зол» использует усиления и предел аспектов на этом уровне",()=>{
    const n=feature(race("нефилимы").features[0],{"Крылья":"demon","Глаза":"true-sight","Руки":"healing-hands"})
    const gift=feat(2702)
    for(const items of [[n,gift],[gift,n]]){
        const apply=l=>replay(equipped([species("нефилимы"),...items],l).actor)
        assert.equal(originRule(apply(6),"true-sight").range,30)
        assert.ok(!originRule(apply(6),"healing-hands"))
        assert.equal(originRule(apply(17),"healing-hands").amount,"level")
        assert.equal(originRule(apply(5),"true-sight").range,10)
    }
    gift.disabled=true
    assert.equal(originRule(equipped([species("нефилимы"),n,gift]).actor,"true-sight").range,10)
})

test("Особенности внутри общего документа Main не пропадают и не раздаются листу без этого источника",()=>{
    const centaur=race("кентавры")
    const hooves=equipped([species(centaur.mainId),feature(centaur.features[0])]).actor
    assert.equal(originRule(replay(hooves),"natural-attack")?.die,6)
    assert.ok(!originRule(equipped([species(centaur.mainId)]).actor,"natural-attack"))
    const leon=feature(race("леониды").features[0])
    const imported=()=>replay(equipped([species("леониды"),leon]).actor)
    assert.ok(!originRule(imported(),"daunting-roar"))
    spend(leon,"195g26o1xh4o6j00",2)
    assert.equal(left(imported(),"daunting-roar"),2)
    const a=imported()
    const moves=a.actions.filter(x=>x.srd?.originKey==="daunting-roar")
    assert.deepEqual(moves.map(x=>x.srd.originVariant).sort(),["attack","bonus"])
    assert.ok(moves.every(x=>x.costs[0].key===originRule(a,"daunting-roar").resource))
    const horns=feature(race("минотавры").features[1])
    const minotaur=l=>replay(equipped([species("минотавры"),horns],l).actor)
    assert.ok(!originRule(minotaur(2),"demon-form"))
    assert.equal(left(minotaur(3),"demon-form"),1)
})

test("Гибрид с самодельной расой сохраняет особенности по точной метке, без остальных свойств родителя",()=>{
    const goblin=race("гоблины").features.find(x=>x.effects?.some(e=>e.key==="fury-small"))
    const custom={type:"race",name:"Гибрид",id:"custom",system:{}}
    const valid=equipped([custom,feature(goblin)]).actor
    assert.ok(originRule(valid,"fury-small"))
    assert.deepEqual(Object.keys(replay(valid).srd.origins.rules),["fury-small"])
    for(const bad of [species("люди"),species("unknown"),species("дампир")])
        assert.ok(!originRule(equipped([bad,feature(goblin)]).actor,"fury-small"))
    const wrong=feature(goblin)
    wrong.flags["rebreya-main"].raceId="орки"
    assert.ok(!originRule(equipped([custom,wrong]).actor,"fury-small"))
})

test("Настройка племени в Main определяет особенности и Наследие независимо от порядка предметов",()=>{
    const name="полувеликаны"
    for(const tribe of ["hill","stone","frost","fire","cloud","storm","unknown"]){
        const item=feature(race(name).features[2])
        item.flags["rebreya-main"].raceAutomation={giantTribe:tribe}
        const a=equipped([feat(2670),species(name),item]).actor
        assert.equal(originRule(a,"giant-legacy")?.tribe,tribe==="unknown"?undefined:tribe,tribe)
        assert.equal(originRule(a,"contact-damage")?.formula,tribe==="storm"?"1d4":undefined)
        if(tribe==="cloud")assert.equal(originRule(a,"flat-skill").bonus,2)
        if(tribe==="hill")assert.deepEqual(originRule(a,"skill-advantage").skills,["sur"])
        assert.ok(replay(a))
    }
})

test("Облачный великан имеет +2 к Обману и Убеждению на исходном и подготовленном листе ровно один раз",()=>{
    const name="полувеликаны"
    const item=feature(race(name).features[2])
    item.flags["rebreya-main"].raceAutomation={giantTribe:"cloud"}
    item.effects=["dec","per"].map(key=>({transfer:true,disabled:false,
        flags:{"rebreya-main":{giantTribe:{managed:true,tribe:"cloud"}}},
        changes:[{key:"system.skills."+key+".bonuses.check",value:"2"}]}))
    const ctx=equipped([species(name),item])
    const total=(actor,skill)=>check({...ctx,actor},actor,"cha",1,{skill})
    for(const skill of ["dec","per"])assert.equal(total(ctx.actor,skill),13)
    ctx.doc._source={}
    ctx.doc.system.skills={dec:{total:7,bonus:3,roll:{bonus:"1 + 2"}},per:{total:0,bonus:0,roll:{bonus:""}}}
    const prepared=FoundryActorAdapter.fromActor(ctx.doc,{team:"party"})
    assert.equal(total(prepared,"dec"),18)
    assert.equal(total(prepared,"per"),13)
    item.effects[0].disabled=true
    const disabled=FoundryActorAdapter.fromActor(ctx.doc,{team:"party"})
    assert.equal(total(disabled,"dec"),20)
})

test("Общие заряды разных специализаций Main вычитаются раздельно, зеркала Item и Activity считаются один раз",()=>{
    const a=spend(feat(839,{element:"fire"}),"84b76bd1ddb8c11e",1)
    const b=spend(feat(839,{element:"cold"}),"06502c2bd366fa18",2)
    b.id+="b"
    b.system.uses={max:4,spent:2}
    for(const items of [[a,b],[b,a]]){
        const {actor}=equipped(items)
        assert.equal(left(actor,"element-master"),1)
        assert.equal(left(replay(actor),"element-master"),1)
    }
})
