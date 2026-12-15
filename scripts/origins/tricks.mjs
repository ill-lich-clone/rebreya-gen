import {share} from "./rounding.mjs"
import {attach,mod,push,save,sizeRank} from "../srd/core.mjs"
import {check,escapeDC,grappleContest} from "../srd/checks.mjs"
import {dropObject} from "../srd/objects.mjs"
import {control} from "./active-common.mjs"
import {originRules} from "./rules.mjs"
import {style} from "./arms.mjs"

export function bruteTurn(a){
    a.bruteReady=a.bruteAttacked===false && style(a,"brute","patient")
    a.bruteAttacked=false
}
export function ambush(ctx,target,ranged){
    const {actor:a,action}=ctx
    if(!(a.sneaking || a.hidden) || a.sneakingFrom && !a.sneakingFrom.has(target.id))return false
    const group=action.srd.mastery
    if(group==="brute" && style(a,group,"ambush"))ctx.ambush=true
    return group==="rogue" && ranged && style(a,group,"stealth")
}
export function keepCover(ctx,t){
    const {actor,sim,state}=ctx
    const dc=sim.perception(t,actor,state.options)
    return check(ctx,actor,"dex",dc,{activity:"hide",skill:"ste",
        total:actor.stealth??actor.srd?.skills?.ste?.total??mod(actor,"dex")})>=dc
}
export function useTrick(ctx,t,total){
    const {actor}=ctx
    const k=originRules(actor,"rogue-weapon").find(r=>r.trick)?.trick
    if(!k)return false
    if(k==="blind"){
        if(t.conditionImmunities.includes("blinded"))return false
        const dc=actor.srd.spellDC || 8+actor.proficiencyBonus+Math.max(mod(actor,"str"),mod(actor,"dex"))
        if(!save(ctx,t,"con",dc,{ignoreCover:true}))control(ctx,t,"blinded",{key:"rogue-blind",expireOnTarget:true})
    }else if(k==="slow"){
        attach(ctx,t,{key:"origin-hampered",remaining:1,expireOnTarget:true})
    }else if(k==="disarm"){
        const object=t.srd?.heldObjects?.find(o=>!o.reserve && !t.srdDropped?.has(o.sourceId))
        if(!object)return false
        if(!escapeDC(ctx,t,total,actor))dropObject(ctx,t,object)
    }else if(k==="shove" && sizeRank(t)<=sizeRank(actor)+1){
        if(grappleContest(ctx,actor,t))push(ctx,t,5)
    }else return false
    return true
}
export function bruteHit(ctx,t,critical){
    const {actor,action}=ctx
    if(critical && style(actor,"brute","daze") && !t.originDazed){
        actor.bonusSpent=true
        t.originDazed=attach(ctx,t,{key:"brute-daze",remaining:1,expireOnTarget:true,onDetach(){delete t.originDazed}})
    }else if(style(actor,"brute","guard")){
        const base=mod(actor,action.tags.includes("dex")?"dex":"str")
        const bonus=Math.max(1,Math.min(3,share(actor,base)))+(action.srd?.magicBonus||0)
        const acBonus=bonus-(actor.srd?.shieldBonus||0)
        if(acBonus<=0)return
        actor.bonusSpent=true
        attach(ctx,actor,{key:"brute-guard",remaining:1,expireEnd:true,activeEffect:{acBonus}})
    }
}
