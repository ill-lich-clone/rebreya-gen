import {originRule,charged,expend} from "./rules.mjs"

const turn=state=>state.srdTurn??0
export function inkReady(state,a){
    return a.inkTurn!==turn(state) && charged(a,originRule(a,"ink"))
}
export function spendInk(state,a,mode){
    if(a.inkTurn===turn(state) || !expend(a,originRule(a,"ink")))return false
    a.inkTurn=turn(state)
    a.inkStepEnd=undefined
    const label="Татуировка · "+mode
    a.actionUses[label]=(a.actionUses[label]??0)+1
    return true
}
export function tattooMove(state,a,start=a.movementSpent??0){
    if(state.turn?.actor!==a || !spendInk(state,a,"движение"))return false
    a.movementBonusFeet=(a.movementBonusFeet||0)+10
    a.inkStepEnd=start+10
    return true
}
export function tattooEscape(state,a,from,to){
    if(!a.srd?.origins?.rules.ink || state.turn?.actor!==a)return false
    // Scene steps resolve leaving a threatened square before payment. A single
    // open-field move has already paid for the whole segment at this point.
    const segment=state.world || a.position!==to?0:5*Math.max(Math.abs(from.x-to.x),Math.abs(from.y-to.y))
    const start=Math.max(0,(a.movementSpent||0)-segment)
    return a.inkTurn===turn(state)?a.inkStepEnd>start:tattooMove(state,a,start)
}
