import {active,canHear,canReact,canSee,mod,nearby,takeReaction,usePool} from "../srd/core.mjs"
import {originRule,expend} from "./rules.mjs"

export function balance(a,die,need){
    return die>0 && die<10 && (die===1 || die<need) && need<=10 && expend(a,originRule(a,"red-moon"))
}
export function whiteWard(ctx,t,amount){
    const {sim,state,roller}=ctx
    if(!roller)return amount
    for(const a of state.whiteMages){
        if(a.team!==t.team || !active(ctx,a) || !canReact(a) || a!==t && (!nearby(ctx,a,t,30) || !canSee(ctx,a,t)))continue
        const r=originRule(a,"white-moon")
        if(!r)continue
        const base=r.attribute?mod(a,r.attribute):a.srd.mod??0
        const n=sim.defenseSlot(a,amount,base)
        if(!n)continue
        const reduction=Math.max(0,base+roller.roll(n+"d6"))
        sim.emit(state,"origin",a,{name:"Защитная палата",targetId:t.id,amount:Math.min(amount,reduction)})
        return Math.max(0,amount-reduction)
    }
    return amount
}

const dice=[20,12,10,8,6,4]
export function lifeChannel(ctx,t){
    const {sim,state,actor:a,action,roller}=ctx
    let n=ctx.slot??action.spellLevel
    if(!n || t.team===a.team || !action.tags.includes("spell") || !nearby(ctx,a,t,60) || !canSee(ctx,a,t) ||
        dice.reduce((sum,d)=>sum+(a.pools["hd:d"+d]??0),0)<n)return 0
    let amount=0
    for(const d of dice){
        const key="hd:d"+d
        const count=Math.min(n,a.pools[key]??0)
        if(!count || !usePool(a,key,count))continue
        amount+=roller.roll(count+"d"+d)
        n-=count
        if(!n)break
    }
    sim.emit(state,"origin",a,{name:"Канал жизни",targetId:t.id,amount})
    return amount
}
export function whisperSave(ctx,t){
    return !canHear(ctx,t,ctx.actor,60)
}
export function fleeWhispers(ctx,t){
    if(!active(ctx,t) || !t.currentHP || !takeReaction(t))return
    ctx.sim.reactionRetreat(ctx,t)
}
