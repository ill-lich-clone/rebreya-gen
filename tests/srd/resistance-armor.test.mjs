import assert from "node:assert/strict"
import {check,item,owner,trial,monster} from "./device-fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {adjustDamageForTraits as hit,applyDamageTraits,resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {wandExtraCharges} from "../../scripts/srd/equipment.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {transform} from "../../scripts/srd/forms.mjs"

const types="acid cold fire force lightning necrotic poison psychic radiant thunder".split(" ")
const armor=()=>item("chain-mail-armor-of-resistance")
const fixed=(value="fire")=>{
    const i=armor()
    i.flags={"rebreya-gen":{resistanceType:value}}
    return i
}
const ward=a=>a.srd.wards?.resistanceArmor
const configured=opts=> {
    const d=fixed("cold")
    d.effects=[{transfer:true,system:{changes:[{type:"add",key:"system.traits.dr.value",value:"acid"}]},...opts}]
    return d
}

check("twelve exact 2014 sources use the installed d10 without writing to the items",async()=>{
    const {tables}=await readPacks(["tables"])
    const table=tables.find(t=>t._id==="VRqG3F72ebgNHyVR")
    assert.equal(table.formula,"1d10")
    assert.deepEqual(table.results.map(r=>[r.range,r.description.toLowerCase()]),types.map((t,i)=>[[i+1,i+1],t]))
    for (const [name,id] of [["padded","698gLyJ4JKVVMF53"],["chain-mail","BQw5lyopqLmf8B6u"],["chain-shirt","HF32aZSVw4P0MR4K"],["splint","JNkjtTxYmEC7W34O"],["hide","VRT5GEusTFstOZdF"],["studded-leather","W1kDsFekjroIywuz"],["ring-mail","Wo2Dkh191C4VmLmg"],["plate","azxwKFHrNmG3HpVy"],["leather","dRtb9Tg34NKX9mGF"],["scale-mail","f0I81P9k29Q1lV4S"],["half-plate","lN1VbnGFo3HNZXNb"],["breastplate","lccm5AjIk91aIHbi"]]) {
        const d=item(name+"-armor-of-resistance")
        assert.equal(d._id,id)
        d.name="Доспех"
        const original=structuredClone(d),a=owner([d]),w=ward(a)
        assert.deepEqual(original,d)
        assert.equal(w?.origin,id)
        assert.equal(w.mode,"automatic")
        assert.equal(w.sourceId,d.id)
        assert.equal(w.type,w.rolled)
        assert.ok(types.includes(w.type))
        for (const type of types) {
            assert.equal(hit(11,type,a),type===w.type?5:11)
            assert.equal(hit(11,type,a,true),type===w.type?5:11)
            assert.equal(resistsDamage(a,type),type===w.type)
        }
        assert.equal(applyDamageTraits([{type:w.type,amount:11}],a,false).total,11)
    }
})
check("fixed item identity, not the fight RNG, determines the roll",()=>{
    const d=armor(),all=new Set(),random=Math.random
    try {
        Math.random=()=>{throw Error("combat RNG touched on item import")}
        for(let n=0;n<120;n++){
            d.id="owned-"+n
            const a=owner([d]),w=ward(a)
            assert.ok(w)
            assert.deepEqual(ward(owner([d])),w)
            all.add(w.type)
        }
    } finally { Math.random=random }
    assert.deepEqual([...all].sort(),types)
})
check("fixed property survives a Main receipt, but invalid or inactive armor never invents a ward",()=>{
    const d=fixed()
    d.flags["rebreya-main"]={purchaseBasketTransaction:{version:1,transactionId:"t",rowId:"r",sourceUuid:d._stats.compendiumSource}}
    delete d._stats.compendiumSource
    const a=owner([d])
    assert.equal(ward(a)?.mode,"fixed")
    assert.equal(ward(a).type,"fire")
    assert.ok(!ward(a).rolled)
    for (const override of [{identified:false},{equipped:false},{attuned:false},{attuned:undefined},
        {quantity:0},{magicAvailable:false},{source:{rules:"2024"}},{type:{value:"shield"}}]){
        const copy=structuredClone(d)
        Object.assign(copy.system,override)
        assert.ok(!ward(owner([copy])))
    }
    for(const bad of [fixed("slashing"),fixed(""),fixed(null)]) assert.ok(!ward(owner([bad])))
    delete d.flags["rebreya-main"]
    assert.ok(!ward(owner([d])))
    const both=owner([fixed(),fixed("acid")])
    assert.equal(hit(11,"fire",both),5)
    assert.equal(hit(11,"acid",both),11)
})
check("a configured transfer, including a disabled or suppressed one, always wins",()=>{
    for (const props of [{},{disabled:true},{isSuppressed:true}]){
        const a=owner([configured(props)])
        assert.ok(!ward(a))
        assert.equal(hit(11,"cold",a),11)
        assert.equal(hit(11,"acid",a),props.disabled||props.isSuppressed?11:5)
    }
    assert.equal(ward(owner([configured({transfer:false})]))?.type,"cold")
})
check("magical resistance does not stack, displace immunity or erase an innate defense in a form",()=>{
    const a=owner([fixed()],"druid"),ctx=trial(a,monster("enemy","humanoid"))
    a.resistances.push("fire")
    assert.equal(hit(11,"fire",a),5)
    a.immunities.push("fire")
    assert.equal(hit(11,"fire",a),0)
    a.immunities.pop()
    ctx.key="wild-shape"
    ctx.action={name:ctx.key,id:ctx.key,srd:{key:ctx.key}}
    assert.ok(transform(ctx,a))
    assert.ok(!ward(a))
    assert.equal(hit(11,"fire",a),5)
    detach(ctx,a.srdEffects.find(e=>e.form))
    assert.equal(ward(a)?.type,"fire")
    a.resistances.length=0
    assert.equal(hit(11,"fire",a),5)
})
check("wand cost and actual resistance agree and respect the defenses switch",()=>{
    const a=owner([fixed()]),key="fireball"
    a.team="enemy"
    a.currentHP=17
    const ctx={actor:{team:"party",pools:{}},key,rule:{damage:"fire"},action:{costs:[{remaining:7,cost:1}],srd:{level:3}},state:{options:{}}}
    assert.equal(wandExtraCharges(ctx,[a]),2)
    ctx.state.options.useResistances=false
    assert.equal(wandExtraCharges(ctx,[a]),0)
})

check("disabled defenses cannot steer a shield, spend sorcery or use a potion",async()=>{
    const {setup}=await import("./duel.mjs")
    const {drinkScore}=await import("../../scripts/srd/potions.mjs")
    const {rollSpellDamage}=await import("../../scripts/srd/spell-damage.mjs")
    const {threatEnergy}=await import("../../scripts/srd/energy.mjs")
    const {srdActionScore}=await import("../../scripts/srd/targets.mjs")
    for(const enabled of [false,true]) for(const armored of [false,true]) {
        const ctx=setup(["protection-from-energy","stoneskin","fire-shield",...(armored?[fixed()]:[])],["fire-bolt"])
        const {actor,state}=ctx
        state.options.useResistances=enabled
        actor.srd.poolKeys["font-of-magic"]="points"
        actor.pools.points=2
        const benefit=enabled && !armored
        assert.equal(threatEnergy(ctx,actor,["cold","fire"],"cold"),benefit?"fire":"cold")
        const potion={srd:{dose:{element:"fire"}}}
        assert.equal(drinkScore({...ctx,action:potion}),benefit?16:0)
        for (const key of ["protection-from-energy","stoneskin","fire-shield"]) {
            const action=actor.actions.find(a=>a.srd?.key===key)
            const score=srdActionScore({...ctx,action})
            assert.equal(score>0,enabled||key==="fire-shield",key)
        }
        ctx.castDamage={affinity:"fire"}
        const [part]=rollSpellDamage(ctx,[{type:"fire",formula:"4"}])
        assert.equal(part.amount,4+actor.abilityMods.cha)
        assert.equal(actor.pools.points,benefit?1:2)
    }
})
