import {validMonsterTransfer} from "../combat/monster-origin.mjs"
import {body,distance,EPS,hitsBody} from "../scene/geometry.mjs"
import {gridDirections} from "../scene/path.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {canSee,has,srdCanTarget} from "./core.mjs"
import {avoidDanger} from "./compulsion.mjs"
import {checkFlight,setAirborne} from "./flight.mjs"
import {settleFalls} from "./falling.mjs"
import {canExitCage} from "./force-fields.mjs"
import {fitsLevel,rings,shapePlacement} from "./summon-placement.mjs"

const ordinary={type:1,feet:5,diagonals:0}
const hurt=t=>t.currentHP<=t.maxHP/3
const at=(t,position)=>({position,size:t.size,depth:t.depth,etherealPlane:ethereal(t)})
const available=t=>t.position && !t.excluded && !t.dead && !t.srdIsolated && !t.srdBanished

// This transfer is a monster power. There is no spell slot, scatter roll,
// forced march along the route, or attack during the jump.
function scan(ctx,unicorn) {
    const {state,actor,action,sim}=ctx
    const occupants=[],foes=[],friends=[]
    let closest,range=Infinity
    for (const t of state.combatants) {
        if (t===actor || !available(t) || !canSee(ctx,actor,t)) continue
        occupants.push(t)
        if (t.engaged===false || !t.currentHP || t.team==="neutral") continue
        const d=sim.distance(state,actor,t)
        if (t.team!==actor.team) {
            foes.push(t)
            if (d<range) {range=d;closest=t}
        } else if (unicorn && d<=5+EPS && !t.srdUncontrolled && (!t.srdOrder || t.srdOrder.team===t.team) &&
            !has(t,"unconscious") && srdCanTarget(actor,t,action) && state.world?.lineOfEffect(actor,t)!==false)
            friends.push(t)
    }
    for (const o of state.srdObjects??[])
        if (available(o) && !o.destroyed && !o.srdAnimated && canSee(ctx,actor,o)) occupants.push(o)
    return {occupants,foes,closest,range,friends}
}

function safer(ctx,grid,accept,risk,foes,range) {
    const {state,actor,action,sim}=ctx
    const directions=gridDirections(grid)
    const start=actor.position
    let best=range,point
    for (const feet of [60,30,15,10,5,90,120]) {
        if (feet>action.range) continue
        const cells=Math.max(1,Math.floor(feet/grid.feet))*(grid.type===0?2:1)
        for (const [dx,dy] of directions) {
            const p={...start,x:start.x+dx*cells,y:start.y+dy*cells}
            const shape=at(actor,p)
            let distance=Infinity
            for (const foe of foes) distance=Math.min(distance,sim.distance(state,shape,foe))
            if (distance<=best+EPS || !accept(p) || risk?.(body(grid,actor,p))) continue
            best=distance
            point=p
        }
        if (best>=60) break
    }
    return point
}

function approach(ctx,grid,accept,risk,enemy,range,reach) {
    const {state,actor,action,sim}=ctx
    const from=actor.position,to=enemy.position
    const scale=Math.min(1,action.range/range)
    const center={...from,x:from.x+Math.round((to.x-from.x)*scale),y:from.y+Math.round((to.y-from.y)*scale)}
    if (actor.flying) center.elevation=to.elevation??0
    let best=range,point
    // Bounded even when every square around the enemy is walled off.
    for (const p of rings(grid,center,4)) {
        const shape=at(actor,p)
        const d=sim.distance(state,shape,enemy)
        if (d>=best-EPS || !accept(p) || risk?.(body(grid,actor,p)) ||
            state.world?.lineOfEffect(shape,enemy)===false) continue
        if (d<=reach+EPS) return p
        best=d
        point=p
    }
    return point
}

function companions(ctx,grid,occupants,friends,destination) {
    const {actor,action,state,sim}=ctx
    const ids=action.srd.passengerIds
    const chosen=ids ? ids.map(id=>friends.find(t=>t.id===id)) :
        friends.filter(hurt).sort((a,b)=>a.currentHP/a.maxHP-b.currentHP/b.maxHP).slice(0,3)
    const seats=[]
    const occupied=[body(grid,actor,destination)]
    for(const t of chosen) {
        if (!t) return
        const allowed=shapePlacement(state,t,occupants)
        const danger=!ids && avoidDanger(state,t,true)
        let seat
        for(const p of rings(grid,destination,4)) {
            const shape=at(t,p)
            if (!fitsLevel(state,t,p) || sim.distance(state,at(actor,destination),shape)>5+EPS ||
                !allowed(p) || antimagicAt(state,shape)) continue
            const b=body(grid,t,p)
            if (occupied.some(v=>hitsBody(b,b,v)) || danger && danger(b)) continue
            occupied.push(b)
            seat=p
            break
        }
        if (seat) seats.push({actor:t,position:seat})
        else if (ids) return
    }
    return seats
}

export function planMonsterTransfer(ctx) {
    const {actor,action,state,sim}=ctx
    if (!available(actor) || !validMonsterTransfer(action)) return
    const grid=state.world?.grid??ordinary
    const explicit=action.srd.destination, unicorn=action.srd.teleport==="unicorn"
    const {occupants,foes,closest,range,friends}=scan(ctx,unicorn)
    if (!explicit && !closest) return
    const rescuing=unicorn && (action.srd.passengerIds?.length || friends.some(hurt))
    const escape=rescuing || has(actor,"grappled") || hurt(actor)
    let reach=5
    if (!explicit) {
        if (escape) {
            if (range>=60) return
        } else {
            if (unicorn || actor.srdLastTransfer===state.round) return
            for (const a of actor.actions) if (a.type==="attack" && !a.disabled && a.actionSlot==="action" &&
                !a.tags.includes("ranged")) reach=Math.max(reach,a.range||5)
            const walk=action.actionSlot==="legendary" ? 0 : sim.availableMovement(actor)
            if (range<=reach+walk+EPS && state.world?.lineOfEffect(actor,closest)!==false) return
        }
    }
    const allowed=shapePlacement(state,actor,occupants)
    // Measure displacement, not the gap between two large footprints.
    const origin=body(grid,actor.position)
    const accept=p=>{
        if (p.levelId!==actor.position.levelId || !fitsLevel(state,actor,p) || !allowed(p)) return false
        const shape=at(actor,p)
        return distance(grid,origin,body(grid,p))<=action.range+EPS && !antimagicAt(state,shape) &&
            (unicorn && explicit || canSee(ctx,actor,shape))
    }
    const risk=!explicit && avoidDanger(state,actor,true)
    let destination
    if (explicit) {
        const a=actor.position,p={...a,x:explicit.x,y:explicit.y}
        if (explicit.elevation!=null) p.elevation=explicit.elevation
        if (explicit.levelId!=null) p.levelId=explicit.levelId
        if (p.x===a.x && p.y===a.y && (p.elevation??0)===(a.elevation??0) || !accept(p)) return
        destination=p
    } else destination=escape ? safer(ctx,grid,accept,risk,foes,range) :
        approach(ctx,grid,accept,risk,closest,range,reach)
    if (!destination) return
    const seats=unicorn ? companions(ctx,grid,occupants,friends,destination) : []
    if (!seats || !explicit && unicorn && !seats.length && !hurt(actor) && !has(actor,"grappled")) return
    return {members:[{actor,position:destination},...seats],score:explicit?150:escape?65+seats.length*4:55}
}

export function monsterTransfer(ctx) {
    const {actor,sim,state,roller,roundStats,jumpPlan}=ctx
    if (!jumpPlan || !canExitCage(ctx,actor,jumpPlan.members[0].position)) return
    const moves=jumpPlan.members.filter(m=>m.actor===actor || canExitCage(ctx,m.actor,m.position))
    // Resolve previously unseen obstacles only after paying. No traveler
    // changes position until the full group has a free destination.
    const occupants=state.combatants.filter(t=>available(t) && !moves.some(m=>m.actor===t))
    for (const o of state.srdObjects??[]) if (available(o) && !o.destroyed && !o.srdAnimated) occupants.push(o)
    for (const m of moves) if (!shapePlacement(state,m.actor,occupants)(m.position)) {
        sim.log(state,actor.name+" — место телепортации занято")
        return
    }
    actor.srdLastTransfer=state.round
    for (const m of moves) {
        m.actor.position=m.position
        m.actor.srdRunUp=null
        if (state.turn?.actor===m.actor) state.turn.run=null
    }
    const floor=state.scene?.levels?.find(l=>l.id===(actor.position.levelId ?? state.world?.grid?.defaultLevel))?.bottom ?? 0
    const landing={...ctx,falls:[]}
    for (const {actor:t} of moves) {
        setAirborne(t,floor)
        sim.moved(state,t,roller,roundStats,0)
        if (t.flying) checkFlight(landing,t)
    }
    if (landing.falls.length) settleFalls(ctx,landing.falls)
}
