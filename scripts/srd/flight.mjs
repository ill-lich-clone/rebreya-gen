import {diveForAction} from "../origins/dive.mjs"
import {duelMove} from "../origins/compulsion.mjs"
import {spiderGrip,spiderShoes} from "./movement-effects.mjs"
import { attach, detach, effect, has } from "./core.mjs"
import { ethereal } from "../scene/space-guards.mjs"
import { settleFalls } from "./falling.mjs"

export const elevationOf=t=>t.position?.elevation ?? 0
const flyingByMagic=actor=>effect(actor,"fly") || effect(actor,"gaseous-form") || effect(actor,"levitate") ||
    !actor.srdMobilityBlocked && (actor.srd?.wards?.wingedBoots || actor.srd?.wards?.["wings-of-flying"] && effect(actor,"wings-of-flying"))
const levelFor=(state,t)=>state.scene?.levels?.find(l=>l.id===(t.position.levelId ?? state.world?.grid?.defaultLevel))
export function ground(state,t) {
    return t.srdFlightFloor ?? (t.flying ? levelFor(state,t)?.bottom ?? 0 : elevationOf(t))
}

export function ceiling(state,t) {
    const top=levelFor(state,t)?.top
    return top==null ? Infinity : top-(t.depth ?? 1)*(state.world?.grid?.feet ?? 5)
}

// Test the full swept volume. Only shorten the move if the original endpoint
// is obstructed, outside spell range, or would lose the intended target.
export function verticalPosition(state,t,desired,allowed) {
    const start=elevationOf(t)
    const end=Math.min(desired,ceiling(state,t))
    if (desired>start && end<=start || desired===start) return
    const canMove=state.world?.forcedMovement?.(t,state.combatants)
    const step=end>start ? 5 : -5
    for (let z=end; (z-start)*step>0; z-=step) {
        const next={...t.position,elevation:z}
        if (canMove && !canMove(next)) continue
        if (!allowed || allowed(next)) return next
    }
}

export function setAirborne(t,floor) {
    t.flying=elevationOf(t)>floor
    if (t.flying) t.srdFlightFloor=floor
    else delete t.srdFlightFloor
    if (t.srdMovementBase) t.srdMovementBase.flying=t.flying
}

export function checkFlight(ctx,target) {
    if (target.srdClimbing && !target.srdIsolated) {
        if (target.currentHP>0 && (target.monkStride || spiderGrip(target) || spiderShoes(target) || effect(target,"spider-climb")) && !has(target,"prone") &&
            !has(target,"unconscious") && !has(target,"paralyzed") && ctx.state.world.clinging(target)) return
        delete target.srdClimbing
        ctx.state.srdClimbers?.delete(target)
    }
    if ((!target.flying && target.srdFlightFloor==null) || target.srdIsolated || target.dead ||
        target.srdSuspended?.size || ethereal(target) || flyingByMagic(target) || effect(target,"feather-fall") || effect(target,"earthbind")) return
    if (target.movement?.fly && (target.srd?.hover || target.currentHP>0 && !has(target,"prone") && !has(target,"restrained") &&
        !has(target,"grappled") && !has(target,"paralyzed") && !has(target,"stunned") && !has(target,"unconscious"))) return
    const floor=ground(ctx.state,target)
    target.flying=false
    if (target.srdMovementBase) target.srdMovementBase.flying=false
    delete target.srdFlightFloor
    if (elevationOf(target)<=floor) return
    const row={victim:target,floor}
    if (ctx.falls) ctx.falls.push(row)
    else settleFalls(ctx,[row])
}

export function onFlightEnd(ctx,entry) {
    const {event,roller,roundStats}=ctx
    const previous=entry.onDetach
    entry.onDetach=(next,old)=>{
        previous?.(next,old)
        checkFlight({...next,event,roller:next.roller ?? next.state.roller ?? roller,roundStats:next.roundStats ?? roundStats,
            actor:entry.actor,action:entry.action},entry.target)
    }
}

export function wings(ctx) {
    const {actor,action}=ctx
    if (ctx.key==="fold-wings") return detach(ctx,effect(actor,"dragon-wings"))
    const entry=attach(ctx,actor,{remaining:Infinity})
    onFlightEnd(ctx,entry)
    entry.follow=new action.constructor({id:entry.id+"-fold",name:"Убрать крылья",sourceId:action.sourceId,
        type:"srd",actionSlot:"bonus",tags:["feature","fold-wings"],srd:{key:"fold-wings"}})
    actor.actions.push(entry.follow)
}

export function flyForAction(ctx,action,range,movement,border=false) {
    const {sim,state,actor,roller,roundStats}=ctx
    if (!action || !border && !actor.movement?.fly || actor.srdHold || !movement.left() ||
        has(actor,"prone") || action.type==="heal" || action.type==="effect") return false
    const target=sim.chooseMovementTarget(state,actor,action)
    if (!target || target.team===actor.team || !state.world.canSee(actor,target)) return false
    const current=elevationOf(actor), goal=elevationOf(target)
    const floor=border ? levelFor(state,actor)?.bottom ?? 0 : ground(state,actor)
    const budget=border ? movement.left()/2 :
        Math.min(movement.left(),Math.max(0,actor.movement.fly+(actor.movementBonusFeet || 0)-(actor.movementSpent || 0)))
    if (budget<1) return false
    if(!border && actor.srd?.origins?.rules.dive && diveForAction(ctx,target,action,range,floor,movement,budget))return true
    const ranged=range>=20 && !action.tags.includes("melee")
    let desired
    if (Math.abs(goal-current)>range) desired=goal-Math.sign(goal-current)*range
    else if (!border && ranged && !target.movement?.fly && !target.flying && current<floor+20 &&
        target.actions.some(a=>a.tags.includes("melee")) && sim.distance(state,actor,target)<=range &&
        (actor.disengaged || sim.distance(state,actor,target)>5)) desired=floor+20
    else return false
    const z=Math.max(floor,Math.min(current+budget,Math.max(current-budget,desired)))
    const point=verticalPosition(state,actor,z,next=>{
        const candidate={id:actor.id,position:next,size:actor.size,depth:actor.depth,senses:actor.senses,
            sight:actor.sight,conditions:actor.conditions,srd:actor.srd,srdEffects:actor.srdEffects}
        return movement.allowedStep(next) && state.world.canSee(candidate,target) && state.world.lineOfEffect(candidate,target) &&
            (!ranged || state.world.distance(candidate,target)<=Math.max(range,sim.distance(state,actor,target)))
    })
    if (!point) return false
    const distance=Math.abs(point.elevation-current), cost=border?2*distance:distance, origin=actor.position
    if (actor.originDuel && !duelMove(ctx,point))return false
    if ((!actor.disengaged || state.sentries) && sim.resolveOpportunityAttacks(state,actor,origin,point,roller,roundStats,movement.voluntary)===false) return false
    if (!sim.canAct(actor) || sim.getWinner(state) || actor.position!==origin || !(border?effect(actor,"etherealness"):actor.movement.fly) || movement.left()<cost) return false
    actor.position=point
    actor.movementSpent=(actor.movementSpent || 0)+cost
    if (!border) setAirborne(actor,floor)
    sim.moved(state,actor,roller,roundStats,distance)
    return true
}

// Wing Attack grants a separate move, not Disengage. Aim for an aerial
// position from which the dragon can still threaten the area on its turn.
export function wingLift(ctx,speed,allowed) {
    const {sim,state,actor,roller,roundStats}=ctx
    if (!state.world || !actor.movement?.fly || actor.srdHold || actor.srdIsolated ||
        has(actor,"prone") || !sim.canAct(actor) || sim.getWinner(state)) return
    const floor=ground(state,actor), current=elevationOf(actor)
    const budget=()=>Math.min(actor.movement.fly,speed(actor,true)*5)/2
    const rise=Math.min(budget(),floor+20-current)
    if (!(rise>0)) return
    const origin=actor.position
    const point=verticalPosition(state,actor,current+rise,next=>allowed(state,actor,next,origin))
    if (!point) return
    const feet=point.elevation-current, previous=actor.disengaged
    actor.disengaged=false
    try {
        if (sim.resolveOpportunityAttacks(state,actor,origin,point,roller,roundStats,false)===false ||
            !sim.canAct(actor) || sim.getWinner(state) || actor.position!==origin || has(actor,"prone") ||
            !(budget()>=feet)) return
        actor.position=point
        setAirborne(actor,floor)
        sim.moved(state,actor,roller,roundStats,feet)
    } finally {
        actor.disengaged=previous
    }
}

export function earthboundDescent(ctx,entry){
    const {state,sim,roller,roundStats}=ctx
    const t=entry.target
    if(!t.flying || t.movement?.fly || entry.lastDescent===state.round || t.dead || t.srdIsolated)return
    entry.lastDescent=state.round
    const floor=ground(state,t)
    const next=verticalPosition(state,t,Math.max(floor,elevationOf(t)-60))
    if(next)t.position=next
    setAirborne(t,floor)
    if(next)sim.moved(state,t,roller,roundStats,0)
}
