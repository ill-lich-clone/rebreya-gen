import {effectSuppressed,inAntimagic} from "../scene/space-guards.mjs"
import {purified,preservesLife} from "../origins/auras.mjs"
import {originAmount} from "../origins/rules.mjs"
import {underwater} from "../scene/water.mjs"

const IMMUNE = 1
const RESISTANT = 2
const VULNERABLE = 4
const physical = new Set(["bludgeoning","piercing","slashing"])
const contains = (list,type) => list?.length && (list.includes(type) || list.some(t=>t.toLowerCase()===type))

// Read live traits once for each damage part. No normalization or cloning of
// unrelated attacks/conditions/effects on the scoring path.
function defenses(target, type, magical, material) {
    const petrified=target.conditions?.some(c=>(c.id ?? c)==="petrified" && !effectSuppressed(target,c))
    if (petrified && (type==="poison" || type==="disease") || type==="thunder" && target.srdSilenced) return IMMUNE
    let flags=petrified || type==="fire" && underwater(target) ? RESISTANT : 0
    if (!type) return flags
    if (type==="poison" && target.srd?.origins?.rules?.["branch-infection"] && target.currentHP*2>target.maxHP)flags|=RESISTANT
    if (type==="poison" && purified(target) || type==="necrotic" && preservesLife(target)) flags|=RESISTANT
    if (type==="fire" && target.srd?.frostBrands?.some(i=>!target.srdDropped?.has(i.sourceId)) && !inAntimagic(target)) flags|=RESISTANT
    const direct=physical.has(type)
    const magic=magical && direct && target.srd?.magicBypass
    const treated=material && direct && target.srd?.materialBypass?.[material]
    if (!magic?.di && !treated?.di && contains(target.immunities,type) &&
        !(target.srd?.itemImmunities?.includes(type) && inAntimagic(target))) return IMMUNE
    if (!magic?.dr && !treated?.dr && contains(target.resistances,type) &&
        !(target.srd?.itemResistances?.includes(type) && !target.srd.retainedDR?.includes(type) && inAntimagic(target)) ||
        contains(target.temporaryResistances,type) && !(target.resistanceOrigin?.type===type && effectSuppressed(target,target.resistanceOrigin)) ||
        target.srd?.wards?.resistanceArmor?.type===type && !inAntimagic(target)) flags|=RESISTANT
    if (!magic?.dv && !treated?.dv && contains(target.vulnerabilities,type)) flags|=VULNERABLE
    for (const effect of target.activeEffects ?? []) {
        if (effect.kind==="stoneskin" && magical || effectSuppressed(target,effect)) continue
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

const wardedSource=(target,action)=>action?.srd?.trap==="constructed" && target.srd?.origins?.rules.dungeon ||
    target.activeGem?.gem==="amethyst" &&
    (action?.tags?.includes("spell") || action?.tags?.includes("spellAttack") || action?.srd?.spellEffect)

export function adjustDamageForTraits(amount,type,target,magical=false,material,ignoreResistance=false,action) {
    const flags=defenses(target,type?.toLowerCase(),magical,material) | (wardedSource(target,action)?RESISTANT:0)
    return adjusted(amount,ignoreResistance ? flags & ~RESISTANT : flags)
}

function defensesFor(part,type,target,enabled,ward) {
    if(!enabled)return 0
    let flags=defenses(target,type,part.magical,part.material)
    if(ward && (ward==="spell" || physical.has(type)))flags|=RESISTANT
    if(part.ignoreResistance)flags&=~RESISTANT
    if(part.ignoreImmunity)flags&=~IMMUNE
    return flags
}

function allowance(target,type,action) {
    let value=0
    if(target.speechWards)for(const w of target.speechWards.values())if(w.type===type)value+=w.value
    for(const r of target.srd?.origins?.rules.absorb??[]){
        if(r.armor && r.armor!==target.srd.origins.armor ||
            r.ranged && !action?.tags?.some(t=>t==="ranged" || t==="rwak" || t==="rsak") ||
            r.damage && (Array.isArray(r.damage)?!r.damage.includes(type):r.damage!==type))continue
        value+=originAmount(target,r.amount,r)
    }
    return value
}
export function absorbOne(target,type,action,amount){
    return amount<=1?amount:Math.max(1,amount-allowance(target,type?.toLowerCase(),action))
}

// Rebreya BETA § Поглощение урона. Spend once on one damage type after
// the save. Select the largest actual saving, keeping at least 1 point before
// resistance. A creature immune to one part can still reduce a different part.
function absorbParts(parts,target,enabled,ward,action){
    if(parts.length===1){
        const p=parts[0]
        if(p.ignoreAbsorption || p.amount<=1)return
        return new Map([[p,p.amount-absorbOne(target,p.type,action,p.amount)]])
    }
    const candidates=new Map()
    for(const p of parts){
        if(p.ignoreAbsorption || p.amount<=0)continue
        const type=p.type?.toLowerCase()
        const flags=defensesFor(p,type,target,enabled,ward)
        if(flags & IMMUNE)continue
        if(!candidates.has(type))candidates.set(type,{amount:0,groups:new Map()})
        const c=candidates.get(type)
        c.amount+=p.amount
        if(!c.groups.has(flags))c.groups.set(flags,{flags,amount:0,parts:[]})
        const group=c.groups.get(flags)
        group.amount+=p.amount
        group.parts.push(p)
    }
    let best,saved=0
    for(const [type,c] of candidates){
        let remaining=Math.min(c.amount-1,allowance(target,type,action))
        if(remaining<=0)continue
        const plan=new Map()
        let prevented=0
        for(const g of [...c.groups.values()].sort((l,r)=>adjusted(2,r.flags)-adjusted(2,l.flags))){
            const spend=Math.min(remaining,g.amount)
            prevented+=adjusted(g.amount,g.flags)-adjusted(g.amount-spend,g.flags)
            for(const p of g.parts){
                const n=Math.min(p.amount,remaining)
                plan.set(p,n)
                remaining-=n
                if(!remaining)break
            }
            if(!remaining)break
        }
        if(prevented>saved){best=plan;saved=prevented}
    }
    return best
}

export function applyDamageTraits(parts,target,enabled,weaponWard=false,action) {
    if(wardedSource(target,action))weaponWard="spell"
    const reductions=(target.speechWards || target.srd?.origins?.rules?.absorb) && absorbParts(parts,target,enabled,weaponWard,action)
    // Keep the original parts in the log, but round together dice of
    // the same type from this hit that were subject to identical defences.
    let total=0,immune=false,other=false
    const groups=parts.length>1 ? new Map() : null
    for (const part of parts) {
        const type=part.type?.toLowerCase()
        const flags=defensesFor(part,type,target,enabled,weaponWard)
        const amount=part.amount-(reductions?.get(part)??0)
        let prior=0
        if (groups && (flags & RESISTANT)) {
            const group=type+":"+flags
            prior=groups.get(group) ?? 0
            groups.set(group,prior+amount)
        }
        part.adjusted=adjusted(prior+amount,flags)-adjusted(prior,flags)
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
