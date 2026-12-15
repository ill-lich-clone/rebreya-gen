import {avoidDanger} from "./compulsion.mjs"
import {objectMoved} from "./light-sources.mjs"
import {gravityVolume} from "./save-subjects.mjs"
import { attach,canSee,effect,has,nearby,save } from "./core.mjs"
import { airborne,impact,settleFalls } from "./falling.mjs"
import { ceiling,elevationOf,verticalPosition } from "./flight.mjs"
import { suspendMovement } from "./movement-effects.mjs"
import { body } from "../scene/geometry.mjs"

function update(ctx,target,position,cost=0) {
    target.position=position
    if (target.maxHP==null) {
        objectMoved(ctx,target)
        ctx.sim.emit(ctx.state,"moveObject",ctx.actor,{objectId:target.id,name:target.name,position:{...position}})
        return
    }
    if (cost) target.movementSpent=(target.movementSpent || 0)+cost
    ctx.sim.moved(ctx.state,target,ctx.roller,ctx.roundStats,cost)
}

export function canLevitate(state,target) {
    return !airborne(target) && !target.anchored && !((target.weight ?? target.srd?.weight)>500) &&
        elevationOf(target)<ceiling(state,target)
}

export function levitateObject(ctx,explicit=false) {
    const {state,actor,action}=ctx
    if (!state.srdObjects?.length || action.srd.wearerOnly || action.srd.origin==="ascendant-step" ||
        action.srd.metamagic==="twinned-spell") return
    return state.srdObjects.find(o=>(explicit ? o.id===action.srd.objectId : o.team!=="neutral" && o.team!==actor.team) &&
        o.weight>0 && !o.srdBanished && !o.srdFloating && canLevitate(state,o) &&
        nearby(ctx,actor,o,action.range) && canSee(ctx,actor,o))
}

function support(state,entry) {
    const t=entry.target
    suspendMovement(t,entry,elevationOf(t)>entry.floor && !state.world?.hasHandhold?.(t))
}

export function levitate(ctx,target) {
    const {actor,action,state}=ctx
    const object=ctx.levitatedObject
    if (object) target=object
    else if (target.team!==actor.team && save(ctx,target,"con")) return
    const floor=elevationOf(target)
    const point=verticalPosition(state,target,floor+20,p=>
        target===actor || nearby(ctx,actor,{position:p,size:target.size},action.range))
    if (!point) return
    const entry=attach(ctx,target,{floor,object,adjusted:state.srdTurn,
        onPhase(turn,phase,link) {
            if (!object && turn.actor===target && (phase==="move" || phase==="start")) support(state,link)
        },
        onDetach(turn,link) {
            if (object) {
                delete object.srdFloating
                if (!object.srdBanished && state.srdObjects.includes(object)) update(ctx,object,{...object.position,elevation:floor})
                return
            }
            settleFalls({...ctx,...turn,roller:turn.roller ?? ctx.roller,roundStats:turn.roundStats ?? ctx.roundStats},
                [{victim:target,floor,lift:link}],false)
        }})
    if (object) object.srdFloating=true
    if (actor!==target) {
        entry.follow=new action.constructor({name:action.name+" · Изменить высоту",id:entry.id+"-adjust",sourceId:action.sourceId,
            type:"srd",actionSlot:"action",range:action.range,tags:["feature","adjust-levitation"],
            srd:{key:"adjust-levitation",link:entry.id,direction:actor.team===target.team?-1:1}})
        actor.actions.push(entry.follow)
    }
    update(ctx,target,point)
}

export function adjustPlan(ctx) {
    const {state,actor,action}=ctx
    if (actor.srdIsolated) return
    for (const entry of state.srdEffects ?? []) {
        if (entry.actor!==actor || entry.id!==action.srd.link || entry.adjusted===state.srdTurn) continue
        const {target,floor}=entry
        if (entry.object && (target.srdBanished || !state.srdObjects?.includes(target))) return
        if (target.dead || target.srdIsolated || !nearby(ctx,actor,target,action.range)) return
        const z=Math.max(floor,elevationOf(target)+(action.srd.direction<0?-20:20))
        const position=verticalPosition(state,target,z,p=>nearby(ctx,actor,{position:p,size:target.size},action.range))
        if (position) return {entry,position}
    }
}

export function adjust(ctx) {
    const plan=ctx.levitatePlan ?? adjustPlan(ctx)
    if (!plan) return
    plan.entry.adjusted=ctx.state.srdTurn
    update(ctx,plan.entry.target,plan.position)
}

// Losing sight can leave a self-levitating caster without any lateral
// movement. Use the normal concentration cleanup, including landing events.
export function landForSearch(sim,state,actor) {
    const entry=effect(actor,"levitate")
    if (!entry || entry.actor!==actor || !entry.concentrationId || actor.concentration?.id!==entry.concentrationId ||
        entry.adjusted===state.srdTurn || !actor.srdSuspended?.has(entry) || actor.srdSuspended.size>1 ||
        has(actor,"grappled") || has(actor,"restrained") || actor.srdSwallowed || actor.srdGlobe ||
        elevationOf(actor)<=entry.floor || state.world.hasHandhold(actor)) return false
    const ground=verticalPosition(state,actor,entry.floor)
    if (ground?.elevation!==entry.floor) return false
    const landing={size:actor.size,depth:actor.depth,srdEffects:actor.srdEffects.filter(e=>e!==entry)}
    const avoid=avoidDanger(state,landing,true,elevationOf(actor))
    if (avoid?.(body(state.world.grid,actor,ground))) return false
    return sim.endConcentration(state,actor,{reason:"спуск для поиска противника"})
}

export function floatForAction(ctx,action,range) {
    const {actor,state,sim,roller,roundStats}=ctx
    const entry=effect(actor,"levitate")
    if (!entry || entry.actor!==actor || entry.adjusted===state.srdTurn || !action ||
        has(actor,"grappled") || has(actor,"restrained") || !sim.canAct(actor)) return false
    const victim=sim.chooseMovementTarget(state,actor,action)
    if (!victim || victim.team===actor.team || !state.world.canSee(actor,victim)) return false
    const current=elevationOf(actor), goal=elevationOf(victim)
    const desired=range<20 ? Math.max(entry.floor,goal+Math.min(range,5)) : Math.min(entry.floor+40,goal+range-5)
    const speed=actor.srdMovementBase?.speed ?? actor.speed
    const budget=Math.min(20,speed+(actor.movementBonusFeet || 0)-(actor.movementSpent || 0))
    if (budget<=0) return false
    const position=verticalPosition(state,actor,current+Math.max(-budget,Math.min(budget,desired-current)))
    if (!position) return false
    const origin=actor.position
    if ((!actor.disengaged || state.sentries) && sim.resolveOpportunityAttacks(state,actor,origin,position,roller,roundStats)===false) return false
    if (entry.removed || actor.position!==origin || !sim.canAct(actor)) return false
    entry.adjusted=state.srdTurn
    update(ctx,actor,position,Math.abs(position.elevation-current))
    return true
}

export function reverseGravity(ctx,target) {
    const {actor,state}=ctx
    const grid=state.world?.grid ?? {type:1,feet:5}
    const position={...target.position}, center=body(grid,{position})
    const raised=new Map(), objects=new Map()
    const inArea=gravityVolume(state,position)
    const entry=attach(ctx,actor,{
        zone:{kind:"reverseGravity",position,radius:50,height:100},
        onDetach(turn) {
            settleFalls({...ctx,roller:turn.roller ?? ctx.roller,roundStats:turn.roundStats ?? ctx.roundStats},[...raised.values()])
            raised.clear()
            for (const [object,floor] of objects) {
                delete object.srdFloating
                if (!object.srdBanished && state.srdObjects.includes(object)) update(ctx,object,{...object.position,elevation:floor})
            }
            objects.clear()
        },
        onPhase(turn,phase) {
            if (phase!=="move") return
            const victim=turn.actor
            if (victim.dead || victim.srdIsolated) return
            const prior=raised.get(victim)
            if (prior) {
                if (inArea(victim)) return
                raised.delete(victim)
                settleFalls({...ctx,roller:turn.roller,roundStats:turn.roundStats},[prior])
            } else raise(victim,turn)
        }})
    function raise(victim,turn) {
        if (entry.removed || victim.dead || victim.srdIsolated || victim.anchored ||
            airborne(victim) || raised.has(victim) || !victim.position || !inArea(victim)) return
        const next={...ctx,roller:turn.roller,roundStats:turn.roundStats}
        if ((victim.handhold || state.world?.hasHandhold?.(victim)) && save(next,victim,"dex",ctx.action.saveDC,{ignoreCover:true})) return
        const floor=elevationOf(victim), top=center.elevation+100
        const point=verticalPosition(state,victim,top)
        if (!point) return
        raised.set(victim,{victim,floor,lift:entry})
        suspendMovement(victim,entry,true)
        update(next,victim,point)
        if (!entry.removed && (point.elevation<top || ceiling(state,victim)===top))
            impact(next,victim,point.elevation-floor)
    }
    for (const object of state.srdObjects ?? []) {
        if (object.anchored || object.srdFloating || object.srdBanished || !inArea(object)) continue
        const point=verticalPosition(state,object,center.elevation+100)
        if (!point) continue
        objects.set(object,elevationOf(object))
        object.srdFloating=true
        update(ctx,object,point)
    }
    for (const victim of state.combatants) raise(victim,ctx)
}
