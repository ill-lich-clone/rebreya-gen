import {srdCanTarget} from "./core.mjs"
import {travelStep,visible} from "../combat/scene-combat.mjs"
import {avoidDanger} from "./compulsion.mjs"

// Keep the movement budget local to this legendary action. In particular
// neither an earlier Dash nor an earlier Disengage carries into this move.
export function planStride(ctx,foes,{speed,allowed,advance}) {
    const {sim,state,actor,action}=ctx
    const {world}=state
    if (actor.srdHold || actor.srdIsolated || !actor.position) return
    const limit=at=>action.srd.stride*speed(actor,true,at)*5
    const feet=limit(actor.position)
    if (feet<(world?.grid.feet??5)) return
    const choices=[]
    for (const target of foes) {
        if (target.engaged===false || !target.position || !visible(state,actor,target) || !srdCanTarget(actor,target,action)) continue
        const d=sim.distance(state,actor,target)
        if (d<=5) return
        choices.push({target,d})
    }
    const danger=world && avoidDanger(state,actor)
    const walker=actor.diagonalSteps%2 ? Object.assign(Object.create(actor),{diagonalSteps:0}) : actor
    for (const {target,d} of choices.sort((a,b)=>a.d-b.d)) {
        if (!world) {
            const end=advance(actor,target,1,feet/5)
            if (allowed(state,actor,end,actor.position) && sim.distance(state,{position:end,size:actor.size},target)<d)
                return {target,end,feet}
            continue
        }
        const path=world.path(walker,target,5,state.combatants,null,null,danger)
        if (!path?.length) continue
        let spent=0,n=0,from=actor.position
        for(const step of path) {
            if (step.doorId || step.teleport || step.passageCost || !(step.cost>0) ||
                spent+step.cost>limit(step)+.001 || !allowed(state,actor,step,from)) break
            if (!n && !world.canStep(actor,step,state.combatants,false)) break
            n++
            spent+=step.cost
            from=step
        }
        if (n) return {target,path:path.slice(0,n),limit,allowed}
    }
}

export function stride(ctx,plan) {
    if (!plan) return false
    const {actor,action,sim,state,roller,roundStats}=ctx
    const {movementSpent,movementBonusFeet,diagonalSteps,disengaged,srdRunUp}=actor
    const free=!!action.srd.freeExit
    sim.consumeAction(actor,action)
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:plan.target.id})
    Object.assign(actor,{movementSpent:0,movementBonusFeet:0,diagonalSteps:0,disengaged:free,srdRunUp:null})
    try {
        if (plan.end) {
            const old=actor.position
            if (!free && sim.resolveOpportunityAttacks(state,actor,old,plan.end,roller,roundStats,false)===false) return true
            actor.position=plan.end
            sim.moved(state,actor,roller,roundStats,sim.distance(state,{position:old},actor))
        } else {
            const left=at=>plan.limit(at)-actor.movementSpent
            for(const step of plan.path) {
                if (!sim.canAct(actor) || sim.getWinner(state) || !plan.allowed(state,actor,step,actor.position) ||
                    !travelStep(sim,state,actor,step,roller,roundStats,left,plan.target,false)) break
            }
        }
    } finally {
        Object.assign(actor,{movementSpent,movementBonusFeet,diagonalSteps,disengaged,srdRunUp})
    }
    return true
}

export const legendaryOrigin=Symbol("legendaryOrigin")

// Evaluate the actual prepared actions, so disabled choices, range, charge
// costs, immunity and concentration follow the same rules as a normal cast.
export function planLegendSpell({sim,actor,state,action},score) {
    let best
    for (const spell of actor.actions) {
        if (spell.actionSlot!=="action" || !spell.tags.includes("spell") || spell.tags.includes("magicItem") ||
            spell.srd?.follow || spell.srd?.castTurns>1 || spell.srd?.metamagic ||
            action.srd.legendSpell==="cantrip" && (spell.spellLevel || spell.consumesSpellSlot) ||
            !sim.isActionAvailable(spell,state.options,actor)) continue
        // Follow-up activities use the original CombatActionModel constructor.
        const cast=Object.assign(Object.create(Object.getPrototypeOf(spell)),spell,
            {actionSlot:"legendary",legendaryCost:action.legendaryCost,[legendaryOrigin]:{card:action,spell}})
        const value=score(cast)
        if (value>0 && (!best || value>best.score)) best={cast,score:value}
    }
    return best
}
