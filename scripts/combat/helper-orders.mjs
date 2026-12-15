import {canSee,effect,nearby} from "../srd/core.mjs"
import {forcedSteps} from "../scene/path.mjs"

const hand="mage-hand"
export const sceneHelper=key=>key===hand || key==="unseen-servant"

// A shove can keep a single heading. A delivery aims at the caster's
// square, so 5 columns and 2 rows still fit in one 30-foot order.
function* toward(grid,start,vector,feet) {
    if (grid.type!==1) {
        yield* forcedSteps(grid,start,vector,feet)
        return
    }
    const span=Math.max(Math.abs(vector.x),Math.abs(vector.y))
    for(let i=1;i<=span && i*grid.feet<=feet;i++) {
        const x=start.x+Math.round(i*vector.x/span)
        const y=start.y+Math.round(i*vector.y/span)
        yield {position:{...start,x,y}}
    }
}

// The move to the object and the delivery share one command's movement.
// Test a straight route, never opening a door as a side effect of fetching.
function delivery(ctx,item,prior,floating) {
    const {state,actor,action}=ctx
    const world=state.world, start=item.position
    if (!start || item.anchored || item.heated || item.srdFloating || item.srdBanished || item.srdIsolated ||
        !Number.isFinite(item.weight) || item.weight<=0 || item.weight>(floating ? 10 : 30) ||
        !nearby(ctx,actor,item,action.range) || !canSee(ctx,actor,item)) return
    const level=state.scene.levels?.find(l=>l.id===start.levelId)
    const floor=level?.bottom??0
    const height=start.elevation??0
    if (height<floor || !floating && height!==floor ||
        level?.top!=null && height+world.grid.feet>level.top) return
    const occupants=floating ? [] : state.combatants
    const helper={position:start}
    let best=world.distance(actor,helper)
    if (best<=5 || !world.canPlace(helper,start,occupants)) return
    let feet=floating ? 30 : 15
    if (prior) {
        feet-=world.distance(prior,helper)
        if (feet<=0 || !world.forcedMovement(prior,occupants)(start)) return
    }
    const travel=world.forcedMovement(helper,occupants)
    const vector={x:actor.position.x-start.x,y:actor.position.y-start.y}
    let end
    // A floating hand can also lower the object. Never leave it hanging
    // halfway down in empty space between two commands.
    if (height!==floor) {
        const position={...actor.position,elevation:floor}
        const dest={position}
        const range=world.distance(actor,dest)
        if (range>5 || world.distance(helper,dest)>feet || !travel(position)) return
        end=position
        best=range
    } else for (const {position} of toward(world.grid,start,vector,feet)) {
        const dest={position}
        const range=world.distance(actor,dest)
        if (range>=best || world.distance(helper,dest)>feet || !travel(position) || !world.lineOfEffect(actor,dest)) break
        end=position
        best=range
        if (best<=5) break
    }
    if (!end) return
    return {object:item,position:prior ? end : {...start},existing:prior,create:!prior,delivered:best<=5}
}

export function fetchOrder(ctx) {
    const {state,actor,action}=ctx
    const {key,objectId,follow}=action.srd
    if (!state.world || !sceneHelper(key) || action.srd.doorId!=null ||
        objectId==null && !actor.srdDropped?.size || !state.srdObjects?.length) return
    const floating=key===hand
    const prior=follow && effect(actor,key)
    if (follow && (!prior || prior.follow!==action || floating && (actor.actionSlotsRemaining===0 ||
        state.world.distance(actor,prior)>30))) return
    for (const item of state.srdObjects) {
        if (objectId!=null ? objectId!==item.id : actor.id!==item.ownerId || !actor.srdDropped.has(item.sourceId)) continue
        const plan=delivery(ctx,item,prior,floating)
        if (plan) return plan
    }
}
