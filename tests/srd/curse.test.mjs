import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdEvent, srdTargets, srdActionScore } from "../../scripts/srd/effects.mjs"
import { applyCondition, effect, has } from "../../scripts/srd/core.mjs"
import { checkMode } from "../../scripts/srd/checks.mjs"
import { fighter, setup } from "./duel.mjs"

const blade=()=>new CombatActionModel({name:"Клинок",type:"attack",range:5,damageFormula:"4",damageType:"slashing",
    attackBonus:12,tags:["weaponAttack","melee"]})
const double=()=>new CombatActionModel({...blade(),attacks:[blade(),blade()]})
const spell=(actor,key)=>actor.actions.find(a=>a.srd?.key===key)
const hit=(ctx,attacker,target=ctx.target)=>ctx.sim.resolveAttackDamage(ctx.state,attacker,target,blade(),ctx.roller,ctx.roundStats)
function control(key,level) {
    const ctx=setup([key])
    ctx.actor.spellSlots={[level]:{value:1,max:1}}
    ctx.target.srd.kind=key==="dominate-beast"?"beast":"humanoid"
    ctx.state.srdTurn=1
    return ctx
}
test("Dominate uses the actual slot for all three variants and resets the original team on ending",()=>{
    for(const [key,base] of [["dominate-beast",4],["dominate-person",5],["dominate-monster",8]]) {
        for(let slot=base;slot<=9;slot++) {
            const ctx=control(key,slot)
            const {actor,target,sim,state}=ctx
            assert.ok(resolveSrdAction(ctx))
            const entry=effect(target,key)
            assert.equal(entry.remaining,key==="dominate-monster" ? (slot===8 ? 600 : 4800) : [10,100,600,4800][Math.min(3,slot-base)])
            assert.equal(target.team,actor.team)
            assert.equal(actor.spellSlots[slot].value,0)
            sim.endConcentration(state,actor)
            assert.equal(target.team,"enemy")
            assert.ok(!has(target,"charmed"))
        }
    }
})
test("Charm bars direct attacks on the source even on an abstract map, unaffected actors can still be attacked",()=>{
    const other=fighter("ally","party")
    const ctx=setup(["charm-person"],[],[other])
    const {actor,target,sim,state}=ctx
    target.srd.kind="humanoid"
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!sim.canTarget(state,target,actor,blade()))
    assert.ok(!hit(ctx,target,actor))
    assert.equal(actor.currentHP,actor.maxHP)
    assert.ok(hit(ctx,target,other))
    assert.equal(other.currentHP,other.maxHP-4)
    assert.ok(hit(ctx,actor))
    assert.ok(!has(target,"charmed") && hit(ctx,target,actor))
})
test("Modify Memory cannot target a creature immune to charm and breaks on targeting even without damage",()=>{
    for(const mode of ["damage","save","heal"]) {
        const ctx=setup(["modify-memory","hold-person"])
        const {actor,target,state,sim,roller,roundStats}=ctx
        target.srd.kind="humanoid"
        target.conditionImmunities=["charmed"]
        assert.equal(srdTargets(ctx).length,0)
        target.conditionImmunities=[]
        assert.ok(resolveSrdAction(ctx))
        assert.ok(has(target,"incapacitated") && has(target,"charmed"))
        if (mode==="damage") hit(ctx,actor)
        if (mode==="save") {
            const helper=fighter("helper","party",["blindness-deafness"])
            state.combatants.push(helper)
            target.saveBonuses.con=50
            assert.ok(resolveSrdAction({...ctx,actor:helper,action:spell(helper,"blindness-deafness")}))
        }
        if (mode==="heal") {
            const helper=fighter("helper","enemy",["healing-word"])
            state.combatants.push(helper)
            target.currentHP--
            assert.ok(resolveSrdAction({...ctx,actor:helper,action:spell(helper,"healing-word")}))
        }
        assert.ok(!has(target,"charmed") && !has(target,"incapacitated") && !actor.concentration,mode)
    }
})
test("two different spells by the same source can both maintain one condition until separately removed",()=>{
    const ctx=setup(["modify-memory"])
    const {actor,state,sim,target}=ctx
    assert.ok(applyCondition(ctx,target,"incapacitated",{id:"other",tags:["feature"]}))
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.conditions.filter(c=>c.id==="incapacitated").length,2)
    sim.endConcentration(state,actor)
    assert.equal(target.conditions.find(c=>c.id==="incapacitated")?.sourceActionId,"other")
})
test("Bestow Curse uses actual duration, leaves existing concentration intact from fifth level and costs one slot",()=>{
    for(const [slot,rounds] of [[3,10],[4,100],[5,4800],[6,4800],[7,14400],[8,14400],[9,Infinity]]) {
        const ctx=control("bestow-curse",slot)
        const {actor,target}=ctx
        actor.concentration={id:"original"}
        const score=srdActionScore(ctx)
        assert.equal(score>0,slot>=5)
        assert.equal(actor.spellSlots[slot].value,1)
        assert.ok(resolveSrdAction(ctx))
        const curse=effect(target,"bestow-curse")
        assert.equal(curse.remaining,rounds)
        assert.equal(!!curse.concentrationId,slot<5)
        assert.equal(actor.concentration.id==="original",slot>=5)
        assert.equal(actor.spellSlots[slot].value,0)
    }
})
test("the chosen curse on an ability affects only its saves and checks",()=>{
    const ctx=control("bestow-curse",3)
    const {actor,target}=ctx
    actor.actions.push(spell(fighter("s","party",["fireball"]),"fireball"))
    assert.ok(resolveSrdAction(ctx))
    for(const ability of ["dex","str","wis"]) {
        const mode={}
        srdEvent({...ctx,actor:target},"saveMode",{ability,mode})
        assert.equal(!!mode.disadvantage,ability==="dex")
        assert.equal(!!checkMode(ctx,target,ability).disadvantage,ability==="dex")
    }
})
test("an endangered caster forces disadvantage on attacks against themselves, not the whole group",()=>{
    const ctx=control("bestow-curse",3)
    const {actor,target}=ctx
    actor.currentHP=1
    target.actions.push(blade())
    assert.ok(resolveSrdAction(ctx))
    for(const victim of [actor,fighter("ally","party")]) {
        const mode={}
        srdEvent({...ctx,actor:target},"attackMode",{mode,action:blade(),target:victim})
        assert.equal(!!mode.disadvantage,victim===actor)
    }
})
test("a powerful attacker may lose the action after a failed turn save while retaining movement and bonus action",()=>{
    const ctx=control("bestow-curse",3)
    const {target}=ctx
    target.actions.push(double())
    assert.ok(resolveSrdAction(ctx))
    target.actionSlotsRemaining=1
    srdEvent({...ctx,actor:target},"start")
    assert.equal(target.actionSlotsRemaining,0)
    assert.ok(!target.bonusSpent && target.speed>0)
    target.actionSlotsRemaining=1
    target.saveBonuses.wis=30
    srdEvent({...ctx,actor:target},"start")
    assert.equal(target.actionSlotsRemaining,1)
    assert.ok(effect(target,"bestow-curse"))
})
test("curse necrotic dice belong only to the caster and obey resistance, critical hits and saving throws",()=>{
    const ctx=control("bestow-curse",3)
    const {actor,target}=ctx
    actor.actions.push(double())
    assert.ok(resolveSrdAction(ctx))
    target.resistances=["necrotic"]
    assert.ok(hit(ctx,actor))
    assert.equal(target.maxHP-target.currentHP,5)
    const other=fighter("other","party")
    assert.ok(hit(ctx,other))
    assert.equal(target.maxHP-target.currentHP,9)
    const parts=srdEvent(ctx,"attack",{action:blade(),target,critical:true})
    assert.deepEqual(parts,[{formula:"1d8",type:"necrotic"}])
    assert.equal(ctx.roller.roll(parts[0].formula,{critical:true}),4)
    target.saveBonuses.dex=30
    const save=spell(fighter("mage","party",["fireball"]),"fireball")
    save.range=150
    actor.spellSlots[3].value=1
    target.resistances=[]
    target.position.x=10
    const before=target.currentHP
    assert.ok(resolveSrdAction({...ctx,action:save}))
    assert.equal(before-target.currentHP,9)
})
