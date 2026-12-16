import {getSaveBonus} from "../combat/actor-stats.mjs"
import {resistsCondition} from "../origins/fear.mjs"
import {hearsMelody,immuneToSong,lure} from "./harpy-song.mjs"
import {srdRule} from "./rules.mjs"
import {aroundCorners} from "../combat/area-spells.mjs"
import {d20Chance} from "../combat/roll-chance.mjs"
import {applyCondition,attach,canHear,canRegainHP,canSee,has,kind,knows,protectedFromControl,save,srdCanTarget} from "./core.mjs"

const antiheal="channel-negative-energy"
const visage="horrifying-visage"
function resistVisage(state,actor,target) {
    const immune=target.srdVisageImmune??=new Map()
    immune.set(actor,state.round+14400)
}
function age(ctx,t) {
    const years=ctx.roller.die(4)*10
    attach(ctx,t,{key:"ghost-aging",years,remaining:14400,expireOnTarget:true})
    ctx.sim.emit(ctx.state,"aging",ctx.actor,{targetId:t.id,years})
    ctx.sim.log(ctx.state,t.name+" — старение на "+years+" лет")
}

function exposed(ctx,key,rule,t) {
    const {actor,action,state}=ctx
    if (t.dead || t.excluded || t.srdIsolated || !srdCanTarget(actor,t,action)) return false
    if (key===antiheal) return true
    if (t===actor || !t.currentHP) return false
    if (key===visage) return kind(t)!=="undead" && !has(t,"unconscious") && canSee(ctx,t,actor,true) &&
        !(t.srdVisageImmune?.get(actor)>state.round) && !t.srdEffects?.some(e=>e.key===visage && e.actor===actor)
    if (resistsCondition(actor,t,rule.condition)) return false
    if (key==="luring-song" && !hearsMelody(ctx,t)) return false
    if (action.srd?.nimbus) {
        if (t.srdNimbusImmune?.get(actor)>state.round || t.srdEffects?.some(e=>e.key===key && e.actor===actor) ||
            protectedFromControl(ctx,t,"frightened") || has(t,"unconscious")) return false
        // The nimbus itself emits light. Blindsight cannot replace sight for this save.
        return state.world ? state.world.canSee(t,actor,true,true) : canSee(ctx,t,actor,true)
    }
    if (action.srd?.spores) {
        if (has(t,"poisoned") && t.srdEffects?.some(e=>e.key===key)) return false
        if (!state.world || state.world.lineOfEffect(actor,t)) return true
        return (ctx.around??=aroundCorners(state,actor,action.range/(state.world.grid.feet||5)))(t)
    }
    if (key==="stunning-screech" && kind(t)==="fiend" && t.srd?.demon ||
        key==="blasphemous-word" && kind(t)==="undead" ||
        key==="moan" && (kind(t)==="aberration" || actor.srdMoanImmune?.get(t)>state.round ||
            protectedFromControl(ctx,t,"frightened"))) return false
    return rule.sound ? canHear(ctx,t,actor,action.range) : state.world?.lineOfEffect(actor,t)!==false
}

export function known(ctx,t) {
    const {actor,state}=ctx
    if (actor===t) return true
    if (t.hidden || t.engaged===false || has(t,"hidden")) return false
    if (!state.world || (state.world.canSense?.(actor,t) ?? canSee(ctx,actor,t))) return true
    if (t.sneaking || t.sneakingFrom?.has(actor.id)) return false
    const last=actor.memory?.get(t.id)?.position,p=t.position
    return last && p && last.x===p.x && last.y===p.y && last.levelId===p.levelId && last.elevation===p.elevation
}

// No undiscovered participant contributes to the score or the returned list.
// Keep the scene order for saves. Resolve unseen collateral only after payment.
export function pulseTargets(ctx,key,rule) {
    const {state,actor}=ctx
    if (actor.srdIsolated || actor.engaged===false || rule.sound && (actor.srdSilenced || has(actor,"silenced"))) return []
    const seen=[],targets=[],local=[],unknown=new Set()
    for (const t of state.combatants) {
        if (t.dead || t.excluded || t.srdIsolated || t===actor && key!==antiheal) continue
        if (t!==actor && !(rule.sound && t.srdProxy) && ctx.sim.distance(state,actor,t)>ctx.action.range) continue
        if (!known(ctx,t)) {unknown.add(t);local.push(t);continue}
        if (!exposed(ctx,key,rule,t)) continue
        seen.push(t)
        local.push(t)
        if (actor.team!==t.team && t.team!=="neutral") targets.push(t)
    }
    ctx.pulsePlan={seen,unknown,local}
    return targets
}

export function pulseScore(ctx,key,rule) {
    const {actor,action,sim,state}=ctx
    let total=0
    for (const t of ctx.pulsePlan.seen) {
        const friend=t.team===actor.team || t.team==="neutral"
        let value=0
        if (key===antiheal) {
            if (!canRegainHP(t) || t.currentHP===t.maxHP) continue
            value=!t.currentHP || t.srdRegenerating ? 2 : 1-t.currentHP/t.maxHP
        } else {
            if (has(t,rule.condition) || key===visage &&
                (resistsCondition(actor,t,"frightened") || protectedFromControl(ctx,t,"frightened"))) continue
            const ability=rule.ability
            const advantage=!!action.srd.magical && !!t.srd?.monster?.magicResistance ||
                rule.condition==="frightened" && (knows(t,"brave") || knows(t,"steel-will"))
            const mode=sim.saveRollMode(t,ability,state,{action,advantage})
            const bonus=getSaveBonus(t,ability)
            value=1-d20Chance(action.saveDC-bonus,mode)
        }
        total+=friend ? -1.5*value : value
    }
    return Math.max(0,total*rule.score)
}

export function pulse(ctx) {
    const {key,rule,state,actor,action,pulsePlan:{seen,unknown,local}}=ctx
    const affected=unknown.size ? local.filter(t=>!unknown.has(t) || exposed(ctx,key,rule,t)) : seen
    for (const t of affected) {
        if (key===visage) {
            const result={}
            if (save(ctx,t,"wis",action.saveDC,{action,result})) resistVisage(state,actor,t)
            else {
                // Only the initial save can cause ageing. Restoration of age
                // is independent of the fear and of immunity to this ghost.
                if (result.total<=action.saveDC-5) age(ctx,t)
                if (applyCondition(ctx,t,"frightened")) attach(ctx,t,{expireOnTarget:true,
                    onDetach:()=>resistVisage(state,actor,t)})
                else resistVisage(state,actor,t)
            }
            continue
        }
        if (rule.ability && save(ctx,t,rule.ability,action.saveDC,{action})) {
            if (key==="luring-song") immuneToSong(state,actor,t)
            if (key==="moan") (actor.srdMoanImmune??=new Map()).set(t,state.round+14400)
            if (action.srd?.nimbus) (t.srdNimbusImmune??=new Map()).set(actor,state.round+14400)
            continue
        }
        if (rule.condition && !applyCondition(ctx,t,rule.condition)) continue
        if (key==="luring-song") {
            lure(ctx,t)
            continue
        }
        if (action.srd?.nimbus || action.srd?.spores) {
            const e=attach(ctx,t,{expireOnTarget:true})
            if (action.srd.nimbus) e.onDetach=()=>{(t.srdNimbusImmune??=new Map()).set(actor,state.round+14400)}
            continue
        }
        const old=t.srdEffects?.find(e=>e.key===key && e.actor===actor)
        if (old) {
            old.remaining=1
            old.createdTurn=state.srdTurn
        } else attach(ctx,t,{expireEnd:true,expireOnTarget:key==="blinding-dust"})
    }
}

export function emitNimbus(ctx) {
    const {actor,sim,state}=ctx
    const action=actor.actions.find(a=>a.srd?.nimbus)
    if (!action || !sim.isActionAvailable(action,state.options,actor,false,true)) return
    const key=action.srd.key,rule=srdRule(key)
    const next={...ctx,action,key,rule}
    if (!pulseTargets(next,key,rule).length || pulseScore(next,key,rule)<=0) return
    sim.consumeAction(actor,action,{withinAttack:true})
    sim.log(state,actor.name+" — "+action.name)
    sim.emit(state,"action",actor,{name:action.name,actionId:action.id})
    pulse(next)
}
