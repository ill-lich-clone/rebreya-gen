import {active,attach,applyCondition,damage,has,mod,sizeRank} from "../srd/core.mjs"
import {grapple} from "../srd/equipment.mjs"
import {originRule} from "./rules.mjs"
import {enemies} from "./active-common.mjs"

export function gripSize(a,t){
    const hero=originRule(a,"oath-feature") && originRule(a,"oath")?.name==="heroism"
    return sizeRank(t)<=sizeRank(a)+(hero?2:originRule(a,"grapple-size")?.steps??1) || !!originRule(a,"titan")
}

function canSeize(a,t){
    return !a.srdHold && !a.srdPin && (!a.srd.handsFull || originRule(a,"trunk")) &&
        !has(t,"grappled") && !t.conditionImmunities.includes("grappled") && gripSize(a,t)
}

export function attemptedGrip(a,t,action,part,hit){
    if(action.actionSlot!=="action" || part.opportunity)return
    if(hit){
        if(!originRule(a,"brawler") || ![...action.tags,...part.tags||[]].some(x=>x==="unarmed" || x==="improvised"))return
        ;(a.brawled??=new Set()).add(t)
    }else if(originRule(a,"grapple-bonus"))(a.seizable??=new Set()).add(t)
}

const bonus={
    data:(a,r)=>({name:r.key==="brawler"?"Драчун · Захват":"Однорукий борец · Захват",range:5,actionSlot:"bonus"}),
    targets(ctx,ignore,r){
        const a=ctx.actor,foes=r.key==="brawler"?a.brawled:a.seizable
        if(!foes?.size || ctx.state.turn?.actor!==a)return []
        return enemies(ctx,ignore).filter(t=>foes.has(t) && canSeize(a,t))
    },
    score:()=>6,
    run(ctx,[t]){grapple(ctx,t)}
}
const regular={
    data:(a)=>a.srd.origins.source==="rebreya" && !a.actions.some(x=>x.srd?.key==="grappler")?
        {name:"Борец · Захват или удержание",range:5}:undefined,
    targets(ctx,ignore){
        const a=ctx.actor
        return enemies(ctx,ignore).filter(t=>a.srdHold?.target===t?
            !has(t,"restrained") && !t.conditionImmunities.includes("restrained"):canSeize(a,t))
    },
    score:({actor:a})=>a.srdHold?6:originRule(a,"choke")?9:3,
    run(ctx,[t]){
        const first=!ctx.actor.srdHold
        grapple(ctx,t)
        if(first)ctx.sim.finishAttackAction(ctx,t)
    }
}
export const gripPowers={"grapple-bonus":bonus,brawler:bonus,grappler:regular}

export function rebreyaPin(ctx,target){
    const a=ctx.actor
    if(a.srd.origins?.source!=="rebreya" || !originRule(a,"grappler"))return false
    if(applyCondition(ctx,target,"restrained")){
        attach(ctx,target,{key:"origin-pin",condition:"restrained",remaining:1,expireEnd:true})
        a.originPin=attach(ctx,a,{key:"origin-holder",remaining:1,onDetach:()=>{delete a.originPin}})
    }
    return true
}
export function choke(ctx,a,t){
    if(!t || t.dead || !t.currentHP || !originRule(a,"choke") || !ctx.roller || !ctx.sim || !active(ctx,a))return
    const action={name:"Удушающая хватка",tags:[],type:"srd"}
    damage({...ctx,actor:a,action},t,Math.max(0,ctx.roller.die(10)+mod(a,"str")),"bludgeoning")
}
export function gripTurn(ctx){
    const a=ctx.actor
    if(a.brawled)a.brawled.clear()
    if(a.seizable)a.seizable.clear()
    if(a.srdHold)choke(ctx,a,a.srdHold.target)
}
