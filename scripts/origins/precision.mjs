import {expertTarget} from "../combat/hunters-mark.mjs"
import {formulaValue} from "../combat/formula.mjs"
import {effect,isWeapon} from "../srd/core.mjs"
import {originRule,originAmount} from "./rules.mjs"
import {self,enemies} from "./active-common.mjs"

const ranged=a=>isWeapon(a) && (a.tags.includes("rwak") || a.tags.includes("ranged"))
const aim={
    data:()=>({name:"Прицельный выстрел",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor})=>!actor.originAim && actor.actions.some(ranged),
    score:({actor})=>actor.actionSlotsRemaining>0?4:0,
    run({actor},ts,r){actor.originAim=r.criticalRange}
}
const weak={
    data:(a,r)=>({name:"Поиск слабостей",range:r.range}),
    targets:enemies,
    allowed:({actor})=>!actor.originWeak,
    score:({actor},[t])=>t.AC>=20 && !actor.actionSpent?7:1,
    run({actor,state},[t]){actor.originWeak={t,turn:state.srdTurn??0}}
}
export const precisionPowers={aim,"weak-spot":weak}
export function expirePrecision({actor,state}){
    if(actor.originAim)delete actor.originAim
    if(actor.originWeak && (state.srdTurn??0)!==actor.originWeak.turn)delete actor.originWeak
}
export function criticalRange({actor,action,state},t,mode){
    let amount=actor.gruumsh?.blessing===5?1:0
    if(actor.expertMark && expertTarget(actor,t))amount++
    if(actor.originHunt?.foe===t && actor.level>=6 && isWeapon(action))amount++
    if(actor.originAim && ranged(action)){
        amount+=actor.originAim
        delete actor.originAim
    }
    if(actor.originWeak?.t===t){
        if(state.options.useAdvantage!==false)mode.advantage=true
        amount+=2
        delete actor.originWeak
    }
    if(actor.srdEffects?.length){
        const help=effect(actor,"fey-help")
        if(help?.foe===t && originRule(help.actor,"weak-spot"))amount++
    }
    return amount
}
export function lethal(actor,action,t){
    if(!t.currentHP || !actor.srd?.origins || !isWeapon(action) || ranged(action) || action.tags.includes("nonlethal"))return
    const r=action.oathRetort?{amount:"level"}:originRule(actor,"lethal")
    if(r && t.currentHP<=originAmount(actor,r.amount,r))t.currentHP=0
}
const maximum=formula=>Math.max(0,Math.floor(formulaValue(formula,{die:sides=>sides})))
export function improveWeaponDice({actor,roller,action,state},part,critical,firstPart){
    if(!isWeapon(action) || !part?.formula || firstPart)return
    const min=weaponMinimum(actor,action)
    const turn=state.srdTurn??0
    if(actor.originReroll!==turn && originRule(actor,"savage-attacker") && /d\d+/i.test(part.formula)){
        const average=formulaValue(part.formula,{critical})
        if(part.amount<average){
            actor.originReroll=turn
            const value=roller.roll(part.formula,{critical,minimum:min||0})
            part.amount=Math.max(part.amount,value)
        }
    }
}
export function weaponMinimum(actor,action){
    return isWeapon(action) && !ranged(action) && action.tags.includes("twoHanded")?
        originRule(actor,"great-weapon-floor")?.min??0:0
}
export function maximumCritical(actor){
    if(actor.precisionSpent || !originRule(actor,"precise-critical"))return
    actor.precisionSpent=true
    return maximum
}
