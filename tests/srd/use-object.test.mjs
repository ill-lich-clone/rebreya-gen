import test from "node:test"
import assert from "node:assert/strict"
import { readPacks } from "../heroes/srd-fixture.mjs"
import { setup,fighter } from "./duel.mjs"
import { resolveSrdAction,srdEvent,srdTargets } from "../../scripts/srd/effects.mjs"
import { effect } from "../../scripts/srd/core.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"

const {items}=await readPacks(["items"])
function equipment(id,spent=0,quantity=1) {
    const doc=structuredClone(items.find(i=>i.system.identifier===id))
    doc.id=doc._id
    doc._stats={...doc._stats,compendiumSource:"Compendium.dnd5e.items.Item."+doc.id}
    doc.system.quantity=quantity
    doc.system.uses.spent=spent
    doc.system.equipped=false
    return doc
}
const unstable=()=>fighter("bleeding","party",[],{currentHP:0,deathFailures:2,lifeState:"unstable"})
const use=(actor,key,slot="action")=>actor.actions.find(a=>a.srd?.key===key && a.actionSlot===slot)
const hit=new CombatActionModel({id:"hit",name:"hit",type:"attack",attackBonus:18,damageFormula:"1d4",range:5})

test("Fast Hands can stabilize an ally before an ordinary attack. The two slots draw from a single kit",()=>{
    const kit=equipment("healers-kit",9), before=structuredClone(kit)
    const ally=unstable()
    const {actor,target,sim,state,roller,roundStats}=setup(["fast-hands",kit],[],[ally])
    actor.actions.push(hit)
    const early=use(actor,"healers-kit","bonus"), main=use(actor,"healers-kit")
    assert.ok(early && main)
    assert.equal(early.costs[0].key,main.costs[0].key)
    assert.equal(early.costs[0].remaining,1)
    assert.ok(sim.chooseAction(state,actor,{slot:"bonus",phase:"preAction"})===early)
    sim.runTurn(state,actor,roller,roundStats)
    assert.equal(ally.lifeState,"stable")
    assert.equal(ally.currentHP,0)
    assert.equal(ally.deathFailures,0)
    assert.equal(actor.pools[main.costs[0].key],0)
    assert.equal(actor.bonusSpent,true)
    assert.ok(target.damageTaken>0)
    assert.ok(!sim.isActionAvailable(main,state.options,actor))
    assert.deepEqual(kit,before)
})

test("a character without Fast Hands uses a full action. Empty kits, stable allies and other editions are not eligible",()=>{
    for (const other of [false,true]){
        const kit=equipment("healers-kit",other?0:10)
        if (other) kit.system.source.rules="2024"
        const {actor}=setup([kit])
        assert.ok(!use(actor,"healers-kit"))
    }
    const ally=unstable()
    const ctx=setup([equipment("healers-kit",9,2)],[],[ally])
    const {actor}=ctx
    actor.actionSlotsRemaining=1
    ctx.action=use(actor,"healers-kit")
    assert.ok(ctx.action && !use(actor,"healers-kit","bonus"))
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
    assert.equal(actor.pools[ctx.action.costs[0].key],10)
    assert.equal(srdTargets(ctx).length,0)
})

test("magical activation never inherits the thief's ordinary object bonus and Slow prevents two actions",()=>{
    for (const tags of [["magicItem"],["spell"],["potion"],[]]){
        const {actor,sim}=setup(["fast-hands"])
        actor.actionSlotsRemaining=1
        actor.srdSlowed=tags.length===0
        sim.consumeAction(actor,{name:"device",tags:["useObject",...tags],actionSlot:"action"})
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(!!actor.bonusSpent,actor.srdSlowed)
    }
})

test("antitoxin helps only against poison for one hour, excludes undead and constructs, and does not remove poisoning",()=>{
    for (const kind of ["humanoid","undead","construct"]){
        const ctx=setup(["fast-hands",equipment("antitoxin")])
        const {actor}=ctx
        actor.srd.kind=kind
        actor.conditions.push({id:"poisoned"})
        ctx.action=use(actor,"antitoxin","bonus")
        assert.ok(ctx.action)
        assert.equal(srdTargets(ctx).length,kind==="humanoid"?1:0)
        if (kind!=="humanoid") continue
        assert.ok(resolveSrdAction(ctx))
        assert.ok(actor.conditions.some(c=>c.id==="poisoned"))
        assert.equal(effect(actor,"antitoxin").remaining,600)
        for(const action of [{damageType:"poison"},{conditionPayload:{id:"poisoned"}},{damageParts:[{type:"poison"}]},{damageType:"acid"}]){
            const mode={}
            srdEvent(ctx,"saveMode",{action,mode,ability:"con"})
            assert.equal(!!mode.advantage,action.damageType!=="acid")
        }
        assert.equal(srdTargets(ctx).length,0)
    }
})

test("mundane items cannot grant free copies of magic activations or extra healing",()=>{
    const fake=equipment("healers-kit")
    fake.system.properties=["mgc"]
    const {actor}=setup(["fast-hands",fake])
    assert.ok(!actor.actions.some(a=>a.tags.includes("useObject")))
})

test("Use Magic Device waives class prerequisites without inventing a casting ability, attunement or charges",async()=>{
    const {FoundryActorAdapter}=await import("../../scripts/foundry-actor-adapter.mjs")
    const {item}=await import("./duel.mjs")
    const staff=equipment("staff-of-fire",7)
    staff.system.equipped=true
    const doc={id:"rogue",type:"character",name:"Rogue",
        items:[item("use-magic-device"),staff],
        system:{abilities:{int:{value:20,mod:5}},attributes:{hp:{max:20,value:20},prof:5}}}
    const read=()=>FoundryActorAdapter.fromActor(doc,{team:"party"})
    assert.ok(!use(read(),"fireball"))
    staff.system.attuned=true
    const thief=read(), ball=use(thief,"fireball")
    assert.ok(ball && ball.tags.includes("magicItem"))
    assert.equal(ball.srd.castMod,0)
    assert.equal(ball.saveDC,8+thief.proficiencyBonus)
    assert.equal(ball.attackBonus,thief.proficiencyBonus)
    assert.equal(ball.costs[0].remaining,3)
    assert.equal(ball.actionSlot,"action")
    doc.system.attributes.spellcasting="int"
    const mage=read()
    assert.equal(use(mage,"fireball").srd.castMod,5)
    assert.equal(use(mage,"fireball").saveDC,13+mage.proficiencyBonus)
    doc.items=[staff]
    assert.ok(!use(read(),"fireball"))
})
