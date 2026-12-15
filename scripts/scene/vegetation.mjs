import {body,EPS} from "./geometry.mjs"

const GROW=1, HINDER=2, CLEAR=4
// The permanent growth and the latest instruction coexist. Ignore each
// source separately before comparing costs for a given traveller.
function applyMode(current,mode) {
    return mode==="grow" ? current | GROW : (current & GROW) | (mode==="clear" ? CLEAR : HINDER)
}

// Compiled regions are shared by runs. Door positions, exclusions and the
// set of surviving plant effects belong to one battle and one casting.
export function vegetation(grid,regions,freeze) {
    const fixed=new WeakMap()
    const active=[]
    function contains(area,p) {
        const {center,exclude,clear,radius,clearings}=area
        return center.levelId===p.levelId &&
            Math.hypot((center.x-p.x)*grid.feet,(center.y-p.y)*grid.feet,center.elevation-p.elevation)<=radius+EPS &&
            !clearings?.some(c=>p.x>=c.x && p.y>=c.y && p.x<c.x+c.width && p.y<c.y+c.height) &&
            !exclude.some(r=>r.contains(p)) && clear(center,p)
    }
    function remember(zone) {
        let area=fixed.get(zone)
        if (!area) {
            const exclude=(zone.excludeRegions??[]).map(id=>regions.byId.get(id)).filter(Boolean)
            area={center:body(grid,zone),exclude,clearings:zone.plantClearings,clear:freeze(),radius:zone.radius,mode:zone.plantMode}
            fixed.set(zone,area)
        }
        return area
    }
    // A temporary clearing overrides growth. The instant growth is still
    // present when that instruction ends. Later instructions override older ones.
    function modifier(p,known=false) {
        if (!active.length || !known && !regions.vegetation(p)) return 0
        let layers=0
        for (const area of active) if (contains(area,p)) layers=applyMode(layers,area.mode)
        return layers
    }
    function ground(p,action,profile,layers) {
        return regions.active ? regions.difficulty(p,action,profile,!!(layers & CLEAR)) : 1
    }
    function cost(p,action,profile,layers,base=ground(p,action,profile,layers)) {
        if (!layers || layers & CLEAR || profile.ignored.has("all") || profile.ignored.has("plants")) return base
        const factor=base.factor??base
        if (layers & GROW && factor<4 && !profile.ignored.has("nonmagical")) return {factor:4,kind:"ordinary"}
        if (layers & HINDER && factor<2 && !profile.ignored.has("magical")) return {factor:2,kind:"magical"}
        return base
    }
    const normal={ignored:new Set()}
    function alters(p,mode,profile=normal,exclude) {
        const plants=regions.vegetation(p)
        if (!plants || profile.air || profile.ether || profile.ignored.has("all")) return false
        if (exclude?.some(id=>regions.byId.get(id)?.contains(p)??true)) return false
        const current=modifier(p,true)
        const next=applyMode(current,mode)
        if (current===next || current & CLEAR && mode==="grow") return false
        const base=ground(p,"walk",profile,current)
        const before=cost(p,"walk",profile,current,base)
        const after=cost(p,"walk",profile,next,(current ^ next) & CLEAR ? undefined : base)
        const change=(after.factor??after)-(before.factor??before)
        return mode==="clear" ? change<0 : change>0
    }
    function available(zone,clear) {
        if (!regions.plantIndex) return false
        const center=body(grid,zone), radius=zone.radius, reach=radius/grid.feet
        const exclude=zone.excludeRegions.map(id=>regions.byId.get(id))
        if (exclude.some(r=>!r)) return false
        const area={center,exclude,clear,radius}
        const check=p=>contains(area,p) && alters(p,zone.plantMode)
        if (check(center)) return true
        // Only explicit area choices need a witness away from the center.
        // Search the marked bounds, not all cells on a potentially huge map.
        for (const r of regions.plantIndex(center.x-reach,center.y-reach,center.x+reach,center.y+reach)) {
            if (exclude.includes(r)) continue
            const [l,t,right,bottom]=r.bounds
            const left=Math.max(l,center.x-reach),top=Math.max(t,center.y-reach)
            const x1=Math.min(right,center.x+reach),y1=Math.min(bottom,center.y+reach)
            if (left>x1 || top>y1) continue
            const elevation=Math.max(r.bottom??-Infinity,Math.min(center.elevation,r.top??Infinity))
            const q={...center,x:(left+x1)/2,y:(top+y1)/2,elevation}
            if (check(q)) return true
            const step=Math.max(1,reach/60)
            for(let x=Math.floor(left)+.5;x<=x1;x+=step) for(let y=Math.floor(top)+.5;y<=y1;y+=step) {
                q.x=x
                q.y=y
                if (r.contains(q) && check(q)) return true
            }
        }
        return false
    }
    const covers=(zone,p)=>!!regions.vegetation(p) && contains(remember(zone),p)
    return {active,remember,modifier,cost,alters,available,covers}
}
