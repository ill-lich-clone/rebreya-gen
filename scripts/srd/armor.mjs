import {pairedArmor} from "../origins/paired.mjs"
import {spellSlow} from "./movement-effects.mjs"
// A base-AC calculation and a minimum on the final result are different rules.
// Re-evaluate both against the current body, including changes during a form.
export function mageArmorClass(actor) {
    return 13+(actor.abilityMods?.dex ?? 0)+(actor.srd?.shieldBonus ?? 0)+(actor.srd?.itemAC ?? 0)-(spellSlow(actor) ? 2 : 0)
}

export function getArmorClass(actor,cover=0,temporary=actor.tempACBonus) {
    let base=actor.AC, minimum=0, adjustment=(actor.originGuard||0)-Math.max(actor.flankPenalty||0,actor.originOpen?2:0)
    if(actor.awakeAtZero && !actor.srdEffects?.some(e=>e.key==="slow"))base-=2
    if(actor.dualStance==="defense")base+=pairedArmor(actor)
    if (actor.srdEffects?.length) for (const {key,armorChange} of actor.srdEffects) {
        if(armorChange)adjustment+=armorChange
        if (key==="barkskin") minimum=16
        if ((key==="mage-armor" || key==="armor-of-shadows") && !actor.srd?.armored)
            base=Math.max(base,mageArmorClass(actor))
    }
    if(actor.srd?.origins?.rules?.["branch-infection"] && actor.currentHP*2<=actor.maxHP)base++
    let result=base+adjustment+cover+(actor.originBeat?.ac||0)+Math.min(20,Math.max(0,Math.floor(temporary)||0))
    if (actor.activeEffects?.length) for (const entry of actor.activeEffects) {
        if ((entry?.kind || entry?.type) && Number.isFinite(+entry.acBonus)) result+=Number(entry.acBonus)
    }
    return Math.max(minimum,result)
}
