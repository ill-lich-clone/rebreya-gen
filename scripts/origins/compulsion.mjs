import {detach,has,save} from "../srd/core.mjs"

export function bindChallenge(entry){
    const {actor,target}=entry
    actor.originChallenge=target.originDuel=entry
    entry.onDetach=()=>{
        if(actor.originChallenge===entry)delete actor.originChallenge
        if(target.originDuel===entry)delete target.originDuel
    }
    entry.onPhase=(ctx,phase)=>{
        if(phase==="end" && ctx.actor===actor && ctx.sim.distance(ctx.state,actor,target)>30)detach(ctx,entry)
    }
}

export function challengeSpell(ctx,targets){
    const {actor,action}=ctx
    if(!action.tags.includes("spell") || action.srd?.follow)return
    for(const t of targets){
        if(t.team===actor.team)continue
        const own=actor.originChallenge
        if(own && own.target!==t && t.team!=="neutral")detach(ctx,own)
        const other=t.originDuel
        if(other && other.actor!==actor && other.actor.team===actor.team)detach(ctx,other)
    }
}

export function duelMove(ctx,position,split=false){
    const {actor,state,sim}=ctx
    const duel=actor.originDuel,tether=actor.chainTether
    const within=(t,p,reach)=>sim.distance(state,t,{position:p,size:actor.size,depth:actor.depth,id:actor.id})<=reach
    const allowed=p=>(!tether || within(tether.actor,p,tether.reach)) &&
        (!duel || duel.freeTurn===state.srdTurn || within(duel.actor,p,30))
    if(allowed(position))return position
    if(duel && duel.freeTurn!==state.srdTurn && !within(duel.actor,position,30) &&
        save({...ctx,actor:duel.actor,action:duel.action},actor,"wis")){
        duel.freeTurn=state.srdTurn
        if(allowed(position))return position
    }
    if(!split)return null
    // Open-field routes are taken in one operation. Keep the legal prefix.
    const from=actor.position,dx=position.x-from.x,dy=position.y-from.y
    const n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)))
    for(let i=n-1;i>0;i--){
        const trial={...from,x:from.x+Math.round(dx*i/n),y:from.y+Math.round(dy*i/n)}
        if(allowed(trial))return trial
    }
    return from
}

export function bindCrown(entry){
    const {actor,target}=entry
    actor.originCrown=target.originCrowned=entry
    entry.onDetach=()=>{
        if(actor.originCrown===entry)delete actor.originCrown
        if(target.originCrowned===entry)delete target.originCrowned
    }
    entry.onPhase=(ctx,phase)=>{
        if(phase==="end" && ctx.actor===actor && ctx.state.srdTurn!==(entry.paid??entry.createdTurn))detach(ctx,entry)
    }
}

export function crownVictim(sim,state,t){
    if(!t || t.dead || t.currentHP<=0)return
    return sim.forcedMeleeChoices(state,t,true)[0]
}
export function crownTurn(ctx,spendAction){
    const {actor,sim,state,roller,roundStats}=ctx
    const source=actor.originCrown
    if(source){
        if(crownVictim(sim,state,source.target) && spendAction(actor)){
            source.paid=state.srdTurn
            sim.emit(state,"action",actor,{action:source.action.name+" · поддержание",targetId:source.target.id})
        }else detach(ctx,source)
    }
    if(!actor.originCrowned || !has(actor,"charmed") || actor.turnActionSpent)return
    const choice=crownVictim(sim,state,actor)
    if(!choice)return
    const {action,attack,target}=choice
    sim.consumeAction(actor,action)
    sim.emit(state,"action",actor,{action:action.name,targetId:target.id})
    sim.resolveAttackDamage(state,actor,target,action,roller,roundStats,attack,null,{candidates:()=>[]})
}
