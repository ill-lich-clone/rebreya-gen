import { equipped } from "./equipped.mjs"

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
