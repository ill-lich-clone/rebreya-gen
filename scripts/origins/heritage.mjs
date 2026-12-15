import {active,attach,canReact,canSee,damage,effect,has,heal,healableHP,nearby,save,takeReaction} from "../srd/core.mjs"
import {charged,expend,originRule} from "./rules.mjs"
import {control,self} from "./active-common.mjs"

export function ninthLife(ctx,t){
    const r=originRule(t,"nine-lives")
    if(!charged(t,r) || !ctx.roller)return false
    const action={id:r.owner,name:"Девять жизней",tags:["feature"],saveDC:15-t.proficiencyBonus}
    if(!save({...ctx,actor:t,action},t,"con") || !expend(t,r))return false
    t.currentHP=1
    return true
}
export function secondChance(ctx,t){
    const r=originRule(t,"second-chance")
    return charged(t,r) && active(ctx,t) && canReact(t) && canSee(ctx,t,ctx.actor) &&
        takeReaction(t) && expend(t,r)
}
export function luckOnOne(ctx,t,mode){
    if(t.luckLent!=null)mode.rerollOne=false
    const {state}=ctx
    if(!state?.combatants || mode.rerollOne || !ctx.sim)return mode
    if(state.luckCount!==state.combatants.length){
        state.luckCount=state.combatants.length
        state.luckProviders=state.combatants.filter(a=>originRule(a,"bountiful-luck"))
    }
    if(state.luckProviders.length)mode.lendLuck=()=>{
        for(const ally of state.luckProviders){
            if(ally===t || ally.team!==t.team || !canReact(ally) || !active(ctx,ally) || !nearby(ctx,t,ally,30) ||
                !canSee(ctx,ally,t) || !takeReaction(ally))continue
            ally.luckLent=state.srdTurn??0
            ctx.sim.log(state,ally.name+" — Бездонная удача, переброс для "+t.name)
            return true
        }
        return false
    }
    return mode
}
export function fade(ctx,t){
    const r=originRule(t,"fade-away")
    if(!charged(t,r) || !active(ctx,t) || has(t,"invisible") || t.invisible || !takeReaction(t) || !expend(t,r))return
    const action={id:r.owner,name:"Исчезновение",tags:["feature"],srd:{originKey:r.key,magical:true}}
    control({...ctx,actor:t,action},t,"invisible",{key:"hidden-step",expireEnd:true})
}

const regeneration={
    data:()=>({name:"Сущность рептилии",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor})=>!effect(actor,"lizard-spirit"),
    score:({actor})=>Math.min(healableHP(actor),12),
    run(ctx,ts,r){attach(ctx,ctx.actor,{key:"lizard-spirit",remaining:10,regen:r})}
}
function gripped(a){
    const bodies=new Set()
    for(const hold of [a.srdHold,a.srdSecondHold])if(hold?.target)bodies.add(hold.target)
    for(const e of a.srdEffects??[])if(e.key==="grapple" || e.condition==="grappled")bodies.add(e.actor)
    bodies.delete(a)
    return [...bodies].filter(t=>t && !t.dead && t.currentHP>0)
}
const barbs={
    variants:()=>["bonus","exchange"],
    data:(a,r,v)=>({name:"Шипастая шкура",actionSlot:v==="bonus"?"bonus":"action"}),
    targets:self,
    allowed:({actor})=>!actor.originBarbs,
    score:({actor,action})=>gripped(actor).length && (action.actionSlot==="bonus" || actor.bonusSpent)?7:0,
    run(ctx){
        ctx.actor.originBarbs=ctx.action
        if(ctx.action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
    }
}
export const heritagePowers={barbs,"reptile-regeneration":regeneration}
export function heritageTurn(ctx){
    const {actor,roller}=ctx
    const regen=effect(actor,"lizard-spirit")?.regen
    if(regen && actor.currentHP>0 && healableHP(actor))heal(ctx,actor,roller.roll(regen.formula)+actor.proficiencyBonus)
    const action=actor.originBarbs
    if(action){
        const r=originRule(actor,"barbs")
        if(r)for(const t of gripped(actor))damage({...ctx,action},t,roller.roll(r.formula),r.damage)
    }
}
