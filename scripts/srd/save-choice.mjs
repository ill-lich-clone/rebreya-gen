import {bandWall,setupBand} from "./wall-effects.mjs"
import {webShape} from "../scene/web.mjs"
import { srdCanTarget, automaticFailure, canSee, effect, has, inside, knows, mod } from "./core.mjs"

const immediate = new Set(["grease","insect-plague","incendiary-cloud","wall-of-fire","wall-of-thorns"])
export const savesAtCreation = key => immediate.has(key)

export function areaSaves(rule,key) {
    return rule.ability && (rule.areaSave || key==="wall-of-stone" || rule.size && key!=="slow" || immediate.has(key))
}

export function sculpting({actor,action}) {
    return action.srd.school==="evo" && knows(actor,"sculpt-spells") && !has(actor,"blinded")
}

function threatened(ctx,targets,visible,limit) {
    const {actor}=ctx
    const requested=ctx.action.srd.protectIds
    const allies=targets.filter(t=>t!==actor && t.team===actor.team && !t.dead &&
        (!Array.isArray(requested) || requested.includes(t.id)) &&
        (!visible || !t.hidden && canSee(ctx,actor,t)))
    if (allies.length>limit) allies.sort((a,b)=>a.currentHP+a.tempHP-b.currentHP-b.tempHP)
    return allies.slice(0,limit)
}

const selectedIds=targets=>new Set(targets.map(t=>t.id))

export function carefulRecipients(ctx,targets) {
    return threatened(ctx,targets,false,Math.max(1,mod(ctx.actor,"cha")))
}

function heightened(ctx,targets) {
    if (ctx.state.options.useAdvantage===false) return
    const ability=ctx.rule.ability || ctx.rule.repeatSave || ctx.rule.deferredSave
    const requested=ctx.action.srd.savingTargetId
    return targets.find(t=>t.team!==ctx.actor.team && t.team!=="neutral" && t.engaged!==false && !t.hidden &&
        (requested==null || requested===t.id) &&
        !automaticFailure(t,ability) && !(ability==="dex" && has(t,"restrained")))
}

// Decisions belong to the casting, including when the first save is delayed.
// Never mutate a spell, a combatant or a previous casting during scoring.
export function prepareSaves(ctx,targets) {
    const {actor,action,key,rule}=ctx
    if (action.srd.follow) {
        ctx.castSaves=effect(actor,key)?.castSaves
        return
    }
    if (!(rule.ability || rule.repeatSave || rule.deferredSave) || !action.tags.includes("spell")) return
    if (ctx.controlOdds) targets=targets.filter(t=>ctx.controlOdds.get(t)>0)
    if (key==="reverse-gravity")
        targets=targets.filter(t=>t.handhold || ctx.state.world?.hasHandhold?.(t))
    if (action.srd.metamagic==="heightened-spell") {
        const target=heightened(ctx,targets)
        if (target) ctx.castSaves={heightened:target.id}
    }
    if (!areaSaves(rule,key) && !rule.delayedArea && !(rule.when && rule.ability)) return
    const sculpt=sculpting(ctx)
    const careful=action.srd.metamagic==="careful-spell" && !rule.delayedArea
    if (!sculpt && !careful) return
    const choices=(ctx.castSaves ??= {})
    if (sculpt) choices.sculpt=selectedIds(threatened(ctx,targets,true,1+ctx.slot))
    if (careful) {
        choices.turn=ctx.state.srdTurn
        const eligible=choices.sculpt ? targets.filter(t=>!choices.sculpt.has(t.id)) : targets
        choices.careful=selectedIds(carefulRecipients(ctx,eligible))
    }
}

export function saveMultiplier(ctx,target,success,ability) {
    if (success && ctx.castSaves?.sculpt?.has(target.id)) return 0
    const evasion=ability==="dex" && (target.srd?.evasion || ctx.raisedShield===target)
    return success ? evasion ? 0 : .5 : evasion ? .5 : 1
}

export function zoneTargets(ctx,zone) {
    const field={zone,actor:ctx.actor}
    return ctx.state.combatants.filter(t=>!t.dead && inside(ctx.state,field,t) && srdCanTarget(ctx.actor,t,ctx.action))
}

export function zoneShape(ctx,target) {
    const {key,rule}=ctx
    const zone={
        position:{ ...target.position,levelId:target.levelId ?? target.position?.levelId,elevation:target.elevation ?? target.position?.elevation },
        radius:key==="fog-cloud" ? rule.radius*(ctx.up+1) : rule.radius,kind:rule.kind
    }
    if (bandWall(key)) return setupBand(ctx,zone,target)
    if (key==="entangle" || key==="ice-storm") zone.position={...(ctx.areaCenter ?? zone.position)}
    if (["fog-cloud","cloudkill","stinking-cloud","incendiary-cloud","insect-plague"].includes(key)) zone.spreads=true
    if (key==="moonbeam") Object.assign(zone,{shape:"cylinder",height:40,blockedByWalls:true,light:{bright:0,dim:5}})
    if (key==="dust-devil") Object.assign(zone,{position:{...ctx.fieldPlan?.position ?? zone.position},blockedByWalls:true})
    if (key==="flaming-sphere") Object.assign(zone,{position:{...ctx.fieldPlan?.position ?? zone.position},light:{bright:20,dim:40}})
    if (key==="sleet-storm") Object.assign(zone,{shape:"cylinder",height:20,icy:true,blockedByWalls:true})
    if (key==="spirit-guardians") zone.exempt=ctx.state.combatants
        .filter(t=>t===ctx.actor || t.team===ctx.actor.team && !t.dead && canSee(ctx,ctx.actor,t)).map(t=>t.id)
    if (key==="web" || key==="insect-plague") zone.lightlyObscured=true
    if (zone.kind==="difficultTerrain") {
        zone.blockedByWalls=true
        if (key==="grease" || key==="ice-storm") zone.slippery=true
        if (["grease","black-tentacles","entangle"].includes(key)) {
            zone.shape="square"
            zone.grounded=true
        }
        if (key==="web") {
            zone.shape="cube"
            if (ctx.action.srd?.doubleWebArea) zone.radius*=Math.SQRT2
            zone.web=webShape(ctx.state,zone)
        }
        if (key==="spike-growth") zone.grounded=true
    }
    if (["light","daylight","continual-flame"].includes(key)) zone.dimRadius=zone.radius*2
    if (key==="flame-tongue") Object.assign(zone,{dimRadius:80,feature:true})
    return zone
}
