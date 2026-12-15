import test from "node:test"
import assert from "node:assert/strict"
import { verticalScene } from "./vertical-scene.mjs"
import { setup,fighter,item } from "./duel.mjs"
import { effect,has,attach,detach,applyCondition,srdCanTarget } from "../../scripts/srd/core.mjs"
import { resolveSrdAction,srdTargets,srdEvent } from "../../scripts/srd/effects.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { checkMode } from "../../scripts/srd/checks.mjs"
import { takeTurnSight } from "../../scripts/combat/scene-combat.mjs"

const pick=(actor,key)=>actor.actions.find(a=>a.srd?.key===key)
function spendMinute(ctx) {
    const {actor,state,action}=ctx
    const slot=actor.spellSlots[action.spellLevel].value
    for(let i=0;i<10;i++){
        actor.actionSlotsRemaining=1
        state.srdTurn=i+1
        state.round=i+1
        assert.ok(resolveSrdAction(ctx),"round "+(i+1))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.spellSlots[action.spellLevel].value,slot-Number(i===9))
    }
}

test("Feeblemind reduces mental modifiers and saves yet preserves training, blocks activations and speech, Heal unwinds only this effect",()=>{
    const ctx=setup(["befuddlement","command"],["fire-bolt"])
    const {actor,target,state,sim}=ctx
    const friend=fighter("friend","enemy",["heal"])
    state.combatants.push(friend)
    target.srd.intelligence=20
    target.saveBonuses.int=9
    target.saveBonuses.cha=7
    target.srd.languages=["common"]
    target.srd.otherLanguages=true
    const potion=new CombatActionModel({type:"heal",healingFormula:"2d4+2",tags:["magicItem","potion"]})
    const attack=new CombatActionModel({type:"attack",attackBonus:3,damageFormula:"3",tags:["magicWeapon","weaponAttack","melee","str"]})
    target.actions.push(potion,attack)
    const available=a=>sim.isActionAvailable(a,state.options,target)
    const initial=structuredClone({saves:target.saveBonuses,mods:target.abilityMods,srd:target.srd})
    assert.ok(resolveSrdAction(ctx))
    const entry=effect(target,"befuddlement")
    assert.ok(entry)
    assert.equal(target.srd.intelligence,1)
    for(const ability of ["int","cha"]){
        assert.equal(target.abilityMods[ability],-5)
        assert.equal(target.saveBonuses[ability],-1)
    }
    assert.equal(target.srd.skills.inv.total,initial.srd.skills.inv.total-10)
    assert.equal(target.srd.investigation,target.srd.skills.inv.total)
    assert.equal(target.srd.spellDC,initial.srd.spellDC-10)
    assert.equal(available(pick(target,"fire-bolt")),false)
    assert.equal(available(potion),false)
    assert.equal(available(attack),true)
    assert.equal(srdTargets({...ctx,action:pick(actor,"command")}).includes(target),false)
    assert.ok(resolveSrdAction({...ctx,actor:friend,action:pick(friend,"heal")}))
    assert.equal(available(potion),true)
    assert.ok(!effect(target,"befuddlement"))
    assert.deepEqual({saves:target.saveBonuses,mods:target.abilityMods,srd:target.srd},initial)
})

test("successful Intelligence save still suffers psychic damage but does not lose speech",()=>{
    const ctx=setup(["befuddlement"])
    ctx.target.saveBonuses.int=40
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,120-ctx.roller.roll("4d6"))
    assert.equal(ctx.target.abilityMods.int,5)
    assert.ok(!effect(ctx.target,"befuddlement"))
})

test("a second failed save refreshes Feeblemind without a second penalty, Greater Restoration restores the saved values",()=>{
    const ctx=setup(["befuddlement"])
    const {actor,target,state}=ctx
    const friend=fighter("friend","enemy",["greater-restoration"])
    state.combatants.push(friend)
    const before=structuredClone(target.saveBonuses)
    assert.ok(resolveSrdAction(ctx))
    const penalty=target.srd.investigation
    const refreshed=attach({...ctx,actor:target,action:{id:"unrelated",srd:{key:"aid"}}},target)
    actor.actionSlotsRemaining=1
    state.round++
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.srd.investigation,penalty)
    assert.equal(target.srdEffects.filter(e=>e.key==="befuddlement").length,1)
    assert.ok(resolveSrdAction({...ctx,actor:friend,action:pick(friend,"greater-restoration")}))
    assert.deepEqual(target.saveBonuses,before)
    assert.ok(!refreshed.removed)
})

test("the victim can see the fight but cannot sound a tactical warning",()=>{
    const ctx=verticalScene(["befuddlement"])
    const {target,state,sim}=ctx
    assert.ok(resolveSrdAction(ctx))
    target.memory=new Map()
    ctx.actor.memory=new Map()
    target.engaged=ctx.actor.engaged=true
    let alerts=0
    assert.equal(state.world.canSense(target,ctx.actor),true)
    assert.equal(state.world.canEmitSound(target),true)
    sim.emit=(_,event)=>{if(event==="alert")alerts++}
    takeTurnSight(sim,state,target)
    assert.equal(alerts,0)
    assert.ok(!target.alerted)
    assert.ok(target.memory.has(ctx.actor.id))
    detach(ctx,effect(target,"befuddlement"))
    takeTurnSight(sim,state,target)
    assert.equal(alerts,1)
    assert.ok(target.alerted)
    takeTurnSight(sim,state,target)
    assert.equal(alerts,1)
})

test("Mind Blank suppresses old charm, denies divination and psychic damage, and releases the old effect when dispelled",()=>{
    const ctx=setup(["mind-blank"])
    const {actor,target,state,sim}=ctx
    const source={...ctx,actor:target,action:{id:"existing",srd:{key:"charm-person"},tags:["spell"]}}
    assert.ok(applyCondition(source,actor,"charmed"))
    attach(source,actor,{condition:"charmed",remaining:100})
    assert.ok(resolveSrdAction(ctx))
    assert.equal(has(actor,"charmed"),false)
    assert.equal(applyCondition(source,actor,"charmed"),false)
    const div={srd:{school:"div"},tags:["spell"]}
    assert.equal(srdCanTarget(target,actor,div),false)
    assert.equal(srdCanTarget(actor,actor,div),false)
    assert.equal(srdCanTarget(target,actor,{...div,tags:["feature"]}),true)
    sim.applyDamage(state,target,actor,{id:"pain",damageType:"psychic",name:"проверка"},20,ctx.roundStats)
    assert.equal(actor.currentHP,120)
    detach(ctx,effect(actor,"mind-blank"))
    assert.equal(has(actor,"charmed"),true)
    assert.equal(srdCanTarget(target,actor,div),true)
})

test("Foresight protects checks, saves and both directions of attacks, another casting by the same caster ends it",()=>{
    const ctx=setup([item("foresight",{school:"div"})])
    const {actor,target,state}=ctx
    ctx.action=pick(actor,"foresight")
    spendMinute(ctx)
    const first=effect(actor,"foresight")
    assert.ok(first)
    assert.ok(checkMode(ctx,actor,"str").advantage)
    const mode={}
    srdEvent(ctx,"saveMode",{ability:"dex",mode})
    assert.equal(mode.advantage,true)
    const protection=actor.activeEffects.find(e=>e.kind==="foresight")
    assert.ok(protection.attackAdvantage && protection.attackersDisadvantage)
    assert.equal(applyCondition({...ctx,actor:target},actor,"surprised"),false)
    const friend=fighter("next","party",[],{position:{x:1,y:2}})
    state.combatants.push(friend)
    spendMinute(ctx)
    assert.ok(effect(friend,"foresight"))
    assert.ok(!effect(actor,"foresight"))
    assert.equal(checkMode(ctx,actor,"str").advantage,false)
})

test("Regenerate heals at the start of the target's turn before a death save and a broken casting never spends a slot",()=>{
    const ctx=setup(["regenerate"])
    const {actor,sim,state,roller,roundStats}=ctx
    actor.currentHP=20
    assert.ok(resolveSrdAction(ctx))
    sim.endConcentration(state,actor,{reason:"interrupt"})
    assert.ok(!actor.srdCasting)
    assert.equal(actor.spellSlots[7].value,2)
    spendMinute(ctx)
    assert.equal(actor.currentHP,20+ctx.roller.roll("4d8+15"))
    assert.equal(effect(actor,"regenerate").remaining,600)
    actor.currentHP=0
    actor.lifeState="unstable"
    actor.conditions=[{id:"unconscious"}]
    state.srdTurn++
    state.round++
    sim.rollDeathSave=()=>assert.fail("must already be conscious")
    sim.runTurn(state,actor,roller,roundStats)
    assert.equal(actor.currentHP,1)
    assert.ok(!has(actor,"unconscious"))
})
