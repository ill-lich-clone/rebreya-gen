import {refreshSight} from "./vision-items.mjs"
import {syncHammer} from "./giant-strength.mjs"
import {syncPower} from "./staff-power.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
import {attach,detach,effect} from "./core.mjs"
import {ceiling,checkFlight,onFlightEnd} from "./flight.mjs"
import {syncControl} from "./compulsion.mjs"
import {refreshMovement} from "./movement-effects.mjs"

const shoes="ZgXJE9pjvZLMCeHg"

const speed="boots-of-speed",wings="wings-of-flying"

function activation(actor,item,key,slot,rows,add) {
    const s=item.system
    const sourceId=item.id ?? item._id
    if (!sourceId || actor.srd.wards?.[key] || Number(s.uses?.max)!==1 ||
        Number(s.uses.value ?? 1-Number(s.uses.spent ?? 0))!==1) return
    const found=rows(s.activities).some(a=>{
        if ((a.id ?? a._id)!=="dnd5eactivity000" || a.type!=="utility" || a.disabled || a.uses?.max ||
            a.activation?.type!==slot || Number(a.activation.value)!==1) return false
        if (key===speed ? Number(a.duration?.value)!==10 || a.duration.units!=="minute" :
            Number(a.duration?.value)!==1 || a.duration.units!=="hour") return false
        const costs=rows(a.consumption?.targets),c=costs[0]
        return costs.length===1 && c.type==="itemUses" && !c.target && Number(c.value)===1
    })
    if (!found) return
    ;(actor.srd.wards??={})[key]=sourceId
    add({id:sourceId+"-"+key,sourceId,sourceUuid:item.uuid,name:item.name,sourceName:item.name,img:item.img,
        type:"srd",actionSlot:slot,range:0,tags:["magicItem"],srd:{key,commandWord:key===wings},
        costs:[{key:"uses:"+sourceId,label:item.name,cost:1,remaining:1}]})
}

export function mobilityGear(actor,item,id,rows,add) {
    const s=item.system
    if (id==="LC5LsQOPwoHQW9Mi" && s.type?.value==="ring") {
        ;(actor.srd.wards??={}).waterRing=true
        return
    }
    if (!s.attuned || s.type?.value!=="clothing") return
    if (id==="MCMSZrhcD40oMJ9v") return activation(actor,item,speed,"bonus",rows,add)
    if (id==="FkDyLSpiynKTQZdi") return activation(actor,item,wings,"action",rows,add)
    if (id!==shoes && id!=="YjImJ3cVnArHH4ES") return
    const activity=rows(s.activities).find(a=>(a.id ?? a._id)==="dnd5eactivity000" &&
        a.type==="utility" && !a.disabled && !a.activation?.type && !rows(a.consumption?.targets).length)
    if (!activity) return
    if (id===shoes) (actor.srd.wards??={}).spiderShoes=true
    else if (Number(activity.duration?.value)===4 && activity.duration.units==="hour") (actor.srd.wards??={}).wingedBoots=true
}

export function prepareMobility(state,actor) {
    const wards=actor.srd.wards ?? {}
    if (!actor.srd.powerGear && !actor.srd.hammer && !wards.freeAction && !wards.mantaUp && !wards.spiderShoes && !wards.waterRing && !wards[speed] && !wards.wingedBoots && !wards[wings]) return
    ;(state.mobilityUsers??=new Set()).add(actor)
    if (wards.spiderShoes || wards.wingedBoots) refreshMovement(actor)
}

// A field owner moving or an intervening door changing may affect several
// wearers. On an ordinary step only the moving wearer needs a new check.
export function syncMobility(ctx,moved) {
    const {state,sim}=ctx
    if (!state.mobilityUsers) return
    if (moved) {
        let source=false
        for (const field of state.srdAntimagic) if (field.actor===moved) {source=true;break}
        if (!source) {
            if (state.mobilityUsers.has(moved)) update(moved)
            return
        }
    }
    for (const actor of state.mobilityUsers) update(actor)
    function update(actor) {
        const blocked=!!antimagicAt(state,actor)
        if (!!actor.srdMobilityBlocked===blocked) return
        actor.srdMobilityBlocked=blocked
        if (actor.srdViewing) {refreshSight(actor);state.visibilityDirty=true}
        if (actor.srd?.powerGear) syncPower(actor,blocked)
        if (actor.srd?.hammer) syncHammer(state,actor)
        if (!actor.srd?.wards && !actor.srdEffects?.length) return
        if (actor.srdEffects?.length) syncControl(actor)
        refreshMovement(actor)
        if (blocked && (actor.srdClimbing || actor.flying)) checkFlight({...state.turn,...ctx,actor,
            roller:ctx.roller ?? state.turn?.roller ?? state.roller,
            roundStats:ctx.roundStats ?? state.turn?.roundStats ?? sim.createRoundStats(state)},actor)
    }
}

export function toggledGear(key) {
    return key===speed || key===wings
}

export function validMobility(actor,action) {
    const {key}=action.srd
    const [price]=action.costs ?? []
    return toggledGear(key) && action.type==="srd" && !!action.sourceId &&
        actor.srd?.wards?.[key]===action.sourceId && action.actionSlot===(key===wings?"action":"bonus") &&
        action.srd.commandWord===(key===wings) &&
        action.tags?.includes("magicItem") && !action.consumesSpellSlot &&
        price?.key==="uses:"+action.sourceId && price.cost===1 && price.remaining===1 && action.costs.length===1
}

// One charge unlocks the 100 rounds. Another click uses the bonus action
// and resumes the remaining time without a second charge.
export function gearPrice(actor,action) {
    if (!actor || !effect(actor,action.srd.key) && !(action.srd.key===speed && actor.srdSpeedLeft>0)) return action
    return {...action,costs:[],consumesResource:false}
}

export function toggleMovement(ctx) {
    const {actor,key}=ctx
    const active=effect(actor,key)
    if (active) return detach(ctx,active)
    if (key===wings) return onFlightEnd(ctx,attach(ctx,actor,{remaining:600}))
    attach(ctx,actor,{remaining:actor.srdSpeedLeft ?? 100,onDetach(next,entry) {
        actor.srdSpeedLeft=entry.remaining
    }})
}

export function mobilityScore({actor,sim,state,action}) {
    const fly=action.srd.key===wings
    if (effect(actor,action.srd.key) || !actor.movement.walk || actor.flying || fly && (!state.world || actor.movement.fly)) return 0
    const available=sim.availableMovement(actor)
    if (!available) return 0
    let choice
    for (const a of actor.actions) {
        if (a.type!=="attack" || a.actionSlot!=="action" || !sim.isActionAvailable(a,state.options,actor)) continue
        if (sim.canActionAffectAnyTarget(state,actor,a)) return 0
        if (!choice && a.tags.includes("melee")) choice=a
    }
    if (!choice) return 0
    const target=sim.chooseMovementTarget(state,actor,choice)
    if (!target) return 0
    const range=choice.range || 5
    if (fly) {
        const here=actor.position.elevation ?? 0
        return state.world.canSee(actor,target) && (target.position.elevation ?? 0)>here+range &&
            ceiling(state,actor)>here && !state.world.waterAt?.(actor) ? 16 : 0
    }
    const needed=state.world ? state.world.path(actor,target,range,state.combatants).reduce((sum,s)=>sum+s.cost,0) :
        sim.distance(state,actor,target)-range
    return needed>available ? 16 : 0
}
