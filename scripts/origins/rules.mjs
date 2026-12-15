import {share} from "./rounding.mjs"
import {sizeRank,usePool} from "../srd/core.mjs"
import {adjustDamageForTraits,attackMaterial,magicalAttack} from "../combat/damage-traits.mjs"

const none=Object.freeze([])
export const originRules=(actor,key)=>actor?.srd?.origins?.rules?.[key]??none
export const originRule=(actor,key)=>actor?.srd?.origins?.rules?.[key]?.[0]
export const charged=(actor,rule)=>!!rule && (!rule.resource || actor.pools[rule.resource]>0)
export const expend=(actor,rule)=>!!rule && (!rule.resource || usePool(actor,rule.resource))

export function originAmount(actor,amount,rule){
    if(typeof amount==="number")return amount
    const pb=actor.proficiencyBonus
    if(amount==="level")return actor.level
    if(amount==="2level")return 2*actor.level
    if(amount==="pb")return pb
    if(amount==="2pb")return 2*pb
    if(amount==="half-pb")return share(actor,pb)
    if(amount==="chosen")amount=rule?.attribute
    if(amount==="class")amount=actor.srd?.ability
    return actor.abilityMods?.[amount]??0
}
export function furyBonus(state,actor,target,action,part,spend=false){
    const rule=originRule(actor,"fury-small")
    if(!charged(actor,rule) || actor===target || target.team===actor.team || target.dead || target.currentHP<=0 ||
        action.environmental || action.transferred || sizeRank(actor)>=sizeRank(target) ||
        !(action.type==="attack" || action.tags?.includes("spell")))return 0
    const turn=state.srdTurn??0
    if(rule.oncePerTurn && actor.originFuryTurn===turn)return 0
    const extra=originAmount(actor,rule.amount,rule)
    const type=part?.type || action.damageType
    const applied=state.options.useResistances===false?extra:adjustDamageForTraits(extra,type,target,
        part?.magical || magicalAttack(action),part?.material || attackMaterial(action))
    if(spend && applied>0){
        if(!expend(actor,rule))return 0
        actor.originFuryTurn=turn
    }
    return applied
}
