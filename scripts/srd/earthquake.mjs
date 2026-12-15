import {canSee,inside,has,save,applyCondition} from "./core.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {sourcePosition} from "./light-sources.mjs"
import {airborne} from "./falling.mjs"
import {body,EPS} from "../scene/geometry.mjs"

const ordinary={type:1,feet:5}
const zoneAt=position=>({position,kind:"difficultTerrain",radius:100,shape:"cylinder",height:0,grounded:true,
    etherealPlane:false,quake:true,blockedByWalls:true})
const grounded=t=>t.position && !t.dead && !t.excluded && !t.srdIsolated && !airborne(t) && !ethereal(t)

function affects(state,field,t,p) {
    if (state.world) return inside(state,field,t)
    const origin=body(ordinary,field.zone)
    const target=p??body(ordinary,t)
    return origin.levelId===target.levelId && Math.abs(origin.elevation-target.elevation)<=EPS &&
        Math.hypot(origin.x-target.x,origin.y-target.y)*ordinary.feet<=field.zone.radius+EPS &&
        !antimagicAt(state,t)
}

function point(ctx,raw) {
    const {actor,state,action}=ctx
    if (!raw || !actor.position || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return
    const levelId=actor.position.levelId ?? state.world?.grid.defaultLevel
    if (raw.levelId!=null && raw.levelId!==levelId) return
    const elevation=state.scene?.levels?.find(l=>l.id===levelId)?.bottom ?? 0
    if (raw.elevation!=null && raw.elevation!==elevation) return
    const p=sourcePosition(ctx,{x:raw.x,y:raw.y,levelId,elevation},action.range)
    if (p && !antimagicAt(state,{position:p}) && canSee(ctx,actor,{position:p})) return p
}

export function quakeTargets(ctx) {
    const {state,actor,action}=ctx
    if (ethereal(actor)) return []
    if (action.srd.quakePoint!==undefined) {
        const position=point(ctx,action.srd.quakePoint)
        return position ? [{position}] : []
    }
    // Treat a visible enemy as an aiming reference, never as the direct
    // target of a spell. Do not price or reveal unknown occupants here.
    const grid=state.world?.grid ?? ordinary
    const known=[]
    for (const t of state.combatants) {
        if (!grounded(t) || t.engaged===false || t.currentHP<=0 || t!==actor && (t.hidden || !canSee(ctx,actor,t))) continue
        known.push({t,p:body(grid,t),value:t.team===actor.team || t.team==="neutral" ? -3 : 2})
    }
    let best,score=-Infinity
    for (const {p,value} of known) {
        if (value<0) continue
        const position=point(ctx,{x:p.x-.5,y:p.y-.5,elevation:p.elevation,levelId:p.levelId})
        if (!position) continue
        const field={zone:zoneAt(position)}
        const test=state.world?.groundProbe(field.zone)
        const hits=[]
        let benefit=0
        for (const who of known) {
            if (test ? !test(who.p) : !affects(state,field,who.t,who.p)) continue
            hits.push(who.t)
            benefit+=who.value
        }
        if (benefit>score) {
            score=benefit
            best={position,known:hits}
        }
    }
    return best ? [best] : []
}

export function quakeSubjects(ctx,anchor) {
    if (ctx.preview && anchor.known) return anchor.known
    const field={zone:zoneAt(anchor.position)}
    return ctx.state.combatants.filter(t=>grounded(t) && affects(ctx.state,field,t))
}

export function earthquake(ctx,anchor,field) {
    const {actor,state,sim}=ctx
    const entry=field(ctx,"difficultTerrain",{position:anchor.position},100,zoneAt({...anchor.position}))
    function shake(now,first) {
        for (const t of state.combatants) {
            if (entry.removed) break
            if (!grounded(t) || !affects(state,entry,t)) continue
            if (first && t.concentration && t.concentration.id!==ctx.concentrationId && !save(now,t,"con"))
                sim.endConcentration(state,t,{reason:ctx.action.name})
            if (!save(now,t,"dex",ctx.action.saveDC,{ignoreCover:true,knockProne:true}) && !has(t,"prone"))
                applyCondition(now,t,"prone")
        }
    }
    shake(ctx,true)
    entry.onPhase=(next,phase)=>{
        if (phase==="end" && next.actor===actor) shake({...ctx,roller:next.roller,roundStats:next.roundStats},false)
    }
}
