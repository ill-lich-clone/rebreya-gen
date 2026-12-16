import {changesMovement} from "./movement-effects.mjs"
import {syncMobility} from "./mobility-gear.mjs"
import {earthquake} from "./earthquake.mjs"
import {castStride,stridePlan} from "./tree-stride.mjs"
import {updateSummons} from "./summon-fields.mjs"
import {objectMoved} from "./light-sources.mjs"
import {iceShell,shellContact} from "../scene/ice-shell.mjs"
import {inPassage} from "../scene/passages.mjs"
import {prismWeather} from "./prism-layers.mjs"
import {displaceFromWall,escapeClosingWall,wallEnclosure} from "./wall-layout.mjs"
import {makeSections,placeStructure} from "./structures.mjs"
import {canExitCage} from "./force-fields.mjs"
import {disperse,dispersible,extinguish,inGust,removeField} from "./weather.mjs"
import {fieldControl} from "./field-control.mjs"
import {ascend} from "./underwater.mjs"
import {aquaticRespiration} from "../scene/water.mjs"
import { crossBorder } from "./ethereal.mjs"
import { onFlightEnd } from "./flight.mjs"
import { suspendMovement, freeMovement } from "./movement-effects.mjs"
import { airborne } from "./falling.mjs"
import { canLevitate,levitate,reverseGravity } from "./levitation.mjs"
import { spellAmount } from "./spell-damage.mjs"
import { prepareSaves,saveMultiplier } from "./save-choice.mjs"
import { ethereal } from "../scene/space-guards.mjs"
import { applyCondition, attach, canSee, checkReturningLights, damage, detach, effect, has, keyOf, nearby, push, save, syncZones } from "./core.mjs"
import { living, registerFields } from "../scene/space-guards.mjs"
import { check } from "./checks.mjs"
import { body, hitsWall, nearest, squared } from "../scene/geometry.mjs"
import { destinationFor, environmentalSpells } from "../scene/landmarks.mjs"
export { spaceRules } from "./space-rules.mjs"

const gridOf = state => state.world?.grid ?? { type: 1, feet: 5, diagonals: 0 }
const typeOf = actor => actor.srd?.kind || actor.creatureType
const center = position => ({ position, size: { width: 1, height: 1 } })

function fogTargets(ctx) {
    return (ctx.state.srdZones ?? []).filter(({ zone,key }) => dispersible(key) &&
        nearby(ctx, ctx.actor, center(zone.position), 30) && !zone.clearings?.some(cube =>
            cube.position.x === zone.position.x && cube.position.y === zone.position.y && cube.half >= 15 + (ctx.up || 0) * 2.5))
}

function stoneSurface(ctx) {
    const grid = gridOf(ctx.state), p = body(grid, ctx.actor)
    return ctx.state.scene?.walls?.find(w => !w.door && w.move && (!w.levels.length || w.levels.includes(p.levelId)) &&
        Math.sqrt(squared(p, nearest(p, ...w.c))) * grid.feet <= 5)
}

export function spaceTargets(ctx, targets, deciding=false) {
    const key = ctx.key ?? keyOf(ctx.action)
    const { actor, state } = ctx
    if (!targets.length || key === "feather-fall") return []
    if (key==="gust-of-wind" && ctx.action.srd.follow) {
        const current=effect(actor,key)
        return current ? targets.filter(t=>!inGust(ctx,current.zone,t)) : []
    }
    if (key==="tree-stride") {
        ctx.treePlan=stridePlan(ctx,deciding)
        return ctx.treePlan ? targets : []
    }
    if (environmentalSpells.has(key)) return destinationFor(ctx, key) ? targets : []
    if (key === "create-or-destroy-water" && !fogTargets(ctx).length) return []
    if (key === "levitate") return targets.filter(t=>canLevitate(state,t)).sort((a,b)=>Number(a.team===actor.team)-Number(b.team===actor.team))
    if (key === "demiplane" && !stoneSurface(ctx)) return []
    if (key==="etherealness") return targets.includes(actor) ? [actor,...targets.filter(t=>t!==actor)] : []
    if (["demiplane", "rope-trick", "teleport", "gaseous-form"].includes(key)) {
        if (key === "teleport" && (!state.world || !escapePoint(ctx))) return []
        if (["rope-trick", "demiplane"].includes(key) && actor.speed - (actor.movementSpent || 0) < (key === "rope-trick" ? 10 : 5)) return []
        return targets.filter(t => t.currentHP <= t.maxHP / 3 && typeOf(t) !== "incorporeal")
            .sort((a, b) => Number(b === actor) - Number(a === actor))
    }
    if (key==="water-breathing") return state.world?.hasWater ?
        targets.filter(t=>!aquaticRespiration(t) && canSee(ctx,actor,t)) : []
    if (key === "water-walk" && !state.world?.hasWater && !state.scene?.regions?.some(r => r.behaviors.some(b =>
        b.types?.some(t => ["liquid", "mud", "snow"].includes(t))))) return []
    if (key === "jump" && !state.scene?.regions?.length && !state.srdZones?.length) return []
    return targets
}

export function castSpace(ctx, targets) {
    const { actor, key, state } = ctx
    const [target] = targets
    switch (key) {
        case "gate": case "transport-via-plants": case "word-of-recall":
        case "control-water": case "passwall": case "stone-shape": case "meld-into-stone":
            castEnvironmental(ctx, destinationFor(ctx, key))
            break
        case "tree-stride": return castStride(ctx)
        case "expeditious-retreat":
            actor.movementBonusFeet = (actor.movementBonusFeet ?? 0) + actor.speed
            break
        case "water-breathing":
        case "water-walk":
            for (const t of targets.slice(0,10)) {
                const entry=attach(ctx,t)
                if (key==="water-walk") ascend(ctx,t,entry)
                else delete t.srdBreath
            }
            break
        case "jump":
            attach(ctx, target)
            break
        case "spider-climb":
            onFlightEnd(ctx,attach(ctx,target))
            break
        case "gaseous-form":
            onFlightEnd(ctx,attach(ctx, target, {
                activeEffect: { resistances: ["piercing", "bludgeoning", "slashing"], dexSaveAdvantage: true },
                onPhase(c, phase, entry) { if (entry.target.currentHP <= 0) detach(c, entry) }
            }))
            break
        case "create-or-destroy-water": {
            const [cloud] = fogTargets(ctx)
            if (!cloud) break
            const area = center(cloud.zone.position)
            const half = 15 + 2.5 * ctx.up
            for (const e of [...state.srdZones]) {
                if (!dispersible(e.key)) continue
                const d = ctx.sim.distance(state, area, center(e.zone.position))
                if (d + e.zone.radius <= half) removeField(ctx, e)
                else if (d <= half + e.zone.radius) {
                    e.zone.clearings ??= []
                    e.zone.clearings.push({ position: { ...area.position }, half })
                }
            }
            syncZones(state)
            break
        }
        case "globe-of-invulnerability": field(ctx, "globe", actor, 10, { limit: 5 + ctx.up }); break
        case "antimagic-field": field(ctx, "antimagic", actor, 10); break
        case "antilife-shell": field(ctx, "antilife", actor, 10); break
        case "gust-of-wind": gust(ctx, target); break
        case "wind-wall": case "wall-of-ice": wall(ctx, target); break
        case "earthquake": earthquake(ctx,target,field); break
        case "levitate": levitate(ctx,target); break
        case "reverse-gravity": reverseGravity(ctx,target); break
        case "etherealness": crossBorder(ctx,targets); break
        case "rope-trick": case "demiplane": shelter(ctx); break
        case "teleport": teleport(ctx); break
        default: throw new Error("Unknown spatial action " + key)
    }
}

function field(ctx, kind, anchor, radius, extra = {}) {
    const { actor, state } = ctx
    registerFields(state)
    const zone = { kind, radius, position: { ...anchor.position }, owner: actor.id, ...extra }
    const entry = attach(ctx, actor, { zone, rule: ctx.rule, anchor, occupants: new Set(), triggered: new Map() })
    if (kind==="antimagic") {
        ;(state.srdAntimagic??=new Set()).add(entry)
        if (state.srdAntimagic.size===1) for (const e of state.srdEffects) {
            if (e.magical && !e.antimagicImmune && (changesMovement(e) || e.blocksReactions))
                (state.mobilityUsers??=new Set()).add(e.target)
        }
        if (state.srdZones.some(e=>e.outlines || e.key==="darkness-aura" || e.zone.kind==="silence")) syncZones(state)
        entry.follows=true
        entry.castRound=state.round
        entry.onDetach=next=>{
            state.srdAntimagic.delete(entry)
            if (state.srdHands?.size) for(const hand of state.srdHands) hand.onPhase(next,"field")
            updateSummons(next)
            syncMobility(next)
        }
        if (state.srdHands?.size) for(const hand of state.srdHands) hand.onPhase(ctx,"field")
        updateSummons(ctx)
        syncMobility(ctx)
    }
    if (kind === "antilife" || kind === "antimagic") {
        entry.onPhase = (c, phase) => {
            if (phase !== "move" || c.actor !== actor) return
            if (kind === "antilife" && state.combatants.some(t => t !== actor && !t.dead && living(t) &&
                !nearby(ctx, center(zone.position), t, radius) && nearby(ctx, actor, t, radius))) {
                detach(c, entry)
                return
            }
            zone.position = { ...actor.position }
            zone.etherealPlane=ethereal(actor)
            if (kind==="antimagic") checkReturningLights(c)
            syncZones(state)
        }
    }
    return entry
}

function gust(ctx, target) {
    const {actor,state}=ctx
    const grid=gridOf(state), p=body(grid,actor), q=body(grid,target)
    const length=Math.hypot(q.x-p.x,q.y-p.y) || 1
    const dx=(q.x-p.x)/length, dy=(q.y-p.y)/length
    if (ctx.action.srd.follow) {
        const entry=effect(actor,ctx.key)
        Object.assign(entry.zone,{dx,dy})
        entry.direct(ctx)
        return
    }
    const entry=field(ctx,"gust",actor,60,{dx,dy})
    const protectedLights=new Set()
    const hit=t=>inGust(ctx,entry.zone,t)
    const douse=c=>extinguish({...c,actor},hit,protectedLights)
    entry.direct=c=>{
        syncZones(state)
        disperse(c,entry)
        prismWeather(c)
        douse(c)
    }
    fieldControl(ctx,entry,"bonus")
    disperse(ctx,entry)
    prismWeather(ctx)
    douse(ctx)
    entry.onPhase=(c,phase)=>{
        if (phase==="move") {
            if (c.actor===actor) {
                entry.zone.position={...actor.position}
                entry.direct(c)
            } else if (c.actor.light?.flame) douse(c)
            return
        }
        if (phase!=="start" || !hit(c.actor)) return
        const turn={...ctx,roundStats:c.roundStats,roller:c.roller}
        if (!save(turn,c.actor,"str")) push(turn,c.actor,15,{vector:{x:entry.zone.dx,y:entry.zone.dy}})
    }
}

export function wallPlacement(ctx,target) {
    const {actor,state,key}=ctx
    const grid = gridOf(state), p = body(grid, actor), q = body(grid, target)
    const ice = key === "wall-of-ice"
    const vertical = Math.abs(q.x - p.x) >= Math.abs(q.y - p.y)
    const stone=key==="wall-of-stone"
    const shell=ice && iceShell(ctx,q,grid)
    const sections=shell ? shell.sections : ice || stone ? makeSections(ctx,q,vertical) : null
    const half = (sections ? 50 : 25) / grid.feet
    const segment = vertical ? [q.x, q.y - half, q.x, q.y + half] : [q.x - half, q.y, q.x + half, q.y]
    const segments=ctx.wallSegments ?? [segment]
    const struck = state.combatants.filter(t => {
        if (t.dead || !t.position) return false
        const b = body(grid, t)
        if (shell) return !!shellContact(shell,b) && state.world?.lineOfEffect(actor,t)!==false
        return b.levelId === q.levelId && b.elevation+b.depth>q.elevation && b.elevation < q.elevation + (sections?.[0].height ?? 15) &&
            (sections ? sections.some(s=>hitsWall(b,b,s)) : segments.some(c=>hitsWall(b,b,{c}))) && state.world?.lineOfEffect(actor, t) !== false
    })
    const enclosure=stone ? wallEnclosure(ctx,{grid,sections,q}) : null
    return {grid,p,q,ice,stone,shell,sections,half,vertical,segment,segments,struck,enclosure}
}

export function wall(ctx,target) {
    const {state,actor}=ctx
    if (ctx.deck) return placeStructure(ctx,{deck:ctx.deck})
    const placement=wallPlacement(ctx,target)
    const {grid,p,q,stone,shell,ice,sections,half,segments,struck}=placement
    prepareSaves(ctx,stone?placement.enclosure.targets:struck)
    if (stone) escapeClosingWall(ctx,placement)
    const type=ice ? "cold" : "bludgeoning"
    const ability=ice ? "dex" : "str"
    const value=stone ? 0 : spellAmount(ctx,ice ? (10+2*ctx.up)+"d6" : "3d8",type,struck)
    for (const t of struck) {
        if (shell) {
            const b=body(grid,t)
            const candidates=[]
            for(const dx of [-1,0,1]) for(const dy of [-1,0,1]) if(dx || dy) candidates.push([dx,dy])
            candidates.sort(([x,y],[u,v])=>(b.x-q.x)*(u-x)+(b.y-q.y)*(v-y) || Math.hypot(x,y)-Math.hypot(u,v))
            const travel=state.world?.forcedMovement?.(t,state.combatants)
            let position
            for(let r=1;!position && r<=(shell.r/grid.feet)+Math.max(b.w,b.h)+2;r++) {
                for(const [dx,dy] of candidates) {
                    const pos={...t.position,x:t.position.x+dx*r,y:t.position.y+dy*r}
                    if (!shellContact(shell,body(grid,t,pos)) && (!travel || travel(pos))) {
                        position=pos
                        break
                    }
                }
            }
            if (position) {
                t.position=position
                ctx.sim.moved(state,t,ctx.roller,ctx.roundStats,0)
            }
        } else if (sections) displaceFromWall(ctx,placement,t)
        if (!stone) damage(ctx,t,value,type,saveMultiplier(ctx,t,save(ctx,t,ability,undefined,{half:true}),ability))
    }
    if (sections) return placeStructure(ctx,placement)
    const position = { x: q.x - 0.5, y: q.y - 0.5, levelId: q.levelId, elevation: q.elevation }
    const entry=field(ctx,"windWall",center(position),half*grid.feet,{segment:segments[0],segments})
    disperse(ctx,entry)
    loftObjects(ctx,entry)
}

function loftObjects(ctx,entry) {
    const {state,sim,actor}=ctx
    const grid=gridOf(state)
    const center=body(grid,entry.zone.position)
    const raised=new Map()
    for (const object of state.srdObjects ?? []) {
        if (!object.lightweight || object.anchored || object.srdFloating || object.srdGlobe || object.srdBanished) continue
        const p=body(grid,object)
        if (p.levelId!==center.levelId || p.elevation<center.elevation || p.elevation>=center.elevation+15 ||
            !entry.zone.segments.some(c=>hitsWall(p,p,{c}))) continue
        raised.set(object,object.position)
        object.srdFloating=true
        object.position={...object.position,elevation:center.elevation+15}
        objectMoved(ctx,object)
        sim.emit(state,"moveObject",actor,{objectId:object.id,position:{...object.position}})
    }
    if (raised.size) entry.onDetach=()=>{
        for(const [object,old] of raised) {
            delete object.srdFloating
            if (object.srdBanished || !state.srdObjects.includes(object)) continue
            object.position=old
            objectMoved(ctx,object)
            sim.emit(state,"moveObject",actor,{objectId:object.id,position:{...old}})
        }
    }
}


function closestOpen(ctx, target, destination, radius = 8) {
    const { world, combatants } = ctx.state
    if (!world) return destination
    for (let r = 0; r <= radius; r++) {
        for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) {
            if (Math.max(Math.abs(x), Math.abs(y)) !== r) continue
            const position = { ...destination, x: destination.x + x, y: destination.y + y }
            if (world.canPlace(target, position, combatants)) return position
        }
    }
    return null
}

function shelter(ctx) {
    const {actor,key}=ctx
    actor.movementSpent=(actor.movementSpent || 0)+(key==="rope-trick"?10:5)
    attach(ctx,actor,{onPhase(c,phase,entry) {
        if (phase==="start" && c.actor===actor) detach(c,entry)
    }})
}

function escapePoint(ctx) {
    const { state, actor } = ctx
    const foes = state.combatants.filter(t => !t.dead && t.team !== actor.team && t.engaged !== false && canSee(ctx, actor, t))
    if (!foes.length) return null
    const safety = t => Math.min(...foes.map(foe => state.world.distance(t, foe)))
    let best = null, score = safety(actor)
    const reach = Math.ceil(60 / gridOf(state).feet)
    for (let r = reach; r > 0; r--) for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
        if (!dx && !dy) continue
        const position = { ...actor.position, x: actor.position.x + dx * r, y: actor.position.y + dy * r }
        const point = { position, size: actor.size }
        const value = safety(point)
        if (value <= score || !state.world.canPlace(actor, position, state.combatants) || !canSee(ctx, actor, point)) continue
        best = position
        score = value
    }
    return best
}

function teleport(ctx) {
    const { state, actor, roller, sim } = ctx
    let destination = escapePoint(ctx)
    if (!destination) return
    const travelers = [actor, ...state.combatants.filter(t => t !== actor && t.team === actor.team && !t.dead &&
        nearby(ctx, actor, t, 10) && canSee(ctx, actor, t)).slice(0, 8)]
    // Visible destinations use the "Very familiar" row. Resolve mishaps
    // before placing anyone. Stop if the whole group has fallen.
    let roll = roller.die(100)
    while (roll <= 5) {
        for (const t of travelers) if (t.currentHP > 0) damage(ctx, t, spellAmount(ctx,"3d10","force"), "force")
        if (!travelers.some(t => t.currentHP > 0)) return
        roll = roller.die(100)
    }
    if (roll <= 13) {
        state.warnings.push("Телепортация в похожее место требует решения мастера. Участники оставлены на прежних местах.")
        return
    }
    if (roll <= 24) {
        const fraction = roller.die(10) * roller.die(10) / 100
        const angle = (roller.die(8) - 1) * Math.PI / 4
        const cells = state.world.distance(actor, center(destination)) / state.world.grid.feet * fraction
        destination.x += Math.round(Math.sin(angle) * cells)
        destination.y -= Math.round(Math.cos(angle) * cells)
    }
    for (const traveler of travelers) {
        if (traveler.dead) continue
        const position = closestOpen(ctx, traveler, destination)
        if (!position) {
            state.warnings.push("Место назначения за пределами сцены или занято. " + traveler.name + " остаётся на месте.")
            continue
        }
        if (!canExitCage(ctx,traveler,position)) continue
        traveler.position = position
        sim.moved(state, traveler, ctx.roller, ctx.roundStats,0)
    }
}

function relocate(ctx, traveler, position) {
    if (!position) {
        ctx.state.warnings.push(traveler.name + " — нет свободного места у точки выхода.")
        return false
    }
    if (!canExitCage(ctx,traveler,position)) return false
    traveler.position = position
    ctx.sim.moved(ctx.state, traveler, ctx.roller, ctx.roundStats,0)
    return true
}

function castEnvironmental(ctx, place) {
    const { actor, key, state } = ctx
    // A counterspell or dropping the previous concentration can change geometry.
    if (!place) {
        state.warnings.push(ctx.action.name + " — после прерывания место назначения недоступно.")
        return
    }
    const { position, destination } = place
    if (key === "meld-into-stone") return shelter(ctx)
    if (key === "control-water") return whirlpool(ctx, place)
    if (key === "word-of-recall") {
        const party = state.combatants.filter(t => t !== actor && t.team === actor.team && t.currentHP > 0 &&
            !t.dead && nearby(ctx, actor, t, 5)).slice(0, 5)
        for (const t of [actor, ...party]) relocate(ctx, t, closestOpen(ctx, t, position))
        return
    }
    if (key === "transport-via-plants" || key === "gate") {
        field(ctx, "portal", center(position), 2.5, { destination, cost: key === "gate" ? 0 : 5, front: place.front })
        return
    }
    const passage = field(ctx, "passage", center(position), 2.5, place)
    if (key === "stone-shape") {
        // The stone itself has changed. There is no ongoing spell to dispel.
        passage.action = { ...ctx.action, tags: [] }
        return
    }
    passage.onDetach = () => {
        const wall = state.scene.walls.find(w => w.id === place.wallId)
        for (const t of state.combatants) {
            if (!t.position) continue
            const p = body(state.world.grid, t)
            if (!inPassage(wall,place,p)) continue
            relocate(ctx, t, closestOpen(ctx, t, t.position))
        }
    }
}

function whirlpool(ctx, { position, water }) {
    const { actor, state, roller } = ctx
    const origin = center(position)
    const grid = state.world.grid
    const affected = t => !t.dead && !airborne(t) && water.contains(body(grid, t)) && nearby(ctx, origin, t, 25)
    const trapped = new Set()
    const entry = field(ctx, "whirlpool", origin, 25)
    const restore = t => {
        suspendMovement(t,entry,false)
        trapped.delete(t)
    }
    entry.onDetach = () => { for (const t of trapped.keys()) restore(t) }
    entry.onPhase = (c, phase) => {
        const t = c.actor
        if (!affected(t)) {
            restore(t)
            entry.inWater?.delete(t)
            return
        }
        if (phase !== "start" && phase !== "move") return
        if (phase === "move" && entry.inWater?.has(t)) return
        entry.inWater ??= new Set()
        entry.inWater.add(t)
        const caught = trapped.has(t)
        const next={...ctx,roller:c.roller,roundStats:c.roundStats}
        const success=save(next,t,"str")
        damage(next,t,spellAmount(next,"2d8","bludgeoning",t),"bludgeoning",success ? .5 : 1)
        if (t.dead || entry.removed) return
        if (!success && !caught && !freeMovement(t)) {
            trapped.add(t)
            suspendMovement(t,entry,true)
        }
        if (phase === "start" && trapped.has(t) && t.actionSlotsRemaining > 0 && ctx.sim.canAct(t)) {
            t.actionSlotsRemaining--
            if (check(ctx,t,"str",ctx.action.saveDC,{disadvantage:true,opponent:actor}) >= ctx.action.saveDC) restore(t)
        }
    }
    for (const t of state.combatants) {
        if (t === actor || !affected(t)) continue
        const steps = state.world.path(t, origin, 0, state.combatants)
        let left = 10
        for (const step of steps) {
            if (step.teleport || step.doorId || step.passageCost || step.cost > left || entry.removed) break
            left -= step.cost
            const { x, y, levelId, elevation } = step
            relocate(ctx, t, { x, y, levelId, elevation })
            if (trapped.has(t) || t.dead) break
        }
    }
}
