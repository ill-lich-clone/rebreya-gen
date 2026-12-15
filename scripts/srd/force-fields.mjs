import {body,EPS} from "../scene/geometry.mjs"
import {forcePoint,forceSide,nearFace,panels} from "../scene/force.mjs"
import {pointPosition} from "../combat/template-geometry.mjs"
import {canSee,detach,save,syncZones} from "./core.mjs"

const ordinary={type:1,feet:5}

export function forceGeometry(ctx,zone,target) {
    const {actor,action,state,key}=ctx, grid=state.world?.grid ?? ordinary
    const a=body(grid,actor), p=body(grid,target)
    const {forceMode,planeNormal,panelColumns}=action.srd
    if (key==="forcecage") {
        const large=Math.max(p.w*2*grid.feet,p.h*2*grid.feet,p.depth)>10
        const cage=forceMode==="cage" || !forceMode && large
        zone.force=cage ? "cage" : "box"
        zone.radius=cage?10:5
        if (grid.type===1 && Number.isInteger(zone.radius/grid.feet)) {
            p.x=Math.round(p.x)
            p.y=Math.round(p.y)
        }
        p.elevation+=zone.radius
    } else {
        zone.force=["plane","dome"].includes(forceMode) ? forceMode : "sphere"
        if (zone.force!=="dome") p.elevation+=p.depth/2
        if (zone.force==="plane") {
            const n=Array.isArray(planeNormal) && planeNormal.length===3 &&
                planeNormal.every(Number.isFinite) && Math.hypot(...planeNormal)>EPS ? planeNormal :
                Math.abs(p.x-a.x)>=Math.abs(p.y-a.y) ? [1,0,0] : [0,1,0]
            zone.panel=panels(n,panelColumns)
            zone.radius=Math.hypot(zone.panel.halfWidth,zone.panel.halfHeight)
        }
    }
    zone.position=pointPosition(p,grid)
}

export function clearBoundary(ctx,zone) {
    const {state,actor,sim}=ctx
    const grid=state.world?.grid ?? ordinary, z=forcePoint(zone,grid)
    const directions=[[1,0],[-1,0],[0,-1],[0,1],[1,1],[1,-1],[-1,-1],[-1,1]]
    for(const t of state.combatants) {
        if (t.dead || t.srdIsolated || !t.position) continue
        const a=body(grid,t)
        if (forceSide(z,a,grid.feet)!==0) continue
        let dx=a.x-z.center.x,dy=a.y-z.center.y
        if (z.panel) {
            const caster=body(grid,actor)
            const [nx,ny]=z.panel.n
            const sign=Math.sign((a.x-caster.x)*nx+(a.y-caster.y)*ny) || 1
            dx=nx*sign
            dy=ny*sign
        }
        directions.sort(([x,y],[u,v])=>(dx*u+dy*v)/Math.hypot(u,v)-(dx*x+dy*y)/Math.hypot(x,y))
        const offsets=directions.map(([x,y])=>[x,y,0])
        if (z.panel && Math.abs(z.panel.n[2])>EPS) offsets.unshift([0,0,1],[0,0,-1])
        const free=state.world?.forcedMovement?.(t,state.combatants)
        const floor=state.scene?.levels?.find(l=>l.id===a.levelId)?.bottom ?? 0
        let dest
        for (let r=1;r<=Math.ceil(zone.radius/grid.feet+2*Math.max(a.w,a.h)+1) && !dest;r++) {
            for (const [x,y,h] of offsets) {
                const p={...t.position,x:t.position.x+x*r,y:t.position.y+y*r,elevation:a.elevation+h*r*grid.feet}
                if (p.elevation<floor || forceSide(z,body(grid,t,p),grid.feet)!==1 || free && !free(p)) continue
                dest=p
                break
            }
        }
        if (!dest) {
            state.warnings.push(t.name+" — нет свободного места у границы силовой преграды.")
            continue
        }
        t.position=dest
        sim.moved(state,t,ctx.roller,ctx.roundStats,0)
    }
}

export function canExitCage(ctx,t,destination) {
    const {state}=ctx
    if (!state.srdZones?.length || !t.position) return true
    for (const entry of state.srdZones) {
        if (entry.removed || entry.key!=="forcecage") continue
        const grid=state.world?.grid ?? ordinary, z=forcePoint(entry.zone,grid)
        if (forceSide(z,body(grid,t),grid.feet)!==-1 ||
            destination && forceSide(z,body(grid,t,destination),grid.feet)===-1) continue
        const next={...ctx,actor:entry.actor,action:entry.action,castSaves:entry.castSaves}
        if (!save(next,t,"cha")) return false
    }
    return true
}

export function forceTarget(ctx) {
    const {state,actor,action,sim}=ctx
    const explicit=action.srd.effectId
    for (const entry of state.srdHands ?? []) {
        if (entry.suppressed || (explicit ? entry.id!==explicit : entry.actor.team===actor.team)) continue
        if (sim.distance(state,actor,entry.hand)<=action.range && canSee(ctx,actor,entry.hand) &&
            state.world?.lineOfEffect(actor,entry.hand)!==false) return {entry,id:entry.id}
    }
    const grid=state.world?.grid ?? ordinary
    for (const entry of state.srdZones ?? []) {
        if (!entry.zone.force || (explicit ? entry.id!==explicit : entry.actor.team===actor.team)) continue
        const zone=entry.zone, p=body(grid,actor), q=body(grid,zone.position)
        if (p.levelId!==q.levelId) continue
        const reach=zone.force==="globe" ? Infinity : Math.max(actor.senses?.truesight ?? 0,actor.senses?.seeInvisibility ?? 0)
        if (!reach) continue
        const face=nearFace(forcePoint(zone,grid),p,grid.feet)
        const point={position:pointPosition(face.point,grid)}
        if (sim.distance(state,actor,point)>Math.min(reach,action.range) ||
            !canSee(ctx,actor,point) || state.world?.lineOfEffect?.(actor,point)===false) continue
        return {entry,cut:face.cut,id:entry.id}
    }
}

export function destroyForce(ctx) {
    const {entry,cut}=ctx.forceTarget
    if (entry.removed) return
    if (entry.zone?.force==="cage" && entry.zone.radius>5 && cut) {
        ;(entry.zone.cuts ??= []).push(cut)
        syncZones(ctx.state)
        ctx.sim.emit(ctx.state,"zones",ctx.actor)
    } else detach(ctx,entry)
}
