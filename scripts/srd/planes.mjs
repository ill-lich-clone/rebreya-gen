import {canExitCage} from "./force-fields.mjs"
import { breakPlanarLinks,canHear,canSee,releaseGrips,releaseStomach,detach,durationOwner,effect,isolate,suspendFields,kind,nearby,save } from "./core.mjs"
import { syncControl } from "./domination.mjs"
import { checkBonds } from "./protection.mjs"

const outsiders=new Set(["celestial","elemental","fey","fiend"])
const outsider=t=>!!t.srd?.feySpirit || outsiders.has(kind(t))
export const dismissible=target=>outsider(target) || kind(target)==="undead"
export const foreign=(state,target)=>target.srd?.homePlane ?
    target.srd.homePlane!==(state.scene?.plane || "material") : !!target.srdCalledFromBeyond

export function wordTarget(ctx,target) {
    return (target.currentHP<=50 || wordExile(ctx,target)) &&
        canSee(ctx,ctx.actor,target) && canHear(ctx,target,ctx.actor,ctx.action.range)
}
export const wordExile=(ctx,target)=>outsider(target) && foreign(ctx.state,target)

export function leavePlane(ctx,target,reason=ctx.key) {
    target.srdIsolated=true
    target.srdBanished=true
    breakPlanarLinks(ctx,target)
    releaseStomach(ctx,target)
    suspendFields(ctx,target)
    target.engaged=false
    const {sim,state}=ctx
    state.bardRosterSize=undefined
    if (state.dominations?.size) syncControl(state)
    if (target.srdHold) releaseGrips(ctx,target)
    const held=effect(target,"grapple")
    if (held) detach(ctx,held)
    for (const entry of state.srdEffects ?? []) {
        if (durationOwner(entry)===target && Number.isFinite(entry.remaining))
            (target.srdDeferredTimers ??= new Set()).add(entry)
    }
    checkBonds({...ctx,actor:target})
    sim.emit(state,"dismiss",ctx.actor,{targetId:target.id,reason})
    sim.log(state,ctx.actor.name+" — "+target.name+" покидает план")
}

// Use only the caster's view. A living, local creature returns when
// concentration ends, even if we wait the full minute.
export function usefulExile(ctx,chosen,maintaining=false) {
    const {state,actor}=ctx
    if (chosen.some(t=>foreign(state,t) || !maintaining && t.concentration &&
        !t.conditionImmunities.includes("incapacitated"))) return true
    return state.combatants.some(t=>{
        if (t===actor || t.dead || t.excluded || t.engaged===false || t.team==="neutral" || chosen.includes(t)) return false
        const relevant=t.team===actor.team ? t.lifeState==="unstable" : t.currentHP>0 && !state.srdHarmless?.has(t)
        if (!relevant || !(canSee(ctx,actor,t) || maintaining && !t.srdIsolated && !t.hidden && actor.memory?.has(t.id))) return false
        if (t.team===actor.team && !state.options.useDeathSaves && (t.fellToZero || t.firstDropRound>0) &&
            t.firstDropRound<state.round) return ctx.sim.helpAvailable(ctx,t)
        return true
    })
}

export function reconsiderExile(ctx) {
    const {actor,state,sim}=ctx
    if (ctx.direction || ctx.confusion || actor.srdOrder || actor.srdTimeStop || !sim.canAct(actor)) return
    const chosen=[]
    for (const e of state.srdEffects) {
        if (e.actor===actor && e.key==="banishment" && e.concentrationId===actor.concentration.id && !e.removed)
            chosen.push(e.target)
    }
    if (!chosen.length || usefulExile(ctx,chosen,true)) return
    sim.endConcentration(state,actor,{reason:"временное изгнание больше не нужно"})
}

export function banish(ctx,entry) {
    if (entry.concentrationId && ctx.actor.concentration?.id===entry.concentrationId) ctx.actor.concentration.banishment=true
    const {target}=entry
    isolate(entry,ctx)
    checkBonds({...ctx,actor:target})
    if (!foreign(ctx.state,target)) return
    const returnHome=entry.onDetach
    const afterMinute=entry.remaining-10
    entry.onDetach=turn=>{
        if (entry.remaining<=afterMinute) leavePlane({...turn,actor:entry.actor},target,"banishment")
        else returnHome(turn)
    }
}

function breakable(ctx,target) {
    return (target.srdEffects??[]).filter(e=>dismissible(e.actor) &&
        (e.key==="possessed" || e.condition?.split(" ").some(c=>c==="charmed" || c==="frightened")) &&
        [target.team,e.team,e.original?.team].includes(ctx.actor.team))
}

export function dispelTargets(ctx,ignoreRange) {
    const {actor,action,state}=ctx
    if (effect(actor,"dispel-evil-and-good")?.follow!==action) return []
    const rescue=[],enemies=[]
    for (const target of state.combatants) {
        if (target.dead || target.srdIsolated || target.engaged===false || !ignoreRange && !nearby(ctx,actor,target,5)) continue
        if (breakable(ctx,target).length) rescue.push(target)
        else if (target.team!==actor.team && target.team!=="neutral" && dismissible(target) &&
            foreign(state,target) && canSee(ctx,actor,target)) enemies.push(target)
    }
    return rescue.concat(enemies)
}

export function enableDispel(entry) {
    const {actor,action}=entry
    const follow=new action.constructor({...action,id:action.id+"-end",actionSlot:"action",range:5,costs:[],uses:0,
        consumesSpellSlot:false,requiresSpellSlot:false,consumesResource:false,tags:["repeat",entry.key],
        srd:{...action.srd,follow:true,level:entry.level,vocal:false,metamagic:undefined}})
    entry.follow=follow
    actor.actions.push(follow)
}

export function spendDispel(ctx,target,spellHit) {
    const protection=effect(ctx.actor,ctx.key)
    if (protection?.follow!==ctx.action) return
    const conditions=breakable(ctx,target)
    detach(ctx,protection)
    if (conditions.length) {
        for (const entry of conditions) detach(ctx,entry)
    } else if (dismissible(target) && spellHit(ctx,target) && !save(ctx,target,"cha") && foreign(ctx.state,target)) {
        leavePlane(ctx,target)
    }
}

export function knownDestination(value) {
    const plane=typeof value?.plane==="string" && value.plane.trim().toLowerCase()
    const name=typeof value?.name==="string" && value.name.trim()
    return plane && name ? {plane,name} : null
}

export function destination(ctx) {
    const place=ctx.action.srd?.destination || ctx.actor.srd?.planarDestination
    if (place?.plane && place.name && place.plane!==(ctx.state.scene?.plane || "material")) return place
}

export function retreat(ctx) {
    const {actor,state}=ctx
    return actor.currentHP*4<=actor.maxHP && state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" &&
        t.engaged!==false && !t.dead && t.currentHP>0 && canSee(ctx,actor,t))
}

export function travelPlane(ctx,failed=false) {
    const {state,actor,sim}=ctx
    let place=destination(ctx)
    if (!place) return
    const group=[actor]
    if (failed) {
        const roll=ctx.roller.die(100)
        place={roll,plane:roll<=60 ? place.plane : null,name:null}
        // Freeze the area before the wearer becomes isolated.
        for (const t of state.combatants) {
            if (t!==actor && !t.srdIsolated && !t.excluded && t.position && sim.distance(state,actor,t)<=15) group.push(t)
        }
        for (const o of state.srdObjects ?? []) {
            if (sim.distance(state,actor,o)<=15) {
                o.srdBanished=true
                suspendFields(ctx,o)
            }
        }
    } else if (!actor.srd?.handsFull && !actor.srdHold) {
        for (const ally of state.combatants) {
            if (group.length===9) break
            if (ally!==actor && ally.team===actor.team && ally.engaged!==false && sim.canAct(ally) &&
                nearby(ctx,actor,ally,5) && !ally.srdHold && !ally.srd?.handsFull) group.push(ally)
        }
    }
    const leaving=group.filter(t=>canExitCage(ctx,t))
    if (!leaving.length) return
    sim.emit(state,"planarTravel",actor,{...place,failed,targetIds:leaving.map(t=>t.id)})
    for (const traveler of leaving) {
        traveler.srdDeparture={...place}
        leavePlane(ctx,traveler)
    }
}
