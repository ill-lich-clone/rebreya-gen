import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {treat,treatmentsFor} from "../../scripts/srd/restoration.mjs"
import {fighter} from "./duel.mjs"
const conditions=c=>c.target.conditions.map(x=>x.id).sort()
const poison=["poisoned"]
const asleep=["poisoned","unconscious"]

check("drow bolts use the actual save margin, repeat without spending poison and wake on the next damage",async()=>{
    const c=await encounter("Drow","Hand Crossbow")
    assert.equal(c.actor.actions.filter(x=>x.sourceId===c.action.sourceId).length,1)
    c.attack(18,13)
    assert.deepEqual(conditions(c),[])
    c.attack(18,9)
    assert.deepEqual(conditions(c),poison)
    c.attack(18,8)
    assert.deepEqual(conditions(c),asleep)
    assert.equal(c.actor.resourcesUsed,3)
    c.sim.applyDamage(c.state,c.actor,c.target,c.action,1,c.roundStats,{roller:c.roller})
    assert.deepEqual(conditions(c),poison)
    c.attack(18,2)
    assert.deepEqual(conditions(c),asleep)
    treat(c,c.target,treatmentsFor(c.target,"lesser-restoration"))
    assert.deepEqual(conditions(c),[])
    assert.equal(c.state.srdWakeable.size,0)
    assert.equal(c.actor.resourcesUsed,4)
})
check("a sprite uses the total save result. Waking a friend costs an action and leaves poison",async()=>{
    const ally=fighter("helper","party",[],{position:{x:1,y:2}})
    const c=await encounter("Sprite","Shortbow")
    c.target.saveBonuses.con=2
    c.attack(17,4)
    assert.deepEqual(conditions(c),poison)
    c.attack(17,3)
    assert.deepEqual(conditions(c),asleep)
    c.state.combatants.push(ally)
    assert.ok(c.event({...c,actor:ally},"wakeAlly"))
    assert.deepEqual(conditions(c),poison)
    assert.ok(ally.turnActionSpent)
    assert.equal(c.actor.resourcesUsed,2)
})
check("immunity to poison prevents linked slumber, and timed effects expire without a successful save",async()=>{
    const d=await encounter("Drow","Hand Crossbow")
    d.target.conditionImmunities.push("poisoned")
    d.attack(15,1)
    assert.deepEqual(conditions(d),[])
    const c=await encounter("Deep Gnome","Poisoned Dart")
    c.attack(18,1)
    assert.deepEqual(conditions(c),poison)
    c.roller.d20=()=>1
    for(let n=0;n<9;n++) c.sim.expireActiveEffects(c.target,c.state,c.roller)
    assert.deepEqual(conditions(c),poison)
    c.sim.expireActiveEffects(c.target,c.state,c.roller)
    assert.deepEqual(conditions(c),[])
})

check("a translated SRD item uses the same poisonous shot and DC",async()=>{
    const {rawMonster}=await import("./monster-fixture.mjs")
    const {FoundryActorAdapter}=await import("../../scripts/foundry-actor-adapter.mjs")
    for(const [name,key,dc] of [["Drow","hand-crossbow",13],["Sprite","shortbow",10],["Deep Gnome","poisoned-dart",12]]){
        const doc=await rawMonster(name)
        const bow=doc.items.find(i=>i.system.identifier===key)
        bow.name="Локализованное название"
        bow.system.description.value="При попадании цель совершает спасбросок."
        for(const a of Object.values(bow.system.activities)) {a.name="Действие";a.activation.condition="При попадании"}
        const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
        const rows=actor.actions.filter(x=>x.sourceId===bow.id)
        assert.equal(rows.length,1,name)
        assert.equal(rows[0].hitSave?.condition,"poisoned",name)
        assert.equal(rows[0].hitSave?.dc,dc,name)
        if (name!=="Deep Gnome") assert.ok(rows[0].hitSave.sleep)
    }
})

check("Sleep margins use the replacement saving throw, even if the reroll still failed",async()=>{
    for (const [first,next,expected] of [[6,10,poison],[12,8,asleep],[5,13,[]]]) {
        const c=await encounter("Drow","Hand Crossbow",[],["indomitable"])
        c.target.srd.poolKeys.indomitable="indomitable"
        c.target.pools.indomitable=1
        c.attack(18,first,next)
        assert.equal(c.target.pools.indomitable,0)
        assert.deepEqual(conditions(c),expected)
    }
})
