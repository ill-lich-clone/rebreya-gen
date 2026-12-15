import {ammoSnapshot} from "./monster-ammunition.mjs"

const empty=Object.freeze([])
const copy=value=>value?Object.freeze({...value}):null
const samePosition=(a,b)=>a?.x===b?.x && a?.y===b?.y && a?.levelId===b?.levelId && a?.elevation===b?.elevation
const sameSize=(a,b)=>a?.width===b?.width && a?.height===b?.height

function token(world,c,old,stable) {
    const excluded=c.srdSuppressed || c.excluded
    const same=old?.id===c.id && samePosition(old.position,c.position) && sameSize(old.size,c.size)
    const ammunition=c.initialAmmo && ammoSnapshot(c,old?.ammunition)
    const illumination=same && stable?old.illumination:world?.illumination(c)
    if (same && old.ammunition===ammunition && old.excluded===excluded && old.hp===c.currentHP && old.active===c.engaged && old.team===c.team &&
        old.name===c.name && old.img===c.img && old.illumination===illumination &&
        old.summonedById===c.summonedById && (!c.summonedById || old.initiative===c.initiative)) return old
    return Object.freeze({id:c.id,name:c.name,img:c.img,team:c.team,hp:c.currentHP,active:c.engaged,illumination,excluded,...(ammunition && {ammunition}),
        ...(c.summonedById && {summonedById:c.summonedById,profile:c.summonProfile,initiative:c.initiative}),
        position:same?old.position:copy(c.position),size:same?old.size:copy(c.size)})
}

function sameDoors(doors,previous) {
    if (!previous || doors.size!==Object.keys(previous).length) return false
    for (const [id,open] of doors) if (previous[id]!==open) return false
    return true
}

function lightAndDoors(state,event,previous) {
    const {world}=state
    if (world.flameFrame) event.flames=world.flameFrame
    const extinguished=previous?.extinguished
    event.extinguished=extinguished?.length===world.extinguished.size && extinguished.every(id=>world.extinguished.has(id))
        ? extinguished : Object.freeze([...world.extinguished])
    event.doors=sameDoors(world.doors,previous?.doors)?previous.doors:Object.freeze(Object.fromEntries(world.doors))

    // The illumination of a stationary body can change after moving a torch,
    // toggling a door, changing a zone or extinguishing a light.
    const revision=world.staticLightRevision
    const stable=revision!=null && revision===state.frameLightRevision &&
        event.extinguished===extinguished && event.doors===previous?.doors
    state.frameLightRevision=revision
    return stable
}

function addAuras(token,effects,auras) {
    for(const effect of effects??empty) {
        const radiusFeet=Number(effect.auraRadius??effect.auraRadiusFeet)
        if(!Number.isFinite(radiusFeet) || radiusFeet<=0) continue
        auras.push({sourceId:token.id,sourceName:token.name,position:token.position,size:token.size,team:token.team,
            label:effect.label || effect.name || effect.sourceName || effect.kind || "Аура",kind:effect.kind,radiusFeet})
    }
}

// Zones contain mutable points, panels and cover flags. A world revision
// alone misses partial damage and in-place changes between two events.
function sameData(value,old,extra=0) {
    if (value===old) return true
    if (!value || !old || typeof value!=="object" || typeof old!=="object") return false
    if (Array.isArray(value)) {
        if (!Array.isArray(old) || value.length!==old.length) return false
        for (let i=0;i<value.length;i++) if (!sameData(value[i],old[i])) return false
        return true
    }
    if (Object.getPrototypeOf(value)!==Object.prototype || Array.isArray(old)) return false
    let count=extra
    for (const key in value) {
        if (!Object.hasOwn(old,key) || !sameData(value[key],old[key])) return false
        count++
    }
    return count===Object.keys(old).length
}
function freezeData(value) {
    if (value && typeof value==="object" && !Object.isFrozen(value) && !ArrayBuffer.isView(value)) {
        Object.freeze(value)
        for (const key in value) freezeData(value[key])
    }
    return value
}
function zones(entries,previous) {
    if (!entries?.length) return empty
    let result=entries.length===previous?.length ? null : []
    for (let i=0;i<entries.length;i++) {
        const {zone,key,actor,action}=entries[i], old=previous?.[i]
        const actorId=actor?.id, label=action?.name
        const stable=old && old.key===key && old.actorId===actorId && old.label===label && sameData(zone,old,3)
        if (!stable && !result) result=previous.slice(0,i)
        if (result) result.push(stable ? old : freezeData({...structuredClone(zone),key,actorId,label}))
    }
    return result ? Object.freeze(result) : previous
}
export function sceneFrame(state,event,actor) {
    const {world,combatants}=state
    const previous=state.events.at(-1)
    const stable=!world || lightAndDoors(state,event,previous)
    const before=previous?.tokens
    let tokens=before?.length===combatants.length?null:[]
    const seen=[], auras=[]
    for(let i=0;i<combatants.length;i++) {
        const c=combatants[i], old=before?.[i]
        const next=token(world,c,old,stable)
        if (next!==old && !tokens) tokens=before.slice(0,i)
        if (tokens) tokens.push(next)
        if (!world) {
            if (!c.dead) {
                addAuras(next,c.activeEffects,auras)
                addAuras(next,c.passiveEffects,auras)
            }
        } else if (actor && actor!==c && !c.hidden && (world.previewSight ?? world.canSee)(actor,c)) seen.push(c.id)
    }
    event.tokens=tokens?Object.freeze(tokens):before
    if(!world) event.auras=auras.length?auras:empty
    event.visible=seen.length?seen:empty
    event.zones=zones(state.srdZones,previous?.zones)
}
