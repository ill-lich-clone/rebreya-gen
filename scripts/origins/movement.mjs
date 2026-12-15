import {active,attach,canSee,damage,detach,effect,has,nearby,save} from "../srd/core.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {allied,control,difficulty,hostile} from "./active-common.mjs"
import {charged,expend,originRule,originAmount} from "./rules.mjs"

const resistance=["acid","bludgeoning","cold","fire","force","lightning","necrotic","piercing","poison","psychic","radiant","slashing","thunder"]
const transfer={
    data(actor,r){
        const jump=r.key==="rabbit-hop"
        const name=jump?"Кроличий прыжок":r.effect==="star"?"Звёздный шаг":
            r.effect==="raven"?"Благословение Королевы воронов":"Фейский шаг"
        return {name,tags:["misty-step"],actionSlot:"bonus",range:jump?5*actor.proficiencyBonus:r.range}
    }
}
const holding=t=>effect(t,"grapple")
const help={
    data(actor,r){if(r.help)return {name:"Дикий и свободный",actionSlot:"bonus",range:5}},
    targets(ctx,ignore){return allied(ctx,ignore).filter(t=>t!==ctx.actor && holding(t))},
    score:()=>8,
    run(ctx,[t]){detach(ctx,holding(t))}
}
export const movementPowers={teleport:transfer,"rabbit-hop":transfer,escape:help}
export const isOriginTransfer=a=>a?.srd?.originKey==="teleport" || a?.srd?.originKey==="rabbit-hop" || a?.srd?.originKey==="element-burst" && a.srd.originVariant==="jet"

export function canTransfer(ctx,point,speed){
    const {actor,action,sim,state}=ctx
    const world=state.world
    const jump=action.srd.originKey==="rabbit-hop"
    const boosted=jump && effect(actor,"jump")
    const destination={position:point,size:actor.size}
    const distance=sim.distance(state,actor,destination)
    if(distance>action.range*(boosted?3:1) || distance<=0 || point.levelId!==actor.position.levelId)return false
    if(world && !world.canPlace(actor,point,state.combatants))return false
    if(action.srd.originVariant==="jet")return !actor.flying && (!world || !!world.forcedMovement(actor,state.combatants)(point))
    if(jump)return speed>0 && (!world || !!world.forcedMovement(actor,state.combatants)(point))
    return (!world || world.canSee(actor,destination)) && !has(actor,"blinded")
}
export function transferEffect(ctx,before){
    const {actor,state,action}=ctx
    if(actor.level<3 || action.srd.originKey!=="teleport")return
    const r=originRule(actor,"teleport")
    if(r.effect==="winter" && before){
        const t=state.combatants.find(t=>hostile(ctx,t,5) && !has(t,"frightened"))
        if(t && !save(ctx,t,"wis",difficulty(actor,r)))control(ctx,t,"frightened",{expireEnd:true})
    }
    if(before)return
    if(r.effect==="raven")attach(ctx,actor,{key:"raven-step",remaining:1,activeEffect:{resistances:resistance}})
    if(r.effect==="summer")for(const t of state.combatants){
        if(hostile(ctx,t,5))damage(ctx,t,Math.max(1,originAmount(actor,r.damage,r)),"fire")
    }
    if(r.effect==="autumn"){
        let n=0
        for(const t of state.combatants){
            if(!hostile(ctx,t,10) || has(t,"charmed"))continue
            if(!save(ctx,t,"wis",difficulty(actor,r)))control(ctx,t,"charmed",{remaining:10,key:"autumn-step"})
            if(++n===2)break
        }
    }
}

export function freeOfGrip(ctx){
    const {actor}=ctx
    const r=originRule(actor,"escape")
    if(!r || !active(ctx,actor) || (actor.movementSpent??0)+r.cost>actor.speed+(actor.movementBonusFeet??0))return
    const link=holding(actor)
    if(!link)return
    detach(ctx,link)
    actor.movementSpent=(actor.movementSpent??0)+r.cost
    actor.actionUses["Дикий и свободный"]=(actor.actionUses["Дикий и свободный"]??0)+1
}
export function canBurst(actor){
    return !!actor.srd?.origins && (!!originRule(actor,"feline-agility") && !actor.agilityUsed ||
        !actor.bonusSpent && (actor.srd.origins.rules.charger || charged(actor,originRule(actor,"adrenaline"))))
}
export function feline(actor){
    if(actor.agilityUsed || !originRule(actor,"feline-agility"))return false
    actor.agilityUsed=actor.agilityThisTurn=true
    actor.actionUses["Кошачье проворство"]=(actor.actionUses["Кошачье проворство"]??0)+1
    return true
}
export function adrenaline(actor){
    if(actor.bonusSpent || !expend(actor,originRule(actor,"adrenaline")))return false
    offerTemporaryHP(actor,actor.proficiencyBonus)
    actor.actionUses["Выброс адреналина"]=(actor.actionUses["Выброс адреналина"]??0)+1
    return true
}
export function movementBoundary(ctx,phase){
    if(phase!=="move" && ctx.actor.acrobatStride)delete ctx.actor.acrobatStride
    const {actor}=ctx
    if(phase==="start"){
        actor.originDashed=actor.originCharger=false
        actor.originTravel=0
        actor.agilityThisTurn=false
        freeOfGrip(ctx)
    }else if(phase==="end" && actor.agilityUsed && !actor.agilityThisTurn && !(actor.originTravel>0) && !actor.originDashed)
        actor.agilityUsed=false
    else if(phase==="move" && ctx.state.turn?.actor===actor && ctx.movedFeet>0)actor.originTravel=(actor.originTravel||0)+ctx.movedFeet
}

// A Rebreya rank is distinct from level, CR and physical size.
export function pursuit(state,actor,target){
    const power=originRule(actor,"pursue-rank")
    const own=actor.srd?.rank,other=target?.srd?.rank
    return power && state.turn?.actor===actor && Number.isSafeInteger(own) &&
        Number.isSafeInteger(other) && other>own ? power.distance : 0
}
export function terrainSpeed(actor,world,position){
    const rule=originRule(actor,"terrain-speed")
    return rule && !actor.flying && actor.movement?.walk && world?.terrainAt?.(actor,rule.terrain,position) ? rule.bonus : 0
}
