import {registerFields} from "../scene/space-guards.mjs"
import {getSaveBonus} from "./actor-stats.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {getTacticalIntelligence} from "./tactics.mjs"
import {srdRule} from "../srd/rules.mjs"
import {canReact} from "../srd/core.mjs"

export function master(state,actor) {
    return getTacticalIntelligence(state.options,actor)===10
}

// Inspect only candidates supplied by perception and targeting. The map
// privilege for enemies is separate and never makes an attack legal.
export function readOpponent(ctx,target) {
    const {sim,state,decision}=ctx
    const cache=decision ? (decision.opponents??=new Map()) : undefined
    if (cache?.has(target)) return cache.get(target)
    const info={shield:0,threat:0,source:null,legendary:0}
    cache?.set(target,info)
    if (target.srd?.monster?.legendaryResistance)
        info.legendary=target.pools?.["legendary-resistance"] || 0
    if (!sim.canAct(target)) return info

    // A spell already cast this turn must not erase the next turn's
    // options. Keep the live slots, pools, ammunition and recharge flags.
    const next=target.turnSpellCast || target.bonusSpent ? Object.assign(Object.create(target),{
        turnSpellCast:null,bonusSpent:false,turnActionSpent:false,actionSlotsRemaining:1
    }) : target
    if (next!==target && state.srdRegisteredFields) registerFields(state,[next])
    let highest=0
    for (const power of target.actions) {
        if (!power.executable || power.disabled || power.srd?.castTurns>1) continue
        if (power.actionSlot==="reaction") {
            if (power.reaction?.kind==="shield" && canReact(target) && sim.isActionAvailable(power,state.options,target))
                info.shield=Math.max(info.shield,power.reaction.acBonus??5)
            continue
        }
        if (power.actionSlot!=="action" && power.actionSlot!=="bonus") continue
        let value=power.averageDamage || 0
        if (power.type==="srd") {
            const rule=srdRule(power.srd?.key)
            if (!rule || !["attack","save","condition","missiles","heal","strike"].includes(rule.family)) continue
            value=Math.max(value,rule.score||0,4*(power.spellLevel||0))
        } else if (power.type==="heal") value=power.averageHealing
        if (power.isAoE) value*=1.5
        if (!(value>highest) || !sim.isActionAvailable(power,state.options,next)) continue
        highest=value
        info.source=power.name
    }
    // Bounded preference, so a powerful but immune opponent cannot
    // dominate a target list merely because it has more abilities.
    info.threat=Math.min(.8,highest/60)
    return info
}

export function explainOpponent(ctx,target,ability) {
    const {sim,state,actor}=ctx
    if (!state.options.showDecisionReasons || !state.options.showDebugRun || !master(state,actor)) return
    const info=readOpponent(ctx,target)
    const reasons=[ability ? "спасбросок "+ability.toUpperCase()+" "+getSaveBonus(target,ability)
        : "КД "+getArmorClass(target)]
    if (info.shield) reasons.push("доступен Щит +"+info.shield)
    if (info.legendary) reasons.push("легендарное сопротивление ×"+info.legendary)
    if (target.concentration) reasons.push("концентрация")
    if (info.source) reasons.push("готово "+info.source)
    sim.logReasoning(state,actor.name+" · тактика 10/10 · "+target.name+" · "+reasons.join(", "))
}
