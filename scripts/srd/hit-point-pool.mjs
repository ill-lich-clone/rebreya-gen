import { applyCondition,attach,has,kind,knows,putToSleep } from "./core.mjs"

export function sleepEligible(target) {
    return target.currentHP>0 && !target.dead && !has(target,"unconscious") &&
        kind(target)!=="undead" && !target.conditionImmunities?.includes("charmed") &&
        !target.conditionImmunities?.includes("unconscious") && !knows(target,"fey-ancestry") && !knows(target,"no-sleep")
}
// A low-HP ally can exhaust the budget before an intended target.
// Share ordering, eligibility and cost between the preview and the roll.
export function hitPointPool(ctx,targets,remaining) {
    const sleep=ctx.key==="sleep"
    const condition=sleep?"unconscious":"blinded"
    let affected=0,benefit=0
    for(const t of [...targets].sort((a,b)=>a.currentHP-b.currentHP)) {
        if (sleep ? !sleepEligible(t) : !t.currentHP || t.dead || has(t,"unconscious") ||
            has(t,"blinded") || t.conditionImmunities.includes(condition)) continue
        const cost=t.currentHP
        if (cost>remaining) break
        if (!ctx.preview) {
            if (sleep) {
                if (!putToSleep(ctx,t,{key:ctx.key})) continue
            } else {
                if (!applyCondition(ctx,t,condition)) continue
                attach(ctx,t,{key:ctx.key})
            }
        }
        affected++
        remaining-=cost
        benefit+=t.team===ctx.actor.team || t.team==="neutral" ? -1.5 : 1
    }
    return {affected,benefit}
}
