import {body,EPS} from "./geometry.mjs"

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const unit=v=>{
    const len=Math.hypot(...v)
    return v.map(n=>n/len)
}
export function panels(vector,width) {
    const n=unit(vector), u=n[0] || n[1] ? unit([-n[1],n[0],0]) : [1,0,0]
    const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]]
    const columns=Math.min(10,Math.max(1,Math.floor(width)||5))
    return {n,u,v,halfWidth:columns*5,halfHeight:Math.floor(10/columns)*5}
}

function local(z,p,feet,volume) {
    return [(p.x-z.center.x)*feet,(p.y-z.center.y)*feet,
        (p.elevation ?? 0)-z.center.elevation+(volume?(p.depth ?? feet)/2:0)]
}
const projection=(normal,half)=>Math.abs(normal[0])*half[0]+Math.abs(normal[1])*half[1]+Math.abs(normal[2])*half[2]

// -1 wholly inside, 0 straddling the boundary, +1 outside. Merely touching
// the surface is legal for an occupied cell on either side.
export function forceSide(z,p,feet,volume=true) {
    if (p.levelId!==z.center.levelId) return 1
    const q=local(z,p,feet,volume), r=z.radius
    const half=volume ? [(p.w ?? .5)*feet,(p.h ?? .5)*feet,(p.depth ?? feet)/2] : [0,0,0]
    if (z.panel) {
        const {n,u,v,halfWidth,halfHeight}=z.panel
        if (Math.abs(dot(q,u))>=halfWidth+projection(u,half)-EPS ||
            Math.abs(dot(q,v))>=halfHeight+projection(v,half)-EPS) return 1
        return Math.abs(dot(q,n))<projection(n,half)-EPS ? 0 : 1
    }
    if (z.force==="box" || z.force==="cage") {
        let side=-1
        for (let i=0;i<3;i++) {
            const d=Math.abs(q[i])
            if (d>r+half[i]+EPS || volume && d>=r+half[i]-EPS) return 1
            if (d+half[i]>r+EPS) side=0
        }
        return side
    }
    if (z.force==="dome" && q[2]+half[2]<-EPS) return 1
    if (Math.hypot(...q.map((v,i)=>Math.abs(v)+half[i]))<=r+EPS &&
        (z.force!=="dome" || q[2]-half[2]>=-EPS)) return -1
    if (Math.hypot(...q.map((v,i)=>Math.max(0,Math.abs(v)-half[i])))>=r-EPS) return 1
    return 0
}

function crossing(z,a,b,feet,volume) {
    const p=local(z,a,feet,volume), q=local(z,b,feet,volume), d=q.map((v,i)=>v-p[i])
    if (z.panel) {
        const {n,u,v,halfWidth,halfHeight}=z.panel
        const slope=dot(d,n)
        if (Math.abs(slope)<EPS) return false
        const t=-dot(p,n)/slope
        if (t<=EPS || t>=1-EPS) return false
        const point=p.map((x,i)=>x+t*d[i])
        return Math.abs(dot(point,u))<=halfWidth+EPS && Math.abs(dot(point,v))<=halfHeight+EPS
    }
    const r=z.radius
    if (z.force==="box" || z.force==="cage") {
        let min=0,max=1
        for (let i=0;i<3;i++) {
            if (Math.abs(d[i])<EPS) {
                if (Math.abs(p[i])>r+EPS) return false
                continue
            }
            const t=(-r-p[i])/d[i], s=(r-p[i])/d[i]
            min=Math.max(min,Math.min(t,s))
            max=Math.min(max,Math.max(t,s))
        }
        return max-min>EPS
    }
    let min=0,max=1
    if (z.force==="dome") {
        if (p[2]<0 && q[2]<0) return false
        if (p[2]<0) min=-p[2]/d[2]
        if (q[2]<0) max=-p[2]/d[2]
    }
    const t=Math.max(min,Math.min(max,-dot(p,d)/(dot(d,d)||1)))
    return Math.hypot(...p.map((v,i)=>v+d[i]*t))<r-EPS
}

export function forceBetween(z,a,b,feet,volume=false) {
    if (a.levelId!==z.center.levelId) return false
    if (z.cuts?.length) return intactFace(z,a,b,feet,volume)
    const side=forceSide(z,a,feet,volume), dest=forceSide(z,b,feet,volume)
    if (!side || !dest || side!==dest) return true
    if (side===-1 || a===b) return false
    return crossing(z,a,b,feet,volume)
}

export function forcePoint(zone,grid) {
    return {...zone,center:body(grid,zone.position)}
}

const clamp=(v,r)=>Math.max(-r,Math.min(r,v))

// Nearest visible point on a face. The ray ends just short of that point so
// the target surface does not provide total cover against its own destruction.
export function nearFace(z,p,feet) {
    const a=local(z,p,feet,false), r=z.radius
    let hit,axis
    if (z.panel) {
        const {n,u,v,halfWidth,halfHeight}=z.panel
        const w=clamp(dot(a,u),halfWidth),h=clamp(dot(a,v),halfHeight)
        hit=n.map((_,i)=>w*u[i]+h*v[i])
    } else if (z.force==="box" || z.force==="cage") {
        hit=a.map(v=>clamp(v,r))
        const inside=forceSide(z,p,feet)!==1
        axis=Math.abs(a[0])>=Math.abs(a[1]) ? 0 : 1
        if (!inside && Math.abs(a[2])>Math.max(r,Math.abs(a[axis]))) axis=2
        hit[axis]=(Math.sign(a[axis]) || -1)*r
    } else {
        const dir=Math.hypot(...a)>EPS ? unit(a) : [-1,0,0]
        hit=dir.map(n=>n*r)
        if(z.force==="dome" && a[2]<0) hit[2]=0
    }
    const d=Math.hypot(...hit.map((v,i)=>v-a[i]))
    const k=d>EPS ? Math.max(0,1-0.001/d) : 0
    const q=a.map((v,i)=>v+(hit[i]-v)*k)
    const point={x:z.center.x+q[0]/feet,y:z.center.y+q[1]/feet,levelId:p.levelId,elevation:z.center.elevation+q[2]}
    if (axis==null) return {point}
    const cut=hit.map((v,i)=>i===axis ? v : clamp(v,r-5))
    return {point,cut:{axis,center:cut}}
}

function intactFace(z,a,b,feet,volume) {
    const p=local(z,a,feet,volume), q=local(z,b,feet,volume)
    const half=volume ? [a.w*feet,a.h*feet,a.depth/2] : [0,0,0]
    const d=q.map((v,i)=>v-p[i])
    for (let i=0;i<3;i++) for(const side of [-z.radius,z.radius]) {
        let t
        if (Math.abs(d[i])<EPS) {
            if (!volume || Math.abs(p[i]-side)>=half[i]-EPS) continue
            t=0
        } else {
            t=(side-p[i])/d[i]
            const extra=half[i]/Math.abs(d[i])
            if (t<=EPS-extra || t>=1+extra-EPS) continue
            t=Math.max(0,Math.min(1,t))
        }
        const point=p.map((v,j)=>v+d[j]*t)
        if (point.some((v,j)=>j!==i && Math.abs(v)>z.radius+EPS)) continue
        if (!z.cuts.some(c=>c.axis===i && c.center[i]===side &&
            point.every((v,j)=>j===i || Math.abs(v-c.center[j])+half[j]<=5+EPS))) return true
    }
    return false
}
