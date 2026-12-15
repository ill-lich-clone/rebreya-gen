import {strideRoutes} from "../scene/landmarks.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {EPS,body,hitsBody} from "../scene/geometry.mjs"
import {attach,canSee} from "./core.mjs"
import {fitsLevel,rings} from "./summon-placement.mjs"
import {canExitCage} from "./force-fields.mjs"

function bearings(ctx) {
    const {actor,state}=ctx
    const {world}=state
    const avoid=actor.conditions?.some(c=>c.id==="frightened") ? [] : null
    let goal,best=Infinity,remembered=0
    function consider(t) {
        const gap=world.distance(actor,t)
        if (gap<best) { best=gap;goal=t }
    }
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || t.dead || t.excluded || t.currentHP<=0 ||
            t.engaged===false || t.srdIsolated || !t.position || !canSee(ctx,actor,t)) continue
        consider(t)
        avoid?.push(t)
    }
    const visible=!!goal
    if (actor.memory && (!visible || avoid)) for (const last of actor.memory.values()) {
        if (!last.position || world.canSee(actor,last) || avoid?.some(t=>t.id===last.id)) continue
        avoid?.push(last)
        if (!visible) {
            ++remembered
            consider(last)
        }
    }
    const loneMemory=remembered===1 && !!goal
    if (!goal && actor.rally?.position) consider(actor.rally)
    return {goal,avoid,loneMemory}
}

function canTravel({actor,state,sim}) {
    return state.world && actor.treeStrideRound!==state.round && sim.canAct(actor) && !actor.srdIsolated &&
        !ethereal(actor) && !actor.srdOrder && !actor.srdFrozen &&
        sim.availableMovement(actor)>=10 && !antimagicAt(state,actor)
}

function positionAllowed(ctx,trunk,traveler,free) {
    const {world}=ctx.state
    const p=traveler.position
    if (world.distance(traveler,trunk)>5+EPS || !fitsLevel(ctx.state,traveler,p)) return false
    const b=body(world.grid,traveler)
    if (hitsBody(b,b,body(world.grid,trunk)) || !free(p) || !world.lineOfEffect(trunk,traveler,true)) return false
    return !antimagicAt(ctx.state,traveler)
}

const sightCost=(world,from,goal)=>world.lineOfEffect(from,goal)?0:15

export function stridePlan(ctx,deciding) {
    if (!canTravel(ctx)) return
    const {state,actor,sim}=ctx,{world}=state
    const {goal,avoid,loneMemory}=bearings(ctx)
    if (deciding && !goal) return
    const gapBefore=goal && world.distance(actor,goal)
    const blocked=goal && sightCost(world,actor,goal)
    const initial=goal && gapBefore+blocked
    if (deciding && initial<=5) return
    const traveler={size:actor.size,depth:actor.depth??1}
    const limit=Math.ceil(5/world.grid.feet+Math.max(actor.size.width,actor.size.height))
    let best,free,cost=deciding?initial:Infinity
    const checked=new Set()
    for (const route of strideRoutes(ctx)) {
        const {position,destination}=route
        if (checked.has(destination) || antimagicAt(state,{position}) || antimagicAt(state,{position:destination})) continue
        checked.add(destination)
        const trunk={position:destination}
        // A useful adjacent exit cannot improve on a clear five-foot gap.
        // Skip far-away trees before building a placement index or casting rays.
        if (goal && world.distance(goal,trunk)>cost+limit*world.grid.feet+EPS) continue
        free??=world.placement(actor,state.combatants)
        for (const exit of rings(world.grid,destination,limit)) {
            traveler.position=exit
            const gap=goal ? world.distance(traveler,goal) : 0
            if (gap>=cost-EPS || avoid && avoid.some(t=>!sim.allowsApproach(actor,t,exit)) ||
                !positionAllowed(ctx,trunk,traveler,free)) continue
            const score=gap+(goal ? sightCost(world,traveler,goal) : 0)
            if (score>=cost-EPS) continue
            const reconnect=loneMemory && !!blocked && score===gap && gapBefore-gap>=10
            best={...route,exit,reconnect}
            cost=score
            if (!goal || cost<=5) return best
        }
    }
    return best
}

function move(ctx,plan,recheck) {
    const {state,actor,sim}=ctx
    const {world}=state
    const {position,destination,exit}=plan
    if (recheck) {
        const body={size:actor.size,depth:actor.depth??1,position:exit}
        if (!canTravel(ctx) || world.distance(actor,{position})>5 || !world.lineOfEffect(actor,{position},true) ||
            antimagicAt(state,{position}) || antimagicAt(state,{position:destination}) ||
            !positionAllowed(ctx,{position:destination},body,world.placement(actor,state.combatants))) return
    }
    actor.treeStrideRound=state.round
    actor.movementSpent=(actor.movementSpent??0)+10
    if (!canExitCage(ctx,actor,exit)) return
    actor.position=exit
    sim.moved(state,actor,ctx.roller,ctx.roundStats,0)
}

export function castStride(ctx) {
    // A counterspell or ending a different concentration can change the map
    // after the declaration. Never choose another exit without a new turn.
    attach(ctx,ctx.actor,{onPhase(next,phase,entry) {
        if (phase!=="start" || next.actor!==entry.actor || entry.removed || entry.remaining<=1) return
        const plan=stridePlan(next,true)
        if (plan) move(next,plan,false)
    }})
    if (ctx.treePlan) move(ctx,ctx.treePlan,true)
}
