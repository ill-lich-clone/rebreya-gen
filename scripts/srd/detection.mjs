import {detectionSpell,divineSense,rangeOfSense,recognizedBy} from "../scene/detection.mjs"
import {has,nearby} from "./core.mjs"

function senseOne(ctx,entry,t) {
    const {state,sim}=ctx,{actor,key,known}=entry
    if (actor===t || !t.position) return
    const sensed=!has(actor,"unconscious") && !has(t,"hidden") &&
        (state.world?.detect?.(actor,t,key) ?? (recognizedBy(key,t) && nearby(ctx,actor,t,rangeOfSense(key))))
    if (!sensed) {
        known.delete(t.id)
        return
    }
    const p=t.position, old=known.get(t.id), kind=t.srd?.feySpirit ? "fey" : t.srd?.kind || t.creatureType
    if (old && old.kind===kind && old.x===p.x && old.y===p.y && old.elevation===p.elevation && old.levelId===p.levelId) return
    known.set(t.id,{...p,kind})
    sim.emit(state,"detect",actor,{targetId:t.id,location:{...p},kind,source:key})
}

function sensePlaces(ctx,entry) {
    const {state,sim}=ctx,{actor,key}=entry
    if (!state.world?.sacredPlaces || !state.options.showDebugRun) return
    const next=new Set()
    for (const place of state.world.sacredPlaces(actor,key,state.srdObjects)) {
        if (!entry.places?.has(place.placeId)) sim.emit(state,"detect",actor,{...place,source:key})
        next.add(place.placeId)
    }
    entry.places=next
}

function refresh(ctx,entry) {
    for (const t of ctx.state.combatants) senseOne(ctx,entry,t)
    sensePlaces(ctx,entry)
}

export function refreshSenses(ctx,objectsOnly=false) {
    for (const entry of ctx.state.srdDetectors ?? []) {
        if (objectsOnly) sensePlaces(ctx,entry)
        else refresh(ctx,entry)
    }
}

export function detect(ctx,entry) {
    if (entry.key===divineSense) entry.expireEnd=true
    if (!ctx.state.options.showDebugRun) return
    entry.known=new Map()
    ;(ctx.state.srdDetectors ??= new Set()).add(entry)
    entry.onDetach=()=>ctx.state.srdDetectors.delete(entry)
    entry.onPhase=(c,phase)=>{
        if (phase!=="move" && phase!=="start") return
        if (c.actor===entry.actor) refresh(c,entry)
        else senseOne(c,entry,c.actor)
    }
    refresh(ctx,entry)
}

export const detects=key=>key===divineSense || key===detectionSpell

export function recognize(ctx,actor=ctx.actor) {
    const {state,sim}=ctx, world=state.world
    if (!state.options.showDebugRun || !world?.trueForm || !actor.position ||
        !(actor.senses?.truesight>0 || actor.srd?.features?.["witch-sight"])) return
    for (const t of state.combatants) {
        const form=world.trueForm(actor,t)
        if (!form || actor.srdKnownForms?.get(t.id)=== (form.change ?? "shapechanger")) continue
        ;(actor.srdKnownForms ??= new Map()).set(t.id,form.change ?? "shapechanger")
        sim.emit(state,"recognize",actor,{targetId:t.id,...form})
    }
    for (const doorId of world.secretDoors(actor)) {
        if (actor.srdMagicDoors?.has(doorId)) continue
        ;(actor.srdMagicDoors ??= new Set()).add(doorId)
        sim.emit(state,"noticeDoor",actor,{doorId})
    }
}

export function prioritizeShapechanger({actor,state},targets) {
    if (!state.world?.trueForm || targets.length<2 || !(actor.senses?.truesight>0 || actor.srd?.features?.["witch-sight"])) return targets
    const found=targets.findIndex(t=>state.world.trueForm(actor,t)?.shapechanger)
    if (found>0) targets.unshift(...targets.splice(found,1))
    return targets
}
