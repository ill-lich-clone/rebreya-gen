import {active,attach,canReact,canSee,detach,effect,has,nearby,save,takeReaction} from "../srd/core.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {chooseFirst,control,difficulty,self} from "./active-common.mjs"
import {charged,expend,originRule} from "./rules.mjs"

const vision={
    data(a,r){
        const ash=r.key==="ash-sense"
        return {name:ash?"Разбрасывание":"Божественные глаза",actionSlot:"bonus",range:ash?10*a.proficiencyBonus:r.range}
    },
    allowed:({actor,action},r)=>actor.senses[r.key==="ash-sense"?"blindsight":"truesight"]<action.range,
    targets:self,
    score(ctx){
        const {actor,action,state}=ctx
        return state.combatants.some(t=>t!==actor && actor.team!==t.team && t.engaged!==false && !t.dead &&
            !t.hidden && nearby(ctx,actor,t,action.range) && (!canSee(ctx,actor,t) || effect(t,"mirror-image"))) ? 19:0
    },
    run(ctx,ts,r){
        const {actor,state,action}=ctx
        const ash=r.key==="ash-sense",k=ash?"blindsight":"truesight",base=actor.senses[k]
        const e=attach(ctx,actor,{key:"origin-"+r.key,remaining:1,expireEnd:true,onDetach(){
            if(actor.senses[k]===action.range)actor.senses[k]=base
            state.visibilityDirty=true
        }})
        actor.senses[k]=action.range
        state.visibilityDirty=true
        if(ash)actor.originScattered=e
    }
}

const scatter={
    variants:()=>["bonus","attack"],
    data:(a,r,v)=>({name:"Взмах",actionSlot:v==="bonus"?"bonus":"action",range:15,
        saveDC:difficulty(a,{ability:"class"}),saveAbility:"con",aoeShape:"cone",isAoE:true,areaOrigin:"source",
        areaSize:15,aoeAngle:90,targetCount:20,srd:{control:"blinded"}}),
    targets:chooseFirst,
    score({actor,action},targets){
        const count=targets.reduce((n,t)=>has(t,"blinded") || t.conditionImmunities?.includes("blinded")?n:
            n+(actor.team===t.team?-1.5:1),0)
        return count>0?count*(action.actionSlot==="bonus"?10:6):0
    },
    run(ctx,targets){
        for(const t of targets)if(!save(ctx,t,"con"))control(ctx,t,"blinded",{expireEnd:true})
        if(ctx.action.srd.originVariant==="attack")
            ctx.sim.finishAttackAction(ctx,targets.find(t=>t.team!==ctx.actor.team && !t.dead && t.currentHP>0))
    }
}
export function defendAsh(ctx,{target:t,attackTotal,cover,automatic}){
    const r=originRule(t,"ash-shield")
    if(automatic || !charged(t,r) || !canReact(t) || !active(ctx,t))return false
    const margin=attackTotal-getArmorClass(t,cover)
    if(margin<0 || margin>=2 || !takeReaction(t) || !expend(t,r))return false
    ctx.sim.emit(ctx.state,"origin",t,{name:"Пепельный щит",targetId:t.id})
    return true
}
const fatigue={
    data:()=>({name:"Веринцы",actionSlot:"bonus"}),
    allowed:({actor})=>has(actor,"exhaustion"),
    targets:self,score:()=>17,
    run({actor,sim}){
        const level=actor.conditions.find(c=>c.id==="exhaustion")
        if(--level.level<=0)actor.conditions=actor.conditions.filter(c=>c!==level)
        sim.refreshMaximumHP(actor)
    }
}

const habitat=(state,a)=>[a.position?.levelId,state.world?.illumination?.(a),!!state.world?.waterAt?.(a)].join("/")
const camouflage={
    unlimited:true,
    data:()=>({name:"Панцирь-хамелеон"}),targets:self,
    allowed:({actor})=>!actor.originCamouflage,
    score:({actor,state})=>state.world && !actor.sneaking && !actor.hidden &&
        state.combatants.every(t=>t.team===actor.team || !t.currentHP || !state.world.canSee(t,actor))?3:0,
    run({state,actor}){actor.originCamouflage=habitat(state,actor)}
}

export function senseBoundary(ctx,phase){
    const {actor,state,roller}=ctx
    if(phase==="end"){
        if(actor.originScattered){
            detach(ctx,actor.originScattered)
            delete actor.originScattered
        }
        return
    }
    const r=actor.srd.origins.rules
    if(r["water-fear"] && (phase==="start" || !actor.originWet))
        actor.originWet=!!(state.world?.hasWater && state.world.waterAt(actor))
    if(actor.originCamouflage && habitat(state,actor)!==actor.originCamouflage)delete actor.originCamouflage
    if(r["mirthful-leaps"] && state.world?.supportsJumps && roller && (phase==="start" || ctx.jump))
        actor.leapBonus=roller.die(r["mirthful-leaps"][0].die)
}
export const senses={"true-sight":vision,"ash-sense":vision,"ash-blind":scatter,
    "recover-exhaustion":fatigue,chameleon:camouflage}
