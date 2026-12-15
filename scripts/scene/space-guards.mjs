import {forceBetween} from "./force.mjs"
import { body, wallIntersection, distance } from "./geometry.mjs"

// Combatant references are unique per run. No live state or functions are
// attached to the actor data that is exported or sent to another worker.
const battles = new WeakMap()
const defaultGrid = { type: 1, feet: 5, diagonals: 0, defaultLevel: "" }
const spell = action => action?.tags?.includes("spell") || action?.spellLevel > 0
const magicEffect=action=>spell(action) || action?.tags?.includes("spellAttack") ||
    action?.srd?.magical && (action.srd.pulse || action.srd.monsterField || action.srd.disruptLife || action.srd.key==="luring-song") ||
    action?.srd?.innateVeil || action?.srd?.teleport || action?.srd?.activeItem || action?.srd?.key==="consume-life"
const has = (actor, key) => actor?.srdEffects?.some(e => e.key === key && !e.removed)
export const ethereal=actor=>actor?.etherealPlane===true || !!actor?.srdEffects?.some(e=>!e.removed && (e.key==="etherealness" || e.key==="blink" && e.away))
export const outlined=t=>!!t?.srdOutline && !t.srdOutline.dormant && !t.srdOutline.absent
export const living = actor => !["undead", "construct"].includes(actor?.srd?.kind || actor?.creatureType)
export function registerFields(state,entrants) {
    if (entrants) {
        if (!state.srdRegisteredFields) return
    } else {
        if (state.srdRegisteredFields) return
        state.srdRegisteredFields=true
    }
    for (const actor of entrants ?? state.combatants) battles.set(actor,state)
    if (!entrants) for(const o of state.srdObjects??[]) if (o.srdDust) battles.set(o,state)
}

function within(world, zone, actor) {
    if (ethereal(zone)!==ethereal(actor)) return false
    if (!actor?.position) return false
    if (world) return world.distance(zone, actor) <= zone.radius && world.lineOfEffect(zone, actor)
    return distance(defaultGrid, body(defaultGrid, zone), body(defaultGrid, actor)) <= zone.radius
}

export function antimagicAt(state,target) {
    if (!state?.srdAntimagic?.size) return false
    for (const field of state.srdAntimagic) {
        const {actor,zone,removed}=field
        if (removed || actor.srdIsolated || zone.absent || !actor.position) continue
        if (within(state.world,{position:actor.position,radius:zone.radius,etherealPlane:ethereal(actor)},target)) return field
    }
    return false
}

export function songSuppressed(t) {
    const state=battles.get(t)
    return !!(t.srdLured && state?.srdAntimagic?.size && (antimagicAt(state,t) || antimagicAt(state,t.srdLured.actor)))
}

export const veilSuppressed=t=>!!(t?.srdVeil || t?.srdRingVeil || t?.srdDust) && !!antimagicAt(battles.get(t),t)

export function spaceAllowed(actor, action) {
    if (has(actor, "gaseous-form") && (action?.type === "attack" || spell(action) || action?.tags?.includes("weaponAttack"))) return false
    if (!magicEffect(action) && !action?.srd?.device && action?.srd?.dose?.kind!=="climbing") return true
    return !antimagicAt(battles.get(actor),actor)
}

function ordinaryProjectile(actor,action) {
    if (action?.type!=="attack" || magicEffect(action)) return false
    const tags=action.tags ?? []
    if (tags.includes("siegeProjectile") || tags.includes("rock") &&
        (actor.srd?.sizeRank>=4 || actor.srd?.kind==="giant" || actor.size?.width>=3)) return false
    if (tags.includes("melee") && !tags.includes("ranged") && !tags.includes("thrown")) return false
    return tags.includes("ranged") || tags.includes("rwak") || tags.includes("thrown") || action.range>10
}

export function spaceCanTarget(actor, target, action) {
    if (actor === target) return true
    if (ethereal(actor)!==ethereal(target)) return false
    for (const key of ["rope-trick", "demiplane", "meld-into-stone"]) {
        if (Boolean(has(actor, key)) !== Boolean(has(target, key))) return false
    }
    const state = battles.get(actor) ?? battles.get(target)
    if (!state?.srdZones?.length || !actor?.position || !target?.position) return true
    if (state.srdAntimagic?.size && (magicEffect(action) || action?.srd?.specialThrow ||
        action?.srd?.key==="mace-of-terror") && antimagicAt(state,target)) return false
    const { world } = state
    for (const {zone} of state.srdZones) {
        if (zone.kind === "globe" && spell(action) && (action.spellLevel ?? action.srd?.level ?? 0) <= zone.limit &&
            !within(world, zone, actor) && within(world, zone, target)) return false
        if (zone.kind === "antilife" && living(actor) && !spell(action) && action?.range <= 5 &&
            !within(world, zone, actor) && within(world, zone, target)) return false
        if (zone.prism && zone.etherealPlane===ethereal(actor)) {
            const layer=zone.prism.layer,tags=action?.tags ?? []
            const ranged=action?.type==="attack" && (tags.includes("ranged") || tags.includes("rwak") ||
                tags.includes("thrown") || !tags.includes("melee") && action.range>10)
            const magical=tags.includes("spellAttack") || tags.includes("magical") || tags.includes("mgc") || action?.magical
            if (layer<=6 && spell(action) || ranged && layer<=(magical?2:1)) {
                const grid=world?.grid ?? defaultGrid
                if (forceBetween(zone.prism,body(grid,actor),body(grid,target),grid.feet)) return false
            }
        }
        if (zone.kind==="windWall" && ordinaryProjectile(actor,action)) {
            const grid=world?.grid ?? defaultGrid
            const start=body(grid,actor),end=body(grid,target)
            if ((zone.position.levelId ?? grid.defaultLevel)!==start.levelId) continue
            for (const c of zone.segments ?? [zone.segment]) {
                const t=wallIntersection(start,end,{c})
                if (t===null) continue
                const height=start.elevation+t*(end.elevation-start.elevation)-(zone.position.elevation ?? 0)
                if (height>=0 && height<15) return false
            }
        }
    }
    return true
}

// Clip a sight ray to a spherical fog bank, then subtract cleared cubes. A
// visible endpoint alone is insufficient when mist remains between the two.
export function fogBlocksRay(zone, a, b, grid) {
    const feet = grid.feet
    const start = [(a.x - zone.center.x) * feet, (a.y - zone.center.y) * feet, a.elevation - zone.center.elevation]
    const delta = [(b.x - a.x) * feet, (b.y - a.y) * feet, b.elevation - a.elevation]
    const length2 = delta.reduce((sum, d) => sum + d * d, 0)
    const projection = delta.reduce((sum, d, i) => sum + d * start[i], 0)
    const c = start.reduce((sum, d) => sum + d * d, 0) - zone.radius ** 2
    const discriminant = projection ** 2 - length2 * c
    if (discriminant < 0 || (!length2 && c > 0)) return false
    let enter = length2 ? Math.max(0, (-projection - Math.sqrt(discriminant)) / length2) : 0
    const leave = length2 ? Math.min(1, (-projection + Math.sqrt(discriminant)) / length2) : 1
    if (enter > leave) return false
    const cleared = []
    for (const cube of zone.clearings) {
        const p = body(grid, cube.position)
        const origin = [(a.x - p.x) * feet, (a.y - p.y) * feet, a.elevation - p.elevation]
        let lo = 0, hi = 1
        for (let i = 0; i < 3; i++) {
            if (!delta[i]) {
                if (Math.abs(origin[i]) > cube.half) { hi = -1; break }
                continue
            }
            const t0 = (-cube.half - origin[i]) / delta[i], t1 = (cube.half - origin[i]) / delta[i]
            lo = Math.max(lo, Math.min(t0, t1))
            hi = Math.min(hi, Math.max(t0, t1))
        }
        if (lo <= hi) cleared.push([lo, hi])
    }
    for (const [lo, hi] of cleared.sort((x, y) => x[0] - y[0])) {
        if (lo > enter) return true
        enter = Math.max(enter, hi)
        if (enter >= leave) return false
    }
    return true
}
