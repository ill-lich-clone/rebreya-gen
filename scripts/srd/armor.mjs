import {magicFlags} from "../combat/magic.mjs"
import {effectSuppressed,inAntimagic} from "../scene/space-guards.mjs"
import {pairedArmor} from "../origins/paired.mjs"
import {spellSlow} from "./movement-effects.mjs"
// A base-AC calculation and a minimum on the final result are different rules.
// Re-evaluate both against the current body, including changes during a form.
export function mageArmorClass(actor) {
    const s=actor.srd
    const base=13+(actor.abilityMods?.dex ?? 0)+(s?.shieldBonus ?? 0)+(s?.itemAC ?? 0)-(spellSlow(actor) ? 2 : 0)
    return (s?.itemAC || s?.magicShield) && inAntimagic(actor) ? base-itemMagic(s) : base
}

function itemMagic(s) {
    return (s.itemAC||0)-(s.retainedAC||0)+(s.carriesShield===false ? 0 : s.magicShield||0)
}

export function grantShield(target,action) {
    const amount=action?.reaction?.acBonus ?? 5
    if ((target.tempACBonus || 0)>amount) return
    target.tempACBonus=amount
    target.shieldOrigin=action ? magicFlags(action) : {magical:true}
}

export const temporaryArmor=actor=>actor.tempACBonus && !effectSuppressed(actor,actor.shieldOrigin) ? actor.tempACBonus : 0

export function getArmorClass(actor,cover=0,temporary=temporaryArmor(actor)) {
    let base=actor.AC, minimum=0, adjustment=(actor.originGuard||0)-Math.max(actor.flankPenalty||0,actor.originOpen?2:0)
    const s=actor.srd
    if ((s?.itemAC || s?.magicArmor || s?.magicShield) && inAntimagic(actor)) base-=itemMagic(s)+(s.magicArmor||0)
    if(actor.awakeAtZero && !actor.srdEffects?.some(e=>e.key==="slow" && !effectSuppressed(actor,e)))base-=2
    if(actor.dualStance==="defense")base+=pairedArmor(actor)
    if (actor.srdEffects?.length) for (const entry of actor.srdEffects) {
        if (effectSuppressed(actor,entry)) continue
        const {key,armorChange}=entry
        if(armorChange)adjustment+=armorChange
        if (key==="barkskin") minimum=16
        if ((key==="mage-armor" || key==="armor-of-shadows") && !actor.srd?.armored)
            base=Math.max(base,mageArmorClass(actor))
    }
    if(actor.srd?.origins?.rules?.["branch-infection"] && actor.currentHP*2<=actor.maxHP)base++
    let result=base+adjustment+(actor.originBeat?.ac||0)
    if (actor.activeEffects?.length) for (const entry of actor.activeEffects) {
        if (entry.acBonus && (entry.kind || entry.type) && Number.isFinite(+entry.acBonus) && !effectSuppressed(actor,entry)) result+=Number(entry.acBonus)
    }
    if (s?.armorFloor) result=Math.max(s.armorFloor,result)
    return Math.max(minimum,result+cover+Math.min(20,Math.max(0,Math.floor(temporary)||0)))
}
