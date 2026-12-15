import {check} from "./checks.mjs"
import {nearby,save} from "./core.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"

export function woundHit({state,actor,action},target,hit) {
    const blade=action.srd.weaponEffect
    if (!blade.active || antimagicAt(state,actor) || antimagicAt(state,target)) return
    hit.wounding=true
    const turn=state.srdTurn ?? 0
    if (!blade.formula || !blade.dc || actor.srdWoundTurn===turn) return
    actor.srdWoundTurn=turn
    ;(state.srdWounded??=new Set()).add(target)
    ;(target.srdWounds??=[]).push({actor,formula:blade.formula,dc:blade.dc,name:action.name})
}

export function closeWounds(state,target) {
    state.srdWounded?.delete(target)
    delete target.srdWounds
}

// Damage parts are applied in order. Temp HP and a discarded form absorb the
// front of the packet. A ward or endurance can save the last HP at the back.
export function woundLoss(target,primary,hpBefore) {
    const lost=Math.min(primary,hpBefore-target.currentHP)
    if (lost>0) target.srdIncurable=(target.srdIncurable || 0)+lost
}

export function bleed(ctx) {
    const {sim,state,actor:target,roller,roundStats}=ctx
    if (target.dead || antimagicAt(state,target)) return
    const wounds=target.srdWounds
    // Keep a single concentration check per source, applying the separate
    // packets in order of the first wound. There is one closing save in all.
    const sources=new Map()
    for (const wound of wounds) {
        const group=sources.get(wound.actor)
        if (group) group.push(wound)
        else sources.set(wound.actor,[wound])
    }
    const action={type:"effect",damageType:"necrotic",wounding:true,srd:{magical:true}}
    for (const [actor,group] of sources) {
        action.name=group[0].name+" — раны"
        let amount=0
        for (const wound of group) amount+=roller.roll(wound.formula)
        const result=sim.finalizeRolledTypedDamage(state,target,[{type:"necrotic",amount,magical:true}])
        if (result.total>0) sim.applyDamage(state,actor,target,action,result.total,roundStats,
            {roller,parts:result.adjustedParts,adjusted:true})
        if (target.dead) return
    }
    const {actor,dc}=wounds[0]
    if (save({...ctx,actor,action},target,"con",dc)) closeWounds(state,target)
}

export function tendWounds(ctx) {
    const {sim,actor,state}=ctx
    let best,urgency=0
    for (const target of state.srdWounded) {
        if (target.team!==actor.team || target.dead || target.engaged===false || !nearby(ctx,actor,target,5) ||
            antimagicAt(state,target) || target.immunities?.includes("necrotic")) continue
        // Prioritize impending loss of a turn or damage at zero HP.
        const risk=4*target.srdWounds.length-target.currentHP
        if (risk>=urgency) { best=target; urgency=risk }
    }
    if (!best) return false
    const dc=best.srdWounds[0].dc
    const success=check(ctx,actor,"wis",dc,{skill:"med"})>=dc
    if (success) closeWounds(state,best)
    sim.log(state,actor.name+" — Медицина ("+best.name+"): "+(success?"раны закрыты":"неудача"))
    return true
}
