import {describeSrdItem} from "../srd/rules.mjs"
import {legacyRollKey,preparedSave,statValue} from "./actor-stats.mjs"

const attacks=["mwak","rwak","msak","rsak"]
const traitKeys={"system.traits.dr.value":"resistances","system.traits.di.value":"immunities"}
const die=/^\+?(?:\d{1,2})?d(?:4|6|8|10|12|20)$/i

// Foundry 14 stores a value and units. Time-based remaining values can be
// rounded up to a whole minute, while secondsRemaining is still precise.
const roundFactors={second:1/6,minute:10,hour:600,day:14400,week:100800,month:432000,year:5256000}
export function effectRounds(effect) {
    const d=effect.duration
    const modern=d?.units || d?.value!=null
    const unit=modern ? String(d.units ?? "round").replace(/s$/,"") : d?.rounds>0 ? "round" : "second"
    const factor=roundFactors[unit] ?? 1
    const amount=statValue(modern ? d.value : d?.rounds || d?.seconds,0)
    const durationRounds=Math.max(0,Math.ceil(amount*factor))
    const left=roundFactors[unit] && Number.isFinite(d?.secondsRemaining)
        ? d.secondsRemaining/6 : statValue(d?.remaining,amount)*factor
    const remainingRounds=Math.max(0,Math.ceil(left))
    return {durationRounds,remainingRounds}
}

// Concentration may occupy effect.origin. The item's UUID on the activity
// still identifies the actual source, including casts made by a different actor.
export function effectUuid(effect) {
    const origin=effect.system?.origin
    return origin?.item || origin?.activity || effect._stats?.duplicateSource || effect.origin || effect._stats?.compendiumSource || ""
}

// Never infer an item from a translated name or an ID belonging to a
// different actor. No document references leave the adapter.
export function effectOrigin(actor,items,source,effect) {
    const uuid=effectUuid(effect)
    const id=source.sourceActionId
    if (source.sourceKind && id && typeof uuid==="string" && uuid.includes(".Item.")) {
        const local=source.sourceKind==="actor" && source.sourceCombatantId===(actor.id ?? actor._id)
        if (local) return actor.items?.get?.(id) ?? items.find(i=>(i.id ?? i._id)===id)
        const caster=effect.getSourceActor?.()
        const owner=source.sourceKind==="token" ? caster?.token : caster
        if (source.sourceCombatantId===(owner?.id ?? owner?._id)) return caster.items?.get?.(id)
    }
    const compendium=effect._stats?.compendiumSource || uuid
    if (typeof compendium==="string" && compendium.startsWith("Compendium.dnd5e.spells.")) {
        return describeSrdItem({type:"spell",sourceId:compendium.split(/\.(?:ActiveEffect|Activity)\./)[0]})
    }
}

export function effectKind(item) {
    if (item?.type==="spell") {
        const key=item.key ?? describeSrdItem(item)?.key ?? item.system?.identifier
        if (key==="bless" || key==="haste") return key
    }
    return "actor-effect"
}

// A raw snapshot has no allApplicableEffects(). Only transfer effects of
// available equipment could have contributed statuses to its owner.
export function transferable(item) {
    const s=item?.system
    return s?.equipped && s.identified!==false && (s.quantity ?? 1)>0 && s.magicAvailable!==false &&
        (s.attunement!=="required" || s.attuned)
}

export function applicable(e) {
    return e && !e.disabled && !e.isSuppressed && !e.duration?.expired && e.active!==false && (!e.applicableType || e.applicableType==="Actor")
}

// Project just the changes understood by the combat model. A formula
// restricted to one attack type must not be turned into a global bonus.
export function projectChanges(changes,traitsOnly=false) {
    const mods={},rolls={}
    for (const c of changes) {
        if (c.type!=="add" || traitsOnly && !traitKeys[c.key]) continue
        const n=statValue(c.value,0)
        if (c.key==="system.attributes.ac.bonus" && n) mods.acBonus=(mods.acBonus||0)+n
        else if (c.key==="system.bonuses.abilities.save" || c.key==="system.rolls.ability.save.bonus") {
            if (n || die.test(c.value)) mods.saveBonusFormula=String(c.value).replace(/^\+/,"")
        } else if (traitKeys[c.key] && /^[a-z]+$/.test(c.value)) {
            (mods[traitKeys[c.key]]??=[]).push(c.value)
        } else if (die.test(c.value)) {
            const match=/^system\.bonuses\.([mr][ws]ak)\.attack$/.exec(legacyRollKey(c.key))
            if (match) rolls[match[1]]=String(c.value).replace(/^\+/,"")
        }
    }
    if (rolls.mwak && attacks.every(type=>rolls[type]===rolls.mwak)) mods.attackBonusFormula=rolls.mwak
    return Object.keys(mods).length ? mods : null
}

// Prepared totals already contain static additions. Separate those from
// the base once so ordinary expiry and field suppression use the same path.
export function separatePrepared(actor,base,effects) {
    const raw=actor._source?.system ?? actor.system?._source
    // Haste is resolved by getMovementCells. Undo only a doubling that
    // can actually be identified on a prepared sheet, once per movement mode.
    const movement=raw?.attributes?.movement
    if (movement && effects.some(e=>e.kind==="haste")) {
        const speeds=actor.system?.attributes?.movement
        for (const mode of Object.keys(base.movement)) {
            const before=statValue((movement.speeds ?? movement)[mode],0)
            if (before>0 && statValue((speeds?.speeds ?? speeds)?.[mode],0)===2*before)
                base.movement[mode]/=2
        }
        base.speed=Math.max(base.movement.walk,base.movement.fly)
    }
    for (const effect of effects) {
        if (effect.acBonus && statValue(actor.system?.attributes?.ac?.value,null)!=null) base.AC-=effect.acBonus
        const amount=statValue(effect.saveBonusFormula,0)
        if (amount) for (const k of Object.keys(base.saveBonuses)) {
            if (preparedSave(actor.system?.abilities?.[k])!=null) base.saveBonuses[k]-=amount
        }
        for (const [key,field] of [["dr","resistances"],["di","immunities"]]) {
            const innate=raw?.traits?.[key]?.value
            if (!innate || !effect[field]) continue
            const keep=new Set(innate)
            base[field]=base[field].filter(type=>keep.has(type) || !effect[field].includes(type))
        }
    }
}
