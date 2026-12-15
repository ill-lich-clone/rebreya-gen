import {ethereal} from "../scene/space-guards.mjs"
import {prismWeather} from "./prism-layers.mjs"
import { applyCondition, attach, damage, detach, dispelOverlappingLights, effect, has, isWeapon, kind,
    mod, nearby, save, syncZones } from "./core.mjs"

import { refreshOccupants } from "./weather.mjs"
import { spellAmount } from "./spell-damage.mjs"
export { threatEnergy } from "./energy.mjs"

const sacred = "channel-divinity-sacred-weapon"
const lights = {
    [sacred]:[20,40], "holy-nimbus":[30,60], "fire-shield":[10,20], "holy-aura":[0,5],
    "sunbeam":[30,60], "flame-blade":[10,20], "produce-flame":[10,20]
}

const weaponId=action=>action.sourceId || action.id
export function enchantment(actor,action,key) {
    const entry=effect(actor,key)
    return entry && entry.weaponId===weaponId(action) ? entry : null
}

export function enchantable(target,key) {
    let chosen
    for (const attack of target.actions) {
        if (attack.type!=="attack" || attack.actionSlot!=="action" || attack.disabled || !isWeapon(attack) ||
            attack.tags.includes("spell") || attack.tags.includes("unarmed")) continue
        if ((key==="magic-weapon" || key==="elemental-weapon") && (attack.tags.includes("magicWeapon") ||
            enchantment(target,attack,sacred) || enchantment(target,attack,"magic-weapon") ||
            enchantment(target,attack,"elemental-weapon"))) continue
        if (!chosen || attack.averageDamage>chosen.averageDamage) chosen=attack
    }
    return chosen
}

export function attachBuff(ctx,target,extra={}) {
    const {actor,key,slot}=ctx
    const light=lights[key]
    if (light) {
        extra.zone={kind:"light",position:{...target.position},radius:light[0] || light[1],
            ...(key==="sunbeam" && {sunlight:true}),dimOnly:!light[0],dimRadius:light[1],feature:!ctx.action.tags.includes("spell")}
        extra.anchor=target
        extra.follows=true
    }
    if (key===sacred || key==="magic-weapon") {
        const weapon=enchantable(target,key)
        if (!weapon) return
        extra.weaponId=weaponId(weapon)
        extra.bonus=key===sacred ? Math.max(1,mod(actor,"cha")) : slot>=6 ? 3 : slot>=4 ? 2 : 1
    }
    return attach(ctx,target,extra)
}

export function dispelDarkness(ctx,target) {
    const {state,actor,rule}=ctx
    if (!state.srdZones?.length) return
    const p=ctx.areaCenter
    const position=p ?? target?.position
    if (!position) return
    const blast={position,radius:rule.size}
    for (const entry of state.srdZones) {
        if (entry.zone.kind!=="darkness" || !entry.action.tags.includes("spell")) continue
        const z=entry.zone
        const hits=state.world?.lightsOverlap?.(z,blast) ??
            Math.hypot(z.position.x-position.x,z.position.y-position.y)*5<=rule.size+z.radius
        if (hits) detach(ctx,entry)
    }
}

export function moveLinkedZones(ctx) {
    const {state,actor}=ctx
    let changed=false, light=false
    for (const entry of state.srdZones) {
        if (!entry.follows || entry.anchor!==actor) continue
        const p=entry.zone.position, q=actor.position
        const plane=ethereal(actor)
        if (!q || p.x===q.x && p.y===q.y && p.levelId===q.levelId && p.elevation===q.elevation && entry.zone.etherealPlane===plane &&
            (!(entry.zone.lantern || entry.zone.auraBody) || actor.size===entry.zone.size)) continue
        if (entry.zone.lantern || entry.zone.auraBody) entry.zone.size=actor.size
        entry.zone.etherealPlane=plane
        entry.zone.position={...p,...q}
        refreshOccupants(state,entry)
        if (["light","darkness","daylight"].includes(entry.zone.kind)) light=true
        changed=true
    }
    if (!changed) return
    if (light) {
        dispelOverlappingLights(ctx)
        if (state.srdZones.length>1) prismWeather(ctx)
    }
    syncZones(state)
}

export function endSacredWeapon(ctx,actor) {
    const entry=effect(actor,sacred)
    if (entry) detach(ctx,entry)
}

// Choose the energy type using only enemies already involved and seen.

export function onMeleeHit(ctx,target,action) {
    const {actor,roller}=ctx
    if (actor===target || !action.tags?.some(t=>t==="melee" || t==="mwak" || t==="msak")) return
    const shield=effect(target,"fire-shield")
    if (shield && nearby(ctx,actor,target,5)) {
        const next={...ctx,actor:target,action:shield.action,castDamage:shield.castDamage}
        damage(next,actor,spellAmount(next,"2d8",shield.retaliation,actor),shield.retaliation)
    }
    const aura=effect(target,"holy-aura")
    if (!aura || !["undead","fiend"].includes(kind(actor)) || has(actor,"blinded")) return
    const next={...ctx,actor:aura.actor,action:aura.action,concentrationId:aura.concentrationId}
    if (!save(next,actor,"con") && applyCondition(next,actor,"blinded")) {
        attach(next,actor,{key:"holy-aura-blinded",condition:"blinded",remaining:aura.remaining})
    }
}
