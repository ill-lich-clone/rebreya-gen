// Foundry stores this on ActiveEffect.system. Combat snapshots keep a flat
// boolean so they need no document, translated label, or rule lookup in a turn.
const labels=new Set(["magical","магический","magicEffect","magicItem","spell","spellAttack"])
const magicalTag=tag=>labels.has(tag)
const includes=(values,key)=>values?.has?.(key) || Array.isArray(values) && values.includes(key)
const magic={magical:true}
const exempt={magical:true,antimagicImmune:true}

export function isMagicalEffect(entry) {
    if (!entry) return false
    return entry.magical===true || entry.system?.magical===true ||
        entry.spellLevel>0 || entry.flags?.dnd5e?.spellLevel>0 || Array.isArray(entry.tags) && entry.tags.some(magicalTag)
}

export function magicalSource(action) {
    return isMagicalEffect(action) || action?.srd?.spellEffect===true || action?.srd?.magical===true ||
        action?.type==="spell" || action?.consumesSpellSlot===true || includes(action?.system?.properties,"mgc")
}

export function fieldException(source) {
    return source?.antimagicImmune===true || source?.system?.rarity==="artifact" || includes(source?.system?.rarities,"artifact") ||
        Array.isArray(source?.tags) && (source.tags.includes("artifact") || source.tags.includes("deity"))
}

// Only the effect inherits source magic. A weapon can still make an ordinary
// strike in a field, even if part of its damage or a rider is magical.
export function magicFlags(entry,source) {
    if (fieldException(entry) || fieldException(source)) return exempt
    if (isMagicalEffect(entry) || magicalSource(source)) return magic
}
