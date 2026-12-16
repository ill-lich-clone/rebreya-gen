import {getSaveBonus} from "../combat/actor-stats.mjs"
import {d20Chance} from "../combat/roll-chance.mjs"
import {applyCondition,attach,effect,has,push,save,putToSleep} from "./core.mjs"
import {markCompulsion} from "./compulsion.mjs"
import {checkFlight} from "./flight.mjs"
import {srdRule} from "./rules.mjs"

function eligible(t,key,condition) {
    return t.currentHP>0 && !t.dead && !t.excluded && !effect(t,key) &&
        !(condition && (has(t,condition) || t.conditionImmunities.includes(condition)))
}

// One value per known body, not per direction. Hidden creatures only enter
// the final list of impacts from the chosen template.
function plan(ctx,ignoreRange) {
    const {actor,action,state,sim}=ctx
    const key=action.srd.key,{condition,score}=srdRule(key)
    const ability=action.saveAbility
    let total=0
    const targets=sim.chooseTargets(state,actor,action,{
        ignoreRange,suppressReasoning:true,
        areaScore(t) {
            if (!eligible(t,key,condition)) return 0
            const bonus=getSaveBonus(t,ability)
            const chance=1-d20Chance(action.saveDC-bonus,sim.saveRollMode(t,ability,state,{action}))
            let weight=score*chance
            if (key==="weakening-breath" && !t.actions.some(x=>x.tags?.includes("str"))) weight*=.35
            if (key==="slowing-breath" && t.srdSlowed) weight*=.2
            return t.team===actor.team || t.team==="neutral" ? -1.5*weight : weight
        },
        onPlacement(p) { total=p.score }
    })
    return {targets,total}
}

export function breathTargets(ctx,ignoreRange) {
    return plan(ctx,ignoreRange).targets
}

export function breathScore(ctx) {
    if (!ctx.sim.isActionAvailable(ctx.action,ctx.state.options,ctx.actor)) return 0
    return Math.max(0,plan(ctx,false).total)
}

export function useBreath(ctx,targets) {
    const {action,key,rule,sim,actor,state}=ctx
    const {rounds,feet}=action.srd
    for (const t of targets) {
        if (!eligible(t,key,rule.condition) || save(ctx,t,action.saveAbility,action.saveDC,{action})) continue
        if (key==="sleep-breath") {
            putToSleep(ctx,t,{remaining:rounds,expireOnTarget:true,wakeOnDamage:true})
            continue
        }
        if (rule.condition) {
            if (!applyCondition(ctx,t,rule.condition)) continue
        } else sim.involveTarget(state,actor,t,"дыхание")
        if (key==="repulsion-breath") {
            push(ctx,t,feet)
            continue
        }
        const entry=attach(ctx,t,{remaining:rounds,expireOnTarget:true})
        if (key==="slowing-breath") {
            markCompulsion(entry)
            if (t.flying) checkFlight(ctx,t)
        } else if (key==="weakening-breath") {
            t.srdWeakened=true
            entry.onDetach=()=>{ delete t.srdWeakened }
        }
    }
}
