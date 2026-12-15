import {quakeSubjects} from "./earthquake.mjs"
import {body} from "../scene/geometry.mjs"
import {forcePoint,forceSide} from "../scene/force.mjs"
import {destinationFor} from "../scene/landmarks.mjs"
import {canSee,nearby} from "./core.mjs"
import {airborne} from "./falling.mjs"
import {forceGeometry} from "./force-fields.mjs"
import {inGust} from "./weather.mjs"
import {zoneShape,zoneTargets} from "./save-choice.mjs"

const ordinary={type:1,feet:5}
export function gravityVolume(state,position) {
    const grid=state.world?.grid ?? ordinary, center=body(grid,{position})
    return t=>{
        const p=body(grid,t)
        return p.levelId===center.levelId && p.elevation>=center.elevation && p.elevation<=center.elevation+100 &&
            Math.hypot(p.x-center.x,p.y-center.y)*grid.feet<=50 &&
            state.world?.lineOfEffect({position},t)!==false
    }
}

export function knownToCaster(ctx,targets) {
    if(!ctx.state.world) return targets
    const actor=ctx.actor
    return targets.filter(t=>t===actor || !t.hidden && t.engaged!==false && canSee(ctx,actor,t))
}

// The first aimed creature and the creatures eligible for a save are not
// interchangeable. Never promote a later arrival into the original choice.
export function saveSubjects(ctx,targets) {
    const {state,actor,key,rule}=ctx, first=targets[0]
    if (!first || rule.size) return targets
    const grid=state.world?.grid ?? ordinary
    const select=fn=>state.combatants.filter(t=>!t.dead && t.position && !t.srdIsolated && fn(t))
    if (key==="light") return ctx.lightPlan?.hostile ? targets : []
    if (rule.family==="zone" && rule.when) return zoneTargets(ctx,zoneShape(ctx,first))
    if (key==="forcecage") {
        const zone={}
        forceGeometry(ctx,zone,first)
        const z=forcePoint(zone,grid)
        return select(t=>forceSide(z,body(grid,t),grid.feet)===-1)
    }
    if (key==="earthquake") return quakeSubjects(ctx,first)
    if (key==="reverse-gravity") {
        const inside=gravityVolume(state,first.position)
        return select(t=>!t.anchored && !airborne(t) && inside(t))
    }
    if (key==="gust-of-wind") {
        const p=body(grid,actor),q=body(grid,first)
        const n=Math.hypot(q.x-p.x,q.y-p.y)||1
        const z={position:actor.position,dx:(q.x-p.x)/n,dy:(q.y-p.y)/n}
        return select(t=>inGust(ctx,z,t))
    }
    if (key==="control-water") {
        const place=destinationFor(ctx,key)
        return place ? select(t=>!airborne(t) && place.water.contains(body(grid,t)) &&
            nearby(ctx,place,t,25)) : []
    }
    if (key==="storm-of-vengeance" || key==="delayed-blast-fireball")
        return select(t=>nearby(ctx,first,t,key==="storm-of-vengeance"?360:20))
    return targets
}
