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
