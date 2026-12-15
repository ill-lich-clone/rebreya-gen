import {body,EPS,hitsWall,inBounds,wallIntersection} from "../scene/geometry.mjs"
import {canReact,save,takeReaction} from "./core.mjs"

// Client input is a chain of scene positions. Work exclusively in grid
// coordinates after the initial conversion. A closed loop is legal.
export function wallPath(ctx,key) {
    const {state,action,actor}=ctx
    const path=action.srd.wallPath, grid=state.world?.grid ?? {type:1,feet:5}
    const panels=key==="wall-of-ice" || key==="wall-of-stone"
    const limit=panels || key==="blade-barrier" ? 100 : key==="prismatic-wall" ? 90 : key==="wind-wall" ? 50 : 60
    if (!Array.isArray(path) || path.length<2 || path.length>51) return
    const result=[]
    let prev,total=0
    for (const value of path) {
        if (!Array.isArray(value) || value.length!==2 || !value.every(Number.isFinite)) return
        const p={...actor.position,x:value[0],y:value[1]}
        const point=body(grid,p)
        if (state.scene && !inBounds(state.scene.bounds,point)) return
        if (!prev && (ctx.sim.distance(state,actor,{position:p})>action.range ||
            state.world?.lineOfEffect?.(actor,{position:p})===false)) return
        if (prev) {
            const dx=point.x-prev.x,dy=point.y-prev.y
            const length=Math.hypot(dx,dy)*grid.feet
            total+=length
            if (length<EPS || total>limit+EPS || panels && Math.abs(length/10-Math.round(length/10))>EPS) return
            const count=panels?Math.round(length/10):1
            for (const existing of result) {
                if (wallIntersection(prev,point,{c:existing})!==null) return
                const [x,y,u,v]=existing
                if (Math.abs(dx*(v-y)-dy*(u-x))<EPS && Math.abs((prev.x-x)*dy-(prev.y-y)*dx)<EPS) {
                    const t1=(x-prev.x)*dx+(y-prev.y)*dy,t2=(u-prev.x)*dx+(v-prev.y)*dy
                    if (Math.max(t1,t2)>EPS && Math.min(t1,t2)<dx*dx+dy*dy-EPS) return
                }
            }
            for (let i=0;i<count;i++) result.push([prev.x+dx*i/count,prev.y+dy*i/count,
                prev.x+dx*(i+1)/count,prev.y+dy*(i+1)/count])
        }
        prev=point
    }
    return result
}

function contains(segments,p) {
    let within=false
    for(const [x,y,u,v] of segments)
        if ((y>p.y)!==(v>p.y) && p.x<x+(u-x)*(p.y-y)/(v-y)) within=!within
    return within
}

export function wallEnclosure(ctx,placement) {
    const {state,sim}=ctx, {grid,sections,q}=placement
    const lines=sections.map(s=>s.c), start=lines[0], end=lines.at(-1)
    if (start[0]!==end[2] || start[1]!==end[3]) {
        const supports=state.scene?.walls?.filter(w=>w.move && (!w.door || !state.world.doors.get(w.id)))
        if (!supports?.length) return {lines,targets:[]}
        const a={x:start[0],y:start[1]}, b={x:end[2],y:end[3]}
        const touches=(w,p)=>{
            const [x,y,u,v]=w.c
            return Math.abs((p.x-x)*(v-y)-(p.y-y)*(u-x))<=EPS &&
                (p.x-x)*(p.x-u)+(p.y-y)*(p.y-v)<=EPS
        }
        if (!supports.some(w=>touches(w,a) && touches(w,b))) return {lines,targets:[]}
        lines.push([b.x,b.y,a.x,a.y])
    }
    const targets=state.combatants.filter(t=>{
        if (!t.position || !canReact(t) || !sim.canAct(t) || t.speed<=0) return false
        const p=body(grid,t)
        return p.levelId===q.levelId && contains(lines,p) && p.elevation<q.elevation+sections[0].height &&
            p.elevation+p.depth>q.elevation
    })
    return {lines,targets}
}
export function escapeClosingWall(ctx,{grid,sections,enclosure}) {
    const {state,sim}=ctx,{targets,lines}=enclosure
    for (const t of targets) {
        if (!save(ctx,t,"dex",ctx.action.saveDC,{ignoreCover:true})) continue
        const clear=state.world?.forcedMovement?.(t,state.combatants)
        let landing
        for(let d=1;!landing && d*grid.feet<=t.speed;d++) {
            for (const [x,y] of [[-1,0],[1,0],[0,1],[0,-1],[-1,1],[1,-1],[-1,-1],[1,1]]) {
                const dest={...t.position,x:t.position.x+x*d,y:t.position.y+y*d}
                const b=body(grid,t,dest)
                if (contains(lines,b) || sections.some(s=>hitsWall(b,b,s)) ||
                    clear && !clear(dest) || sim.distance(state,t,{position:dest})>t.speed) continue
                landing=dest
                break
            }
        }
        if (!landing || !takeReaction(t)) continue
        const before=t.position
        if (sim.resolveOpportunityAttacks(state,t,before,landing,ctx.roller,ctx.roundStats)===false || !sim.canAct(t)) continue
        t.position=landing
        sim.moved(state,t,ctx.roller,ctx.roundStats,sim.distance(state,{position:before},t))
    }
}

// The wall is not yet in the world. A candidate must clear all of its
// bends and fit among the pre-existing obstacles, including other bodies.
export function displaceFromWall(ctx,placement,t) {
    const {grid,sections,p,q}=placement
    const {state,sim}=ctx
    const b=body(grid,t)
    const hit=sections.find(s=>s.hp && hitsWall(b,b,s))
    if (!hit) return
    const across=Math.abs(hit.c[3]-hit.c[1])>=Math.abs(hit.c[2]-hit.c[0]) ? "x" : "y"
    const along=across==="x"?"y":"x"
    const sign=Math.sign(q[across]-p[across])||1
    const width=Math.ceil(2*Math.max(b.w,b.h))
    const valid=state.world?.placement?.(t,state.combatants)
    for(let d=1;d<=width+2;d++) {
        for(const side of [sign,-sign]) for(let n=0;n<=d;n++) {
            for(const delta of n?[n,-n]:[0]) {
                const pos={...t.position,[across]:t.position[across]+side*d,[along]:t.position[along]+delta}
                const a=body(grid,t,pos)
                if (sections.some(s=>s.hp && hitsWall(a,a,s)) || valid && !valid(pos) ||
                    state.world?.lineOfEffect(t,{position:pos,size:t.size},true)===false) continue
                t.position=pos
                sim.moved(state,t,ctx.roller,ctx.roundStats,0)
                return
            }
        }
    }
    // An entirely enclosed body must not become permanently embedded.
    for(const s of sections) if (hitsWall(b,b,s)) s.hp=0
}
