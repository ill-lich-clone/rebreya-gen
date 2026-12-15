import {body,distance,EPS,onLevel} from "./geometry.mjs"
import {ethereal} from "./space-guards.mjs"

export const detectionSpell="detect-evil-and-good"
export const divineSense="divine-sense"
export const rangeOfSense=key=>key===divineSense ? 60 : 30
export const sanctity=value=>value==="consecrated" || value==="desecrated" ? {sanctity:value} : {}
const thresholds={wood:3,dirt:3,earth:3,stone:1,metal:1/12,iron:1/12,steel:1/12,lead:0}

export function penetrates(wall) {
    const threshold=thresholds[wall.material?.toLowerCase().trim()]
    return wall.thickness>0 && wall.thickness<threshold
}

export function recognizedBy(key,t) {
    if (t.dead || t.hidden || t.srdIsolated || !t.position) return false
    if (key===detectionSpell && t.srdEffects?.some(e=>e.key==="mind-blank" && !e.removed)) return false
    const kind=t.srd?.kind || t.creatureType
    return kind==="fiend" || kind==="celestial" || kind==="undead" ||
        key===detectionSpell && (kind==="aberration" || kind==="elemental" || kind==="fey" || !!t.srd?.feySpirit)
}

export function detectInScene(grid,lineOfEffect,ray,barrierBetween) {
    return (actor,target,key,place=false)=>{
        if (!actor.position || actor.srdIsolated || actor===target || ethereal(actor)!==ethereal(target) ||
            !place && !recognizedBy(key,target)) return false
        const a=body(grid,actor), b=body(grid,target)
        if (distance(grid,a,b)>rangeOfSense(key)) return false
        if (key===divineSense || ethereal(actor)) return lineOfEffect(actor,target,place)
        return !barrierBetween(a,b) && ray(a,b,"move",null,{detect:true})
    }
}

export function sacredPlaces(snapshot,regions,grid,detect) {
    const areas=regions.regions.filter(r=>r.sanctity)
    const symbols=snapshot.tiles?.filter(t=>t.sanctity && !t.hidden) ?? []
    return function* places(actor,key,objects) {
        if (ethereal(actor) || actor.srdIsolated || !actor.position) return
        for (const t of objects ?? []) {
            if (t.sanctity && !t.srdBanished && detect(actor,t,key,true)) yield {placeId:t.id,sanctity:t.sanctity}
        }
        if (!areas.length && !symbols.length) return
        const p=body(grid,actor)
        for (const tile of symbols) {
            if (!onLevel(tile,p)) continue
            const position={x:tile.x+(tile.width-1)/2,y:tile.y+(tile.height-1)/2,levelId:p.levelId,elevation:tile.elevation}
            if (detect(actor,{position},key,true)) yield {placeId:"tile:"+tile.id,sanctity:tile.sanctity}
        }
        const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))
        for (const area of areas) {
            if (!onLevel(area,p)) continue
            const [l,t,r,b]=area.bounds
            const elevation=clamp(p.elevation,area.bottom ?? -Infinity,area.top ?? Infinity)
            const near=(x,y)=>{
                const position={x:x-.5,y:y-.5,levelId:p.levelId,elevation}
                return area.contains({x,y,elevation,levelId:p.levelId}) && detect(actor,{position},key,true)
            }
            const x=clamp(p.x,l+EPS,r-EPS),y=clamp(p.y,t+EPS,b-EPS)
            let seen=near(x,y)
            if (!seen && Math.hypot(p.x-x,p.y-y)*grid.feet<=rangeOfSense(key)+grid.feet) {
                const step=Math.max(.5,(r-l)/96,(b-t)/96)
                const reach=rangeOfSense(key)/grid.feet+1
                for (let u=Math.max(l+EPS,p.x-reach);u<Math.min(r,p.x+reach) && !seen;u+=step)
                    for (let v=Math.max(t+EPS,p.y-reach);v<Math.min(b,p.y+reach);v+=step)
                        if (near(u,v)) {seen=true;break}
            }
            if (seen) yield {placeId:"region:"+area.id,sanctity:area.sanctity}
        }
    }
}

export function hasShapechanger(target) {
    return target.srd?.shapechanger || target.srdEffects?.some(e=>!e.removed && e.form && e.original?.srd?.shapechanger)
}

export function trueFormOf(grid,canSee,observer,target) {
    const witch=observer.srd?.features?.["witch-sight"], range=observer.senses?.truesight ?? 0
    if (!(range>0 || witch) || observer===target || !target.position || !observer.position || target.hidden || target.dead) return
    const transformation=target.srdEffects?.find(e=>!e.removed && (e.form || e.key==="alter-self" || e.key==="mislead" || e.key==="invisibility"))
    const shapechanger=!!hasShapechanger(target)
    if (!shapechanger && !transformation) return
    const d=distance(grid,body(grid,observer),body(grid,target))
    if (d>Math.max(range,witch?30:0) || !canSee(observer,target,false,true)) return
    const original=transformation?.original?.srd ?? target.srd
    return {kind:original?.kind || transformation?.original?.creatureType || target.creatureType,
        species:original?.species,shapechanger,change:transformation?.key}
}
