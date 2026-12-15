import {igniteSphere} from "./fire.mjs"
import {attach,canSee,detach,dispelOverlappingLights,effect,inside,syncZones} from "./core.mjs"
import {refreshOccupants} from "./weather.mjs"
import {fieldControl} from "./field-control.mjs"
import {placement,withinReach} from "./projections.mjs"
import {body} from "../scene/geometry.mjs"

export {hasShapechanger} from "../scene/detection.mjs"

export function revertShape(ctx,entry,target) {
    for (const change of [...target.srdEffects ?? []]) {
        if (change.form || change.key==="alter-self") detach(ctx,change)
    }
    ;(entry.locked ??= new Set()).add(target.id)
}

export function blockedByMoon(state,target) {
    return state.srdZones?.some(e=>e.locked?.has(target.id) && inside(state,e,target))
}

export function startMobile(ctx,entry) {
    if (entry.removed) return
    if (ctx.key==="moonbeam") fieldControl(ctx,entry,"action")
    else if (ctx.key==="flaming-sphere" || ctx.key==="dust-devil") fieldControl(ctx,entry,"bonus")
}

function moveBeam(state,entry,t) {
    if (entry.createdTurn===state.srdTurn || inside(state,entry,t)) return
    const grid=state.world?.grid ?? {type:1,feet:5}
    const p=entry.zone.position, a=body(grid,p), b=body(grid,t)
    if (a.levelId!==b.levelId) return
    const dx=b.x-a.x, dy=b.y-a.y, dz=b.elevation-a.elevation
    const fraction=Math.min(1,60/Math.hypot(dx*grid.feet,dy*grid.feet,dz))
    const position={...p,x:p.x+fraction*dx,y:p.y+fraction*dy,elevation:a.elevation+fraction*dz}
    const origin={position:p,etherealPlane:entry.zone.etherealPlane}
    if (state.world?.lineOfEffect?.(origin,{...origin,position})===false) return
    return {position}
}

function spherePlan(ctx,entry,t) {
    const {state}=ctx
    const start=entry.zone.position
    const piece={id:entry.id,position:start,size:{width:1,height:1},speed:30,srdSphere:true,
        etherealPlane:entry.zone.etherealPlane,ignoredTerrain:["all"]}
    if (withinReach(ctx,piece,t)) return entry.key==="dust-devil"?undefined:{position:start,ram:true}
    const route=[]
    let left=30
    if (state.world) {
        const path=state.world.path(piece,t,5,state.combatants)
        for (const step of path) {
            if (step.doorId || step.teleport || step.climbing || step.cost>left) break
            piece.position={...piece.position,x:step.x,y:step.y,elevation:step.elevation ?? start.elevation}
            route.push(piece.position)
            left-=step.cost
            if (withinReach(ctx,piece,t)) break
        }
    } else {
        while (left>=5 && !withinReach(ctx,piece,t)) {
            const p=piece.position
            piece.position={...p,x:p.x+Math.sign(t.position.x-p.x),y:p.y+Math.sign(t.position.y-p.y)}
            route.push(piece.position)
            left-=5
        }
    }
    if (piece.position!==start) return {position:piece.position,route,ram:withinReach(ctx,piece,t)}
}

export function fieldTargets(ctx,entry,targets) {
    if (!entry) {
        for (const t of targets) {
            const point=placement(ctx,t)
            if (point) {
                ctx.fieldPlan={position:point}
                return [t]
            }
        }
        return []
    }
    const {actor,state,sim}=ctx, moon=entry.key==="moonbeam"
    // Keep a useful beam in place unless an ally needs to get out.
    if (moon && targets.some(t=>inside(state,entry,t)) &&
        !state.combatants.some(t=>t.team===actor.team && !t.dead && inside(state,entry,t))) return []
    const from={position:entry.zone.position,etherealPlane:entry.zone.etherealPlane}
    targets.sort((a,b)=>sim.distance(state,from,a)-sim.distance(state,from,b))
    for (const t of targets) {
        if (t.hidden || !canSee(ctx,actor,t)) continue
        const plan=moon ? moveBeam(state,entry,t) : spherePlan(ctx,entry,t)
        if (!plan) continue
        ctx.fieldPlan=plan
        return [t]
    }
    return []
}

export function moveField(ctx,target,trigger) {
    const {actor,action,state,key,fieldPlan,sim}=ctx
    const entry=effect(actor,key)
    if (!entry || !fieldPlan || entry.follow!==action) return
    if (entry.zone.position!==fieldPlan.position) {
        if (key==="flaming-sphere" && fieldPlan.route && (state.webCount || state.srdObjects?.length)) {
            for (const position of fieldPlan.route) igniteSphere(ctx,position,2.5)
        }
        entry.zone.position=fieldPlan.position
        if(key==="dust-devil" && state.world?.terrainAt && fieldPlan.route?.some(p=>
            ["sand","dust","dirt","gravel"].some(type=>state.world.terrainAt(actor,type,p))))
            attach({...ctx,action:entry.action,concentrationId:entry.concentrationId},actor,
                {key:"dust-cloud",remaining:1,zone:{kind:"fog",radius:10,position:{...fieldPlan.position},blockedByWalls:true}})
        dispelOverlappingLights(ctx)
        if (entry.removed) return
        syncZones(state)
        refreshOccupants(state,entry)
        entry.locked?.clear()
        sim.emit(state,"zones",actor)
    }
    if (key==="flaming-sphere" && fieldPlan.ram) trigger({...ctx,action:entry.action,castSaves:entry.castSaves,castDamage:entry.castDamage},
        entry,target,"ram")
}
