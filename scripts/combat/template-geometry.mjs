import { body, distance } from "../scene/geometry.mjs"

const epsilon=.001
const offsets=Array.from({length:10},(_,i)=>(i+.5)/10)
const corner=Math.SQRT1_2+epsilon

// Templates use centres in grid units and absolute Foundry elevation in feet.
// Token positions, including the point tokens used for noise, are top-left.
export function templateCenter(token,grid) {
    const {x,y,levelId,elevation}=body(grid,token)
    return {x,y,levelId,elevation}
}
export function pointPosition(point,grid) {
    const {w,h}=body(grid,{},point)
    return {...point,x:point.x-w,y:point.y-h}
}

// Pick a point, not the whole target's range. A large creature can
// straddle the maximum distance or have its centre behind cover.
export function strikePlacements(actor,targets,grid,world,range,sizeCells) {
    const caster=body(grid,actor), result=[]
    for (const target of targets) {
        const token=body(grid,target)
        const accept=(x,y)=>{
            const center={x,y,elevation:token.elevation,levelId:token.levelId}
            const position=pointPosition(center,grid)
            const impact=body(grid,{},position)
            if (distance(grid,caster,impact)>range+epsilon) return false
            const spot={position,srdEffects:actor.srdEffects}
            if (world && (!world.canSee(actor,spot) || !world.lineOfEffect(actor,spot,true))) return false
            result.push({shape:"sphere",sizeCells,center,proximity:{grid,impact}})
            return true
        }
        if (accept(token.x,token.y)) continue
        const dx=Math.max(0,token.w-.5),dy=Math.max(0,token.h-.5)
        if (!dx && !dy) continue
        const x=Math.max(-dx,Math.min(dx,caster.x-token.x))
        const y=Math.max(-dy,Math.min(dy,caster.y-token.y))
        if (accept(token.x+x,token.y+y)) continue
        // The front edge may be obstructed while a corner is exposed.
        for (const [u,v] of [[-dx,-dy],[-dx,dy],[dx,-dy],[dx,dy]]) {
            if ((u!==x || v!==y) && accept(token.x+u,token.y+v)) break
        }
    }
    return result
}

export function directionTo(origin,point,feet) {
    const dx=point.x-origin.x, dy=point.y-origin.y, dz=(point.elevation-origin.elevation)/feet
    const length=Math.hypot(dx,dy,dz)
    return length ? {x:dx/length,y:dy/length,z:dz/length} : {x:1,y:0,z:0}
}

export function templateBody(target) {
    return {target,position:target.position,width:Math.max(1,Math.round(target.size?.width||1)),
        height:Math.max(1,Math.round(target.size?.height||1)),depth:Math.max(1,Math.ceil(target.depth||1))}
}

// Preserve the arena's strict majority of a 10 × 10 cell sample. Test the
// envelope first, and stop once either a majority or 50 misses are certain.
function covered(x,y,z,t,radius) {
    const dx=x+.5, dy=y+.5
    const line=t.shape==="line", cone=t.shape==="cone", cube=t.shape==="cube"
    const vector=t.direction
    if (!line && (Math.abs(dx)>radius+.5 || Math.abs(dy)>radius+.5)) return false
    if (line) {
        const along=dx*vector.x+dy*vector.y+z*vector.z
        if (along < -corner || along>t.sizeCells+corner ||
            dx*dx+dy*dy+z*z-along*along>(t.widthCells/2+corner)**2) return false
    }
    const r2=(radius+epsilon)**2, width2=line?(t.widthCells/2+epsilon)**2:0
    if (!line && !cone && !cube) {
        const minX=Math.max(0,Math.abs(dx)-.5), minY=Math.max(0,Math.abs(dy)-.5)
        if (minX*minX+minY*minY>r2) return false
        if ((Math.abs(dx)+.5)**2+(Math.abs(dy)+.5)**2<=r2) return true
    }
    let hits=0,misses=0
    for (const oy of offsets) for(const ox of offsets) {
        const a=x+ox,b=y+oy
        let inside
        if (line || cone) {
            const along=a*vector.x+b*vector.y+z*vector.z
            const length2=a*a+b*b+z*z
            inside=line ? along>=-epsilon && along<=t.sizeCells+epsilon && length2-along*along<=width2 :
                length2<=r2 && (length2<=epsilon*epsilon || along>=t.cosHalfAngle*Math.sqrt(length2))
        } else {
            inside=cube ? Math.abs(a)<=radius+epsilon && Math.abs(b)<=radius+epsilon : a*a+b*b<=r2
        }
        if (inside) { if (++hits>50) return true }
        else if (++misses>=50) return false
    }
    return false
}

export function intersectsTemplate(token,t,feet) {
    const center=t.center ?? t.origin
    const p=token.position
    if (p.levelId && center.levelId && p.levelId!==center.levelId) return false
    // "Within N feet of a point" measures to the nearest occupied layer,
    // including points right on the boundary. It is not a template fill test.
    if (t.proximity) {
        const {grid,impact}=t.proximity
        const other=body(grid,token.target)
        other.elevation=Math.max(other.elevation,Math.min(impact.elevation,other.elevation+(token.depth-1)*feet))
        return distance(grid,impact,other)<=t.sizeCells*feet+epsilon
    }
    // Occupied layers start at the token's elevation and advance by one grid
    // interval. A multi-layer body is affected if any occupied layer is hit.
    const bottom=((p.elevation??0)-(center.elevation??0))/feet
    const x=p.x-center.x,y=p.y-center.y
    const max=t.shape==="cube" ? t.sizeCells/2 : t.sizeCells
    for(let h=0;h<token.depth;h++) {
        const z=bottom+h
        let radius=max
        if(t.shape==="cylinder") {
            if (z< -epsilon || z>=t.heightCells) continue
        } else if (Math.abs(z)>max+epsilon && t.shape!=="line") continue
        if (t.shape==="sphere" && z) radius=Math.sqrt(Math.max(0,max*max-z*z))
        for(let a=0;a<token.width;a++) for(let b=0;b<token.height;b++) {
            if (covered(x+a,y+b,z,t,radius)) return true
        }
    }
    return false
}

// Choose an exposed face of a self-originating cube. Each horizontal
// alignment keeps the caster on the boundary and outside the affected cells.
export function adjacentCubes(actor,grid,sizeCells) {
    const origin=body(grid,actor)
    const half=sizeCells/2
    const placements=[]
    function add(x,y,elevation=origin.elevation) {
        placements.push({shape:"cube",sizeCells,center:{x,y,elevation,levelId:origin.levelId}})
    }
    for(const sign of [-1,1]) {
        for(let i=0;i<Math.ceil(sizeCells);i++) {
            const offset=i-(Math.ceil(sizeCells)-1)/2
            add(origin.x+sign*(origin.w+half),origin.y+offset)
            add(origin.x+offset,origin.y+sign*(origin.h+half))
        }
        const dz=sign>0 ? origin.depth-grid.feet : 0
        add(origin.x,origin.y,origin.elevation+dz+sign*(half+.5)*grid.feet)
    }
    return placements
}
