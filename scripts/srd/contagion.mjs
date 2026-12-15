import { applyCondition, attach, detach, effect, save } from "./core.mjs"
import { blockReactions } from "./compulsion.mjs"
import { immuneToDisease } from "./restoration.mjs"

export const diseases=Object.freeze({
    "flesh-rot":"Гниение плоти","slimy-doom":"Склизкая смерть",mindfire:"Воспаление разума",
    "blinding-sickness":"Слепотуха","filth-fever":"Грязевая лихорадка",seizure:"Припадок"
})
const impaired={"filth-fever":"str",seizure:"dex","slimy-doom":"con",mindfire:"int","blinding-sickness":"wis","flesh-rot":"cha"}
const damageTypes="acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ")
export const validDisease=value=>value==null || typeof value==="string" && Object.hasOwn(diseases,value)
export const susceptible=target=>!immuneToDisease(target) && !target.conditionImmunities.includes("poisoned") && !effect(target,"contagion")

function choose({action,target}) {
    if (action.srd.disease) return action.srd.disease
    if (!target.conditionImmunities.includes("stunned") &&
        damageTypes.every(t=>target.vulnerabilities.includes(t))) return "slimy-doom"
    return "flesh-rot"
}

function announce({sim,state},entry,outcome) {
    const name="Заражение — "+outcome
    sim.log(state,entry.target.name+" — "+name)
    sim.emit(state,"action",entry.actor,{name,targetId:entry.target.id})
}

function establish(ctx,entry,poison) {
    const {target}=entry
    target.conditions=target.conditions.filter(c=>c!==poison)
    entry.condition=""
    entry.onPhase=null
    const key=entry.disease=choose(entry)
    target.srdDisease={key,ability:impaired[key]}
    if (key==="flesh-rot") {
        const marker=target.activeEffects.find(e=>e.sourceId===entry.id)
        if (marker) marker.vulnerabilities=damageTypes
    } else if (key==="mindfire") blockReactions(entry)
    else if (key==="blinding-sickness" && applyCondition(ctx,target,"blinded")) entry.condition="blinded"
    const restore=entry.onDetach
    entry.onDetach=(next,e)=>{
        restore?.(next,e)
        delete target.srdDisease
        if (e.stun) detach(next,e.stun)
    }
    announce(ctx,entry,diseases[key])
}

function saveAtEnd(next,phase,entry) {
    const {target,actor,action}=entry
    if (phase!=="end" || next.actor!==target) return
    const poison=target.conditions.find(c=>c.id==="poisoned" && c.sourceCombatantId===actor.id && c.sourceActionId===action.id)
    if (!poison) return detach(next,entry)
    const ctx={...next,key:"contagion",actor,action,slot:entry.level,castSaves:entry.castSaves}
    if (save(ctx,target,"con")) entry.successes++
    else entry.failures++
    if (entry.successes===3) {
        announce(ctx,entry,"выздоровление")
        detach(ctx,entry)
    } else if (entry.failures===3) establish(ctx,entry,poison)
}

// The installed English 2014 card predates the erratum. The hit first
// applies poisoned. No disease rider is active during those saving throws.
export function castContagion(ctx,target,candidates) {
    const {actor,action,sim,state,roller,roundStats}=ctx
    const attack={...action,type:"attack",tags:[...action.tags,"melee","msak"]}
    const aim={candidates,exclude:ctx.selected}
    if (!sim.resolveAttackDamage(state,actor,target,attack,roller,roundStats,attack,null,aim)) return
    target=aim.target
    if (!target || !susceptible(target) || !applyCondition(ctx,target,"poisoned")) return
    attach(ctx,target,{activeEffect:{},condition:"poisoned",successes:0,failures:0,
        remaining:100800,expireStartTarget:true,onPhase:saveAtEnd})
}

export function diseaseHit(ctx,target) {
    const source=effect(target,"contagion")
    if (!source || target.conditionImmunities.includes("stunned")) return
    const next={...ctx,actor:source.actor,action:source.action,key:"contagion",slot:source.level,concentrationId:null}
    if (source.stun) detach(next,source.stun)
    if (applyCondition(next,target,"stunned")) {
        source.stun=attach(next,target,{key:"contagion-stun",condition:"stunned",remaining:1,expireOnTarget:true})
    }
}
