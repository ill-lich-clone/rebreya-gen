import test from "node:test"
import assert from "node:assert/strict"


import {equipped,weapon,feat} from "./equipment.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {unbindAxe,axeDamage} from "../../scripts/srd/cursed-weapons.mjs"

const main=f=>({"rebreya-main":f})
const melee=()=>weapon("longsword","1d8",["ver"])
function raw(rarities){
    const a=equipped([melee(),feat(1749)]).doc
    a.flags=main({heroDoll:{slots:{}},curseEater:{abilities:["str","dex"]}})
    for(const [i,rarity] of rarities.entries()){
        const id="item"+i,curse="curse"+i
        a.flags["rebreya-main"].heroDoll.slots[i]={itemId:id}
        a.items.push({id,type:"equipment",system:{equipped:true,rarity},flags:main({itemUpgrades:{installed:[{itemId:curse}]}})},
            {id:curse,type:"loot",system:{container:id},flags:main({upgrade:{type:"Проклятье",rank:1}})})
    }
    a.system.abilities.str.value=17
    return a
}
const list=["uncommon","uncommon","rare","rare","veryRare","veryRare","legendary","artifact"]
const actor=d=>Adapter.fromActor(d,{team:"party"})
const attack=a=>a.actions.find(x=>x.sourceId==="longsword")
test("Все восемь порогов Пожирателя проклятий учитывают редкость, бонусы характеристик, сопротивления и класс",()=>{
    const base=actor(raw([]))
    for(let i=1;i<=8;i++){
        const d=raw(list.slice(0,i).reverse()),before=JSON.stringify(d)
        const a=actor(d)
        assert.equal(a.srd.curseEater.tier,i)
        assert.equal(attack(a).attackBonus,attack(base).attackBonus+1+(i>=6?1:0))
        if(i<6)assert.equal(attack(a).damageFormula,attack(base).damageFormula)
        assert.equal(a.maxHP,base.maxHP+(i>=2?4:0))
        assert.equal(a.currentHP,base.currentHP)
        assert.equal(a.saveBonuses.con,base.saveBonuses.con+(i>=3?1:0))
        assert.equal(a.srd.spellDC,base.srd.spellDC+(i>=4?1:0))
        assert.equal(a.AC,base.AC+(i>=5?1:0))
        assert.equal(a.abilityMods.str,i>=6?4:3)
        assert.equal(a.abilityMods.dex,i===8?3:2)
        assert.equal(a.resistances.includes("necrotic"),i>=7)
        assert.equal(a.resistances.includes("psychic"),i>=7)
        assert.equal(JSON.stringify(d),before)
        assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    }
})
test("Инвентарь вне слотов, повторы, отключённые эффекты, пустое улучшение и слабые проклятия не дают лишних ступеней",()=>{
    const d=raw(["common","common","common","common","artifact","artifact"])
    const slots=d.flags["rebreya-main"].heroDoll.slots
    delete slots[5]
    slots[6]=slots[4]
    d.items.find(i=>i.id==="curse2").flags["rebreya-main"].upgrade.rank=5
    d.items.find(i=>i.id==="curse3").flags["rebreya-main"].upgrade={type:"Зачарование",rank:10}
    d.effects=[{id:"mark",statuses:["cursed"]},{id:"gone",statuses:["cursed"],disabled:true}]
    assert.equal(actor(d).srd.curseEater.tier,3)
    assert.equal(actor(raw(Array(8).fill("uncommon"))).srd.curseEater.tier,2)
    assert.equal(actor(raw(["common"])).srd.curseEater?.tier??0,0)
})
test("На подготовленном Actor Main учитывается один раз. Добавление Сл класса не дублирует атаку, хиты, спасбросок и КД",()=>{
    const d=raw(list.slice(0,5))
    const f=actor(d)
    d._source={system:structuredClone(d.system)}
    d.effects=[{flags:main({curseEater:{managed:true,tier:5,usedItems:[]}})}]
    d.system.attributes.hp.max+=4
    d.system.attributes.ac.value+=1
    d.system.bonuses={mwak:{attack:"+1"}}
    d.system.abilities.str.save=4
    const prepared=actor(d)
    assert.equal(attack(prepared).attackBonus,attack(f).attackBonus)
    assert.equal(prepared.AC,f.AC)
    assert.equal(prepared.maxHP,f.maxHP)
    assert.equal(prepared.saveBonuses.str,f.saveBonuses.str)
    assert.equal(prepared.srd.spellDC,f.srd.spellDC)
})

import {gear} from "./rebreya-gear.mjs"
import {check,item} from "../srd/magic-weapon-fixture.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"

test("У атаки через activity новый бонус Main учитывается ровно один раз",()=>{
    const d=raw(["uncommon"])
    d.items[0]=gear([])
    const baseline=actor({...d,flags:{}})
    const f=actor(d)
    d._source={system:structuredClone(d.system)}
    d.effects=[{flags:main({curseEater:{managed:true,tier:1}})}]
    d.system.bonuses={mwak:{attack:"+1"}}
    const p=actor(d)
    assert.equal(p.actions[0].attackBonus,baseline.actions[0].attackBonus+1)
    assert.equal(f.actions[0].attackBonus,p.actions[0].attackBonus)
    assert.equal(f.actions[0].attacks[0].attackBonus,p.actions[0].attacks[0].attackBonus)
})
check("Настроенный Топор берсерка засчитывается до снятия проклятия, без накопления между запусками",async()=>{
    const axe=await item("berserker-battleaxe")
    for(const n of [0,1,2,3]){
        const d=raw(list.slice(0,n))
        const ordinary=actor(d)
        d.items.push(axe)
        const h=actor(d)
        const before=JSON.stringify(h)
        const c=trial(h.cloneForRun())
        const a=c.actor
        assert.ok(a.srd.berserkerAxe)
        assert.equal(a.srd.curseEater.tier,n+1)
        unbindAxe(c,a)
        assert.equal(a.srd.curseEater?.tier??0,n)
        assert.equal(attack(a).attackBonus,attack(ordinary).attackBonus)
        assert.equal(a.maxHP,ordinary.maxHP)
        assert.equal(a.saveBonuses.str,ordinary.saveBonuses.str)
        assert.equal(a.srd.spellDC,ordinary.srd.spellDC)
        assert.equal(JSON.stringify(h),before)
    }
})
check("На восьмом пороге отрицательное свойство Топора берсерка не доводит героя до ярости",async()=>{
    const d=raw(list)
    d.items.push(await item("berserker-battleaxe"))
    const c=trial(actor(d))
    c.roller.d20=()=>1
    c.actor.srd.berserkerAxe.dc=50
    axeDamage({...c,actor:c.target},c.actor)
    assert.ok(!c.actor.srdBerserk)
})

check("Снятие источника на старшей ступени убирает только потерянные эффекты и сохраняет сопротивления расы",async()=>{
    for(const n of [4,5,6,7]){
        const d=raw(list.slice(1,n+1))
        d.system.traits={dr:{value:["necrotic"]}}
        const ordinary=actor(d)
        d.items.push(await item("berserker-battleaxe"))
        const h=actor(d),c=trial(h.cloneForRun())
        assert.equal(h.srd.curseEater.tier,n+1)
        unbindAxe(c,c.actor)
        const a=c.actor
        assert.equal(a.srd.curseEater.tier,n)
        assert.deepEqual(a.abilityMods,ordinary.abilityMods)
        assert.equal(a.AC,ordinary.AC)
        assert.equal(attack(a).attackBonus,attack(ordinary).attackBonus)
        assert.deepEqual(a.saveBonuses,ordinary.saveBonuses)
        assert.deepEqual(a.resistances,ordinary.resistances)
    }
})

test("Пресет проверяет пороги и не принимает посторонние имена характеристик при смене ступени",()=>{
    const a=actor(raw(list))
    const original=a.srd.curseEater
    for(const bad of [{tier:9},{without:-2},{loss:["unknown"]},{armor:400},{granted:["fire"]}]){
        a.srd.curseEater={...original,...bad}
        assert.throws(()=>readPreset(JSON.stringify({combatants:[a]}),true))
    }
})
