import { active, applyCondition, attach, detach, mod, nearby, save, canReact } from "./core.mjs"

export function linkFamiliars(combatants) {
    const owners=new Map(), assigned=new Set()
    for (const actor of combatants) {
        if (actor.srdFamiliarOf) delete actor.srdFamiliarOf
        if (actor.droneScout)delete actor.droneScout
        for (const uuid of actor.srd?.familiarOrigins ?? []) {
            if (!uuid) continue
            if (!owners.has(uuid)) owners.set(uuid,[])
            owners.get(uuid).push(actor)
        }
    }
    if (owners.size) for (const actor of combatants) {
        const owner=owners.get(actor.srd?.summonOrigin)?.find(o=>o!==actor && actor.team===o.team && !assigned.has(o) &&
            (actor.srd.summonOrigin!==o.srd.scoutOrigin || actor.srd.kind==="construct"))
        if (!owner) continue
        actor.srdFamiliarOf=owner.id
        if(owner.srd.scoutOrigin===actor.srd.summonOrigin)actor.droneScout=true
        assigned.add(owner)
    }
    return assigned.size
}

export function familiarAttack(ctx, target) {
    const { actor, state, sim } = ctx
    const origins = actor.srd?.familiarOrigins
    if (!origins?.length) return null
    for (const familiar of state.combatants) {
        if (familiar.team!==actor.team || !origins.includes(familiar.srd?.summonOrigin)) continue
        if (!familiar.srdFamiliarOf && !state.familiarCount) state.familiarCount=linkFamiliars(state.combatants)
        if (familiar.srdFamiliarOf!==actor.id ||
            !canReact(familiar) || !active(ctx, familiar) || !nearby(ctx, actor, familiar, 100)) continue
        const attack = familiar.actions.find(a => a.type === "attack" && !a.tags.includes("spell") &&
            sim.isActionAvailable(a, state.options, familiar, true) && sim.canTarget(state, familiar, target, a))
        if (attack) return { familiar, attack }
    }
    return null
}

function perish(body, round) {
    body.deathRound = round
    body.currentHP = 0
    body.lifeState = "dead"
    body.dead = true
}

export function createContainer(ctx) {
    const { actor, action, sim, state } = ctx
    if (!applyCondition(ctx, actor, "unconscious")) return
    const id = actor.id + "-soul-" + state.combatants.length
    const soul = new actor.constructor({
        id, team: actor.team, name: action.name, maxHP: 1, AC: 13, position: actor.position,
        actions: [{ type: "srd", srd: { key: "occupy" }, name: action.name, id: id + "-possess", range: 100, saveDC: action.saveDC }]
    })
    soul.movement.walk = soul.speed = 0
    soul.summonedById = actor.id
    soul.srdSoul = attach(ctx, actor, {
        condition: "unconscious", immune: new Set(),
        onPhase(turn, phase, entry) {
            if (phase !== "start") return
            if (soul.dead) return detach(turn, entry)
            if (!entry.host?.target.dead) return
            if (nearby(turn, entry.host.target, soul, 100) && save({ ...ctx, roller: turn.roller }, entry.host.target, "cha")) {
                detach(turn, entry.host)
                soul.engaged = true
            } else {
                perish(actor, turn.state.round)
                detach(turn, entry)
            }
        },
        onDetach(turn, entry) {
            if (entry.host) detach(turn, entry.host)
            soul.engaged = false
            perish(soul, turn.state.round)
            if (!nearby(turn, actor, soul, 100)) perish(actor, turn.state.round)
        }
    })
    soul.createdKind="magic-jar"
    sim.addCombatant(state, soul, actor)
}

export function possess(ctx, target) {
    const jar = ctx.actor.srdSoul
    if (!jar || jar.removed) return
    if (save(ctx, target, "cha")) {
        jar.immune.add(target.id)
        return
    }
    const body = jar.actor
    const original = { team: target.team, abilityMods: target.abilityMods, actions: target.actions }
    jar.host = attach({ ...ctx, action: jar.action, actor: body }, target, {
        key: "possessed", remaining: jar.remaining, original,
        onDetach(turn, entry) {
            if (jar.host === entry) jar.host = null
            if (!jar.removed && !entry.target.dead) detach(turn, jar)
        }
    })
    target.abilityMods = { ...target.abilityMods }
    for (const ability of ["int", "wis", "cha"]) target.abilityMods[ability] = mod(body, ability)
    target.actions = target.actions.filter(a => !a.tags.includes("feature"))
    target.team = body.team
    ctx.actor.engaged = false
}
