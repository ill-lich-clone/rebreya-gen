import {body} from "../scene/geometry.mjs"
import {throughImage} from "../scene/image.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {active,attach,canSee,detach,effect,nearby,srdCanTarget,syncZones} from "./core.mjs"
import {check} from "./checks.mjs"
import {sourcePosition} from "./light-sources.mjs"
import {fieldControl} from "./field-control.mjs"

const minor="minor-illusion", major="major-image", programmed="programmed-illusion"
const images=new Set([minor,major,"silent-image",programmed])
export const visualSpell=key=>images.has(key)
const center=zone=>({position:zone.position,etherealPlane:zone.etherealPlane})
const dist=(ctx,a,b)=>ctx.sim.distance(ctx.state,a,b)

function visualTarget(ctx,range,old) {
    const {state,actor,action}=ctx
    let goal
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || t.dead || t.engaged===false || t.hidden || !t.position ||
            !srdCanTarget(actor,t,action) || !canSee(ctx,actor,t) || !nearby(ctx,actor,t,range) ||
            old && (old.clearFor.includes(t.id) || dist(ctx,center(old),t)<=old.radius)) continue
        if (!goal || t.currentHP<goal.currentHP) goal=t
    }
    return goal
}

export function imageTargets(ctx,key,rule) {
    const {action,actor,state}=ctx
    const {imageSize,imageMode,imagePoint,imageRounds,soundFeet,imageTrigger,follow}=action.srd
    const link=follow ? actor.srdEffects?.find(e=>e.follow===action) : null
    if (follow && !link) return []
    if (link && key===minor) {
        ctx.imagePlan={dismiss:link}
        return [actor]
    }
    const range=link?.range ?? action.range, side=imageSize ?? link?.zone.side ?? rule.radius*2
    if (!Number.isFinite(side) || side<=0 || side>rule.radius*2 || link && key===major && dist(ctx,actor,center(link.zone))>range) return []
    const soundOnly=imageMode==="sound"
    if (soundOnly && key!==minor || imageMode!=null && !["sound","object","creature","phenomenon"].includes(imageMode) ||
        key===minor && imageMode && !["sound","object"].includes(imageMode)) return []
    const sound=soundFeet ?? (soundOnly ? 60 : link?.zone.soundFeet ?? 0)
    if (!Number.isFinite(sound) || sound<0 || sound>60 || sound>0 && !(soundOnly || key===major || key===programmed)) return []
    if (key===programmed && (imageRounds!=null && !(Number.isInteger(imageRounds) && imageRounds>0 && imageRounds<=50) ||
        imageTrigger?.type!=null && !["any","sight","sound"].includes(imageTrigger.type) ||
        imageTrigger?.range!=null && !(imageTrigger.range>0 && imageTrigger.range<=30))) return []
    const intended=imagePoint==null ? visualTarget(ctx,range,link?.zone) : null
    const position=sourcePosition(ctx,imagePoint ?? intended?.position,range)
    if (!position || !follow && key===major && !canSee(ctx,actor,{position,etherealPlane:ethereal(actor)})) return []
    ctx.imagePlan={link,position,side,soundOnly,sound,range}
    return [intended ?? actor]
}

function report(ctx,e) {
    syncZones(ctx.state)
    ctx.sim.emit(ctx.state,"zones",e.actor)
}
function playSound(ctx,e) {
    if (e.zone.soundFeet>0) ctx.sim.spellSound(ctx.state,e.actor,e.action,e.zone.position,e.zone.soundFeet)
}
function reveal(ctx,e,viewer) {
    if (e.zone.clearFor.includes(viewer.id)) return false
    e.zone.clearFor.push(viewer.id)
    ctx.sim.emit(ctx.state,"disbelieve",viewer,{effectId:e.id})
    report(ctx,e)
    return true
}
export function touchImage(ctx,entry) {
    const {actor,state}=ctx
    if (!entry || entry.removed || !state.srdZones?.includes(entry) || !["illusion","double"].includes(entry.zone.kind) ||
        entry.zone.dormant || entry.zone.soundOnly || !active(ctx,actor) ||
        !nearby(ctx,actor,center(entry.zone),entry.zone.radius+5)) return false
    return reveal(ctx,entry,actor)
}
export function imageInspection(ctx,phase,entry) {
    const {actor:viewer,state,sim}=ctx, {zone,actor}=entry
    if (viewer===actor && phase==="start" && !zone.dormant && entry.started!==state.srdTurn && zone.soundFeet>0)
        playSound(ctx,entry)
    if (zone.dormant || !["move","start"].includes(phase) || zone.clearFor.includes(viewer.id) ||
        viewer.dead || viewer.srdIsolated || !viewer.position || ethereal(viewer)!==zone.etherealPlane) return
    const point=center(zone)
    // Beginning a turn inside a projected object is physical interaction,
    // just like stepping through it. Neighbours still have to investigate.
    if (!zone.soundOnly && (phase==="move" || entry.key===minor && active(ctx,viewer))) {
        const grid=state.world?.grid ?? {type:1,feet:5}, p=body(grid,viewer)
        if (throughImage({...zone,center:body(grid,point)},p,p,grid.feet)) {
            reveal(ctx,entry,viewer)
            return
        }
    }
    if (phase==="move") return
    if (viewer.team===actor.team && (!state.world || !viewer.memory?.size || zone.kind!=="illusion" || zone.soundOnly)) return
    if (!active(ctx,viewer) || viewer.actionSlotsRemaining===0 || viewer.srdOrder ||
        viewer.senses?.truesight>0 && dist(ctx,viewer,point)<=viewer.senses.truesight) return
    if (state.world) {
        if (zone.soundOnly) {
            if (!state.world.canHear(viewer,point,zone.soundFeet) ||
                state.combatants.some(t=>t.team===actor.team && !t.dead && canSee(ctx,viewer,t))) return
        } else {
            if (!state.world.inspectImage(viewer,zone,state.combatants,actor.team)) return
        }
    } else if (!nearby(ctx,point,viewer,60)) return
    investigateImage(ctx,entry,true)
}

export function investigateImage(ctx,entry,visible=false) {
    const {actor:viewer,state,sim}=ctx
    if (!entry || entry.removed || !state.srdZones?.includes(entry) || !["illusion","double"].includes(entry.zone.kind) ||
        entry.zone.dormant || entry.zone.clearFor.includes(viewer.id) || !active(ctx,viewer)) return false
    if (!visible && state.world && !(entry.zone.soundOnly ? state.world.canHear(viewer,center(entry.zone),entry.zone.soundFeet) :
        state.world.canSee(viewer,center(entry.zone),false,true,entry.id))) return false
    if (!sim.spendTurnAction(viewer)) return false
    sim.emit(state,"investigate",viewer,{effectId:entry.id})
    const dc=entry.action.saveDC
    if (check(ctx,viewer,"int",dc,{skill:"inv",total:viewer.srd?.investigation,opponent:entry.actor})>=dc) reveal(ctx,entry,viewer)
    return true
}

function trigger(ctx,e,t,sound=0) {
    if (!e.zone.dormant || e.cooldown || !t?.position || t.srdIsolated || t.dead) return
    const trig=e.trigger
    if (trig.team && t.team!==trig.team || trig.targetId && t.id!==trig.targetId ||
        trig.type==="sight" && sound || trig.type==="sound" && !sound) return
    const location=center(e.zone), reach=trig.range ?? 30
    const world=ctx.state.world
    if (dist(ctx,location,t)>reach) return
    if (sound ? t.srdSilenced || (world ? !world.canHear(location,t,Math.min(sound,reach)) : dist(ctx,location,t)>sound)
        : !canSee(ctx,location,t)) return
    e.zone.dormant=false
    e.started=ctx.state.srdTurn
    e.left=e.duration
    report(ctx,e)
    playSound(ctx,e)
}

function program(ctx,phase,e) {
    if (!["start","move"].includes(phase)) return
    if (phase==="start" && ctx.actor===e.actor) {
        if (e.cooldown>0 && --e.cooldown===0) {
            for (const t of ctx.state.combatants) trigger(ctx,e,t)
        } else if (!e.zone.dormant && e.started!==ctx.state.srdTurn && --e.left<=0) {
            e.zone.dormant=true
            e.cooldown=100
            report(ctx,e)
        }
    }
    if (e.zone.dormant) trigger(ctx,e,ctx.actor)
    else imageInspection(ctx,phase,e)
}

export function imageSound(ctx,source,feet) {
    for (const e of ctx.state.srdPrograms) trigger(ctx,e,source,feet)
}

export function castImage(ctx) {
    const {key,actor,state,action,rule,imagePlan}=ctx
    if (imagePlan.dismiss) return detach(ctx,imagePlan.dismiss)
    const {link,position,side,soundOnly,sound,range}=imagePlan
    if (link) {
        Object.assign(link.zone,{position,side,radius:side/2,soundFeet:sound})
        report(ctx,link)
        playSound(ctx,link)
        return
    }
    const prior=key===minor && effect(actor,key)
    if (prior) detach(ctx,prior)
    const zone={position,radius:side/2,side,kind:"illusion",clearFor:[actor.id],soundOnly,soundFeet:sound,dormant:key===programmed}
    const permanent=key===programmed || key===major && ctx.slot>=6
    const e=attach(ctx,actor,{zone,rule,range,remaining:permanent?Infinity:rule.rounds,onPhase:key===programmed?program:imageInspection})
    if (key===programmed) {
        e.trigger={...(action.srd.imageTrigger ?? {team:actor.team==="party"?"enemy":"party"})}
        e.duration=action.srd.imageRounds ?? 50
        ;(state.srdPrograms ??= new Set()).add(e)
        e.onDetach=()=>state.srdPrograms.delete(e)
        for (const t of state.combatants) trigger(ctx,e,t)
    } else {
        fieldControl(ctx,e,"action")
        playSound(ctx,e)
    }
}
