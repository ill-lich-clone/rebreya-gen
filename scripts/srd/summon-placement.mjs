import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {body,EPS,HEX_SPACING,hitsBody,inBounds} from "../scene/geometry.mjs"
import {canSee,nearby} from "./core.mjs"

const ordinary={type:1,feet:5}

// Enumerate rings near the encounter rather than the entire map. Axial
// coordinates keep both staggered hex grids on their native cell centres.
export function* rings(grid,center,limit) {
    for(let r=0;r<=limit;r++) for(let x=-r;x<=r;x++) {
        const stride=Math.abs(x)===r ? 1 : 2*r
        for(let y=-r;y<=r;y+=stride) {
            let dx=x,dy=y
            if (grid.type>=4) { dx=x*HEX_SPACING;dy=y+x/2 }
            else if (grid.type>=2) { dx=x+y/2;dy=y*HEX_SPACING }
            yield {...center,x:center.x+dx,y:center.y+dy}
        }
    }
}

export function shapePlacement(state,who,occupants) {
    if (state.world) return state.world.placement(who,occupants)
    const grid=ordinary
    const phase=ethereal(who)
    const bodies=occupants.filter(t=>t.position && !t.srdIsolated && !t.dead && !t.excluded &&
        (!who.id || who.id!==t.id) && phase===ethereal(t)).map(t=>body(grid,t))
    return position=>{
        const p=body(grid,who,position)
        return !bodies.some(other=>hitsBody(p,p,other))
    }
}

export function fitsLevel(state,who,position) {
    const grid=state.world?.grid ?? ordinary
    const level=state.scene?.levels?.find(l=>l.id===(position.levelId || grid.defaultLevel))
    const z=position.elevation ?? 0
    return (!level || (level.bottom==null || z>=level.bottom-EPS) &&
        (level.top==null || z+who.depth*grid.feet<=level.top+EPS))
}

// Check a described volume, not just a region's bounding box. The cube
// must fit on its level, in the terrain and inside the spell range.
function waterColumn(region,floor) {
    const {water}=region
    if (!water && region.element!=="water") return
    const surface=water?.surface ?? region.top
    const base=region.bottom ?? floor
    const low=water && surface!=null ? Math.max(base,surface-water.depth) : base
    const high=Math.min(surface ?? low+(water?.depth ?? 10),region.top ?? Infinity)
    if (!(high>low)) return
    return {region,low,high}
}

function wet(column,p,width,height=width) {
    const {region,low}=column
    const [l,t,r,b]=region.bounds
    const x=Math.max(p.x,l),y=Math.max(p.y,t)
    const u=Math.min(p.x+width,r),v=Math.min(p.y+height,b)
    if (u-x<=EPS || v-y<=EPS) return false
    const point={levelId:p.levelId,elevation:low}
    if (region.shapes.length===1 && region.shapes[0].type==="rectangle" && !region.shapes[0].rotation)
        return region.contains({...point,x:(x+u)/2,y:(y+v)/2})
    for (const dx of [x+EPS,(x+u)/2,u-EPS]) for (const dy of [y+EPS,(y+v)/2,v-EPS])
        if (region.contains({...point,x:dx,y:dy})) return true
    return false
}

// Move a candidate cube up to the first dry interval in this column. A
// shallow pool or the gap between two vertically separated pools can matter.
function clearAir(p,cells,columns) {
    for (const column of columns) {
        if (column.low>=p.elevation+10-EPS) break
        if (column.high>p.elevation+EPS && wet(column,p,cells)) p.elevation=column.high
    }
}

export function elements(ctx,wanted) {
    const {state,actor,action}=ctx
    const grid=state.world?.grid ?? ordinary
    const result=new Map(),columns=[]
    const cells=10/grid.feet
    const levelId=actor.position.levelId ?? grid.defaultLevel
    const level=state.scene?.levels?.find(l=>l.id===levelId)
    const floor=level?.bottom ?? actor.position.elevation ?? 0
    if (!wanted || wanted==="air") result.set("air",columns)
    for(const r of state.world?.landmarks ?? []) {
        const column=waterColumn(r,floor)
        if (column && result.has("air")) {
            columns.push(column)
            const bounds=state.scene?.bounds
            // One convex water region can rule out the entire level.
            if (bounds && r.shapes.length===1 && r.shapes[0].type==="rectangle" &&
                column.low-floor<10-EPS && (level?.top??Infinity)-column.high<10-EPS &&
                [bounds.x,bounds.x+bounds.width].every(x=>[bounds.y,bounds.y+bounds.height].every(y=>
                    r.contains({x,y,levelId,elevation:column.low})))) result.delete("air")
        }
        const type=r.element || (r.water?.depth>=10 && "water")
        if (!type || type==="air" || wanted && wanted!==type) continue
        const [left,top,right,bottom]=r.bounds
        const low=column?.low ?? r.bottom ?? floor
        const high=column?.high ?? r.top
        if (right-left+EPS<cells || bottom-top+EPS<cells || high!=null && high-low+EPS<10) continue
        const reach=action.range/grid.feet+cells
        const startX=Math.max(left,actor.position.x-reach)
        const startY=Math.max(top,actor.position.y-reach)
        const endX=Math.min(right-cells,actor.position.x+reach)
        const endY=Math.min(bottom-cells,actor.position.y+reach)
        if (startX>endX+EPS || startY>endY+EPS) continue
        const cube={size:{width:cells,height:cells},depth:cells}
        const clear=state.world.placement(cube,[])
        const stride=Math.max(.5,cells/2)
        for (let i=0;i<=Math.ceil((endX-startX)/stride);i++) for (let j=0;j<=Math.ceil((endY-startY)/stride);j++) {
            const x=Math.min(startX+i*stride,endX),y=Math.min(startY+j*stride,endY)
            const position=cube.position={x,y,levelId:actor.position.levelId ?? grid.defaultLevel,elevation:low}
            if (!fitsLevel(state,cube,position) || !clear(position) || !nearby(ctx,actor,cube,action.range) ||
                antimagicAt(state,cube)) continue
            if (![EPS,cells/2,cells-EPS].every(dx=>[EPS,cells/2,cells-EPS].every(dy=>
                r.contains({...position,x:x+dx,y:y+dy})))) continue
            if (!result.has(type)) result.set(type,[])
            result.get(type).push({...cube})
        }
    }
    if (columns.length>1) columns.sort((a,b)=>a.low-b.low)
    return result
}

function submerged(world,shape,p,b) {
    if (!world.waterAt(shape)?.full) return false
    for(const x of [p.x-b.w+EPS,p.x+b.w-EPS]) for(const y of [p.y-b.h+EPS,p.y+b.h-EPS])
        if (!world.waterAt(shape,{...p,x,y})?.full) return false
    return true
}

export function findSpaces(ctx,anchor,meta,medium=null,source=null,{sightOnly=false,groundClear=false}={}) {
    const {state,actor,action,sim}=ctx
    if (!anchor.position || !actor.position) return
    const world=state.world, grid=world?.grid ?? ordinary
    if (meta.waterOnly && !world?.hasWater) return
    const depth=meta.depth ?? 1
    const shape={team:actor.team,creatureType:meta.kind,depth,size:{width:meta.width,height:meta.height}}
    const size=10/grid.feet
    const air=medium==="air" && {size:{width:size,height:size},depth:size}
    const center={...anchor.position}
    const span=Math.max(Math.abs(center.x-actor.position.x),Math.abs(center.y-actor.position.y))
    const scale=action.range/grid.feet
    if (span>scale) {
        center.x=actor.position.x+Math.round((center.x-actor.position.x)*scale/span)
        center.y=actor.position.y+Math.round((center.y-actor.position.y)*scale/span)
    }
    if (world) {
        center.levelId=actor.position.levelId || grid.defaultLevel
        const level=state.scene?.levels?.find(l=>l.id===center.levelId)
        // A flying enemy does not supply a floor below a wolf.
        center.elevation=level?.bottom ?? (groundClear ? actor.srdFlightFloor ?? 0 : actor.position.elevation ?? 0)
    }
    if (!fitsLevel(state,shape,center) || air && !fitsLevel(state,air,center)) return
    const guarded=state.srdAntimagic?.size && action.srd
    const allowed=shapePlacement(state,shape,state.combatants)
    const cubeFits=air && world?.placement(air,[])
    const range=action.range
    const reach=Math.max(Math.abs(actor.position.x-center.x),Math.abs(actor.position.y-center.y))
    const radius=Math.min(96,Math.ceil((reach+range/grid.feet+Math.max(actor.size.width,actor.size.height))*(grid.type>=2?1.6:1)))
    if (!Number.isFinite(radius)) return
    const positions=rings(grid,center,radius)
    const taken=[], places=[]
    if (groundClear) for (const o of state.srdObjects??[]) {
        if (o.position && !o.srdBanished && !o.srdAnimated && !o.destroyed && !ethereal(o)) taken.push(body(grid,o))
    }
    function fill(n) {
        while(places.length<n) {
            const step=positions.next()
            if (step.done) break
            const p=shape.position=step.value
            if (air && source?.length) {
                clearAir(p,size,source)
                if (!fitsLevel(state,air,p) || !fitsLevel(state,shape,p)) continue
            }
            if (!allowed(p)) continue
            const b=body(grid,shape)
            if (taken.some(t=>hitsBody(b,b,t))) continue
            if (sightOnly ? sim.distance(state,actor,shape)>range+EPS : !nearby(ctx,actor,shape,range)) continue
            if (!canSee(ctx,actor,shape) || guarded && antimagicAt(state,shape)) continue
            if (meta.waterOnly && !submerged(world,shape,p,b)) continue
            if (!air && source && !source.some(c=>sim.distance(state,shape,c)<=10+EPS)) continue
            if (air && world && (!inBounds(state.scene.bounds,body(grid,air,p)) || !cubeFits(p))) continue
            if (guarded && air) {
                air.position=p
                if (antimagicAt(state,air)) continue
            }
            taken.push(b)
            places.push({...p})
        }
        return places
    }
    return fill(1).length ? fill : undefined
}
