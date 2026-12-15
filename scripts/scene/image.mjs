import {EPS} from "./geometry.mjs"

// Limit the segment to the intersection of the three slabs of the cube.
// Images use a point on the floor as the origin of the vertical dimension.
export function throughImage(z,a,b,feet) {
    if (!z.side || z.center.levelId!==a.levelId) return false
    let start=0, end=1
    for (const axis of ["x","y","elevation"]) {
        const height=axis==="elevation"
        const width=height ? z.side : z.side/feet
        const low=(z.center[axis] ?? 0)-(height ? 0 : width/2)
        const offset=(a[axis] ?? 0)-low
        const delta=(b[axis] ?? 0)-(a[axis] ?? 0)
        if (Math.abs(delta)<EPS) {
            if (offset< -EPS || offset>width+EPS) return false
            continue
        }
        const u= -offset/delta, v=(width-offset)/delta
        start=Math.max(start,Math.min(u,v))
        end=Math.min(end,Math.max(u,v))
        if (end<start-EPS) return false
    }
    return true
}
