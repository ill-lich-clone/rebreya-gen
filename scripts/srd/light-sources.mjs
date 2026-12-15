import {canInteract,useInteraction} from "../origins/interactions.mjs"
import {refreshSenses} from "./detection.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {prismWeather} from "./prism-layers.mjs"
import {body,inBounds} from "../scene/geometry.mjs"
import {active,attach,detach,dispelOverlappingLights,effect,canSee,nearby,save,srdCanTarget,syncZones} from "./core.mjs"
import {fieldControl} from "./field-control.mjs"
import {usesDirectTactics} from "../combat/tactics.mjs"
import {zoneShape} from "./save-choice.mjs"

export function sourcePosition(ctx,point,range) {
    const {actor,state}=ctx
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return
    const p={...actor.position,...point}
    if (!Number.isFinite(p.elevation ?? 0)) return
    const level=state.scene?.levels?.find(l=>l.id===(p.levelId ?? state.world?.grid?.defaultLevel))
    if ((p.elevation ?? 0)<(level?.bottom ?? -Infinity) || (p.elevation ?? 0)>(level?.top ?? Infinity)) return
    const bounds=state.scene?.bounds
    if (bounds && !inBounds(bounds,body(state.world.grid,{position:p}))) return
    const origin={position:p,etherealPlane:ethereal(actor)}
    return ctx.sim.distance(state,actor,origin)<=range && state.world?.lineOfEffect(actor,origin,true)!==false &&
        srdCanTarget(actor,origin,ctx.action) ? p : undefined
}

export function sourceTargets(ctx,key) {
    const {actor,state,action}=ctx
    const {objectId,carrierId,heldId,lightPoint,follow}=action.srd
    const range=action.range
    const fixed=key==="darkness" || key==="daylight"
    if (follow) {
        const dismiss=effect(actor,key)
        if (key!=="light" || dismiss?.follow!==action) return []
        ctx.lightPlan={dismiss}
        return [actor]
    }
    const carried=carrierId!=null || heldId!=null
    if (objectId!=null && carried || lightPoint!=null && (objectId!=null || carried || !fixed)) return []
    if (lightPoint!=null) {
        const position=sourcePosition(ctx,lightPoint,range)
        if (!position) return []
        ctx.lightPlan={position}
        return [actor]
    }
    if (objectId!=null) {
        const item=state.srdObjects?.find(o=>o.id===objectId && !o.srdBanished)
        if (!item || !srdCanTarget(actor,item,action) || key==="light" && item.extentFeet>10 || !nearby(ctx,actor,item,range)) return []
        ctx.lightPlan={anchor:item,item,heldId:item.sourceId}
        return [actor]
    }
    if (!carried && fixed) {
        if (key==="darkness") return null
        ctx.lightPlan={position:actor.position}
        return [actor]
    }
    const owner=carrierId==null ? actor : state.combatants.find(t=>t.id===carrierId)
    if (!owner || !srdCanTarget(actor,owner,action) || fixed && owner!==actor || owner!==actor && (owner.hidden || owner.engaged===false || !nearby(ctx,actor,owner,range))) return []
    const held=owner.srd.heldObjects?.find(o=>(heldId==null || heldId===o.sourceId) && !owner.srdDropped?.has(o.sourceId))
    if (heldId!=null && !held || key==="light" && held?.extentFeet>10) return []
    ctx.lightPlan={anchor:owner,heldId:held?.sourceId,hostile:key==="light" && owner.team!==actor.team}
    return [owner]
}

export function unlinkItem(entry) {
    const item=entry.item
    if (item) item.srdEffects=item.srdEffects?.filter(e=>e!==entry)
    entry.item=null
}

function linkItem(entry,item) {
    ;(item.srdEffects ??= []).push(entry)
    entry.item=item
}

export function castSource(ctx) {
    const {actor,key,rule,lightPlan:plan}=ctx
    if (plan.dismiss) return detach(ctx,plan.dismiss)
    if (key==="light") {
        const previous=effect(actor,key)
        if (previous) detach(ctx,previous)
        if (plan.hostile && save(ctx,plan.anchor,"dex")) return
    }
    const zone=zoneShape(ctx,plan.anchor ?? plan)
    const entry=attach(ctx,actor,{zone,rule,anchor:plan.anchor,heldId:plan.heldId,follows:!!plan.anchor,
        remaining:ctx.action.srd.zoneRounds ?? (key==="continual-flame" ? Infinity : rule.rounds),
        onDetach:(_,e)=>unlinkItem(e)})
    if (entry.removed) return
    if (plan.item) linkItem(entry,plan.item)
    if (key==="light") fieldControl(ctx,entry,"action")
}

function refresh(ctx) {
    dispelOverlappingLights(ctx)
    if (ctx.state.srdZones.length>1) prismWeather(ctx)
    syncZones(ctx.state)
    ctx.sim.emit(ctx.state,"zones",ctx.actor)
}

export function transferLight(ctx,from,to,item) {
    let moved=false
    for (const e of ctx.state.srdZones ?? []) {
        if (!e.follows || e.anchor!==from || e.heldId!==item.sourceId) continue
        if (item===to) linkItem(e,item)
        else unlinkItem(e)
        e.anchor=to
        e.zone.position={...to.position}
        if (e.zone.lantern) e.zone.size=to.size
        moved=true
    }
    if (moved) refresh(ctx)
}

export function objectMoved(ctx,object) {
    if (object.sanctity && ctx.state.srdDetectors?.size) refreshSenses(ctx,true)
    let moved=false
    for (const e of object.srdEffects ?? []) {
        if (!e.follows || e.anchor!==object || !e.zone) continue
        e.zone.position={...object.position}
        moved=true
    }
    if (moved) refresh(ctx)
}

export function coverLight(ctx,{entry,covered}) {
    const {actor,state}=ctx
    if (!entry?.anchor || entry.removed || !entry.follows || !state.srdZones?.includes(entry) ||
        !["darkness","daylight","light","continual-flame"].includes(entry.key) || !active(ctx,actor) ||
        !canInteract(actor,state) || !!entry.zone.covered===!!covered) return false
    if (entry.anchor!==actor && (!entry.item || entry.item.srdBanished || !nearby(ctx,actor,entry.item,5))) return false
    useInteraction(actor,state)
    for (const e of state.srdZones) {
        if (e.anchor===entry.anchor && e.heldId===entry.heldId && e.follows &&
            ["darkness","daylight","light","continual-flame"].includes(e.key)) e.zone.covered=!!covered
    }
    refresh(ctx)
    return true
}

// Give credit only for an enemy the caster knows and an ally who will
// actually gain sight. A fog bank or a wall remains an obstacle after casting.
function gainsSight(ctx,ally,target) {
    const {world}=ctx.state
    return !ally.hidden && active(ctx,ally) && world.previewSight(ctx.actor,ally) &&
        !world.previewSight(ally,target) && world.previewSight(ally,target,true)
}

// The caster has to see the enemy first. Only local, voluntary Light on
// the caster's own equipment can include a walk. Never walk during scoring.
function carriedLightBenefit(ctx,rule) {
    const {sim,state,actor,action}=ctx,{world}=state
    if (action?.srd?.key!=="light" || action.actionSlot!=="action" || action.srd.dimOnly ||
        action.srd.carrierId!=null || action.srd.heldId!=null || ctx.lightPlan?.anchor!==actor ||
        !world.previewSight || !ctx.planning || state.turn?.actor!==actor || state.turn.direction ||
        usesDirectTactics(state.options,actor)) return
    const radius=rule.radius*2,allies=new Set()
    let contact=false,best
    for (const foe of state.combatants) {
        if (foe.team===actor.team || foe.team==="neutral" || !foe.engaged || foe.hidden || foe.srdIsolated ||
            foe.dead || foe.currentHP<=0 || !foe.position || !world.previewSight(actor,foe)) continue
        contact=true
        if (world.illumination(foe)!=="dark") continue
        const distance=world.distance(actor,foe)
        if (distance>radius+sim.availableMovement(actor)+.001) continue
        const helpers=state.combatants.filter(a=>a!==actor && a.team===actor.team && gainsSight(ctx,a,foe))
        if (!helpers.length) continue
        if (world.lightsOverlap({position:actor.position,radius},{position:foe.position,radius:0})) {
            for (const ally of helpers) allies.add(ally)
        } else if (!best || helpers.length>best.helpers.length ||
            helpers.length===best.helpers.length && distance<best.distance) {
            best={target:foe,helpers,distance,radius}
        }
    }
    if (!contact) return
    if (allies.size) return rule.score+Math.min(3,allies.size)*7
    if (!best || effect(actor,"light")) return 0
    const steps=sim.planLightWalk(state,actor,best.target,radius)
    if (!steps) return 0
    ;(ctx.planning.declarations??=new Map()).set(action,{lightWalk:{...best,steps}})
    return rule.score+Math.min(3,best.helpers.length)*7
}

export function lightWalkUseful(ctx,plan,position) {
    const {target,helpers,radius}=plan,{world}=ctx.state
    return target.engaged && !target.dead && target.currentHP>0 && world.previewSight(ctx.actor,target) &&
        world.illumination(target)==="dark" && helpers.some(a=>gainsSight(ctx,a,target)) &&
        world.lightsOverlap({position,radius},{position:target.position,radius:0})
}

export function lightBenefit(ctx,rule) {
    const {actor,state,lightPlan,dance}=ctx, {world}=state
    if (!world?.illumination) return rule.score
    const carried=carriedLightBenefit(ctx,rule)
    if (carried!=null) return carried
    const here=world.illumination(actor)
    let useful=here==="dark" || here==="dim" && !dance
    const points=dance?.points ?? [lightPlan?.position ?? lightPlan?.anchor?.position ?? actor.position]
    const radius=dance ? rule.radius : rule.radius*2
    const allies=new Set()
    for (const t of state.combatants) {
        if (t===actor || t.dead || t.hidden || t.srdIsolated || t.engaged===false || t.team==="neutral" || !t.position) continue
        if (t.team!==actor.team && !canSee(ctx,actor,t)) continue
        const current=world.illumination(t)
        if (current==="bright" || current==="dim" && dance) continue
        if (!points.some(position=>world.lightsOverlap({position,radius},{position:t.position,radius:0}))) continue
        useful=true
        if (t.team===actor.team || current!=="dark" || !world.canSeeInLight) continue
        for (const a of state.combatants) {
            if (a.team!==actor.team || allies.has(a) || !active(ctx,a) || a.hidden || !a.position) continue
            if (!canSee(ctx,a,t) && world.canSeeInLight(a,t)) allies.add(a)
            if (allies.size===3) return rule.score+21
        }
    }
    return useful || rule.kind==="daylight" && here==="magicalDarkness" ? rule.score+allies.size*7 : 0
}

// Only Darkness and Fog Cloud are plain screens. Damaging fields have independent value.
function seesThrough(world,actor,target,key) {
    const d=world.distance(actor,target)
    const senses=actor.senses
    return senses?.blindsight>0 && d<=senses.blindsight || key==="darkness" &&
        (senses?.truesight>0 && d<=senses.truesight || actor.srd?.features?.["devils-sight"] && d<=120)
}

const opponent=(actor,t)=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
    !t.hidden && !t.dead && t.currentHP>0 && !t.srdIsolated

export function screenUseful(ctx,rule,target,key) {
    const {actor,action,state}=ctx,{world}=state
    if (!world?.screenCrosses || ctx.lightPlan) return true
    const up=key==="fog-cloud" ? Math.max(0,(ctx.sim.effectiveSlot(actor,action) ?? 1)-1) : 0
    const zone={position:target.position,radius:rule.radius*(1+up),kind:rule.kind,spreads:true}
    if (seesThrough(world,target,actor,key)) return false
    if (seesThrough(world,actor,target,key)) return true
    for(const ally of state.combatants) {
        if (ally.team!==actor.team || !active(ctx,ally)) continue
        if (ally!==actor && seesThrough(world,ally,target,key) && canSee(ctx,ally,target)) return true
        for(const foe of state.combatants) {
            if (foe===target || !opponent(actor,foe) || !canSee(ctx,actor,foe)) continue
            if ((actor===ally || canSee(ctx,ally,foe)) && !world.screenCrosses(ally,foe,zone)) return true
        }
    }
    return false
}

export function dropBlindScreen(ctx) {
    const {state,actor,sim}=ctx,{world}=state
    if (!actor.memory?.size || !world?.screenCrosses) return
    const screen=state.srdZones.find(e=>e.actor===actor && e.concentrationId===actor.concentration?.id &&
        !e.zone.covered && !e.zone.absent && (e.key==="darkness" || e.key==="fog-cloud"))
    if (!screen) return
    // Do not infer a hidden creature's real position. Check the remembered ray only.
    let blocked=false
    for (const contact of actor.memory.values()) {
        if (world.lineOfEffect(actor,contact) && world.screenCrosses(actor,contact,screen.zone) &&
            !seesThrough(world,actor,contact,screen.key) && !world.canSee(actor,contact)) {
            blocked=true
            break
        }
    }
    if (!blocked) return
    for(const ally of state.combatants) {
        if (ally.team!==actor.team || !active(ctx,ally)) continue
        if (state.combatants.some(t=>opponent(actor,t) && canSee(ctx,ally,t))) return
    }
    sim.endConcentration(state,actor,{reason:"завеса закрыла последнюю цель"})
    return true
}
