import { attach, detach, suppressed } from "./core.mjs"
import { srdRule } from "./rules.mjs"

export function syncControl(state) {
    if (!state.dominations?.size) return
    for (const link of state.dominations) {
        const {actor,target,team}=link
        const paused=actor.srdIsolated || target.srdIsolated || suppressed(target,"charmed")
        target.team=paused ? team : actor.team
        target.srdOrder=paused ? null : link
        target.srdReactionLeader=!paused && link.precise ? actor : null
    }
}

export function dominate(ctx,entry) {
    const {actor,target,action}=entry
    entry.team=target.team
    ;(ctx.state.dominations ??= new Set()).add(entry)
    entry.follow=new action.constructor({id:entry.id+"-direct",name:action.name+" · Полный контроль",
        sourceId:action.sourceId,sourceName:action.name,img:action.img,type:"srd",actionSlot:"action",
        tags:["feature","precise-control"],range:0,srd:{key:"precise-control",link:entry.id}})
    actor.actions.push(entry.follow)
    entry.onDetach=next=>{
        if (entry.precise) detach(next,entry.precise)
        delete target.srdOrder
        delete target.srdReactionLeader
    }
    syncControl(ctx.state)
}

export function directLink({actor,action,state}) {
    for (const link of state.dominations ?? []) {
        if (link.actor===actor && link.id===action.srd.link && link.target.srdOrder===link &&
            !link.precise && !actor.srdIsolated && !link.target.srdIsolated && !link.target.dead) return link
    }
}

const rare=a=>a.uses>0 || a.recharge>0 || a.costs?.length || a.consumesSpellSlot || a.consumesResource
const offense=a=>a.type==="attack" || a.type==="damage" || a.type==="save" ||
    (a.type==="srd" && ["save","attack","missiles","condition","power"].includes(srdRule(a.srd?.key)?.family))

function choices({sim,state},target,precise) {
    return target.actions.filter(a=>a.actionSlot==="action" && offense(a) && (precise || !rare(a)) &&
        sim.isActionAvailable(a,state.options,target))
}

export function worthDirecting(ctx) {
    const link=directLink(ctx)
    return !!link && choices(ctx,link.target,true).some(a=>rare(a) && ctx.sim.canActionAffectAnyTarget(ctx.state,link.target,a))
}

export function directControl(ctx) {
    const link=directLink(ctx)
    if (!link) return
    const {actor,target}=link
    const legal=choices(ctx,target,true).filter(a=>ctx.sim.canActionAffectAnyTarget(ctx.state,target,a))
    const selected=legal.length && ctx.sim.chooseAction(ctx.state,target,{immediate:legal})
    link.precise=attach(ctx,target,{key:"precise-control",remaining:1,expireEnd:true,
        selected:selected?.id,concentrationId:link.concentrationId,
        onDetach(){
            delete link.precise
            delete target.srdReactionLeader
        }})
    target.srdReactionLeader=actor
}

// An ordinary order never spends a limited resource on the creature's behalf.
// A precise order is paid on the controller's turn and rechecked on execution.
export function orderedTurn(ctx) {
    const {sim,state,actor,roller,roundStats}=ctx
    const link=actor.srdOrder
    if (!link || link.removed || link.actor.srdIsolated || link.actor.dead) return false
    const actions=choices(ctx,actor,!!link.precise)
    const chosen=link.precise ? actions.find(a=>a.id===link.precise.selected) :
        actions.length && sim.chooseAction(state,actor,{immediate:actions})
    if (!chosen) {
        sim.tryDodge(state,actor)
        return true
    }
    if (!sim.canActionAffectAnyTarget(state,actor,chosen))
        sim.prepareMovementForAction(state,actor,chosen,roller,roundStats)
    if (actor.srdOrder!==link || !sim.canAct(actor) || sim.getWinner(state) || !actor.actionSlotsRemaining) return true
    if (sim.canActionAffectAnyTarget(state,actor,chosen) && sim.isActionAvailable(chosen,state.options,actor))
        sim.resolveTurnAction(state,actor,chosen,roller,roundStats)
    else sim.tryDodge(state,actor)
    return true
}
