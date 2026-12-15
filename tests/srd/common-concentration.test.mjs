import test from "node:test"
import assert from "node:assert/strict"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {blessFields} from "../../scripts/combat/bless.mjs"
import {fighter,setup} from "./duel.mjs"

const spell=(kind,spellLevel,fields={})=>new CombatActionModel({
    ...blessFields(kind),id:kind,name:kind,srd:{key:kind},spellLevel,consumesSpellSlot:true,requiresSpellSlot:true,
    targetCount:kind==="bless"?3:1,tags:["spell",kind],
    effect:kind==="bless" ? blessFields().effect :
        {kind,concentration:true,targetTeam:"allies",durationRounds:10,skipTurnOnEnd:kind==="haste"},
    ...fields
})
function party(counters) {
    const attack=id=>new CombatActionModel({id,name:id,type:"attack",tags:["weaponAttack","melee"],
        range:5,damageFormula:"2d6+4",attackBonus:8,damageType:"slashing"})
    const allies=Array.from({length:4},(_,i)=>fighter("ally"+i,"party",[],{actions:[attack("hit"+i)]}))
    const ctx=setup(counters?["counterspell"]:[],counters?["counterspell"]:[],allies)
    const {actor,state}=ctx
    state.options.useTacticalVariance=false
    state.turn=ctx
    actor.turnSpellCast={}
    return {...ctx,allies}
}
test("the slot funding Haste is unavailable to Counterspell, but a second slot still works",()=>{
    for (const left of [1,2]) {
        const {actor,sim,state,roller,roundStats,target,allies}=party(true)
        const action=spell("haste",3)
        actor.actions.push(action)
        actor.spellSlots={3:{value:left,max:2}}
        target.spellSlots={3:{value:1,max:1}}
        assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
        assert.equal(actor.spellSlots[3].value,0)
        assert.equal(target.spellSlots[3].value,0)
        assert.equal(actor.reactionAvailable,left===1)
        assert.equal(actor.resourcesUsed,left)
        assert.equal(target.reactionAvailable,false)
        assert.equal(actor.actionUses.haste,1)
        assert.equal([actor,...allies].some(c=>c.activeEffects.some(e=>e.kind==="haste")),left===2)
    }
})
test("engine spells reserve their price once before a reaction even on a bonus cast, a heal or an attack",()=>{
    for (const type of ["heal","attack","effect"]) {
        const {actor,target,state,sim,roller,roundStats,allies}=party(true)
        actor.spellSlots={3:{value:type==="effect"?2:1,max:2}}
        actor.currentHP=10
        if (type==="heal") Object.assign(allies[0],{currentHP:0,lifeState:"unstable"})
        const action=spell("test",3,{type,actionSlot:type==="effect"?"bonus":"action",range:30,
            healingFormula:"10",damageFormula:"5",attackBonus:100})
        actor.actions.push(action)
        const hp=target.currentHP
        assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats),type)
        assert.equal(actor.currentHP,10)
        if (type==="heal") assert.equal(allies[0].currentHP,0)
        assert.equal(target.currentHP,hp)
        assert.ok(actor.reactionAvailable,type)
        assert.equal(actor.resourcesUsed,1)
        assert.equal(actor.spellSlots[3].value,type==="effect"?1:0)
        assert.equal(actor.actionUses.test,1)
        assert.equal(!!actor.bonusSpent,type==="effect")
    }
})
test("the AI does not move a sustained ally buff to a spare recipient just because the caster was not buffed",()=>{
    for (const kind of ["haste","bless","greater-invisibility"]) {
        const {actor,target,state,sim,roller,allies}=party(false)
        const action=spell(kind,kind==="bless"?1:kind==="haste"?3:4)
        actor.actions.push(action)
        const choices=()=>sim.effectChoices(state,actor,[action],[target],[actor,...allies],"action","main")
        assert.ok(choices().has(action),kind)
        sim.resolveEffectAction(state,actor,action,roller,null,allies)
        assert.ok(!actor.activeEffects.length)
        assert.equal(allies.filter(a=>a.activeEffects.length).length,action.targetCount)
        actor.actionSlotsRemaining=1
        actor.bonusSpent=actor.turnActionSpent=false
        actor.turnSpellCast={}
        assert.ok(sim.effectRecipients(state,actor,action).length)
        assert.ok(!choices().has(action),kind)
        sim.endConcentration(state,actor)
        assert.ok(choices().has(action),kind)
    }
})
