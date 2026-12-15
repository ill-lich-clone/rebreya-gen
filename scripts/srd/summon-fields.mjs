import {body,hitsBody} from "../scene/geometry.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {detach,durationOwner,needsNextSlot,refreshSilence,releaseGrips,releaseStomach,suspendFields} from "./core.mjs"
import {fitsLevel,rings,shapePlacement} from "./summon-placement.mjs"

// Instantaneous necromancy creates an independent creature. Only bodies
// sustained by summoning magic can disappear and return with this field.
function sustained(t) {
    return t.summonSource && t.summonSource!=="animate-dead" && t.summonSource!=="finger-of-death" && t.summonSource!=="ooze-split" &&
        t.summonSource!=="create-specter" && t.summonSource!=="children-of-the-night" &&
        !t.dead && !t.excluded && !t.srdBanished
}

export function clearSuppression(state,t) {
    if (!t.srdSuppressed) return
    state.srdWaitingSpace?.delete(t)
    delete t.srdSuppressed
    delete t.srdSuppressedBy
    delete t.srdIsolated
    if (t.srdDeferredTimers) {
        for (const e of t.srdDeferredTimers) if (!needsNextSlot(e)) t.srdDeferredTimers.delete(e)
        if (!t.srdDeferredTimers.size) delete t.srdDeferredTimers
    }
}

function hide(ctx,t,field) {
    // Record a successfully created ward, never a mere attempt (which
    // could have been countered). One receipt covers all affected bodies.
    if (!field.recorded) {
        const ledger=field.actor.srdSummonLedger??=[]
        ledger.push({actionId:field.action.id,count:0,planned:0,round:field.castRound,
            ward:field.id,slot:field.level})
        field.recorded=true
    }
    t.srdSuppressedBy=field.id
    t.srdSuppressed=t.srdIsolated=true
    t.engaged=false
    ctx.state.visibilityDirty=true
    releaseGrips(ctx,t)
    releaseStomach(ctx,t)
    for (const entry of t.srdEffects??[]) if (entry.key==="grapple") detach(ctx,entry)
    suspendFields(ctx,t)
    ctx.sim.emit(ctx.state,"suppressSummon",t)
}

function place(state,t,shape,batch) {
    const world=state.world, grid=world?.grid ?? {type:1,feet:5}
    // Share the snapshot of stationary occupants across equal volumes.
    // Barrier owners can have personal exceptions and get their own lookup.
    const personal=state.srdZones?.some(e=>e.zone.owner===t.id)
    const key=personal ? t : [shape.team,shape.size.width,shape.size.height,shape.depth,
        shape.etherealPlane,shape.flying,shape.creatureType,world?.sightRevision].join("/")
    let allowed=batch.lookups.get(key)
    if (!allowed) {
        allowed=shapePlacement(state,shape,state.combatants)
        batch.lookups.set(key,allowed)
    }
    const reserved=shape.etherealPlane ? batch.border : batch.ordinary
    for (const p of rings(grid,t.position,16)) {
        if (!allowed(p) || !fitsLevel(state,shape,p)) continue
        shape.position=p
        const volume=body(grid,shape)
        if (reserved.some(other=>hitsBody(volume,volume,other)) || antimagicAt(state,shape) ||
            world && !world.lineOfEffect({position:t.position,etherealPlane:shape.etherealPlane},shape,true)) continue
        reserved.push(volume)
        return p
    }
}

function restore(ctx,t,batch) {
    const {state}=ctx
    const shape={id:t.id,position:t.position,size:t.size,depth:t.depth,team:t.team,etherealPlane:ethereal(t),
        flying:!!t.flying,creatureType:t.srd?.kind ?? t.creatureType}
    if (antimagicAt(state,shape)) {
        state.srdWaitingSpace?.delete(t)
        return
    }
    const position=place(state,t,shape,batch)
    if (!position) {
        ;(state.srdWaitingSpace??=new Set()).add(t)
        return
    }
    clearSuppression(state,t)
    t.engaged=true
    t.position=position
    state.visibilityDirty=true
    suspendFields(ctx,t,false)
    refreshSilence(state,[t])
    ctx.sim.emit(state,"restoreSummon",t)
}

// One changed body needs one check. Changes to a field itself can affect
// multiple groups, including elemental allies who lost control in the interim.
export function updateSummons(ctx,moved) {
    const {state}=ctx
    if (!state.summonedCreatures?.length) return
    const fields=state.srdAntimagic
    let all=!moved
    if (moved && fields?.size) {
        for (const entry of fields) if (entry.actor===moved) {all=true;break}
    }
    let hidden,returning
    function check(t) {
        if (!sustained(t)) return
        if (t.srdSuppressed) {
            ;(returning??=new Set()).add(t)
            return
        }
        if (t.srdIsolated || !t.engaged) return
        const field=antimagicAt(state,t)
        if (!field) return
        hide(ctx,t,field)
        ;(hidden??=new Set()).add(t)
    }
    if (all) {
        for (const t of state.summonedCreatures) check(t)
    } else {
        if (moved.summonSource && fields?.size) check(moved)
        if (state.srdWaitingSpace?.size) for (const t of state.srdWaitingSpace) check(t)
    }
    if (returning) {
        const batch={lookups:new Map(),ordinary:[],border:[]}
        for (const t of returning) restore(ctx,t,batch)
    }
    // Collect owner timers once for the whole group. Other lifetimes keep
    // ticking on their original caster's turn as usual.
    if (hidden) for (const entry of state.srdEffects??[]) {
        if (!Number.isFinite(entry.remaining)) continue
        const owner=durationOwner(entry)
        if (hidden.has(owner)) (owner.srdDeferredTimers??=new Set()).add(entry)
    }
}
