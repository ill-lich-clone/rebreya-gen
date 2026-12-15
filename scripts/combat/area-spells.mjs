// Resolve spell shapes in scene-grid coordinates using the same ray tests as
// normal templates. Selection never uses the location of an unseen opponent.
const axes=[[1,0],[0,1],[-1,0],[0,-1]]
const cell=(x,y)=>x+"/"+y

function within(bounds,x,y) {
    return !bounds || x>=bounds.x && y>=bounds.y && x<bounds.x+bounds.width && y<bounds.y+bounds.height
}

// Build a connected set only if a creature in this burst is obstructed.
// The radius bounds the area, not the length of a walking route. A closed
// barrier that spans the area cannot be bypassed by leaving it.
export function aroundCorners(state,origin,sizeCells) {
    const {world,scene}=state
    const start=origin.position
    const queue=[origin], reached=new Set([cell(start.x,start.y)])
    for (let i=0;i<queue.length;i++) {
        const point=queue[i]
        for (const [dx,dy] of axes) {
            const x=point.position.x+dx,y=point.position.y+dy
            if ((x-start.x)**2+(y-start.y)**2>sizeCells**2+0.001 || !within(scene?.bounds,x+.5,y+.5)) continue
            const id=cell(x,y)
            if (reached.has(id)) continue
            const next={position:{...start,x,y},srdEffects:origin.srdEffects}
            // A sample is a point. Partial cover on the near side of a
            // fictitious token must not advance this front through a wall.
            if (!world.lineOfEffect(point,next,true)) continue
            reached.add(id)
            queue.push(next)
        }
    }
    return target=>queue.some(p=>world.distance(p,target)<=(world.grid?.feet||5) && world.lineOfEffect(p,target))
}

export function meteorSwarm(evaluated,score) {
    const centers=[], hits=new Set()
    let total=0
    while (centers.length<4) {
        let best, gain=0
        for (const p of evaluated) {
            if (centers.includes(p.center)) continue
            const points=p.targets.reduce((sum,t)=>sum+(hits.has(t)?0:score(t)),0)
            if (points>gain || !centers.length && !best) { best=p; gain=points }
        }
        if (!best || centers.length && gain<=0) break
        centers.push(best.center)
        for(const target of best.targets) hits.add(target)
        total+=gain
    }
    return centers.length ? {...evaluated[0],center:centers[0],centers,targets:[...hits],score:total} : null
}

// Try each alignment of ten-foot boxes on a five-foot grid. Each connected
// extension includes its intermediate boxes in both the price and the effect.
export function fireStorm(actor,state,placements,evaluate,score) {
    if (!placements.length) return null
    const {sizeCells,shape}=placements[0]
    const range=150
    const step=sizeCells*(state?.world?.grid?.feet || 5)
    const levelId=actor.position.levelId
    const base=state?.scene?.levels?.find(l=>l.id===(levelId || state.scene.defaultLevel))?.bottom ?? 0
    let best=null
    for (const sx of [0,.5]) for(const sy of [0,.5]) {
        const cells=new Map(), destinations=new Set()
        function box(i,j,k) {
            const id=cell(i,j)+"/"+k
            if (cells.has(id)) return cells.get(id)
            const center={x:(i+.5+sx)*sizeCells,y:(j+.5+sy)*sizeCells,elevation:base+k*step,levelId}
            const point={position:{...center,x:center.x-.5,y:center.y-.5},srdEffects:actor.srdEffects}
            const w=state?.world
            const legal=!w || (within(state.scene?.bounds,center.x,center.y) && w.distance(actor,point)<=range &&
                w.canSee(actor,point) && w.lineOfEffect(actor,point))
            const result=legal ? {...evaluate({shape,center,sizeCells}),i,j,k} : null
            cells.set(id,result)
            return result
        }
        for(const p of placements) {
            const b=box(Math.floor(p.center.x/sizeCells-sx),Math.floor(p.center.y/sizeCells-sy),
                Math.round(((p.center.elevation ?? 0)-base)/step))
            if (b?.hostile) destinations.add(b)
        }
        for(const first of destinations) {
            const selected=new Set([first]), hits=new Set(first.targets)
            let total=first.score
            while (selected.size<10) {
                let next, bestRate=0
                for(const to of destinations) {
                    if (selected.has(to) || to.targets.every(t=>hits.has(t))) continue
                    for(const from of selected) {
                        const d=Math.abs(to.i-from.i)+Math.abs(to.j-from.j)+Math.abs(to.k-from.k)
                        if (d>10-selected.size) continue
                        const axes=["i","j","k"].filter(axis=>from[axis]!==to[axis])
                        const paths=axes.length===1?[axes]:axes.length===2?[axes,[...axes].reverse()]:
                            ["ijk","ikj","jik","jki","kij","kji"]
                        for(const order of paths) {
                            const path=[], added=new Set()
                            let current=from, gain=0, axis=0
                            while (current && current!==to) {
                                while(current[order[axis]]===to[order[axis]]) axis++
                                const a=order[axis],delta=Math.sign(to[a]-current[a])
                                current=box(current.i+(a==="i"?delta:0),current.j+(a==="j"?delta:0),current.k+(a==="k"?delta:0))
                                if (!current || selected.has(current)) break
                                path.push(current)
                                for(const target of current.targets) if (!hits.has(target) && !added.has(target)) {
                                    added.add(target)
                                    gain+=score(target)
                                }
                            }
                            if (current===to && gain>bestRate*path.length) {
                                bestRate=gain/path.length
                                next={path,gain,added}
                            }
                        }
                    }
                }
                if (!next) break
                for(const b of next.path) selected.add(b)
                for(const t of next.added) hits.add(t)
                total+=next.gain
            }
            if (!best || total>best.score) best={shape,sizeCells,center:first.center,centers:[...selected].map(b=>b.center),
                targets:[...hits],score:total}
        }
    }
    return best
}
