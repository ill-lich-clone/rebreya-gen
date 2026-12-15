import {purified,preservesLife} from "../origins/auras.mjs"
import {underwater} from "../scene/water.mjs"

const IMMUNE = 1
const RESISTANT = 2
const VULNERABLE = 4
const physical = new Set(["bludgeoning","piercing","slashing"])
const contains = (list,type) => list?.length && (list.includes(type) || list.some(t=>t.toLowerCase()===type))

// Read live traits once for each damage part. No normalization or cloning of
// unrelated attacks/conditions/effects on the scoring path.
function defenses(target, type, magical, material) {
    const petrified=target.conditions?.some(c=>c.id==="petrified" || c==="petrified")
    if (petrified && (type==="poison" || type==="disease") || type==="thunder" && target.srdSilenced) return IMMUNE
    let flags=petrified || type==="fire" && underwater(target) ? RESISTANT : 0
    if (!type) return flags
    if (type==="poison" && target.srd?.origins?.rules?.["branch-infection"] && target.currentHP*2>target.maxHP)flags|=RESISTANT
    if (type==="poison" && purified(target) || type==="necrotic" && preservesLife(target)) flags|=RESISTANT
    if (type==="fire" && target.srd?.frostBrands?.some(i=>!target.srdDropped?.has(i.sourceId))) flags|=RESISTANT
    const direct=physical.has(type)
    const magic=magical && direct && target.srd?.magicBypass
    const treated=material && direct && target.srd?.materialBypass?.[material]
    if (!magic?.di && !treated?.di && contains(target.immunities,type)) return IMMUNE
    if (!magic?.dr && !treated?.dr && contains(target.resistances,type) || contains(target.temporaryResistances,type) ||
        target.srd?.wards?.resistanceArmor?.type===type) flags|=RESISTANT
    if (!magic?.dv && !treated?.dv && contains(target.vulnerabilities,type)) flags|=VULNERABLE
    for (const effect of target.activeEffects ?? []) {
        if (effect.kind==="stoneskin" && magical) continue
        if (contains(effect.immunities,type)) return IMMUNE
        if (contains(effect.resistances,type)) flags|=RESISTANT
        if (contains(effect.vulnerabilities,type)) flags|=VULNERABLE
    }
    return flags
}

export function resistsDamage(target,type) {
    return !!(defenses(target,type,false) & (IMMUNE|RESISTANT))
}

function adjusted(amount,flags) {
    if (flags & IMMUNE) return 0
    if (flags & RESISTANT) amount=Math.floor(amount/2)
    if (flags & VULNERABLE) amount*=2
    return amount
}

export function immuneToDamage(target,type,magical=false,material) {
    return !!(defenses(target,type,magical,material) & IMMUNE)
}

export function adjustDamageForTraits(amount,type,target,magical=false,material,ignoreResistance=false) {
    const flags=defenses(target,type?.toLowerCase(),magical,material)
    return adjusted(amount,ignoreResistance ? flags & ~RESISTANT : flags)
}

export function applyDamageTraits(parts,target,enabled,weaponWard=false) {
    // Keep the original parts in the log, but round together dice of
    // the same type from this hit that were subject to identical defences.
    let total=0,immune=false,other=false
    const groups=parts.length>1 ? new Map() : null
    for (const part of parts) {
        const type=part.type?.toLowerCase()
        let flags=enabled ? defenses(target,type,part.magical,part.material) : 0
        if (weaponWard && enabled && physical.has(type))flags|=RESISTANT
        if (part.ignoreResistance) flags &= ~RESISTANT
        if (part.ignoreImmunity) flags &= ~IMMUNE
        let prior=0
        if (groups && (flags & RESISTANT)) {
            const group=type+":"+flags
            prior=groups.get(group) ?? 0
            groups.set(group,prior+part.amount)
        }
        part.adjusted=adjusted(prior+part.amount,flags)-adjusted(prior,flags)
        total+=part.adjusted
        // Zero after halving a single point is not proof of immunity.
        if (!part.adjusted && part.amount>0) {
            if (flags & IMMUNE) immune=true
            else other=true
        }
    }
    return {total,adjustedParts:parts,immune:immune && !other && !total}
}

export const magicalAttack = attack => !!(attack?.tags?.includes("magicWeapon") || attack?.tags?.includes("spell") || attack?.tags?.includes("spellAttack"))
export const attackMaterial = attack => attack?.tags?.includes("sil") ? "sil" : attack?.tags?.includes("ada") ? "ada" : undefined
