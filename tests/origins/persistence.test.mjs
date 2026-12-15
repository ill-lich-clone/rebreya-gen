import test from "node:test"
import assert from "node:assert/strict"

import {before,after} from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {buildHero} from "../../scripts/heroes/hero-factory.mjs"
import {trialEnvironment} from "../../tools/origin-trials.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {originRule} from "../../scripts/origins/rules.mjs"
import {rebreyaRaces} from "../../scripts/origins/rebreya.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"

const run=existsSync(packDirectory)?test:test.skip
let env
before(async()=>{if(existsSync(packDirectory))env=await trialEnvironment()})
after(()=>{delete globalThis.game;delete globalThis.CONFIG})
const flag=i=>i.flags?.["rebreya-gen"]?.origin
const imported=doc=>Adapter.fromActor(doc,{team:"party",trial:true})
const preset=hero=>readPreset(JSON.stringify({combatants:[hero]}),true).combatants[0]
function options(race,level,choices={},classId="fighter"){
    const src=rebreyaRaces.find(r=>r.mainId===race)
    return {classId,level,choices:{originSource:src?"rebreya":"dndsu",race:src?.id??race,...src?.mythic&&{mythic:"yes"},...choices}}
}
const sheet=async(...args)=>(await env.trial(options(...args))).sheet


run("Вложенные удары и поддействия пресета не могут переписать полученную от расы атаку",async()=>{
    const f=imported(await sheet("dndsu-191",5))
    const bite=f.actions.find(a=>a.srd?.originKey==="natural-attack")
    assert.ok(bite.attacks.length>1)
    const actions=preset(f).actions
    const index=actions.findIndex(a=>a.id===bite.id)
    assert.ok(index>=0)
    for(const change of [
        a=>a.attacks.push(a.attacks[0]),
        a=>a.attacks[0].damageParts[0].formula="10d20",
        a=>a.damageParts[0].formula="8d10",
        a=>a.attacks[1].attackBonus+=10,
        a=>a.attackBonus++,
        a=>a.attacks[0].tags.push("magicWeapon"),
        a=>a.components=[actions[0]],
        a=>a.alternatives=[actions[0]]
    ]){
        const altered=structuredClone(actions)
        change(altered[index])
        assert.throws(()=>preset({...f,actions:altered}),/Некорректные данные/,String(change))
    }
    for(const field of ["components","alternatives"]){
        const wrap={name:"Цепочка",type:"attack",[field]:[{...bite,attackBonus:42}]}
        assert.throws(()=>preset({...f,actions:[wrap]}),/Некорректные данные/,field)
    }
    bite.disabled=true
    assert.equal(preset(f).actions[index].disabled,true)
})

run("Порядок принадлежащих листу даров не меняется при повышении и снижении уровня",async()=>{
    for(const [saved,now] of [[5,1],[1,5]]){
        const doc=await sheet("dndsu-191",saved)
        const old=imported(doc)
        assert.ok(originRule(old,"natural-attack"))
        assert.equal(!!originRule(old,"spider-grip"),saved>=3)
        doc.system.details.level=now
        const f=imported(doc)
        assert.ok(originRule(f,"natural-attack"),saved+" → "+now)
        assert.ok(!originRule(f,"spider-grip"))
        assert.ok(preset(f).actions.some(a=>a.srd?.originKey==="natural-attack"))
        doc.system.details.level=saved
        assert.deepEqual(imported(doc).srd.origins.rules,old.srd.origins.rules)
    }
})

run("Магия дроу требует принадлежащей герою особенности, в том числе на раннем листе 1.8",async()=>{
    for(const legacy of [false,true]){
        const a=await sheet("дроу",5)
        const magic=a.items.find(i=>flag(i)?.grant==="1easmit11zy1p000")
        const spell=a.items.find(i=>flag(i)?.grant==="faerie-fire")
        assert.ok(magic && spell)
        if(legacy)delete flag(spell).trait
        const usable=()=>imported(a).actions.some(x=>x.sourceId===spell._id)
        assert.ok(usable())
        magic.disabled=true
        assert.ok(!usable())
        magic.disabled=false
        assert.ok(usable())
        a.items=a.items.filter(i=>i!==magic)
        assert.ok(!usable())
        assert.ok(!Object.keys(imported(a).pools).some(k=>k.includes(spell._id)))
        if(!legacy)assert.equal(flag(spell).trait,magic._id)
    }
})

run("Сглаз ведьмовской крови расходует заряд либо ячейку, даже на подготовленном листе dnd5e",async()=>{
    for(const cls of ["fighter","wizard","warlock"]){
        const doc=await sheet("dndsu-192",5,{},cls)
        const spell=doc.items.find(x=>flag(x)?.grant==="hex")
        const sys=spell.system
        assert.equal(sys.method,cls==="warlock"?"pact":"spell",cls)
        const activities=Object.values(sys.activities)
        const base=activities.find(a=>a.consumption?.spellSlot)
        const free=activities.find(a=>a.type==="forward")
        assert.ok(base && !base.consumption.targets.length)
        assert.equal(free.activity.id,base._id)
        assert.equal(free.consumption.spellSlot,false)
        assert.deepEqual(free.consumption.targets,[{type:"itemUses",target:"",value:"1"}])
        for(const spent of [0,1]){
            sys.uses.spent=spent
            sys.uses.value=1-spent
            const a=imported(doc)
            const acts=a.actions.filter(x=>x.sourceId===spell._id)
            assert.equal(acts.length,2,cls)
            const sim=new EncounterSimulator({combatants:[a]})
            const slot=acts.find(x=>x.consumesSpellSlot)
            const once=acts.find(x=>!x.consumesSpellSlot)
            assert.ok(slot && once)
            assert.deepEqual(slot.costs,[])
            assert.equal(once.costs.length,1)
            const cost=once.costs[0]
            assert.equal(cost.cost,1)
            assert.equal(a.pools[cost.key],1-spent)
            const ready=x=>sim.isActionAvailable(x,sim.options,a)
            assert.equal(ready(slot),cls!=="fighter")
            assert.equal(ready(once),!spent)
            const tier=cls==="warlock"?3:1
            const before=a.spellSlots[tier]?.value??0
            if(cls!=="fighter"){
                sim.consumeAction(a,slot)
                assert.equal(a.pools[cost.key],1-spent)
                assert.equal(a.spellSlots[tier].value,before-1)
                for(const pools of Object.values(a.spellSlots))pools.value=0
                assert.ok(!ready(slot))
            }
            if(!spent)sim.consumeAction(a,once)
            assert.equal(a.pools[cost.key],0)
            assert.ok(!ready(once))
        }
    }
})

run("Бдительный записывает инициативу в init.roll.bonus dnd5e 6, сохраняя формулу и подготовленный итог",async()=>{
    const original=env.catalog.heroes.get("fighter").system.attributes
    const saved=original.init
    const choices={"background-feat":featByHeading.get(671).id}
    try{
        for(const [seed,expected] of [
            [{roll:{bonus:"",mode:1}},"3"],
            [{bonus:"1",roll:{bonus:"2",mode:1}},"2 + 3"],
            [{bonus:"@prof",roll:{bonus:"",mode:1}},"@prof + 3"],
            [{bonus:"-1"},"-1 + 3"]
        ]){
            original.init=structuredClone(seed)
            const d=await sheet("гоблины",5,choices)
            const init=d.system.attributes.init
            assert.equal(init.roll?.bonus,expected)
            assert.equal(init.roll.mode,seed.roll?.mode)
            const dex=d.system.abilities.dex.mod
            const total=dex+3+({"3":0,"2 + 3":2,"@prof + 3":3,"-1 + 3":-1})[expected]
            assert.equal(imported(d).initiativeBonus,total)
            init.total=total+2
            d._source={}
            assert.equal(imported(d).initiativeBonus,total+2)
            assert.deepEqual(original.init,seed)
        }
        const old=await sheet("гоблины",5,choices)
        old.system.attributes.init={bonus:"3"}
        assert.equal(imported(old).initiativeBonus,old.system.abilities.dex.mod+3)
    }finally{original.init=saved}
})

run("Вложенные чары таргула закреплены за выбранной особенностью и не заимствуют владельца",async()=>{
    const r=rebreyaRaces.find(x=>x.mainId==="таргулы")
    const variant=r.features[0].choices[0].options[1]
    const a=await sheet(r.mainId,5,{[r.id+"-"+r.features[0].id+"-variant"]:variant.id})
    const owner=a.items.find(i=>flag(i)?.grant===variant.id)
    const spells=a.items.filter(i=>flag(i)?.role==="spell")
    assert.ok(owner && spells.length>=2)
    const available=()=>imported(a).actions.some(x=>spells.some(i=>i._id===x.sourceId))
    assert.ok(available())
    for(const spell of spells)assert.equal(flag(spell).trait,owner._id)
    for(const spell of spells)flag(spell).trait=a.items.find(i=>flag(i)?.grant===r.features[0].id)._id
    assert.ok(!available())
    for(const spell of spells)delete flag(spell).trait
    assert.ok(available())
    a.items=a.items.filter(i=>i!==owner)
    assert.ok(!available())
})

const pools=[
    ["кентавры","war-song",3,2],
    ["пепельные","ash",3,4],
    ["гоблины","element-master",4,2,{"background-feat":featByHeading.get(839).id,"improvement-4":featByHeading.get(839).id}]
]
async function shared(race,pool,level,max,choices){
    const a=await sheet(race,level,choices)
    const f=imported(a),key="origin:"+pool
    const ids=Object.values(f.srd.origins.rules).flat().filter(e=>e.resource===key).map(e=>e.owner)
    const items=a.items.filter(i=>ids.includes(i._id))
    assert.ok(items.length>=2,pool)
    assert.equal(f.pools[key],max)
    return {a,key,items,balance:()=>preset(imported(a)).pools[key]}
}

run("Старые раздельные траты песен, пепла и критической специализации суммируются в общем запасе",async()=>{
    for(const input of pools){
        const {a,items,balance}=await shared(...input),max=input[3]
        for(const [n,item] of items.entries()){
            delete flag(item).poolOwner
            item.system.activities={}
            const spent=n<2?1:0
            item.system.uses={max,spent,value:max-spent}
        }
        assert.equal(balance(),max-2,input[1])
        a.items.reverse()
        assert.equal(balance(),max-2)
        items[0].system.uses.spent=max
        items[0].system.uses.value=0
        assert.equal(balance(),0)
    }
})

run("У связанных черт один счётчик на листе и одна ссылка itemUses на каждой способности",async()=>{
    for(const input of pools){
        const {a,items,balance}=await shared(...input),max=input[3]
        const owners=items.filter(i=>Number(i.system.uses.max)>0)
        assert.equal(owners.length,1,input[1])
        const [owner]=owners
        assert.equal(owner.system.uses.max,max)
        for(const item of items){
            assert.equal(flag(item).poolOwner,owner._id)
            const activities=Object.values(item.system.activities)
            assert.equal(activities.length,1)
            const target=activities[0].consumption.targets[0]
            assert.deepEqual(target,{type:"itemUses",target:item===owner?"":owner._id,value:"1"})
        }
        owner.system.uses.value=max-1
        owner.system.uses.spent=1
        a.items.reverse()
        assert.equal(balance(),max-1)
        a.items=a.items.filter(i=>i!==owner)
        assert.equal(balance(),0)
    }
})

const slot=(controls,key)=>controls.find(c=>c.id===key)
const present=(controls,at,ix)=>slot(controls,at).options.some(o=>o.id===featByHeading.get(ix).id)
const uuid=id=>env.catalog.spells.get(id)._stats.compendiumSource

run("Книга волшебника определяет доступ к призывателю и магу смерти при замене заклинания и сбросе старого ответа",async()=>{
    const key="improvement-4",summon=featByHeading.get(946).id,death=featByHeading.get(1538).id
    const plan=(spell,id)=>options("гоблины",4,{"known-3":uuid(spell),[key]:id},"wizard")
    const familiar=await env.trial(plan("find-familiar",summon))
    assert.ok(originRule(familiar.hero,"summon-boost"))
    assert.ok(!present(familiar.controls,key,1538))
    const nec=await env.trial(plan("false-life",death))
    assert.ok(!present(nec.controls,key,946))
    assert.ok(originRule(nec.hero,"spell-attack"))
    for(const [book,invalid] of [["false-life",summon],["find-familiar",death]]){
        const opts=plan(book,invalid)
        const controls=env.options(opts)
        assert.equal(slot(controls,key).value,"asi")
        assert.ok(!controls.some(c=>c.id.startsWith(key+"-"+invalid)))
        for(let i=0;i<2;i++){
            const d=await buildHero(env.catalog,opts)
            assert.ok(!d.items.some(x=>flag(x)?.featId===invalid))
            assert.equal(d.flags["rebreya-gen"].hero.choices[key],"asi")
            assert.equal(d.flags["rebreya-gen"].hero.choices["known-3"],uuid(book))
        }
    }
})

run("Более позднее заклинание или дар договора не могут открыть черту задним числом",async()=>{
    const book=env.options(options("гоблины",8,{"known-3":uuid("false-life"),"known-12":uuid("find-familiar")},"wizard"))
    assert.equal(slot(book,"known-12").value,uuid("find-familiar"))
    for(const [key,allowed] of [["background-feat",false],["improvement-4",false],["improvement-8",true]])
        assert.equal(present(book,key,946),allowed,key)
    const wizard=env.options(options("гоблины",8,{"known-16":uuid("blight")},"wizard"))
    assert.ok(!present(wizard,"improvement-4",1538))
    assert.ok(present(wizard,"improvement-8",1538))
    const base=options("гоблины",4,{},"warlock")
    const start=env.options(base)
    const key=start.find(c=>c.id.startsWith("feat-") && c.options.some(o=>env.catalog.get(o.id).system.identifier==="pact-of-the-chain"))
    base.choices[key.id]=key.options.find(o=>env.catalog.get(o.id).system.identifier==="pact-of-the-chain").id
    const chain=env.options(base)
    assert.ok(!present(start,"improvement-4",946))
    assert.ok(!present(chain,"background-feat",946))
    assert.ok(present(chain,"improvement-4",946))
})

run("Врожденные, известные и подготовленные заклинания учитываются на доступных кругах",async()=>{
    const known=(cls,key,id)=>env.options(options("гоблины",4,{[key]:uuid(id)},cls))
    for(const [id,ok] of [["chill-touch",true],["mage-hand",false]])
        assert.equal(present(known("warlock","cantrip-1",id),"improvement-4",1538),ok,id)
    const warlock=options("гоблины",4,{"cantrip-1":uuid("mage-hand")},"warlock")
    const slot=env.options(warlock).find(c=>c.id.startsWith("feat-") && c.options.some(o=>env.catalog.get(o.id).system.identifier==="fiendish-vigor"))
    warlock.choices[slot.id]=slot.options.find(o=>env.catalog.get(o.id).system.identifier==="fiendish-vigor").id
    assert.ok(present(env.options(warlock),"improvement-4",1538))
    for(const [id,ok] of [["inflict-wounds",true],["guiding-bolt",false]]){
        const prep=env.options(options("гоблины",4,{"cantrip-3":uuid("light"),"prepared-0":uuid(id)},"cleric"))
        assert.equal(present(prep,"improvement-4",1538),ok,id)
    }
    const paladin=env.options(options("гоблины",8,{"prepared-0":uuid("find-steed")},"paladin"))
    assert.ok(!present(paladin,"improvement-4",946))
    assert.ok(present(paladin,"improvement-8",946))
})

run("Добавленные в Main черты сохраняются на прегене Ребреи без двойных бонусов и без смешения каталогов",async()=>{
    const extra=(ix,id,choices)=>({type:"feat",_id:id,id,name:"Изменённое имя",system:{},flags:{
        "rebreya-main":{sourceType:"feat",featId:featByHeading.get(ix).id,choices,level:5}}})
    const append=a=>{
        const color=extra(779,"later",{color:"cold"})
        color.system.activities={"19c89a1241066b4e":{uses:{spent:1,max:1},flags:{"rebreya-main":{automation:true}},
            consumption:{targets:[{type:"activityUses",target:""}]}}}
        const pack={type:"feat",id:"fromPack",name:"Из мира",system:{},_stats:{
            compendiumSource:"Compendium.world.rebreya-feats.Item."+featByHeading.get(2501).packId}}
        a.items.unshift(color,extra(671,"alert"),extra(2426,"wrongRace"),pack)
        return color
    }
    const d=await sheet("гоблины",8,{"background-feat":featByHeading.get(671).id})
    const color=append(d)
    const f=imported(d)
    const infusion=originRule(f,"chromatic-infusion")
    assert.equal(infusion?.damage,"cold")
    assert.equal(infusion.taken,5)
    assert.equal(f.pools[infusion.resource],0)
    assert.equal(f.srd.origins.rules.alert.length,1)
    assert.notEqual(originRule(f,"alert").owner,"alert")
    assert.ok(originRule(f,"improvise"))
    assert.ok(!originRule(f,"gruumsh"))
    assert.ok(preset(f))
    color.disabled=true
    assert.ok(!originRule(imported(d),"chromatic-infusion"))
    const vgm=await sheet("dndsu-166",8)
    append(vgm)
    const v=imported(vgm)
    for(const key of ["chromatic-infusion","alert","improvise"])assert.ok(!originRule(v,key),key)
})
