import {canInteract,useInteraction} from "../origins/interactions.mjs"
import {syncHammer} from "./giant-strength.mjs"
import {syncPower} from "./staff-power.mjs"
import {unarmedStrike} from "../combat/equipped.mjs"
import {bladeLight} from "./magic-weapons.mjs"
import {transferLight} from "./light-sources.mjs"
import { active, attach, canSee, damage, releaseGrips,detach, effect, nearby, save } from "./core.mjs"
import { spellAmount } from "./spell-damage.mjs"

const metal=new Set(["metal","iron","steel","mithral","adamantine","silver","gold","bronze","copper","brass"])
const metalArmor=new Set(["chainshirt","scalemail","breastplate","halfplate","ringmail","chainmail","splint","plate"])
const metalGear=new Set(("dagger handaxe javelin lighthammer mace sickle battleaxe flail glaive greataxe "+
    "greatsword halberd lance longsword maul morningstar pike rapier scimitar shortsword trident warpick warhammer").split(" "))

export function isMetal(item) {
    const s=item.system
    const material=s.material?.value ?? s.material
    if (typeof material==="string" && material.trim()) return metal.has(material.trim().toLowerCase())
    return (item.type==="equipment" ? metalArmor : metalGear).has(s.type?.baseItem)
}

export function weightLb(weight) {
    const value=Number(weight?.value ?? weight)
    if (!(value>0)) return null
    return weight?.units==="kg" ? value*2.20462262 : weight?.units==="oz" ? value/16 :
        !weight?.units || weight.units==="lb" ? value : null
}

export function heldObject(item,two=false) {
    const reserve=item.system?.type?.baseItem==="dart"
    return {sourceId:item.id ?? item._id,name:item.name,metal:isMetal(item),reserve,
        ...((item.system.properties?.has?.("mgc") || item.system.properties?.includes?.("mgc") ||
            item.system.magicalBonus || item.system.rarity) && {magical:true}),
        weight:weightLb(item.system.weight),two}
}

export function heatTarget(target) {
    if (target.srd?.metalArmor ?? target.srd?.armored) return {armor:true}
    if (target.srd?.metalShield) return {shield:true}
    return target.srd?.heldObjects?.find(o=>o.metal && !target.srdDropped?.has(o.sourceId))
}

export function heatFollow(ctx,link) {
    const t=link.anchor
    if (!t || t.dead || t.srdIsolated || link.heated?.dropped || t.srdDropped?.has(link.heated?.sourceId) ||
        link.lastTurn===(ctx.state.srdTurn ?? 0) && link.lastRound===ctx.state.round) return []
    return [t]
}

export function refreshHands(actor) {
    const held=actor.srd.heldObjects?.filter(o=>!o.reserve && !actor.srdDropped?.has(o.sourceId)) ?? []
    actor.srd.handsUsed=held.some(o=>o.two) ? 2 : held.length+Number(!!actor.srd.carriesShield)+Number(!!actor.holdsBanner)
    actor.srd.handsFull=actor.srd.handsUsed>=2
}

export function freeHand(actor) {
    const s=actor.srd
    return !s?.handsFull && !(actor.srdHold && !s?.origins?.rules.trunk && !actor.srdHold.escapeDC && (s?.handsUsed || s?.carriesShield))
}

function handAttack(a) {
    return a.type==="attack" && a.actionSlot==="action" && !a.disabled && !a.tags.includes("spell") &&
        (a.tags.includes("melee") || a.tags.includes("mwak") || a.tags.includes("unarmed"))
}

export function dropObject(ctx,owner,item,landing=owner,{reserve=false}={}) {
    const {state}=ctx
    const id=item.sourceId
    if (!id || owner.srdDropped?.has(id)) return
    if (owner.srdViewing?.action.sourceId===id) detach(ctx,owner.srdViewing)
    if (owner.srdRingVeil?.action.sourceId===id) detach(ctx,owner.srdRingVeil)
    if (owner.srd.shillelagh===id && effect(owner,"shillelagh")) detach(ctx,effect(owner,"shillelagh"))
    const sacred=effect(owner,"channel-divinity-sacred-weapon")
    if (sacred?.weaponId===id) detach(ctx,sacred)
    const flame=bladeLight(owner,id)
    if (flame) detach(ctx,flame)
    const actions=owner.actions.filter(a=>a.sourceId===id && !a.srd?.follow)
    owner.actions=owner.actions.filter(a=>a.sourceId!==id || a.srd?.follow)
    ;(owner.srdDropped ??= new Set()).add(id)
    if (owner.srd.powerGear) syncPower(owner)
    const attack=owner.srd.unarmedAttacks && actions.find(a=>a.type==="attack")
    if (attack && !owner.actions.some(handAttack)) {
        const strike=unarmedStrike(owner,owner.srd.unarmedAttacks)
        owner.actions.push(new attack.constructor({...strike,srd:{unarmedFallback:true}}))
    }
    const prior=owner.srdDustGear?.get(id)
    if (prior) {
        delete prior.srdDust.dustCarrier
        owner.srdDustGear.delete(id)
        if (!owner.srdDustGear.size) delete owner.srdDustGear
    }
    const object=Object.assign(prior??{},item,{id:"dropped:"+owner.id+":"+id,ownerId:owner.id,actions,
        position:{...landing.position},size:{width:1,height:1}})
    if (!reserve) {
        ;(state.srdObjects ??= []).push(object)
        transferLight(ctx,owner,object,object)
        ctx.sim.emit(state,"dropItem",owner,{itemId:id,name:item.name})
    }
    refreshHands(owner)
    if (owner.srd.hammer) syncHammer(state,owner)
    return object
}

export function dropHeld(ctx,target) {
    for (const object of target.srd?.heldObjects ?? []) if (!object.reserve) dropObject(ctx,target,object)
    if (target.srdHold) releaseGrips(ctx,target)
}

export function recoverObject(ctx) {
    const {actor,state,sim}=ctx
    if (!actor.srdDropped?.size || !canInteract(actor,state) || !active(ctx,actor) || actor.srd?.handsFull || actor.srdHold ||
        actor.srdEffects?.some(e=>e.directive || e.original?.actions)) return
    const index=state.srdObjects?.findIndex(o=>o.ownerId===actor.id && !o.srdBanished && !o.srdFloating && !o.heated &&
        nearby(ctx,actor,o,5) && canSee(ctx,actor,o)) ?? -1
    if (index<0) return
    const [item]=state.srdObjects.splice(index,1)
    useInteraction(actor,state)
    transferLight(ctx,item,actor,item)
    if (item.srdDust) {
        // Keep the original effect target while the loose item is held.
        ;(actor.srdDustGear??=new Map()).set(item.sourceId,item)
        item.srdDust.dustCarrier=actor
    }
    actor.srdDropped.delete(item.sourceId)
    if (actor.srd.powerGear) syncPower(actor)
    if (item.thrownPool) actor.pools[item.thrownPool]=(actor.pools[item.thrownPool] ?? 0)+1
    if (item.actions.some(handAttack)) actor.actions=actor.actions.filter(a=>!a.srd?.unarmedFallback)
    actor.actions.push(...item.actions)
    if (actor.srd.hammer) syncHammer(state,actor)
    refreshHands(actor)
    sim.emit(state,"pickUpItem",actor,{itemId:item.sourceId,name:item.name})
}

export function heatMetal(ctx,target) {
    const {actor,slot,state}=ctx
    const link=effect(actor,"heat-metal")
    if (!link) return
    link.anchor=target
    link.heated ??= heatTarget(target)
    link.lastTurn=state.srdTurn ?? 0
    link.lastRound=state.round
    const item=link.heated
    const before=target.currentHP+target.tempHP
    if (!item || !damage(ctx,target,spellAmount(ctx,slot+"d8","fire",target),"fire") ||
        target.currentHP+target.tempHP>=before || target.dead) return
    if (item.sourceId && !save(ctx,target,"con")) {
        const dropped=dropObject(ctx,target,item)
        if (dropped && !link.removed) {
            link.heated=dropped
            dropped.heated=dropped.dropped=true
            link.onDetach=()=>{delete dropped.heated}
        }
        return
    }
    // This penalty lasts until the caster's next turn, independently of concentration.
    attach(ctx,target,{key:"hot-metal",remaining:1,concentrationId:null})
}
