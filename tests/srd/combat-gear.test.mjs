import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel as Action } from "../../scripts/combat-simulator.mjs"
import { applyEquipment,castEquipment,equipmentEvent } from "../../scripts/srd/equipment.mjs"
import { effect,detach } from "../../scripts/srd/core.mjs"
import { resolveSrdAction,srdTargets,srdEvent } from "../../scripts/srd/effects.mjs"
import { setup,fighter,item } from "./duel.mjs"

const gear=(id,baseItem="quarterstaff",material="wood",other={})=>({
    id,name:id,type:"weapon",system:{identifier:id,type:{value:"simpleM",baseItem},equipped:true,material,...other}
})
const attack=(id,plus=0,ranged=false)=>new Action({
    id:id+(ranged?"-r":""),sourceId:id,name:id,type:"attack",range:ranged?30:5,
    attackBonus:5+plus,tags:["weaponAttack",ranged?"ranged":"melee","str"],
    damageParts:[{formula:"(1d6+1)+"+plus,type:"bludgeoning"},{formula:"1d4",type:"fire"}]
})
function equip(ctx,items,actions,features=[]) {
    const doc={system:{},items}
    const before=structuredClone(doc)
    ctx.actor.actions.push(...actions)
    applyEquipment(ctx.actor,doc,new Map(features.map(key=>[key,item(key)])),Action)
    assert.deepEqual(doc,before)
    return doc
}

test("Pact weapon appears on an action, is proficient, has its own extra attack and ends on death",()=>{
    for (const extra of [false,true]){
        const keys=["pact-of-the-blade","lifedrinker",...(extra?["thirsting-blade"]:[])]
        const ctx=setup(keys)
        const {sim,state,actor,target}=ctx
        actor.actionSlotsRemaining=1
        assert.ok(ctx.action)
        assert.equal(sim.chooseAction(state,actor)?.id,ctx.action.id)
        assert.ok(resolveSrdAction(ctx))
        const weapon=actor.actions.find(a=>a.tags.includes("pact-weapon"))
        assert.ok(weapon && weapon.tags.includes("magicWeapon"))
        assert.equal(weapon.attackBonus,actor.proficiencyBonus+actor.abilityMods.dex)
        assert.equal(weapon.attacks.length,extra?2:1)
        assert.equal(actor.actionSlotsRemaining,0)
        assert.deepEqual(equipmentEvent(ctx,"attack",{action:weapon,target}),[{type:"necrotic",formula:"3"}])
        assert.equal(srdTargets(ctx).length,0)
        assert.equal(sim.chooseAction(state,actor),null)
        actor.actionSlotsRemaining=1
        assert.equal(sim.chooseAction(state,actor)?.id,weapon.id)
        actor.dead=true
        srdEvent(ctx,"drop")
        assert.ok(!actor.actions.includes(weapon))
    }
})

test("marked equipped Pact weapon beats inventory order. A bow plus a shield leaves no empty hand",()=>{
    const marked=gear("bound")
    marked.flags={dnd5e:{pactWeapon:true}}
    const keys=["pact-of-the-blade"]
    for(const full of [false,true]){
        const ctx=setup(keys)
        const items=full?[gear("ranged","longbow","wood",{type:{value:"martialR"},properties:["two"]}),
            {type:"equipment",system:{type:{value:"shield"},equipped:true}}]:[gear("first"),marked]
        equip(ctx,items,full?[attack("ranged",0,true)]:[attack("bound"),attack("first")],keys)
        assert.ok(ctx.action)
        assert.equal(srdTargets(ctx).length,0)
        assert.equal(ctx.actor.actions.find(a=>a.tags.includes("pact-weapon"))?.sourceId,full?undefined:"bound")
    }
})

test("Shillelagh retains the weapon bonus and secondary damage. It never changes ranged actions or nonwooden items",()=>{
    const ctx=setup(["shillelagh"])
    const {actor}=ctx
    const items=[gear("metal","club","iron"),gear("basic"),gear("plus","quarterstaff","wood",{magicalBonus:2})]
    const doc=equip(ctx,items,[attack("metal",4),attack("basic"),attack("plus",2),attack("plus",2,true)],["shillelagh"])
    const originals=[...actor.actions], initial=structuredClone(doc)
    assert.equal(actor.srd.shillelagh,"plus")
    assert.ok(resolveSrdAction(ctx))
    const boosted=actor.actions.find(a=>a.id==="plus")
    assert.equal(boosted.attackBonus,actor.proficiencyBonus+actor.srd.mod+2)
    assert.equal(boosted.averageDamage,4.5+actor.srd.mod+2+2.5)
    assert.deepEqual(boosted.attacks[0].damageParts[1],{formula:"1d4",type:"fire"})
    for (const original of originals) if (original.id!=="plus") assert.ok(actor.actions.includes(original))
    assert.deepEqual(doc,initial)
    detach(ctx,effect(actor,"shillelagh"))
    assert.ok(originals.every(a=>actor.actions.includes(a)))
})

test("Shillelagh may keep the higher strength and cannot latch onto an unusable action",()=>{
    const ctx=setup(["shillelagh"])
    const {actor}=ctx
    actor.srd.mod=ctx.action.srd.castMod=-1
    equip(ctx,[gear("club","club"),gear("stowed","club","wood",{equipped:false})],[attack("club"),attack("stowed",4)],["shillelagh"])
    castEquipment(ctx,[actor])
    const a=actor.actions.find(a=>a.id==="club")
    assert.equal(a.attackBonus,5)
    assert.equal(a.averageDamage,8)
    const no=setup(["shillelagh"])
    equip(no,[gear("none")],[],["shillelagh"])
    assert.equal(srdTargets(no).length,0)
})

test("a conjured blade survives unconsciousness but expires on the last failed death save",()=>{
    const ctx=setup(["pact-of-the-blade"])
    const {actor,sim,state}=ctx
    assert.ok(resolveSrdAction(ctx))
    actor.currentHP=0
    actor.lifeState="unstable"
    actor.deathFailures=2
    srdEvent(ctx,"drop")
    assert.ok(actor.srd.createdPact)
    sim.rollDeathSave(state,actor,{d20:()=>4})
    assert.equal(actor.lifeState,"dead")
    assert.ok(!actor.srd.createdPact && !actor.actions.some(a=>a.tags.includes("pact-weapon")))
})

test("a summoned pact weapon occupies a hand. With a free hand Thirsting Blade still finishes a grapple",()=>{
    for (const shield of [true,false]) {
        const guard={id:"shield",type:"equipment",system:{type:{value:"shield"},equipped:true}}
        const ctx=setup(["pact-of-the-blade","thirsting-blade","grappler",...(shield?[guard]:[])])
        assert.ok(resolveSrdAction(ctx))
        assert.equal(!!ctx.actor.srd.handsFull,shield)
        ctx.actor.actionSlotsRemaining=1
        ctx.actor.srd.grappleBonus=30
        ctx.action=ctx.actor.actions.find(a=>a.srd?.key==="grappler")
        ctx.target.AC=4
        assert.equal(resolveSrdAction(ctx),!shield)
        assert.equal(ctx.target.damageTaken>0,!shield)
        ctx.actor.dead=true
        srdEvent(ctx,"drop")
        assert.ok(!ctx.actor.srd.handsFull)
    }
})
test("an explicitly bound magical ranged item has priority over an ordinary melee fallback",()=>{
    const keys=["pact-of-the-blade","thirsting-blade"]
    const ctx=setup(keys)
    const marked=gear("bound","longbow","wood",{type:{value:"martialR",baseItem:"longbow"},properties:["mgc","two"]})
    marked.flags={dnd5e:{pactWeapon:true}}
    equip(ctx,[gear("club"),marked],[attack("club"),attack("bound",1,true)],keys)
    assert.equal(ctx.actor.srd.pactWeapon,"bound")
    assert.equal(ctx.actor.actions.find(a=>a.tags.includes("pact-weapon"))?.sourceId,"bound")
})

test("Shillelagh switches the strike ability and expires when the staff is lost in a new form",async()=>{
    const ctx=setup(["shillelagh","wild-shape"])
    const {actor}=ctx
    actor.srd.classes.druid=9
    equip(ctx,[gear("staff")],[attack("staff")],["shillelagh"])
    const original=actor.actions.find(a=>a.id==="staff")
    assert.ok(resolveSrdAction(ctx))
    const changed=actor.actions.find(a=>a.id==="staff")
    assert.ok(!changed.tags.includes("str") && changed.tags.includes("int"))
    assert.ok(!changed.attacks[0].tags.includes("str") && changed.attacks[0].tags.includes("int"))
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const action=actor.actions.find(a=>a.srd?.key==="wild-shape")
    assert.ok(transform({...ctx,key:"wild-shape",action},actor))
    assert.ok(!effect(actor,"shillelagh"))
    detach(ctx,effect(actor,"wild-shape"))
    assert.ok(actor.actions.includes(original))
})
