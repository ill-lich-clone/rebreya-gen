import {remember} from "../combat/scene-combat.mjs"
import {check} from "./checks.mjs"
import {has} from "./core.mjs"
import {quietSteps} from "./stealth-items.mjs"

export function recordHide(state,target,total) {
    target.srdLocatedBy=undefined
    if (!target.sneaking || !state.world) {
        state.srdHiders?.delete(target.id)
        return
    }
    state.srdHiders ??= new Map()
    state.srdHiders.set(target.id,{target,total,screened:!!target.srd?.features?.["naturally-stealthy"]})
}

// A legendary action can follow Hide before the observer's next turn.
// Use only previously known squares, not the new location or the roll.
export function searchLead(state,actor) {
    const {world,srdHiders}=state
    if (!world || !srdHiders?.size || !actor.memory?.size || actor.srdIsolated) return
    for (const last of actor.memory.values()) {
        const lead=srdHiders.get(last.id), t=lead?.target
        if (!t?.sneaking || t.hidden || has(t,"hidden") || t.engaged===false || t.srdIsolated ||
            t.dead || !(t.currentHP>0) || actor.team===t.team || !last.position ||
            t.sneakingFrom && !t.sneakingFrom.has(actor.id) || t.srdLocatedBy?.has(actor.id)) continue
        if (lead.screened && world.canSee(actor,last,false,true) || world.canHear(actor,last,60)) return lead
    }
}

function obscured(world,actor,t) {
    if (world.lightlyObscured(actor,t)) return true
    const light=world.illumination(t.position)
    if (light==="bright") return false
    const d=world.distance(actor,t)
    if (actor.senses?.truesight>=d || actor.srd?.features?.["devils-sight"] && d<=120) return false
    // Perception handles dim light for every visual check.
    return light==="dark" && !(actor.senses?.darkvision>=d)
}

export function resolveDetect(ctx,lead,paid=false) {
    const {sim,state,actor,action}=ctx, {world}=state
    if(!paid)sim.consumeAction(actor,action)
    if(!paid)sim.emit(state,"action",actor,{actionId:action.id,name:action.name})
    const {target,total}=lead
    // Ignore only the cover granted by natural hiding. The normal sight
    // test still checks invisibility, walls, vision modes and lighting.
    const subject=Object.create(target)
    subject.sneaking=false
    const sight=world.canSee(actor,subject,false,true)
    if (!sight && (quietSteps(target) || !world.canHear(actor,target,60))) return
    const roll=check(ctx,actor,"wis",total+1,{skill:"prc",activity:sight?"sight":"hearing",
        subject,disadvantage:sight && obscured(world,actor,target)})
    if (roll<=total) return
    remember(actor,target)
    if (sight) {
        target.sneakingFrom?.delete(actor.id)
        if (!target.sneakingFrom?.size) {
            target.sneaking=false
            target.sneakingFrom=undefined
            recordHide(state,target)
        }
    } else {
        target.srdLocatedBy ??= new Map()
        target.srdLocatedBy.set(actor.id,actor.memory.get(target.id).position)
    }
}
