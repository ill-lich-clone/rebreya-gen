import {worldFor} from "./world-link.mjs"

const melee=new Set(["dagger","javelin","shortsword","spear","trident"])
const ranged=new Set(["handcrossbow","lightcrossbow","heavycrossbow","net","dart","javelin","spear","trident"])
export function waterWeaponTags(base) {
    const key=base?.toLowerCase?.().replace(/[ -]/g,"")
    const tags=[]
    if (melee.has(key)) tags.push("aquaticMelee")
    if (ranged.has(key)) tags.push("aquaticRanged")
    return tags
}
export const underwater=t=>!!t.srdWhelm || !!worldFor(t)?.waterAt?.(t)?.full
const free=t=>t.srdEffects?.some(e=>e.key==="freedom-of-movement" && !e.removed)
export function waterSpeed(t,position) {
    if (!t.movement?.swim && !t.movement?.fly) return t.speed
    if (!worldFor(t)?.waterAt?.(t,position)) {
        if (t.flying && t.movement.fly && t.speed>t.movement.fly && !t.srdMobilityBlocked &&
            t.srd?.wards?.["boots-of-speed"] && t.srdEffects?.some(e=>e.key==="boots-of-speed")) return t.movement.fly
        return t.speed
    }
    const walk=t.movement.walk ?? t.speed
    return free(t) ? Math.max(t.movement.swim || 0,walk) : t.movement.swim || walk
}
export function waterAttack(actor,action,part) {
    if (!underwater(actor) || free(actor)) return
    if (action.sourceId && actor.srd?.origins?.fishingWeapon===action.sourceId) return
    const has=tag=>part?.tags?.includes(tag) || action.tags?.includes(tag)
    if (!has("weaponAttack") && !has("mwak") && !has("rwak")) return
    if (has("ranged") || has("rwak")) return {ranged:true,disadvantage:!has("aquaticRanged")}
    if (!(actor.movement?.swim>0) && !has("aquaticMelee")) return {disadvantage:true}
}

export const racialBreath=t=>t.srd?.origins?.rules?.respiration &&
    !t.srdEffects?.some(e=>e.form && !e.removed) ? t.srd.origins.rules.respiration[0]:undefined

export function skinBreathing(t){
    const r=racialBreath(t)
    return r?.mode==="skin" && (t.skinBreathSpent||0)<r.rounds
}
export function aquaticRespiration(t) {
    return !!(doesNotBreathe(t) || t.srd?.aquatic || t.srd?.wards?.mantaUp ||
        racialBreath(t)?.mode==="amphibious" || skinBreathing(t) ||
        t.srdEffects?.some(e=>!e.removed && (e.key==="water-breathing" || e.aquatic)))
}

export const doesNotBreathe=t=>!!(t.srd?.noBreath || t.srd?.wards?.air || racialBreath(t)?.mode==="none" || ["undead","construct"].includes(t.srd?.kind))
export const needsAir=t=>t.srdSmother ? !doesNotBreathe(t) : underwater(t) && !aquaticRespiration(t)
export const drowning=t=>!!t.srdBreath?.out && needsAir(t)
