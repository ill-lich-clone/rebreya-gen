import {resistsCondition} from "../origins/fear.mjs"
import {active,canHear,canSee,canSpeakCommand,has,keyOf,knows,protectedFromControl} from "./core.mjs"
import {srdRule} from "./rules.mjs"

const relevant=id=>id==="charmed" || id==="frightened"
function control(action) {
    const key=keyOf(action)
    // The incapacitation from these spells comes with a charm.
    if (key==="hypnotic-pattern" || key==="modify-memory") return "charmed"
    const id=action?.srd?.control
    if (relevant(id)) return id
    const payload=action?.conditionPayload?.id
    return relevant(payload) ? payload : srdRule(key)?.condition
}

export const canPerform=({state},actor)=>canSpeakCommand(actor) && state.world?.canEmitSound?.(actor)!==false
const listener=(ctx,ally,bard)=>ally.team===bard.team && !ally.dead && ally.currentHP>0 &&
    !has(ally,"unconscious") && !has(ally,"silence") && canHear(ctx,ally,bard,30)

// Only active performers are indexed. A listener may have moved since the
// performance began. Neither the preview nor a saving throw changes the index.
export function countercharmSave(ctx,ally,action,repeatCondition) {
    const sources=ctx.state.srdCountercharms
    if (!sources?.size || !relevant(repeatCondition ?? control(action))) return false
    for (const bard of sources.keys())
        if (active(ctx,bard) && canPerform(ctx,bard) && listener(ctx,ally,bard)) return true
    return false
}

function benefits(ally,id,source) {
    return relevant(id) && !resistsCondition(source,ally,id) &&
        !(id==="charmed" ? knows(ally,"fey-ancestry") : knows(ally,"brave") || knows(ally,"steel-will"))
}

export function worthPerforming(ctx,targetsFor) {
    const {actor,state,sim}=ctx
    if (state.options.useAdvantage===false || state.srdCountercharms?.has(actor)) return false
    const audience=[]
    for (const ally of state.combatants) {
        if (ally.excluded || ally.engaged===false || !listener(ctx,ally,actor)) continue
        if (ally.conditions.some(c=>c.endSave && benefits(ally,c.id)) ||
            ally.srdEffects?.some(e=>e.repeatSave && benefits(ally,e.condition))) return true
        audience.push(ally)
    }
    if (!audience.length) return false
    return state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && !t.excluded &&
        active(ctx,t) && canSee(ctx,actor,t) && t.actions.some(a=>{
            const id=control(a)
            if (!relevant(id) || !sim.isActionAvailable(a,state.options,t)) return false
            // Reuse the same creature, immunity and sight checks as the
            // incoming ability. Generic condition payloads use normal reach.
            const threat={sim,state,actor:t,action:a}
            const targets=srdRule(keyOf(a))?.family ? targetsFor(threat) : null
            return audience.some(ally=>benefits(ally,id,t) && !protectedFromControl(threat,ally,id) &&
                (targets ? targets.includes(ally) : sim.canTarget(state,t,ally,a)))
        }))
}
