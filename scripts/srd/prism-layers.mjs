import {body} from "../scene/geometry.mjs"
import {nearFace} from "../scene/force.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {directionTo,intersectsTemplate,pointPosition,templateBody,templateCenter} from "../combat/template-geometry.mjs"
import {canSee,detach,srdCanTarget} from "./core.mjs"
import {prepareSaves} from "./save-choice.mjs"
import {knownToCaster} from "./save-subjects.mjs"
import {inGust} from "./weather.mjs"

const ordinary={type:1,feet:5}
const removes={"cone-of-cold":1,"ice-storm":1,"gust-of-wind":2,disintegrate:3,
    passwall:4,fireball:5,"burning-hands":5,daylight:6,"dispel-magic":7}
const types={1:"cold",3:"force",5:"fire"}

function nearestPoint(grid,entry,p) {
    const {prism,etherealPlane}=entry.zone
    if (p.levelId!==prism.center.levelId) return
    return {position:pointPosition(nearFace(prism,p,grid.feet).point,grid),etherealPlane}
}

export function layerTarget(ctx,key) {
    const {state,actor,action,sim}=ctx
    const layer=removes[key], explicit=action.srd.effectId
    if (!layer || action.srd.objectId || action.srd.carrierId || action.srd.lightPoint || action.srd.targetId || !actor.position) return
    const grid=state.world?.grid ?? ordinary
    for(const entry of state.srdZones) {
        const z=entry.zone
        if (!z.prism || z.prism.layer!==layer || z.etherealPlane!==ethereal(actor) ||
            (explicit ? explicit!==entry.id : entry.actor.team===actor.team)) continue
        const point=nearestPoint(grid,entry,body(grid,actor))
        if (!point || sim.distance(state,actor,point)>action.range || !canSee(ctx,actor,point) ||
            state.world?.lineOfEffect(actor,point)===false) continue
        return {id:entry.id,entry,point,layer}
    }
}

function removeLayer(ctx,entry) {
    const {actor,sim,state}=ctx, prism=entry.zone.prism
    sim.emit(state,"prismaticLayer",actor,{id:entry.id,layer:prism.layer})
    if (++prism.layer>7) return detach(ctx,entry)
    if (prism.layer===2 && state.scene?.windMph>=20) return removeLayer(ctx,entry)
    if (prism.layer===2 || prism.layer===6) checkEnvironment(ctx,entry)
}

function checkEnvironment(ctx,entry) {
    const {state}=ctx, grid=state.world?.grid ?? ordinary
    const layer=entry.zone.prism.layer
    for (const e of state.srdZones) {
        const z=e.zone
        if (z.covered || z.absent || z.etherealPlane!==entry.zone.etherealPlane ||
            !(layer===2 && z.kind==="gust" || layer===6 && e.key==="daylight")) continue
        const p=nearestPoint(grid,entry,body(grid,z.position))
        if (!p) continue
        const hit=layer===2 ? inGust({...ctx,actor:e.actor},z,p) :
            ctx.sim.distance(state,{position:z.position},p)<=z.radius && state.world?.lineOfEffect({position:z.position},p)!==false
        if (hit) return removeLayer(ctx,entry)
    }
}

export function prismWeather(ctx) {
    for(const e of ctx.state.srdZones ?? []) {
        if ([2,6].includes(e.zone.prism?.layer)) checkEnvironment(ctx,e)
    }
}

export function layerDamage(ctx,entry,parts) {
    if (entry.removed || !entry.zone.prism) return
    const layer=entry.zone.prism.layer,type=types[layer]
    if (!type) return
    const value=parts.reduce((sum,p)=>sum+(p.type===type?p.amount:0),0)
    if (value>=(layer===3 ? 60 : 25)) removeLayer(ctx,entry)
}

// Non-damaging spells act on only the currently exposed color. A breeze or
// daylight stays in play for its normal duration even when a layer falls.
export function castAtLayer(ctx,castSpace,createZone,resolveSave) {
    const {state,actor,prismTarget,rule,key}=ctx
    const {layer,point,entry}=prismTarget
    if (entry.removed || layer!==entry.zone.prism.layer) return
    if (layer===2) return castSpace(ctx,[point])
    if (layer===6) return createZone(ctx,point)
    if (!types[layer]) return removeLayer(ctx,entry)
    let hit=[]
    if (rule.size) {
        const grid=state.world?.grid ?? ordinary
        const origin=templateCenter(actor,grid), center=templateCenter(point,grid)
        const cone=rule.shape==="cone"
        const placement={shape:rule.shape,sizeCells:rule.size/grid.feet}
        if (cone) Object.assign(placement,{origin,direction:directionTo(origin,center,grid.feet),
            cosHalfAngle:Math.cos((ctx.action.aoeAngle || 53.13)*Math.PI/360+.001)})
        else {placement.center=center;ctx.areaCenter=point.position}
        ctx.areaPlacement=placement
        hit=state.combatants.filter(t=>t.position && !t.dead && (!cone || t!==actor) &&
            srdCanTarget(actor,t,ctx.action) && state.world?.lineOfEffect(cone?actor:point,t)!==false &&
            intersectsTemplate(templateBody(t),placement,grid.feet))
    }
    prepareSaves(ctx,knownToCaster(ctx,hit))
    resolveSave(ctx,hit)
}

export function damagePrisms(ctx,parts) {
    const {state,actor,areaPlacement:area,prismTarget}=ctx
    if (!parts?.length) return
    if (prismTarget) layerDamage(ctx,prismTarget.entry,parts)
    if (!area) return
    const grid=state.world?.grid ?? ordinary
    for(const entry of state.srdZones ?? []) {
        if (!entry.zone.prism || entry===prismTarget?.entry || entry.zone.etherealPlane!==ethereal(actor)) continue
        for(const center of area.centers ?? [area.center]) {
            const origin=center?{position:pointPosition(center,grid)}:actor
            const point=nearestPoint(grid,entry,body(grid,origin))
            if (point && intersectsTemplate(templateBody(point),center===area.center?area:{...area,center},grid.feet) &&
                state.world?.lineOfEffect(origin,point)!==false) {
                layerDamage(ctx,entry,parts)
                break
            }
        }
    }
}
