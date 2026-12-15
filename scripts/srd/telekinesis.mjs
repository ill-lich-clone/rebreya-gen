import {freeMovement} from "./movement-effects.mjs"
import {objectMoved} from "./light-sources.mjs"
import { dropObject } from "./objects.mjs"
import { contest } from "./checks.mjs"
import { airborne, settleFalls } from "./falling.mjs"
import { applyCondition, attach, canSee, detach, effect, nearby, sizeRank } from "./core.mjs"
import { forcedSteps } from "../scene/path.mjs"

function towardCaster(ctx,object) {
    const {actor,state,sim,action}=ctx
    const world=state.world, grid=world?.grid ?? {type:1,feet:5,diagonals:0}
    const start=object.position, end=actor.position
    const vector={x:end.x-start.x,y:end.y-start.y}
    const source=state.combatants.find(c=>c.id===object.ownerId)
    const atSource=source && sim.distance(state,source,object)===0
    const travel=world?.forcedMovement?.(object,atSource ? state.combatants.filter(t=>t!==source) : state.combatants)
    let point=null, best=sim.distance(state,actor,object)
    for (const {position} of forcedSteps(grid,start,vector,30)) {
        const candidate={position,size:object.size}
        const range=sim.distance(state,actor,candidate)
        if (range>=best || range>action.range || range<grid.feet || travel && !travel(position) || !canSee(ctx,actor,candidate)) break
        best=range
        point=position
        if (best<=5) break
    }
    return point
}

export function objectPlan(ctx) {
    const {actor,state,sim,action}=ctx
    const door=state.world && sim.sceneDoorForSpell(state,actor,action)
    if (door) {
        const wall=state.scene.walls.find(w=>w.id===door)
        if (wall) {
            const [x,y,u,v]=wall.c
            const point={position:{...actor.position,x:(x+u)/2-.5,y:(y+v)/2-.5}}
            if (canSee(ctx,actor,point)) return {door}
        }
    }
    for (const object of state.srdObjects ?? []) {
        if (object.anchored || object.srdFloating || object.weight==null || object.weight>1000 || object.weight<=0 || object.srdBanished ||
            !nearby(ctx,actor,object,action.range) || !canSee(ctx,actor,object)) continue
        const position=towardCaster(ctx,object)
        if (position) return {object,position}
    }
    return null
}

export function moveObject(ctx,plan) {
    const {state,actor,sim}=ctx
    if (plan?.door) return sim.resolveSceneSpell(ctx,[actor])
    if (!plan?.object) return false
    const {object,position}=plan
    object.position=position
    objectMoved(ctx,object)
    sim.emit(state,"moveObject",actor,{objectId:object.id,name:object.name,position:{...position}})
    return true
}

function heldTarget(target) {
    return target.srd?.heldObjects?.find(o=>o.weight>0 && o.weight<=1000 && !target.srdDropped?.has(o.sourceId))
}

export function kineticTarget(ctx,target) {
    return canSee(ctx,ctx.actor,target) && (sizeRank(target)<=4 || !!heldTarget(target))
}

function liftPoint(ctx,target) {
    const {state,actor,action}=ctx
    const floor=target.position.elevation || 0
    const ceiling=state.scene?.levels?.find(l=>l.id===target.position.levelId)?.top ?? Infinity
    const depth=(target.depth || 1)*(state.world?.grid?.feet ?? 5)
    const top=Math.min(floor+30,ceiling-depth)
    const canMove=state.world?.forcedMovement?.(target,state.combatants)
    let point
    for (let elevation=floor;elevation<top;) {
        elevation=Math.min(elevation+5,top)
        const position={...target.position,elevation}
        const candidate={position,size:target.size}
        if (!nearby(ctx,actor,candidate,action.range) || !canSee(ctx,actor,candidate) ||
            (canMove ? !canMove(position) : state.world?.canPlace?.(target,position,state.combatants)===false)) break
        point=position
    }
    return point
}

export function telekinesis(ctx,target) {
    const {actor,state,sim,action}=ctx
    const link=effect(actor,"telekinesis")
    if (!link) return
    const item=target!==actor && (sizeRank(target)>4 || target.conditionImmunities.includes("restrained") ||
        freeMovement(target)) && heldTarget(target)
    if (link.grip && (link.grip.target!==target || item)) detach(ctx,link.grip)
    if (target===actor) return moveObject(ctx,ctx.objectPlan)
    if (!contest(ctx,{actor,ability:action.srd.castAbility || actor.srd.ability,mod:action.srd.castMod ?? actor.srd.mod},
        {actor:target,ability:"str"})) return
    if (item) {
        const object=dropObject(ctx,target,item)
        const position=object && towardCaster(ctx,object)
        if (position) moveObject(ctx,{object,position})
        return
    }
    if (link.grip) {
        link.grip.createdTurn=state.srdTurn
        link.grip.remaining=1
    } else {
        const held=applyCondition(ctx,target,"restrained")
        const floor=target.position.elevation || 0
        link.grip=attach(ctx,target,{key:"telekinetic-hold",condition:held?"restrained":"",remaining:1,expireEnd:true,
            onDetach(next) {
                delete link.grip
                if (!target.dead && !target.srdIsolated && !airborne(target) && target.position.elevation>floor) {
                    settleFalls({...ctx,roller:next.roller ?? ctx.roller,roundStats:next.roundStats ?? ctx.roundStats},[{victim:target,floor}])
                }
            }})
    }
    const position=liftPoint(ctx,target)
    if (position) {
        target.position=position
        sim.moved(state,target,ctx.roller,ctx.roundStats,0)
    }
}
