import {body,rayHitsBody} from "../scene/geometry.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {objectRoute,trackObject} from "./controlled-object.mjs"
import {fitsLevel} from "./summon-placement.mjs"

const grid5={type:1,feet:5}
function between(state,hand,actor,target) {
    const grid=state.world?.grid ?? grid5
    const a=body(grid,actor),b=body(grid,target),p=body(grid,hand)
    return a.levelId===b.levelId && rayHitsBody(a,b,p)
}
function midpoint(state,hand,actor,target) {
    const grid=state.world?.grid ?? grid5
    const a=body(grid,actor),b=body(grid,target),p=body(grid,hand)
    const rounding=grid.type===1 ? Math.round : v=>v
    return {...hand.position,x:rounding((a.x+b.x)/2-p.w),y:rounding((a.y+b.y)/2-p.h),
        elevation:(a.elevation+b.elevation)/2}
}

export function guardRoute(ctx,hand,target) {
    const {state,actor}=ctx
    if (between(state,hand,actor,target)) return {position:hand.position,spent:0,arrived:true}
    const position=midpoint(state,hand,actor,target)
    return objectRoute(ctx,hand,{position},60,0)
}

export function stopGuard(entry) {
    const t=entry.guard
    if (!t) return
    t.srdGuards.delete(entry)
    if (!t.srdGuards.size) delete t.srdGuards
    delete entry.guard
    delete entry.screen
}

export function startGuard(ctx,entry,target) {
    entry.guard=target
    entry.screen=between(ctx.state,entry.hand,entry.actor,target)
    ;(target.srdGuards??=new Set()).add(entry)
}

export function followGuard(ctx,entry,phase) {
    const {guard,actor,hand}=entry
    if (ctx.actor!==actor && ctx.actor!==guard) return
    if (guard.dead || guard.srdIsolated || !guard.position || !actor.position ||
        ethereal(guard)!==ethereal(hand) || ethereal(actor)!==ethereal(hand)) return stopGuard(entry)
    if (phase!=="move") return
    const {state}=ctx
    entry.screen=between(state,hand,actor,guard)
    if (entry.screen) return
    const p=midpoint(state,hand,actor,guard)
    if (!fitsLevel(state,hand,p) || state.world && !state.world.forcedMovement(hand,[])(p)) return
    hand.position=p
    entry.screen=between(state,hand,actor,guard)
    trackObject({...ctx,actor},entry,hand)
}
