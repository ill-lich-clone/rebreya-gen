import {canSee,srdCanTarget} from "./core.mjs"
import {individualInsect,insectLimit,reserveBodies} from "./beast-forms.mjs"
import {linkFollower,unlink} from "./summon-control.mjs"

// Ordinary neutrals do not take turns or join the noise-based encounter.
// The spell can explicitly pick a visible creature without changing that
// participant's original allegiance for victory or casualty accounting.
export function insectTargets(ctx,ignoreRange,canTransform) {
    const {sim,state,actor,action}=ctx
    const bySpecies=new Map()
    for (const t of state.combatants) {
        if (actor===t || !individualInsect(t) || t.dead || t.currentHP<=0 || t.excluded || !t.position ||
            t.srdCommand || t.srdOrder || t.srdFamiliarOf || !srdCanTarget(actor,t,action)) continue
        if (t.hidden || !canSee(ctx,actor,t) || !ignoreRange && (
            sim.distance(state,actor,t)>action.range+.001 || state.world && !state.world.lineOfEffect(actor,t))) continue
        if (!canTransform(ctx,t)) continue
        const species=t.srd.species
        if (!bySpecies.has(species)) bySpecies.set(species,[])
        bySpecies.get(species).push(t)
    }
    let targets=[],score=0
    for (const [species,list] of bySpecies) {
        const group=reserveBodies(ctx,list,insectLimit[species])
        const value=group.length && ctx.formPlans.get(group[0]).form.hp*group.length
        if (value>score) {targets=group;score=value}
    }
    return targets
}

export function commandInsect(entry) {
    const {target,actor}=entry
    entry.team=target.team
    entry.ownerTeam=actor.team
    entry.engaged=target.engaged
    entry.ordered=false
    target.team=actor.team
    target.engaged=true
    target.srdGiant=entry
    entry.shared=true
    linkFollower(entry)
}

export function releaseInsect(entry) {
    const {target}=entry
    unlink(entry)
    delete target.srdGiant
    if (target.srdOrder) {
        target.srdOrder.team=entry.team
        target.team=target.srdOrder.actor.team
    }
    if (!target.srdBanished) target.engaged=entry.engaged
}

export function dismissInsect({action,actor}) {
    const group=actor.srdShapeGroup
    if (group?.follow!==action) return
    const id=action.srd.recipient
    let first
    for (const entry of group.entries) {
        if (entry.removed || entry.key!=="giant-insect") continue
        if (id!=null) {
            if (entry.target.id===id) return entry
        } else {
            if (entry.team!==actor.team && entry.team!=="neutral") return entry
            first??=entry
        }
    }
    return first
}
