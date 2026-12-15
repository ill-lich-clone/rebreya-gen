import {magicalAttack,attackMaterial} from "../combat/damage-traits.mjs"
import {bruteHit} from "./tricks.mjs"
import {escapeDC} from "../srd/checks.mjs"
import {active,attach,detach,effect,mod,push,sizeRank} from "../srd/core.mjs"
import {style} from "./arms.mjs"

const fits=(a,t)=>sizeRank(t)<=sizeRank(a)+1
const canBonus=({state,actor,sim})=>state.turn?.actor===actor && !actor.bonusSpent &&
    !actor.srdSlowed && !actor.srdTimeStop && active({sim},actor)
export const bladeOpportunity=(actor,action,part)=>part?.opportunity && action?.srd?.mastery==="sword" &&
    (style(actor,"sword","opportunity") || style(actor,"sword","hinder"))

export function masteryMode(ctx,t,mode){
    const {actor}=ctx
    if(t?.bladeCut)mode.advantage=true
    const stagger=actor.staggeredByHammer
    if(stagger){
        mode.disadvantage=true
        if(ctx.roller)detach(ctx,stagger)
    }
}
export function masteryBonus(ctx,t){
    const {actor,state,action}=ctx
    const group=action.srd.mastery
    if(group==="chain" && t.srd?.armored && style(actor,group,"armor"))return 2
    if(group==="hammer" && style(actor,group,"crush") && actor.hammerAttempt!==state.srdTurn &&
        (actor.crushedTargets?.get(t)??-Infinity)+100<=state.round && !effect(t,"hammer-crush")){
        ctx.crush=true
        actor.hammerAttempt=state.srdTurn
        return -actor.proficiencyBonus
    }
    return 0
}
export function masteryMiss(ctx,t,p){
    const {action,actor}=ctx
    if(action.srd.mastery!=="hammer" || !style(actor,"hammer","graze"))return
    const n=mod(actor,"str")
    if(n>0)weaponDamage(ctx,t,n,p.damageParts?.[0]?.type||"bludgeoning")
}

export function masteryHit(ctx,t,p,critical,amount,last,total){
    const {actor,action,state}=ctx
    const group=action.srd.mastery
    if(t.dead || t.currentHP<=0 || actor.dead)return
    if(group==="brute" && canBonus(ctx))bruteHit(ctx,t,critical)
    if(group==="sword" && critical && canBonus(ctx) && !effect(t,"blade-cut")){
        actor.bonusSpent=true
        t.bladeCut=attach(ctx,t,{key:"blade-cut",remaining:1,onDetach(){delete t.bladeCut}})
        ctx.sim.emit(state,"origin",actor,{targetId:t.id,name:"Разрез"})
    }
    if(group==="chain" && fits(actor,t) && !actor.chainHold && !t.chainTether &&
        actor.chainAttempt!==state.srdTurn && style(actor,group,"bind")){
        actor.chainAttempt=state.srdTurn
        if(!escapeDC(ctx,t,total,actor))bindChain(ctx,t,p.reach||action.reach||5)
    }
    if(group!=="hammer")return
    if(ctx.crush){
        ;(actor.crushedTargets??=new Map()).set(t,state.round)
        attach(ctx,t,{key:"hammer-crush",remaining:1,expireEnd:true,
            activeEffect:{acBonus:-Math.max(1,mod(actor,"str"))}})
    }
    if(!fits(actor,t))return
    if(actor.hammerStagger!==state.srdTurn && style(actor,group,"stagger") && !effect(t,"hammer-stagger")){
        actor.hammerStagger=state.srdTurn
        t.staggeredByHammer=attach(ctx,t,{key:"hammer-stagger",remaining:Infinity,onDetach(){delete t.staggeredByHammer}})
    }
    if(amount>0 && last && !actor.srdHold && p.damageParts?.[0]?.type==="bludgeoning" &&
        actor.hammerPush!==state.srdTurn && style(actor,group,"push")){
        actor.hammerPush=state.srdTurn
        push(ctx,t,5)
    }
}

export function riposte(ctx,t){
    const {state,sim,actor,roller,roundStats}=ctx
    if(!actor.currentHP || t.reactionAvailable || !style(t,"sword","riposte"))return
    const pair=sim.meleeStrike(state,t,actor,null,true)
    if(!pair || pair.action.srd?.mastery!=="sword" || pair.action.tags.includes("twoHanded"))return
    sim.emit(state,"origin",t,{targetId:actor.id,name:"Ответ Мастера клинков"})
    sim.resolveAttackDamage(state,t,actor,pair.action,roller,roundStats,pair.attack)
}

export function bindChain(ctx,target,reach,onlySource=false){
    const {actor}=ctx
    const hold=attach(ctx,target,{key:"chain-tether",reach,onlySource,remaining:Infinity,onDetach(){
        ctx.state.originTethers?.delete(hold)
        if(actor.chainHold===hold)delete actor.chainHold
        if(target.chainTether===hold)delete target.chainTether
    }})
    actor.chainHold=target.chainTether=hold
    ;(ctx.state.originTethers??=new Set()).add(hold)
    ctx.sim.emit(ctx.state,"origin",actor,{targetId:target.id,name:"Скрученный"})
}
export function releaseChain(ctx,hold){
    if(hold && (hold.target.dead || !active(ctx,hold.actor) ||
        ctx.sim.distance(ctx.state,hold.actor,hold.target)>hold.reach))detach(ctx,hold)
}

export function weaponDamage(ctx,target,amount,type){
    const {sim,state,actor,action,roundStats,roller}=ctx
    const part={type,amount,magical:magicalAttack(action),material:attackMaterial(action)}
    const result=sim.finalizeRolledTypedDamage(state,target,[part],{action})
    if(result.total>0)sim.applyDamage(state,actor,target,{...action,damageType:type},result.total,roundStats,
        {adjusted:true,roller,parts:result.adjustedParts})
    return result.total
}
