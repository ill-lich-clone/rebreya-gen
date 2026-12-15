import {ethereal} from "../scene/space-guards.mjs"
import {body} from "../scene/geometry.mjs"
import {bandPart,touchesBand} from "../scene/wall-band.mjs"
import {pointPosition} from "../combat/template-geometry.mjs"

const ordinary={type:1,feet:5}
export const bandWall=key=>key==="wall-of-thorns" || key==="blade-barrier" || key==="wall-of-fire"

export function validBand(ctx,key) {
    const {wallShape,wallPath,wallRadius,wallSide}=ctx.action.srd
    const ring=wallShape==="ring", blades=key==="blade-barrier"
    if (wallShape && !["ring","line"].includes(wallShape)) return false
    if (ring && wallPath || blades && wallPath && wallPath.length!==2) return false
    if (wallSide && !(ring ? ["inside","outside"] : ["left","right"]).includes(wallSide)) return false
    return wallRadius==null || ring && Number.isFinite(wallRadius) && wallRadius>0 && wallRadius<=(blades?30:10)
}

export function supportedBand(ctx,target) {
    const world=ctx.state.world
    if (!world) return true
    const p=body(world.grid,target)
    if (ctx.wallSegments) {
        p.x=ctx.wallSegments[0][0]
        p.y=ctx.wallSegments[0][1]
        p.levelId=ctx.actor.position.levelId ?? world.grid.defaultLevel
    }
    p.elevation=ctx.state.scene.levels.find(l=>l.id===p.levelId)?.bottom ?? 0
    return !world.landmarks.some(r=>r.pit && r.contains(p))
}

function chooseLine(ctx,band,origin,halfLength) {
    const {state,actor}=ctx
    const a=body(state.world?.grid ?? ordinary,actor)
    const {x,y}=origin
    const vertical=Math.abs(x-a.x)>=Math.abs(y-a.y)
    const r=Math.SQRT1_2
    const dirs=vertical?[[0,1],[1,0],[r,r],[r,-r]]:[[1,0],[0,1],[r,r],[r,-r]]
    const bodies=[]
    for (const t of state.combatants) {
        if (t.dead || !t.position || t.srdIsolated || t.engaged===false || t.hidden ||
            t!==actor && state.world?.canSee(actor,t)===false) continue
        bodies.push({p:body(state.world?.grid ?? ordinary,t),score:t.team===actor.team || t.team==="neutral" ? -2 : 1})
    }
    let best=-Infinity,chosen
    for (const [dx,dy] of dirs) {
        const part={x:x-dx*halfLength,y:y-dy*halfLength,ux:dx,uy:dy,length:halfLength*2}
        band.parts=[part]
        let score=0
        for(const t of bodies) if(touchesBand(band,t.p)) score+=t.score
        if(score>best) {best=score;chosen=part}
    }
    band.parts=[chosen]
    band.right=(a.y-y)*chosen.ux-(a.x-x)*chosen.uy>0
}

export function setupBand(ctx,zone,target) {
    const {key,action,state,wallSegments}=ctx
    const grid=state.world?.grid ?? ordinary, f=grid.feet, conf=action.srd
    const fire=key==="wall-of-fire", blades=key==="blade-barrier", ring=conf.wallShape==="ring"
    const p=body(grid,target)
    if (wallSegments) {
        ;[p.x,p.y]=wallSegments[0]
        p.levelId=ctx.actor.position.levelId ?? grid.defaultLevel
        p.elevation=ctx.actor.position.elevation ?? 0
    }
    if (!blades) p.elevation=state.scene?.levels.find(l=>l.id===p.levelId)?.bottom ?? 0
    const height=fire || blades || ring ? 20 : 10
    const band={x:p.x,y:p.y,levelId:p.levelId,base:p.elevation,top:p.elevation+height,
        half:(fire?.5:2.5)/f,heat:fire?10/f:0,blades,opaque:!blades}
    if (ring) {
        band.ring=(conf.wallRadius ?? (blades?30:10))/f
        band.outside=conf.wallSide==="outside"
    } else {
        if (wallSegments) band.parts=wallSegments.map(bandPart)
        else chooseLine(ctx,band,p,(blades?50:30)/f)
        if (conf.wallSide) band.right=conf.wallSide==="right"
    }
    zone.position=pointPosition(p,grid)
    zone.band=band
    zone.radius=ring ? band.ring*f : blades ? 50 : 30
    zone.difficulty=blades?2:fire?1:4
    return zone
}

export function trackBand(state,entry) {
    const grid=state.world?.grid ?? ordinary
    entry.lastPosition=new WeakMap()
    for(const t of state.combatants) if (t.position) entry.lastPosition.set(t,body(grid,t))
}

export function bandContact(ctx,entry,phase,present) {
    const {actor,state,movedFeet}=ctx
    const {band}=entry.zone
    if (actor.srdIsolated || !actor.position || ethereal(actor)!==entry.zone.etherealPlane) {
        entry.lastPosition.delete(actor)
        return false
    }
    const p=body(state.world?.grid ?? ordinary,actor)
    const last=entry.lastPosition.get(actor)
    entry.lastPosition.set(actor,p)
    if (present) return true
    if (phase==="end" && band.heat) return touchesBand(band,p,p,false,true)
    return phase==="move" && (movedFeet!==0 || ctx.jump) && last && !entry.occupants.has(actor.id) && touchesBand(band,last,p)
}
