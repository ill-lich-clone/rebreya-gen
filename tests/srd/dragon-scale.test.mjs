import assert from "node:assert/strict"
import {check,item,owner,trial,monster} from "./device-fixture.mjs"
import {rawMonster} from "./monster-fixture.mjs"
import {encounter} from "./monster-duel.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {FoundryActorAdapter as Adapter} from "../../scripts/foundry-actor-adapter.mjs"
import {adjustDamageForTraits as hit} from "../../scripts/combat/damage-traits.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"
import {wardSave} from "../../scripts/srd/protective-items.mjs"

const mail=(flags={},patch={})=>{
    const d=item("dragon-scale-mail")
    d.flags={"rebreya-gen":flags}
    Object.assign(d.system,patch)
    return d
}
const ward=a=>a.srd.wards?.resistanceArmor
const adapt=d=>Adapter.fromActor(d,{team:"enemy"})
const breath=a=>a.actions.find(x=>x.type==="save" && x.tags.includes("recharge"))

check("dragon scale mail applies only one known resistance without rolling for an unconfigured template",()=>{
    const byColor={white:"cold",silver:"cold",black:"acid",copper:"acid",blue:"lightning",bronze:"lightning",
        green:"poison",red:"fire",gold:"fire",brass:"fire"}
    for(const [dragonType,type] of Object.entries(byColor)){
        const d=mail({dragonType}),copy=structuredClone(d)
        const a=owner([d])
        assert.deepEqual(copy,d)
        assert.equal(ward(a)?.type,type,dragonType)
        assert.equal(ward(a).mode,"fixed")
        for (const t of new Set(Object.values(byColor))) assert.equal(hit(11,t,a),type===t?5:11)
    }
    for(const flags of [{},{dragonType:"unknown"},{resistanceType:"force"}]){
        const a=owner([mail(flags)])
        assert.ok(!ward(a)?.type && !ward(a)?.rolled)
        assert.equal(hit(11,"force",a),11)
    }
    assert.equal(ward(owner([mail({resistanceType:"poison"})]))?.type,"poison")
    const authored=mail({dragonType:"red"})
    authored.effects=[{transfer:true,disabled:true,system:{changes:[{type:"add",key:"system.traits.dr.value",value:"acid"}]}}]
    const a=owner([authored])
    assert.ok(!ward(a) && a.srd.wards?.dragonScale)
    assert.equal(hit(11,"fire",a),11)
    for(const patch of [{attuned:false},{equipped:false},{identified:false},{magicAvailable:false},{quantity:0},
        {source:{rules:"2024"}},{type:{value:"medium",baseItem:"hide"}}]){
        const b=owner([mail({dragonType:"red"},patch)])
        assert.ok(!b.srd.wards?.dragonScale && !ward(b))
    }
})

check("all 41 dragon breaths and 20 presences, with localized names, exclude wing attacks and the tarrasque",async()=>{
    const a=owner([mail()])
    const {monsters}=await readPacks(["monsters"])
    let breaths=0,presences=0,second=0,other=0
    for(const d of monsters.filter(d=>d.system.details.type.value==="dragon" || d.system.identifier==="tarrasque")){
        const byId=new Map(d.items.map(i=>[i._id,i.system.identifier]))
        for(const i of d.items)i.name="Другое имя"
        for(const x of adapt(d).actions){
            if(x.type!=="save" && !x.srd?.dragonBreath && x.srd?.key!=="frightful-presence") continue
            const k=byId.get(x.sourceId),dragon=d.system.details.type.value==="dragon"
            const breathsHere=dragon && /breath/.test(k),presence=dragon && k==="frightful-presence"
            assert.equal(wardSave(a,x),breathsHere || presence,d.name+" "+k)
            if(x.srd?.dragonBreath) second++
            else if(breathsHere) breaths++
            else if(presence) presences++
            else other++
        }
    }
    assert.deepEqual([breaths,presences,second],[41,20,20])
    assert.ok(other>20)
    for(const alter of [
        (d,i)=>i._stats.compendiumSource="Compendium.foreign.items.Item.bGSW8IuWURWiWtxr",
        (d,i)=>i.system.source.rules="2024",
        d=>d._stats.compendiumSource="Compendium.foreign.monsters.Actor.M4eX4Mu5IHCr3TMf",
        d=>d.system.details.type.value="fiend",
        d=>d.system.source.rules="2024"
    ]){
        const d=await rawMonster("Adult Red Dragon")
        alter(d,d.items.find(i=>i.system.identifier==="fire-breath"))
        assert.ok(!wardSave(a,breath(adapt(d))))
    }
})

check("dragon scale mail protects actual rolls and their AI estimate, including the repeat fear save",async()=>{
    const c=await encounter("Adult Red Dragon","Frightful Presence",[],[mail()])
    const {actor,target,sim,state,roller,roundStats}=c
    const modes=[]
    roller.d20Result=m=>{modes.push({...m});return {value:1,mode:"normal",rolls:[1]}}
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction(c))
    srdEvent({...c,actor:target},"end")
    assert.deepEqual(modes.map(x=>x.advantage),[true,true])
    actor.actionSlotsRemaining=1
    const x=breath(actor)
    actor.actions=[x]
    x.saveDC=13
    const score=()=>sim.bestReachableActionScoreAfterMovement(state,actor)
    const protectedScore=score()
    const hit=()=>sim.resolveSaveDamage(state,actor,target,x,roller,roundStats,[{type:"fire",amount:10,total:10}])
    hit()
    assert.equal(modes.at(-1).advantage,true)
    state.options.useAdvantage=false
    assert.ok(protectedScore>0 && score()>protectedScore)
    hit()
    assert.equal(modes.at(-1).advantage,false)
})

check("dragon scale magic is absent during merged forms and returns with its source",()=>{
    const a=owner([mail({dragonType:"red"})],"druid"),c=trial(a,monster("other","humanoid"))
    c.key="wild-shape"
    c.action={name:c.key,id:c.key,srd:{key:c.key}}
    assert.ok(transform(c,a))
    assert.ok(!a.srd.wards?.dragonScale && !ward(a))
    assert.equal(hit(11,"fire",a),11)
    detach(c,a.srdEffects.find(e=>e.form))
    assert.equal(hit(11,"fire",a),5)
    assert.ok(a.srd.wards.dragonScale)
})
