import {attach,canSee,detach,dispelOverlappingLights,effect,syncZones} from "./core.mjs"
import {sourcePosition} from "./light-sources.mjs"
import {fieldControl} from "./field-control.mjs"

const dist=(ctx,a,b)=>ctx.sim.distance(ctx.state,{position:a},{position:b})
const grouped=(ctx,points,p)=>points.some(q=>q!==p && dist(ctx,q,p)<=20)

function choose(ctx,range,link,humanoid) {
    const {actor,state}=ctx
    const count=link?.zone.points.length ?? (humanoid ? 1 : 4)
    const old=link?.zone.points
    const lights=[]
    const goals=[]
    for (const t of state.combatants) {
        if (t.dead || !t.position || t.team==="neutral" || t.hidden || t.srdIsolated || t.engaged===false) continue
        if (t!==actor && t.team!==actor.team && !canSee(ctx,actor,t)) continue
        if (link && state.world?.illumination?.(t)!=="dark") continue
        if (t.team===actor.team) goals.push(t.position)
        else goals.unshift(t.position)
    }
    if (!goals.length) return
    const step=10/(state.world?.grid.feet ?? 5)
    const offsets=[[step,0],[-step,0],[0,step],[0,-step],[0,0]]
    // Keep a pair near each end of the fight. A light moves at most 60 feet
    // from its own prior position, independently of the caster's movement.
    for (let i=0;i<count;i++) {
        const valid=p=>{
            if (old && dist(ctx,old[i],p)>60) return
            return sourcePosition(ctx,p,range)
        }
        let point
        if (i%2) {
            const center=lights[i-1]
            for (const [dx,dy] of offsets) {
                point=valid({...center,x:center.x+dx,y:center.y+dy})
                if (point) break
            }
        } else {
            const goal=goals[Math.min(goals.length-1,i/2)]
            point=valid(goal)
            if (!point && old) {
                const f=60/dist(ctx,old[i],goal)
                if (f<1) {
                    const p={...old[i]}
                    for (const k of ["x","y","elevation"]) p[k]=(p[k]??0)*(1-f)+(goal[k]??0)*f
                    point=valid(p)
                }
            }
            point ??=old?.[i] ?? valid(actor.position)
        }
        if (!point) return
        lights.push(point)
    }
    if (old && !lights.some((p,i)=>dist(ctx,old[i],p)>0)) return
    return lights
}

export function danceTargets(ctx) {
    const {action,actor}=ctx
    const {lightShape,lightPoints,follow}=action.srd
    const link=follow ? effect(actor,"dancing-lights") : null
    if (follow && link?.follow!==action) return []
    const humanoid=lightShape==null ? !!link?.zone.humanoid : lightShape==="humanoid"
    if (link && humanoid!==link.zone.humanoid) return []
    const range=link?.range ?? action.range
    const count=lightPoints?.length
    if (lightPoints!=null && (!Array.isArray(lightPoints) || (humanoid ? count!==1 : count<2 || count>4) ||
        link && count!==link.zone.points.length)) return []
    const points=lightPoints?.map(p=>sourcePosition(ctx,p,range)) ?? choose(ctx,range,link,humanoid)
    if (!points || points.some((p,i)=>!p || link && dist(ctx,p,link.zone.points[i])>60)) return []
    if (!humanoid && points.some(p=>!grouped(ctx,points,p))) return []
    ctx.dance={link,points,humanoid,range}
    return [actor]
}

function change(ctx,entry,points) {
    Object.assign(entry.zone,{points,position:points[0]})
    dispelOverlappingLights(ctx)
    if (entry.removed) return
    syncZones(ctx.state)
    ctx.sim.emit(ctx.state,"zones",entry.actor)
}

function checkRange(ctx,phase,link) {
    if (phase!=="move" || ctx.actor!==link.actor || link.removed) return
    const {points,humanoid}=link.zone
    const inside=points.filter(position=>ctx.sim.distance(ctx.state,link.actor,{position})<=link.range)
    if (inside.length===points.length) return
    const active=humanoid ? inside : inside.filter(p=>grouped(ctx,inside,p))
    if (!active.length) detach(ctx,link)
    else change(ctx,link,active)
}

export function dance(ctx) {
    const {actor,rule}=ctx
    const {link,points,humanoid,range}=ctx.dance
    if (link) return change(ctx,link,points)
    const zone={kind:"light",points,position:points[0],radius:rule.radius,dimOnly:true,humanoid}
    const entry=attach(ctx,actor,{zone,rule,range,onPhase:checkRange,remaining:ctx.action.srd.zoneRounds ?? rule.rounds})
    if (!entry.removed) fieldControl(ctx,entry,"bonus")
}
