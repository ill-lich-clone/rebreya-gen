import { canSee, effect } from "./core.mjs"

const speed={"spiritual-weapon":20,"arcane-sword":20}
export const projected = key => Object.hasOwn(speed,key)

export function withinReach({state,sim},origin,target) {
    return sim.distance(state,origin,target)<=5 && state.world?.lineOfEffect(origin,target)!==false
}

// The position is owned by this particular casting, never by a world token.
// The sphere needs an unoccupied spot, but a spectral weapon can
// share a square. Only the initial placement uses the spell's casting range.
export function placement(ctx,target) {
    const {state,actor,action,sim}=ctx
    const sphere=action.srd.key==="flaming-sphere" || action.srd.key==="dust-devil"
    if (!target.position) return {}
    if (!sphere && sim.distance(state,actor,target)<=action.range) return {...target.position}
    const {x,y}=target.position
    for (const [dx,dy] of [[-1,0],[0,-1],[1,0],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]]) {
        const position={...target.position,x:x+dx,y:y+dy}
        const point={position,flying:true,size:{width:1,height:1}}
        if (sim.distance(state,actor,point)>action.range || !withinReach(ctx,point,target)) continue
        if (action.srd.key==="dust-devil" && !state.world && state.combatants.some(t=>!t.dead && t.position?.x===position.x && t.position.y===position.y)) continue
        if (state.world && (!state.world.lineOfEffect(actor,point) || !canSee(ctx,actor,point) ||
            !state.world.canPlace(point,position,sphere ? state.combatants : []))) continue
        return position
    }
}

function walk(ctx,origin,target,feet) {
    const {state,actor,key}=ctx
    if (!state.world) {
        while (feet>=5 && !withinReach(ctx,origin,target)) {
            const p=origin.position
            origin.position={...p,x:p.x+Math.sign(target.position.x-p.x),y:p.y+Math.sign(target.position.y-p.y)}
            feet-=5
        }
        return
    }
    const path=state.world.path(origin,target,5,[])
    for(const step of path) {
        if (step.doorId || step.teleport || step.cost>feet) break
        const position={...origin.position,x:step.x,y:step.y,elevation:step.elevation ?? origin.position.elevation}
        const point={...origin,position}
        if (key==="arcane-sword" && !canSee(ctx,actor,point)) break
        origin.position=position
        feet-=step.cost
    }
}

export function moveProjection(ctx,target) {
    const {actor,action,key,state,sim}=ctx
    const entry=effect(actor,key)
    if (!entry) return
    if (!action.srd.follow) entry.position=placement(ctx,target)
    if (!entry.position) return
    const origin={id:entry.id,position:entry.position,size:{width:1,height:1},flying:true}
    if (action.srd.follow && !withinReach(ctx,origin,target)) walk(ctx,origin,target,speed[key])
    entry.position=origin.position
    const attacks=withinReach(ctx,origin,target)
    sim.emit(state,"spellPosition",actor,{key,point:{...entry.position},targetId:target.id,attacks})
    if (attacks) return origin
}

export function compareReach(ctx,origin,key,a,b) {
    const {sim,state}=ctx
    const da=sim.distance(state,origin,a), db=sim.distance(state,origin,b)
    const reach=speed[key]+5
    if ((da<=reach)!==(db<=reach)) return da<=reach?-1:1
    if (da>reach) return da-db
    return a.currentHP-b.currentHP || da-db
}
