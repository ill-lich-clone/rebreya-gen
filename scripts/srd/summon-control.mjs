import {clearSuppression,updateSummons} from "./summon-fields.mjs"
import {active,attach,canHear,canSpeakCommand,detach,has,keyOf} from "./core.mjs"
import {ethereal} from "../scene/space-guards.mjs"

const unruly=new Set(["conjure-elemental","conjure-fey"])
const mentalRange=new Map([["animate-dead",60],["animate-objects",500],["staff-of-the-python",60]])
const bonusOrder=key=>key==="animate-dead" || key==="animate-objects"

export function linkFollower(entry) {
    const {actor,target}=entry
    target.srdCommand=entry
    ;(actor.srdFollowers??=new Set()).add(entry)
    if (entry.shared) (actor.srdCompanions??=new Set()).add(entry)
}

export function unlink(entry) {
    if (entry.shared) entry.actor.srdCompanions?.delete(entry)
    entry.actor.srdFollowers?.delete(entry)
    if(entry.target.srdCommand===entry) delete entry.target.srdCommand
}

export function loseControl(ctx,entry) {
    const {target,actor}=entry
    unlink(entry)
    if (entry.concentrationId && actor.concentration?.id===entry.concentrationId) actor.concentration=null
    entry.concentrationId=null
    entry.expireOnTarget=true
    if (target.srdSuppressed && Number.isFinite(entry.remaining)) (target.srdDeferredTimers??=new Set()).add(entry)
    target.beforeLoss={team:entry.ownerTeam,turns:target.turns,damageDealt:target.damageDealt,
        damageTaken:target.damageTaken,healingDone:target.healingDone}
    target.srdUncontrolled=true
    const hostile=entry.ownerTeam==="party"?"enemy":"party"
    if (target.srdOrder) target.srdOrder.team=hostile
    else target.team=hostile
    ctx.sim.emit(ctx.state,"hostile",target,{sourceId:actor.id,team:hostile})
}

// One standing order per spell group. Check hearing per creature, but pay
// for the bonus action only once, and only if someone received the order.
export function orderFollowers(ctx,{deferCompanions=false,companionsOnly=false}={}) {
    const {actor,state,sim}=ctx
    if (!actor.srdFollowers?.size || !active(ctx,actor) || actor.srdOrder || actor.srdIsolated || actor.srdFrozen) return
    let paid, count=0
    for(const entry of companionsOnly ? actor.srdCompanions : actor.srdFollowers) {
        if ((entry.natural || entry.servant) && deferCompanions) continue
        const {target,key}=entry
        if(entry.ordered || entry.defendOnly || entry.removed || entry.ownerTeam!==actor.team || target.team!==actor.team ||
            target.dead || target.engaged===false || target.srdIsolated || target.srdOrder || has(target,"unconscious")) continue
        const range=entry.mental ? Infinity : mentalRange.get(key)
        if (range!=null) {
            if(ethereal(actor)!==ethereal(target) || sim.distance(state,actor,target)>range) continue
        } else if (!canSpeakCommand(actor) || !canHear(ctx,target,actor,120)) continue
        if (entry.natural || entry.servant || bonusOrder(key) && paid!==key) {
            if (actor.bonusSpent || actor.srdSlowed && actor.turnActionSpent) continue
            actor.bonusSpent=true
            if (actor.srdSlowed) {
                actor.actionSlotsRemaining=0
                actor.turnActionSpent=true
            }
            paid=key
        }
        entry.ordered=true
        ++count
    }
    if (count) sim.emit(state,"summonOrder",actor,{count,bonus:!!paid})
}

function vanished(ctx,entry) {
    const {target}=entry
    unlink(entry)
    clearSuppression(ctx.state,target)
    target.excluded=true
    ctx.state.srdHags?.delete(target)
    if (target.concentration) ctx.sim.endConcentration(ctx.state,target,{reason:"summon ended"})
    for (const other of ctx.state.srdEffects) {
        // A released elemental now expires on its own turn. Removing its
        // former master must not also dismiss it or reset its timer.
        if (other.actor===target && (other.persistentObject || other.summon && other.target.srdUncontrolled)) continue
        if (other.actor===target || other.target===target) detach(ctx,other)
    }
    target.activeEffects=[]
    target.conditions=[]
    target.engaged=false
    target.currentHP=0
    target.dead=true
    target.lifeState="dead"
    entry.onReturn?.(ctx,entry)
    if (ctx.state.srdWaitingSpace?.size) updateSummons(ctx,target)
}

export function bindGroup(ctx,members,options) {
    const key=ctx.key ?? keyOf(ctx.action)
    const {actor}=ctx
    for (const target of members) {
        const extra=typeof options==="function"?options(target):options
        const entry=attach(ctx,target,{key,summon:true,ordered:false,ownerTeam:actor.team,
            onConcentrationEnd:unruly.has(key)?loseControl:undefined,onDetach:vanished,...extra})
        if (entry.hostile) {
            target.srdNemesis=actor
            loseControl(ctx,entry)
        } else linkFollower(entry)
    }
    if(!options?.servant)orderFollowers(ctx)
}

// Keep real initiative for bodies restored later. New companions use the
// owner's score, no d20. An abandoned animal still has its own slot.
export function companionTurns(sim,state,actor,roller,roundStats) {
    if (actor.engaged===false) return
    orderFollowers({sim,state,actor},{companionsOnly:true})
    for (const {target:t,removed} of actor.srdCompanions) {
        if (sim.getWinner(state)) break
        if (removed || t.dead || t.srdSharedRound===state.round) continue
        t.srdSharedRound=state.round
        const command=t.srdCommand
        if(command?.servant && !actor.dead && !sim.canAct(actor))command.ordered=true
        sim.playTurn(state,t,roller,roundStats)
        if(command?.servant)command.ordered=false
    }
}

export function naturalDefense(sim,state,t,roller,roundStats) {
    // Without a general order a bag animal will fight a creature already
    // threatening it, but does not choose a remote enemy to pursue.
    const danger=state.combatants.some(e=>e.team!==t.team && e.team!=="neutral" && e.engaged!==false &&
        !e.dead && e.currentHP>0 && sim.distance(state,t,e)<=5 && state.world?.lineOfEffect(t,e)!==false)
    if (!danger) return false
    const attack=t.actions.find(a=>a.type==="attack" && a.actionSlot==="action" &&
        sim.isActionAvailable(a,state.options,t) && sim.canActionAffectAnyTarget(state,t,a))
    return !!attack && sim.resolveTurnAction(state,t,attack,roller,roundStats)
}
