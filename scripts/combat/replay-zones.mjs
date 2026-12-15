import {activeZone,body} from "../scene/geometry.mjs"
import {webCubes} from "../scene/web.mjs"

const colors={light:"#fdd974",daylight:"#fff5cb",darkness:"#15121f",fog:"#b4bed7",silence:"#b8a6e3",
    iceWall:"#95dbff",stoneWall:"#cabeb0",stoneDeck:"#cabeb0",fire:"#ff823b",prism:"#de96fc"}
const circle=(x,y,r,style)=>`<circle cx="${+x}" cy="${+y}" r="${+r}" ${style}/>`
function line([x,y,u,v],width) {
    return `<line x1="${+x}" y1="${+y}" x2="${+u}" y2="${+v}" stroke-width="${+width}"/>`
}
function panelShape(center,panel,feet) {
    const {halfWidth:w,halfHeight:h,u,v}=panel
    const point=(a,b)=>[center.x+(u[0]*w*a+v[0]*h*b)/feet,center.y+(u[1]*w*a+v[1]*h*b)/feet]
    if (Math.abs(v[0])+Math.abs(v[1])<1e-7) return line([...point(-1,0),...point(1,0)],.13)
    return `<polygon points="${[point(-1,-1),point(1,-1),point(1,1),point(-1,1)].join(" ")}"/>`
}
function shellShape({center,r,feet,count,sections}) {
    const radius=r/feet
    const point=i=>[center.x+radius*Math.cos(i*2*Math.PI/count),center.y+radius*Math.sin(i*2*Math.PI/count)]
    return sections.filter(s=>s.id<count && s.hp>0).map(s=>{
        const a=point(s.id-.5),b=point(s.id+.5)
        return `<path d="M${a} A${radius} ${radius} 0 0 1 ${b}" stroke-width=".12" fill="none"/>`
    }).join("")
}
function webShape(web,grid) {
    const seen=new Set(), size=5/web.feet
    let result=""
    for (const {id,position} of webCubes(web)) {
        const cell=id%(web.size**2)
        if (seen.has(cell)) continue
        seen.add(cell)
        const p=body(grid,position)
        result+=`<rect x="${p.x-size/2}" y="${p.y-size/2}" width="${size}" height="${size}"/>`
    }
    return result
}
function geometry(zone,grid,level) {
    const {position,band,sections,shell,web,prism,kind}=zone
    const onLevel=p=>!p.levelId || p.levelId===level
    const feet=grid.feet
    if (!zone.points?.length && !onLevel(position)) return ""
    if (kind==="light" || kind==="daylight" || kind==="darkness") {
        // The rings denote range. Actual light after occlusion is on each token.
        return (zone.points?.length ? zone.points : [position]).filter(onLevel).map(p=>{
            const {x,y}=body(grid,p)
            const dim=zone.dimRadius>zone.radius ? circle(x,y,zone.dimRadius/feet,'fill="none" stroke-dasharray=".08 .15"') : ""
            return dim+circle(x,y,zone.radius/feet,'fill="none" stroke-dasharray=".18 .12"')+
                circle(x,y,.14,'data-light-point="" fill-opacity="1" stroke="#8c7d68"')
        }).join("")
    }
    if (band?.ring) return circle(band.x,band.y,band.ring,`fill="none" stroke-width="${band.half*2}"`)
    if (band?.parts) return band.parts.map(s=>line([s.x,s.y,s.x+s.ux*s.length,s.y+s.uy*s.length],band.half*2)).join("")
    if (shell) return shellShape(shell)
    if (sections) return sections.filter(s=>s.hp>0 && s.c).map(s=>line(s.c,zone.halfWidth ? zone.halfWidth*2 : .12)).join("")
    if (zone.segment) return line(zone.segment,.12)
    if (web) return webShape(web,grid)
    const center=body(grid,position)
    const panel=zone.panel ?? prism?.panel
    if (panel) return panelShape(center,panel,feet)
    const r=zone.radius/feet
    if (zone.side || zone.force==="box" || zone.force==="cage" || zone.shape==="cube") {
        const side=zone.side ? zone.side/feet : r*2
        return `<rect x="${center.x-side/2}" y="${center.y-side/2}" width="${side}" height="${side}"/>`
    }
    return circle(center.x,center.y,r,"")
}
export function zoneSvg(zone,grid,level,escape) {
    if (!activeZone(zone)) return ""
    const shape=geometry(zone,grid,level)
    if (!shape) return ""
    const color=colors[zone.kind] || "#6bd5c4"
    return `<g fill="${color}" fill-opacity=".24" stroke="${color}" stroke-width=".04">
        <title>${escape(zone.label || zone.key)}</title>${shape}</g>`
}
