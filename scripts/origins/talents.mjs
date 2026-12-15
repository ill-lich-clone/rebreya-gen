import {attach,applyCondition,canSee,detach,has,mod,save} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {nearest,forcedStrikes} from "../srd/cursed-weapons.mjs"
import {allied,difficulty,enemies,maxStrikes,self} from "./active-common.mjs"
import {pureDamage} from "./aid.mjs"

const slots=(r,a)=>maxStrikes(a)>1?["bonus","attack"]:["bonus"]
function exchange(ctx){
    if(ctx.action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
}
const offering={
    variants:slots,
    data:(a,r,v)=>({name:"Жертва жизни",actionSlot:v==="bonus"?v:"action"}),
    allowed:({actor:a})=>!a.bloodGift && a.currentHP>a.level,
    targets:self,
    score:({actor:a})=>a.currentHP>a.level*2 && a.actions.some(s=>s.type==="attack" ||
        s.saveDC && ["str","dex","con"].includes(s.saveAbility))?a.level:0,
    run(ctx){
        const a=ctx.actor
        pureDamage(ctx,a,a.level,"necrotic")
        if(a.currentHP>0)a.bloodGift=attach(ctx,a,{key:"origin-blood-gift",remaining:600,onDetach:()=>{delete a.bloodGift}})
        exchange(ctx)
    }
}
export function giftSave(ctx,t,ability,margin){
    const {actor,roller}=ctx
    if(!actor.bloodGift || actor.team===t.team || !["str","dex","con"].includes(ability) || margin<0 || margin>=4)return 0
    detach(ctx,actor.bloodGift)
    return roller.die(4)
}
export function giftAttack(ctx,margin){
    if(margin>=0 || margin< -6)return 0
    detach(ctx,ctx.actor.bloodGift)
    return ctx.roller.die(6)
}
const performance={
    variants:(r,a)=>slots(r,a).flatMap(v=>["ally-"+v,"enemy-"+v]),
    data:(a,r,v)=>({name:"Выступление · "+(v.startsWith("ally")?"поддержка":"помеха"),
        actionSlot:v.endsWith("bonus")?"bonus":"action",range:60}),
    targets(ctx,ignore){
        const other=ctx.action.srd.originVariant.startsWith("enemy")
        return (other?enemies:allied)(ctx,ignore).filter(t=>t!==ctx.actor && !t.showDie && t.currentHP>0 && canSee(ctx,t,ctx.actor))
    },
    allowed:({actor,state})=>actor.lastPerformance!==(state.srdTurn??0) && !(actor.badShows>=2),
    score:({action})=>action.actionSlot==="bonus"?4:2,
    run(ctx,[t]){
        const {actor:a,state}=ctx
        const ok=check(ctx,a,"cha",20,{skill:"per"})>=20
        a.badShows=ok?0:(a.badShows??0)+1
        a.lastPerformance=state.srdTurn??0
        t.showDie=attach(ctx,t,{key:"origin-performance",remaining:10,sides:ok?5:3,sign:t.team===a.team?1:-1,
            onDetach(){delete t.showDie}})
        exchange(ctx)
    }
}
export function useShow(ctx,a){
    const e=a.showDie
    if(!e || !ctx.roller)return 0
    detach(ctx,e)
    return e.sign*ctx.roller.die(e.sides)
}

const hatred={
    data:()=>({name:"Живая ненависть",range:60}),
    targets:enemies,
    score:({actor},[t])=>t.currentHP>=30?5+actor.proficiencyBonus:0,
    run(ctx,[t]){
        const {actor:a}=ctx
        const e=a.originHatred=attach(ctx,a,{key:"origin-hatred",remaining:10,foe:t,
            onDetach(){t.hatedBy?.delete(e);delete a.originHatred}})
        ;(t.hatedBy??=new Set()).add(e)
    }
}
export function hatredDrop(ctx){
    const t=ctx.actor
    for(const e of t.hatedBy){
        t.hatedBy.delete(e)
        if(!e.actor.currentHP || e.actor.dead)continue
        const a=e.actor
        if(!save({...ctx,actor:a,action:e.action},a,"con",18-mod(a,"wis")))e.rage=true
        else detach(ctx,e)
    }
}
export function hatredTurn(ctx){
    const {actor:a,state,sim}=ctx
    const t=nearest(ctx)
    if(!t)return false
    const weapons=a.actions.filter(w=>w.type==="attack" && w.actionSlot==="action" && !w.tags.includes("spell") &&
        !w.components.length && sim.isActionAvailable(w,state.options,a))
    const w=weapons.find(w=>sim.canTarget(state,a,t,w))??weapons.find(w=>w.tags.includes("melee"))??weapons[0]
    if(!w)return false
    forcedStrikes(ctx,w,w,a.originHatred.action.name,t)
    return true
}
const pressure={
    data:(a,r)=>({name:"Телекинетический напор",range:60,saveDC:difficulty(a,r),saveAbility:"str",targetCount:10}),
    targets:(ctx,ignore)=>enemies(ctx,ignore).filter(t=>!t.conditionImmunities.includes("prone")).slice(0,10),
    allowed:({actor:a})=>!a.srdRaging && !a.concentration,
    score:(ctx,targets)=>targets.reduce((sum,t)=>sum+(has(t,"prone")?1:t.flying?18:8),0),
    run(ctx,targets){
        const {actor:a,state,action}=ctx
        for(const t of targets){
            const held=!save(ctx,t,"str")
            if(!has(t,"prone") && !applyCondition(ctx,t,"prone"))continue
            if(!held || !ctx.sim.canAct(a))continue
            if(!ctx.concentrationId){
                ctx.concentrationId="mind-"+a.id+"-"+(state.srdSerial=(state.srdSerial??0)+1)
                a.concentration={id:ctx.concentrationId,actionName:action.name}
            }
            if(a.concentration?.id!==ctx.concentrationId)break
            attach(ctx,t,{key:"mind-pressure",remaining:10,repeatSave:"str"})
        }
    }
}
export const talents={"life-offering":offering,perform:performance,"faith-defense":hatred,telekinesis:pressure}
