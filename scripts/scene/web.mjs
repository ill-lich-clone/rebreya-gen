import {body,nearest,onLevel} from "./geometry.mjs"

const regular={type:1,feet:5}

// A free-standing Web needs opposed solid supports. A single flat surface
// holds a thin sheet. Coordinates of burnt holes stay local to the casting.
export function webShape(state,zone) {
    const grid=state.world?.grid ?? regular, p=body(grid,zone.position)
    const level=state.scene?.levels?.find(l=>l.id===p.levelId)
    const floor=level?.bottom ?? 0
    const supports=[]
    let wall
    function support(q,flat) {
        const dx=(q.x-p.x)*grid.feet, dy=(q.y-p.y)*grid.feet
        const range=Math.hypot(dx,dy)
        if (range>zone.radius || !range) return
        if (flat && range<5 && (!wall || range<wall.range)) wall={dx,dy,range}
        supports.push({x:dx/range,y:dy/range})
    }
    for (const w of state.scene?.walls ?? []) {
        if (!w.move || !onLevel(w,p) || w.door && state.world.doors.get(w.id)) continue
        support(nearest(p,...w.c),true)
    }
    for (const r of state.world?.landmarks ?? []) if (r.tree && onLevel(r,p)) support(r,false)
    const span=supports.some((a,i)=>supports.some((b,j)=>j<i && a.x*b.x+a.y*b.y<=-0.8))
    const size=Math.ceil(zone.radius*2/5)
    const web={size,feet:grid.feet,anchor:p,holes:[]}
    if (span) return web
    if (p.elevation>=floor && p.elevation<floor+5) web.floor=floor
    else if (level?.top!=null && level.top>=p.elevation && level.top-p.elevation<=5) web.floor=level.top-5
    else if (wall) web.wall=wall
    else web.unsupported=true
    return web
}

export function webCell(web,point) {
    const {anchor:p,feet,size,floor,wall}=web
    if (point.levelId!==p.levelId) return -1
    const dx=(point.x-p.x)*feet, dy=(point.y-p.y)*feet
    if (wall) {
        const gap=wall.range-(dx*wall.dx+dy*wall.dy)/wall.range
        if (gap<0 || gap>=5) return -1
    }
    const xa=Math.floor(dx/5+0.5)+Math.floor(size/2)
    const ya=Math.floor(dy/5+0.5)+Math.floor(size/2)
    const za=floor==null ? Math.floor((point.elevation-p.elevation)/5+0.5)+Math.floor(size/2) :
        Math.floor((point.elevation-floor)/5)
    if (xa<0 || ya<0 || za<0 || xa>=size || ya>=size || za>=(floor==null?size:1)) return -1
    const id=(za*size+ya)*size+xa
    return web.holes[id] ? -1 : id
}

export function* webCubes(web) {
    const {anchor:p,feet,size,floor}=web, k=Math.floor(size/2)
    for (let z=0;z<(floor==null?size:1);z++) for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
        const point={x:p.x+(x-k)*5/feet,y:p.y+(y-k)*5/feet,levelId:p.levelId,
            elevation:floor ?? p.elevation+(z-k)*5}
        const id=webCell(web,point)
        if (id!==-1) yield {id,position:{...point,x:point.x-p.w,y:point.y-p.h}}
    }
}

// Only a damaged web needs component labels. Reuse them for every observer
// and discard them on the next change to this particular casting.
const joined=new WeakMap()
export function burnWebCell(web,id) {
    if (web.holes[id]) return
    web.holes[id]=true
    joined.delete(web)
}

function components(web) {
    const size=web.size,layer=size*size
    const cells=new Uint16Array(layer*(web.floor==null?size:1))
    if (web.wall) {
        cells.fill(65535)
        for (const {id} of webCubes(web)) cells[id]=0
    }
    const queue=[]
    let next=0
    function visit(i) {
        if (!cells[i] && !web.holes[i]) {
            cells[i]=next
            queue.push(i)
        }
    }
    for (let i=0;i<cells.length;++i) {
        if (web.holes[i] || cells[i]) continue
        ++next
        visit(i)
        while (queue.length) {
            const n=queue.pop()
            if (n%size) visit(n-1)
            if (n%size<size-1) visit(n+1)
            if (n%layer>=size) visit(n-size)
            if (n%layer<layer-size) visit(n+size)
            if (n>=layer) visit(n-layer)
            if (n+layer<cells.length) visit(n+layer)
        }
    }
    joined.set(web,cells)
    return cells
}

export function sameWeb(web,a,b) {
    const first=webCell(web,a)
    if (first<0) return false
    const second=webCell(web,b)
    if (second<0) return false
    if (!web.holes.length || first===second) return true
    const cells=joined.get(web) ?? components(web)
    return cells[first]!==65535 && cells[first]===cells[second]
}
