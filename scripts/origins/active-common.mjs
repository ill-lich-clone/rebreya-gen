import {resistsCondition} from "./fear.mjs"
import {active,applyCondition,attach,canRegainHP,canSee,healableHP,nearby,protectedFromControl,srdCanTarget} from "../srd/core.mjs"
import {legal} from "../combat/scene-combat.mjs"
import {originAmount} from "./rules.mjs"

export const signed=n=>n>0?"+"+n:n?String(n):""
export function difficulty(actor,r){
    if(r.dc)return r.dc
    if(r.ability==="class" && actor.srd?.spellDC)return actor.srd.spellDC
    if(r.ability==="12pb")return 12+actor.proficiencyBonus
    const bonus=r.ability==="choose"?Math.max(...["int","wis","cha"].map(a=>actor.abilityMods[a])) :
        originAmount(actor,r.ability??"con",r)
    return 8+actor.proficiencyBonus+bonus
}
export function allied(ctx,ignoreRange=false){
    const {actor,action,state}=ctx
    return state.combatants.filter(t=>t.team===actor.team && !t.dead && t.engaged!==false && !t.srdIsolated &&
        srdCanTarget(actor,t,action) && (t===actor || legal(state,actor,t,action) &&
        (ignoreRange || nearby(ctx,actor,t,action.range))))
}
export const healPriority=t=>t.currentHP>0 ? healableHP(t)/Math.max(1,t.maxHP) : t.lifeState==="unstable"?4:3
export function wounded(ctx,ignoreRange){
    return allied(ctx,ignoreRange).filter(t=>canRegainHP(t) && healableHP(t)>0)
        .sort((a,b)=>healPriority(b)-healPriority(a))
}
export function hostile(ctx,t,range=ctx.action.range){
    const {state,actor,action}=ctx
    return t.team!==actor.team && t.team!=="neutral" && t.currentHP>0 && t.engaged!==false && !t.dead &&
        !t.srdIsolated && srdCanTarget(actor,t,action) && legal(state,actor,t,action) &&
        nearby(ctx,actor,t,range) && canSee(ctx,actor,t)
}
export function enemies(ctx,ignore=false){return ctx.state.combatants.filter(t=>hostile(ctx,t,ignore?Infinity:ctx.action.range))}
export function self(ctx){return [ctx.actor]}
export function control(ctx,t,id,extra={}){
    if(t.dead || resistsCondition(ctx.actor,t,id) || protectedFromControl(ctx,t,id) || !active(ctx,ctx.actor))return
    if(applyCondition(ctx,t,id))return attach(ctx,t,{key:"origin-"+ctx.action.srd.originKey,remaining:1,condition:id,...extra})
}
export function emitUse(ctx,target){
    const {sim,state,actor,action}=ctx
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:target?.id})
    sim.log(state,actor.name+" — "+action.name+(target && target!==actor?" → "+target.name:""))
}
export function chooseFirst(ctx,ignoreRange){
    return ctx.sim.chooseTargets(ctx.state,ctx.actor,ctx.action,{ignoreRange,suppressReasoning:true})
}
export const maxStrikes=actor=>actor.actions.reduce((n,a)=>a.actionSlot==="action" && a.type==="attack" &&
    a.tags.includes("extraAttack") && !a.srd?.originKey?Math.max(n,a.attacks.length):n,1)
