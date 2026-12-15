import {resistsCondition} from "../origins/fear.mjs"
import {applyCondition,attach,canSee,nearby,protectedFromControl,save,srdCanTarget} from "./core.mjs"

const key="frightful-presence"

function aware(ctx,observer,other) {
    if (other.hidden) return false
    const world=ctx.state.world
    return !world || observer.memory?.has(other.id) ||
        (world.canSense?.(observer,other) ?? canSee(ctx,observer,other))
}

export function presenceTargets(ctx) {
    const {actor,state,action}=ctx
    if (actor.hidden || actor.srdUncontrolled || actor.srdIsolated || actor.engaged===false) return []
    const immune=state.srdPresenceImmunity?.get(actor)
    return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
        !t.dead && !t.excluded && t.currentHP>0 && !t.hidden && !t.srdUncontrolled &&
        !(immune?.get(t)>state.round) && !resistsCondition(actor,t,"frightened") &&
        !t.srdEffects?.some(e=>e.key===key && e.actor===actor) &&
        srdCanTarget(actor,t,action) && !protectedFromControl(ctx,t,"frightened") &&
        nearby(ctx,actor,t,action.range) && aware(ctx,actor,t) && aware(ctx,t,actor))
}

export function presenceScore(ctx,targets) {
    const {actor,action,state,sim}=ctx
    if (!targets.length) return 0
    const multi=actor.actions.find(a=>a.srd?.presenceId===action.id)
    if (multi && sim.isActionAvailable(multi,state.options,actor) && sim.canActionAffectAnyTarget(state,actor,multi)) return 0
    return Math.min(targets.length,3)*10
}

function grantImmunity({state},{actor,target}) {
    const all=state.srdPresenceImmunity??=new Map()
    if (!all.has(actor)) all.set(actor,new Map())
    all.get(actor).set(target,state.round+14400)
}

export function frighten(ctx,targets) {
    const {action,actor}=ctx
    for(const target of targets) {
        if (save(ctx,target,"wis",action.saveDC,{action})) grantImmunity(ctx,{actor,target})
        else if (applyCondition(ctx,target,"frightened")) {
            attach(ctx,target,{expireOnTarget:true,onDetach:grantImmunity})
        }
    }
}

// The sequence has already been paid. The same power used alone goes
// through the regular action/price path.
export function beforeMultiattack(ctx,sequence) {
    const {actor,sim,state}=ctx
    const action=actor.actions.find(a=>a.id===sequence.srd.presenceId && a.srd?.key===key)
    if (!action || action.srd.presenceFor!==sequence.sourceId || action.costs.length ||
        !sim.isActionAvailable(action,state.options,actor,false,true)) return
    const next={...ctx,action,key}
    const targets=presenceTargets(next)
    if (!targets.length) return
    actor.actionUses[action.name]=(actor.actionUses[action.name] ?? 0)+1
    sim.log(state,actor.name+" — "+action.name)
    sim.emit(state,"action",actor,{action:action.name,targetId:targets[0].id})
    frighten(next,targets)
}
