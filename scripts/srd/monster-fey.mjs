import {resistsCondition} from "../origins/fear.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {applyCondition,attach,canSee,detach,effect,has,kind,nearby,protectedFromControl,save,srdCanTarget} from "./core.mjs"

const horror="horrific-appearance"
const immune=(state,actor,target)=>actor.srdFeyImmunity?.get(target)>state.round
const protect=(state,actor,target)=>(actor.srdFeyImmunity??=new Map()).set(target,state.round+14400)
const separated=(a,b)=>!!a.srdBanished!==!!b.srdBanished || ethereal(a)!==ethereal(b) ||
    !!effect(a,"demiplane")!==!!effect(b,"demiplane")

export function gazeTarget(ctx,target) {
    const {actor,action,state}=ctx
    if (!target.currentHP || !canSee(ctx,actor,target) || !canSee(ctx,target,actor)) return false
    if (action.srd.key==="death-glare") return has(target,"frightened")
    const type=kind(target)
    if (type!=="humanoid" && type!=="beast" || immune(state,actor,target) || separated(actor,target) ||
        target.srdFeyCharm || protectedFromControl(ctx,target,"charmed")) return false
    let count=0
    for (const e of actor.srdCharmed ?? []) if (e.kind===type) ++count
    return count<(type==="beast" ? 3 : 1)
}

function resisted(ctx,target) {
    const {state,actor,action}=ctx
    if (!save(ctx,target,action.saveAbility,action.saveDC,{action})) return false
    protect(state,actor,target)
    return true
}

function maintain(ctx,phase,entry) {
    const {actor,target}=entry
    if (ctx.actor!==actor && ctx.actor!==target) return
    if (actor.dead || target.dead || actor.excluded || target.excluded || separated(actor,target)) detach(ctx,entry)
}

export function freeCharm(ctx) {
    for (const entry of ctx.actor.srdCharmed ?? []) if (entry.follow===ctx.action) return entry
}

export function castGaze(ctx,target) {
    const {action,actor,key,sim}=ctx
    if (key==="fey-charm-release") return detach(ctx,freeCharm(ctx))
    if (key==="death-glare") {
        if (save(ctx,target,action.saveAbility,action.saveDC,{action})) return
        const ward=effect(target,"death-ward")
        if (ward) return detach(ctx,ward)
        return sim.reduceToZero(ctx,target)
    }
    if (resisted(ctx,target) || !applyCondition(ctx,target,"charmed")) return
    const follow=new action.constructor({id:action.id+"-release-"+target.id,
        name:"Прекратить очарование ("+target.name+")",type:"srd",range:0,tags:["feature"],
        actionSlot:"bonus",srd:{key:"fey-charm-release"}})
    const entry=attach(ctx,target,{follow,roller:ctx.roller,kind:kind(target),onPhase:maintain,onDetach(c,e) {
        actor.srdCharmed.delete(e)
        if (target.srdFeyCharm===e) delete target.srdFeyCharm
    }})
    ;(actor.srdCharmed??=new Set()).add(entry)
    actor.actions.push(follow)
    target.srdFeyCharm=entry
}

export function feyHarm(ctx,target,damage=false) {
    const entry=target.srdFeyCharm
    if (!entry || entry.removed || target.dead) return
    if (entry.onHarm) return entry.onHarm(ctx,entry,damage)
    if (ctx.environmental || ctx.actor.team!==entry.actor.team) return
    const next={...ctx,actor:entry.actor,action:entry.action,castSaves:undefined,
        roller:ctx.roller ?? ctx.state.turn?.roller ?? ctx.state.roller ?? entry.roller}
    if (resisted(next,target)) detach(ctx,entry)
}

export function feyDrop(ctx) {
    const {actor,state}=ctx
    if (!actor.dead) return
    state.srdHags?.delete(actor)
    if (actor.srdFeyCharm) detach(ctx,actor.srdFeyCharm)
    if (actor.srdCharmed) for (const e of actor.srdCharmed) detach(ctx,e)
}

function repeatHorror(ctx,phase,entry) {
    if (phase!=="end" || ctx.actor!==entry.target || entry.removed) return
    const {actor,action,target}=entry
    const disadvantage=!actor.dead && !actor.excluded && canSee(ctx,target,actor)
    if (save({...ctx,actor,action},target,action.saveAbility,action.saveDC,{action,disadvantage})) detach(ctx,entry)
}

function endHorror(ctx,entry) {
    protect(ctx.state,entry.actor,entry.target)
}

export function seeHags(ctx) {
    const {state,actor:target}=ctx
    target.srdAverted?.clear()
    if (!target.currentHP || target.dead || target.excluded || kind(target)!=="humanoid") return
    for (const actor of state.srdHags ?? []) {
        const action=actor.srd?.monster?.horror
        if (!action || actor===target || actor.excluded || actor.dead || actor.engaged===false ||
            immune(state,actor,target) || !canSee(ctx,target,actor) || !srdCanTarget(actor,target,action)) continue
        const aware=target.srdSeenHags?.has(actor)
        ;(target.srdSeenHags??=new Set()).add(actor)
        if (!nearby(ctx,target,actor,action.range) || resistsCondition(actor,target,"frightened") ||
            target.srdEffects?.some(e=>e.key===horror && e.actor===actor)) continue
        const next={...ctx,actor,action}
        if (protectedFromControl(next,target,"frightened")) continue
        const avert=target.srd?.avertGaze ?? (aware || actor.team===target.team)
        const sudden=!aware && (actor.summonedById || actor.srdSuddenReveal)
        if (avert && !has(target,"surprised") && !sudden && ctx.sim.canAct(target)) {
            ;(target.srdAverted??=new Set()).add(actor)
            ctx.sim.log(state,target.name+" отводит взгляд от "+actor.name)
            continue
        }
        if (resisted(next,target) || !applyCondition(next,target,"frightened")) continue
        attach(next,target,{onPhase:repeatHorror,onDetach:endHorror,expireOnTarget:true,createdTurn:state.srdTurn-1})
    }
}
