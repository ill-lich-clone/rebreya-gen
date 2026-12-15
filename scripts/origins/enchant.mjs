import {attach,damage,detach,effect,isWeapon,save} from "../srd/core.mjs"
import {enchantable,enchantment} from "../srd/enchantments.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"

export function castEnchant(ctx,target){
    const {actor,slot,key}=ctx
    if(key==="blade-ward")attach(ctx,actor,{expireEnd:true})
    else if(key==="armor-of-agathys"){
        const power=5*slot
        const entry=attach(ctx,actor,{power})
        if(!offerTemporaryHP(actor,power,entry))detach(ctx,entry)
    }else if(key==="elemental-weapon"){
        const weapon=enchantable(target,key)
        if(!weapon)return
        const types=["acid","cold","fire","lightning","thunder"]
        const foes=ctx.state.combatants.filter(t=>t.team!==actor.team && t.engaged!==false && t.currentHP>0)
        const worth=type=>foes.reduce((n,t)=>n+(t.immunities?.includes(type)?-2:t.resistances?.includes(type)?-1:t.vulnerabilities?.includes(type)?1:0),0)
        const elemental=types.reduce((b,t)=>worth(t)>worth(b)?t:b)
        attach(ctx,target,{weaponId:weapon.sourceId||weapon.id,bonus:slot>=7?3:slot>=5?2:1,elemental})
    }else if(key==="searing-smite" || key==="branding-smite")attach(ctx,actor,{primed:true})
}

export function enchantHit(ctx,details,ranged,add){
    const {actor,state}=ctx,{action,target}=details
    if(!isWeapon(action))return
    const elemental=enchantment(actor,action,"elemental-weapon")
    if(elemental){
        add(elemental.bonus+"d4",elemental.elemental)
        details.magical=true
    }
    const e=effect(actor,"branding-smite") || !ranged && effect(actor,"searing-smite")
    if(!e?.primed)return
    const brand=e.key==="branding-smite"
    add(e.level+"d6",brand?"radiant":"fire")
    e.primed=false
    const impact={...ctx,key:e.key,slot:e.level,action:e.action,concentrationId:e.concentrationId}
    const item=attach(impact,target,{key:e.key+"-impact",remaining:e.remaining,
        ...brand && {anchor:target,follows:true,zone:{kind:"light",position:{...target.position},radius:5,dimRadius:5,dimOnly:true},
            onDetach:()=>{delete target.originBranded;state.visibilityDirty=true}}})
    if(brand && !item.removed){
        target.originBranded=true
        state.visibilityDirty=true
    }
    // The ongoing effect now owns concentration. Moving it must not end the spell.
    detach(ctx,e)
}
export function sear(ctx){
    const {actor,roller}=ctx
    const e=effect(actor,"searing-smite-impact")
    if(!e || !roller || actor.dead)return
    const next={...ctx,actor:e.actor,action:e.action}
    if(ctx.state.world?.waterAt?.(actor)?.full || save(next,actor,"con"))detach(ctx,e)
    else damage(next,actor,roller.die(6),"fire")
}
export function frostArmor(t){
    if(!t.temporaryHPSource || !t.tempHP)return
    const e=effect(t,"armor-of-agathys")
    if(e?.id===t.temporaryHPSource)return e
}
export function frostReturn(ctx,target,e){
    damage({...ctx,actor:target,action:e.action},ctx.actor,e.power,"cold")
    if(!target.tempHP || target.temporaryHPSource!==e.id)detach(ctx,e)
}
