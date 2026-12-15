import test from "node:test"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

import {chooseOrigin} from "../../scripts/origins/selection.mjs"
import {chooseFeats,eligibleFeat,minorSlots} from "../../scripts/origins/eligibility.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {dndsuRaces} from "../../scripts/origins/dndsu.mjs"
import {featByHeading as feats} from "../../scripts/origins/feats.mjs"

const race = id => rebreyaRaces.find(r=>r.mainId===id)
const full = {str:15,dex:14,con:13,int:12,wis:10,cha:8}
const id = ix => feats.get(ix).id
function make(r,answers={},level=9,classId="fighter"){
    const official = r.startsWith("dndsu-")
    const input={originSource:official?"dndsu":"rebreya",race:official?r:race(r).id,...answers}
    const pools = {}, selected = {}
    function pick(key,label,pool,preferred) {
        const options=pool.map(o=>o.id)
        assert.ok(options.length && !pools[key],key+" "+label)
        assert.equal(new Set(options).size,options.length,key)
        pools[key]=options
        return selected[key]=[input[key],preferred,...options].find(x=>options.includes(x))
    }
    const origin=chooseOrigin({pick,level,classId,defaultRace:"elf",races:[{id:"elf"}],scores:full})
    const state={classId,abilities:{...full},level,feats:[],skills:{},armor:[],race:origin.race?.mainId}
    return {pick,level,origin,selected,pools,state}
}
test("source and book scope, replaced ancestry, level gates and distinct Simic choices",()=>{
    const change=make("dndsu-166",{"dndsu-166-variant":"dankwood"})
    assert.deepEqual(change.origin.asi,{dex:2,wis:1})
    assert.ok(!change.origin.parts.some(p=>p.id==="fury-small"))
    const old=make("dndsu-166",{...change.selected,originSource:"srd"})
    assert.deepEqual(old.selected,{originSource:"srd",race:"elf"})
    const a={"dndsu-164-enhance":"climb","dndsu-164-next":"climb"}
    const low=make("dndsu-164",a,4),high=make("dndsu-164",a,5)
    assert.ok(!low.pools["dndsu-164-next"])
    assert.ok(!high.pools["dndsu-164-next"].includes("climb"))
    assert.equal(high.origin.speed.climb,30)
})
test("each catalog row resolves with a unique answer path and legal flexible scores",()=>{
    for(const row of [...dndsuRaces,...rebreyaRaces]){
        const {origin}=make(row.mainId??row.id,{mythic:"yes"},20,row.classes?.[0])
        assert.equal(origin.id,row.id)
        assert.equal(origin.parts[0].id,row.id)
        assert.ok(origin.size && origin.speed.walk>0,row.name)
        assert.ok(Object.values(origin.asi).length,row.name)
        assert.ok(Object.values(origin.asi).every(Number.isInteger),row.name)
    }
    const half=make("dndsu-84")
    assert.deepEqual(half.origin.asi,{cha:2,str:1,dex:1})
    assert.ok(!half.pools["dndsu-84-asi-1"].includes("str"))
    const custom=make("dndsu-223",{"dndsu-223-gift":"alert"})
    assert.ok(custom.origin.parts.some(p=>p.id==="alert"))
    assert.equal(make("дварфы").origin.asi.str,2)
})
test("mythic opt-in and class restrictions, synthetic heritage only inherits scores and languages",()=>{
    const neph=race("нефилимы")
    assert.ok(neph.racialFeats.includes(2702))
    assert.notEqual(make("нефилимы").origin.id,neph.id)
    assert.notEqual(make("нефилимы",{mythic:"yes"},5,"ranger").origin.id,neph.id)
    const data=make("синтеты",{"ancestry":race("дварфы").id,"ancestry-scores":"inherit"})
    assert.ok(data.origin.languages.includes("dwarvish"))
    assert.equal(data.origin.asi.con,2)
    assert.ok(!data.origin.parts.some(p=>p.effects?.some(e=>e.key==="dwarven-resilience")))
})
test("two cultural choices, local country, restricted repeat and stale picks",()=>{
    const settings={country:"Майтен","culture-1":id(2840),"culture-2":id(2840)}
    const ctx=make("гоблины",settings)
    chooseFeats(ctx,1,"start")
    assert.deepEqual(ctx.state.feats.map(f=>f.ix),[2840,2840])
    const other=make("гоблины",{...settings,country:"Гудад"})
    chooseFeats(other,1,"start")
    assert.equal(other.state.feats.length,2)
    assert.ok(other.state.feats.every(f=>feats.get(f.ix).requires.countries.includes("Гудад")))
    assert.ok(!other.pools["culture-1"].includes(id(2840)))
    assert.ok(!other.pools["culture-2"].includes(other.selected["culture-1"]))
})
test("one minor may pay for a racial feat from level six. ASI purchases the full effect",()=>{
    assert.deepEqual(minorSlots(5),[3])
    assert.deepEqual(minorSlots(20),[3,6,9,12,15,18])
    const ctx=make("гоблины",{"minor-3":id(2493),"minor-6":id(2493),"minor-9":id(2501),"improvement-8":id(2501)})
    chooseFeats(ctx,3,"minor")
    assert.ok(!ctx.pools["minor-3"].includes(id(2493)))
    chooseFeats(ctx,6,"minor")
    const f=ctx.state.feats.find(f=>f.ix===2493)
    assert.equal(f.increase,0)
    assert.ok(["dex","int","wis"].includes(f.ability))
    assert.equal(ctx.state.abilities[f.ability],full[f.ability])
    chooseFeats(ctx,9,"minor")
    assert.ok(!ctx.pools["minor-9"].includes(id(2501)))
    assert.equal(chooseFeats(ctx,8,"asi"),true)
    const purchased=ctx.state.feats.find(f=>f.ix===2501)
    assert.equal(ctx.state.abilities[purchased.ability],full[purchased.ability]+1)
    const changed=make("дварфы",{...ctx.selected,race:race("дварфы").id})
    assert.equal(changed.state.race,"дварфы")
    chooseFeats(changed,6,"minor")
    assert.ok(!changed.state.feats.some(f=>f.ix===2493))
})
test("prerequisites inspect actual level, training, caster class, prior choices, limits and exclusivity",()=>{
    const base=make("гоблины").state
    const ok=(ix,fields={})=>eligibleFeat(feats.get(ix),{...base,...fields})
    assert.ok(!eligibleFeat({status:"legacy"},base))
    assert.ok(!ok(1984))
    assert.ok(ok(1984,{abilities:{cha:13}}))
    assert.ok(!ok(2087,{classId:"cleric",abilities:{wis:18}}))
    assert.ok(!ok(1989,{level:7,feats:[{ix:1984}]}))
    assert.ok(ok(1989,{level:8,feats:[{ix:1984}]}))
    assert.ok(!ok(485,{feats:[{ix:519}],skillBonus:{acr:7}}))
    assert.ok(ok(485,{feats:[{ix:519}],skillBonus:{ath:8}}))
    assert.ok(ok(986,{classId:"wizard",background:"gold-knight"}))
    assert.ok(!ok(986,{classId:"wizard"}))
    assert.ok(!ok(963,{feats:[{ix:64},{ix:1242}]}))
    assert.ok(!ok(1817,{feats:[{ix:986},{ix:1824}]}))
    assert.ok(!ok(1817,{level:4,feats:[{ix:986}],majorCount:2}))
    assert.ok(ok(1802,{majorCount:4,spellcasting:true}))
    assert.ok(!ok(218))
    assert.ok(!ok(2300))
    assert.ok(!ok(36,{feats:[{ix:36}]}))
    assert.ok(!ok(71))
})

test("Expert Fighter follows any one of the four prior classes, never grants an early extra attack",()=>{
    for(const ix of [2004,2021,2230,2065]){
        const st={level:5,feats:[{ix}]}
        assert.ok(eligibleFeat(feats.get(1911),st),"prerequisite "+ix)
        assert.ok(!eligibleFeat(feats.get(1911),{...st,level:4}))
    }
    assert.ok(!eligibleFeat(feats.get(1911),{level:10,feats:[{ix:1984}]}))
})
test("own class exclusion follows the actual class tags and preserves untagged exceptions",()=>{
    const s={level:9,classId:"fighter",abilities:full,feats:[]}
    assert.ok(eligibleFeat(feats.get(2021),s))
    assert.ok(!eligibleFeat(feats.get(2087),{...s,abilities:{wis:15},classes:["cleric"]}))
    assert.ok(!eligibleFeat(feats.get(2230),{...s,classId:"paladin",abilities:{str:18,cha:18}}))
})
test("background ability exception, racial exception, armor order and no duplicate repeat benefits",()=>{
    const ctx=make("орки",{"background-feat":id(663),"minor-3":id(241),"minor-6":id(2426),
        "improvement-4":id(839),"improvement-8":id(839)})
    ctx.state.armor=["lgt"]
    chooseFeats(ctx,1,"start")
    assert.equal(ctx.state.feats.find(f=>f.ix===663)?.increase,0)
    chooseFeats(ctx,3,"minor")
    assert.equal(ctx.state.armor.at(-1),"med")
    chooseFeats(ctx,4,"asi")
    chooseFeats(ctx,6,"minor")
    const orc=ctx.state.feats.find(f=>f.ix===2426)
    assert.equal(orc.increase,1)
    assert.ok(["wis","int"].includes(orc.penalty))
    chooseFeats(ctx,8,"asi")
    const damage=ctx.state.feats.filter(f=>f.ix===839).map(f=>f.decisions.element)
    assert.equal(new Set(damage).size,2)
})
test("first Expanded Source alone raises a score, no major limit is charged",()=>{
    const ctx=make("гоблины",{"improvement-4":id(1802),"improvement-8":id(1802)})
    ctx.state.spellcasting=true
    ctx.state.majorCount=3
    chooseFeats(ctx,4,"asi")
    chooseFeats(ctx,8,"asi")
    assert.deepEqual(ctx.state.feats.map(f=>f.increase),[1,0])
    assert.equal(ctx.state.majorCount,3)
})
test("two races with the same name keep source-local stats and decisions in every legal branch",()=>{
    for(const r of [...dndsuRaces,...rebreyaRaces]){
        const input={mythic:"yes"}
        const seen=new Set()
        function visit(values){
            const {pools,selected,origin}=make(r.mainId??r.id,values,20,r.classes?.[0])
            assert.equal(origin.id,r.id)
            for(const [key,answers] of Object.entries(pools)){
                if(["originSource","mythic","race","ancestry","ancestry-scores"].includes(key) || key.includes("-asi-") || seen.has(key))continue
                seen.add(key)
                for(const answer of answers)if(answer!==selected[key])visit({...values,[key]:answer})
            }
        }
        visit(input)
    }
})

test("Анатомия выбирает два разных типа, новое взятие исключает оба предыдущих",()=>{
    const input={"improvement-4":id(1286),"improvement-8":id(1286)}
    const ctx=make("гоблины",input)
    ctx.state.abilities.int=16
    ctx.state.feats.push({ix:337})
    chooseFeats(ctx,4,"asi")
    chooseFeats(ctx,8,"asi")
    const studied=ctx.state.feats.filter(t=>t.ix===1286).map(t=>t.parts.flatMap(p=>p.effects??[])
        .filter(e=>e.key==="anatomy").map(e=>e.kind))
    assert.deepEqual(studied.map(x=>x.length),[2,2])
    assert.equal(new Set(studied.flat()).size,4)
    assert.equal(feats.get(1286).limit,5)
})
test("Девять разных стихий используют один запас критической специализации",()=>{
    const f=feats.get(839),options=f.choices[0].options
    assert.equal(options.length,9)
    assert.equal(f.limit,9)
    const selected=options.map(p=>p.effects[0])
    assert.equal(new Set(selected.map(e=>e.damage)).size,9)
    assert.ok(selected.every(e=>e.pool==="element-master" && e.uses==="pb" && e.recovery==="lr"))
})

test("Титул и звание дают два разных дара с добровольным расширением. Смена цены и повторы криминала не дублируют дары",()=>{
    const f=ix=>"background-feat-"+id(ix)+"-"
    const prefix=f(71)
    const c=make("гоблины",{gmFeats:"yes","background-feat":id(71),[prefix+"benefits"]:"aristokratichnost-secular-education",
        [prefix+"benefit2"]:"aristokratichnost-secular-education",[prefix+"benefit3"]:"aristokratichnost-historical-references"})
    chooseFeats(c,1,"start")
    const parts=c.state.feats.find(x=>x.ix===71).parts
    assert.equal(parts.filter(x=>x.id.startsWith(id(71)+"-")).length,3)
    assert.equal(parts[1].languageChoice,1)
    assert.equal(parts[1].toolChoice,1)
    assert.equal(parts[1].instrumentChoice,1)
    assert.ok(!parts[1].skills)
    const k=make("гоблины",{gmFeats:"yes","background-feat":id(388),"minor-3":id(455),"improvement-4":id(455),"minor-6":id(455),"minor-9":id(455)})
    chooseFeats(k,1,"start")
    assert.equal(k.state.feats.find(x=>x.ix===388).parts.length,3)
    for(const level of [3,4,6,9])chooseFeats(k,level,level===4?"asi":"minor")
    const kinds=k.state.feats.filter(x=>x.ix===455).map(x=>x.parts.slice(1).map(p=>p.id))
    assert.deepEqual(kinds.map(x=>x.length),[2,4,2])
    assert.equal(new Set(kinds.flat()).size,8)
})

test("Инфузии открывают варианты шестого уровня через шесть уровней с момента выбора черты",()=>{
    const key="improvement-4-"+id(2165)+"-infusion"
    for(const level of [9,10,20]){
        const c=make("гоблины",{"improvement-4":id(2165),[key]:"resistance"},level,"wizard")
        c.state.abilities.int=16
        chooseFeats(c,4,"asi")
        const choices=c.pools[key]
        assert.equal(choices.length,level<10?8:13)
        assert.equal(choices.includes("resistance"),level>=10)
        assert.ok(!choices.includes("replicate"))
        assert.ok(!choices.includes("awareness"))
    }
})

import {resolveParts} from "../../scripts/origins/selection.mjs"
test("Знаток легенд получает до трёх разных групп существ только за полную черту",()=>{
    for(const [cost,limit] of [["minor",0],["asi",3],["human",2]]){
        let i=0
        const choices=["dragon","undead","fiend"]
        const result=resolveParts(feats.get(248),"legend",(key,title,rows)=>{
            assert.ok(!rows.some(r=>choices.slice(0,i).includes(r.id)))
            return i<limit?choices[i++]:"none"
        },9,{cost})
        assert.deepEqual(result.flatMap(r=>r.effects??[]).map(e=>e.kind).filter(Boolean),choices.slice(0,limit))
    }
})

test("Напарники заменяют только Опытного алхимика в одной выбранной цепочке",()=>{
    const s={level:8,cost:"asi",feats:[{ix:342,decisions:{partner:"brewer"}}]}
    assert.ok(!eligibleFeat(feats.get(1345),s))
    assert.ok(!eligibleFeat(feats.get(1369),s))
    s.feats.push({ix:598})
    assert.ok(eligibleFeat(feats.get(1345),s))
    assert.ok(!eligibleFeat(feats.get(1369),s))
    s.feats[0].decisions.partner="expert"
    assert.ok(eligibleFeat(feats.get(1369),s))
    assert.ok(!eligibleFeat(feats.get(1345),s))
    s.feats.push({ix:1345})
    assert.ok(!eligibleFeat(feats.get(1369),s))
})
test("Две специализации ремесленника разрешают четыре разных типа изделий и складывают вклад",()=>{
    const settings={}
    for(const [slot,a,b] of [["minor-3","armor","instrument"],["minor-6","weapon","potion"]]){
        const key=slot+"-"+id(399)+"-specialty"
        settings[slot]=id(399)
        settings[key]="craft"
        settings[key+"-craft-first"]=a
        settings[key+"-craft-second"]=b
    }
    const c=make("гоблины",settings)
    c.state.tools=["cartographer"]
    for(const i of [3,6])chooseFeats(c,i,"minor")
    const selected=c.state.feats.filter(x=>x.ix===399)
    assert.equal(selected.length,2)
    assert.equal(selected.flatMap(x=>x.parts).reduce((v,p)=>v+(p.craftIncome??0),0),2)
    assert.deepEqual(selected.map(x=>[x.decisions.first,x.decisions.second]),[["armor","instrument"],["weapon","potion"]])
    assert.ok(!c.pools["minor-6-"+id(399)+"-specialty-craft-first"].includes("instrument"))
})

test("Справка отмечает исключения к повышению характеристики при обмене младшей черты",()=>{
    const manual=readFileSync(new URL("../../docs/origins.md",import.meta.url),"utf8")
    const exceptions=[...feats.values()].filter(f=>f.keepRacialAbility)
    assert.ok(exceptions.length)
    for(const f of exceptions)assert.ok(manual.includes(f.name),f.name)
})
