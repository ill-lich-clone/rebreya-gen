import { srdRule } from "./rules.mjs"

export function stopTime({state,actor,roller,sim},sculpted=false) {
    const clock={
        owner:actor,sculpted,remaining:sculpted?3:1+roller.die(4),extra:false,
        origin:{position:{...actor.position},size:{...actor.size}}
    }
    state.srdTimeStop=actor.srdTimeStop=clock
    for (const c of state.combatants) if (c!==actor) c.srdFrozen=true
    sim.log(state,actor.name+" — Остановка времени, дополнительных ходов "+clock.remaining)
}

export function releaseTime(state) {
    const clock=state.srdTimeStop
    if (!clock) return
    delete clock.owner.srdTimeStop
    delete state.srdTimeStop
    for (const c of state.combatants) delete c.srdFrozen
}

export function checkTimeDistance({sim,actor,state}) {
    if (actor.srdTimeStop && sim.distance(state,actor,actor.srdTimeStop.origin)>1000) releaseTime(state)
}

// On early extra turns the AI can prepare and move while the rest of
// the encounter stays frozen. The last turn uses ordinary action selection.
export function selfAction(action) {
    if (action.type==="effect") return action.targetMode==="self" || action.effect?.targetMode==="self"
    if (action.type!=="srd" || action.srd.follow || action.srd.castTurns>1) return false
    const rule=srdRule(action.srd.key)
    return rule?.self && ["buff","heal","form","cure","equipment"].includes(rule.family)
}

export function prepareTimeTurn(ctx) {
    const {sim,actor,state,roller,roundStats}=ctx
    const candidates=actor.actions.filter(selfAction)
    for (const slot of ["action","bonus"]) {
        if (!actor.srdTimeStop || !sim.canAct(actor) || sim.getWinner(state)) return
        if (slot==="bonus" ? actor.bonusSpent : actor.actionSlotsRemaining<=0) continue
        const ready=candidates.filter(a=>a.actionSlot===slot && sim.isActionAvailable(a,state.options,actor) &&
            sim.canActionAffectAnyTarget(state,actor,a))
        if (ready.length) {
            const chosen=sim.chooseAction(state,actor,{slot,immediate:ready,phase:slot==="bonus"?"postAction":"main"})
            if (chosen && ready.includes(chosen)) sim.resolveTurnAction(state,actor,chosen,roller,roundStats)
        }
    }
    if (!actor.srdTimeStop || !sim.canAct(actor) || sim.getWinner(state)) return
    const approach=actor.actions.find(a=>a.type==="attack" && sim.isActionAvailable(a,state.options,actor))
    if (approach || state.world) sim.prepareMovementForAction(state,actor,approach,roller,roundStats)
    if (actor.actionSlotsRemaining>0 && actor.srdTimeStop) sim.tryDodge(state,actor)
}
