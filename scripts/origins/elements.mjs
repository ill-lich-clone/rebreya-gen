import {active,attach,effect,isWeapon} from "../srd/core.mjs"
import {expend,originRule} from "./rules.mjs"

const source=key=>({name:key,id:"origin-"+key,tags:[],srd:{key:"origin-"+key}})
export function defensiveLayer(ctx){
    const {actor}=ctx
    const r=originRule(actor,"stone-guard")
    if(!r || !active(ctx,actor) || actor.movementSpent>0 || actor.originTravel>0 || !actor.speed ||
        actor.srd.carriesShield || effect(actor,"stone-guard"))return
    const action=source(r.key)
    actor.movementSpent=actor.speed+(actor.movementBonusFeet??0)
    attach({...ctx,action},actor,{key:r.key,remaining:1,activeEffect:{acBonus:r.ac}})
    actor.actionUses["Каменная защита"]=(actor.actionUses["Каменная защита"]??0)+1
}
export function hinder(ctx,t){
    const {actor}=ctx
    const r=originRule(actor,"hinder")
    if(!r || t.dead || t.team===actor.team || effect(t,r.key)?.actor===actor)return
    attach({...ctx,action:source(r.key)},t,{key:r.key,remaining:1,speedChange:-r.distance})
}
export function kindle(ctx,part){
    const {actor,action,state}=ctx
    const r=originRule(actor,"flame-trail")
    if(!r || action.actionSlot!=="action" || !isWeapon(action) || part.opportunity ||
        state.turn?.actor!==actor || effect(actor,r.key) || !expend(actor,r))return
    attach({...ctx,action:source(r.key)},actor,{key:r.key,remaining:10,bonus:actor.proficiencyBonus})
}
