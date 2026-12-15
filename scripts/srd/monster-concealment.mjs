import {canPay} from "../combat/resources.mjs"
import {outlined,veilSuppressed} from "../scene/space-guards.mjs"
import {canRegainHP,canSee,detach,effect,has,heal,nearby,save} from "./core.mjs"
import {kill} from "./instant-death.mjs"

export function breakVeil(ctx) {
    const e=effect(ctx.actor,"invisibility")
    if (e?.action.srd?.innateVeil) detach(ctx,e)
}

export function concealmentScore(ctx,score) {
    const {state,actor}=ctx
    if (actor.srdLastVanish>=state.round-2 || state.round>=state.options.maxRounds ||
        outlined(actor) || actor.invisible || has(actor,"invisible")) return 0
    let worth=false, hidden
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || !t.engaged || !t.currentHP || t.dead ||
            t.excluded || t.hidden || !canSee(ctx,actor,t)) continue
        if (nearby(ctx,actor,t,5)) return 0
        if (!worth && canSee(ctx,t,actor) && !canSee(ctx,t,hidden??={...actor,invisible:true})) worth=true
    }
    return worth ? score : 0
}

export function consumeLife(ctx,target) {
    breakVeil(ctx)
    if (save(ctx,target,"con") || !kill(ctx,target) || !canRegainHP(ctx.actor)) return
    const costs=ctx.action.srd.healingCosts
    if (costs?.length) {
        const rider={costs}
        if (!canPay(ctx.actor,rider)) return
        ctx.sim.payActionResources(ctx.actor,rider)
    }
    heal(ctx,ctx.actor,ctx.roller.roll(ctx.action.srd.healing))
}

export function wispRadius(ctx) {
    const {actor,action,state}=ctx,light=actor.srdWispLight ?? actor.srd?.monster?.light
    if (!light?.variable) return
    const radius=action.srd.radius
    if (radius!=null) return Number.isFinite(radius) && radius>=5 && radius<=20 && radius!==light.bright ? radius : undefined
    const world=state.world
    if (!world?.canSeeWithFlame || actor.srdVeil && !veilSuppressed(actor) && !outlined(actor)) return
    // Choose a radius only when an ally gains sight of an engaged enemy.
    // Test the projected light without publishing any intermediate changes.
    if (light.bright===20) return
    const change={id:"wisp:"+actor.id,wisp:actor,source:{bright:20,dim:40}}
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || t.hidden || !t.engaged || t.dead || !t.currentHP ||
            !nearby(ctx,actor,t,40) || world.illumination(t)!=="dark") continue
        for (const friend of state.combatants) {
            if (friend.team!==actor.team || !friend.engaged || !friend.currentHP || friend.dead) continue
            if (!canSee(ctx,friend,t) && world.canSeeWithFlame(friend,t,change)) return 20
        }
    }
}

export function changeRadius(ctx) {
    const {actor,radius,state}=ctx
    actor.srdWispLight={bright:radius,dim:radius*2,variable:true}
    state.visibilityDirty=true
}
