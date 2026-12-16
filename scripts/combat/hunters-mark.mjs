import {effectSuppressed} from "../scene/space-guards.mjs"
import {magicFlags} from "./magic.mjs"
import {canSee} from "../srd/core.mjs"

// Track only active marks. Dropping a marked target is the trigger, even
// if that target is healed before the caster takes the next turn.
export function watchMark(state,target,mark) {
    const marks=state.huntersMarks ??= new Map()
    let owners=marks.get(target.id)
    if (!owners) marks.set(target.id,owners=new Set())
    mark.targetId=target.id
    mark.afterTurn=null
    owners.add(mark)
    return mark
}

export function forgetMark(state,mark) {
    const owners=state.huntersMarks?.get(mark.targetId)
    if (owners?.delete(mark) && !owners.size) state.huntersMarks.delete(mark.targetId)
}

export function markTarget(state,actor,target,range,holder=actor.concentration) {
    holder.mark=watchMark(state,target,{range})
}

export function clearExpert(state,actor){
    if(!actor.expertMark)return
    forgetMark(state,actor.expertMark.mark)
    delete actor.expertMark
}
export function expertTarget(actor,t){
    return actor.expertMark?.mark.targetId===t.id && actor.activeEffects.some(e=>e.kind==="hunters-mark" &&
        e.targetId===t.id && !effectSuppressed(actor,e,t) && e.tags.includes("expertMark") && e.remainingRounds>0)
}
function holder(actor){
    return actor.expertMark??actor.concentration
}

export function markDropped(state,target) {
    const owners=state.huntersMarks?.get(target.id)
    if (owners) for (const mark of owners) mark.afterTurn ??= state.srdTurn ?? 0
}

export function clearMark(state,caster) {
    const mark=caster.concentration?.mark
    if (!mark) return
    forgetMark(state,mark)
    delete caster.concentration.mark
}

function transferable(state,actor) {
    const mark=holder(actor)?.mark
    return mark?.afterTurn!=null && (state.srdTurn ?? 0)>mark.afterTurn &&
        actor.activeEffects.find(e=>e.kind==="hunters-mark" && e.targetId===mark.targetId &&
            (actor.expertMark?e.tags.includes("expertMark"):e.concentrationId===actor.concentration.id) && e.remainingRounds>0)
}

function targets(sim,state,actor,action) {
    const prior=holder(actor).mark.targetId
    return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" && t.id!==prior &&
        !t.dead && t.currentHP>0 && t.engaged!==false && sim.canTarget(state,actor,t,action) && canSee({sim,state},actor,t))
}

export function moveMarkChoice(sim,state,actor) {
    const effect=transferable(state,actor)
    if (actor.bonusSpent || !effect) return null
    const {id,mark}=holder(actor)
    const action={id:"transfer-"+id,transferMark:id,name:"Перенос метки охотника",type:"effect",
        actionSlot:"bonus",executable:true,targetMode:"enemy",targetCount:1,range:mark.range,
        tags:["mark"],consumesSpellSlot:false,...magicFlags(effect)}
    return sim.isActionAvailable(action,state.options,actor) && targets(sim,state,actor,action).length ? action : null
}

export function moveMark(sim,state,actor,action) {
    const effect=transferable(state,actor)
    if (!effect || holder(actor).id!==action.transferMark) return false
    const candidates=targets(sim,state,actor,action)
    const target=sim.preferredMarkTarget(state,actor,candidates,effect) ??
        candidates.sort((a,b)=>b.currentHP-a.currentHP)[0]
    if (!target) return false
    sim.consumeAction(actor,action)
    const source=holder(actor)
    forgetMark(state,source.mark)
    effect.targetId=target.id
    markTarget(state,actor,target,action.range,source)
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:target.id})
    sim.log(state,actor.name+" переносит метку охотника на "+target.name)
    return true
}
