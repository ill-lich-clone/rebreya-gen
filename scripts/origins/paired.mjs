import {share} from "./rounding.mjs"
import {originRule} from "./rules.mjs"

function usable(a,id){
    return !a.srdDropped?.has(id) && (a.pools?.["quantity:"+id]??1)>0
}
function available(a,off){
    const main=off.srd?.mainHand
    return main && off.tags.includes("offhand") && !off.disabled && usable(a,main) && usable(a,off.sourceId) &&
        (off.sourceId!==main || (a.pools?.["quantity:"+main]??2)>=2)
}

export function chooseStance(a){
    const mode=originRule(a,"dual-wielder")?.mode
    if(!mode || a.srd.carriesShield || !a.actions.some(off=>available(a,off))){
        delete a.dualStance
        return
    }
    a.dualStance=mode==="auto"?(a.currentHP*3<=a.maxHP?"defense":"attack"):mode
}
export function pairedArmor(a){
    if(a.srd.carriesShield || a.srdHold && !a.srdHold.handsFree || !a.actions.some(off=>available(a,off)))return 0
    return share(a,a.proficiencyBonus)
}

export function partner(ctx,part,t){
    const {actor:a,state,action}=ctx
    if(a.dualStance!=="attack" || a.srd.carriesShield || a.srdHold && !a.srdHold.handsFree ||
        !action.tags.includes("lightMain") || action.tags.includes("ranged") || action.srd?.haft ||
        action.actionSlot!=="action" || !part.opportunity && state.turn?.actor!==a)return
    if(!a.dualStarted && (part.opportunity || state.turn?.actor!==a))return
    let best
    for(const off of a.actions){
        if(off.srd?.mainHand!==action.sourceId || !available(a,off))continue
        const next=off.sourceId===action.sourceId?action:a.actions.find(w=>w.sourceId===off.sourceId &&
            w.actionSlot==="action" && w.tags.includes("lightMain") && !w.tags.includes("ranged") &&
            !w.srd?.haft && !w.disabled)
        if(!next?.attacks?.length || ctx.sim.distance(state,a,t)>(next.attacks[0].reach||5))continue
        if(!best || next.averageDamage>best.averageDamage)best=next
    }
    if(best)a.dualStarted=true
    return best
}

export function pairRoll(ctx,t,part,mode,threshold,armor,value,baseBonus){
    const other=partner(ctx,part,t)
    if(!other)return
    const next=other.attacks[0],roll=ctx.roller.d20Result(mode)
    const delta=next.attackBonus-part.attackBonus
    const hits=(n,d=0)=>n>=threshold || n!==1 && n+baseBonus+d>=armor
    const main=hits(value),second=hits(roll.value,delta)
    const useOther=second && !main
    const better=roll.value>=threshold && value<threshold || !main && (second || roll.value+delta>value)
    return {other,next,roll,main,second,delta:better?delta:0,better,useOther}
}
