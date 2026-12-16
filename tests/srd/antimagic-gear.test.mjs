import test from "node:test"
import assert from "node:assert/strict"
import {arena,attack} from "./antimagic-fixture.mjs"
import {held,check} from "./cast-weapon-fixture.mjs"
import {imported} from "../../tools/combat-origin-context.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {adjustDamageForTraits,immuneToDamage} from "../../scripts/combat/damage-traits.mjs"
import {resistsCondition} from "../../scripts/origins/fear.mjs"
import {prepareMobility} from "../../scripts/srd/mobility-gear.mjs"
import {syncPower} from "../../scripts/srd/staff-power.mjs"
import {save} from "../../scripts/srd/core.mjs"
import {wardSave} from "../../scripts/srd/protective-items.mjs"
import {transform} from "../../scripts/srd/forms.mjs"

const AC="system.attributes.ac.bonus",SAVE="system.bonuses.abilities.save",DR="system.traits.dr.value"
const change=([key,value])=>({key,type:"add",value})
function gear(id,system={},...bonuses) {
    return {id,type:"equipment",name:"Test",_stats:{compendiumSource:"Compendium.dnd5e.items.Item."+id},
        system:{type:{value:"trinket"},quantity:1,equipped:true,identified:true,attunement:"required",
            attuned:true,properties:["mgc"],...system},
        effects:bonuses.length?[{transfer:true,system:{changes:bonuses.map(change)}}]:[]}
}
const ring=(data={})=>gear("QtmVEreNIWEVOoLR",data,[AC,"+1"],[SAVE,"+1"])
function armor(shield,bonus=1,prepared=false) {
    const value=shield?2:16
    return gear(shield?"NgwrqNa6kkgoPW2Q":"plate",{type:{value:shield?"shield":"heavy"},
        armor:{value:prepared ? value+bonus : value,magicalBonus:bonus},attunement:"",
        ...(prepared && {magicAvailable:true})})
}
function kit(items,options={}) {
    const {ac,save,traits={},source={},effects=[]}=options
    const abilities=Object.fromEntries(["str","dex","con","wis","int","cha"].map(k=>
        [k,{mod:2,...(save!=null?{save:{value:save}}:{})}]))
    const doc={id:"hero",name:"H",type:"character",items,effects,_source:{system:{traits:source}},
        system:{traits,abilities,details:{level:5},attributes:{hp:{max:80,value:80},ac:{calc:"default",value:ac}}}}
    const initial=structuredClone(doc)
    const hero=imported(doc)
    const c=arena({hero,x:3})
    prepareMobility(c.state,hero)
    c.checkSource=()=>assert.deepEqual(doc,initial)
    return c
}
const saveAt=(c,dc=10)=>save({...c,action:attack,roller:new DiceRoller(()=>.31)},c.hero,"dex",dc)
function cycle(c,read){
    const before=read(c.hero),f=c.field(),during=read(c.hero)
    c.remove(f)
    const after=read(c.hero)
    c.checkSource?.()
    return [before,during,after]
}

test("Кольцо защиты теряет +1 к КД и спасброскам в двух видах листа, включая dnd5e 6",()=>{
    for (const prepared of [false,true]){
        const item=ring()
        if (prepared) item.effects[0].system.changes[1].key="system.rolls.ability.save.bonus"
        const c=kit([item],prepared?{ac:13,save:3}:{})
        const result=cycle(c,t=>[getArmorClass(t),saveAt(c),c.sim.estimatedAttackChance(c.state,c.actor,t,attack,false)])
        assert.deepEqual(result,[[13,true,.7],[12,false,.75],[13,true,.7]])
        c.hero.concentration={id:"test"}
        c.field()
        assert.equal(c.sim.rollConcentration(c.state,c.hero,4,new DiceRoller(()=>.31)),false)
    }
})

test("щит +1, латы +2 и кольцо теряют только зачарование, без накопления при движении",()=>{
    for (const prepared of [false,true]) {
        const shield=kit([armor(true,1,prepared)],prepared?{ac:15}:{})
        assert.deepEqual(cycle(shield,t=>getArmorClass(t)),[15,14,15])
        const c=kit([armor(false,2,prepared),armor(true,1,prepared),ring()],prepared?{ac:22,save:3}:{})
        const expected=()=>getArmorClass(c.hero,2,1)
        assert.equal(expected(),25)
        const field=c.field()
        for (let k=0;k<5;k++){
            assert.equal(expected(),21)
            c.move(c.hero,7)
            assert.equal(expected(),25)
            c.move(c.hero,4)
        }
        c.remove(field)
        assert.equal(expected(),25)
        c.checkSource()
    }
})

test("при двух щитах пересчитывается лучший физический бонус, не снимается неактивная или исключённая магия",()=>{
    const second=armor(true,0)
    second.id="second"
    second.system.armor.value=3
    const c=kit([second,armor(true,2)])
    assert.deepEqual(cycle(c,t=>getArmorClass(t)),[16,15,16])
    const shield=armor(true)
    shield.system.magicAvailable=false
    assert.deepEqual(cycle(kit([shield,ring({attuned:false})]),t=>getArmorClass(t)),[14,14,14])
    const relic=armor(true)
    relic.system.rarity="artifact"
    const exempt=kit([relic,ring({rarity:"artifact"})])
    assert.deepEqual(cycle(exempt,t=>[getArmorClass(t),saveAt(exempt)]),Array(3).fill([16,true]))
})

test("сопротивление от предмета пропадает, врождённое с тем же типом сохраняется",()=>{
    for(const prepared of [true,false])for(const innate of [false,true]){
        const types=innate?["fire","cold"]:["cold"]
        const source={dr:{value:types}}
        const traits=prepared?{dr:{value:["fire","cold"]}}:source
        const c=kit([gear("3X7vdOjnCSpi40yn",{},[DR,"fire"])],{source,traits})
        const hits=cycle(c,t=>["fire","cold"].map(type=>adjustDamageForTraits(11,type,t)))
        assert.deepEqual(hits,[[5,5],[innate?5:11,5],[5,5]])
    }
})

test("магия от яда и преимущество от мантии скрываются только в поле",()=>{
    const c=kit([gear("oYZNXHth1UYxPwVi"),gear("oxzUb5j1TMsccGW4")])
    const read=t=>[immuneToDamage(t,"poison"),!!resistsCondition(c.actor,t,"poisoned"),wardSave(t,{tags:["spell"]})]
    assert.deepEqual(cycle(c,read),[[true,true,true],[false,false,false],[true,true,true]])
})

test("у нештатного предмета принимается только включённый переносимый эффект с явным system.magical",()=>{
    const item=ring()
    delete item._stats
    const entry=item.effects[0]
    entry.system.magical=true
    item.effects.push({...entry,disabled:true},{...entry,transfer:false},{...entry,isSuppressed:true})
    const c=kit([item])
    assert.deepEqual(cycle(c,t=>[getArmorClass(t),saveAt(c)]),[[13,true],[12,false],[13,true]])
    delete entry.system.magical
    assert.deepEqual(cycle(kit([item]),t=>getArmorClass(t)),[12,12,12])
})

test("облик без снаряжения не получает второго вычитания после подавления",()=>{
    const c=kit([ring(),armor(true)])
    const t=c.hero
    t.srd.classes.druid=4
    const key="wild-shape"
    assert.ok(transform({...c,actor:t,key,action:{name:key,id:key,srd:{key}}},t))
    const plain=getArmorClass(t)
    assert.deepEqual(cycle(c,t=>getArmorClass(t)),[plain,plain,plain])
    c.remove(t.srdEffects.find(e=>e.form))
    assert.deepEqual(cycle(c,t=>getArmorClass(t)),[16,14,16])
})

check("Посох силы и кольцо теряют бонусы единожды, брошенный посох не возвращается",async()=>{
    const {actor:hero,doc}=await held("staff-of-power",{extras:[ring()]})
    const c=arena({hero,x:3})
    prepareMobility(c.state,hero)
    const read=t=>[getArmorClass(t),saveAt(c),saveAt(c,12)]
    assert.deepEqual(cycle(c,read),[[15,true,true],[12,false,false],[15,true,true]])
    const field=c.field()
    hero.srdDropped=new Set([doc.id])
    syncPower(hero)
    c.remove(field)
    assert.deepEqual(read(hero),[13,true,false])
})

test("снятый в поле щит не уменьшает базовую КД, активная броня-артефакт сохраняет сопротивление",()=>{
    const kitWithShield=kit([armor(true)])
    const hero=kitWithShield.hero
    kitWithShield.field()
    hero.AC-=hero.srd.shieldBonus
    hero.srd.shieldBonus=0
    hero.srd.carriesShield=false
    assert.equal(getArmorClass(hero),12)
    const relic=gear("3X7vdOjnCSpi40yn",{rarity:"artifact"},[DR,"fire"])
    assert.deepEqual(cycle(kit([relic]),t=>adjustDamageForTraits(11,"fire",t)),[5,5,5])
})
