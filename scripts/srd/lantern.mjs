import {attach,syncZones} from "./core.mjs"
import {freeHand,heldObject,refreshHands} from "./objects.mjs"
import {unlinkItem} from "./light-sources.mjs"

export const lamp="lantern-of-revealing"
const hood="hood-lantern"
const spread=closed=>closed ? {radius:5,dimRadius:5,dimOnly:true} : {radius:30,dimRadius:60,dimOnly:false}

export function lampActions(item,a,costs,add) {
    const rounds=Number(a.duration?.value)*({round:1,minute:10,hour:600})[a.duration?.units]
    if (!Number.isSafeInteger(rounds) || rounds<1) return
    const sourceId=item.id??item._id
    const base={sourceId,sourceName:item.name,img:item.img,sourceUuid:item.uuid??"",type:"srd",
        tags:["magicItem"],targetMode:"self",actionSlot:"action",range:0}
    add({...base,id:sourceId+":"+lamp,name:item.name,costs,
        srd:{key:lamp,held:heldObject(item),rounds,lantern:true,activeItem:true,magical:true}})
    add({...base,id:sourceId+":"+hood,name:item.name+" — изменить положение козырька",
        srd:{key:hood,lantern:true,activeItem:true,magical:true}})
}

export function lampTargets({actor,action,state}) {
    if (!state.world || !actor.position || actor.srdIsolated) return []
    const entry=actor.srdLamps?.get(action.sourceId)
    if (action.srd.key===hood) return entry?.anchor===actor && !entry.zone.covered ? [actor] : []
    return !entry && freeHand(actor) ? [actor] : []
}

function refresh(ctx) {
    syncZones(ctx.state)
    ctx.sim.emit(ctx.state,"zones",ctx.actor)
}

export function lightLamp(ctx) {
    const {actor,action}=ctx
    const id=action.sourceId
    if (action.srd.key===hood) {
        const entry=actor.srdLamps.get(id)
        Object.assign(entry.zone,spread(!entry.zone.dimOnly))
        refresh(ctx)
        return
    }
    const held={...action.srd.held}
    ;(actor.srd.heldObjects??=[]).push(held)
    refreshHands(actor)
    const zone={kind:"light",position:{...actor.position},size:actor.size,feature:true,lantern:true,...spread(false)}
    const entry=attach(ctx,actor,{zone,anchor:actor,follows:true,heldId:id,keepDeadline:true,
        remaining:action.srd.rounds,onDetach(_,e){
            if (e.item) unlinkItem(e)
            actor.srdLamps.delete(id)
            if (!actor.srdLamps.size) delete actor.srdLamps
            const equipment=actor.srdForm?.original?.srd ?? actor.srd
            equipment.heldObjects=equipment.heldObjects?.filter(o=>o!==held)
            if (equipment===actor.srd) refreshHands(actor)
            else refreshHands({srd:equipment,srdDropped:actor.srdDropped})
        }})
    ;(actor.srdLamps??=new Map()).set(id,entry)
}

export function maskLamps(ctx,owner,covered) {
    if (!owner.srdLamps) return
    let changed=false
    for (const entry of owner.srdLamps.values()) {
        if (entry.anchor!==owner || !!entry.zone.covered===covered) continue
        entry.zone.covered=covered
        entry.zone.position={...owner.position}
        entry.zone.size=owner.size
        changed=true
    }
    if (changed) refresh(ctx)
}

// Compare the same sight lines with one proposed light instead of adding
// and removing a real zone during a decision. Inspect only known positions.
export function lampScore(ctx,score) {
    const {actor,state,action}=ctx
    const {world}=state
    const prior=actor.srdLamps?.get(action.sourceId)
    const closing=!!prior && !prior.zone.dimOnly
    const change={replace:prior?.id,lantern:{position:actor.position,size:actor.size,...spread(closing)}}
    const lost=state.turn?.actor===actor ? state.turn.lostSight : null
    let value=0
    const friends=[actor],enemies=[]
    for (const t of state.combatants) {
        if (t===actor || t.hidden || t.dead || t.srdIsolated || t.excluded || !t.currentHP || !t.engaged || t.team==="neutral") continue
        if (t.team===actor.team) {
            if (friends.length<4 && world.canSee(actor,t)) friends.push(t)
            continue
        }
        if (world.canSense(actor,t)) enemies.push(t)
        else if (!closing) {
            const last=actor.memory?.get(t.id) ?? lost?.get(t.id)
            if (!last?.position) continue
            const point={position:last.position,size:last.size,invisible:lost?.has(t.id) || world.canSee(actor,last)}
            if (!world.canSee(actor,point) && world.canSeeWithFlame(actor,point,change)) value+=2
        }
    }
    for (const foe of enemies) for (const friend of friends) {
        const before=world.canSee(friend,foe)
        const after=world.canSeeWithFlame(friend,foe,change)
        if (before!==after) value+=after?2:-2
        const exposed=world.canSee(foe,friend)
        const later=world.canSeeWithFlame(foe,friend,change)
        if (exposed!==later) value+=later?-1:1
    }
    if (!closing && !enemies.length && world.illumination(actor)==="dark" &&
        !(actor.senses?.darkvision || actor.senses?.truesight || actor.senses?.blindsight) &&
        !actor.conditions.some(t=>t.id==="blinded")) value++
    return Math.max(0,Math.min(value,4))*score
}
