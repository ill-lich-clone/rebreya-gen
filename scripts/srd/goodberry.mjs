import {canInteract,useInteraction} from "../origins/interactions.mjs"
import {active,canRegainHP,knows,nearby} from "./core.mjs"

// A batch is created *after* the simulation clones its actors. Its single
// action and remaining count belong exclusively to this battle.
export function createBerries({action,actor,state,slot}) {
    const id=actor.id+"-berries-"+(state.srdSerial=(state.srdSerial || 0)+1)
    const portion=new action.constructor({
        id,name:"Съесть чудесную ягоду",sourceName:action.name,img:action.img,
        actionSlot:"action",type:"srd",range:0,tags:["food"],uses:10,usesRemaining:10,
        consumesResource:true,resourceLabel:"Чудесная ягода",
        srd:{key:"eat-berry",berryHeal:knows(actor,"disciple-of-life") ? 3+slot : 1}
    })
    const batches=state.srdBerries ??= new Map()
    batches.set(id,{holder:actor,portion,expires:state.round+14400})
    for(const ally of state.combatants)
        if (ally.team===actor.team && !ally.dead && ally.team!=="neutral") ally.actions.push(portion)
}

const injured=t=>t.currentHP>0 && t.currentHP<t.maxHP && canRegainHP(t)
export function needBerries(ctx) {
    const {actor,state}=ctx
    return injured(actor) || state.combatants.some(t=>t!==actor && t.team===actor.team &&
        injured(t) && active(ctx,t) && nearby(ctx,actor,t,5))
}
export function hasBerries({actor,state}) {
    if (!state.srdBerries) return false
    for (const {holder,portion,expires} of state.srdBerries.values())
        if (holder===actor && portion.usesRemaining>0 && state.round<expires) return true
    return false
}
export function canEat(ctx) {
    const {actor,state,action}=ctx
    const batch=state.srdBerries?.get(action.id)
    if (!batch || !batch.portion.usesRemaining || state.round>=batch.expires ||
        !active(ctx,actor) || !injured(actor)) return false
    const {holder}=batch
    return holder===actor || holder.team===actor.team && active(ctx,holder) &&
        canInteract(actor,state) && nearby(ctx,holder,actor,5)
}
export function takeBerry({state,actor,action}) {
    const {holder,portion}=state.srdBerries.get(action.id)
    if (holder!==actor) useInteraction(actor,state)
    // An actor can have a restored copy of an action after a transformation.
    if (portion!==action) action.usesRemaining=--portion.usesRemaining
}
