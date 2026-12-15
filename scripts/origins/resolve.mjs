import {active,canRegainHP,healableHP,heal,mod,usePool} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"
import {maxStrikes,self} from "./active-common.mjs"

function windDice(ctx,r){
    const {actor,state}=ctx
    if(actor.originWindTurn===state.srdTurn || !r?.resource || !canRegainHP(actor) || !active(ctx,actor))return 0
    return Math.min(Math.ceil(healableHP(actor)/3.5),Math.max(1,mod(actor,"con")),actor.pools[r.resource]||0)
}
function restore(ctx,n){
    ctx.actor.originWindTurn=ctx.state.srdTurn
    heal(ctx,ctx.actor,ctx.roller.roll(n+"d6"))
}
export function ironWill(ctx){
    const {actor}=ctx
    if(actor.currentHP<=0 || actor.currentHP*2>actor.maxHP)return
    const r=originRule(actor,"reb-second-wind"),n=windDice(ctx,r)
    if(n>0 && usePool(actor,r.resource,n)){
        ctx.sim.emit(ctx.state,"action",actor,{action:"Железная воля · Второе дыхание",targetId:actor.id})
        restore(ctx,n)
    }
}
export function steelHeart(ctx,actor,ability,missing){
    if(!(missing>0 && missing<=6) || actor.currentHP<=0 || actor.currentHP*2>actor.maxHP ||
        !["wis","int","cha"].includes(ability) || !originRule(actor,"steel-heart"))return 0
    const r=originRule(actor,"reb-second-wind")
    return r?.resource && usePool(actor,r.resource)?ctx.roller.die(6):0
}
const wind={
    variants:()=>["bonus","exchange"],
    data:(actor,r,v)=>({name:"Второе дыхание · Ребрея",range:0,actionSlot:v==="bonus"?"bonus":"action"}),
    payOnHit:true,targets:self,
    allowed:(ctx,r)=>windDice(ctx,r)>0,
    score(ctx,ts,r){
        const exchange=ctx.action.actionSlot!=="bonus"
        if(exchange && !ctx.actor.bonusSpent)return 0
        if(exchange && maxStrikes(ctx.actor)<2 && ctx.actor.currentHP*3>ctx.actor.maxHP)return 0
        return Math.min(healableHP(ctx.actor),windDice(ctx,r)*3.5)*(exchange?1.5:2)
    },
    run(ctx,ts,r){
        const cost=windDice(ctx,r)
        const {action,actor,sim}=ctx
        sim.consumeAction(actor,{...action,costs:[{...action.costs[0],cost}]})
        restore(ctx,cost)
        if(action.actionSlot==="action")sim.finishAttackAction(ctx)
    }
}
export const resolvePowers={"reb-second-wind":wind}
