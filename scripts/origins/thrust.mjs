import {isWeapon} from "../srd/core.mjs"
import {weaponMinimum} from "./precision.mjs"
import {equipmentDamageRoll} from "../srd/equipment.mjs"

export function startThrust(ctx,t,part){
    const {actor,state,action}=ctx
    if(state.turn?.actor!==actor)return 0
    const count=state.turn.thrusts??0
    const ongoing=count?-2:0
    if(count>=(actor.level>=11?2:1) || actor.srdSlowed || actor.dualStance==="attack" || part.opportunity ||
        action.actionSlot!=="action" || !isWeapon(action) || action.tags.some(k=>k==="twoHanded" ||
            k==="unarmed" || k==="spell" || k==="loading") || action.srd?.specialThrow)return ongoing
    const dice=/\b\d*d\d+\b/i.exec(part.damageParts?.[0]?.formula)?.[0]
    if(!dice)return ongoing
    if(action.srd?.ammunition && !ctx.sim.payProjectile({...ctx},t))return ongoing
    state.turn.thrusts=count+1
    ctx.thrust={dice}
    return -2
}
export function rollThrust(ctx,mode,first){
    const thrust=ctx.thrust
    const roll=ctx.roller.d20Result(mode)
    thrust.first=first
    thrust.extra=roll.value
    thrust.better=roll.value>first
    return roll
}

// A critical on either roll doubles the shared riders. The two base rolls
// retain their own critical status and the extra die has no flat modifier.
export function thrustDamage(ctx,value,bonus,threshold,armor,critical,forced,firstPart,maximize){
    const {actor,roller,action,thrust}=ctx
    const main=thrust.better?thrust.first:value
    const extra=thrust.better?value:thrust.extra
    const hit=n=>n>=threshold || n!==1 && n+bonus>=armor
    let normal=hit(main),follow=hit(extra)
    if(!normal && !follow){
        normal=!thrust.better
        follow=thrust.better
    }
    const floor=weaponMinimum(actor,action)
    const base=firstPart || (!floor && action.tags.includes("rerollWeaponDice")?
        (formula,crit)=>equipmentDamageRoll(roller,formula,crit):
        (formula,crit)=>roller.roll(formula,{critical:crit,minimum:floor}))
    const roll=(formula,n)=>{
        const crit=critical && (forced || n>=threshold)
        return maximize?maximize(formula):base(formula,crit)
    }
    return formula=>(normal?roll(formula,main):0)+(follow?roll(thrust.dice,extra):0)
}
