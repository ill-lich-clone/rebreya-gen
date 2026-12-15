import {active,canRegainHP,heal,healableHP,kind,mod} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {charged,expend,originRule,originRules} from "./rules.mjs"
import {healPriority,self,wounded} from "./active-common.mjs"

const medicine=(ctx,dc)=>check(ctx,ctx.actor,"wis",dc,{skill:"med"})
const living=t=>!["undead","construct"].includes(kind(t))

export function stabilizeWithKit(ctx,t){
    const r=originRule(ctx.actor,"stabilize-heal")
    if(r)heal(ctx,t,r.amount)
    else if(originRule(ctx.actor,"holy-path")?.god==="life" && medicine(ctx,20)>=20)heal(ctx,t,1)
}

export function pureDamage(ctx,t,n,type){
    ctx.sim.applyDamage(ctx.state,ctx.actor,t,{...ctx.action,damageType:type},n,ctx.roundStats,
        {roller:ctx.roller,adjusted:true,pure:true})
}
const levels=[[1,10,0],[5,15,10],[11,20,30],[17,25,50]]
function chooseDC(a,t){
    const mod=a.srd?.skills?.med?.total??a.abilityMods.wis
    const need=healableHP(t)
    let best=-Infinity,tier=levels[0]
    for(const entry of levels){
        const [level,dc,extra]=entry
        if(level>a.level)break
        const beats=n=>Math.min(20,Math.max(0,21+mod-n))
        const value=(beats(dc)-beats(dc+5))*Math.min(need,9+extra)+beats(dc+5)*Math.min(need,18+extra)-(20-beats(dc-4))*4.5
        if(value>best){best=value;tier=entry}
    }
    return tier
}
const dress={
    aid:true,
    variants:(_,actor)=>actor.actions.filter(a=>a.srd?.key==="healers-kit" && a.actionSlot==="action" && !a.disabled &&
        a.costs?.[0]?.key==="object:"+a.sourceId).map(a=>a.sourceId),
    data:()=>({name:"Боевая медицина",range:5}),
    resource:(a,r,v)=>"object:"+v,
    cost:()=>10,
    remaining:(actor,key)=>actor.actions.find(a=>a.srd?.key==="healers-kit" && a.costs[0]?.key===key)?.costs[0].remaining,
    targets:(ctx,ignore)=>wounded(ctx,ignore).filter(t=>living(t) && !t.battleMedicine),
    score:(_,[t])=>t.currentHP<=0?50:Math.min(healableHP(t),10)*healPriority(t)*2,
    run(ctx,[t]){
        const [,dc,extra]=chooseDC(ctx.actor,t)
        const delta=medicine(ctx,dc)-dc
        t.battleMedicine=true
        if(delta>=0){
            const failures=t.deathFailures
            heal(ctx,t,ctx.roller.roll(delta>=5?"4d8":"2d8")+extra)
            t.deathFailures=failures
        }else if(delta<=-5)pureDamage(ctx,t,ctx.roller.die(8),"piercing")
    }
}

const hardened=a=>Math.max(1,mod(a,"con"))+"d4"
const harden={
    data:a=>({name:"Боевая закалка",actionSlot:"bonus",healingFormula:hardened(a)}),
    targets:self,
    allowed:({actor:a})=>a.currentHP>0 && canRegainHP(a) && healableHP(a)>0,
    score:({actor:a})=>Math.min(healableHP(a),Math.max(1,mod(a,"con"))*2.5),
    run(ctx){heal(ctx,ctx.actor,ctx.roller.roll(hardened(ctx.actor)))}
}
export function rally(ctx){
    const {actor:a,state,roller}=ctx
    if(!roller || state.turn?.actor!==a || !active(ctx,a) || !harden.allowed(ctx))return
    for(const r of originRules(a,"combat-hardening")){
        if(a.currentHP*2>=a.maxHP || !healableHP(a))break
        if(!charged(a,r) || !expend(a,r))continue
        a.actionUses["Боевая закалка"]=(a.actionUses["Боевая закалка"]??0)+1
        harden.run(ctx)
    }
}
export const aidPowers={"battle-medicine":dress,"combat-hardening":harden}
