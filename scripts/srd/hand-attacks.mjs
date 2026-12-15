import {overlaps} from "./elemental-body.mjs"
import {canSee,detach} from "./core.mjs"
import {validWeapon,strikeObject} from "./structures.mjs"
import {ethereal} from "../scene/space-guards.mjs"

function reach(ctx,entry) {
    const {state,sim,actor}=ctx
    const hand=entry.hand
    if (entry.removed || entry.suppressed || !hand?.hp || ethereal(actor)!==ethereal(hand) || !canSee(ctx,actor,hand)) return
    const cover=state.world?.cover(actor,hand) ?? 0
    if (!Number.isFinite(cover)) return
    return {id:hand.id,position:hand.position,cover,distance:sim.distance(state,actor,hand)}
}

function canHit(ctx,entry,action,impact) {
    if (action.srd?.bloodiedDice) return overlaps(ctx.state,ctx.actor,entry.hand)
    return impact.distance<=(action.range ?? 5)
}

function hit(ctx,entry,action,impact) {
    const {sim,state,actor}=ctx,{hand}=entry
    return strikeObject(ctx,action,impact,hand,parts=>{
        let total=0
        for (const p of parts) if (p.type!=="poison" && p.type!=="psychic") total+=Math.max(0,p.amount)
        hand.hp=Math.max(0,hand.hp-total)
        sim.emit(state,"objectDamage",actor,{id:entry.id,key:entry.key,hp:hand.hp,total,name:hand.name})
        sim.log(state,actor.name+" — "+action.name+" → "+hand.name+" −"+total+" ("+hand.hp+"/"+hand.maxHP+")")
        if (!hand.hp) detach(ctx,entry)
    })
}

export function attackHand(ctx,{entry,action}) {
    const {state,actor,sim}=ctx
    if (!state.srdHands?.has(entry) || !actor.actionSlotsRemaining || !sim.canAct(actor) || !validWeapon(ctx,action)) return false
    const impact=reach(ctx,entry)
    if (!impact || !canHit(ctx,entry,action,impact)) return false
    return hit(ctx,entry,action,impact)
}

export function breakHand(ctx,alternative) {
    const {state,actor,sim}=ctx
    if (!state.srdHands?.size || !actor.actionSlotsRemaining || !sim.canAct(actor)) return false
    // Leave ordinary movement and attacks to the main turn. Interrupt
    // only to free an ally in one hit; reassess after a blocked route.
    let best
    for (const entry of state.srdHands) {
        if (entry.actor.team===actor.team || entry.actor.engaged===false) continue
        const holdsAlly=entry.grip?.target.team===actor.team
        const blocks=entry.guard===actor
        if (!holdsAlly && (!blocks || alternative)) continue
        const impact=reach(ctx,entry)
        if (!impact) continue
        for (const action of actor.actions) {
            if (!canHit(ctx,entry,action,impact) || !validWeapon(ctx,action)) continue
            if (["poison","psychic"].includes(action.damageType)) continue
            const power=action.averageDamage || 1
            if (alternative && entry.hand.hp>power) continue
            const value=power*Math.max(1,Math.min(19,1+(action.attackBonus??0)-impact.cover))
            if (!best || best.value<value) best={value,entry,action,impact}
        }
    }
    return !!best && hit(ctx,best.entry,best.action,best.impact)
}
