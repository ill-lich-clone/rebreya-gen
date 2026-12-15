import {EPS} from "./geometry.mjs"

// Clip a swept body or a sight ray to the vertical extent first. A ray
// above a low wall at its crossing is clear even when it starts below it.
export function touchesBand(band,a,b=a,ray=false,heat=false) {
    if (a.levelId!==band.levelId || b.levelId!==a.levelId) return false
    const dz=b.elevation-a.elevation
    const bottom=band.base-(ray?0:a.depth)+ (ray?-EPS:EPS), top=band.top-EPS
    let start=0,end=1
    if (dz) {
        const u=(bottom-a.elevation)/dz,v=(top-a.elevation)/dz
        start=Math.max(0,Math.min(u,v))
        end=Math.min(1,Math.max(u,v))
        if (start>end) return false
    } else if (a.elevation<bottom || a.elevation>top) return false
    const dx=b.x-a.x,dy=b.y-a.y,w=ray?0:a.w,h=ray?0:a.h
    const heatWidth=heat ? band.heat : 0
    if (band.ring) {
        const x=a.x-band.x,y=a.y-band.y
        const t=Math.max(start,Math.min(end,-(x*dx+y*dy)/(dx*dx+dy*dy||1)))
        const near=Math.hypot(Math.max(0,Math.abs(x+t*dx)-w),Math.max(0,Math.abs(y+t*dy)-h))
        const outer=band.ring+band.half+(band.outside?heatWidth:0)
        if (near>=outer-EPS) return false
        const inner=band.ring-band.half-(band.outside?0:heatWidth)
        return inner<0 || Math.hypot(Math.abs(x+start*dx)+w,Math.abs(y+start*dy)+h)>inner+EPS ||
            Math.hypot(Math.abs(x+end*dx)+w,Math.abs(y+end*dy)+h)>inner+EPS
    }
    for (const s of band.parts) {
        const x=a.x-s.x,y=a.y-s.y
        const extend=Math.abs(s.ux)*w+Math.abs(s.uy)*h
        const thick=band.half+Math.abs(s.uy)*w+Math.abs(s.ux)*h
        const along=x*s.ux+y*s.uy, speed=dx*s.ux+dy*s.uy
        const side=y*s.ux-x*s.uy, across=dy*s.ux-dx*s.uy
        const lo=-thick-(band.right?heatWidth:0)+EPS, hi=thick+(band.right?0:heatWidth)-EPS
        let first=start,last=end
        if (speed) {
            const t0=(-extend-along)/speed,t1=(s.length+extend-along)/speed
            first=Math.max(first,Math.min(t0,t1))
            last=Math.min(last,Math.max(t0,t1))
            if (first>last+EPS) continue
        } else if (along<-extend || along>s.length+extend) continue
        if (Math.max(side+across*first,side+across*last)>=lo && Math.min(side+across*first,side+across*last)<=hi)
            return true
    }
    return false
}

export function bandPart([x,y,u,v]) {
    const length=Math.hypot(u-x,v-y)
    return {x,y,ux:(u-x)/length,uy:(v-y)/length,length}
}
