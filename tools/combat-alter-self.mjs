import {isDeepStrictEqual} from "node:util"
import {aquaticRespiration} from "../scripts/scene/water.mjs"

// Exercise the unmodified profiles of a wizard and a warlock. A marker
// alone proves neither a usable attack nor the ability to change modes.
export function adapted(actor) {
    return actor.movement.walk>0 && actor.movement.swim>=actor.movement.walk && aquaticRespiration(actor) &&
        actor.srdEffects?.some(e=>e.key==="alter-self" && e.aquatic && !e.natural && e.concentrationId &&
            actor.concentration?.id===e.concentrationId)
}

export function changeAfterAttack(ctx,action) {
    const {actor,sim,state,roller,roundStats}=ctx
    const entry=actor.srdEffects?.find(e=>e.key==="alter-self" && e.action===action)
    const natural=entry?.natural,change=entry?.follow
    const bonus=actor.abilityMods.str+1
    const formula="1d6"+(bonus<0?"":"+")+bonus
    if (!natural?.executable || !actor.actions.includes(natural) || !natural.tags.includes("unarmed") ||
        !natural.tags.includes("magicWeapon") || natural.attackBonus!==actor.proficiencyBonus+bonus ||
        natural.attacks[0]?.damageParts?.[0]?.formula!==formula || natural.damageType!=="slashing" ||
        !change?.executable || change.actionSlot!=="action" || change.consumesSpellSlot || !actor.actions.includes(change)) return false
    const concentration=actor.concentration
    if (!concentration?.id || entry.concentrationId!==concentration.id) return false
    const remaining=entry.remaining,slots=structuredClone(actor.spellSlots)
    const next=()=>{
        state.round++
        state.srdTurn=(state.srdTurn??0)+1
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
        actor.turnSpellCast=null
    }
    next()
    const enemies=state.combatants.filter(t=>t.team==="enemy"),hp=()=>enemies.reduce((n,t)=>n+t.currentHP,0)
    const before=hp()
    if (!sim.resolveTurnAction(state,actor,natural,new roller.constructor(()=>.75),roundStats) ||
        actor.actionSlotsRemaining || hp()>=before) return false
    next()
    change.srd.alterMode="aquatic"
    return !!sim.resolveTurnAction(state,actor,change,roller,roundStats) && !actor.actionSlotsRemaining &&
        !actor.actions.includes(natural) && adapted(actor) && actor.concentration===concentration &&
        actor.srdEffects.includes(entry) && entry.remaining===remaining && isDeepStrictEqual(slots,actor.spellSlots)
}
