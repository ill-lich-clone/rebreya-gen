import {aquaticRespiration, underwater, needsAir, racialBreath, skinBreathing} from "../scene/water.mjs"
import {elevationOf,verticalPosition} from "./flight.mjs"

export function ascend(ctx,t,entry) {
    const {state,sim,roller,roundStats}=ctx
    const water=state.world?.waterAt?.(t)
    if (!water || entry.liftRound===state.round) return
    const z=elevationOf(t)
    const point=verticalPosition(state,t,Math.min(water.surface,z+60))
    if (!point) return
    entry.liftRound=state.round
    t.position=point
    sim.moved(state,t,roller,roundStats,point.elevation-z)
}

export function breath(ctx,phase) {
    const {actor,state,sim}=ctx
    if (actor.dead || actor.srdIsolated) return
    if (phase==="start") {
        const walk=actor.srdEffects?.find(e=>e.key==="water-walk")
        if (walk) ascend(ctx,actor,walk)
    }
    const race=racialBreath(actor)
    if (!needsAir(actor)) {
        if(phase==="end" && race?.mode==="skin" && underwater(actor) && skinBreathing(actor) &&
            !actor.srd?.aquatic && !actor.srd?.wards?.mantaUp && !actor.srd?.wards?.air &&
            !actor.srdEffects?.some(e=>!e.removed && (e.key==="water-breathing" || e.aquatic)))
            actor.skinBreathSpent=(actor.skinBreathSpent||0)+1
        if (actor.srdBreath) delete actor.srdBreath
        return
    }
    const con=actor.abilityMods?.con ?? 0
    if(race?.mode==="endless" && !actor.srdSmother && sim.canAct(actor)){
        if(actor.srdBreath)delete actor.srdBreath
        return
    }
    const left=Math.max(5,10*(1+con),race?.mode==="hold"?race.rounds:0)
    const air=actor.srdBreath??={left,reserve:Math.max(1,con)}
    if (actor.srdSmother) {
        air.left=0
        air.smother=true
    }
    if (phase==="end") {
        if (air.left>0) air.left--
        else if (air.reserve>0) air.reserve--
    } else if (phase==="start" && !air.left && !air.reserve) {
        air.out=true
        if (actor.currentHP>0) sim.reduceToZero({...ctx,environmental:true,suffocation:true,action:{name:"Удушье"}},actor)
        else if (actor.lifeState==="stable") actor.lifeState="unstable"
    }
}

// Vertical swimming uses the same distance as a horizontal step. When the
// remaining air is barely enough, reaching the surface takes priority.
export function swimForAction(ctx,action,range,movement) {
    const {sim,state,actor,roller,roundStats}=ctx
    const water=state.world.waterAt(actor)
    if (!water || actor.srdHold || !sim.canAct(actor)) return false
    const free=actor.srdEffects?.some(e=>e.key==="freedom-of-movement")
    const rate=actor.movement.swim>0 || actor.srd?.wards?.climbingGloves || free ? 1 : 2
    const budget=movement.left()/rate
    if (budget<=0) return false
    const z=elevationOf(actor),air=actor.srdBreath
    let desired
    if (air && air.left+air.reserve<=Math.ceil((water.surface-z)/budget)+1) desired=water.surface
    else {
        if (!action || action.type==="heal" || action.type==="effect") return false
        const t=sim.chooseMovementTarget(state,actor,action)
        if (!t || t.team===actor.team || !t.position || !state.world.canSee(actor,t)) return false
        const goal=elevationOf(t)
        if (Math.abs(goal-z)<=range) return false
        desired=Math.min(water.surface,goal-Math.sign(goal-z)*range)
    }
    const limit=z+Math.max(-budget,Math.min(budget,desired-z))
    const point=verticalPosition(state,actor,limit,p=>movement.allowedStep(p) &&
        (p.elevation===water.surface || state.world.waterAt(actor,p)))
    if (!point) return false
    const origin=actor.position
    if ((!actor.disengaged || state.sentries) && sim.resolveOpportunityAttacks(state,actor,origin,point,roller,roundStats,movement.voluntary)===false) return false
    const distance=Math.abs(point.elevation-z)
    if (!sim.canAct(actor) || sim.getWinner(state) || actor.position!==origin || movement.left()<rate*distance) return false
    actor.position=point
    actor.movementSpent=(actor.movementSpent || 0)+rate*distance
    sim.moved(state,actor,roller,roundStats,distance)
    return true
}
