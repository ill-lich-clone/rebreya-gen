import {remember,travelStep} from "./scene-combat.mjs"
import {getTacticalIntelligence,getTacticalIntelligenceScale,usesDirectTactics} from "./tactics.mjs"
import {knows} from "../srd/core.mjs"
import {avoidDanger} from "../srd/compulsion.mjs"
import {normalRangeFeet} from "../srd/weapon-skills.mjs"
import {body} from "../scene/geometry.mjs"
import {registerFields} from "../scene/space-guards.mjs"

export function skirmisher(options,actor) {
    return !usesDirectTactics(options,actor) &&
        (actor.srd?.monster?.nimbleEscape || knows(actor,"cunning-action"))
}

const offsets=[[0,1],[0,-1],[1,0],[-1,0],[1,1],[1,-1],[-1,1],[-1,-1]]

// Recheck after a shot. The one target that could not see the archer
// may just have fallen, and the observer who remains can shoot back.
export function firingLane(sim,state,actor,action,observers,witnesses) {
    const {world}=state
    const range=normalRangeFeet(action) || action.range
    let unseen=false,pressed=false,exposed=false
    for (const t of state.combatants) {
        if (!t.engaged || t.dead || t.currentHP<=0 || t.team===actor.team || t.team==="neutral") continue
        const sees=world.previewSight(actor,t)
        if (!sees && !witnesses) continue
        const seen=world.previewSight(t,actor)
        if (seen) witnesses?.push(t)
        if (!sees) continue
        observers?.push(t)
        if (seen) {
            exposed=true
            if (world.distance(actor,t)<=5) pressed=true
        } else if (!unseen && !pressed && state.options.useAdvantage!==false &&
            world.distance(actor,t)<=range && sim.canTarget(state,actor,t,action)) unseen=true
    }
    return {hold:unseen && !pressed,exposed}
}

function flankStep(world,actor,probe,combatants,left) {
    const p=probe.position
    const path=world.path(actor,probe,0,combatants)
    const step=path[0]
    if (path.length===1 && step.x===p.x && step.y===p.y && step.cost<=left(step) &&
        !step.teleport && !step.jump && !step.doorId && !step.passageCost) return step
}

// An optional approach must work within the movement already available.
// Do not start walking to discover halfway that the action needs a Dash.
export function safeApproach(sim,state,actor,target,range,movement,reach,arrived) {
    const {world,turn}=state
    if (!world || world.grid.type!==1 || turn?.actor!==actor || turn.direction ||
        actor.srdTimeStop || actor.srdHold || actor.srdSlowed || actor.srdFetid || actor.flying ||
        actor.srdGlobe || !sim.canTravel(state,actor) || sim.getWinner(state)) return
    const budget=movement.left(actor.position)
    if (budget<world.grid.feet || !world.previewSight(actor,target)) return
    const threats=[]
    for (const foe of state.combatants) {
        if (!foe.engaged || foe.dead || foe.currentHP<=0 || foe.team===actor.team || foe.team==="neutral" ||
            !world.previewSight(actor,foe)) continue
        const distance=world.distance(actor,foe),limit=Math.max(5,reach(foe))
        if (distance<=limit) return
        if (distance<=limit+budget) threats.push({foe,limit})
    }
    const avoid=avoidDanger(state,actor)
    const path=world.path(actor,target,range,state.combatants,null,null,avoid)
    const probe=Object.create(actor)
    if (state.srdAntimagic?.size) registerFields(state,[probe])
    let cost=0,from=actor.position
    for (const [i,step] of path.entries()) {
        cost+=step.cost
        if (step.teleport || step.jump || step.doorId || step.passageCost || step.climb ||
            step.levelId!==from.levelId || step.elevation!==from.elevation ||
            cost>movement.left(step)+.001 || !movement.allowedStep(step,from) ||
            avoid?.(body(world.grid,actor,step))) return
        probe.position=from=step
        if (threats.some(({foe,limit})=>world.distance(probe,foe)<=limit)) return
        if (arrived(probe) && world.previewSight(probe,target) && world.canPlace(actor,step,state.combatants))
            return path.slice(0,i+1)
    }
}

export function walkApproach(sim,state,actor,steps,roller,stats,movement) {
    let moved=false
    for (const step of steps) {
        if (!sim.canTravel(state,actor) || sim.getWinner(state) || !movement.allowedStep(step) ||
            !travelStep(sim,state,actor,step,roller,stats,movement.left,null,true)) break
        moved=true
    }
    return moved
}

export function approachThrow(sim,state,actor,action,roller,stats,movement,reach) {
    const {world,turn,options}=state
    if (turn?.actor!==actor || turn.aimedShot || action.targetCount!==1 || action.components?.length ||
        action.tags.includes("spell") || options.useAdvantage===false || !getTacticalIntelligence(options,actor))
        return false
    const normal=normalRangeFeet(action)
    if (!normal || normal>=action.range) return false
    const budget=movement.left(actor.position)
    if (budget<world.grid.feet) return false
    let reachable=false
    for (const foe of state.combatants) {
        if (!foe.engaged || foe.dead || foe.currentHP<=0 || foe.team===actor.team || foe.team==="neutral") continue
        const distance=world.distance(actor,foe)
        if (distance>normal+budget+.001 || !world.previewSight(actor,foe) || !sim.canTarget(state,actor,foe,action)) continue
        if (distance<=normal+.001) return false
        reachable=true
    }
    if (!reachable) return false
    // As with lineUpShot, make the actual target choice once and retain it for the attack.
    const [target]=sim.chooseTargets(state,actor,action)
    if (!target) return false
    turn.aimedShot={action,target}
    if (world.distance(actor,target)>normal+budget+.001) return false
    const steps=safeApproach(sim,state,actor,target,normal,movement,reach,probe=>
        world.distance(probe,target)<=normal+.001 && world.lineOfEffect(probe,target))
    if (!steps || !walkApproach(sim,state,actor,steps,roller,stats,movement)) return false
    sim.logReasoning(state,actor.name+" · сокращает дистанцию для броска по "+target.name)
    return true
}

// A visible target behind another creature or a wall can be much easier
// to hit one square off the current line. Only pathfind to a useful lane.
export function lineUpShot(sim,state,actor,action,range,roller,stats,movement,reach) {
    const {world,turn,options}=state
    if (turn?.actor!==actor || turn.direction || turn.aimedShot || actor.srdTimeStop || actor.srdHold ||
        action.targetCount!==1 || action.components?.length || action.isAoE || action.tags.includes("spell") ||
        actor.srdSlowed || actor.srdFetid || actor.flying || world.grid.type!==1 ||
        !skirmisher(options,actor) || movement.left(actor.position)<world.grid.feet ||
        !sim.canTravel(state,actor) || sim.getWinner(state)) return false
    const nearby=[],close=[],inRange=[]
    const decision=sim.attackDecision(state,actor)
    const checkSight=options.useAdvantage!==false
    if (checkSight) decision.sightChecks=new Map()
    for(const foe of state.combatants) {
        if (!foe.engaged || foe.dead || foe.currentHP<=0 || foe.team===actor.team ||
            foe.team==="neutral" || !world.previewSight(actor,foe)) continue
        const distance=world.distance(actor,foe)
        const threat=reach(foe)
        if (distance<=threat) return false
        if (threat && distance<=threat+world.grid.feet*2) nearby.push({foe,threat})
        if (distance<=5+world.grid.feet*2) close.push(foe)
        if (distance>range) continue
        inRange.push(foe)
        if (checkSight) decision.sightChecks.set(foe,{sees:true,seen:world.previewSight(foe,actor)})
    }
    if (!inRange.length) return false
    // Commit the ordinary target decision once, including the team's focus.
    // A better angle against a different foe is no reason to spend movement.
    const [target]=sim.chooseTargets(state,actor,action,{targetDecision:decision})
    if (!target) return false
    turn.aimedShot={action,target}
    if (!inRange.includes(target) || !world.cover(actor,target) && (!checkSight ||
        !decision.sightChecks.get(target).seen || state.scene?.globalLight?.enabled)) return false
    const baseline=sim.estimatedAttackChance(state,actor,target,action,true,decision.pressure,decision)
    if (!baseline) return false

    const probe=Object.create(actor)
    if (state.srdAntimagic?.size) registerFields(state,[probe])
    // Only the target stays fixed. Re-evaluate its view from each new square.
    const view={sees:true,seen:false}
    const forecast=checkSight ? {sightChecks:new Map([[target,view]])} : undefined
    const avoid=avoidDanger(state,actor)
    const pressure=()=>close.length>0 && sim.rangedPressure(state,probe,close)
    // Less experienced archers only notice large improvements.
    let best=baseline+.2*(1-getTacticalIntelligenceScale(options,actor)),chosen
    for (const [dx,dy] of offsets) {
        const p=probe.position={...actor.position,x:actor.position.x+dx,y:actor.position.y+dy}
        if (!movement.allowedStep(p) || avoid?.(body(world.grid,actor,p)) || world.distance(probe,target)>range ||
            nearby.some(({foe,threat})=>world.distance(probe,foe)<=threat) ||
            !world.previewSight(probe,target) || !world.lineOfEffect(probe,target)) continue
        if (checkSight) view.seen=world.previewSight(target,probe)
        const chance=sim.estimatedAttackChance(state,probe,target,action,true,pressure,forecast)
        if (chance<=best+.0001 || !world.canPlace(actor,p,state.combatants)) continue
        chosen=p
        best=chance
    }
    if (!chosen) return false
    probe.position=chosen
    const step=flankStep(world,actor,probe,state.combatants,movement.left)
    if (!step || !travelStep(sim,state,actor,step,roller,stats,movement.left,null,true)) return false
    sim.logReasoning(state,actor.name+" · выходит на линию выстрела по "+target.name)
    return true
}

// Leave enough movement for the actual step, including any terrain cost.
export function takeCover(sim,state,actor,roller,stats,left,allowed) {
    const {world,turn}=state
    if (!turn?.shot || turn.actor!==actor || turn.direction || actor.srdTimeStop ||
        actor.srdHold || actor.srdSlowed || actor.srdFetid || actor.flying || actor.bonusSpent ||
        world.grid.type!==1 || !state.scene?.walls?.length || !skirmisher(state.options,actor) ||
        !sim.canTravel(state,actor) || sim.getWinner(state) || left(actor.position)<world.grid.feet) return

    const observers=[],witnesses=[]
    const {hold,exposed}=firingLane(sim,state,actor,turn.shot,observers,witnesses)
    if (hold || !exposed) return
    const probe=Object.create(actor)
    if (state.srdAntimagic?.size) registerFields(state,[probe])
    const avoid=avoidDanger(state,actor)
    for (const [dx,dy] of offsets) {
        const p=probe.position={...actor.position,x:actor.position.x+dx,y:actor.position.y+dy}
        if (!allowed(p) || avoid?.(body(world.grid,actor,p)) || observers.some(t=>world.previewSight(t,probe)) ||
            !world.canPlace(actor,p,state.combatants)) continue
        const step=flankStep(world,actor,probe,state.combatants,left)
        if (!step) continue
        for (const t of observers) remember(actor,t)
        const origin=actor.position
        if (travelStep(sim,state,actor,step,roller,stats,left,null,true)) {
            // A witness can inspect the last visible square. The new position
            // behind the wall is never copied to its memory or its allies.
            for(const t of witnesses) {
                if (t.rally?.alert || world.previewSight(t,actor)) continue
                t.rally={lastShot:true,position:{...origin},size:{...actor.size},remaining:0}
            }
            sim.logReasoning(state,actor.name+" · после выстрела уходит за укрытие")
        }
        return
    }
}
