import {detach,nearby,srdCanTarget} from "./core.mjs"
import {spellCheck} from "./checks.mjs"
import {body,nearest} from "../scene/geometry.mjs"
import {pointPosition} from "../combat/template-geometry.mjs"

const immune=new Set(["wall-of-force","forcecage","prismatic-wall","antimagic-field","casting","contagion-stun"])
const spell=e=>!e.removed && !e.permanent && !immune.has(e.key) && e.action?.tags?.includes("spell")
const onTarget=e=>spell(e) && !e.hand && !e.handGrip && !e.flame && (!e.zone || e.activeEffect || e.form || e.condition || e.outlines || e.key==="resilient-sphere")

export function dispellable(ctx,target,cleanse) {
    const {actor,state,action}=ctx
    const explicit=!cleanse && action.srd.targetId
    if (explicit && explicit!==target.id || cleanse && target.team!==actor.team) return false
    const any=explicit || target.team!==actor.team
    return target.srdEffects?.some(e=>onTarget(e) && (any || e.actor.team!==actor.team)) ||
        target.activeEffects?.some(e=>e.spellLevel!=null && (any ||
            state.combatants.some(c=>c.id===e.casterId && c.team!==actor.team)))
}

function reachable(ctx,point) {
    return nearby(ctx,ctx.actor,point,ctx.action.range) && srdCanTarget(ctx.actor,point,ctx.action)
}

// The caster may be far away. The target is the part of the magical effect
// that can be reached, including the near edge of a cloud or a wall.
function effectPoint(ctx,entry) {
    const {state,actor}=ctx, z=entry.zone
    if (!z) {
        if (entry.suppressed || entry.handGrip) return
        const point=entry.hand ?? entry.flame?.anchor ?? entry.target
        return reachable(ctx,point) ? point : null
    }
    if (z.absent || z.dormant) return
    if (z.points) {
        for (const position of z.points) {
            const part=effectPoint(ctx,{zone:{...z,position,points:null}})
            if (part) return part
        }
        return
    }
    const grid=state.world?.grid ?? {type:1,feet:5}
    const p=body(grid,actor), q=body(grid,z.position)
    if (p.levelId!==q.levelId) return
    const point={position:z.position,etherealPlane:z.etherealPlane}
    if (z.band) {
        const {parts,ring,x,y,base,top}=z.band
        const r=Math.hypot(p.x-x,p.y)
        const choices=ring ? [{x:x+ring*(r?(p.x-x)/r:1),y:y+ring*(r?(p.y-y)/r:0)}] :
            parts.map(s=>nearest(p,s.x,s.y,s.x+s.ux*s.length,s.y+s.uy*s.length))
        for (const v of choices) {
            const h=Math.max(base,Math.min(top,p.elevation))
            const part={...point,position:pointPosition({...v,elevation:h,levelId:q.levelId},grid)}
            if (reachable(ctx,part)) return part
        }
        return
    }
    if (reachable(ctx,point)) return point
    const dx=p.x-q.x,dy=p.y-q.y,dz=p.elevation-q.elevation
    let edge
    if (z.segment) edge={...q,...nearest(p,...z.segment)}
    else {
        const fraction=Math.min(1,z.radius/(Math.hypot(dx*grid.feet,dy*grid.feet,dz)||1))
        edge={...q,x:q.x+dx*fraction,y:q.y+dy*fraction,elevation:q.elevation+dz*fraction}
    }
    const part={...point,position:pointPosition(edge,grid)}
    if (!reachable(ctx,part) || state.world?.lineOfEffect?.(point,part)===false) return
    if ((z.web || z.clearings) && !state.world?.insideTerrain(z,part)) return
    return part
}

// Store the selection only on the transient action context. The caller can
// run availability checks repeatedly without modifying combat or action data.
export function chooseDispel(ctx) {
    const {state,actor,action}=ctx
    const {effectId,objectId,targetId}=action.srd
    if (targetId) return
    if (effectId) {
        for (const e of state.srdEffects ?? []) {
            if (e.id!==effectId || !spell(e)) continue
            const point=effectPoint(ctx,e)
            if (point) return {id:e.id,entry:e,point,target:e.target}
        }
        for (const t of state.combatants) {
            const live=t.activeEffects?.find(e=>e.spellLevel!=null && (e.id===effectId || e.sourceId===effectId))
            if (live && reachable(ctx,t)) return {id:effectId,target:t,live,point:t}
        }
        return
    }
    if (!objectId) for (const t of state.combatants) {
        if (t.team!==actor.team || t.dead || t.engaged===false || t.hidden && t!==actor) continue
        const harmful=t.srdEffects?.find(e=>onTarget(e) && e.actor.team!==actor.team)
        if (!harmful || !reachable(ctx,t)) continue
        const protectedBySpell=t.srdEffects.some(e=>onTarget(e) && e.actor.team===actor.team) ||
            t.activeEffects?.some(e=>e.spellLevel!=null && e.casterId!==harmful.actor.id)
        return protectedBySpell ? {id:harmful.id,entry:harmful,point:t,target:t} : {id:t.id,point:t,target:t,creature:true}
    }
    for (const e of state.srdHands ?? []) {
        if (!spell(e) || (objectId ? e.id!==objectId : e.actor.team===actor.team)) continue
        const point=effectPoint(ctx,e)
        if (point) return {id:e.id,entry:e,point,target:e.target}
    }
    for (const item of state.srdObjects ?? []) {
        if (item.srdBanished || objectId && item.id!==objectId) continue
        if (item.srdEffects?.some(e=>spell(e) && (objectId || e.actor.team!==actor.team)) && reachable(ctx,item))
            return {id:item.id,target:item,point:item,object:true}
    }
    if (objectId) return
    for (const e of state.srdZones ?? []) {
        if (!spell(e) || e.actor.team===actor.team || e.actor.engaged===false && !e.zone.light && !e.zone.spreads) continue
        const point=effectPoint(ctx,e)
        if (point) return {id:e.id,entry:e,point,target:e.target}
    }
}

export function dispel(ctx,creature) {
    const {slot,actor,state,sim,dispelPlan:plan}=ctx
    const target=plan?.target ?? creature
    const cleanse=ctx.key==="restoring-touch"
    const results=new Map()
    const check=(effect,level)=>{
        if (cleanse || slot>=level) return true
        const id=effect.concentrationId || effect
        if (!results.has(id)) results.set(id,spellCheck(ctx,actor,ctx.action,10+level,target)>=10+level)
        return results.get(id)
    }
    const entries=plan?.entry ? [plan.entry] : plan?.live ? [] : target.srdEffects ?? []
    for (const e of entries) {
        if (!spell(e) || (!plan || plan.creature) && !onTarget(e) || cleanse && e.actor.team===actor.team || !check(e,e.level ?? 0)) continue
        detach(ctx,e)
        if (cleanse || plan?.entry) return
    }
    if (plan?.entry) return
    for (const e of plan?.live ? [plan.live] : target.activeEffects ?? []) {
        if (e.spellLevel==null || cleanse && !state.combatants.some(c=>c.id===e.casterId && c.team!==actor.team)) continue
        if (!check(e,e.spellLevel)) continue
        sim.dispelActiveEffect(state,target,e)
        if (cleanse) return
    }
}
