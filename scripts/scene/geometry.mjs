export const EPS = 1e-7
export const activeZone = z => !z.covered && !z.absent && !z.dormant && !z.soundOnly && !!z.position && z.radius>0
export const HEX_SPACING = Math.sqrt(3) / 2
export const onLevel = (item, point) => !item.levels?.length || item.levels.includes(point.levelId)
export const squared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const keyOf = token => token.tokenId || token.id

// Token positions are top-left grid coordinates, ray origins are geometric centers.
// A regular hexagon has a long axis of 2 / sqrt(3) at grid size 1.
export function body(grid, actor, p = actor.position ?? actor) {
    const hex = grid.type >= 2
    const columns = hex && grid.type >= 4
    const w = (actor.size?.width || 1) / (columns ? 2 * HEX_SPACING : 2)
    const h = (actor.size?.height || 1) / (hex && !columns ? 2 * HEX_SPACING : 2)
    return { x: p.x + w, y: p.y + h, w, h, hex, columns, depth: (actor.depth ?? 1) * grid.feet,
        levelId: p.levelId || actor.position?.levelId || actor.levelId || grid.defaultLevel,
        elevation: p.elevation ?? actor.position?.elevation ?? actor.elevation ?? 0 }
}

export function shift(center, position) {
    return { ...center, x: position.x + center.w, y: position.y + center.h,
        levelId: position.levelId ?? center.levelId, elevation: position.elevation ?? center.elevation }
}

export function diagonalCost(straight, diagonal, mode, parity = 0) {
    switch (mode) {
        case 1: return straight + Math.SQRT2 * diagonal
        case 2: return straight + 1.5 * diagonal
        case 3: case 6: return straight + 2 * diagonal
        case 4: case 5: {
            const firstDouble = (mode === 5) !== !!parity
            const pairs = Math.floor(diagonal / 2)
            const remainder = diagonal - pairs * 2
            return straight + diagonal + pairs + (firstDouble ? Math.min(1, remainder) : Math.max(0, remainder - 1))
        }
        default: return straight + diagonal
    }
}

// On a square grid use the cell containing a Tiny token's center for
// reach only. Its original extent still controls collisions and sight rays.
export function squareGap(x,w,y,h) {
    if (w>0 && w<.5) { x=Math.floor(x)+.5; w=.5 }
    if (h>0 && h<.5) { y=Math.floor(y)+.5; h=.5 }
    return Math.max(0,Math.abs(x-y)-Math.max(0,w+h-1))
}

export function distance(grid, a, b) {
    if (a.levelId !== b.levelId) return Infinity
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y)
    const dz = Math.abs(a.elevation - b.elevation) / grid.feet
    if (a.hex) {
        const v = (a.columns ? dx : dy) / HEX_SPACING
        const u = (a.columns ? dy : dx) - v / 2
        const cells = Math.round(Math.max(Math.abs(u), v, Math.abs(u + v)))
        const radius = (t => Math.max(0, Math.min(t.w, t.h) - 0.5))
        const planar = Math.max(0, cells - radius(a) - radius(b))
        return grid.feet * diagonalCost(Math.abs(planar - dz), Math.min(planar, dz), grid.diagonals)
    }
    const x = grid.type===1 && (a.w<.5 || b.w<.5) ? squareGap(a.x,a.w,b.x,b.w) :
        Math.max(0, dx - Math.max(0, a.w + b.w - 1))
    const y = grid.type===1 && (a.h<.5 || b.h<.5) ? squareGap(a.y,a.h,b.y,b.h) :
        Math.max(0, dy - Math.max(0, a.h + b.h - 1))
    if (!grid.type) return Math.hypot(x, y, dz) * grid.feet
    const major = Math.max(x, y, dz), minor = Math.min(x, y, dz)
    const middle = x + y + dz - major - minor
    if (minor > 0) {
        // A diagonal across all three axes is a body diagonal, not two planar ones.
        const faces = middle - minor
        switch (grid.diagonals) {
            case 1: return (major - middle + faces * Math.SQRT2 + minor * Math.sqrt(3)) * grid.feet
            case 2: return (major + faces / 2 + 0.75 * minor) * grid.feet
            case 3: case 6: return (major + middle + minor) * grid.feet
            case 4: case 5: return (major + Math.floor((middle + minor / 2 + (grid.diagonals === 5 ? 1.5 : 0)) / 2)) * grid.feet
        }
    }
    return diagonalCost(major - middle, middle, grid.diagonals) * grid.feet
}

// Static buckets are shared by runtimes for the same immutable snapshot. Large
// features stay in a separate list so their memory use is bounded.
export function spatialIndex(entries, bounds) {
    const buckets = new Map(), global = []
    const cell = n => Math.floor(n / 8)
    const key = (x, y) => x + ":" + y
    for (const entry of entries) {
        const [x0, y0, x1, y1] = bounds(entry).map(cell)
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 128) {
            global.push(entry)
            continue
        }
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
            const k = key(x, y)
            let bucket = buckets.get(k)
            if (!bucket) buckets.set(k, bucket = [])
            bucket.push(entry)
        }
    }
    if (!buckets.size) return () => global
    return (left, top, right = left, bottom = top) => {
        const x0 = cell(left), y0 = cell(top), x1 = cell(right), y1 = cell(bottom)
        if (x0 === x1 && y0 === y1) {
            const bucket = buckets.get(key(x0, y0))
            if (!bucket) return global
            return global.length ? global.concat(bucket) : bucket
        }
        if ((x1 - x0 + 1) * (y1 - y0 + 1) > 128) return entries
        const matches = new Set(global)
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
            const bucket = buckets.get(key(x, y))
            if (bucket) for (const item of bucket) matches.add(item)
        }
        return matches
    }
}

export function wallBounds({ c: [x, y, u, v] }) {
    return [Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v)]
}

export function nearest(point, x, y, u, v) {
    const dx = u - x, dy = v - y
    const t = ((point.x - x) * dx + (point.y - y) * dy) / (dx * dx + dy * dy || 1)
    const k = Math.max(0, Math.min(t, 1))
    return { x: x + k * dx, y: y + k * dy }
}

// Minimum travel distance from an occupied footprint to a door segment.
// An opening can lie between cells. Do not round it to a token centre.
export function passageDistance(grid,p,[x,y,u,v]) {
    if (p.hex) {
        // Project along the edge normals of the footprint, the hex movement
        // region and the passage. The movement hex is rotated by 30 degrees
        // relative to the token. Measure the remaining gap in hex steps.
        function steps(nx,ny) {
            const first=(x-p.x)*nx+(y-p.y)*ny, last=(u-p.x)*nx+(v-p.y)*ny
            const gap=Math.max(Math.min(first,last),-Math.max(first,last))-radius(p,nx,ny)
            if (gap<=0) return 0
            const along=Math.abs(p.columns ? ny : nx), across=Math.abs(p.columns ? nx : ny)
            return gap/Math.max(along,along/2+HEX_SPACING*across)
        }
        const axis=(a,b)=>p.columns ? steps(b,a) : steps(a,b)
        const w=p.columns?p.h:p.w, h=p.columns?p.w:p.h
        return grid.feet*Math.max(steps(1,0),steps(0,1),steps(v-y,x-u),
            axis(h/2,w),axis(h/2,-w),axis(1,.5/HEX_SPACING),axis(1,-.5/HEX_SPACING))
    }
    const dx=Math.max(0,Math.min(x,u)-p.x-p.w,p.x-p.w-Math.max(x,u))
    const dy=Math.max(0,Math.min(y,v)-p.y-p.h,p.y-p.h-Math.max(y,v))
    const a=Math.abs(v-y),b=Math.abs(u-x)
    const gap=Math.abs((x-p.x)*(v-y)-(y-p.y)*(u-x))-a*p.w-b*p.h
    // Expanding the footprint by X,Y reaches the segment exactly when
    // X >= dx, Y >= dy and a*X+b*Y >= gap (the three separating axes).
    if (!a || !b || a*dx+b*dy>=gap-EPS) return grid.feet*(grid.type ?
        diagonalCost(Math.abs(dx-dy),Math.min(dx,dy),grid.diagonals) : Math.hypot(dx,dy))
    if (!grid.type) {
        const X=Math.max(dx,Math.min((gap-b*dy)/a,gap*a/(a*a+b*b)))
        return grid.feet*Math.hypot(X,(gap-a*X)/b)
    }
    // Along the sloped boundary the cost is linear on either side of
    // X=Y. Alternating diagonals add a bend every cell. Minima of the
    // same parity form an arithmetic sequence, so only its ends matter.
    function side(start,other,A,B) {
        const end=Math.min(gap/(A+B),(gap-B*other)/A)
        if (start>end+EPS) return Infinity
        const cost=t=>diagonalCost(Math.max(0,(gap-A*t)/B-t),t,grid.diagonals)
        let best=Math.min(cost(start),cost(end))
        if (grid.diagonals===4 || grid.diagonals===5) {
            const offset=grid.diagonals===4 ? 1 : 0
            const first=offset+2*Math.ceil((start-offset)/2)
            const last=offset+2*Math.floor((end-offset)/2)
            if (first<=last) best=Math.min(best,cost(first),cost(last))
        }
        return best
    }
    return grid.feet*Math.min(side(dx,dy,a,b),side(dy,dx,b,a))
}

export function blocksDirection(wall, source) {
    if (!wall.dir) return true
    const [x, y, u, v] = wall.c
    const side = (u - x) * (source.y - y) - (v - y) * (source.x - x)
    return wall.dir === 1 ? side < 0 : side > 0
}

// Position along the ray at the intersection. Ordinary rays exclude the
// destination. Two lights meeting on an opaque face must include that face.
export function wallIntersection(a, b, wall, includeEnd = false) {
    const [x, y, u, v] = wall.c
    const dx = b.x - a.x, dy = b.y - a.y
    const ex = u - x, ey = v - y
    const det = dx * ey - dy * ex
    if (Math.abs(det) < EPS) return null
    const t = ((x - a.x) * ey - (y - a.y) * ex) / det
    if (t <= EPS || (includeEnd ? t > 1 + EPS : t >= 1 - EPS)) return null
    const s = ((x - a.x) * dy - (y - a.y) * dx) / det
    return s >= -EPS && s <= 1 + EPS ? t : null
}

export function crosses(a, b, wall) {
    return wallIntersection(a, b, wall) !== null
}

// Separating-axis test for the convex hull of the footprint at both ends
// of a step. Touching is allowed, crossing a corner even mid-step is not.
function radius(t, nx, ny) {
    const u = t.w * Math.abs(nx), v = t.h * Math.abs(ny)
    if (!t.hex) return u + v
    return t.columns ? Math.max(u, u / 2 + v) : Math.max(v, v / 2 + u)
}

function separated(a, b, x, y, u, v, other, nx, ny) {
    if (!nx && !ny) return false
    const r = radius(a, nx, ny) + (other ? radius(other, nx, ny) : 0)
    const near = a.x * nx + a.y * ny, far = b.x * nx + b.y * ny
    const start = x * nx + y * ny, end = u * nx + v * ny
    return Math.min(near, far) - r >= Math.max(start, end) - EPS ||
        Math.max(near, far) + r <= Math.min(start, end) + EPS
}

function swept(a, b, x, y, u, v, other = null) {
    const w = a.w + (other?.w ?? 0), h = a.h + (other?.h ?? 0)
    if (Math.max(a.x, b.x) + w <= Math.min(x, u) + EPS || Math.min(a.x, b.x) - w >= Math.max(x, u) - EPS ||
        Math.max(a.y, b.y) + h <= Math.min(y, v) + EPS || Math.min(a.y, b.y) - h >= Math.max(y, v) - EPS) return false
    if (separated(a, b, x, y, u, v, other, b.y - a.y, a.x - b.x)) return false
    if (!other && separated(a, b, x, y, u, v, other, v - y, x - u)) return false
    if (a.hex) {
        const nx = a.columns ? a.h : a.h / 2, ny = a.columns ? a.w / 2 : a.w
        if (separated(a, b, x, y, u, v, other, nx, ny) || separated(a, b, x, y, u, v, other, nx, -ny)) return false
    }
    return true
}

export function hitsWall(a, b, wall) {
    const [x, y, u, v] = wall.c
    return swept(a, b, x, y, u, v)
}

export function hitsBody(a, b, other) {
    return a.levelId === other.levelId && other.elevation < Math.max(a.elevation, b.elevation) + a.depth - EPS &&
        other.elevation + other.depth > Math.min(a.elevation, b.elevation) + EPS &&
        swept(a, b, other.x, other.y, other.x, other.y, other)
}

export function rayHitsBody(a, b, other) {
    return hitsBody({ ...a, w: 0, h: 0 }, b, other)
}

export function inBounds(bounds, t) {
    return t.x - t.w >= bounds.x - EPS && t.y - t.h >= bounds.y - EPS &&
        t.x + t.w <= bounds.x + bounds.width + EPS && t.y + t.h <= bounds.y + bounds.height + EPS
}
