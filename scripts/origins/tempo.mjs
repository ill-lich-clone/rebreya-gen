import {canReact,isWeapon,knows} from "../srd/core.mjs"
import {maxStrikes} from "./active-common.mjs"
import {originRule} from "./rules.mjs"

export function counterPair(state,a,action,part){
    if(!(state.turn?.actor?state.turn.actor!==a:part.opportunity) || a.srdSlowed ||
        action.type!=="attack" || action.tags.includes("spell") || action.tags.includes("noExtraAttack") ||
        !isWeapon(action) && !isWeapon(part) || action.consumesSpellSlot || action.costs?.some(c=>c.cost && !c.perAttack))return false
    return knows(a,"extra-attack") || a.level>=5 && originRule(a,"extra-attack") || maxStrikes(a)>1
}
export function quietAttack(sim,state,a,t,action){
    if(a.proficiencyBonus<=0 || action.srd?.automaticTail || action.tags?.includes("untrained"))return false
    if(canReact(t) && (knows(t,"uncanny-dodge") || knows(t,"retaliation") || t.srd?.monster?.parry || originRule(t,"parry") ||
        originRule(t,"roll-away") || t.actions.some(b=>b.actionSlot==="reaction" &&
            ["shield","hellish-rebuke","silvery-barbs"].includes(b.reaction?.kind??b.srd?.key) &&
            sim.isActionAvailable(b,state.options,t))))return true
    return state.sentries && [...state.sentries].some(e=>e!==t && e.team===t.team && canReact(e) &&
        sim.distance(state,e,a)<=5 && sim.meleeStrike(state,e,a))
}
// All participants share the same window, including third-party protectors.
// Never restore reactionAvailable itself. Conditions imposed during the hit
// (e.g. Shocking Grasp) outlive this window.
export function withoutReactions(state,run){
    const held=[]
    for(const a of state.combatants)if(!a.noAttackReaction && a.reactionAvailable){
        a.noAttackReaction=true
        held.push(a)
    }
    try{return run()}
    finally{for(const a of held)delete a.noAttackReaction}
}
