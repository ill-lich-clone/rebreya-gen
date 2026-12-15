import {charged,expend,originRule} from "./rules.mjs"

const key=a=>a.tags?.includes("offhand")?"offhand":a.srd?.originKey || a.srd?.key || a.sourceId || a.id
export const repeatedBonus=(a,action)=>a.originBonuses?.has(key(action))
export function markBonus(a,action){
    ;(a.originBonuses??=new Set()).add(key(action))
}

// Temporarily offer a free slot only to the normal selector and resolver. A
// cancelled placement or depleted item never consumes the additional budget.
export function anotherBonus(ctx,requested,after,declared){
    const {sim,state,actor:a,roller,roundStats}=ctx
    const r=originRule(a,"bonus-limit")
    if(!r || !a.bonusSpent || a.srdSlowed || a.srdFetid || a.originWhip || a.srdTimeStop ||
        !sim.canAct(a) || state.turn?.actor!==a || state.turn?.direction || sim.getWinner(state))return false
    const extra=charged(a,r)
    if(!extra && !(a.actionSlotsRemaining>0))return false
    if(requested && repeatedBonus(a,requested))return false
    a.bonusSpent=false
    try{
        const next=requested || sim.chooseAction(state,a,{slot:"bonus",phase:"postAction",afterAction:after}) ||
            (!after && sim.chooseAction(state,a,{slot:"bonus",phase:"preAction"}))
        if(!next || next.actionSlot!=="bonus" || repeatedBonus(a,next))return false
        if(next.type==="attack" && !sim.canActionAffectAnyTarget(state,a,next))return false
        sim.resolveTurnAction(state,a,next,roller,roundStats,declared)
        if(!a.bonusSpent)return false
        markBonus(a,next)
        if(extra)expend(a,r)
        else sim.spendTurnAction(a)
        return true
    } finally {
        a.bonusSpent=true
    }
}
