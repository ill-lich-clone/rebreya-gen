import {objectMoved} from "./light-sources.mjs"
import {attach,canSee,nearby,save,sizeRank,syncZones} from "./core.mjs"
import {body} from "../scene/geometry.mjs"
import {forcePoint,nearFace} from "../scene/force.mjs"
import {pointPosition} from "../combat/template-geometry.mjs"

const ordinary={type:1,feet:5}

export function globeTargets(ctx,ignoreRange) {
    const {actor,action,state,sim}=ctx
    const {objectId,targetId}=action.srd
    if (objectId) {
        const item=state.srdObjects?.find(t=>t.id===objectId)
        if (!item || item.srdBanished || item.srdGlobe || sizeRank(item)>3 || !nearby(ctx,actor,item,action.range)) return []
        ctx.globeObject=item
        return [actor]
    }
    ctx.globeObject=null
    return state.combatants.filter(t=>!t.dead && t.engaged!==false && t.position && !t.srdGlobe && sizeRank(t)<=3 &&
        (targetId ? t.id===targetId : t.team!==actor.team && t.team!=="neutral") &&
        (ignoreRange || sim.canTarget(state,actor,t,action)))
}

function release(entry) {
    if (!entry.carrier) return
    delete entry.carrier.srdCarryingSphere
    delete entry.carrier
}

export function castGlobe(ctx,subject) {
    const {actor,state}=ctx, target=ctx.globeObject ?? subject
    if (!ctx.globeObject && target.team!==actor.team && save(ctx,target,"dex")) return
    const grid=state.world?.grid ?? ordinary, p=body(grid,target)
    const zone={kind:"barrier",force:"globe",owner:target.id,radius:Math.max(p.w*grid.feet,p.h*grid.feet,p.depth/2),
        position:{...target.position}}
    const entry=attach(ctx,target,{zone,anchor:target,follows:true,object:ctx.globeObject,
        onDetach(c,link) {
            delete target.srdGlobe
            release(link)
        },
        onPhase(c,phase,link) {
            if (phase==="start" && link.carrier && (!c.sim.canAct(link.carrier) || link.carrier.srd?.handsFull)) release(link)
        }})
    target.srdGlobe=entry
    if (!ctx.globeObject) ctx.sim.involveTarget(state,actor,target,"сфера")
}

export function rollGlobe(ctx,position) {
    const {state,actor,sim}=ctx, entry=actor.srdGlobe
    if (!entry || entry.carrier || !state.world || !sim.canAct(actor) || !actor.actionSlotsRemaining) return false
    let left=actor.speed/2
    if (!(left>0)) return false
    let to=position && {position}
    if (!to) {
        let distance=Infinity
        for (const enemy of state.combatants) {
            if (enemy.dead || !enemy.engaged || enemy.team===actor.team || enemy.team==="neutral" || !canSee(ctx,actor,enemy)) continue
            const d=sim.distance(state,actor,enemy)
            if (d<distance) {to=enemy;distance=d}
        }
    }
    if (!to) return false
    const steps=state.world.path(actor,to,0,state.combatants,position ? null : left)
    let spent=false
    for (const step of steps) {
        if (step.doorId || step.teleport || step.jump || step.climb || step.cost>left || entry.removed) break
        if (!spent) {
            if (!sim.spendTurnAction(actor)) break
            spent=true
        }
        left-=step.cost
        actor.position={...actor.position,x:step.x,y:step.y,elevation:step.elevation}
        sim.moved(state,actor,ctx.roller,ctx.roundStats,step.cost)
    }
    return spent
}

export function carryGlobe(ctx,target) {
    const {actor,state,sim}=ctx, entry=target?.srdGlobe
    if (!entry || actor===target || entry.carrier || actor.srdGlobe || actor.srdCarryingSphere ||
        actor.srd?.handsFull || actor.srdHold || !sim.canAct(actor) || !state.world || !canSee(ctx,actor,target)) return false
    const grid=state.world.grid
    const {point}=nearFace(forcePoint(entry.zone,grid),body(grid,actor),grid.feet)
    if (!nearby(ctx,actor,{position:pointPosition(point,grid)},5)) return false
    entry.carrier=actor
    actor.srdCarryingSphere=entry
    return true
}

export function followCarrier(ctx,origin,step) {
    const {actor,state,sim}=ctx, entry=actor.srdCarryingSphere
    if (!entry) return
    const t=entry.target
    if (step.teleport || step.jump || !state.world.forcedMovement(t,state.combatants)(origin)) {
        release(entry)
        return
    }
    t.position={...origin}
    if (entry.object) {
        entry.zone.position={...origin}
        syncZones(state)
        objectMoved(ctx,t)
        sim.emit(state,"moveObject",actor,{objectId:t.id,position:{...t.position}})
    } else sim.moved(state,t,ctx.roller,ctx.roundStats,0)
}

export function aidGlobe(ctx) {
    const {actor,state}=ctx
    if (!state.world || actor.srdCarryingSphere || actor.srdHold) return
    for (const e of state.srdZones) {
        if (e.zone.force==="globe" && e.target.team===actor.team && e.target.currentHP<e.target.maxHP/2 &&
            carryGlobe(ctx,e.target)) return true
    }
}
