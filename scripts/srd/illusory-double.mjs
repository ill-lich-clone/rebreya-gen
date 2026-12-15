import {body,inBounds} from "../scene/geometry.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {intersectsTemplate,pointPosition,templateBody} from "../combat/template-geometry.mjs"
import {applyCondition,attach,canSee,detach,effect,syncZones} from "./core.mjs"
import {imageInspection} from "./illusions.mjs"
import {fieldControl} from "./field-control.mjs"

const project="project-image"
export const isDouble=key=>key==="mislead" || key===project

function valid(ctx,position) {
    const {state}=ctx
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y) ||
        !Number.isFinite(position.elevation ?? 0)) return false
    const level=state.scene?.levels?.find(l=>l.id===(position.levelId ?? state.world?.grid.defaultLevel))
    return (!state.scene?.bounds || inBounds(state.scene.bounds,body(state.world.grid,{position}))) &&
        (!level || (position.elevation ?? 0)>=(level.bottom ?? -Infinity) && (position.elevation ?? 0)<=(level.top ?? Infinity))
}

const same=(ctx,a,b)=>ctx.sim.distance(ctx.state,{position:a},{position:b})===0
function remembered(ctx,position) {
    const {actor}=ctx
    if (canSee(ctx,actor,{position,etherealPlane:ethereal(actor)})) return true
    for (const v of actor.memory?.values() ?? []) if (v.position && same(ctx,position,v.position)) return true
    return false
}

function imageGoal(ctx) {
    const {actor,state}=ctx
    return state.combatants.find(t=>t.team!==actor.team && t.team!=="neutral" && !t.dead && t.engaged!==false &&
        !t.hidden && t.position && canSee(ctx,actor,t))?.position
}

function destination(ctx,position) {
    const {actor,state,sim}=ctx
    for (const t of actor.memory?.values() ?? []) {
        if (!t.position || same(ctx,t.position,position)) continue
        const d=sim.distance(state,{position},t)
        if (!Number.isFinite(d)) continue
        if (d<=2*actor.speed) return t.position
        const point={...position}
        for (const axis of ["x","y","elevation"]) {
            const start=position[axis] ?? 0
            point[axis]=start+((t.position[axis] ?? 0)-start)*2*actor.speed/d
        }
        return point
    }
}

export function doubleTargets(ctx,key) {
    const {actor,action,sim,state}=ctx
    const {follow,imagePoint,soundFeet=0}=action.srd
    if (!Number.isFinite(soundFeet) || soundFeet<0 || soundFeet>60) return []
    const link=follow && effect(actor,key)
    if (follow && (link?.senses===action)) {
        ctx.doublePlan={link,switch:true}
        return [actor]
    }
    if (follow && link?.follow!==action) return []
    const origin=link ? link.zone.position : actor.position
    const requested=follow ? imagePoint ?? destination(ctx,origin) :
        key===project ? imagePoint ?? imageGoal(ctx) ?? actor.position : actor.position
    if (!requested || !origin) return []
    const position={...origin,...requested}
    if (!valid(ctx,position) || sim.distance(state,{position:origin},{position})>(follow?2*actor.speed:action.range)) return []
    if (!follow && key===project && !remembered(ctx,position)) return []
    ctx.doublePlan={link,position,soundFeet}
    return [actor]
}

export function directDouble(ctx,rule) {
    const {actor,doublePlan:plan}=ctx
    if (!plan) return 0
    const link=plan.link
    if (!link) return effect(actor,ctx.action.srd.key) ? 0 : rule.score
    if (plan.switch) {
        if (!actor.srdProxy) {
            if (same(ctx,actor.position,link.zone.position) || imageGoal(ctx) || link.returned) return 0
            return 10
        }
        return imageGoal(ctx) || link.lastSwitch===ctx.state.srdTurn ? 0 : 8
    }
    return !imageGoal(ctx) && !same(ctx,link.zone.position,plan.position) ? 6 : 0
}

export function castDouble(ctx) {
    const {actor,state,sim,key,rule,doublePlan:plan}=ctx
    const {link,position}=plan
    if (plan.switch) {
        if (actor.srdProxy===link) {
            delete actor.srdProxy
            link.returned=true
        } else actor.srdProxy=link
        link.lastSwitch=state.srdTurn
        sim.emit(state,"switchSenses",actor,{effectId:link.id,throughImage:!!actor.srdProxy})
        return
    }
    if (link) {
        link.zone.position=position
        link.returned=false
        syncZones(state)
        sim.emit(state,"zones",actor)
        if (plan.soundFeet) sim.spellSound(state,actor,link.action,position,plan.soundFeet)
        return
    }
    const side=(actor.size?.width ?? 1)*(state.world?.grid?.feet ?? 5)
    const zone={kind:"double",position,side,radius:side/2,clearFor:[actor.id]}
    const e=attach(ctx,actor,{zone,rule,remaining:rule.rounds,onPhase:imageInspection,
        onDetach:(_,entry)=>{if (actor.srdProxy===entry) delete actor.srdProxy}})
    if (key==="mislead" && applyCondition(ctx,actor,"invisible")) {
        e.condition="invisible"
        state.visibilityDirty=true
    }
    fieldControl(ctx,e,"action")
    fieldControl(ctx,e,"bonus","senses")
    if (plan.soundFeet) sim.spellSound(state,actor,e.action,position,plan.soundFeet)
}

export function damageImage(ctx,{entry,amount}) {
    if (entry?.key!==project || entry.removed || !(amount>0) || !ctx.state.srdZones?.includes(entry)) return false
    detach(ctx,entry)
    return true
}

export function damageDoubles(ctx,parts) {
    const {state,areaPlacement:area}=ctx
    if (!area || !parts?.some(p=>p.amount>0) || !state.world) return
    const grid=state.world.grid
    for (const entry of state.srdZones) {
        if (entry.key!==project) continue
        const t={position:entry.zone.position,size:entry.actor.size,etherealPlane:entry.zone.etherealPlane}
        for (const center of area.centers ?? [area.center]) {
            const origin=center ? {position:pointPosition(center,grid),etherealPlane:ethereal(ctx.actor)} : ctx.actor
            if (!intersectsTemplate(templateBody(t),center===area.center ? area : {...area,center},grid.feet) ||
                !state.world.lineOfEffect(origin,t)) continue
            detach(ctx,entry)
            break
        }
    }
}
