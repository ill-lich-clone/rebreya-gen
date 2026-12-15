import {canInteract,useInteraction} from "../origins/interactions.mjs"
import {canPay} from "./resources.mjs"
import {body,crosses,nearest} from "../scene/geometry.mjs"
import {attach,detach,effect,srdCanTarget} from "../srd/core.mjs"

export const controlsFire=key=>key==="druidcraft" || key==="prestidigitation"

// Preview on the same illumination model that resolves the spell. A known
// empty or dark square is useful evidence, the current position of an
// unseen combatant is not.
export function fireChoice(state,actor,action) {
    const {world}=state
    const {lightId,ignite}=action.srd
    const choices=world?.reachableFlames(actor,action.range).filter(c=>
        (lightId==null || lightId===c.id) && (ignite==null || ignite===c.ignite) && srdCanTarget(actor,c.anchor,action))
    return bestChange(state,actor,choices)
}

function bestChange(state,actor,choices) {
    if (!choices?.length) return null
    const {world}=state
    const allies=[actor],enemies=[],last=[]
    for (const t of state.combatants) {
        if (t===actor || t.engaged===false || t.team==="neutral") continue
        if (!world.canSee(actor,t)) {
            const memory=actor.memory?.get(t.id)
            if (memory) last.push(memory)
        } else if (t.currentHP>0 && !t.dead) {
            if (t.team===actor.team) allies.push(t)
            else enemies.push(t)
        }
    }
    for (const change of choices) change.value=0
    for (const ally of allies) for (const foe of enemies) {
        const threat=world.canSee(foe,ally), sight=world.canSee(ally,foe)
        for (const change of choices) {
            const exposed=world.canSeeWithFlame(foe,ally,change)
            const seen=world.canSeeWithFlame(ally,foe,change)
            if (threat!==exposed) change.value+=exposed ? -1 : 1
            if (sight!==seen) change.value+=seen ? 1 : -2
        }
    }
    for (const memory of last) if (!world.canSee(actor,memory)) {
        for (const change of choices)
            if (change.ignite && world.canSeeWithFlame(actor,memory,change)) change.value++
    }
    return choices.reduce((best,next)=>next.value>best.value ? next : best)
}

// Drawing the sword is an object interaction. Preview extinguishing all eligible
// lights at once, including the case where two flames light the same area.
export function drawFrostBrand(ctx) {
    const {sim,state,actor}=ctx,{world}=state
    if (actor.frostDrawn || !world?.reachableFlames || !sim.canAct(actor) || ctx.direction ||
        !canInteract(actor,state)) return
    actor.frostDrawn=true
    const item=actor.srd.frostBrands.find(i=>!actor.srdDropped?.has(i.sourceId) && i.cost && canPay(actor,{costs:[i.cost]}))
    if (!item) return
    const ids=new Set(world.reachableFlames(actor,30,true).filter(c=>!c.ignite).map(c=>c.id))
    if (!ids.size || bestChange(state,actor,[{ids,ignite:false}]).value<=0) return
    useInteraction(actor,state)
    sim.payActionResources(actor,{sourceId:item.sourceId,name:item.cost.label,costs:[item.cost]})
    for (const lightId of ids) if (world.setFlame(lightId,false)) sim.emit(state,"light",actor,{lightId,open:false})
    state.visibilityDirty=true
}

const hand="mage-hand",servant="unseen-servant"

function helperPoint(state,actor,wall,action,entry,open) {
    const {world,combatants}=state
    const floating=action.srd.key===hand
    const occupants=floating ? [] : combatants
    const p=body(world.grid,actor), q=nearest(p,...wall.c)
    const [x,y,u,v]=wall.c, length=Math.hypot(u-x,v-y)
    if (!length) return
    const tx=(u-x)/length,ty=(v-y)/length
    const side=Math.sign((q.x-p.x)*ty+(p.y-q.y)*tx) || 1
    const offset=side*(Math.abs(tx)+Math.abs(ty))/2
    const floor=state.scene.levels?.find(l=>l.id===p.levelId)?.bottom
    const elevation=floating ? p.elevation : floor ?? p.elevation
    for (const shift of [0,-1,1]) {
        const position={levelId:p.levelId,elevation,x:q.x-.5-ty*offset+tx*shift,y:q.y-.5+tx*offset+ty*shift}
        const helper={position,size:{width:1,height:1}}
        if (world.distance(actor,helper)>action.range || !world.lineOfEffect(actor,helper) ||
            !world.canDoor(wall.id,open,helper,combatants) || !world.canPlace(helper,position,occupants)) continue
        if (entry && (world.distance(entry,helper)>(floating ? 30 : 15) ||
            !world.forcedMovement(entry,occupants)(position))) continue
        return position
    }
}

function safeToClose(state,actor,wall) {
    const opened=state.doorOpenings?.get(wall.id)
    if (opened?.team===actor.team && actor.id!==opened.actor && state.round-opened.round<=1) return false
    if (!wall.move && !wall.sight) return false
    const {world}=state,p=body(world.grid,actor)
    let threat=false
    for (const t of state.combatants) {
        if (t===actor || t.team==="neutral" || t.dead || !t.engaged || !world.canSee(actor,t) ||
            !crosses(p,body(world.grid,t),wall)) continue
        if (t.team===actor.team) return false
        if (t.currentHP>0) threat=true
    }
    return threat
}

export function doorChoice(state,actor,action) {
    const {world,combatants}=state
    if (!world?.doors.size) return null
    const {key,follow,doorId,open:explicit}=action.srd
    if (explicit!=null && typeof explicit!=="boolean") return null
    const helper=key===hand || key===servant
    const prior=helper && effect(actor,key)
    if (follow && helper && (!prior || prior.follow!==action || key===hand &&
        (actor.actionSlotsRemaining===0 || world.distance(actor,prior)>30))) return null
    const ids=world.nearbyDoors(actor,action.range)
    if (!ids.length) return null
    const near=doorId!=null && key==="thaumaturgy" ? [] : world.nearbyDoors(actor)
    const contact=combatants.some(t=>t.team!=="neutral" && t.team!==actor.team && t.engaged!==false &&
        t.currentHP>0 && !t.dead && world.canSee(actor,t) && world.lineOfEffect(actor,t))
    const open=explicit ?? (doorId!=null ? !world.doors.get(doorId) : !contact)
    if (!open && (!helper && key!=="thaumaturgy" ||
        doorId==null && (actor.currentHP>actor.maxHP/2 || helper && !follow))) return null
    for (const id of ids) {
        if (doorId!=null && id!==doorId || near.includes(id) || !world.canDoor(id,open,actor,combatants,action.range)) continue
        const wall=world.doorWall(id)
        if (!open && doorId==null && !safeToClose(state,actor,wall)) continue
        if (!helper) return {id,open}
        const position=helperPoint(state,actor,wall,action,follow && prior,open)
        if (position) return {id,open,position,create:!follow,existing:follow && prior}
    }
    return null
}

export function createHelper(ctx) {
    const {actor,action,key,scenePlan}=ctx
    const floating=key===hand
    const follow=new action.constructor({type:"srd",range:action.range,sourceId:action.sourceId,img:action.img,
        name:floating ? "Управлять волшебной рукой" : "Приказать невидимому слуге",
        id:action.id+"-control",actionSlot:floating ? "action" : "bonus",
        tags:["repeat",key],srd:{key,follow:true,...(scenePlan.object && {objectId:scenePlan.object.id})}})
    const entry=attach(ctx,actor,{follow,position:scenePlan.position,remaining:floating ? 10 : 600,
        onPhase(next,phase,current) {
            if (floating && phase==="move" && next.actor===actor &&
                next.state.world.distance(actor,current)>30) detach(next,current)
        }
    })
    if (!entry.removed) actor.actions.push(follow)
}
