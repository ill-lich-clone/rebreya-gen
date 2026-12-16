import {effectSuppressed,inAntimagic} from "../scene/space-guards.mjs"
import {magicalSource} from "../combat/magic.mjs"

// Rebuild from the current body's unmodified movement only when a relevant
// effect changes. A previous spell's speed must never become the new base.
// Сдержанный may halve speed or remove a fixed number of feet. BETA
// applies only the strongest instance, separately for each movement mode.
const hindered=new Set(["hinder","origin-chill","hex-hampered","ammo-frost","stone-hinder","blade-hampered"])
const changes=new Set(["conscious-dying","origin-hampered","origin-tendon","origin-frost-slow","origin-vortex-slow","origin-renounce","slow","slowing-breath","stone-golem-slow","ray-of-frost","longstrider","fly","earthbind","irresistible-dance",
    "freedom-of-movement","climbing","boots-of-speed","wings-of-flying","spider-climb","gaseous-form","dragon-wings","alter-self"])
// Older simulations store only the slow flag. Monster slow shares action
// restrictions with the spell but has no AC penalty or casting delay.
export const spellSlow=t=>t.srdSlowed && (!!t.awakeAtZero || !t.srdEffects?.some(e=>(e.key==="slowing-breath" || e.key==="stone-golem-slow") && !effectSuppressed(t,e)) ||
    t.srdEffects.some(e=>e.key==="slow" && !effectSuppressed(t,e)))
export const changesMovement=entry=>entry.form || entry.flight || entry.speedChange || changes.has(entry.key)

export function resetMovement(actor) {
    const base=actor.srdMovementBase
    if (!base) return
    Object.assign(actor,base)
    delete actor.srdMovementBase
}

export function refreshMovement(actor) {
    const keys=new Set()
    let bonus=0,penalty=0
    for (const e of actor.srdEffects ?? []) {
        if (effectSuppressed(actor,e)) continue
        if(changes.has(e.key) || e.speedChange || e.flight)keys.add(e.key)
        if(e.speedChange){
            if(hindered.has(e.key))penalty=Math.max(penalty,-e.speedChange)
            else bonus+=e.speedChange
        }
    }
    const wards=actor.srdMobilityBlocked ? null : actor.srd?.wards
    const shoes=wards?.spiderShoes
    if (!shoes && !wards?.wingedBoots && !keys.size && !actor.srdSuspended?.size && !actor.srd?.wards?.mantaUp) return resetMovement(actor)
    const base=actor.srdMovementBase ??= {speed:actor.speed,movement:actor.movement,flying:actor.flying}
    const gas=keys.has("gaseous-form")
    const fast=!gas && wards?.["boots-of-speed"] && keys.has("boots-of-speed")
    const bat=keys.has("origin-bat")
    const modes=gas ? {walk:0,fly:10} : bat ? {...base.movement,walk:5,fly:30} : {...base.movement}
    if(!gas)for(const e of actor.srdEffects??[])if(e.flight && !effectSuppressed(actor,e))modes.fly=Math.max(modes.fly||0,e.flight)
    if (!gas && wards?.["wings-of-flying"] && keys.has("wings-of-flying")) modes.fly=Math.max(60,modes.fly || 0)
    if (!gas && keys.has("dragon-wings") && actor.srd?.features?.["dragon-wings"]) modes.fly=Math.max(base.speed,modes.fly || 0)
    if (!gas && keys.has("fly")) {
        const walking=actor.srdEffects.find(e=>e.key==="fly" && !effectSuppressed(actor,e))?.flyWalking
        modes.fly=Math.max(walking ? modes.walk ?? base.speed : 60,modes.fly || 0)
    }
    if (!gas && keys.has("alter-self") && actor.srdEffects.some(e=>e.aquatic && !effectSuppressed(actor,e))) modes.swim=Math.max(modes.swim || 0,modes.walk)
    if (!gas && wards?.mantaUp) modes.swim=Math.max(modes.swim || 0,60)
    const free=wards?.freeAction || keys.has("freedom-of-movement")
    const delta=bonus+(keys.has("longstrider") ? 10 : 0) - (!free && keys.has("ray-of-frost") ? 10 : 0)
    const half=keys.has("origin-hampered") || keys.has("origin-tendon") || keys.has("origin-renounce")
    const divisor=keys.has("conscious-dying") || keys.has("origin-frost-slow") || keys.has("origin-vortex-slow") || keys.has("slowing-breath") || !free && (keys.has("slow") || keys.has("stone-golem-slow")) ? 2 : 1
    const stopped=(!free && keys.has("irresistible-dance")) || (actor.srdSuspended?.size &&
        (!free || [...actor.srdSuspended].some(e=>e.key!=="control-water")))
    const adjust=(speed,multiplier=1)=>{
        if(!speed || stopped)return 0
        const value=speed+delta
        const reduced=half?Math.min(value/2,value-penalty):value-penalty
        return Math.max(0,Math.floor(reduced*multiplier/divisor))
    }
    actor.speed=adjust(gas ? 10 : Math.max(bat?5:base.speed,modes.fly || 0))
    for (const key of ["walk","fly","climb","swim"]) if (key in modes) modes[key]=adjust(modes[key])
    if (!gas) {
        if (fast) modes.walk=adjust(base.movement.walk,2)
        if (shoes || keys.has("spider-climb") || !actor.srdMobilityBlocked && keys.has("climbing"))
            modes.climb=Math.max(modes.climb || 0,modes.walk)
        if (wards?.wingedBoots) modes.fly=Math.max(modes.fly || 0,modes.walk)
        if (fast || wards?.wingedBoots) actor.speed=Math.max(actor.speed,modes.fly || 0,modes.walk)
    }
    if (!free && keys.has("earthbind")) {
        modes.fly=0
        actor.speed=Math.max(modes.walk || 0,modes.swim || 0,modes.climb || 0)
    }
    actor.movement=modes
    actor.flying=gas || base.flying
}

export const spiderGrip=actor=>!!actor.srd?.origins?.rules?.["spider-grip"] &&
    !actor.srdEffects?.some(e=>e.form && !e.removed)
export const spiderShoes=actor=>!!actor.srd?.wards?.spiderShoes && !actor.srdMobilityBlocked

export function suspendMovement(target,entry,enable) {
    if (enable && target.srdSuspended?.has(entry)) return
    if (enable) (target.srdSuspended ??= new Set()).add(entry)
    else if (!target.srdSuspended?.delete(entry)) return
    if (!target.srdSuspended.size) delete target.srdSuspended
    refreshMovement(target)
}

export const magicalCondition=action=>action?.conditionPayload?.magical===true || magicalSource(action)
export const restrictsMovement=id=>id==="restrained" || id==="paralyzed"
// The ring only shares the magical protection. Free escapes and swimming
// are separate benefits of the spell.
export const freeMovement=t=>t.srd?.wards?.freeAction && !inAntimagic(t) ||
    t.srdEffects?.some(e=>e.key==="freedom-of-movement" && !e.removed && !effectSuppressed(t,e))
export const freedomApplies=(target,id,action)=>restrictsMovement(id) && magicalCondition(action) && freeMovement(target)

export function freeFromRestraints(ctx,detach) {
    const {actor}=ctx
    for (const condition of actor.conditions) {
        if (condition.magical || !["grappled","restrained"].includes(condition.id) ||
            !actor.conditions.includes(condition)) continue
        const left=actor.speed+(actor.movementBonusFeet || 0)-(actor.movementSpent || 0)
        if (left<5) return
        const entry=actor.srdEffects?.find(e=>e.actorId===condition.sourceCombatantId &&
            e.action.id===condition.sourceActionId && e.condition?.split(" ").includes(condition.id))
        if (entry?.key==="grappler" && entry.actor===actor && actor.srdHold) {
            detach(ctx,actor.srdHold)
        } else if (entry) detach(ctx,entry)
        else actor.conditions=actor.conditions.filter(c=>c!==condition)
        actor.movementSpent=(actor.movementSpent || 0)+5
    }
}

export function strideTurn(actor,phase){
    if(phase==="end"){
        if(!actor.monkStride)return false
        delete actor.monkStride
        return !!actor.srdClimbing
    }
    const srd=actor.srd
    if((srd?.origins?.rules["monk-movement"] ||
        srd?.classes?.monk>=9 && srd.features?.["unarmored-movement"]) &&
        !srd.armored && !srd.carriesShield && !srd.shieldBonus && !srd.origins?.armor)actor.monkStride=true
    return false
}
