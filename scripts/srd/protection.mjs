import { antimagicAt } from "../scene/space-guards.mjs"
import { freeHand } from "./objects.mjs"
import { active, canSee, detach, effect, isWeapon, knows, mod, takeReaction, canReact } from "./core.mjs"
import { deflect } from "./monk.mjs"

const abilities=["str","dex","con","int","wis","cha"]

// An attack may be one entry in a mixed multiattack. Only the ability on
// the actual strike (or its parent, if unspecified) governs enfeeblement.
export function usesStrength(action,part) {
    if (!isWeapon(action) && !isWeapon(part)) return false
    const tags=part?.tags?.some(t=>abilities.includes(t)) ? part.tags : action.tags
    return tags?.includes("str")
}

export function mitigate(ctx,{target,action,attackPart,parts,damage}) {
    let multiplier=1,reduction=0
    if (effect(ctx.actor,"ray-of-enfeeblement") && usesStrength(action,attackPart)) multiplier=.5
    if (!canReact(target) || !active(ctx,target)) return {multiplier,reduction}
    const monk=knows(target,"deflect-attacks")
    const gloves=target.srd?.wards?.snaring
    const attack=attackPart?.tags?.length ? attackPart : action
    if ((monk || gloves) && isWeapon(attack) && !attack.tags.includes("spell") && !action?.tags?.includes("spell") &&
        (attack.tags.includes("ranged") || attack.tags.includes("rwak"))) {
        const amount=damage ?? parts.reduce((n,p)=>n+p.amount,0)
        if (amount<=0) return {multiplier,reduction}
        if (monk) {
            const projectile=attack===action || attack.damageParts?.length ? attack : {...action,...attack}
            reduction=amount-deflect(ctx,target,projectile,amount)
            return {multiplier,reduction}
        }
        if (freeHand(target) && !antimagicAt(ctx.state,target)) {
            takeReaction(target)
            reduction=Math.min(amount,Math.max(0,ctx.roller.die(10)+mod(target,"dex")))
            return {multiplier,reduction}
        }
    }
    if (knows(target,"uncanny-dodge") && canSee(ctx,target,ctx.actor) &&
        (damage>0 || parts?.some(p=>p.amount>0))) {
        takeReaction(target)
        multiplier*=.5
    }
    return {multiplier,reduction}
}

export function linkBond(ctx,entry) {
    const {actor,target}=entry
    // Recasting *on* a bonded caster also ends their outgoing links.
    for (const prior of target.srdBonds ?? []) detach(ctx,prior)
    const links=actor.srdBonds ??= new Set()
    links.add(entry)
    entry.onDetach=()=>links.delete(entry)
}

export function checkBonds(ctx) {
    const {actor,state,sim}=ctx
    const expired=e=>e.actor.dead || !e.actor.currentHP || e.actor.srdIsolated || e.target.srdIsolated ||
        sim.distance(state,e.actor,e.target)>60
    for (const entry of actor.srdBonds ?? []) if (expired(entry)) detach(ctx,entry)
    const incoming=effect(actor,"warding-bond")
    if (incoming && expired(incoming)) detach(ctx,incoming)
}

export function shareDamage(ctx,bond,action,value,parts) {
    const {sim,state,actor,roundStats,roller}=ctx
    const caster=bond.actor
    if (caster.dead || !caster.currentHP || action.id==="warding-bond" || action.bondShared) return
    // The recipient has already saved, reduced the hit and applied resistance.
    // Use the resulting types and amounts, capped by any further damage limit.
    let left=value
    const transfer=[]
    for (const part of parts ?? []) {
        const amount=Math.min(left,part.adjusted)
        if (amount>0) transfer.push({type:part.type,amount,magical:true})
        left-=amount
        if (left<=0) break
    }
    if (left>0) transfer.push({type:action.damageType,amount:left,magical:true})
    const result=sim.finalizeRolledTypedDamage(state,caster,transfer)
    const link={name:bond.action.name,id:"warding-bond",transferred:action.transferred,environmental:action.environmental,damageType:transfer.length===1?transfer[0].type:""}
    if (result.total) sim.applyDamage(state,actor,caster,link,result.total,roundStats,{adjusted:true,roller,parts:result.adjustedParts})
}

// Split the already mitigated hit once. Carry each damage type to its
// recipient so the held creature can apply its own resistances as usual.
export function transferHalf(ctx,hit,value,recipient,name) {
    const {actor,sim,state,roller,roundStats}=ctx
    const {action,parts}=hit
    if (!name || value<=0 || action.transferred || !recipient || recipient.dead) return value
    const transfer=[],retained=[]
    let used=0
    for (const part of parts ?? []) {
        const before=Math.ceil(used/2)
        const share=Math.min(value-used,part.adjusted)
        used+=share
        const amount=Math.ceil(used/2)-before
        if (amount>0) transfer.push({type:part.type,amount,magical:part.magical,material:part.material})
        retained.push({...part,adjusted:share-amount})
    }
    if (parts?.length) hit.parts=retained
    hit.sent=Math.ceil(value/2)
    const rest=hit.sent-Math.ceil(used/2)
    if (rest>0) transfer.push({type:action.damageType,amount:rest,magical:action.tags?.includes("spell")})
    const result=sim.finalizeRolledTypedDamage(state,recipient,transfer)
    const link={name,transferred:true,bondShared:action.id==="warding-bond",
        environmental:action.environmental,damageType:transfer.length===1?transfer[0].type:""}
    if (result.total) sim.applyDamage(state,actor,recipient,link,result.total,roundStats,
        {adjusted:true,roller,parts:result.adjustedParts})
    return Math.floor(value/2)
}
