import {understands} from "../srd/monster-support.mjs"
import {concealedSteps,endPassage} from "../origins/shade.mjs"
import {startCharge} from "../origins/rush.mjs"
import {duelMove} from "../origins/compulsion.mjs"
import {getTacticalIntelligence,usesDirectTactics} from "./tactics.mjs"
import {avoidDanger} from "../srd/compulsion.mjs"
import {landForSearch} from "../srd/levitation.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
import {syncMobility} from "../srd/mobility-gear.mjs"
import {updateSummons} from "../srd/summon-fields.mjs"
import {alertHounds} from "../srd/faithful-hound.mjs"
import {checkWhirlwinds} from "../srd/djinni-whirlwind.mjs"
import {fireStep} from "../srd/elemental-body.mjs"
import {chargeStep,chargeLane,tracksCharge} from "./monster-charge.mjs"
import {imageSound} from "../srd/illusions.mjs"
import {refreshSenses} from "../srd/detection.mjs"
import { diagonalCost, EPS } from "../scene/geometry.mjs"
import { canSpeakCommand, dispelOverlappingLights, effect, nearby, refreshSilence } from "../srd/core.mjs"
import {spiderGrip,spiderShoes} from "../srd/movement-effects.mjs"
import { createSceneRuntime } from "../scene/scene.mjs"

import {followCarrier} from "../srd/resilient-globe.mjs"
import {srdEvent} from "../srd/events.mjs"
import {linkWorld} from "../scene/world-link.mjs"
export {worldFor} from "../scene/world-link.mjs"
export function attachWorld(state, actor) {
    linkWorld(actor,state.world)
    actor.memory = new Map()
}
export function startEncounter(sim,state,scene) {
    state.scene = scene
    state.world = createSceneRuntime(scene)
    if (scene.objects?.length) state.srdObjects=scene.objects.map(o=>({...o,position:{...o.position},size:{...o.size}}))
    const deploy=state.combatants.some(c=>c.deploy)
    const placed=deploy ? state.combatants.filter(c=>!c.deploy) : state.combatants
    for(const actor of placed) if(!state.world.validStart(actor,placed))
        throw new Error(`Нельзя разместить ${actor.name}. Проверьте границы, этаж, стены и занятые клетки.`)
    if (deploy) {
        for(const actor of state.combatants) if(actor.deploy) {
            actor.position=freePosition(state.world,actor,actor.position,placed)
            placed.push(actor)
        }
    }
    state.world.setTokens(state.combatants)
    state.warnings.push(...scene.warnings)
    state.reserves=null
    for (const actor of state.combatants) {
        attachWorld(state,actor)
        actor.participated = actor.engaged = actor.team === "party" || actor.team === "enemy" && actor.start
        if (!actor.engaged && actor.team==="enemy" && !actor.dead) (state.reserves??=new Set()).add(actor)
    }
    observe(sim,state)
    state.noContact = !state.combatants.some(c => c.engaged && c.team === "enemy" && !c.dead && c.currentHP > 0)
    sim.emit(state, "start", null, {noContact:state.noContact})
}

export function freePosition(world,actor,origin,occupants) {
    for(let r=0;r<=16;r++) for(let dx=-r;dx<=r;dx++) for(let dy=-r;dy<=r;dy++) {
        if(Math.max(Math.abs(dx),Math.abs(dy))!==r) continue
        const candidate={...origin,x:origin.x+dx,y:origin.y+dy}
        if(world.canPlace(actor,candidate,occupants) && (!r || world.lineOfEffect({position:origin},{position:candidate}))) return candidate
    }
    throw new Error(`Нет свободной клетки для ${actor.name}. Измените расстановку.`)
}

export function join(sim,state,actor,reason) {
    if (actor.engaged || actor.srdBanished || actor.srdSuppressed) return
    state.reserves?.delete(actor)
    actor.participated = actor.engaged = true
    actor.joinedRound = state.round
    sim.emit(state,"join",actor,{reason})
    sim.log(state,`${actor.name} вступает в бой (${reason})`)
}

// Search along the original bearing in short legs. Neither the exact
// distance nor a reference to the unseen source survives the observation.
function advanceRally(world,rally) {
    if (!(rally.remaining>0)) return false
    const {feet,type,diagonals}=world.grid
    const length=Math.min(15,rally.remaining)
    rally.remaining-=length
    rally.traveled+=length
    const units=rally.traveled/feet, point={...rally.origin}
    if (type===1) {
        const dx=Math.round(rally.dx),dy=Math.round(rally.dy)
        let cells=Math.floor(units+EPS)
        if (dx && dy) {
            // Calculate the cumulative diagonal, including alternating costs.
            cells=Math.floor(units*2/diagonalCost(0,2,diagonals)+EPS)
            if (diagonalCost(0,cells,diagonals)>units+EPS) cells--
            else if (diagonalCost(0,cells+1,diagonals)<=units+EPS) cells++
        }
        point.x+=dx*cells
        point.y+=dy*cells
    } else {
        point.x+=rally.dx*units
        point.y+=rally.dy*units
    }
    rally.position=point
    return true
}
function soundBearing(world,listener,source,noise,alert) {
    const p=listener.position
    const bearing=Math.round(Math.atan2(source.position.y-p.y,source.position.x-p.x)*4/Math.PI)*Math.PI/4
    const rally={origin:{...p},dx:Math.cos(bearing),dy:Math.sin(bearing),remaining:noise,traveled:0,alert}
    advanceRally(world,rally)
    listener.rally=rally
}

// A projectile gives the victim a direction, not a target. Existing
// participants who saw the impact may search the victim's last square.
// This cannot alert reserves or reveal the shooter's position.
export function incomingShot(state,actor,target) {
    const world=state.world
    if (!target.engaged || actor.team===target.team || actor.team==="neutral" || target.team==="neutral" ||
        !target.position || !actor.position || actor.position.levelId!==target.position.levelId) return
    if (!target.dead && target.currentHP>0 && !target.rally?.alert && !world.canSense(target,actor))
        soundBearing(world,target,actor,30,false)
    for (const friend of state.combatants) {
        if (friend===target || friend.team!==target.team || !friend.engaged || friend.dead || friend.currentHP<=0 ||
            friend.rally || friend.memory?.size || !world.previewSight(friend,target) || world.previewSight(friend,actor)) continue
        friend.rally={impact:true,position:{...target.position},size:{...target.size},remaining:0}
    }
}

// Only check allies who have never joined the encounter. The impact tells
// them about the injured ally, not where the attack came from.
export function witnessImpact(sim,state,target,wound,physical) {
    for (const listener of state.reserves) {
        if (listener.team!==target.team || listener===target || listener.engaged || listener.excluded ||
            listener.srdBanished || listener.srdIsolated || listener.srdSuppressed || !sim.canAct(listener)) continue
        const sees=wound && visible(state,listener,target)
        if (!sees && !(physical && state.world.canHear(listener,target,30))) continue
        join(sim,state,listener,sees?"заметил ранение союзника":"слышит попадание")
        if (sees) listener.rally={impact:true,position:{...target.position},size:{...target.size},remaining:0}
        else soundBearing(state.world,listener,target,30,false)
    }
}

// Only an active participant can alert others, once on its turn. No recursive broadcasts.
export function observe(sim,state,source=null,noise=0,alert=false) {
    const {world,combatants} = state
    if (!world) return
    if (noise>0 && source && state.srdPrograms?.size) imageSound({sim,state},source,noise)
    state.observedRevision=world.sightRevision
    state.visibilityDirty=false
    let heroes
    for (const listener of combatants) {
        if ((!noise && listener.engaged) || listener===source || listener.team==="neutral" || !sim.canAct(listener)) continue
        const heard = noise > 0 && !(noise===10 && source.sneaking) && world.canHear(listener, source, noise)
        if (heard) {
            if (!listener.engaged) join(sim,state,listener,alert ? "сигнал" : "шум боя")
            // A known ally's footsteps or spell give no new lead. Keep any
            // earlier bearing. A reserve still responds to its first noise.
            else if (!alert && source.team===listener.team &&
                (listener.rally?.alert || !source.hidden && world.canSense(listener,source))) continue
            if (source.team !== listener.team && !source.hidden && world.canSense(listener,source)) remember(listener,source)
            else soundBearing(world,listener,source,noise,alert)
        }
        if (!listener.engaged) {
            heroes ??= combatants.filter(c=>c.team==="party" && !c.hidden && !c.dead && c.currentHP>0 && !c.srdIsolated)
            const spotted=heroes.find(h=>world.canSense(listener,h))
            if (spotted) {
                join(sim,state,listener,"заметил группу")
                remember(listener,spotted)
            }
        }
    }
}

export function remember(actor,target) {
    actor.rally=null
    actor.memory ??= new Map()
    actor.memory.set(target.id, {id:target.id, position:{...target.position},size:{...target.size}})
}
export function visible(state,actor,target) {
    return actor === target || (!actor.srdIsolated && !target.srdIsolated && (!state.world || (!target.hidden && state.world.canSee(actor,target))))
}
// Knowing a location allows a weapon attack, never an opportunity attack
// or a spell that requires sight. GM hiding lasts until the actor gives itself away.
export function located(state,actor,target,action) {
    if (actor.srdSwallowed?.actor===target && action?.type==="attack" && !action.isAoE) return true
    if (state.world?.canSense && action?.type==="attack" && !action.tags?.includes("spell") && !action.isAoE) {
        return !target.hidden && state.world.canSense(actor,target)
    }
    return visible(state,actor,target)
}
export function legal(state,actor,target,action) {
    return located(state,actor,target,action) && (!state.world || actor===target || state.world.lineOfEffect(actor,target))
}
// Three times the ordinary warning distance models the louder voice.
// This is never applied to an independent sound effect or to spell range.
export const voiceRange=(state,actor)=>actor.srdVoice && !antimagicAt(state,actor) ? 180 : 60

export function soundAlert(sim,state,actor) {
    const {world,reserves}=state
    if(world && reserves?.size && actor.srd?.origins?.rules.telepathy){
        const range=10*actor.proficiencyBonus
        for(const ally of reserves){
            if(ally===actor || ally.team!==actor.team || ally.engaged || !sim.canAct(ally) ||
                !visible(state,actor,ally) || world.distance(actor,ally)>range || !understands(actor,ally))continue
            join(sim,state,ally,"телепатия")
            if(!ally.engaged)continue
            actor.alerted=true
            soundBearing(world,ally,actor,range,true)
        }
    }
    if (!state.world?.canEmitSound(actor) || actor.srdVoice && !canSpeakCommand(actor)) return
    const feet=voiceRange(state,actor)
    actor.alerted=true
    observe(sim,state,actor,feet,true)
    sim.emit(state,"alert",actor,{feet})
}

export function takeTurnSight(sim,state,actor) {
    if (!state.world || !sim.canAct(actor)) return
    let contact = false, area, nearest=Infinity
    for (const foe of state.combatants) {
        if (foe.team === actor.team) continue
        if (foe.engaged && !foe.dead && foe.currentHP>0 && !foe.hidden && state.world.canSense(actor,foe)) {
            remember(actor,foe)
            contact = true
        } else {
            // Seeing an empty square invalidates the sighting. The actual
            // position or death of an unseen creature is not evidence.
            const last=actor.memory.get(foe.id)
            if (last && state.world.canSee(actor,{position:last.position,size:last.size})) {
                // The empty square invalidates travel, but the loss of contact
                // can still justify inspecting this area on the current turn.
                if (actor.srd?.inspectLostContact && !actor.srdViewing && state.turn?.actor===actor)
                    (state.turn.lostSight??=new Map()).set(foe.id,last)
                if (!contact && state.turn?.actor===actor && state.world.grid.type===1 &&
                    last.position.levelId===actor.position.levelId) {
                    const distance=state.world.distance(actor,last)
                    if (distance>state.world.grid.feet && distance<nearest) {
                        nearest=distance
                        area={position:last.position,size:last.size}
                    }
                }
                actor.memory.delete(foe.id)
            }
        }
    }
    if (area && !contact && !actor.memory.size && !actor.rally && !tracksParty(state,actor))
        state.turn.lostArea=area
    if (contact && !actor.srdUncontrolled && actor.team === "enemy" && !actor.alerted && !effect(actor,"befuddlement"))
        soundAlert(sim,state,actor)
}

// A map lead is a waypoint, never a target. It grants no perception,
// does not alert reserves and never enters an observer's memory.
function tracksParty(state,actor) {
    return actor.team==="enemy" && actor.engaged && !actor.srdUncontrolled &&
        getTacticalIntelligence(state.options,actor)===10
}

function mapLeads(state,actor,movement,skip) {
    const leads=[]
    for (const foe of state.combatants) {
        if (foe===skip || foe.team!=="party" || !foe.engaged || foe.dead || foe.excluded || foe.srdIsolated ||
            !(foe.currentHP>0) || !foe.position || !movement.allowedTarget(foe)) continue
        const distance=state.world.distance(actor,foe)
        const range=foe.position.levelId===actor.position.levelId ?
            Math.max(5,Math.abs((foe.position.elevation??0)-(actor.position.elevation??0))) : 5
        if (distance<=range && state.world.lineOfEffect(actor,foe)) continue
        leads.push({distance,contact:{position:foe.position,size:foe.size,range,mapLead:true}})
    }
    return leads.sort((a,b)=>a.distance-b.distance)
}

// Everyone else uses observations, sound and ordinary passages.
function destination(sim,state,actor,action,target,movement) {
    const world = state.world
    if (target && located(state,actor,target,action)) return target
    if (tracksParty(state,actor)) {
        const leads=mapLeads(state,actor,movement)
        return leads.length ? {...leads[0].contact,leads} : null
    }
    const known=[]
    for(const contact of actor.memory.values()) {
        const distance=world.distance(actor,contact)
        // A search moves in the observer's plane. A 5-foot stopping range
        // can never reach a sighting 20 feet above the floor, even with a
        // clear path to the door. Combat still checks the full distance.
        const dz=contact.position.levelId===actor.position.levelId ?
            Math.abs((actor.position.elevation??0)-(contact.position.elevation??0)) : 0
        const range=Math.max(5,dz)
        if (distance>range || !world.lineOfEffect(actor,contact))
            known.push({contact:dz>5 ? {...contact,range} : contact,distance})
    }
    if (known.length) {
        known.sort((a,b)=>a.distance-b.distance)
        return {...known[0].contact,leads:known}
    }
    while (actor.rally) {
        const rally=actor.rally
        const distance=world.distance(actor,rally)
        if (distance>5 || !world.lineOfEffect(actor,rally)) return rally
        // From an adjacent square the same corner can still obscure the
        // fight. Check the actual point once the visible participant leaves.
        if ((rally.impact || rally.lastShot) && distance>EPS && world.canPlace(actor,rally.position)) {
            rally.range=0
            return rally
        }
        if (!advanceRally(world,actor.rally)) actor.rally=null
    }
    if (actor.team!=="party") return null
    const doors=world.searchDoors(actor)
    return doors.length ? {...doors[0].contact,leads:doors} : null
}

export function changeDoor(sim,state,actor,id,open,reach=5) {
    if (!state.world.door(id,open,actor,state.combatants,reach)) return false
    if (open) (state.doorOpenings ??= new Map()).set(id,{round:state.round,team:actor.team,actor:actor.id})
    else state.doorOpenings?.delete(id)
    if (open && state.srdZones?.length > 1) dispelOverlappingLights({ sim, state })
    if (state.srdZones?.some(z => z.zone.kind === "silence")) refreshSilence(state)
    if (state.srdAntimagic?.size || state.srdWaitingSpace?.size) updateSummons({sim,state,actor})
    if (state.srdAntimagic?.size) syncMobility({sim,state,actor})
    if (open && state.srdClimbers?.size) sim.checkClimbers(state)
    if (state.srdWhirlwinds?.size) checkWhirlwinds({sim,state})
    sim.emit(state,"door",actor,{doorId:id,open})
    if (state.srdHounds?.size) alertHounds(sim,state)
    if (state.srdDetectors?.size) refreshSenses({sim,state,actor})
    sim.log(state,`${actor.name} ${open?"открывает":"закрывает"} дверь ${id}`)
    observe(sim,state,actor,15)
    return true
}

// A dragged creature follows the same step, or trails into the vacated
// space. Check the whole path against walls and bodies with doors closed.
function followGrip(sim,state,holder,next,{target,reach=5,whelm},first,firstPoint) {
    const world=state.world, origin=holder.position, at=target.position
    const actor={id:holder.id,position:next,size:holder.size,depth:holder.depth}
    const occupants=whelm ? state.combatants.filter(t=>t!==holder && t.srdWhelm?.actor!==holder)
        : state.combatants.map(t=>t===holder?actor:t===first?{id:t.id,size:t.size,depth:t.depth,position:firstPoint}:t)
    const travel=world.forcedMovement(target,occupants)
    const shift={...at,x:at.x+next.x-origin.x,y:at.y+next.y-origin.y,
        elevation:(at.elevation ?? 0)+(next.elevation ?? 0)-(origin.elevation ?? 0)}
    const valid=position=>nearby({sim,state},actor,{position,size:target.size},reach) && travel(position)
    if (valid(shift)) return shift
    if (whelm) return null
    if (world.distance(target,{position:origin,size:target.size})<=world.grid.feet && valid(origin)) return origin
    return nearby({sim,state},actor,target,reach) ? at : null
}

export function travelStep(sim,state,actor,step,roller,stats,left,destination,voluntary,passage) {
    if (actor.srdGlobe) return false
    const {x,y,levelId,elevation}=step
    const next={x,y,levelId,elevation}
    const validate=step.teleport ? state.world.canPlace :
        state.world.canStep ?? (step.passageCost ? state.world.canPass : state.world.canPlace)
    if (!validate(actor,next,state.combatants,!!step.passageCost)) return false
    if (actor.originDuel && !step.teleport && !duelMove({sim,state,actor,roller,roundStats:stats,event:srdEvent},next))return false
    const origin=actor.position
    if (step.cost>left(step)+EPS || step.wallJump && actor.usedWallJump && !actor.srd?.origins?.rules["air-jump"]) return false
    if (step.teleport && state.srdZones?.length && !srdEvent({sim,state,actor,roller,roundStats:stats},"teleport",{position:next})) {
        actor.movementSpent=(actor.movementSpent ?? 0)+step.cost
        return false
    }
    const carried=!step.teleport && actor.srdHold?.target
    const previous=carried?.position
    const point=carried && followGrip(sim,state,actor,next,actor.srdHold)
    if (carried && !point) return false
    const second=carried && actor.srdSecondHold?.target
    const previousSecond=second?.position
    const secondPoint=second && followGrip(sim,state,actor,next,actor.srdSecondHold,carried,point)
    if (second && !secondPoint) return false
    if (!step.teleport && (!actor.disengaged || state.sentries) && sim.resolveOpportunityAttacks(state,actor,origin,next,roller,stats,voluntary)===false) return false
    if (!sim.canTravel(state,actor) || sim.getWinner(state) || actor.position!==origin || step.cost>left(step)+EPS) return false
    if (step.climb) {
        if (!actor.monkStride && !spiderGrip(actor) && !spiderShoes(actor) && !effect(actor,"spider-climb")) return false
        const floor=actor.srdFlightFloor ?? origin.elevation ?? 0
        if (elevation>floor) {
            actor.srdFlightFloor=floor
            actor.srdClimbing=true
            state.srdClimbers??=new Set()
            state.srdClimbers.add(actor)
        } else {
            delete actor.srdFlightFloor
            delete actor.srdClimbing
            state.srdClimbers?.delete(actor)
        }
    }
    const diagonal=next.x!==origin.x && next.y!==origin.y && !step.teleport
    let movedFeet
    const charge=tracksCharge(actor)
    if (state.srdZones?.length || charge || actor.srd?.monster?.water || actor.srd?.origins) {
        const grid=state.world.grid
        movedFeet=step.teleport || step.jump ? 0 : grid.feet*(!grid.type ? Math.hypot(x-origin.x,y-origin.y) :
            diagonal && grid.type===1 ? diagonalCost(0,1,grid.diagonals,actor.diagonalSteps%2) : 1)
    }
    if (charge) chargeStep(state,actor,origin,next,movedFeet,destination)
    actor.position = next
    if(passage || actor.passageMask)actor.passageMask=passage?.mask
    if(step.wallJump)actor.usedWallJump=true
    const dragged=carried && actor.srdHold?.target===carried && carried.position===previous && point!==previous
    if (dragged) carried.position=point
    const draggedSecond=second && actor.srdSecondHold?.target===second && second.position===previousSecond && secondPoint!==previousSecond
    if (draggedSecond) second.position=secondPoint
    if (diagonal) actor.diagonalSteps=(actor.diagonalSteps || 0)+(step.diagonals ?? 1)
    const boots=actor.srd?.wards?.silentSteps
    let walking=false
    if (state.world.supportsJumps || boots) {
        walking=!step.jump && !step.teleport && !actor.flying && !state.world.waterAt(actor) &&
            next.elevation===(origin.elevation??0) && next.levelId===(origin.levelId ?? state.world.grid.defaultLevel)
    }
    if (state.world.supportsJumps) {
        const prior=actor.srdRunUp?.position===origin ? actor.srdRunUp.feet : 0
        actor.srdRunUp=walking ? {position:next,feet:Math.min(10,prior+(step.baseCost ?? step.cost))} : null
    }
    actor.movementSpent = (actor.movementSpent ?? 0) + step.cost
    if (actor.srd?.monster?.body==="fire")
        fireStep({sim,state,actor,roller,roundStats:stats},origin,movedFeet)
    sim.moved(state,actor,roller,stats,movedFeet,step.jump,boots && walking,
        state.polearms && !step.teleport && voluntary!==false?origin:null)
    if (dragged) sim.moved(state,carried,roller,stats,movedFeet)
    if (draggedSecond) sim.moved(state,second,roller,stats,movedFeet)
    if (actor.srdCarryingSphere) followCarrier({actor,state,sim,roller,roundStats:stats},origin,step)
    return true
}

export function withinTurn(path,movement,actor) {
    if (!movement.between) return true
    let spent=0, previous=actor.position
    for (const step of path) {
        if (!step.cost && !step.teleport) continue
        spent+=step.cost
        if (spent>movement.left(step)+EPS || !movement.allowedStep(step,previous)) return false
        previous=step
    }
    return true
}
// After losing the last contact, try a single step to change the angle.
// Use only the old square. The turn owns the lead, with no reference to a foe.
function checkLostArea(sim,state,actor,roller,stats,movement) {
    const {world,turn}=state
    if (turn?.actor!==actor || !turn.lostArea || !movement.voluntary || actor.srdUncontrolled ||
        actor.srdTimeStop || actor.flying || actor.srdHold || actor.memory.size || actor.rally) return false
    const area=turn.lostArea
    turn.lostArea=null
    const feet=world.grid.feet
    if (movement.left(actor.position)<feet || !sim.canTravel(state,actor)) return false
    const view=world.searchView(actor,area)
    if (!view) return false
    const range=Math.max(feet,world.distance(actor,area)-feet)
    const avoid=avoidDanger(state,actor)
    function walk(target,distance) {
        const path=world.path(actor,target,distance,state.combatants,null,null,avoid)
        const step=path[0]
        if (path.length===1 && !step.doorId && !step.teleport && !step.passageCost && !step.jump &&
            !step.climb && step.levelId===actor.position.levelId && movement.allowedStep(step) &&
            step.cost<=movement.left(step)) return step
    }
    let step=walk(area,range)
    if (!step) return false

    // Prefer the ordinary path on ties. Compare only neighbors that close
    // the same gap, without spending more movement or dropping the old point.
    let best=view(step)
    const cost=step.cost, probe={size:actor.size,depth:actor.depth,position:{...actor.position}}
    const point=probe.position
    for (let dx=-1;dx<=1;dx++) for (let dy=-1;dy<=1;dy++) {
        point.x=actor.position.x+dx
        point.y=actor.position.y+dy
        if ((!dx && !dy) || point.x===step.x && point.y===step.y || world.distance(probe,area)>range+EPS ||
            !movement.allowedStep(point)) continue
        const score=view(point)
        if (score<=best || !world.canPlace(actor,point,state.combatants)) continue
        const other=walk(probe,0)
        if (!other || other.x!==point.x || other.y!==point.y || other.cost>cost) continue
        step=other
        best=score
    }
    if (!travelStep(sim,state,actor,step,roller,stats,movement.left,null,true)) return false
    sim.logReasoning(state,actor.name+" · проверяет место последнего контакта")
    return true
}

export function travel(sim,state,actor,action,roller,stats,movement,range,select) {
    if(!actor.sneakingFrom?.size || !actor.srd?.origins?.rules["stealth-move"])
        return advance(sim,state,actor,action,roller,stats,movement,range,select)
    try{return advance(sim,state,actor,action,roller,stats,movement,range,select)}
    finally{endPassage(state,actor)}
}
function advance(sim,state,actor,action,roller,stats,movement,range,select) {
    const world = state.world
    let moved = false, dashed = false
    const changed = new Set()
    const active = () => sim.canAct(actor) && !sim.getWinner(state)
    const ready = () => movement.forced ? sim.canTarget(state,actor,movement.forced,action) :
        action ? sim.canActionAffectAnyTarget(state,actor,action) :
        state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged && !t.dead &&
            t.currentHP>0 && legal(state,actor,t))
    for (let attempt=0;attempt<(movement.rescue?1:5) && active();attempt++) {
        if (ready()) break
        let target=movement.forced || destination(sim,state,actor,action,select(),movement)
        if (!target) return moved || checkLostArea(sim,state,actor,roller,stats,movement)
        if (actor===target) break
        if (actor.srdSuspended?.size && !target.team && !movement.forced && !movement.between &&
            landForSearch(sim,state,actor)) {
            moved=true
            continue
        }
        let path,straight
        const leads=target.leads
        let nearby
        let opened=false
        for (let i=0;i<(leads?.length ?? 1);i++) {
            if (leads) target=leads[i].contact
            if (target.doorId && (nearby??=world.nearbyDoors(actor)).includes(target.doorId)) {
                if (changed.has(target.doorId) || !changeDoor(sim,state,actor,target.doorId,true)) continue
                changed.add(target.doorId)
                opened=true
                if (!action) moved=true
                break
            }
            straight=!movement.rescue && tracksCharge(actor) && chargeLane(state,actor,target,action,movement)
            path=straight || world.path(actor,target,target.team ? range : target.range ?? 5,state.combatants,null,null,movement.avoid)
            if (path?.length && withinTurn(path,movement,actor)) break
            path=null
        }
        if (opened) continue
        if (!path?.length && target===actor.rally) {
            actor.rally=null
            continue
        }
        if (!movement.forced && !path?.length && target.team && target.team!==actor.team) {
            // A visible target behind a transparent obstacle may be unreachable.
            const alternatives=state.combatants
                .filter(t=>t!==target && t.engaged && t.team===target.team && !t.dead && t.currentHP>0 && located(state,actor,t,action) && movement.allowedTarget(t))
                .sort((a,b)=>world.distance(actor,a)-world.distance(actor,b))
            for (const other of alternatives) {
                path=world.path(actor,other,range,state.combatants)
                if(path?.length && withinTurn(path,movement,actor)) { target=other; break }
                path=null
            }
            if (!path?.length && tracksParty(state,actor)) {
                for (const {contact} of mapLeads(state,actor,movement,target)) {
                    path=world.path(actor,contact,contact.range,state.combatants,null,null,movement.avoid)
                    if (path?.length && withinTurn(path,movement,actor)) { target=contact; break }
                    path=null
                }
            }
        }
        if(actor.srd?.origins?.rules["pursue-rank"])movement.destination=target
        if (!path?.length) break
        if (target.mapLead && !moved && state.options.showDecisionReasons)
            sim.logReasoning(state,actor.name+" · 10/10 · маршрут по известной позиции за пределами видимости")
        if (movement.rescue) movement.committed=true
        if(straight && actor.srd?.origins?.rules.charger && !dashed && movement.voluntary)
            dashed=startCharge(sim,state,actor,target,action)
        const passage=actor.sneakingFrom?.size && concealedSteps(state,actor,path,movement)
        let advanced = false, crossing=false
        for (const [i,step] of path.entries()) {
            if (!active()) return moved
            if (step.doorId && !world.doors.get(step.doorId)) {
                if (changed.has(step.doorId) || !changeDoor(sim,state,actor,step.doorId,true)) return moved
                changed.add(step.doorId)
                advanced=true
                if (!active() || !crossing && ready()) return moved || !action
            }
            if (!step.cost && !step.teleport && step.x===actor.position.x && step.y===actor.position.y && step.levelId === actor.position.levelId) continue
            if (!movement.allowedStep(step)) return moved
            const required=step.passageCost ?? step.cost
            let rushAllowed=true
            if (step.passageCost && !crossing) {
                let spent=step.cost, from=step
                const rush=actor.srd?.monster?.aggressive && target.team && !dashed && required>movement.left(step)+EPS
                let previous=rush && world.distance({position:step,size:actor.size},target)
                for (let j=i+1;j<path.length;j++) {
                    const exit=path[j]
                    if (!exit.cost && !exit.teleport) continue
                    if (!movement.allowedStep(exit,from)) return moved
                    from=exit
                    // A bonus move chosen after entering an ally's space must
                    // also allow every step out of it, including side steps.
                    if (rush && rushAllowed) {
                        const gap=world.distance({position:exit,size:actor.size},target)
                        rushAllowed=gap<previous-.001
                        previous=gap
                    }
                    spent+=exit.cost
                    if (spent>movement.left(exit)+(dashed ? 0 : movement.full(step))+EPS) return moved
                    if (!exit.passageCost) break
                }
            }
            if (movement.ink && required>movement.left(step)+EPS &&
                required<=movement.left(step)+10+EPS && movement.full(step)>0)movement.ink()
            if (required > movement.left(step)+EPS) {
                if (dashed || required > movement.left(step)+movement.full(step)+EPS || !movement.dash(step,target,rushAllowed)) return moved
                dashed = true
            }
            const hidden=passage?.[i]
            if(hidden?.retry && actor.sneakingFrom?.size)sim.continueHiding(state,actor,roller,hidden.retry)
            if (!travelStep(sim,state,actor,step,roller,stats,movement.left,target,movement.voluntary,hidden)) return moved
            if (target.passageId && i===path.length-1 && world.distance(actor,target)<=target.range+EPS)
                world.inspectDoor(actor,target.passageId)
            moved=advanced=true
            crossing=!!step.passageCost
            if (!active() || (!crossing && (!straight || !path[i+1]) && !path[i+1]?.teleport && ready())) return moved
        }
        if (!advanced) break
    }
    return moved
}

export function closeForCover(sim,state,actor) {
    if (!state.world || actor.currentHP > actor.maxHP/2 || usesDirectTactics(state.options,actor) || !sim.canAct(actor)) return
    const threats = state.combatants.filter(c=>c.engaged && c.team !== actor.team && sim.canAct(c) && legal(state,actor,c))
    if (!threats.length) return
    for (const id of state.world.nearbyDoors(actor)) {
        if (!state.world.doors.get(id)) continue
        const passage=state.doorOpenings?.get(id)
        if (passage?.team===actor.team && passage.actor!==actor.id && state.round-passage.round<=1) continue
        const wall=state.scene.walls.find(w=>w.id===id)
        if (!wall || wall.door !== 1 || wall.ds === 2) continue
        const [x,y,u,v]=wall.c
        const side = c => (u-x)*(c.position.y+c.size.height/2-y)-(v-y)*(c.position.x+c.size.width/2-x)
        if (threats.some(t=>side(t)*side(actor)<0) && changeDoor(sim,state,actor,id,false)) break
    }
}
