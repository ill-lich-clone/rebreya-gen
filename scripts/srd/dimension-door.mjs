import {overCapacity} from "./enhance-ability.mjs"
import {avoidDanger} from "./compulsion.mjs"
import {body,EPS,hitsBody} from "../scene/geometry.mjs"
import {gridDirections} from "../scene/path.mjs"
import {canSee,damage,has,srdCanTarget} from "./core.mjs"
import {canExitCage} from "./force-fields.mjs"

const ordinary={type:1,feet:5}
const hurt=t=>t.currentHP<=t.maxHP/3
const rank=t=>t.srd?.sizeRank ?? Math.ceil(Math.max(t.size?.width||1,t.size?.height||1))+1
const point=(t,position)=>({position,size:t.size,depth:t.depth})
const overlapping=(grid,t,position,other)=>{
    const b=body(grid,t,position)
    return hitsBody(b,b,body(grid,other))
}

function companion(ctx) {
    const {actor,state,action,sim}=ctx
    let best
    for (const t of state.combatants) {
        if (t===actor || t.team!==actor.team || t.engaged===false || t.dead || t.excluded || !t.position ||
            !t.currentHP || overCapacity(t) || t.srdOrder && t.srdOrder.team!==t.team ||
            rank(t)>rank(actor) || has(t,"unconscious") || !srdCanTarget(actor,t,action) ||
            sim.distance(state,actor,t)>5+EPS || state.world?.lineOfEffect(actor,t)===false || !canSee(ctx,actor,t)) continue
        if (action.srd.passengerId) {
            if (t.id===action.srd.passengerId) return t
        } else if (hurt(t) && (!best || t.currentHP*best.maxHP<best.currentHP*t.maxHP)) best=t
    }
    return best
}

function place(state,t,occupants) {
    if (state.world) return state.world.placement(t,occupants)
    return p=>!occupants.some(o=>o!==t && !o.dead && !o.excluded && !o.srdIsolated && o.position &&
        overlapping(ordinary,t,p,o))
}

function inReach({actor,state,action,sim},p) {
    if (![p.x,p.y,p.elevation ?? 0].every(Number.isFinite) || p.levelId!==actor.position.levelId) return false
    const level=state.scene?.levels?.find(l=>l.id===p.levelId)
    if (level?.bottom!=null && (p.elevation ?? 0)<level.bottom ||
        level?.top!=null && (p.elevation ?? 0)+(actor.depth || 1)*state.world.grid.feet>level.top+EPS) return false
    const dist=sim.distance(state,actor,point(actor,p))
    return dist>EPS && dist<=action.range+EPS
}

// Probe a bounded number of rays, using the scene grid and one obstacle
// index for the cast. Only information available to the caster enters here.
export function dimensionPlan(ctx,deciding=false) {
    const {actor,state,action,sim}=ctx
    if (!actor.position || overCapacity(actor)) return
    const ally=companion(ctx)
    const explicit=action.srd.destination
    if (action.srd.passengerId && !ally || deciding && !explicit && !hurt(actor) && !ally) return
    const grid=state.world?.grid ?? ordinary, directions=gridDirections(grid)
    const seen=[],foes=[]
    for (const t of state.combatants) {
        if (t===actor || t===ally || t.dead || t.excluded || !t.position || t.srdIsolated || !canSee(ctx,actor,t)) continue
        seen.push(t)
        if (t.team!==actor.team && t.team!=="neutral" && t.engaged!==false && t.currentHP>0) foes.push(t)
    }
    if (!explicit && !foes.length) return
    for (const t of state.srdObjects ?? [])
        if (t.position && !t.srdBanished && canSee(ctx,actor,t)) seen.push(t)
    const danger=!explicit && avoidDanger(state,actor,true)
    const risk=ally && !explicit && avoidDanger(state,ally,true)
    const accepts=place(state,actor,explicit?[]:seen)
    const beside=ally && place(state,ally,seen)
    const escort=p=>{
        if (!ally) return
        const w=Math.max(actor.size.width,1),h=Math.max(actor.size.height,1)
        const stride=grid.type===0?2:1
        for (const [dx,dy] of directions) {
            const q={...p,x:p.x+dx*stride*(dx<0?ally.size.width:w),y:p.y+dy*stride*(dy<0?ally.size.height:h)}
            if (!beside(q) || risk && risk(body(grid,ally,q)) || overlapping(grid,actor,p,point(ally,q))) continue
            const a=point(actor,p),t=point(ally,q)
            if (sim.distance(state,a,t)<=Math.max(5,grid.feet)+EPS && state.world?.lineOfEffect(a,t)!==false) return q
        }
    }
    if (explicit) {
        const destination={...actor.position,...explicit}
        if (!inReach(ctx,destination) || !accepts(destination)) return
        const seat=escort(destination)
        if (action.srd.passengerId && !seat) return
        return {destination,ally:seat?ally:null,seat}
    }
    function safety(t) {
        let nearest=Infinity
        for (const f of foes) nearest=Math.min(nearest,sim.distance(state,t,f))
        return nearest
    }
    const unsafe=danger && danger(body(grid,actor)) || risk && risk(body(grid,ally))
    const start=unsafe ? -Infinity : Math.min(safety(actor),ally?safety(ally):Infinity)
    if (deciding && start>=60) return
    let best,fallback,value=start
    const far=Math.min(action.range,state.world?Infinity:60)
    const steps=grid.type===0?2:1
    const radii=new Set([30,60,15,10,5,90,120,180,250,375,far].map(n=>Math.floor(Math.min(n,far)/grid.feet)*steps))
    function probe(dx,dy) {
        const p={...actor.position,x:actor.position.x+dx,y:actor.position.y+dy}
        if (!inReach(ctx,p) || !accepts(p) || danger && danger(body(grid,actor,p))) return
        const distance=safety(point(actor,p))
        if (distance<=value+EPS) return
        const seat=escort(p)
        if (ally && !seat) {
            if (!action.srd.passengerId && (!fallback || distance>fallback.distance)) fallback={destination:p,distance}
            return
        }
        const score=seat?Math.min(distance,safety(point(ally,seat))):distance
        if (score<=value+EPS) return
        value=score
        best={destination:p,ally,seat}
    }
    for (const radius of radii) {
        for (const [dx,dy] of directions) probe(dx*radius,dy*radius)
        if (value>=60) break
    }
    // A small room can fit entirely between rays. Sample a constant
    // neighbourhood in grid coordinates, including staggered hex grids.
    if (!best && state.world) {
        const hex=grid.type>=2
        const [ax,ay]=directions[0], [bx,by]=directions[2]
        for (let x=-5;x<=5;x++) for (let y=-5;y<=5;y++) {
            if (hex) {
                if (Math.abs(x+y)<=5 && x && y && x+y) probe(ax*x+bx*y,ay*x+by*y)
            } else if (x && y && (grid.diagonals===6 || Math.abs(x)!==Math.abs(y))) probe(x,y)
        }
    }
    return best ?? (hurt(actor)?fallback:undefined)
}

export function teleport(ctx) {
    const {state,actor,sim,roller,roundStats,transferPlan:plan}=ctx
    if (!plan || !canExitCage(ctx,actor,plan.destination)) return
    const ally=plan.ally && canExitCage(ctx,plan.ally,plan.seat) ? plan.ally : null
    // Check hidden occupants only after spending the slot. The unused seat
    // of a passenger who failed the cage save cannot block the caster.
    const occupied=state.combatants.filter(t=>t!==actor && t!==ally)
    for (const t of state.srdObjects ?? []) if (t.position && !t.srdBanished) occupied.push(t)
    if (!place(state,actor,occupied)(plan.destination) || ally && !place(state,ally,occupied)(plan.seat)) {
        const amount=roller.roll("4d6")
        sim.log(state,actor.name+" — место переноса занято")
        damage(ctx,actor,amount,"force")
        if (ally) damage(ctx,ally,amount,"force")
        return
    }
    actor.position=plan.destination
    if (ally) ally.position=plan.seat
    sim.moved(state,actor,roller,roundStats,0)
    if (ally) sim.moved(state,ally,roller,roundStats,0)
}
