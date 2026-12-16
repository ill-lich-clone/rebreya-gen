import {dimSight} from "../origins/shade.mjs"
import {windDeaf} from "../origins/auras.mjs"
import {handCover,blocked,interpositions} from "./interposition.mjs"
import {freeMovement,spiderGrip,spiderShoes} from "../srd/movement-effects.mjs"
import {vegetation} from "./vegetation.mjs"
import {throughImage} from "./image.mjs"
import {detectInScene,divineSense,detectionSpell,penetrates,sacredPlaces,trueFormOf} from "./detection.mjs"
import {
    activeZone, body, blocksDirection, crosses, distance, EPS, hitsBody, hitsWall, inBounds,
    keyOf, nearest, onLevel, passageDistance, rayHitsBody, spatialIndex, squared, wallBounds, wallIntersection
} from "./geometry.mjs"
import {crossShell} from "./ice-shell.mjs"
import {forceBetween,nearFace} from "./force.mjs"
import {webCell,sameWeb} from "./web.mjs"
import {spreadingVolume} from "./spread.mjs"
import {jumpProfile} from "./jump.mjs"
import {cutWalls,throughHole} from "./passages.mjs"
import {touchesBand} from "./wall-band.mjs"
import {onDeck,rampSteps} from "./stone-deck.mjs"
import { prepareRegions } from "./regions.mjs"
import { findPath } from "./path.mjs"
import { effectSuppressed, ethereal, fogBlocksRay, living, outlined, sheltered, veilSuppressed } from "./space-guards.mjs"

export { captureScene } from "./capture.mjs"

const compiled = new WeakMap()
const noDoors = Object.freeze([])
const editable = wall => wall?.door === 1 && wall.ds !== 2
const has = (actor, status) => status==="deafened" && windDeaf(actor) || actor.conditions?.some(c => (c.id ?? c) === status && !effectSuppressed(actor,c))
const invisible = actor => (actor.invisible || has(actor,"invisible") ||
    actor.activeEffects?.some(e=>e.kind==="greater-invisibility" && !effectSuppressed(actor,e))) && !outlined(actor) && !actor.originBranded && !actor.oathBranded
const enchanted = (actor, key) => actor.srdEffects?.some(e => e.key === key && !e.removed && !effectSuppressed(actor,e))
const rawDistance = (p, q, grid) => Math.hypot((p.x - q.x) * grid.feet, (p.y - q.y) * grid.feet, (p.elevation ?? 0) - (q.elevation ?? 0))
const enabled = (source, darkness) => !source.darkness ||
    (darkness >= source.darkness.min && darkness <= source.darkness.max)

function corner(b, dx, dy) {
    return { ...b, x: b.x + dx * b.w * (b.hex && b.columns ? 0.49 : 0.99),
        y: b.y + dy * b.h * (b.hex && !b.columns ? 0.49 : 0.99) }
}

function sameBody(a, b) {
    return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h &&
        a.elevation === b.elevation && a.levelId === b.levelId && a.depth === b.depth
}

function inCone(origin, target, rotation, angle) {
    if (angle == null || angle >= 360) return true
    const dx = target.x - origin.x, dy = target.y - origin.y
    const a = rotation * Math.PI / 180
    // Foundry points down at 0 degrees and rotates clockwise.
    return dy * Math.cos(a) - dx * Math.sin(a) >= Math.hypot(dx, dy) * Math.cos(angle * Math.PI / 360) - EPS
}

function compile(snapshot) {
    let data = compiled.get(snapshot)
    if (data) return data
    const grid = { ...snapshot.grid, defaultLevel: snapshot.defaultLevel ?? "" }
    const walls = snapshot.walls ?? []
    data = {
        grid, regions: prepareRegions(snapshot), wallIndex: spatialIndex(walls, wallBounds),
        shadows: (snapshot.lights ?? []).some(light => light.negative),
        lightsAt: spatialIndex(snapshot.lights ?? [], light => {
            const r = Math.max(light.bright, light.dim) / grid.feet
            return [light.x - r, light.y - r, light.x + r, light.y + r]
        }),
        gates: new Map(walls.filter(wall => wall.door).map(wall => [wall.id, wall])),
        originals: new Map((snapshot.tokens ?? []).map(t => [keyOf(t), t]))
    }
    compiled.set(snapshot, data)
    return data
}

// Ambient lights test darkness at the source, including local adjustments.
export function ambientEnabled(snapshot,source,levelId) {
    if (!source.darkness || source.darkness.min===0 && source.darkness.max===1) return true
    const origin=source.levelId==null ? {...source,levelId} : source
    return enabled(source,compile(snapshot).regions.darkness(origin))
}

// The snapshot is read-only and can be shared across a series. Live positions,
// statuses, doors and spell effects belong to one simulation only.
export function createSceneRuntime(snapshot) {
    const { grid, wallIndex: staticWalls, lightsAt, gates, originals, regions, shadows } = compile(snapshot)
    let wallIndex = staticWalls, routesThroughRegions = regions
    const doors = new Map()
    const inspections = new Map()
    const extinguished = new Set()
    let flameRevision=0,brightness,flameFrame
    function setBrightness(id,mode) {
        if (brightness?.get(id)===mode) return false
        if (mode) (brightness??=new Map()).set(id,mode)
        else {
            brightness.delete(id)
            if (!brightness.size) brightness=undefined
        }
        flameRevision++
        flameFrame=undefined
        return true
    }
    function setFlame(id,lit) {
        if (lit!==extinguished.has(id)) return false
        if (lit) extinguished.delete(id)
        else extinguished.add(id)
        flameRevision++
        return true
    }
    const routes = new WeakMap(), sightRays = new WeakMap()
    let revision = 0
    // Sight, sound and areas observe every transition. Only path searches
    // can reuse the geometry from before a single reversed door change.
    let routeRevision=0, lastDoor, paceZones, constructions
    function setConstructions(list){
        constructions=list.size?list:null
        routeRevision=++revision
        lastDoor=undefined
    }
    function addPaceZone(anchor,radius){
        ;(paceZones??=[]).push({center:footprint(anchor),team:anchor.team,radius})
        routeRevision=++revision
        lastDoor=undefined
    }
    const detect=detectInScene(grid,lineOfEffect,ray,barrierBetween)
    const spreads=spreadingVolume(snapshot,physical)
    const shadowSpread=spreadingVolume(snapshot,(a,b)=>ray(a,b,"light",null,{includeEnd:true}))
    for (const wall of gates.values()) doors.set(wall.id, wall.ds === 1)
    let tokens, carriers, luminous, zones = [], borderZones = [], hasLantern = false
    const maceLight={bright:20,dim:40,walls:true}
    let decks = [], iceWalls = [], barriers = [], movementZones = [], terrainZones = [], antimagic = []
    const original = actor => originals.get(keyOf(actor))
    const footprint = (actor, position) => body(grid, actor, position)
    const lightOf = actor => actor.light === undefined ? original(actor)?.light : actor.light
    const opened = (wall, proposed) => wall.door && (doors.get(wall.id) || proposed?.has(wall.id))

    function setTokens(list) {
        tokens = []
        carriers = []
        luminous = []
        const present = new Set()
        for (const t of list) {
            if (!t.position) continue
            if (!t.excluded) tokens.push(t)
            present.add(keyOf(t))
            if (lightOf(t)) carriers.push(t)
            if (t.srd?.monster?.light || t.srd?.maceLights) luminous.push(t)
        }
        // A token excluded from combat or lacking an Actor can still light a
        // room. Prefer the run's current carrier and never add it a second time.
        for (const [id, t] of originals) if (t.light && !present.has(id)) carriers.push(t)
    }
    setTokens(snapshot.tokens ?? [])

    const plants=vegetation(grid,regions,()=>{
        const snapshot={wallIndex,iceWalls,doors:new Map(doors)}
        const obstacles=barriers
        return (a,b)=>ray(a,b,"move",null,snapshot) && !barrierBetween(a,b,false,obstacles)
    })

    function setZones(list) {
        if (!list.length && !zones.length && !borderZones.length) return
        plants.active.length=0
        // Each path can test hundreds of rays and adjacent cells. Classify the
        // active effects once when the spell state changes.
        const passages = [], portals = []
        zones = []
        hasLantern = false
        borderZones=[]
        decks = []
        iceWalls = []
        barriers = []
        movementZones = []
        terrainZones = []
        antimagic = []
        for (const zone of list) {
            if (!activeZone(zone)) continue
            if (zone.points?.length) {
                const group=zone.etherealPlane ? borderZones : zones
                for (const position of zone.points) group.push({...zone,position,center:footprint(position)})
                continue
            }
            const z = { ...zone, center: footprint(zone.lantern || zone.auraBody ? zone : zone.position) }
            if (z.etherealPlane && z.kind!=="barrier") {
                borderZones.push(z)
                continue
            }
            zones.push(z)
            if (z.lantern) {
                z.bright=z.dimOnly?0:z.radius
                z.dim=z.dimRadius
                if (z.bright>0) hasLantern=true
            }
            if (z.kind==="antimagic") antimagic.push(z)
            if (z.icy) terrainZones.push({...z,kind:"difficultTerrain",height:0,grounded:true})
            switch (z.kind) {
                case "passage": passages.push(z); break
                case "portal": portals.push(z); break
                case "stoneDeck": decks.push(z); break
                case "waterWall":
                    for(const part of z.sections){
                        if(part.hp===null)terrainZones.push({kind:"difficultTerrain",band:part.band,center:z.center})
                        else if(part.hp>0){
                            const panel={kind:"iceWall",center:{...z.center,elevation:part.base},segment:part.c,height:part.height}
                            iceWalls.push(panel)
                            movementZones.push(panel)
                        }
                    }
                    break
                case "iceWall": case "stoneWall": {
                    if (!z.sections || z.shell) {
                        iceWalls.push(z)
                        movementZones.push(z)
                        break
                    }
                    // Merge adjoining intact panels in this runtime only. A
                    // single straight wall needs a single test for a sight ray.
                    let last
                    for (const part of z.sections) {
                        if (!part.hp) {last=null;continue}
                        const [x,y,u,v]=part.c
                        const s=last?.segment
                        if (s && last.height===part.height && s[2]===x && s[3]===y &&
                            Math.abs((u-x)*(y-s[1])-(v-y)*(x-s[0]))<EPS) {
                            s[2]=u
                            s[3]=v
                            continue
                        }
                        last={kind:"iceWall",center:z.center,segment:[...part.c],height:part.height}
                        iceWalls.push(last)
                        movementZones.push(last)
                    }
                    break
                }
                case "barrier": barriers.push(z); movementZones.push(z); break
                case "windWall":
                    if (z.segments?.length>1) {
                        for (const segment of z.segments) movementZones.push({...z,segment})
                    } else movementZones.push(z)
                    break
                case "antilife": movementZones.push(z); break
                case "difficultTerrain": case "gust":
                    if (zone.plantMode) plants.active.push(plants.remember(zone))
                    else terrainZones.push(z)
                    break
            }
        }
        wallIndex=passages.length ? spatialIndex(cutWalls(snapshot,passages),wallBounds) : staticWalls
        routesThroughRegions = portals.length || decks.some(d=>d.path) ? { ...regions, portals: true, transitions(p, from, action, profile) {
            const steps = regions.transitions(p, from, action, profile)
            if (decks.length) rampSteps(decks,steps,p,profile)
            for (const z of portals) {
                if (p.levelId !== z.center.levelId || squared(p, z.center) > 0.5 + EPS) continue
                if (z.front && from && (from.x - p.x) * z.front.x + (from.y - p.y) * z.front.y < 0) continue
                steps.push({ ...z.destination, teleport: true, cost: z.cost })
            }
            return steps
        } } : regions
        routeRevision=++revision
        lastDoor=undefined
    }

    function inZone(z, p) {
        if (z.center.levelId !== p.levelId) return false
        if (z.auraBody) return distance(grid,z.center,p)<=z.radius+EPS
        if (z.band) return touchesBand(z.band,p)
        if (z.web) return webCell(z.web,p)!==-1
        if (z.shape==="cylinder") return p.elevation>=z.center.elevation-EPS && p.elevation<=z.center.elevation+z.height+EPS &&
            Math.hypot(z.center.x-p.x,z.center.y-p.y)*grid.feet<=z.radius+EPS
        if (z.shape === "square" || z.shape === "cube") {
            const dx = Math.abs(z.center.x - p.x) * grid.feet, dy = Math.abs(z.center.y - p.y) * grid.feet
            const dz = Math.abs(z.center.elevation - p.elevation)
            return Math.max(dx, dy) <= z.radius + EPS && dz <= (z.shape === "square" ? EPS : z.radius + EPS)
        }
        return rawDistance(z.center, p, grid) <= z.radius + EPS
    }

    function terrainContains(zone, point, flying, proposed) {
        if ((zone.grounded && flying) || !inZone(zone, point)) return false
        if ((zone.quake || zone.magical) && antimagic.length && antimagic.some(z=>
            distance(grid,z.center,point)<=z.radius && (physical(z.center,point,proposed) ||
                obstruction(z.center,point,proposed)<Infinity))) return false
        if (zone.clearings?.some(cube=>{
            const c=footprint(cube.position)
            return Math.max(Math.abs(c.x-point.x)*grid.feet,Math.abs(c.y-point.y)*grid.feet,
                Math.abs(c.elevation-point.elevation))<=cube.half+EPS
        })) return false
        if (zone.etherealPlane) return !barrierBetween(zone.center,point)
        if (zone.spreads) return spreads(zone,point,revision,proposed)
        return !zone.blockedByWalls || physical(zone.center, point, proposed)
    }

    // For scoring many circles, the caller has already filtered grounded
    // occupants and can reuse their footprints for every candidate center.
    function groundProbe(zone) {
        const prepared={...zone,center:footprint(zone.position)}
        if (!snapshot.walls.length && !iceWalls.length && !barriers.length) prepared.blockedByWalls=false
        return p=>terrainContains(prepared,p,false)
    }

    function insideTerrain(zone, actor) {
        if (zone.quake && (actor.srdIsolated || ethereal(actor) || enchanted(actor,"levitate") || enchanted(actor,"gaseous-form"))) return false
        if (zone.plantMode) return !actor.flying && !enchanted(actor,"fly") && !enchanted(actor,"levitate") &&
            !ethereal(actor) && plants.covers(zone,footprint(actor))
        return terrainContains({ ...zone, center: footprint(zone.position) }, footprint(actor),
            actor.flying || enchanted(actor, "fly"))
    }

    function guardianSlow(actor,position) {
        if (!(position ?? actor.position) || actor.srdIsolated || freeMovement(actor)) return false
        const other=ethereal(actor)
        for (const z of other ? borderZones : zones) {
            if (z.kind!=="guardians" || z.exempt?.includes(actor.id)) continue
            const p=footprint(actor,position)
            if (distance(grid,z.center,p)<=z.radius && (other ? !barrierBetween(z.center,p) : physical(z.center,p))) return true
        }
        return false
    }
    function lightlyObscured(actor,target) {
        if (!actor.position || !target.position) return false
        for (const z of ethereal(target) ? borderZones : zones) {
            if (!z.lightlyObscured || z.exceptId && z.exceptId===target.id) continue
            const p=footprint(target)
            if (actor.senses?.blindsight>0 && distance(grid,footprint(actor),p)<=actor.senses.blindsight &&
                (!actor.srd?.monster?.echolocation || canHear(actor,target,actor.senses.blindsight))) return false
            if (terrainContains(z,p,false)) return true
        }
        return false
    }
    function lightsOverlap(first, second) {
        if (second.points) return second.points.some(position=>lightsOverlap(first,{...second,points:null,position}))
        const a = footprint(first.position), b = footprint(second.position)
        const r1 = first.light?.dim ?? first.dimRadius ?? first.radius, r2 = second.light?.dim ?? second.dimRadius ?? second.radius
        if (second.shape==="cylinder") b.elevation=Math.max(b.elevation,Math.min(b.elevation+second.height,a.elevation))
        if (a.levelId !== b.levelId || rawDistance(a, b, grid) > r1 + r2 + EPS) return false
        // The two light rays must reach a common point, including across one-way walls.
        const t = r1 / (r1 + r2)
        const point = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y),
            elevation: a.elevation + t * (b.elevation - a.elevation), levelId: a.levelId }
        const joint = { includeEnd: true }
        return ray(a, point, "light", null, joint) && ray(b, point, "light", null, joint)
    }

    // Project in three dimensions. Token coordinates use grid units, while
    // elevations and sphere radii are in feet, even on metric scenes.
    function nearestOnRay(origin, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y
        const h = a.elevation ?? 0, dh = (b.elevation ?? h) - h
        const dz = dh / grid.feet
        const length2 = dx * dx + dy * dy + dz * dz
        const dot = (origin.x - a.x) * dx + (origin.y - a.y) * dy + ((origin.elevation ?? 0) - h) / grid.feet * dz
        const t = Math.max(0, Math.min(1, dot / (length2 || 1)))
        return { x: a.x + t * dx, y: a.y + t * dy, elevation: h + t * dh, levelId: a.levelId }
    }

    function crossesZone(z, a, b) {
        if (z.magical && antimagic.length && antimagic.some(field=>fieldCovers(field,a) && fieldCovers(field,b))) return false
        if (z.kind==="illusion" && z.side) return throughImage(z,a,b,grid.feet)
        if (z.prism) return forceBetween(z.prism,a,b,grid.feet)
        if (z.band) return touchesBand(z.band,a,b,true)
        if (z.center.levelId !== a.levelId) return false
        if (z.shape==="cylinder") {
            const dz=b.elevation-a.elevation, floor=z.center.elevation, top=floor+z.height
            if (Math.max(a.elevation,b.elevation)<floor-EPS || Math.min(a.elevation,b.elevation)>top+EPS) return false
            const dx=b.x-a.x, dy=b.y-a.y
            let t=((z.center.x-a.x)*dx+(z.center.y-a.y)*dy)/(dx*dx+dy*dy || 1)
            if (dz) {
                const start=(floor-a.elevation)/dz, end=(top-a.elevation)/dz
                t=Math.max(Math.min(start,end),Math.min(Math.max(start,end),t))
            }
            t=Math.max(0,Math.min(1,t))
            return Math.hypot(z.center.x-a.x-dx*t,z.center.y-a.y-dy*t)*grid.feet<=z.radius+EPS
        }
        const closest = nearestOnRay(z.center, a, b)
        if (rawDistance(z.center, closest, grid) > z.radius + EPS) return false
        if (z.spreads && !z.etherealPlane && !spreads(z,closest,revision)) return false
        return z.kind !== "silence" || (z.etherealPlane ? !barrierBetween(z.center,closest) : physical(z.center, closest))
    }

    function ray(a, b, channel, proposed, options) {
        for (const z of options?.iceWalls ?? iceWalls) {
            if (a.levelId !== z.center.levelId) continue
            if (z.shell) {
                if (crossShell(z.shell,a,b)) return false
                continue
            }
            const t = wallIntersection(a, b, { c: z.segment }, options?.includeEnd)
            if (t === null) continue
            const h = a.elevation ?? 0
            const elevation = h + t * ((b.elevation ?? h) - h)
            if (elevation >= z.center.elevation && elevation < z.center.elevation + (z.height ?? 10)) return false
        }
        let limited = false
        const candidates = (options?.wallIndex ?? wallIndex)(Math.min(a.x,b.x),Math.min(a.y,b.y),Math.max(a.x,b.x),Math.max(a.y,b.y))
        for (const wall of candidates) {
            const mode = wall[channel]
            if (!mode || wall.id === options?.ignoreDoor ||
                (options?.doors ? wall.door && options.doors.get(wall.id) : opened(wall,proposed)) || !onLevel(wall,a) ||
                !blocksDirection(wall, a) || wallIntersection(a, b, wall, options?.includeEnd) === null) continue
            if (wall.holes && throughHole(wall,a,b,true)) continue
            if (options?.detect && penetrates(wall)) continue
            if (mode === 10 && !limited) {
                limited = true
                continue
            }
            const threshold = wall.threshold?.[channel]
            if (mode >= 30 && threshold && !options?.ignoreThreshold) {
                const d = Math.sqrt(squared(a, nearest(a, ...wall.c))) * grid.feet
                const extra = channel === "sight" ? Math.min(a.w, a.h) * grid.feet : 0
                if (mode === 30 ? d - extra < threshold : d + extra > threshold) continue
            }
            return false
        }
        return true
    }

    function barrierBetween(a,b,volume=false,obstacles=barriers) {
        for (const z of obstacles) {
            if (z.force) {
                if ((volume || z.force!=="cage") && forceBetween(z,a,b,grid.feet,volume)) return true
            } else if (crossesZone(z,a,b)) return true
        }
        return false
    }

    function physical(a, b, proposed) {
        return a.levelId === b.levelId && ray(a, b, "move", proposed) && !barrierBetween(a, b)
    }

    // Four inset corners determine cover. The center distinguishes a narrow
    // opening from a fully obstructed target when all four corners are blocked.
    function obstruction(a, b, proposed) {
        if (a.levelId !== b.levelId) return Infinity
        if (!snapshot.walls?.length && !iceWalls.length && !barriers.length) return 0
        let blocked = 0
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            if (!physical(a, corner(b, dx, dy), proposed)) blocked++
        }
        if (blocked === 4 && !physical(a, b, proposed)) return Infinity
        return blocked >= 3 ? 5 : blocked ? 2 : 0
    }

    function lineOfEffect(actor, target, pointOnly=false) {
        if (actor.srdSwallowed?.actor===target && !actor.srdSuppressed && !target.srdIsolated) return true
        if (actor!==target && (actor.srdIsolated || target.srdIsolated)) return false
        if (actor !== target && (sheltered(actor) || sheltered(target))) return false
        if (ethereal(actor)!==ethereal(target)) return false
        const a = footprint(actor), b = footprint(target)
        if (ethereal(actor)) return a.levelId===b.levelId && !barrierBetween(a,b)
        if (pointOnly===true) return a.levelId===b.levelId && ray(a,b,"move",null,{includeEnd:true}) && !barrierBetween(a,b)
        return physical(a, b) || obstruction(a, b) < Infinity
    }

    function creatureRank(t) {
        if (t.srd?.sizeRank!=null) return t.srd.sizeRank
        const span=Math.max(t.size?.width || 1,t.size?.height || 1)
        return span<1 ? 0 : Math.ceil(span)+1
    }

    function screened(actor,target,a,b,largerThan=-1) {
        if(constructions && !ethereal(actor))for(const t of constructions){
            if(t.id!==actor.id && t.id!==target.id && !t.srdBanished && largerThan<2 && rayHitsBody(a,b,footprint(t)))return true
        }
        for (const t of tokens) {
            if (keyOf(t)===keyOf(actor) || keyOf(t)===keyOf(target) || t.dead || t.srdIsolated || ethereal(actor)!==ethereal(t)) continue
            if (largerThan>=0 && (creatureRank(t)<=largerThan || t.currentHP===0)) continue
            if (rayHitsBody(a,b,footprint(t))) return true
        }
        return false
    }

    function cover(actor, target) {
        if (actor.srdSwallowed?.actor===target) return 0
        const a = footprint(actor), b = footprint(target)
        const bonus = ethereal(actor) ? (lineOfEffect(actor,target)?0:Infinity) : obstruction(a,b)
        if (bonus===Infinity) return bonus
        for (const z of (ethereal(actor)?borderZones:terrainZones))
            if (z.band?.blades && touchesBand(z.band,a,b,true)) return 5
        for (const z of barriers) if (z.force==="cage" && forceBetween(z,a,b,grid.feet)) return 5
        return bonus || handCover(actor,target) || (screened(actor,target,a,b) ? 2 : 0)
    }

    function reachableFlames(actor,range,area=false,only=null) {
        const p=footprint(actor),r=range/grid.feet,choices=[]
        const check=(id,light,body)=>{
            if (only!=null && (only!==id || !(light?.bright>0 || light?.dim>0))) return
            if (!light?.flame || light.negative || !onLevel(light,p)) return
            const d=distance(grid,p,footprint(body))
            if (d>range+EPS || !lineOfEffect(actor,body)) return
            const ignite=extinguished.has(id)
            if (!area && body!==actor && !(ignite && d<=5) && !canSee(actor,body)) return
            choices.push(area ? {id,ignite} : {id,ignite,anchor:body,mode:brightness?.get(id)})
        }
        for (const l of lightsAt(p.x-p.w-r,p.y-p.h-r,p.x+p.w+r,p.y+p.h+r)) {
            if (l.flame && ambientEnabled(snapshot,l,p.levelId)) check(l.id,l,{position:{levelId:p.levelId,x:l.x-.5,y:l.y-.5,elevation:l.elevation}})
        }
        for (const t of carriers) {
            if (!t.position || t.srdIsolated || ethereal(t) || (t.hidden ?? original(t)?.hidden) || has(t,"burrow")) continue
            check(keyOf(t),lightOf(t),t)
        }
        return choices
    }

    function fieldCovers(z,point) {
        return distance(grid,z.center,point)<=z.radius && (physical(z.center,point) || obstruction(z.center,point)<Infinity)
    }

    function lightSuppressed(point) {
        return antimagic.some(z=>fieldCovers(z,point))
    }

    function lightAt(point,change,checkSun=false,requireLantern=false) {
        let oilLight, revealed=false
        const global = snapshot.globalLight
        let result = global?.enabled && enabled(global, regions.darkness(point)) ? (global.bright ? "bright" : "dim") : "dark"
        const background=result
        let sunlight=checkSun && global?.sunlight===true && result!=="dark"
        let priority = -Infinity
        function apply(source, origin, rotation, id) {
            if (!onLevel(source, point) || (origin.levelId != null && origin.levelId !== point.levelId)) return
            const d = rawDistance(origin, point, grid)
            if (d > Math.max(source.bright ?? 0, source.dim ?? 0) + EPS ||
                !inCone(origin, point, rotation ?? 0, source.angle)) return
            const start = origin.levelId == null ? { ...origin, levelId: point.levelId } : origin
            if (!enabled(source, regions.darkness(start))) return
            if (source.shadow ? !shadowSpread(source.shadow,point,revision) :
                source.walls !== false && !ray(start, point, "light")) return
            if (checkSun && source.sunlight && !source.negative) sunlight=true
            if (source.lantern) {
                // Oil brightens the background without overriding darkness.
                // A dim spell fringe must not extinguish another light.
                if (source.bright>0 && d<=source.bright+EPS) {
                    oilLight="bright"
                    if (requireLantern && !revealed && !lightSuppressed(origin) && !lightSuppressed(point)) revealed=true
                } else oilLight??="dim"
                return
            }
            const rank = source.priority ?? 0
            if (rank < priority || (rank === priority && result === "magicalDarkness")) return
            if (rank>priority) result=background
            const mode=brightness && source.flame ? brightness.get(id) : null
            if (source.negative) result = "magicalDarkness"
            else if (mode==="bright" || mode!=="dim" && source.bright>0 && d<=source.bright+EPS) result = "bright"
            else if (result !== "bright") result = "dim"
            priority = rank
        }
        for (const source of lightsAt(point.x, point.y)) {
            if (change && (change.id===source.id || change.ids?.has(source.id)) ? change.ignite : !extinguished.has(source.id)) apply(source,source,source.rotation,source.id)
        }
        for (const actor of carriers) {
            const source = lightOf(actor)
            if (!source || !actor.position || actor.srdIsolated || ethereal(actor) ||
                (change && (change.id===keyOf(actor) || change.ids?.has(keyOf(actor))) ? !change.ignite : extinguished.has(keyOf(actor))) ||
                (actor.hidden ?? original(actor)?.hidden) || has(actor, "burrow")) continue
            apply(source, footprint(actor), actor.rotation ?? original(actor)?.rotation, brightness && keyOf(actor))
        }
        for (const actor of luminous) {
            if (actor.excluded || actor.dead || !actor.position || actor.srdIsolated || ethereal(actor) ||
                has(actor,"burrow")) continue
            const origin=footprint(actor)
            const source=actor.srd?.monster?.light
            if (source && !actor.hidden && (!source.variable || !actor.srdVeil || veilSuppressed(actor) || outlined(actor)))
                apply(change?.wisp===actor ? change.source : actor.srdWispLight ?? source,origin)
            if (actor.srd?.maceLights?.some(id=>!actor.srdDropped?.has(id)) &&
                !lightSuppressed(origin)) apply(maceLight,origin)
        }
        for (const z of zones) {
            if (z.lantern) {
                if (!change?.lantern || change.replace!==z.id) apply(z,z.center)
                continue
            }
            if (z.magical && antimagic.length && lightSuppressed(point)) continue
            if (z.light) {
                const cylinder=z.shape==="cylinder"
                if (!cylinder || inZone(z,point)) apply({...z.light,priority:z.spellLevel>2?2:1},
                    z.prism ? nearFace(z.prism,point,grid.feet).point : cylinder ? {...z.center,elevation:point.elevation} : z.center)
            }
            if (z.kind === "daylight" || z.kind === "light" || z.kind === "darkness") {
                if (z.kind==="darkness" && z.feature && (z.dormant || antimagic.length && lightSuppressed(point))) continue
                apply({ bright: z.dimOnly ? 0 : z.radius, dim: z.dimRadius ?? z.radius, negative: z.kind === "darkness", sunlight:z.sunlight, shadow:z.kind==="darkness" ? z : null,
                    priority: z.kind === "daylight" || (z.kind === "light" && (z.feature || z.spellLevel > 2)) ? 2 : 1 }, z.center)
            }
        }
        if (change?.lantern) {
            const z=change.lantern
            apply({bright:z.dimOnly?0:z.radius,dim:z.dimRadius,lantern:true},footprint(z))
        }
        if (oilLight && (result==="dark" || result==="dim")) result=oilLight
        if (requireLantern && (!revealed || result!=="bright")) return null
        return checkSun ? sunlight && result!=="magicalDarkness" : result
    }

    function shadowBetween(a, b) {
        const dark = origin => lightAt(nearestOnRay(origin, a, b)) === "magicalDarkness"
        if (shadows) {
            const sources = lightsAt(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y))
            for (const source of sources) if (source.negative && onLevel(source, a) && dark(source)) return true
        }
        for (const t of carriers) if (lightOf(t)?.negative && dark(footprint(t))) return true
        return zones.some(z => {
            if (z.kind !== "darkness" || z.center.levelId !== a.levelId) return false
            const point = nearestOnRay(z.center, a, b)
            return inZone(z, point) && lightAt(point) === "magicalDarkness"
        })
    }

    // Probe the surroundings of an old sighting from the observer's
    // current square. No tokens, hidden or otherwise, enter this query.
    function searchView(actor,area) {
        if (!snapshot.walls?.length && !iceWalls.length) return null
        const a=footprint(actor), b=footprint(area), offset=15/grid.feet
        const {x,y,width,height}=snapshot.bounds, samples=[]
        let blocked=false
        for (const dx of [-offset,0,offset]) for (const dy of [-offset,0,offset]) {
            if (!dx && !dy) continue
            const point={...b,x:b.x+dx,y:b.y+dy}
            if (point.x<x || point.x>=x+width || point.y<y || point.y>=y+height) continue
            samples.push(point)
            if (!blocked && !ray(a,point,"sight")) blocked=true
        }
        if (!blocked) return null
        return position=>{
            const from=footprint(actor,position)
            if (!hasSightRay(actor,from,b)) return -1
            let clear=0
            for (const point of samples) if (ray(from,point,"sight")) clear++
            return clear
        }
    }

    function hasSightRay(actor, a, b) {
        if (!snapshot.walls?.length && !iceWalls.length) return true
        const cached = sightRays.get(actor)
        if (cached?.revision === revision && sameBody(a, cached.a) && sameBody(b, cached.b)) return cached.clear
        const clear = ray(a, b, "sight") || [-1, 1].some(dx => [-1, 1].some(dy => ray(a, corner(b, dx, dy), "sight")))
        // Cache geometry only. A creature's senses, conditions and carried
        // lights may change without movement between two actions.
        sightRays.set(actor, { a, b, clear, revision })
        return clear
    }

    const senseOrigin=t=>t.srdProxy?.zone.position ?? t.position
    function canSee(actor, target, illuminated=false, eyesOnly=false, ignoreImage=null,flame=null,hiding=false) {
        const seen=sightCheck(actor,target,illuminated,eyesOnly,ignoreImage,flame,hiding)
        // Only a real observer can break hiding. Movement and light previews use
        // surrogate tokens or override one of the visibility inputs.
        if (seen && target.sneakingFrom?.has(actor.id) && !hiding && !illuminated && !eyesOnly &&
            !ignoreImage && !flame && tokens.includes(actor) && tokens.includes(target)) {
            target.sneakingFrom.delete(actor.id)
            if (!target.sneakingFrom.size) {
                target.sneaking=false
                target.sneakingFrom=undefined
            }
        }
        return seen
    }
    function sightCheck(actor,target,illuminated,eyesOnly,ignoreImage,flame,hiding) {
        if (actor!==target && (actor.srdIsolated || target.srdIsolated)) return false
        if (actor !== target && (sheltered(target) || enchanted(actor, "demiplane") || enchanted(actor, "meld-into-stone"))) return false
        if ((target.hidden ?? original(target)?.hidden) || has(target, "hidden") || has(actor, "unconscious")) return false
        const a = footprint(actor,senseOrigin(actor)), b = footprint(target)
        if (a.levelId !== b.levelId) return false
        const source = original(actor), senses = actor.senses ?? source?.senses ?? {}
        const d = distance(grid, a, b)
        const here=ethereal(actor), there=ethereal(target)
        if (there && !here && !(senses.truesight>0 && senses.truesight>=d) &&
            !(senses.seeInvisibility>0 && senses.seeInvisibility>=d)) return false
        if (here && !there && d>60) return false
        // dnd5e 6.0.6 DetectionModeBlindsight uses sight collisions, with
        // proximity thresholds disabled even right next to a window.
        if (!eyesOnly && senses.blindsight > 0 && senses.blindsight >= d && !has(actor, "burrow") && !has(target, "burrow") &&
            (!actor.srd?.monster?.echolocation || canHear(actor,target,senses.blindsight)) &&
            ray(a, b, "sight", null, { ignoreThreshold: true }) && !barrierBetween(a, b)) return true
        if(actor.srd?.origins?.rules["blind-beyond"])return false
        const marked=target.spikeBy && target.spikeBy===actor.id && here===there
        const crossing=!marked && target.sneaking && target.sneakingFrom?.has(actor.id) &&
            target.srd?.origins?.rules["stealth-move"]
        if(crossing && (target.passageMask?.has(actor.id) || lightlyObscured(actor,target) || cover(actor,target)>0))return false
        if(!marked && (hiding || target.sneaking && (!target.sneakingFrom || target.sneakingFrom.has(actor.id))) && actor!==target &&
            (target.srd?.origins?.rules["mask-of-wild"] || target.srd?.origins?.rules.skulker) && lightlyObscured(actor,target))return false
        if (!marked && (hiding || target.sneaking && (!target.sneakingFrom || target.sneakingFrom.has(actor.id))) &&
            actor!==target && target.srd?.features?.["naturally-stealthy"] &&
            screened(actor,target,a,b,target.srd.sizeRank ?? 1)) return false
        const sight = actor.sight ?? source?.sight
        if (has(actor, "blinded") || sight?.visionMode === "blindness") return false
        if (!inCone(a, b, actor.rotation ?? source?.rotation ?? 0, sight?.angle)) return false
        if (here && there) return !barrierBetween(a,b) &&
            !borderZones.some(z=>(z.kind==="fog" && !z.clearFor?.includes(actor.id) || z.prism || z.band?.opaque || z.kind==="illusion" && !actor.ignoresIllusions && z.id!==ignoreImage && !z.clearFor?.includes(actor.id)) && crossesZone(z,a,b)) &&
            (marked || !invisible(target) || target.houndOwner && target.houndOwner===actor.id ||
            senses.truesight>0 && senses.truesight>=d || senses.seeInvisibility>0 && senses.seeInvisibility>=d)
        if (!hasSightRay(actor, a, b)) return false
        if (zones.some(z => (z.kind === "fog" && !z.clearFor?.includes(actor.id) || z.prism || z.band?.opaque) && crossesZone(z, a, b) &&
            (!z.clearings?.length || fogBlocksRay(z, a, b, grid)))) return false
        if (senses.truesight > 0 && senses.truesight >= d) return true
        if (!actor.ignoresIllusions && zones.some(z => z.kind === "illusion" && z.id!==ignoreImage && !z.clearFor?.includes(actor.id) && crossesZone(z, a, b))) return false
        let lampLight
        if (!marked && invisible(target) && !(target.houndOwner && target.houndOwner===actor.id) && !(senses.seeInvisibility>0 && senses.seeInvisibility>=d) &&
            !(actor.srd?.features?.["witch-sight"] && d<=30)) {
            if (!hasLantern && !flame?.lantern) return false
            lampLight=lightAt(b,flame,false,true)
            if (!lampLight) return false
        }
        if (actor.srd?.features?.["devils-sight"] && d <= 120) return true
        if (shadowBetween(a, b)) return false
        const light = lampLight ?? lightAt(b,flame)
        if (light === "magicalDarkness") return false
        if (!marked && actor!==target && (target.srd?.origins?.rules.skulker || crossing) &&
            (hiding || target.sneaking && (!target.sneakingFrom || target.sneakingFrom.has(actor.id))) &&
            dimSight(light,actor,d))return false
        if (senses.darkvision > 0 && senses.darkvision >= d) return true
        if (sight?.enabled && sight.range > 0 && sight.range >= d) return true
        return (illuminated || light !== "dark") && (sight?.lightRange == null || sight.lightRange >= d)
    }

    // The installed 2014 SRD places the cloud at a fixed height above
    // the caster. The image boundary is not a ceiling or a wall.
    function stormCloud(actor) {
        const p=footprint(actor)
        const level=snapshot.levels?.find(l=>l.id===p.levelId)
        const elevation=p.elevation+100
        if (level?.top!=null && elevation+5>level.top+EPS) return null
        const above={position:{...actor.position,elevation},size:actor.size,etherealPlane:ethereal(actor)}
        if (!lineOfEffect(actor,above,true)) return null
        if ((snapshot.storm ?? snapshot.weather==="rainStorm") && snapshot.outdoors!==false &&
            !regions.shelteredFromWeather(p)) return {storm:true}
        if (!canSee(actor,above)) return null
        const radius=60/grid.feet, bottom=level?.bottom ?? 0
        for (const w of wallIndex(p.x-radius,p.y-radius,p.x+radius,p.y+radius)) {
            if (!w.move || !onLevel(w,p) || opened(w) || w.height>0 && bottom+w.height<=elevation-5+EPS) continue
            if (squared(p,nearest(p,...w.c))<radius*radius-EPS) return null
        }
        return {storm:false}
    }

    function inspectImage(viewer,zone,combatants,team) {
        const location={position:zone.position,etherealPlane:zone.etherealPlane}
        if (!canSee(viewer,location,false,true,zone.id)) return false
        if (viewer.team===team) {
            // A friendly image is still opaque. Only a previously observed
            // position can justify studying it, never a current hidden token.
            if (combatants.some(t=>t.team!==team && t.team!=="neutral" && !t.dead && t.currentHP>0 &&
                t.engaged!==false && t.position && canSee(viewer,t))) return false
            for (const {position,size} of viewer.memory.values()) {
                const last={position,size}
                if (!canSee(viewer,last) && canSee(viewer,last,false,false,zone.id)) return true
            }
            return false
        }
        let blocked=zone.kind==="double"
        for (const t of combatants) {
            if (t.team!==team || t.dead || t.engaged===false || t.hidden || !t.position) continue
            if (canSee(viewer,t)) return false
            if (!blocked && canSee(viewer,t,false,false,zone.id)) blocked=true
        }
        return blocked
    }
    function canSense(actor, target) {
        if (actor.srdIsolated || target.srdIsolated) return false
        if (has(actor, "unconscious") || (target.hidden ?? original(target)?.hidden) || has(target, "hidden")) return false
        const a = footprint(actor), b = footprint(target)
        if (actor.srdProxy) return canSee(actor,target)
        const radius = (actor.senses ?? original(actor)?.senses)?.tremorsense
        if (a.levelId!==b.levelId || sheltered(target)) return false
        if (ethereal(actor)!==ethereal(target)) return canSee(actor,target)
        if (target.srdLocatedBy && (target.sneaking || invisible(target))) {
            const p=target.srdLocatedBy.get(actor.id), q=target.position
            if (p && q && p.x===q.x && p.y===q.y && p.elevation===q.elevation && p.levelId===q.levelId) return true
        }
        if (actor.srd?.monster?.webSense) {
            for (const z of ethereal(actor)?borderZones:zones)
                if (z.web && sameWeb(z.web,a,b)) return true
        }
        if (actor.srdEffects?.some(e=>!e.removed && (e.key===divineSense || e.key===detectionSpell) && detect(actor,target,e.key))) return true
        const features=actor.srd?.features
        const hearing=actor.senses?.blindsense ?? (features?.blindsense ? 10 : 0)
        if (hearing>0 && (target.sneaking || invisible(target)) && canHear(actor,target,hearing)) return true
        if (features?.["feral-senses"] && !target.sneaking && invisible(target) && !has(actor,"blinded") &&
            !has(actor,"deafened") && !actor.srdSilenced && !ethereal(target) &&
            distance(grid,a,b)<=30) return true
        return (radius > 0 && !target.flying && !actor.flying && !sheltered(target) && !ethereal(target) && a.elevation === b.elevation &&
            distance(grid, a, b) <= radius) || canSee(actor, target)
    }

    function silent(source) {
        return source.srdIsolated || source.srdSilenced || sheltered(source) ||
            has(source,"silenced") || has(source,"silence")
    }

    // The caller may be deaf, or all listeners may be behind a soundproof
    // wall. Neither circumstance stops the caller from making a sound.
    function canEmitSound(source) {
        if (silent(source)) return false
        const blockers=ethereal(source) ? borderZones : zones
        if (!blockers.length) return true
        const p=footprint(source)
        return !blockers.some(z=>z.kind==="silence" && crossesZone(z,p,p))
    }

    function canHear(listener, source, feet) {
        if (listener.srdIsolated || listener.srdSilenced && !listener.srdProxy || silent(source)) return false
        if (ethereal(source) && !ethereal(listener)) return false
        if (has(listener, "deafened") || has(listener, "unconscious") || has(listener, "silenced") || has(listener, "silence")) return false
        const a = footprint(source), b = footprint(listener,senseOrigin(listener))
        if (a.levelId !== b.levelId || distance(grid, a, b) > feet) return false
        if (ethereal(source) && ethereal(listener)) return !barrierBetween(a,b) &&
            !borderZones.some(z=>z.kind==="silence" && crossesZone(z,a,b))
        return !barrierBetween(a,b) && ray(a, b, "sound") && !zones.some(z => z.kind === "silence" && crossesZone(z, a, b))
    }

    function reachableDoor(wall, p, proposed, reach=5) {
        if (!editable(wall) || !onLevel(wall, p)) return false
        const q = nearest(p, ...wall.c)
        const dx = Math.max(0, Math.abs(q.x - p.x) - p.w)
        const dy = Math.max(0, Math.abs(q.y - p.y) - p.h)
        return Math.hypot(dx, dy) * grid.feet < reach - EPS && ray(p, q, "move", proposed, { ignoreDoor: wall.id }) &&
            !barrierBetween(p, q)
    }

    function slippery(p,proposed) {
        if (regions.active && regions.slippery(p)) return true
        for (const z of terrainZones) if ((z.icy || z.slippery) && terrainContains(z,p,false,proposed)) return true
        return false
    }
    function clinging(t) {
        const p=footprint(t),grip=spiderGrip(t) || enchanted(t,"spider-climb"),shoes=spiderShoes(t)
        return handholdAt(p,null,true,t.monkStride && !shoes && !grip) &&
            (!shoes || grip || !slippery(p,null))
    }

    function handholdAt(p,proposed,contact=false,wallOnly=false) {
        const ceiling=snapshot.levels?.find(l=>l.id===p.levelId)?.top
        if (!wallOnly && ceiling!=null && ceiling>=p.elevation+p.depth-EPS && ceiling<=p.elevation+p.depth+(contact?0:5)+EPS) return true
        const r=5/grid.feet
        for (const w of wallIndex(p.x-p.w-r,p.y-p.h-r,p.x+p.w+r,p.y+p.h+r)) {
            if (!w.move || opened(w,proposed) || !onLevel(w,p) || w.holes && throughHole(w,p,p)) continue
            const q=nearest(p,...w.c)
            const dx=Math.max(0,Math.abs(q.x-p.x)-p.w)
            const dy=Math.max(0,Math.abs(q.y-p.y)-p.h)
            if (contact ? Math.hypot(dx,dy)<EPS : Math.hypot(dx,dy)*grid.feet<5-EPS && ray(p,q,"move",proposed,{ignoreDoor:w.id})) return true
        }
        return false
    }

    function secretDoors(actor) {
        if (!actor.position || !enchanted(actor,"true-seeing") || ethereal(actor) || actor.srdIsolated) return []
        const p=footprint(actor), r=120/grid.feet
        const ids=[]
        for (const w of wallIndex(p.x-r,p.y-r,p.x+r,p.y+r)) {
            if (!w.magicallyHidden || w.door!==2 || !onLevel(w,p)) continue
            const q=nearest(p,...w.c)
            if (squared(p,q)>r*r) continue
            const position={x:q.x-p.w,y:q.y-p.h,levelId:p.levelId,elevation:p.elevation}
            if (canSee(actor,{position,size:actor.size},false,true)) ids.push(w.id)
        }
        return ids
    }
    function inspectDoor(actor,id) {
        if (!doors.get(id)) return
        if (!inspections.has(id)) inspections.set(id,new WeakSet())
        inspections.get(id).add(actor)
    }

    function searchDoors(actor,reach=30) {
        if (!gates.size || ethereal(actor)) return []
        const p=footprint(actor),r=reach/grid.feet
        const points=[]
        for (const w of wallIndex(p.x-p.w-r,p.y-p.h-r,p.x+p.w+r,p.y+p.h+r)) {
            if (!editable(w) || !onLevel(w,p) || inspections.get(w.id)?.has(actor)) continue
            const [x,y,u,v]=w.c
            const mx=(x+u)/2,my=(y+v)/2
            const contact={position:{...actor.position,x:mx-.5,y:my-.5},size:{width:1,height:1}}
            const dist=passageDistance(grid,p,w.c)
            if (dist>reach+EPS) continue
            if (!doors.get(w.id)) contact.doorId=w.id
            else {
                if (!canSee(actor,contact)) continue
                // Approach the far edge of the opening using its normal.
                // No information about occupants beyond the wall is needed.
                const len=Math.hypot(u-x,v-y)
                if (len<EPS) continue
                const nx=(v-y)/len,ny=(x-u)/len
                const side=Math.sign((p.x-mx)*nx+(p.y-my)*ny)
                if (!side) continue
                // Aim at the first tile, even in a one-tile corridor. The
                // route may end one step farther if an ally occupies it.
                const offset=side*(Math.abs(nx)*p.w+Math.abs(ny)*p.h)
                contact.through={x:-nx*side,y:-ny*side}
                contact.position.x-=nx*offset
                contact.position.y-=ny*offset
                contact.passageId=w.id
                contact.range=grid.feet
            }
            points.push({contact,distance:dist})
        }
        return points.sort((a,b)=>a.distance-b.distance)
    }

    function nearbyDoors(actor,reach=5) {
        const p = footprint(actor), r = reach / grid.feet
        const ids = []
        for (const w of wallIndex(p.x - p.w - r, p.y - p.h - r, p.x + p.w + r, p.y + p.h + r)) {
            if (reachableDoor(w, p, null, reach)) ids.push(w.id)
        }
        return ids
    }

    function canDoor(id, open, actor, occupants = tokens, reach=5) {
        if (typeof open!=="boolean") return false
        const w = gates.get(id)
        if (!actor?.position || actor.srdIsolated || ethereal(actor) || doors.get(id) === open || !reachableDoor(w, footprint(actor), null, reach)) return false
        if (!open) {
            for (const t of constructions ? [actor,...occupants,...constructions] : [actor,...occupants]) {
                if (!t.position || t.excluded || t.srdIsolated || ethereal(t)) continue
                const p = footprint(t)
                if (onLevel(w, p) && hitsWall(p, p, w)) return false
            }
        }
        return true
    }

    function door(id, open, actor, occupants = tokens, reach=5) {
        if (!canDoor(id,open,actor,occupants,reach)) return false
        const prior=routeRevision, previous=doors.get(id)
        doors.set(id, open)
        inspections.delete(id)
        revision++
        routeRevision=lastDoor?.id===id && lastDoor.previous===open ? lastDoor.prior : revision
        lastDoor={id,previous,prior}
        return true
    }

    function obstacles(actor, occupants) {
        const others = [], phase=ethereal(actor)
        if(constructions && !phase)for(const t of constructions)
            if(!t.srdBanished && t.id!==actor.id)others.push(footprint(t))
        const nimble=actor.srd?.features?.["halfling-nimbleness"]
        const agile=actor.cuttingThrough || (actor.originDashed || actor.disengaged) && !!actor.srd?.origins?.rules["agile-movement"] ||
            actor.disengaged && actor.srd?.origins?.rules["element-blood"]?.[0]?.element==="fire"
        const rank=nimble && (actor.srd.sizeRank ?? 1)
        const overlap=actor.srd?.monster?.body
        const swarm=actor.srd?.monster?.swarm
        let here
        for (const t of occupants) {
            // A corpse can still be targeted. It no longer seals a corridor.
            // Allies at zero HP, including unstable ones, still occupy space.
            if (!t.position || t.excluded || t.dead || t.srdIsolated || phase!==ethereal(t) || actor.passenger===t || t === actor || (t.id && t.id === actor.id) ||
                (t.tokenId && t.tokenId === actor.tokenId)) continue
            const p=footprint(t)
            // Only a swarm shares space in both directions. Neither case
            // grants an unoccupied destination for a summon or teleport.
            if (swarm || t.srd?.monster?.swarm) p.share="swarm"
            else if (overlap && actor.team && t.team && actor.team!==t.team && t.team!=="neutral")
                p.share=true
            else if (t.srd?.monster?.body && actor.position) {
                here??=footprint(actor)
                if (hitsBody(here,here,p)) p.share=true
            }
            p.passable=agile || !!actor.team && actor.team!=="neutral" && actor.team===t.team ||
                !!nimble && creatureRank(t)>rank
            others.push(p)
        }
        return others
    }

    function terrainExceptions(actor,source) {
        const ignored = new Set(actor.ignoredTerrain ?? source?.ignoredTerrain)
        if (actor.srd?.features?.["lands-stride"]) ignored.add("nonmagical")
        const origin=actor.srd?.origins?.rules
        if(origin){
            const earth=origin["earth-walk"]?.[0]
            if(earth && !actor.flying){
                if(earth.ground)for(const id of earth.ground)ignored.add(id)
                else ignored.add("all")
            }
            if(origin.timberwalk)ignored.add("natural-plants")
            if(actor.acrobatStride || origin.mobile && actor.originDashed || origin["greater-song"] && actor.srdEffects?.some(e=>e.key==="origin-war-song"))ignored.add("all")
            if(origin["agile-movement"] && (actor.disengaged || actor.originDashed))ignored.add("passage")
        }
        if (freeMovement(actor)) ignored.add("all")
        if (enchanted(actor, "water-walk")) for (const type of ["mud", "liquid", "snow"]) ignored.add(type)
        return ignored
    }
    function plantChange(actor,mode,exclude) {
        const source=original(actor)
        const profile={ignored:terrainExceptions(actor,source),disposition:actor.disposition??source?.disposition}
        return plants.alters(footprint(actor),mode,profile,exclude)
    }
    function profileFor(actor) {
        const source=original(actor)
        const ignored=terrainExceptions(actor,source)
        const disposition = actor.disposition ?? source?.disposition
        const webWalker=!!actor.srd?.webWalker
        const climber = !!(actor.monkStride || actor.srd?.features?.["second-story-work"] || actor.srd?.webWalker || actor.srd?.wards?.climbingGloves || actor.movement?.climb)
        const levitating=!!enchanted(actor,"levitate")
        const air = !!(actor.flying || enchanted(actor, "fly") || levitating)
        const gas = !!enchanted(actor, "gaseous-form"), ether = ethereal(actor)
        const alive = living(actor)
        const waterRing=!!actor.monkStride || !!actor.srd?.wards?.waterRing && !actor.srdMobilityBlocked
        const spellGrip=spiderGrip(actor) || enchanted(actor,"spider-climb")
        const slippers=!spellGrip && spiderShoes(actor)
        const wallOnly=!!actor.monkStride && !spellGrip && !slippers
        const spider=!air && !gas && !ether && (spellGrip || slippers || wallOnly)
        const floor=spider ? actor.srdFlightFloor ?? actor.position?.elevation ?? 0 : null
        const sphere=!!actor.srdSphere
        const jump=sphere ? {long:10+grid.feet,standing:10+grid.feet,runUp:0,high:0,vertical:0,key:"sphere"} :
            (regions.jump || terrainZones.length || plants.active.length) && !actor.srdClimbing && !air && !gas && !ether && !actor.srdHold && !has(actor,"prone") &&
            jumpProfile(actor,enchanted(actor,"jump"))
        if(jump?.wall)jump.contact=(p,opened)=>handholdAt(p,opened,true,true)
        const swim=regions.hasWater && (actor.movement?.swim>0 || !!actor.srd?.wards?.climbingGloves ||
            ignored.has("all") && (!actor.srd?.wards?.freeAction || !!enchanted(actor,"freedom-of-movement")))
        const aquaticOnly=swim && actor.movement?.swim>0 && actor.speed===0
        const smallFlyer=air && (actor.srd?.sizeRank!=null ? actor.srd.sizeRank<=1 : actor.size?.width<1)
        const swarm=!!actor.srd?.monster?.swarm
        const noDoors=!!actor.controlledObject
        const tether=actor.chainTether
        const anchor=tether && footprint(tether.actor)
        let key = [actor.id, disposition, !!actor.srdHold, swarm, noDoors, sphere, climber, webWalker, air, smallFlyer, gas, ether, alive, jump?.key, levitating, swim, floor, slippers, wallOnly, waterRing, aquaticOnly, ...ignored].join(":")
        if(anchor)key+=":chain:"+[anchor.x,anchor.y,anchor.elevation,anchor.levelId,anchor.w,anchor.h,tether.reach].join(":")
        const guards=actor.srdGuards && interpositions(grid,actor)
        return { id: actor.id, ignored, guards, anchor, tether, sphere, swarm, noDoors, smallFlyer, disposition, climber, webWalker, swim, spider, slippers, wallOnly, waterRing, floor, aquaticOnly, air, gas, ether, alive, jump, levitating, key }
    }

    // A swarm retains its full footprint against tokens. An individual
    // member determines whether it can pass between walls or through a hole.
    const member=p=>({...p,w:Math.min(.25,p.w),h:Math.min(.25,p.h),depth:Math.min(2.5,p.depth)})
    function movement(others, profile, passages=null, walking=false) {
        const occupied = others.length > 12 ?
            spatialIndex(others, p => [p.x - p.w, p.y - p.h, p.x + p.w, p.y + p.h]) : () => others
        return (a, b, proposed, interact) => {
            if (!inBounds(snapshot.bounds, b)) return null
            if(profile.anchor && (walking || interact) && distance(grid,profile.anchor,b)>profile.tether.reach+EPS)return null
            if (profile.guards && (walking || interact) && blocked(profile.guards,a,b)) return null
            if (interact && profile.spider && (a.elevation>profile.floor || b.elevation>profile.floor)) {
                if (profile.slippers && (slippery(a,proposed) || slippery(b,proposed))) return null
                if (a.elevation!==b.elevation) {
                    if (!handholdAt(a,proposed,true,true)) return null
                } else if (!handholdAt(b,proposed,true,profile.wallOnly) ||
                    !handholdAt({...a,x:(a.x+b.x)/2,y:(a.y+b.y)/2},proposed,true,profile.wallOnly)) return null
            }
            if (interact && profile.levitating && (!handholdAt(a,proposed) || !handholdAt(b,proposed))) return null
            const x = Math.min(a.x, b.x) - a.w, y = Math.min(a.y, b.y) - a.h
            const u = Math.max(a.x, b.x) + a.w, v = Math.max(a.y, b.y) + a.h
            if (!profile.gas) for (const other of occupied(x,y,u,v)) {
                if (interact && other.share || !hitsBody(a,b,other)) continue
                if (!passages || !interact || !other.passable) return null
                if (hitsBody(b,b,other)) passages.add(b)
            }
            if (profile.ether) return barrierBetween(a,b,true) ? null : noDoors
            for (const z of movementZones) {
                if (z.center.levelId !== a.levelId) continue
                if (z.force==="globe" && z.owner===profile.id) continue
                if (z.kind === "barrier" && (z.force ? forceBetween(z,a,b,grid.feet,true) : crossesZone(z,a,b))) return null
                if (z.kind === "antilife" && z.owner !== profile.id && profile.alive && inZone(z, b)) return null
                if (z.shell) {
                    if (crossShell(z.shell,a,b,false,true)) return null
                    continue
                }
                const ice = z.kind === "iceWall"
                const wind = z.kind === "windWall" && (profile.gas || profile.smallFlyer)
                if ((ice || wind) && b.elevation < z.center.elevation + (ice ? z.height ?? 10 : 15) &&
                    b.elevation + b.depth > z.center.elevation && hitsWall(a, b, { c: z.segment })) return null
            }
            let interactions
            const squeeze=profile.swarm && (walking || interact)
            const from=squeeze ? member(a) : a
            const to=!squeeze ? b : a===b ? from : member(b)
            for (const w of wallIndex(x, y, u, v)) {
                if (!w.move || opened(w, proposed) || !onLevel(w, a) || (a !== b && !blocksDirection(w, a)) ||
                    !hitsWall(from, to, w)) continue
                if (w.holes && throughHole(w,from,to)) continue
                if (profile.sphere && !w.door && w.height>0 && w.height<=5 && a!==b) continue
                if (profile.sphere || profile.noDoors || !interact || !reachableDoor(w, a, proposed)) return null
                interactions ??= []
                interactions.push(w.id)
            }
            return interactions ?? noDoors
        }
    }

    // Reuse the collision lookup across the short straight displacement.
    // Passing interact=false keeps ordinary doors closed as well.
    function forcedMovement(actor,occupants=tokens) {
        // Permit separation from a shared starting space. Unlike walking,
        // forced movement cannot newly pass through a third creature.
        const start=footprint(actor)
        const bodies=obstacles(actor,occupants).filter(t=>!t.share || t.share!=="swarm" && !hitsBody(start,start,t))
        const travel=movement(bodies,profileFor(actor),null,true)
        return position=>!!travel(footprint(actor),footprint(actor,position),null,false)
    }

    function placement(actor,occupants=tokens,passThrough=false,walking=false,initial=false) {
        const bodies=obstacles(actor,occupants)
        const check=movement(walking || passThrough || initial ?
            bodies.filter(t=>!(walking && t.share || initial && t.share==="swarm" || passThrough && t.passable)) :
            bodies,profileFor(actor),null,walking || initial)
        return position=>{
            if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return false
            const p=footprint(actor,position)
            if (snapshot.levels?.length && !snapshot.levels.some(level=>level.id===p.levelId)) return false
            return !!check(p,p,null,false)
        }
    }
    function validStart(actor,occupants) {
        const p=actor.position
        if (!Number.isFinite(p?.x) || !Number.isFinite(p.y) || !Number.isFinite(p.elevation ?? 0)) return false
        const source=actor.tokenId && original(actor)
        if (source && sameBody(footprint(source),footprint(actor))) return true
        const level=snapshot.levels?.find(l=>l.id===(p.levelId || snapshot.defaultLevel))
        if (level && (level.bottom!=null && (p.elevation??0)<level.bottom ||
            level.top!=null && (p.elevation??0)+(actor.depth??1)*grid.feet>level.top+EPS)) return false
        return placement(actor,occupants,false,false,true)(p)
    }

    function canPlace(actor,position,occupants=tokens) {
        return placement(actor,occupants)(position)
    }

    function path(actor, target, rangeFeet = 0, occupants = tokens, retreatFeet = null, direction = null, avoid = null) {
        const start = footprint(actor), goal = footprint(target)
        const action = actor.movementAction ?? (actor.flying ? "fly" : "walk")
        const parity = (actor.diagonalSteps ?? 0) % 2
        const others = obstacles(actor, occupants)
        const profile = profileFor(actor)
        if (profile.spider) {
            const top=snapshot.levels?.find(l=>l.id===start.levelId)?.top
            profile.ceiling=top!=null ? top-start.depth : Math.max(start.elevation,goal.elevation)
        }
        // Cache one full route and a bounded list of empty results per
        // creature. Moving any occupant or changing sides invalidates both.
        const cached = !profile.guards && !avoid && !direction && retreatFeet === null ? routes.get(actor) : null
        const reusable=cached?.routeRevision===routeRevision && cached.passageId===target.passageId &&
            cached.profile===profile.key && cached.parity===parity &&
            cached.action===action && sameBody(cached.start,start) && others.length===cached.others.length &&
            others.every((other,i)=>other.passable===cached.others[i].passable && other.share===cached.others[i].share && sameBody(other,cached.others[i]))
        if (reusable) {
            if (cached.steps && cached.rangeFeet===rangeFeet && sameBody(cached.goal,goal))
                return cached.steps.map(step=>({...step}))
            if (cached.empty.some(row=>row.rangeFeet===rangeFeet && sameBody(row.goal,goal))) return []
        }
        const passages=!actor.srdHold && !profile.sphere && others.some(o=>o.passable) ? new WeakSet() : null
        const advance=movement(others,profile,passages)
        const travel=avoid ? (a,b,opened,interact)=>avoid(b) ? null : advance(a,b,opened,interact) : advance
        const terrainCost = (p, from, proposed, mode=action) => {
            if (profile.ether || profile.spider && p.elevation>profile.floor) return 1
            let cost=decks.length && onDeck(decks,p) ? 1 :
                plants.active.length && !profile.air ? plants.cost(p,mode,profile,plants.modifier(p)) :
                regions.active ? regions.difficulty(p,mode,profile) : 1
            if (profile.levitating && !profile.climber && cost<2) cost=2
            if (profile.ignored.has("all") || cost.kind==="pit") return cost
            if (profile.guards?.slow.some(cell=>hitsBody(p,p,cell))) {
                cost={factor:Math.max(2,cost.factor ?? cost),kind:"magical",noJump:true}
            }
            for (const z of terrainZones) {
                if (z.kind === "difficultTerrain" && !(z.exceptId && z.exceptId===actor.id) && terrainContains(z, p, profile.air, proposed)) {
                    if (z.web && profile.webWalker || z.plantsOnly && !regions.vegetation(p)) continue
                    cost = {factor:Math.max(z.difficulty ?? 2,cost.factor ?? cost),kind:"magical",
                        noJump:!!(cost.noJump || z.band)}
                }
                if (z.kind === "gust" && from.levelId===z.center.levelId && Math.abs(from.elevation-z.center.elevation)<=5) {
                    const dx = from.x - z.center.x, dy = from.y - z.center.y
                    const along=(dx*z.dx+dy*z.dy)*grid.feet
                    if (along>0 && along<=z.radius && Math.abs(dx * z.dy - dy * z.dx) * grid.feet <= 5 &&
                        physical(z.center,from,proposed) &&
                        squared(p, z.center) < squared(from, z.center)) cost = { factor: Math.max(2, cost.factor ?? cost), kind: "magical", noJump:true }
                }
            }
            return cost
        }
        const groundCost=!passages ? terrainCost : (p,from,proposed,mode)=>{
            const cost=terrainCost(p,from,proposed,mode)
            if (!passages.has(p)) return cost
            const minimum=profile.ignored.has("all") || profile.ignored.has("nonmagical") || profile.ignored.has("passage") ? 1 : 2
            return {...cost,kind:cost.kind || "ally",factor:Math.max(minimum,cost.factor ?? cost),transit:true,noJump:true}
        }
        const baseTerrain=!regions.hasWater || profile.ether ? groundCost : (p,from,proposed)=>{
            if (!regions.water(p)) return profile.aquaticOnly ? Infinity : groundCost(p,from,proposed)
            const cost=groundCost(p,from,proposed,"swim")
            return {factor:(cost.factor ?? cost)+(profile.swim ? 0 : 1),swim:true,noJump:true,transit:cost.transit}
        }
        const pacing=paceZones?.some(z=>z.team===actor.team)
        const terrain=!pacing ? baseTerrain : (p,from,proposed)=>{
            const price=baseTerrain(p,from,proposed)
            if(!paceZones.some(z=>z.team===actor.team && distance(grid,z.center,p)<=z.radius+EPS &&
                physical(z.center,p,proposed)))return price
            return typeof price==="number"?price/2:{...price,factor:price.factor/2}
        }
        const finish = (p, proposed) => {
            if (passages?.has(p)) return null
            if (target.through && (p.x-goal.x)*target.through.x+(p.y-goal.y)*target.through.y < -EPS) return null
            if (physical(p, goal, proposed) || obstruction(p, goal, proposed) !== Infinity) return noDoors
            if (!gates.size || profile.sphere || profile.noDoors) return null
            const interactions = []
            for (const w of wallIndex(Math.min(p.x, goal.x), Math.min(p.y, goal.y), Math.max(p.x, goal.x), Math.max(p.y, goal.y))) {
                if (w.move && !opened(w, proposed) && crosses(p, goal, w) && reachableDoor(w, p, proposed)) interactions.push(w.id)
            }
            if (!interactions.length || !physical(p, goal, new Set([...(proposed ?? []), ...interactions]))) return null
            return interactions
        }
        const steps = findPath({ grid, start, target: goal, range: Math.max(0, rangeFeet), regions:
            pacing?{...routesThroughRegions,minCost:routesThroughRegions.minCost/2}:routesThroughRegions,
            action, travel, finish, terrain, profile, parity, retreatFeet, direction })
        if (profile.guards || retreatFeet !== null || direction || avoid) return steps
        const entry=reusable ? cached : {routeRevision,passageId:target.passageId,profile:profile.key,start,action,parity,others,empty:[]}
        if (!reusable) routes.set(actor,entry)
        if (!steps.length) {
            if (entry.empty.length===32) entry.empty.shift()
            entry.empty.push({rangeFeet,goal})
            return []
        }
        Object.assign(entry,{goal,rangeFeet,steps})
        return steps.map(step => ({ ...step }))
    }

    return { grid, doors, setConstructions, addPaceZone, extinguished, stormCloud, setTokens, setZones, lightsOverlap, insideTerrain, groundProbe, guardianSlow, lightlyObscured, door, nearbyDoors, searchDoors, inspectDoor, canPlace, validStart, placement, forcedMovement, path, lineOfEffect, cover, searchView,
        screenedArea:(actor,area)=>!!searchView(actor,area), canSee, previewSight:sightCheck, canHear, canEmitSound, canSense,
        screenCrosses:(observer,target,zone)=>crossesZone({...zone,center:footprint(zone.position)},
            footprint(observer,senseOrigin(observer)),footprint(target)),
        canHideFrom:(observer,target)=>!canSee(observer,target,false,false,null,null,true),
        canPass:(actor,p,occupants)=>placement(actor,occupants,true)(p),
        canStep:(actor,p,occupants,passThrough)=>placement(actor,occupants,passThrough,true)(p),
        trueForm:(actor,target)=>trueFormOf(grid,canSee,actor,target),secretDoors,
        inspectImage,detect,sacredPlaces:sacredPlaces(snapshot,regions,grid,detect),
        canSeeInLight:(actor,target)=>canSee(actor,target,true),
        hasPlants:!!regions.plantIndex,
        plantChange,
        capturePlants:plants.remember,
        withinPlants:(origin,target)=> {
            const a=footprint(origin),b=footprint(target)
            return rawDistance(a,b,grid)<=30+EPS && physical(a,b)
        },
        plantArea:zone=>plants.available(zone,physical),
        hasWater:regions.hasWater,
        nearLiquid(actor,waterOnly,reach=30) {
            const p=footprint(actor), r=reach/grid.feet
            if (ethereal(actor)) return false
            for (const region of regions.liquidIndex(p.x-r,p.y-r,p.x+r,p.y+r)) {
                const top=region.water?.surface ?? region.top
                if (waterOnly && (!region.water || top==null)) continue
                const [x,y,u,v]=region.bounds
                const q={...p,x:Math.min(u-EPS,Math.max(p.x,x+EPS)),y:Math.min(v-EPS,Math.max(p.y,y+EPS))}
                if (region.water && top!=null) q.elevation=Math.min(top,Math.max(q.elevation,top-region.water.depth))
                if (rawDistance(p,q,grid)<=reach+EPS && region.contains(q) && physical(p,q)) return true
            }
            return false
        },
        sink(position) {
            if (!regions.portals) return position
            let current=position
            for (;;) {
                const p=footprint(current)
                let lower
                for (const to of regions.transitions(p,null,"walk",{})) {
                    if (to.teleport || !(to.elevation<p.elevation) || lower && to.elevation>=lower.elevation) continue
                    lower={...current,levelId:to.levelId,elevation:to.elevation}
                }
                if (!lower) return current
                current=lower
            }
        },
        get supportsJumps(){return regions.jump || terrainZones.length>0},
        terrainAt:(actor,type,position)=>!actor.srdIsolated && !ethereal(actor) && regions.terrainType(footprint(actor,position),type),
        waterAt:(actor,position)=>regions.hasWater && !actor.srdIsolated && !ethereal(actor)
            ? regions.water(footprint(actor,position)) : undefined,
        clinging,
        hasHandhold:t=>t.handhold || handholdAt(footprint(t)),
        landmarks: regions.regions, hazards:regions.regions.filter(r=>r.hazard), distance: (a, b) => distance(grid, footprint(a), footprint(b)),
        brightFrom: (zone,target) => {
            const center=footprint(zone.position), p=footprint(target)
            return !zone.dimOnly && center.levelId===p.levelId && rawDistance(center,p,grid)<=zone.radius+EPS &&
                ray(center,p,"light") && lightAt(p)==="bright"
        },
        get sightRevision() { return revision+flameRevision },
        setFlame,setBrightness,reachableFlames,canDoor,doorWall:id=>gates.get(id),
        canSeeWithFlame:(observer,target,change)=>canSee(observer,target,false,false,null,change),
        get staticLightRevision() { return carriers.length ? null : revision+flameRevision },
        get flameFrame() { return brightness && (flameFrame??=Object.freeze(Object.fromEntries(brightness))) },
        sunlight: actor => !ethereal(actor) && lightAt(footprint(actor),null,true),
        illumination: position => lightAt(footprint(position)) }
}
