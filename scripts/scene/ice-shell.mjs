import {EPS} from "./geometry.mjs"

const full=2*Math.PI

// Assign each intersection to one destructible surface section. Rays and
// movement use the same curved boundary even after individual holes open.
export function iceShell(ctx,center,grid) {
    const shape=ctx.action.srd.wallShape
    if (!["dome","sphere"].includes(shape)) return
    const r=Math.max(1,Math.min(10,Number(ctx.action.srd.radius)||10))
    const count=Math.ceil(full*r/10)
    const sections=[]
    const make=(x,y,z,roof=false)=>{
        const id=sections.length
        sections.push({id,roof,hp:30,maxHP:30,ac:12,height:10,point:{
            x:center.x+x/grid.feet,y:center.y+y/grid.feet,elevation:center.elevation+z,levelId:center.levelId}})
    }
    for(let i=0;i<count;i++) make(r*Math.cos(full*i/count),r*Math.sin(full*i/count),0)
    make(0,0,r,true)
    if (shape==="sphere") make(0,0,-r)
    return {shape,center,feet:grid.feet,r,count,sections}
}

function at(shell,x,y,z) {
    if (z< -EPS && shell.shape==="dome") return
    const n=shell.count
    const id=z>shell.r*.65 ? n : z< -shell.r*.65 ? n+1 : (Math.round(Math.atan2(y,x)*n/full)+n)%n
    return shell.sections[id]
}

export function shellContact(shell,p) {
    if (p.levelId!==shell.center.levelId) return
    const dx=(p.x-shell.center.x)*shell.feet,dy=(p.y-shell.center.y)*shell.feet
    const dz=p.elevation-shell.center.elevation, top=dz+p.depth
    if (shell.shape==="dome" && top<=0) return
    const w=p.w*shell.feet,h=p.h*shell.feet
    const near=Math.hypot(Math.max(0,Math.abs(dx)-w),Math.max(0,Math.abs(dy)-h),Math.max(0,dz,-top))
    const far=Math.hypot(Math.abs(dx)+w,Math.abs(dy)+h,Math.max(Math.abs(dz),Math.abs(top)))
    if (near>=shell.r-EPS || far<=shell.r+EPS) return
    const z=dz+p.depth/2
    return at(shell,dx,dy,z*shell.r/(Math.hypot(dx,dy,z)||1))
}

export function crossShell(shell,a,b,breach=false,volume=false) {
    if (a.levelId!==shell.center.levelId || b.levelId!==a.levelId) return false
    if (volume && shellContact(shell,b)?.hp>0) return true
    const x=(a.x-shell.center.x)*shell.feet,y=(a.y-shell.center.y)*shell.feet,z=a.elevation-shell.center.elevation
    const dx=(b.x-a.x)*shell.feet,dy=(b.y-a.y)*shell.feet,dz=b.elevation-a.elevation
    const len=dx*dx+dy*dy+dz*dz
    if (!len) return false
    const dot=x*dx+y*dy+z*dz
    const det=dot*dot-len*(x*x+y*y+z*z-shell.r*shell.r)
    if (det<0) return false
    const root=Math.sqrt(det)
    for (const t of [(-dot-root)/len,(-dot+root)/len]) {
        if (t<=EPS || t>(breach || volume ? 1+EPS : 1-EPS)) continue
        const s=at(shell,x+t*dx,y+t*dy,z+t*dz)
        if (s && (breach ? !s.hp : s.hp>0)) return true
    }
    return false
}
