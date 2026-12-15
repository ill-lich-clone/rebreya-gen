import {applyCondition,attach,damage,effect,heal,mod,nearby,save,sizeRank} from "../srd/core.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {dropObject} from "../srd/objects.mjs"
import {normalRangeFeet} from "../srd/weapon-skills.mjs"
import {coverBetween} from "../scene/interposition.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"

const live=t=>!t.dead && t.currentHP>0 && !t.hidden && !t.srdIsolated
function burst(ctx,target,critical,ward){
    const {actor:a,state,roller}=ctx
    const amount=ward??roller.roll("3d6")
    const group=state.combatants.filter(t=>live(t) && nearby(ctx,target,t,15))
    for(const t of group){
        if(ward!==undefined){
            if(t.team!==a.team || amount<=t.tempHP)continue
            const source=attach(ctx,t,{key:"ammo-guard",remaining:critical?600:10})
            offerTemporaryHP(t,amount,source)
        }else{
            const success=save(ctx,t,"dex",ctx.action.saveDC,{disadvantage:critical})
            damage(ctx,t,amount,"fire",success?.5:1)
        }
    }
}
function bounce(ctx,target,roll,critical,base){
    const {sim,state,actor:a,action,roundStats,roller}=ctx
    const reach=(normalRangeFeet(action) || action.range)/(critical?1:2)
    let t,min=Infinity
    for(const other of state.combatants){
        if(other===target || !live(other) || !nearby(ctx,target,other,reach))continue
        const d=sim.distance(state,target,other)
        if(d<min){min=d;t=other}
    }
    if(!t || !critical && roll<getArmorClass(t,coverBetween(state,target,t)))return
    const hit={...action,name:"Рикошет",tags:[...action.tags,"magicWeapon"]}
    const result=sim.finalizeRolledTypedDamage(state,t,base.map(b=>({...b,magical:true})),{action:hit})
    sim.applyDamage(state,a,t,hit,result.total,roundStats,{adjusted:true,roller,critical,parts:result.adjustedParts})
}

export function wildRound(ctx,target,critical){
    if(!critical && ctx.roller.die(20)!==1+Math.floor(mod(ctx.actor,"dex")/2))return
    const label="Волна дикой магии · исход определяет мастер"
    if(!ctx.state.warnings.includes(label))ctx.state.warnings.push(label)
    ctx.sim.emit(ctx.state,"origin",ctx.actor,{name:label,targetId:target.id})
}

export function payloadHit(input,t,part,roll,critical,rolled){
    const {actor:a,roller,state}=input
    const kind=input.payload
    const action={id:"origin-ammo-"+kind,name:input.action.name,tags:[],saveDC:8+a.proficiencyBonus+mod(a,"dex"),
        srd:{key:"ammo-"+kind}}
    const ctx={...input,action,saveOrigin:{position:t.position},concentrationId:null}
    if(kind==="wild")return wildRound(input,t,critical)
    if(kind==="burst")return burst(ctx,t,critical)
    if(kind==="guard")return burst(ctx,t,critical,rolled[0]?.amount??0)
    if(kind==="ricochet")return bounce(input,t,roll,critical,rolled.slice(0,part.damageParts.length))
    if(kind==="vampire"){
        const value=roller.roll(critical?"2d6":"1d6")
        if(a.currentHP>=a.maxHP)offerTemporaryHP(a,value)
        else if(a.currentHP>0)heal(ctx,a,value)
        return
    }
    if(kind==="smoke"){
        if(state.world)attach(ctx,a,{key:"ammo-smoke-"+(state.srdSerial??0),remaining:critical?10:1,
            expireEnd:!critical,zone:{kind:"fog",position:{...t.position},radius:15,feature:true}})
        return
    }
    if(!live(t))return
    if(kind==="frost" && sizeRank(t)<=4){
        const prior=effect(t,"ammo-frost")
        const speedChange=Math.min(critical?-15:-10,prior?.speedChange??0)
        attach(ctx,t,{key:"ammo-frost",speedChange,remaining:10})
    }
    if(kind==="blind" && !save(ctx,t,"con",action.saveDC,{disadvantage:critical}) && applyCondition(ctx,t,"blinded"))
        attach(ctx,t,{key:"ammo-blind",condition:"blinded",remaining:1,expireOnTarget:true})
    if(kind==="disarm"){
        const object=t.srd?.heldObjects?.find(o=>!o.reserve && !t.srdDropped?.has(o.sourceId))
        if(object && !save(ctx,t,"dex",action.saveDC,{disadvantage:critical,ignoreCover:true}))dropObject(ctx,t,object)
    }
}
