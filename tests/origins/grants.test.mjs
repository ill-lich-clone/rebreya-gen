import test from "node:test"
import assert from "node:assert/strict"

import {applyGrants} from "../../scripts/origins/grants.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"

function grants(ix,{trained=[],tools=[],choices={}}={}){
    const skills=Object.fromEntries(["ani","per","dec","arc","ste"].map(id=>[id,{value:trained.includes(id)?1:0}]))
    const bag=Object.fromEntries(tools.map(k=>[k,{value:1}]))
    const traits={languages:{value:["common"]},weaponProf:{value:[]}}
    const picks={},notes=new Set()
    const pick=(path,label,pool)=>{
        const key=path.slice(4)
        picks[key]=pool.map(o=>o.id)
        const id=choices[key]??pool[0].id
        assert.ok(picks[key].includes(id),label+" · "+id)
        return id
    }
    const actor={system:{skills,traits,tools:bag}}
    applyGrants({actor,pick,origin:{notes},level:12,skillLabels:{}},featByHeading.get(ix),"row")
    for(const key of Object.keys(choices))assert.ok(picks[key],"нет вопроса "+key)
    return {skills,tools:bag,traits,picks,notes}
}

test("Водитель владеет воздушным транспортом и повышает только уже известный Уход за животными",()=>{
    const first=grants(134,{choices:{"vehicle-0":"air"}})
    assert.equal(first.tools.air.value,1)
    assert.equal(first.skills.ani.value,1)
    const second=grants(134,{trained:["ani"]})
    assert.equal(second.skills.ani.value,2)
    assert.equal(second.skills.per.value,0)
})
test("Друг для всех даёт владения и повышает одно, только когда уже были оба",()=>{
    for(const trained of [[],["per"],["dec"]]){
        const {skills}=grants(2369,{trained})
        assert.deepEqual([skills.per.value,skills.dec.value,skills.ani.value],[1,1,0])
    }
    const both=grants(2369,{trained:["per","dec"],choices:{"upgrade-0":"dec"}})
    assert.deepEqual([both.skills.per.value,both.skills.dec.value,both.skills.ani.value],[1,2,0])
})
test("Механизатор, Иллюзия жизни и Одарённый выдают инструменты нужной категории и ранга",()=>{
    assert.equal(grants(2404).tools.tinker.value,1)
    assert.equal(grants(2404,{tools:["tinker"]}).tools.tinker.value,2)
    const {tools,traits}=grants(2534,{choices:{"tool-0":"viol"}})
    assert.equal(tools.painter.value,2)
    assert.equal(tools.calligrapher.value,1)
    assert.equal(tools.viol.value,1)
    assert.equal(new Set(traits.languages.value).size,3)
    const a=grants(428,{choices:{"tool-0":"smith","music-0":"lute"}})
    assert.equal(a.tools.smith.value,1)
    assert.equal(a.tools.lute.value,1)
    assert.equal(a.traits.languages.value.length,2)
    assert.ok(!a.picks["tool-0"].includes("lute"))
    assert.ok(!a.picks["music-0"].includes("smith"))
})
test("Эксперт в навыке разрешает один известный инструмент или навык, выбор ограничен владениями",()=>{
    const {skills,tools,picks}=grants(618,{trained:["arc"],tools:["thief"],choices:{"expert-0":"tool:thief"}})
    assert.equal(tools.thief.value,2)
    assert.deepEqual(picks["expert-0"].sort(),["arc","tool:thief"])
    assert.equal(skills.arc.value,1)
    assert.equal(grants(618,{trained:["ste"]}).skills.ste.value,2)
})
test("Контроль гнева позволяет смешивать три владения, включая все три языка, без повторов",()=>{
    const a=grants(2632,{choices:{"training-0":"skill:ste","training-1":"tool:cook","training-2":"language:orc"}})
    assert.equal(a.skills.ste.value,1)
    assert.equal(a.tools.cook.value,1)
    assert.deepEqual(a.traits.languages.value,["common","orc"])
    assert.ok(!a.picks["training-1"].includes("skill:ste"))
    assert.ok(!a.picks["training-2"].includes("tool:cook"))
    const b=grants(2632,{choices:{"training-0":"language:goblin","training-1":"language:orc","training-2":"language:abyssal"}})
    assert.equal(b.traits.languages.value.length,4)
})
test("Первобытные знания дают чтение друидского, не полноценное владение речью",()=>{
    const {traits}=grants(2055)
    assert.match(traits.languages.custom,/Друидский.*понимание/)
    assert.ok(!traits.languages.value.includes("druidic"))
})

import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {weapon,feat,equipped} from "./equipment.mjs"

test("Все 15 культурных наборов используют базовые ключи Main. Способность учитывается на готовом листе ровно один раз",()=>{
    const extras=new Map([[2778,"estok"],[2781,"boevaya-kosa"],[2787,"sablya kompozitnyy-luk"],
        [2790,"luk-vsadnika"],[2796,"sablya"],[2799,"kompozitnyy-luk"],[2805,"kinzhal-na-tsepi mnogozaryadnyy-arbalet"],
        [2811,"estok kompozitnyy-luk"],[2814,"luk-vsadnika"],[2817,"kostyanoy-topor"],[2820,"dlinnaya-bulava tsepnoy-serp"]])
    for(let ix=2778;ix<=2820;ix+=3){
        const row=featByHeading.get(ix)
        assert.equal(new Set(row.weapons).size,5)
        if(extras.has(ix))for(const key of extras.get(ix).split(" "))assert.ok(row.weapons.includes(key),ix+" · "+key)
    }
    const d=equipped([weapon("estok","1d8",[],{proficient:null})]).doc
    d.system.traits={weaponProf:{value:[]}}
    const hit=()=>Adapter.fromActor(d,{team:"party"}).actions.find(a=>a.sourceId==="estok").attackBonus
    const plain=hit()
    d.items.push(feat(2778))
    assert.equal(hit(),plain+4)
    d.system.traits.weaponProf.value=["estok"]
    assert.equal(hit(),plain+4)
    d.items[0].system.proficient=0
    assert.equal(hit(),plain)
})
test("У хобгоблина VGM оба вида владения воинские. Свободный выбор простого оружия ему не подменяет дар",()=>{
    const hob=dndsuRaces.find(d=>d.id==="dndsu-168")
    const system={skills:{},traits:{armorProf:{value:[]},languages:{value:[]},weaponProf:{value:[]}}}
    const pools=[]
    applyGrants({actor:{system},origin:{notes:new Set()},pick(_id,_label,options){
        pools.push(options.map(o=>o.id));return options[0].id
    }},hob,"hob")
    assert.equal(pools.length,2)
    for(const p of pools)assert.ok(p.includes("rapier") && !p.includes("club") && !p.includes("estok"))
    assert.equal(new Set(system.traits.weaponProf.value).size,2)
})
test("Владение взрывчаткой на листе не даёт случайного владения обычным оружием",()=>{
    const row=featByHeading.get(223)
    assert.deepEqual(row.choices?.[0]?.options.map(o=>o.id),["hand","placed"])
    for(const o of row.choices[0].options){
        const system={skills:{},traits:{languages:{value:[]},weaponProf:{value:[]}}}
        for(const p of [row,o])applyGrants({actor:{system},origin:{notes:new Set()}},p,"row")
        assert.deepEqual(system.traits.weaponProf.value,[])
        assert.match(system.traits.weaponProf.custom,/взрывчатка/)
    }
})
test("Посвящение в огнестрел использует все разные базовые типы из пака Ребреи",()=>{
    const rows=featByHeading.get(2300).choices.find(c=>c.id==="gunTraining").options
    assert.equal(new Set(rows.map(r=>r.id)).size,28)
    assert.ok(rows.some(r=>r.id==="karabin" && r.weapons.length===1 && r.weapons[0]===r.id))
})

test("Адаптер не дублирует БМ при совпадении класса, эффекта Main и самой черты, сохраняет ручное значение",()=>{
    const row=weapon("lance","1d10",[],{proficient:null,activities:{
        main:{_id:"main",type:"attack",activation:{type:"action"},attack:{ability:"str",type:{classification:"weapon",value:"melee"}},
            damage:{parts:[{number:1,denomination:10,types:["piercing"]}]}}}})
    const doc=equipped([row]).doc
    doc.system.traits={weaponProf:{value:[]}}
    const bonus=()=>Adapter.fromActor(doc,{team:"party"}).actions.find(a=>a.sourceId==="lance").attackBonus
    assert.equal(bonus(),3)
    doc.items.push(feat(2799))
    assert.equal(bonus(),7)
    doc.system.traits.weaponProf.value=["mar","lance"]
    assert.equal(bonus(),7)
    row.system.prof={term:"8"}
    assert.equal(bonus(),11)
    row.system.activities.main.attack.flat=true
    row.system.activities.main.attack.bonus="5"
    assert.equal(bonus(),5)
})
