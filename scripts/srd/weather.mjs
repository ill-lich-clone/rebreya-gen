import {igniteField} from "./fire.mjs"
import {body,inBounds,nearest} from "../scene/geometry.mjs"
import {detach,inside,syncZones} from "./core.mjs"

const ordinary={type:1,feet:5}
const center=(position,zone)=>({position,etherealPlane:zone.etherealPlane})
const drifts=key=>key==="cloudkill" || key==="incendiary-cloud"
export const dispersible=key=>drifts(key) || key==="fog-cloud" || key==="stinking-cloud" || key==="fetid-cloud"

export function dispersionDelay(key,mph) {
    if (!(mph>=10) || !dispersible(key)) return Infinity
    if (key==="stinking-cloud") return mph>=20 ? 1 : 4
    if ((key==="cloudkill" || key==="fetid-cloud") && mph<20) return Infinity
    return 0
}

export function removeField(ctx,entry) {
    if (entry.concentrationId && entry.actor.concentration?.id===entry.concentrationId)
        ctx.sim.endConcentration(ctx.state,entry.actor,{reason:entry.action.name})
    if (!entry.removed) detach(ctx,entry)
}

// Crossing a stationary creature with a moving field is not entry by that creature.
export function refreshOccupants(state,entry) {
    if (!entry.occupants) return
    entry.occupants.clear()
    for (const t of state.combatants) if (!t.dead && inside(state,entry,t)) entry.occupants.add(t.id)
}

function drift(ctx,entry) {
    const {zone,actor}=entry, {state}=ctx, {world}=state, grid=world?.grid ?? ordinary
    const origin=body(grid,actor), p=body(grid,zone.position)
    let dx=p.x-origin.x, dy=p.y-origin.y
    const length=Math.hypot(dx,dy)
    if (!length) return
    dx/=length
    dy/=length
    const start=zone.position
    for (let moved=0;moved<10;) {
        moved=Math.min(10,moved+grid.feet)
        const point={...start,x:start.x+dx*moved/grid.feet,y:start.y+dy*moved/grid.feet}
        if (state.scene?.bounds && !inBounds(state.scene.bounds,body(grid,point)) ||
            world?.lineOfEffect?.(center(zone.position,zone),center(point,zone))===false) break
        zone.position=entry.key==="cloudkill" && !zone.etherealPlane && world?.sink ? world.sink(point) : point
        if (zone.position.levelId!==start.levelId) break
    }
    if (zone.position===start) return
    if (blownAway(ctx,entry)) return
    syncZones(state)
    refreshOccupants(state,entry)
    if (entry.key==="incendiary-cloud") igniteField(ctx,entry)
    ctx.sim.emit(state,"zones",actor)
}

export function immersed(state,zone,target) {
    const grid=state.world?.grid ?? ordinary
    const p=body(grid,zone.position), t=body(grid,target)
    const dz=t.elevation-p.elevation
    return Math.hypot((Math.abs(p.x-t.x)+t.w)*grid.feet,(Math.abs(p.y-t.y)+t.h)*grid.feet,
        Math.max(Math.abs(dz),Math.abs(dz+t.depth)))<=zone.radius+1e-7
}

export function extinguish(ctx,inArea,previous) {
    const {state,actor}=ctx
    const extinguished=state.world?.extinguished
    if (!extinguished) return
    const before=extinguished.size, levelId=actor.position.levelId ?? state.world.grid.defaultLevel
    const exposed=previous && new Set()
    const check=(source,light,id)=>{
        if (extinguished.has(id) || !inArea(source)) return
        if (light.protectedFlame) {
            if (!previous) return
            exposed.add(id)
            if (previous.has(id) || ctx.roller.die(2)!==1) return
        }
        if (state.world.setFlame) state.world.setFlame(id,false)
        else extinguished.add(id)
    }
    for (const light of state.scene?.lights ?? []) {
        if (!light.flame || light.levels?.length && !light.levels.includes(levelId)) continue
        const source={position:{x:light.x-0.5,y:light.y-0.5,levelId,elevation:light.elevation}}
        check(source,light,light.id)
    }
    for (const t of state.combatants) if (t.light?.flame) check(t,t.light,t.tokenId || t.id)
    if (previous) {
        previous.clear()
        for (const id of exposed) previous.add(id)
    }
    if (before!==extinguished.size) ctx.sim.emit(state,"zones",actor,{extinguished:[...extinguished]})
}

export function startWeather(ctx,entry) {
    const {state}=ctx, {key,actor}=entry
    if (key==="sleet-storm") {
        const douse=t=>inside(state,entry,t)
        extinguish(ctx,douse)
        entry.onPhase=(c,phase)=>{
            const t=c.actor
            if (phase==="move" && t.light?.flame && !t.light.protectedFlame && douse(t)) {
                const id=t.tokenId || t.id, out=state.world?.extinguished
                if (out && !out.has(id)) {
                    out.add(id)
                    c.sim.emit(state,"zones",actor,{extinguished:[...out]})
                }
            }
        }
        return
    }
    if (!dispersible(key)) return
    if (key==="cloudkill" && !entry.zone.etherealPlane && state.world?.sink) {
        const lower=state.world.sink(entry.zone.position)
        if (lower!==entry.zone.position) {
            entry.zone.position=lower
            syncZones(state)
            refreshOccupants(state,entry)
        }
    }
    if (blownAway(ctx,entry)) return
    let time=dispersionDelay(key,state.scene?.windMph)
    if (!time) return removeField(ctx,entry)
    if (!drifts(key) && !Number.isFinite(time)) return
    entry.onPhase=(c,phase)=>{
        if (phase!=="start" || c.actor!==actor) return
        if (--time<=0) removeField(c,entry)
        else if (drifts(key)) drift(c,entry)
    }
}

function reachesCloud(state,wind,cloud) {
    const z=wind.zone, f=cloud.zone
    if (z.segments?.length>1) return z.segments.some(c=>reachesCloud(state,{zone:{...z,segment:c,segments:null}},cloud))
    if (!!z.etherealPlane!==!!f.etherealPlane) return false
    const grid=state.world?.grid ?? ordinary
    const a=body(grid,z.position), b=body(grid,f.position)
    if (a.levelId!==b.levelId) return false
    if(z.wardingWind)return Math.hypot(grid.feet*(a.x-b.x),grid.feet*(a.y-b.y),a.elevation-b.elevation)<=f.radius+z.radius &&
        state.world?.lineOfEffect?.(wind.actor,center(f.position,f))!==false
    const gust=z.kind==="gust"
    const q=gust ? nearest(b,a.x,a.y,a.x+z.dx*z.radius/grid.feet,a.y+z.dy*z.radius/grid.feet) :
        nearest(b,...z.segment)
    const distance=Math.max(0,Math.hypot(b.x-q.x,b.y-q.y)*grid.feet-(gust?5:0.5))
    const dz=Math.max(a.elevation-b.elevation-(gust?5:0),b.elevation-a.elevation-(gust?5:15),0)
    if (Math.hypot(distance,dz)>f.radius) return false
    if (!state.world) return true
    const touch=center({...z.position,x:q.x-a.w,y:q.y-a.h},z)
    return (!gust || state.world.lineOfEffect(center(z.position,z),touch)) && state.world.lineOfEffect(touch,center(f.position,f))
}

function blownAway(ctx,entry) {
    if (!ctx.state.srdZones.some(w=>(w.zone.kind==="gust" || w.zone.kind==="windWall" || w.zone.wardingWind) && reachesCloud(ctx.state,w,entry))) return false
    removeField(ctx,entry)
    return true
}

export function disperse(ctx,wind) {
    for (const fog of [...ctx.state.srdZones]) {
        if (dispersible(fog.key) && reachesCloud(ctx.state,wind,fog)) removeField(ctx,fog)
    }
}

export function inGust(ctx,z,t) {
    const grid=ctx.state.world?.grid ?? ordinary
    const origin=body(grid,z.position), point=body(grid,t)
    const x=point.x-origin.x, y=point.y-origin.y, along=(x*z.dx+y*z.dy)*grid.feet
    return along>0 && along<=60 && Math.abs(x*z.dy-y*z.dx)*grid.feet<=5 &&
        origin.levelId===point.levelId && Math.abs(point.elevation-origin.elevation)<=5 &&
        ctx.state.world?.lineOfEffect?.(ctx.actor,t)!==false
}

export function clearWind(ctx,entry){
    const next={...ctx,actor:entry.actor}
    extinguish(next,t=>inside(ctx.state,entry,t))
    if(ctx.state.srdZones.length>1)disperse(next,entry)
}
