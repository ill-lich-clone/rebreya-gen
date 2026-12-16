import { equipped } from "./equipped.mjs"
import {fieldException} from "./magic.mjs"
import {inAntimagic} from "../scene/space-guards.mjs"

const abilities = ["str","dex","con","int","wis","cha"]

export function statValue(value, fallback) {
    if (value == null || value === "") return fallback
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
}

export function getAbilityMods(actor) {
    const data = actor?.system?.abilities
    return Object.fromEntries(abilities.map(key => {
        const ability = data?.[key]
        return [key,statValue(ability?.mod,Math.floor((statValue(ability?.value,10)-10)/2))]
    }))
}

// dnd5e 6 moved per-kind attack and damage modifiers under rolls.
// Import both generations, preferring a prepared value even when it is zero.
export function rollBonus(system,kind,group) {
    return system?.rolls?.[group]?.[kind]?.bonus ?? system?.bonuses?.[kind]?.[group]
}

export function legacyRollKey(key) {
    return typeof key==="string" && key.startsWith("system.rolls.") ?
        key.replace(/^system\.rolls\.(attack|damage)\.([mr][ws]ak)\.bonus$/,"system.bonuses.$2.$1") : key
}

export function preparedSave(ability) {
    const save=ability?.save
    return statValue(save?.value ?? save?.total ?? save,null)
}

export function getSaveBonuses(actor, mods, proficiencyBonus,items) {
    const data = actor?.system?.abilities
    return Object.fromEntries(abilities.map(key => {
        const ability = data?.[key]
        const total=preparedSave(ability)
        return [key,total==null ? mods[key]+statValue(ability?.proficient,0)*proficiencyBonus :
            total+(items?.[key]?.delta || 0)]
    }))
}

// dnd5e's prepared equipment already includes the bonus in armor.value.
// A raw pack item has no magicAvailable getter and retains the base value.
export function armorValue(item,fallback=0) {
    const {armor,magicAvailable,attunement,attuned}=item.system
    const value=statValue(armor?.value,fallback)
    if (value<=0 || magicAvailable!=null || attunement==="required" && !attuned) return value
    return value+statValue(armor?.magicalBonus,0)
}

// The prepared value includes the enchantment, the raw one does not.
// In both formats only this contribution can disappear inside a field.
export function armorEnchantment(item) {
    const s=item?.system
    if (!s?.armor?.magicalBonus || s.magicAvailable===false || s.attunement==="required" && !s.attuned ||
        fieldException(item)) return 0
    return statValue(s.armor.magicalBonus,0)
}

// Explicit overrides and raw flat totals do not include calculated gear.
export function fixedArmorClass(ac) {
    return Number.isFinite(ac?.override) || ac?.calc==="flat" ||
        statValue(ac?.value,null)==null && statValue(ac?.flat,null)!=null
}

// Never rewrite the prepared sheet when a sphere moves. The staff of power
// already updates itemSave on disarm or suppression, so use the live subtotal.
export function getSaveBonus(actor,key) {
    const value=actor?.saveBonuses?.[key]
    const total=statValue(value,statValue(actor?.abilityMods?.[key],0))
    const item=actor?.srd?.itemSave
    return value!=null && item && inAntimagic(actor) ? total-item+(actor.srd.retainedSave || 0) : total
}

// SRD compendium source data can have ac.flat = null until Foundry prepares the actor.
export function equipmentAC(items, dex, calc, mods) {
    let base, shield = 0
    for (const item of items) {
        if (item?.type !== "equipment" || !equipped(item)) continue
        const {armor,type} = item.system
        const bonus=armorValue(item)
        if (bonus<=0) continue
        if (type?.value === "shield") shield = Math.max(shield,bonus)
        else if (type?.value === "heavy") base = bonus
        else if (type?.value === "medium" || type?.value === "light") {
            const cap = statValue(armor.dex,type.value === "medium" ? 2 : Infinity)
            base = bonus + Math.min(dex,cap)
        }
    }
    const unarmored=calc==="unarmoredMonk" && !shield ? mods.wis : calc==="unarmoredBarb" ? mods.con : 0
    return (base ?? 10+dex+unarmored)+shield
}
