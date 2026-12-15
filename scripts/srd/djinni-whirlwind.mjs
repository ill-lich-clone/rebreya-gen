import {body,inBounds,EPS} from "../scene/geometry.mjs"
import {gridDirections,forcedSteps} from "../scene/path.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {applyCondition,attach,canSee,detach,effect,inside,nearby,save,srdCanTarget,syncZones} from "./core.mjs"
import {check} from "./checks.mjs"
import {settleFalls} from "./falling.mjs"

const key="djinni-whirlwind"
const square={type:1,feet:5}
const point=(actor,position)=>({position,etherealPlane:ethereal(actor)})
const sees=(ctx,root)=>!root.actor.dead && canSee(ctx,root.actor,root.zone)
const inWind=(ctx,root,t)=>!t.dead && !t.excluded && t!==root.actor && inside(ctx.state,root,t)

export function checkWhirlwinds(ctx) {
    for (const root of ctx.state.srdWhirlwinds ?? []) if (!sees(ctx,root)) detach(ctx,root)
}

function catching(ctx,phase,root) {
    if (root.removed || root.moving) return
    const {actor:t,state}=ctx
    if (!sees(ctx,root)) return detach(ctx,root)
    if (phase!=="move" || t===root.actor) return
    if (!inWind(ctx,root,t)) {
        root.inside.delete(t)
        const link=root.bound.get(t)
        if (link) detach(ctx,link)
        return
    }
    if (root.inside.has(t)) return
    root.inside.add(t)
    const next={...ctx,actor:root.actor,action:root.action,concentrationId:undefined}
    if (root.bound.has(t) || !srdCanTarget(root.actor,t,root.action) ||
        save(next,t,root.action.saveAbility,root.action.saveDC,{ignoreCover:true}) ||
        !applyCondition(next,t,"restrained") || root.removed) return
    const link=attach(next,t,{key:"whirlwind-held",condition:"restrained",remaining:Infinity,
        wind:root,escape:"str",floor:t.position.elevation??0,onDetach:release})
    root.bound.set(t,link)
}

function settle(ctx,falls,root) {
    const {sim,state}=ctx
    settleFalls({...ctx,actor:root.actor,action:root.action,roller:ctx.roller ?? state.turn?.roller ?? state.roller ?? root.roller,
        roundStats:ctx.roundStats ?? state.turn?.roundStats ?? sim.createRoundStats(state)},falls)
}

function release(ctx,link) {
    const {target:victim,wind,floor}=link
    wind.bound.delete(victim)
    if (victim.dead || victim.excluded || !victim.position || (victim.position.elevation??0)<=floor ||
        victim.srdEffects?.some(e=>e.wind && !e.removed)) return
    const row={victim,floor}
    if (ctx.falls) ctx.falls.push(row)
    else settle(ctx,[row],wind)
}

// Bring a distant threat into reach. Never drag an ally, break an
// existing engagement or aim through an obstacle for a closer endpoint.
function deliver(ctx,root) {
    const {actor,sim,state,action}=ctx
    let captive,ally,distance=Infinity
    for (const t of root.bound.keys()) {
        if (t.team===actor.team || t.team==="neutral" || t.dead || !t.currentHP) return
        for (const a of state.combatants) {
            if (a.team!==actor.team || !a.engaged || !a.position || !sim.canAct(a) ||
                a!==actor && !canSee(ctx,actor,a)) continue
            const d=sim.distance(state,t,a)
            if (d<=5) return
            if (d<distance) {distance=d;captive=t;ally=a}
        }
    }
    if (!ally) return
    const grid=state.world?.grid ?? square
    const a=body(grid,ally),b=body(grid,captive)
    const origin=root.zone.position
    let chosen
    for (const {position} of forcedSteps(grid,origin,{x:a.x-b.x,y:a.y-b.y},action.range)) {
        const p={...captive.position,x:captive.position.x+position.x-origin.x,y:captive.position.y+position.y-origin.y}
        const d=sim.distance(state,{position:p,size:captive.size,depth:captive.depth},ally)
        if (d>=distance || d<=0) break
        distance=d
        chosen=position
        if (d<=5) break
    }
    return chosen
}

function intercept(ctx,root) {
    const {state,actor,sim}=ctx
    if (root?.bound.size) return deliver(ctx,root)
    let threat,distance=Infinity
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || !t.engaged || !t.currentHP || !t.position || !canSee(ctx,actor,t)) continue
        const d=sim.distance(state,actor,t)
        if (d<distance) {distance=d;threat=t}
    }
    if (!threat || distance<=20) return
    const p=threat.position,a=actor.position
    const step=10/(state.world?.grid.feet || 5)
    const dx=p.x-a.x,dy=p.y-a.y
    const scale=Math.max(1,Math.abs(dx),Math.abs(dy))
    return {...p,x:p.x-Math.round(dx*step/scale),y:p.y-Math.round(dy*step/scale)}
}

export function whirlwindTargets(ctx) {
    const {state,sim,actor,action}=ctx
    const root=effect(actor,key)
    if (!actor.position || (action.srd.follow ? !root || root.follow!==action || !sees(ctx,root) : root)) return []
    const p=action.srd.whirlwindPoint ?? intercept(ctx,root)
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.elevation??0)) return []
    const position={x:p.x,y:p.y,levelId:p.levelId ?? actor.position.levelId,elevation:p.elevation ?? actor.position.elevation ?? 0}
    const destination=point(actor,position),start=root?.zone ?? actor
    const grid=state.world?.grid ?? square
    if (position.levelId!==actor.position.levelId || !canSee(ctx,actor,destination) ||
        sim.distance(state,start,destination)>action.range+EPS ||
        state.scene?.bounds && !inBounds(state.scene.bounds,body(grid,destination))) return []
    const level=state.scene?.levels?.find(l=>l.id===position.levelId)
    if (position.elevation<(level?.bottom??-Infinity) || position.elevation>(level?.top??Infinity)) return []
    if (!root) {
        ctx.windPlan={position}
        return [actor]
    }
    const q=root.zone.position
    const dx=position.x-q.x,dy=position.y-q.y,dz=position.elevation-q.elevation
    if (!(dx||dy||dz)) return []
    const world=state.world
    if (world && !world.forcedMovement(root.zone,[])(position)) return []
    const occupants=state.combatants.filter(t=>!root.bound.has(t))
    const moved=[]
    for (const t of root.bound.keys()) {
        const to={...t.position,x:t.position.x+dx,y:t.position.y+dy,elevation:(t.position.elevation??0)+dz}
        if (world && (!world.forcedMovement(t,occupants)(to) || to.elevation<(level?.bottom??-Infinity) ||
            to.elevation+(t.depth??1)*grid.feet>(level?.top??Infinity))) return []
        moved.push([t,to])
    }
    ctx.windPlan={position,root,moved}
    return [actor]
}

function resetOccupants(ctx,root) {
    // Sweeping the field over a new creature does not count as that
    // creature entering it. Only a subsequent outside-to-inside crossing does.
    root.inside=new Set(ctx.state.combatants.filter(t=>inWind(ctx,root,t)))
}

export function castWhirlwind(ctx) {
    const {sim,state,action,actor,windPlan,roller,roundStats}=ctx
    const {position,root:prior,moved}=windPlan
    if (prior) {
        prior.zone.position=position
        prior.moving=true
        for(const [t,to] of moved) t.position=to
        syncZones(state)
        resetOccupants(ctx,prior)
        for(const [t] of moved) sim.moved(state,t,roller,roundStats,0)
        prior.moving=false
        checkWhirlwinds(ctx)
        sim.emit(state,"zones",actor)
        return
    }
    const {radius,height,moveRange}=action.srd
    const follow=moveRange>0 && new action.constructor({...action,id:action.id+"-move",name:action.name+" (переместить)",
        actionSlot:"action",range:moveRange,costs:[],uses:0,recharge:0,
        srd:{...action.srd,whirlwindPoint:undefined,follow:true}})
    const winds=state.srdWhirlwinds??=new Set()
    const root=attach(ctx,actor,{follow,roller,bound:new Map(),onPhase:catching,
        zone:{kind:key,shape:"cylinder",position,radius,height,blockedByWalls:true,feature:true},
        onDetach(c,e) {
            winds.delete(e)
            if (!e.bound.size) return
            const falls=c.falls ?? []
            const releaseCtx=c.falls ? c : {...c,falls}
            for(const link of e.bound.values()) detach(releaseCtx,link)
            if (!c.falls && falls.length) settle(c,falls,e)
        }})
    if (root.removed) return
    winds.add(root)
    if (follow) actor.actions.push(follow)
    resetOccupants(ctx,root)
}

function moveOut(ctx,link) {
    const {state,sim,roller,roundStats}=ctx
    const {target,wind}=link
    const grid=state.world?.grid ?? square
    const valid=state.world?.forcedMovement(target,state.combatants)
    let best
    for (const [x,y] of gridDirections(grid)) {
        let travel=0
        for (const {position,cost} of forcedSteps(grid,target.position,{x,y},2*wind.zone.radius+2*grid.feet)) {
            if ((travel+=cost)>=(best?.travel??Infinity) || valid && !valid(position)) break
            if (inside(state,wind,{position,size:target.size,etherealPlane:ethereal(target)})) continue
            best={position,travel}
            break
        }
    }
    if (best) {
        target.position=best.position
        sim.moved(state,target,roller,roundStats,best.travel)
    }
}

export function escapeWind(ctx,link) {
    const {actor,state,sim}=ctx
    const dc=link.action.srd.escapeDC
    const success=check(ctx,actor,"str",dc,{opponent:link.actor})>=dc
    actor.actionUses.Escape=(actor.actionUses.Escape??0)+1
    sim.emit(state,"escape",actor,{targetId:link.target.id,action:link.action.name,success})
    if (success) {
        detach(ctx,link)
        moveOut(ctx,link)
    }
    return link
}

export function helpWind(ctx) {
    const {actor,sim,state}=ctx
    for (const root of state.srdWhirlwinds) for (const [t,link] of root.bound) {
        if (actor===t || t.team!==actor.team || t.dead || !t.engaged || !canSee(ctx,actor,t) ||
            !nearby(ctx,actor,t,5)) continue
        if (!sim.spendTurnAction(actor)) return false
        return !!escapeWind(ctx,link)
    }
    return false
}
