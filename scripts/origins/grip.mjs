import {active,attach,applyCondition,damage,has,mod,sizeRank} from "../srd/core.mjs"
import {grapple} from "../srd/equipment.mjs"
import {bindChain} from "./mastery.mjs"
import {grappleContest,shoveMargin} from "../srd/checks.mjs"
import {originRule,charged,expend} from "./rules.mjs"
import {enemies} from "./active-common.mjs"

export function gripSize(a,t){
    const hero=originRule(a,"oath-feature") && originRule(a,"oath")?.name==="heroism"
    return sizeRank(t)<=sizeRank(a)+(hero?2:originRule(a,"grapple-size")?.steps??1) || !!originRule(a,"titan")
}

export function topplingHit(ctx,t){
    const {state,actor:a}=ctx
    if(!(t.currentHP>0) || has(t,"prone") || t.conditionImmunities.includes("prone") ||
        !gripSize(a,t) || a.nextTopple>state.round)return
    a.nextTopple=state.round+10
    if(shoveMargin(ctx,a,t)>0)applyCondition(ctx,t,"prone")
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
const vines={
    unlimited:true,
    data:()=>({name:"Захват лозами",range:10,actionSlot:"action"}),
    targets(ctx,ignore){
        const a=ctx.actor
        if(a.chainHold)return []
        return enemies(ctx,ignore).filter(t=>!t.chainTether && gripSize(a,t))
    },
    score:({actor})=>Math.max(4,actor.level*.9),
    run(ctx,[target]){
        const {actor}=ctx
        if(grappleContest(ctx,actor,target)){
            bindChain(ctx,target,10,true)
            actor.chainHold.vines=true
        }
        ctx.sim.finishAttackAction(ctx,target)
    }
}
export function vineReach(a){
    return charged(a,originRule(a,"vine-precision"))?5:0
}
export function vineStrike(ctx,t,reach){
    const {actor,state,sim}=ctx
    if(!expend(actor,originRule(actor,"vine-precision")))return 0
    const distant=sim.distance(state,actor,t)>reach+.001
    sim.emit(state,"origin",actor,{targetId:t.id,name:distant?"Лозы · досягаемость":"Лозы · точность"})
    return distant?0:2
}
export const gripPowers={"infection-control":vines,"grapple-bonus":bonus,brawler:bonus,grappler:regular}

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
