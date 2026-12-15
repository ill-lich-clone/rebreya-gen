import {writAura} from "../origins/law.mjs"
import {shieldCover} from "../origins/shields.mjs"
import {inside} from "../srd/core.mjs"
import {body,distance,hitsBody} from "./geometry.mjs"

// Only the designated creature interacts with an interposing hand. Multiple
// casters can protect themselves; cover and difficult terrain do not stack.
export function handCover(source,target) {
    if (source?.srdGuards) for (const e of source.srdGuards)
        if (e.screen && e.guard.id===source.id && e.actor.id===target?.id) return 2
    return 0
}
export function coverBetween(state,source,target) {
    let cover=state?.world?.cover?.(source,target) ?? handCover(source,target)
    if(cover<2 && source!==target && state?.shieldBearers && shieldCover(state,target))cover=2
    if(cover<2 && source!==target && state?.srdZones?.some(e=>e.zone.halfCover && inside(state,e,target)))cover=2
    if(target?.coveringFire && source!==target)cover=cover<2?2:cover<5?5:Infinity
    if(target?.originShell?.trait.cover && source!==target)cover=Math.max(cover,target.originShell.trait.ac)
    if(target?.originWrit && source!==target){
        const modifier=writAura(target)
        if(modifier)return modifier<0?cover+modifier:Math.max(cover,modifier)
    }
    return cover
}

export function interpositions(grid,actor) {
    const strength=actor.srd?.strength ?? 10+2*(actor.abilityMods?.str ?? 0)
    const block=[],slow=[]
    for (const e of actor.srdGuards) {
        if (e.guard.id!==actor.id) continue
        const cells=body(grid,e.hand)
        if (strength>e.hand.strength) slow.push(cells)
        else block.push(cells)
    }
    return {block,slow}
}

export function blocked(guards,a,b) {
    return guards.block.some(cell=>hitsBody(a,b,cell) && (hitsBody(b,b,cell) || !hitsBody(a,a,cell)))
}

const grid={type:1,feet:5}
export function guardedMove(actor,from,to,budget=Infinity,pace) {
    const guards=actor.srdGuards && interpositions(grid,actor)
    const dx=to.x-from.x,dy=to.y-from.y
    const n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy)))
    let position=from,a=body(grid,actor,from),cost=0
    const ignore=actor.srd?.wards?.freeAction || actor.srdEffects?.some(e=>e.key==="freedom-of-movement")
    for(let i=1;i<=n;i++){
        const next=i===n ? to : {...from,x:from.x+Math.round(i*dx/n),y:from.y+Math.round(i*dy/n)}
        const b=body(grid,actor,next)
        if (guards && blocked(guards,a,b)) break
        let step=!ignore && guards?.slow.some(cell=>hitsBody(b,b,cell)) ? 2 : 1
        if(pace?.some(z=>z.anchor.team===actor.team && distance(grid,body(grid,z.anchor),b)<=z.radius))step/=2
        if (cost+step>budget) break
        cost+=step
        position=next
        a=b
    }
    return {position,cost}
}
