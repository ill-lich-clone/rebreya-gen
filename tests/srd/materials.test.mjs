import test from "node:test"
import assert from "node:assert/strict"
import { item, setup } from "./duel.mjs"
import { resolveSrdAction } from "../../scripts/srd/effects.mjs"
import { canPay } from "../../scripts/combat/resources.mjs"

const kit=(key,supply,consumed=true,other={})=>item(key,{properties:["vocal","somatic","material"],
    materials:{cost:100,consumed,supply},...other})
function build(spell,...other){
    const c=setup([spell,...other])
    const action=c.actor.actions.find(a=>a.sourceId===spell.id)
    return {...c,action,available:()=>c.sim.isActionAvailable(action,c.state.options,c.actor)}
}

test("zero supply blocks a required kit and preserves the slot, a focus is enough for ordinary material",()=>{
    for(const [cost,consumed,ok] of [[100,true,false],[0,true,false],[100,false,false],[0,false,true]]) {
        const ctx=build(kit("stoneskin",0,consumed,{materials:{cost,consumed,supply:0}}))
        assert.equal(ctx.available(),ok)
        if(ok) continue
        assert.equal(resolveSrdAction(ctx),false)
        assert.equal(ctx.actor.spellSlots[4].value,2)
        assert.equal(ctx.actor.actionSlotsRemaining,1)
    }
})

test("a consumed kit is actually paid once and belongs to one run only",()=>{
    const spell=kit("stoneskin",1)
    const ctx=build(spell)
    const {action,actor}=ctx,copy=actor.cloneForRun(1)
    assert.equal(ctx.available(),true)
    assert.equal(resolveSrdAction(ctx),true)
    assert.equal(actor.spellSlots[4].value,1)
    assert.equal(canPay(actor,action),false)
    assert.equal(canPay(copy,action),true)
    assert.equal(spell.system.materials.supply,1)
    assert.equal(actor.pools[action.costs[0].key],0)
    assert.equal(Object.keys(actor.resourceUses).filter(k=>k.includes("компонент")).length,1)
})

test("a reusable kit such as a pair of rings must be present and never records spending",()=>{
    const ctx=build(kit("warding-bond",1,false))
    const {actor,action,sim}=ctx
    assert.equal(action.costs.length,1)
    for(let i=0;i<2;i++){
        assert.equal(canPay(actor,action),true)
        sim.consumeAction(actor,action)
        assert.equal(actor.pools[action.costs[0].key],1)
    }
    assert.equal(Object.keys(actor.resourceUses).some(k=>k.includes("компонент")),false)
})

test("an explicit material activity shares the quantity across spells and replaces the generic supply",()=>{
    const activities={cast:{type:"utility",consumption:{targets:[{type:"material",target:"dust",value:"2"}]}}}
    const inventory={id:"dust",type:"loot",name:"Пыль",system:{quantity:3}}
    const ctx=build(kit("stoneskin",0,true,{activities}),kit("greater-restoration",5,true,{activities}),inventory)
    const {actor,action}=ctx
    assert.equal(action.costs.length,1)
    assert.equal(action.costs[0].key,"quantity:dust")
    assert.equal(resolveSrdAction(ctx),true)
    assert.equal(actor.pools["quantity:dust"],1)
    assert.equal(actor.resourceUses["Пыль"],2)
    assert.equal(canPay(actor,actor.actions.find(a=>a.srd?.key==="greater-restoration")),false)
    assert.equal(inventory.system.quantity,3)
    assert.equal(build(kit("stoneskin",5,true,{activities})).available(),false)
})

test("a free forward cast and metamagic share a material component with the paid variant",()=>{
    const activities={base:{type:"utility",_id:"base"},free:{type:"forward",activity:{id:"base"},consumption:{spellSlot:false,targets:[]}}}
    const {actor,sim}=build(kit("stoneskin",1,true,{activities}),"font-of-magic","quickened-spell")
    const variants=actor.actions.filter(a=>a.sourceId==="stoneskin")
    const free=variants.find(a=>!a.consumesSpellSlot)
    assert.ok(free && variants.some(a=>a.actionSlot==="bonus"))
    assert.ok(variants.every(a=>canPay(actor,a)))
    sim.consumeAction(actor,free)
    assert.equal(actor.spellSlots[4].value,2)
    assert.ok(variants.every(a=>!canPay(actor,a)))
})

test("Project Image still needs its reusable replica on the 2014 UUID where cost is zero",()=>{
    const copy=item("project-image",{properties:["material"],materials:{supply:0,cost:0,consumed:false}})
    assert.equal(build(copy).available(),false)
    copy.system.materials.supply=1
    const ctx=build(copy)
    assert.equal(ctx.available(),true)
    assert.equal(ctx.action.costs[0].cost,0)
})

test("a missing supply on a legacy source is reported without removing it",()=>{
    const ctx=build(kit("stoneskin",undefined))
    assert.equal(ctx.available(),true)
    assert.ok(ctx.actor.warnings.some(w=>/не указан запас/i.test(w)))
})

test("Archdruid ignores only costless unconsumed materials and only on druid spells",()=>{
    for(const [cost,consumed,sourceClass,expected] of [[100,true,"druid",true],[0,true,"druid",true],[0,false,"druid",false],[0,false,"wizard",true]]) {
        const ctx=build(kit("stoneskin",1,consumed,{sourceClass,materials:{cost,consumed,supply:1}}),"archdruid")
        ctx.actor.srdSilenced=true
        const {vocal,somatic,material}=ctx.action.srd
        assert.deepEqual([vocal,somatic,material],[sourceClass==="wizard",sourceClass==="wizard",expected])
        assert.equal(ctx.available(),sourceClass!=="wizard")
    }
})

test("Wild Shape allows only druid spells without remaining material requirements",()=>{
    for(const arch of [false,true]){
        const {actor,...ctx}=setup(["wild-shape","beast-spells",...(arch?["archdruid"]:[]),
            kit("stoneskin",1),kit("shillelagh",0,false,{materials:{cost:0,consumed:false,supply:0}}),
            item("healing-word",{properties:["vocal"]}),item("fire-bolt",{sourceClass:"wizard"})])
        actor.srd.classes.druid=arch ? 20:18
        assert.ok(resolveSrdAction({...ctx,actor}))
        assert.deepEqual(actor.actions.filter(a=>a.tags.includes("spell")).map(a=>a.srd.key).sort(),
            arch?["healing-word","shillelagh"]:["healing-word"])
    }
})
