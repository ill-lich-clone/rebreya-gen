import {rememberDefenders} from "../origins/intervention.mjs"
import {prepareMobility} from "./mobility-gear.mjs"
import { attach, breakSanctuary, effect, kind, knows, mod, nearby, rememberAuras, save, suppressed } from "./core.mjs"

export function prepareGuards(state, distance) {
    let wearers
    state.auraSources = state.combatants.filter(a => knows(a,"aura-of-devotion") || knows(a,"aura-of-courage") || a.srd?.holyAvengers?.length)
    if (state.auraSources.length) state.auraDistance = distance
    for (const actor of state.combatants) {
        if (actor.srd?.wards || actor.srd?.powerGear || actor.srd?.hammer) prepareMobility(state,actor)
        const wearer=actor.srd?.guardianWearer
        if (wearer) {
            const owner=(wearers??=new Map(state.combatants.map(t=>[t.id,t]))).get(wearer)
            if (owner && owner!==actor && owner.team===actor.team && owner.team!=="neutral" &&
                (actor.srd.monster?.guardianBond || actor.actions.some(a=>a.srd?.key==="guardian-shield")))
                (owner.srdGuardians??=[]).push(actor)
        }
        if (actor.srd?.wards?.catchAttack) (state.catchingShields??=[]).push(actor)
        rememberAuras(state,actor)
        if(actor.srd?.origins)rememberDefenders(state,actor,distance)
        if (!knows(actor,"tranquility") || effect(actor,"sanctuary")) continue
        const action = { id:"tranquility", tags:["feature"], saveDC:8 + mod(actor,"wis") + actor.proficiencyBonus }
        attach({state,actor,action},actor,{key:"sanctuary",remaining:14400})
    }
}

export {syncControl} from "./domination.mjs"

function allowsTarget(ctx,target,attack) {
    const { actor } = ctx
    const ward = effect(target,"sanctuary")
    if (ward && !save({...ctx,actor:ward.actor,action:ward.action},actor,"wis")) return false
    if (attack && knows(target,"natures-sanctuary") && ["beast","plant"].includes(kind(actor)) &&
        !actor.srdNatureSaved?.has(target.id)) {
        const action = {id:"natures-sanctuary",tags:["feature"],saveDC:target.srd.spellDC || 8+mod(target,"wis")+target.proficiencyBonus}
        if (!save({...ctx,actor:target,action},actor,"wis")) return false
        ;(actor.srdNatureSaved ??= new Set()).add(target.id)
    }
    return true
}

// An attack and its riders must agree on one victim. Only a failed save needs
// another traversal. Never revisit a rejected target, even with multiple wards.
export function guardTarget(ctx,target,attackPart=null,candidates,exclude) {
    const {sim,state,actor,action} = ctx
    if (target === actor || allowsTarget(ctx,target,attackPart)) return target
    let replacement = null
    if (!attackPart?.opportunity && !action.tags?.includes("returnedMissile")) {
        const pool = candidates ? candidates() : state.combatants
        replacement = pool.find(t => t !== target && t.team === target.team && !t.dead && t.currentHP > 0 &&
            !exclude?.has(t) && (candidates || sim.canTarget(state,actor,t,action)) && allowsTarget(ctx,t,attackPart))
    }
    sim.emit(state,"ward",actor,{targetId:target.id,replacementId:replacement?.id})
    return replacement
}

export function guardSpell(ctx,targets,candidates) {
    const {actor,action,rule,key} = ctx
    if (!action.tags?.includes("spell") || !targets.some(t => t.team !== actor.team)) return targets
    breakSanctuary(ctx)
    if (rule?.size || action.areaSize || rule?.family === "attack" || key==="contagion" ||
        ["summon","zone","scene"].includes(rule?.family)) return targets
    if (!targets.some(t => effect(t,"sanctuary"))) return targets
    const used = new Set(targets)
    const range = ({"acid-splash":5,"chain-lightning":30,"hold-person":30,"hold-monster":30})[key]
    const chosen = []
    for (const target of targets) {
        if (target.team === actor.team) { chosen.push(target); continue }
        const result = guardTarget(ctx,target,null,candidates && (() => {
            if (!range || action.srd?.metamagic === "twinned-spell") return candidates
            return candidates.filter(t => targets.every(other => other === target ||
                nearby(ctx,t,other,range) || key === "chain-lightning" && other !== targets[0] && target !== targets[0]))
        }),used)
        if (!result) continue
        used.add(result)
        chosen.push(result)
    }
    return chosen
}
