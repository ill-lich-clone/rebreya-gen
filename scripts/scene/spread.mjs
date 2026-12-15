import {inBounds} from "./geometry.mjs"

// Direct rays cover open rooms. Only flood the reachable cells of an area
// after a partition has actually blocked a ray. The cache lives in one battle.
export function spreadingVolume(snapshot,physical) {
    const cache=new WeakMap()
    const feet=snapshot.grid.feet
    return (zone,p,revision,proposed)=>{
        const a=zone.center
        if (a.levelId!==p.levelId) return false
        if (physical(a,p,proposed)) return true
        const r=zone.radius/feet
        const step=Math.max(1,r/48)
        const n=Math.ceil(r/step), size=n*2+1
        const key=(x,y)=>(x+n)*size+y+n
        let entry=cache.get(zone.position)
        if (!entry || entry.revision!==revision || entry.radius!==zone.radius || proposed?.size) {
            const seen=new Uint8Array(size*size)
            const items=[{x:0,y:0,point:a}]
            seen[key(0,0)]=1
            for(let i=0;i<items.length;i++) {
                const from=items[i]
                for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++) {
                    const x=from.x+dx, y=from.y+dy
                    if ((x*x+y*y)*step*step>r*r || seen[key(x,y)]) continue
                    const point={...a,x:a.x+x*step,y:a.y+y*step}
                    if (!inBounds(snapshot.bounds,point) || !physical(from.point,point,proposed)) continue
                    seen[key(x,y)]=1
                    items.push({x,y,point})
                }
            }
            entry={seen,revision,radius:zone.radius}
            if (!proposed?.size) cache.set(zone.position,entry)
        }
        const px=(p.x-a.x)/step, py=(p.y-a.y)/step
        for (let x=Math.floor(px);x<=Math.ceil(px);x++) for(let y=Math.floor(py);y<=Math.ceil(py);y++) {
            if (entry.seen[key(x,y)] && physical({...a,x:a.x+x*step,y:a.y+y*step},p,proposed)) return true
        }
        return false
    }
}
