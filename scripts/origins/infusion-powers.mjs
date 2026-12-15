import {active,attach,canReact,detach,effect,has,mod,push,save,takeReaction} from "../srd/core.mjs"
import {pearlScore,pearlSlot,recoverSlot} from "../srd/active-items.mjs"
import {charged,expend,originRule} from "./rules.mjs"
import {canTransfer} from "./movement.mjs"
import {control} from "./active-common.mjs"

export function deviceReaction(ctx,a,mode){
    if(a.srd?.infusion?.mode!==mode || !active(ctx,a))return false
    const r=originRule(a,"infusions")
    return charged(a,r) && takeReaction(a) && expend(a,r)
}

export function deviceHit(ctx,target,ranged){
    const mode=target.srd.infusion.mode
    if(!canReact(target) || target.team===ctx.actor.team || ctx.actor.dead)return
    if(mode==="repulsion" && !ranged && target.srd.carriesShield && deviceReaction(ctx,target,mode)){
        push({...ctx,actor:target},ctx.actor,15)
    }else if(mode==="radiant" && !has(ctx.actor,"blinded") && !ctx.actor.conditionImmunities.includes("blinded") &&
        deviceReaction(ctx,target,mode)){
        const action={name:"Излучающее свет оружие",srd:{originKey:"radiant-weapon",magical:true}}
        const flash={sim:ctx.sim,state:ctx.state,actor:target,roller:ctx.roller,roundStats:ctx.roundStats,event:ctx.event,action}
        if(!save(flash,ctx.actor,"con",8+target.proficiencyBonus+mod(target,"int")))
            control(flash,ctx.actor,"blinded",{expireOnTarget:true})
    }
}

function freeReturn(ctx){
    const {actor,state,sim}=ctx
    if(!actor.position || state.turn?.actor!==actor)return
    return actor.infusionTrail?.find(point=>canTransfer(ctx,point) && (state.world ||
        !state.combatants.some(t=>t!==actor && !t.dead && t.position && sim.distance(state,t,{position:point,size:actor.size})<=0)))
}
const light="infused-light"
const models={
    ring:{name:"Кольцо восстановления заклинаний"},
    boots:{name:"Сапоги извилистого пути",range:15,actionSlot:"bonus"},
    radiant:{name:"Излучающее свет оружие · свет",actionSlot:"bonus"}
}
export const devicePowers={
    infusions:{
        data:(a,r)=>models[r.mode],
        resource:(a,r)=>r.mode==="ring"?r.resource:undefined,
        allowed:({actor},r)=>actor.srd.infusion?.mode===r.mode,
        targets(ctx,ignore,r){
            if(r.mode==="ring" && !(ctx.refill=pearlSlot(ctx.actor,[3,2,1])))return []
            if(r.mode==="boots" && !(ctx.destination=freeReturn(ctx)))return []
            return [ctx.actor]
        },
        score(ctx,ts,r){
            const {actor,state,sim,destination}=ctx
            if(r.mode==="ring")return pearlScore(ctx)
            if(r.mode==="radiant")return !effect(actor,light) && state.world?.illumination?.(actor)==="dark"?8:0
            if(!actor.turnActionSpent)return 0
            return state.combatants.some(t=>t.team!==actor.team && t.position && !t.dead &&
                t.engaged!==false && sim.distance(state,t,actor)<=5 &&
                sim.distance(state,t,{position:destination,size:actor.size})>5)?7:0
        },
        run(ctx,ts,r){
            const {actor,state,sim,roller,roundStats,destination}=ctx
            if(r.mode==="ring")return recoverSlot(ctx)
            if(r.mode==="radiant"){
                const old=effect(actor,light)
                if(old)return detach(ctx,old)
                return attach(ctx,actor,{key:light,remaining:Infinity,anchor:actor,follows:true,
                    zone:{kind:"light",position:{...actor.position},radius:30,dimRadius:60,feature:true}})
            }
            if(ctx.event(ctx,"teleport",{position:destination})){
                actor.position={...destination}
                sim.moved(state,actor,roller,roundStats,0)
            }
        }
    }
}
