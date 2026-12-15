import {usesDirectTactics} from "./tactics.mjs"
import {formulaValue} from "./formula.mjs"
import {adjustDamageForTraits,attackMaterial,magicalAttack} from "./damage-traits.mjs"
import {srdRule} from "../srd/rules.mjs"
import {hitCount,strikeFormula} from "../srd/spell-damage.mjs"

// A spell and a bead grant the same non-stacking effect. Their costs and
// activation slots belong to the respective source.
export function blessFields(label) {
    return {
        type: "effect", targetCount: 3, targetMode: "allies", range: 30,
        effect: {
            kind: "bless", label: label || "Bless", concentration: true,
            durationRounds: 10, targetTeam: "allies", attackBonusFormula: "1d4",
            saveBonusFormula: "1d4", upcastTargets: true,
            tags: ["concentration", "buff", "bless"]
        }
    }
}

// Leave bonus-action beads, manual effects and simple tactics on their own rules.
export function tacticalBless(action,actor,options) {
    return action.effect?.kind==="bless" && action.actionSlot==="action" && action.consumesSpellSlot &&
        !action.tags.includes("magicItem") && !usesDirectTactics(options,actor)
}

// A fighter can use one weapon routine on a turn, not every weapon in the pack.
// Attack cards already include Extra Attack. A save cantrip makes no attack roll.
function attackPotential(sim,state,actor,enemies) {
    const {world,options}=state
    if (!sim.canAct(actor) || !enemies.length) return 0
    const move=sim.availableMovement(actor)
    let best=0
    for (const a of actor.actions) {
        if (a.disabled || a.actionSlot!=="action") continue
        let amount=a.averageDamage
        if (a.type!=="attack") {
            if (a.type!=="srd" || a.spellLevel) continue
            const key=a.srd?.key,rule=srdRule(key)
            if (rule?.family!=="attack" || !rule.dice) continue
            const ctx={action:a,actor,key,rule,up:0}
            amount=formulaValue(strikeFormula(ctx))*hitCount(ctx)
        }
        if (!amount || !sim.isActionAvailable(a,options,actor)) continue
        const reach=(a.range || a.attacks[0]?.reach || 5)+move
        for (const foe of enemies) {
            if (sim.distance(state,actor,foe)>reach+.001 ||
                world && (!world.previewSight(actor,foe) || !world.lineOfEffect(actor,foe))) continue
            const value=options.useResistances===false ? amount :
                adjustDamageForTraits(amount,a.damageType,foe,magicalAttack(a),attackMaterial(a))
            best=Math.max(best,value)
        }
    }
    return best
}

function saveExposure(sim,state,enemies,pending,turns) {
    let current=0,future=0
    for (const enemy of enemies) {
        const later=!pending || pending.has(enemy)
        if ((!later && turns<=1) || !sim.canAct(enemy)) continue
        for (const a of enemy.actions) {
            if (a.disabled || a.actionSlot!=="action") continue
            const rule=a.type==="srd" && srdRule(a.srd?.key)
            if (a.type!=="save" && !(rule?.family==="save" && rule.dice)) continue
            if (!sim.isActionAvailable(a,state.options,enemy)) continue
            const amount=rule ? formulaValue(rule.dice) : a.averageDamage
            if (later) current=Math.max(current,amount)
            future=Math.max(future,amount)
        }
    }
    return {current,future}
}

export function blessingRows(sim,state,caster,action,targets,enemies,risk) {
    const {options}=state,{effect}=action
    const remaining=Math.max(1,options.maxRounds-state.round+1)
    const turns=Math.min(remaining,options.futureLookaheadRounds,effect.durationRounds || Infinity)
    const attackChance=formulaValue(effect.attackBonusFormula)/20
    const saveChance=formulaValue(effect.saveBonusFormula)/20
    // Only the unplayed part of the current round remains. The initiative
    // queue is shared by every recipient, including newly joined creatures.
    const queue=state.turnQueue
    const pending=queue?.order ? new Set(queue.order.slice(queue.index+1)) : null
    const exposure=saveExposure(sim,state,enemies,pending,turns)
    const breakRisk=risk.concentration(caster,enemies,options)
    const living=state.combatants.filter(a=>a.team===caster.team && a.engaged!==false && !a.dead && a.currentHP>0).length
    return targets.map(target=>{
        const later=target!==caster && (!pending || pending.has(target))
        const emphasis=later || turns>1 ? attackPotential(sim,state,target,enemies)*attackChance : 0
        const current=Math.min(target.currentHP,exposure.current)*saveChance+(later ? emphasis : 0)
        const future=Math.min(target.currentHP,exposure.future)*saveChance+emphasis
        // The existing drop estimate assumes every opponent attacks this
        // one target. Spread it across the current party for this forecast.
        const targetDropRisk=risk.drop(target,enemies,options)/Math.max(1,living)
        const keep=(1-breakRisk)*(1-targetDropRisk)
        let gain=0,survival=1
        for(let round=0;round<turns;round++){
            gain+=survival*(round ? future : current)
            survival*=keep
        }
        const possible=current+Math.max(0,turns-1)*future
        const baseScore=900+10*(target.proficiencyBonus || 0)
        return {target,baseScore,score:baseScore+80*gain,futureGain:gain,
            riskPenalty:possible-gain,targetDropRisk,concentrationBreakRisk:breakRisk}
    }).sort((a,b)=>b.score-a.score)
}
