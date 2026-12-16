import {getSaveBonus} from "../combat/actor-stats.mjs"
import {resistsCondition} from "../origins/fear.mjs"
import {countercharmSave} from "./countercharm.mjs"
import {carefulRecipients} from "./save-choice.mjs"
import {d20Chance} from "../combat/roll-chance.mjs"
import {effect,has,knows,protectedFromControl} from "./core.mjs"

export const areaControl=key=>key==="hypnotic-pattern" || key==="fear" || key==="slow" || key==="faerie-fire"

export function canAffectControl(ctx,key,t) {
    if (key==="hypnotic-pattern") return !has(t,"blinded") && !t.conditionImmunities.includes("incapacitated") &&
        !t.conditionImmunities.includes("charmed") && !protectedFromControl(ctx,t,"charmed")
    if (key==="fear") return !resistsCondition(ctx.actor,t,"frightened") && !protectedFromControl(ctx,t,"frightened")
    return true
}

// Computed at most once per known body by the shared template search.
// A nonselective pattern can still affect an unknown creature on resolution.
export function controlPlacement(ctx,key,rule) {
    const {actor,action,state,sim}=ctx
    const odds=ctx.controlOdds=new Map()
    const areaScore=t=>{
        const friend=t.team===actor.team || t.team==="neutral"
        if (friend && key==="slow" || !t.currentHP || effect(t,key) || rule.condition && has(t,rule.condition) ||
            !canAffectControl(ctx,key,t)) return 0
        const advantage=key==="hypnotic-pattern" && knows(t,"fey-ancestry") ||
            key==="fear" && (knows(t,"brave") || knows(t,"steel-will")) ||
            countercharmSave(ctx,t,action)
        const mode=sim.saveRollMode(t,rule.ability,state,{action,advantage})
        const bonus=getSaveBonus(t,rule.ability)
        const chance=1-d20Chance(action.saveDC-bonus,mode)
        odds.set(t,chance)
        return friend ? -1.5*chance : chance
    }
    const meta=action.srd.metamagic,requested=action.srd.savingTargetId
    if (meta==="careful-spell") return {areaScore,areaBonus(hits) {
        const protectedAllies=carefulRecipients(ctx,hits.filter(t=>odds.get(t)>0))
        if (!protectedAllies.length) return null
        return protectedAllies.reduce((sum,t)=>sum+1.5*odds.get(t),0)
    }}
    if (meta==="heightened-spell" && requested!=null)
        return {areaScore,areaBonus:hits=>hits.some(t=>t.id===requested && odds.get(t)>0)?0:null}
    return {areaScore}
}
