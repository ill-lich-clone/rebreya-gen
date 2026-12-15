import {srdRule} from "./rules.mjs"

export function poisonEffect(action) {
    return action?.damageType==="poison" || action?.damageParts?.some(p=>p.type==="poison") ||
        action?.conditionPayload?.id==="poisoned" || (action?.srd?.key && srdRule(action.srd.key)?.damage==="poison")
}

const protectedConditions=new Set(["paralyzed","poisoned","charmed"])
export function duergarSave(action,condition) {
    if (protectedConditions.has(condition)) return true
    if (!action) return false
    const s=action.srd
    return !!(action.tags?.includes("spell") || s?.school==="ill" || poisonEffect(action) ||
        protectedConditions.has(action.conditionPayload?.id) || protectedConditions.has(s?.control) ||
        s?.key && protectedConditions.has(srdRule(s.key)?.condition))
}
