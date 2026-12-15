import {law,status} from "./law.mjs"
import {grow} from "./growth.mjs"
import {self} from "./active-common.mjs"
import {active,attach,canReact,canSee,heal,isWeapon,nearby,takeReaction,usePool} from "../srd/core.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {charged,expend,originRule} from "./rules.mjs"

export const oath=(a,stage="oath-channel")=>originRule(a,stage)&&originRule(a,"oath")?.name
const charisma=a=>Math.max(1,a.abilityMods.cha??0)
const canUse=(ctx,a)=>active(ctx,a) && canReact(a) && charged(a,originRule(a,"oath-channel"))
const use=(ctx,a,t,name)=>{
    if(!takeReaction(a)||!expend(a,originRule(a,"oath-channel")))return false
    ctx.sim.emit(ctx.state,"origin",a,{name,targetId:t.id})
    return true
}
export function holyShield(ctx,{target:t,cover,attackTotal}){
    const margin=attackTotal-getArmorClass(t,cover)
    if(margin<0)return false
    for(const a of ctx.state.holyGuards){
        if(t.team!==a.team || margin>=charisma(a) || !canUse(ctx,a) || !nearby(ctx,a,t,60))continue
        if(use(ctx,a,t,"Священный щит"))return true
    }
    return false
}
export function vengeance(a,state,t){
    const mark=a.oathEnemy
    return !!mark && mark.target===t && t.currentHP>0 && !t.dead && state.round<mark.until
}
export function challenge(ctx){
    const {state,sim,actor:t,roller,roundStats}=ctx
    if(t.team==="neutral")return
    for(const a of state.oathWatch){
        if(t.team===a.team || !canUse(ctx,a) || !canSee(ctx,a,t))continue
        if(oath(a)==="vengeance"){
            if(!nearby(ctx,a,t,30) || a.oathEnemy && vengeance(a,state,a.oathEnemy.target))continue
            if(use(ctx,a,t,"Путь мстящего"))a.oathEnemy={target:t,until:state.round+10}
        }else{
            const pair=sim.meleeStrike(state,a,t,null,true)
            if(!pair || !sim.consumeAttackReaction(a,pair.action,"Удар чести не стоит"))continue
            expend(a,originRule(a,"oath-channel"))
            sim.resolveAttackDamage(state,a,t,{...pair.action,oathRetort:true},roller,roundStats,pair.attack)
            if(!sim.canAct(t))return
        }
    }
}

export function sacredWeapon(ctx,part){
    const {state,actor,action}=ctx
    if(!originRule(actor,"oath-feature") || oath(actor,"oath-feature")!=="devotion" ||
        !isWeapon(action) || action.tags.includes("unarmed") || part.tags?.includes("rwak"))return 0
    const weapon=part.sourceId || action.sourceId || action.id
    if(!actor.faithWeapon && state.turn?.actor===actor && action.actionSlot==="action" && !part.opportunity){
        actor.faithWeapon={weapon,expires:state.round+100}
        ctx.sim.emit(state,"origin",actor,{name:"Оружие наделённое верой"})
    }
    const f=actor.faithWeapon
    return f?.weapon===weapon && state.round<f.expires?charisma(actor):0
}

const heroism={
    data:()=>({name:"Великое я",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor})=>!actor.originGrowth,
    score:({actor})=>actor.currentHP<actor.maxHP?10:6,
    run(ctx,ts,r){
        const a=ctx.actor
        const e=a.originGrowth=attach(ctx,a,{key:"origin-greatness",mode:"heroism",remaining:10,trait:r})
        grow(ctx,e,1)
    }
}
export function oathStart(ctx){
    const a=ctx.actor
    if(a.originGrowth?.mode==="heroism" && a.originGrowth.remaining>1 && a.currentHP>1)heal(ctx,a,charisma(a))
    if(a.oathCover)delete a.oathCover
}
const oathAction=a=>oath(a)==="law"?law:heroism
const route=method=>(ctx,...args)=>oathAction(ctx.actor)[method](ctx,...args)
export const oathPowers={"oath-channel":{
    variants:(r,a)=>oath(a)==="heroism"?["heroism"]:oath(a)==="law"?law.variants(r,a):[],
    data:(a,r,v)=>oathAction(a).data(a,r,v),
    targets:route("targets"),score:route("score"),allowed:route("allowed"),run:route("run")
},get "oath-feature"(){return status}}

export function exposeCover(ctx,t,cover){
    if(!ctx.state.oathArchers || (cover!==2 && cover!==5))return cover
    const {state,actor}=ctx
    const reduced=cover===2?0:2
    for(const a of state.oathArchers)if(a.oathCover===t && !a.dead)return reduced
    for(const a of state.oathArchers){
        if(a.team!==actor.team || a.team===t.team || !active(ctx,a) || !charged(a,originRule(a,"oath-channel")) ||
            !canSee(ctx,a,t) || !nearby(ctx,a,t,Infinity))continue
        if(a===state.turn?.actor && !a.bonusSpent && !a.srdSlowed)a.bonusSpent=true
        else if(!takeReaction(a))continue
        if(!expend(a,originRule(a,"oath-channel")))continue
        a.oathCover=t
        ctx.sim.emit(state,"origin",a,{name:"Подготовка лесного солдата",targetId:t.id})
        return reduced
    }
    return cover
}

export function weavePayment(ctx,level){
    const {state,actor}=ctx
    for(const a of state.weavers){
        if(a.team!==actor.team || !active(ctx,a) || !nearby(ctx,a,actor,30))continue
        const r=originRule(a,"lay-on-hands")
        if(!r?.resource || !usePool(a,r.resource,level*10))continue
        ctx.sim.emit(state,"origin",a,{name:"Сила плетения",targetId:actor.id,level})
        return true
    }
    return false
}
