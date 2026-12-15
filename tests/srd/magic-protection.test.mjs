import test from "node:test"
import assert from "node:assert/strict"
import {getArmorClass,mageArmorClass} from "../../scripts/srd/armor.mjs"
import {trial,imported} from "../../tools/combat-origin-context.mjs"

function wear(id,mods={},changes=[]) {
    return {id,type:"equipment",name:"Проверка",_stats:{compendiumSource:"Compendium.dnd5e.items.Item."+id},
        system:{equipped:true,quantity:1,identified:true,attuned:true,attunement:"required",properties:["mgc"],
            type:{value:"trinket"},...mods},
        effects:[{transfer:true,system:{changes:changes.map(([key,value])=>({key,value,type:"add"}))}}]}
}
function wearer(items,prepared=false) {
    const abilities=Object.fromEntries(["str","dex","con","int","wis","cha"].map(key=>
        [key,{mod:2,proficient:0,...(prepared?{save:{value:3}}:{})}]))
    return imported({id:"id",type:"character",items,system:{abilities,
        attributes:{hp:{value:80,max:80},ac:{calc:"default",value:prepared?13:null}},details:{level:5}}})
}
const ac="system.attributes.ac.bonus",saves="system.bonuses.abilities.save",dr="system.traits.dr.value"
const ring=()=>wear("QtmVEreNIWEVOoLR",{},[[ac,"+1"],[saves,"+1"]])
const shield=(prepared=false)=>wear("NgwrqNa6kkgoPW2Q",{type:{value:"shield"},attunement:"",
    ...(prepared?{magicAvailable:true}:{}),armor:{value:prepared?3:2,magicalBonus:1}})
const fire=()=>wear("3X7vdOjnCSpi40yn",{},[[dr,"fire"]])
const bracers=()=>wear("DSHi7yT6OUyDoCcu",{},[[ac,"+2"]])

test("a raw and a prepared magical shield give the same AC including Mage Armor",()=>{
    for(const prepared of [true,false]) {
        const actor=wearer([shield(prepared)])
        assert.equal(actor.AC,15)
        assert.equal(actor.srd.shieldBonus,3)
        assert.equal(mageArmorClass(actor),18)
    }
    const suppressed=shield()
    suppressed.system.magicAvailable=false
    const actor=wearer([suppressed])
    assert.equal(actor.AC,14)
    assert.equal(actor.srd.shieldBonus,2)
})
test("protection applies once to raw or prepared AC, saves and the alternative Mage Armor base",()=>{
    for(const prepared of [true,false]) {
        const actor=wearer([ring()],prepared)
        assert.equal(actor.AC,13)
        assert.deepEqual(new Set(Object.values(actor.saveBonuses)),new Set([3]))
        actor.srdEffects=[{key:"mage-armor"}]
        assert.equal(getArmorClass(actor),16)
    }
    const cloak=wear("lvaMqEhfidfHDGf5",{},[[ac,1],[saves,1]])
    const actor=wearer([cloak,ring(),shield()])
    assert.equal(actor.AC,17)
    assert.equal(actor.saveBonuses.str,4)
    assert.equal(mageArmorClass(actor),20)
    assert.equal(wearer([ring(),ring()]).AC,13)
})
test("a transferred resistance halves matching damage and bracers need both unarmored status and free shield slot",()=>{
    const actor=wearer([fire(),bracers()])
    assert.equal(actor.AC,14)
    assert.equal(mageArmorClass(actor),17)
    trial(actor).hit(11,"fire","save")
    assert.equal(actor.currentHP,75)
    assert.equal(wearer([bracers(),shield()]).AC,15)
    const armor=wear("nonmagic",{type:{value:"light"},armor:{value:11}})
    assert.equal(wearer([bracers(),armor]).AC,13)
})
test("ineligible, suppressed, unknown or inactive item effects provide no passive benefit",()=>{
    for(const disable of [i=>i.system.attuned=false,i=>i.system.identified=false,i=>i.system.equipped=false,
        i=>i.system.quantity=0,i=>i.effects[0].disabled=true,i=>i.effects[0].isSuppressed=true,
        i=>i.effects[0].transfer=false,i=>i.system.magicAvailable=false,
        i=>i._stats.compendiumSource="Compendium.thirdParty.items.Item."+i.id]) {
        const items=[fire(),ring(),bracers()]
        items.forEach(disable)
        const actor=wearer(items)
        assert.equal(actor.AC,12,String(disable))
        assert.equal(actor.saveBonuses.dex,2,String(disable))
        assert.deepEqual(actor.resistances,[],String(disable))
        assert.equal(mageArmorClass(actor),15,String(disable))
    }
})

test("merged armor and protection neither follow the druid into Wild Shape nor disappear on restoration",async()=>{
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const {detach}=await import("../../scripts/srd/core.mjs")
    const actor=wearer([ring(),fire(),shield()])
    actor.resistances.push("cold")
    actor.srd.classes.druid=4
    const ctx=trial(actor)
    ctx.key="wild-shape"
    ctx.action={name:ctx.key,id:ctx.key,srd:{key:ctx.key}}
    assert.ok(transform(ctx,actor))
    assert.equal(mageArmorClass(actor),13+actor.abilityMods.dex)
    assert.equal(actor.saveBonuses.dex,actor.abilityMods.dex)
    assert.deepEqual(actor.resistances,["cold"])
    detach(ctx,actor.srdEffects.find(e=>e.form))
    assert.equal(actor.saveBonuses.dex,3)
    assert.equal(mageArmorClass(actor),19)
    assert.deepEqual(actor.resistances,["fire","cold"])
})

test("prepared dnd5e 6 save and resistance totals lose only the merged gear during Wild Shape",async()=>{
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const {detach}=await import("../../scripts/srd/core.mjs")
    const modern=wear("QtmVEreNIWEVOoLR",{magicAvailable:true},[[ac,"+1"],["system.rolls.ability.save.bonus","+1"]])
    const tiefling={type:"feat",id:"legacy",_stats:{compendiumSource:"Compendium.dnd5e.races.Item.q71Pe1F8RRtEJt8Q"},system:{}}
    for (const origin of ["item","natural","species"]) {
        const items=[modern,fire()]
        if(origin==="species") items.push(tiefling)
        const prepared=["cold","fire"]
        const source={traits:{dr:{value:origin==="natural"?prepared:["cold"]}}}
        const document={id:"prepared",type:"character",items,_source:{system:source},system:{details:{level:5},
            attributes:{hp:{value:80,max:80},ac:{value:13}},traits:{dr:{value:new Set(prepared)}},
            abilities:{dex:{mod:2,save:{value:3}},wis:{mod:3,save:{total:7}}}}}
        const actor=imported(document)
        assert.equal(actor.AC,13)
        assert.equal(actor.saveBonuses.dex,3)
        assert.equal(actor.saveBonuses.wis,7)
        assert.equal(actor.srd.itemSave,1)
        actor.srd.classes.druid=4
        const ctx=trial(actor)
        ctx.key="wild-shape"
        ctx.action={name:ctx.key,id:ctx.key,srd:{key:ctx.key}}
        assert.ok(transform(ctx,actor))
        assert.equal(actor.saveBonuses.dex,actor.abilityMods.dex)
        assert.equal(actor.saveBonuses.wis,6)
        assert.deepEqual(actor.resistances,origin==="item"?["cold"]:prepared,origin)
        detach(ctx,actor.srdEffects.find(e=>e.form))
        assert.equal(actor.saveBonuses.dex,3)
        assert.equal(actor.saveBonuses.wis,7)
        assert.deepEqual(actor.resistances,prepared)
        assert.deepEqual([...document.system.traits.dr.value],prepared)
    }
})

test("an empowered elemental ring suspends item immunity and advantage until the druid returns",async()=>{
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const {detach}=await import("../../scripts/srd/core.mjs")
    const ring=wear("L9KBLub5vfb3mTDz")
    ring.flags={"rebreya-gen":{elementalVictory:true}}
    const actor=wearer([ring])
    actor.immunities.push("acid")
    actor.srd.classes.druid=4
    assert.deepEqual(actor.immunities,["fire","acid"])
    assert.deepEqual(actor.resistances,["fire"])
    const ctx=trial(actor)
    ctx.key="wild-shape"
    ctx.action={name:ctx.key,id:ctx.key,srd:{key:ctx.key}}
    assert.ok(transform(ctx,actor))
    assert.equal(actor.srd.elementalRings,undefined)
    assert.deepEqual(actor.immunities,["acid"])
    assert.deepEqual(actor.resistances,[])
    detach(ctx,actor.srdEffects.find(e=>e.form))
    assert.equal(actor.srd.elementalRings.fire,true)
    assert.deepEqual(actor.immunities,["fire","acid"])
})
