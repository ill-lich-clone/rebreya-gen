import {EPS,hitsWall,onLevel,wallIntersection} from "./geometry.mjs"

export function cutLine(wall,start,end) {
    const [x,y,u,v]=wall.c
    return [x+(u-x)*start,y+(v-y)*start,x+(u-x)*end,y+(v-y)*end]
}

// Partition once when spells change. Each horizontal segment carries the
// elevations at which passage is allowed, without touching snapshot walls.
export function cutWalls(snapshot,passages) {
    const groups=new Map()
    for(const p of passages) {
        const cuts=groups.get(p.wallId) ?? []
        cuts.push(p)
        groups.set(p.wallId,cuts)
    }
    const parts=[]
    for (const w of snapshot.walls) {
        const cuts=groups.get(w.id)
        if (!cuts) {parts.push(w);continue}
        const floors=w.levels.length?w.levels:snapshot.levels.map(l=>l.id)
        for(const floor of floors.length?floors:[snapshot.defaultLevel ?? ""]) {
            const openings=cuts.filter(p=>p.center.levelId===floor)
            const ends=[0,1]
            for (const p of openings) ends.push(p.start,p.end)
            ends.sort((a,b)=>a-b)
            for (let i=1;i<ends.length;i++) {
                const a=ends[i-1],b=ends[i]
                if (b-a<EPS) continue
                const holes=opensAt(openings,(a+b)/2)
                parts.push({...w,c:cutLine(w,a,b),levels:[floor],holes})
            }
        }
    }
    return parts
}
function opensAt(list,t) {
    const result=[]
    for (const p of list) {
        if (t<=p.start || t>=p.end) continue
        const bottom=p.center.elevation
        result.push({bottom,top:bottom+(p.height ?? 8)})
    }
    if (!result.length) return
    result.sort((a,b)=>a.bottom-b.bottom)
    for (let i=result.length-1;i>0;i--) {
        if (result[i-1].top<result[i].bottom-EPS) continue
        result[i-1].top=Math.max(result[i-1].top,result[i].top)
        result.splice(i,1)
    }
    return result
}

export function throughHole(w,a,b,ray=false) {
    let z=a.elevation ?? 0
    if (a.elevation!==b.elevation && b.elevation!=null) {
        const t=wallIntersection(a,b,w,true) ?? .5
        z+=(b.elevation-z)*t
    }
    return w.holes.some(h=>z>=h.bottom-EPS && (ray ? z<h.top-EPS : z+a.depth<=h.top+EPS))
}
export function inPassage(w,place,p) {
    return onLevel(w,p) && p.levelId===place.position.levelId &&
        p.elevation<(place.position.elevation ?? 0)+place.height-EPS &&
        p.elevation+p.depth>(place.position.elevation ?? 0)+EPS &&
        hitsWall(p,p,{c:cutLine(w,place.start,place.end)})
}
