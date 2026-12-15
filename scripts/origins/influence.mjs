import {resistsCondition} from "./fear.mjs"
import {attach,canHear,canSee,canSpeakCommand,detach,effect,has,nearby,protectedFromControl,push,save} from "../srd/core.mjs"
import {understands} from "../srd/monster-support.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {originRule,expend} from "./rules.mjs"
import {allied,control,difficulty,enemies,hostile,self} from "./active-common.mjs"

const fear={
    variants:r=>r.reb?["bonus","attack"]:[""],
    resource:(a,r)=>r.key==="dragon-fear"?originRule(a,"breath")?.resource:r.resource,
    data(a,r,v){
        const dragon=r.key==="dragon-fear"
        if(dragon && !originRule(a,"breath")?.resource)return
        const attack=dragon || v==="attack"
        return {name:dragon?"Драконий страх":"Устрашающий рёв",actionSlot:attack?"action":"bonus",
            range:dragon?30:r.reb?a.proficiencyBonus*5:r.range,saveAbility:"wis",saveDC:dragon?12+a.proficiencyBonus:difficulty(a,r),
            srd:{control:"frightened"}}
    },
    allowed({actor,state},r){return !actor.srdSilenced && (!r.reb || actor.roaredOn!==(state.srdTurn??0))},
    targets(ctx,ignore,r){
        const {actor,state,action}=ctx
        return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false && !t.dead && t.currentHP>0 &&
            !has(t,"frightened") && !resistsCondition(actor,t,"frightened") && !protectedFromControl(ctx,t,"frightened") &&
            canHear(ctx,t,actor,ignore?Infinity:action.range) && (r.key!=="dragon-fear" || canSee(ctx,t,actor)))
    },
    score:({action},ts)=>ts.length*(action.actionSlot==="bonus"?6:4),
    run(ctx,targets,r){
        const {state,actor,action}=ctx
        if(r.reb)actor.roaredOn=state.srdTurn??0
        for(const t of targets){
            if(save(ctx,t,"wis")){
                if(r.reb)attach(ctx,t,{key:"roar-speed",speedChange:-10,remaining:1,expireEnd:true})
            }else control(ctx,t,"frightened",r.key==="dragon-fear"?{remaining:10}:{expireEnd:true})
        }
        if(action.actionSlot==="action")ctx.sim.finishAttackAction(ctx,targets[0])
    }
}

const distract={
    data(a,r){
        const cry=r.key==="draconic-cry"
        return {name:cry?"Рёв дракона":"Склонись, съёжься и умоляй",range:r.range,actionSlot:cry?"bonus":"action"}
    },
    targets(ctx,ignore,r){
        if(ctx.state.options.useAdvantage===false)return []
        const {actor,state}=ctx
        const cry=r.key==="draconic-cry"
        if(!cry && !state.combatants.some(t=>t!==actor && t.team===actor.team && !t.dead && t.currentHP>0 && t.engaged!==false))return []
        return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false && t.currentHP>0 &&
            !t.dead && !effect(t,"origin-"+r.key) && (cry?canHear(ctx,t,actor,ignore?Infinity:r.range):
                (ignore || nearby(ctx,t,actor,r.range)) && canSee(ctx,t,actor)))
    },
    score:(ctx,targets)=>targets.length*5,
    run(ctx,targets,r){
        for(const t of targets)attach(ctx,t,{key:"origin-"+r.key,remaining:1,expireEnd:true})
    }
}
const taunt={
    data:(a,r)=>({name:"Насмешка",actionSlot:"bonus",range:r.range,saveDC:difficulty(a,r),saveAbility:"wis"}),
    targets(ctx,ignore,r){
        if(!canSpeakCommand(ctx.actor) || ctx.state.options.useAdvantage===false)return []
        return enemies(ctx,ignore).filter(t=>!effect(t,"kender-taunt") && understands(ctx.actor,t) &&
            canHear(ctx,t,ctx.actor,ignore?Infinity:r.range))
    },
    score:ctx=>ctx.state.combatants.some(t=>t!==ctx.actor && t.team===ctx.actor.team && !t.dead)?5:0,
    run(ctx,[target]){
        if(!save(ctx,target,"wis"))attach(ctx,target,{key:"kender-taunt",remaining:1})
    }
}
const hidden={
    data:()=>({name:"Незримая поступь",actionSlot:"bonus",srd:{magical:true}}),
    targets:self,
    allowed:({actor})=>!has(actor,"invisible") && !actor.invisible,
    score:({actor,state})=>state.options.useAdvantage===false?0:actor.turnActionSpent?4:6,
    run(ctx){control(ctx,ctx.actor,"invisible",{key:"hidden-step"})}
}

const gift={
    variants:()=>["help","hospitality","passage","spite"],
    data(a,r,v){
        if((v==="help")!==(a.level<3))return
        const label={help:"Помощь",hospitality:"Радушие",passage:"Проход",spite:"Злость"}[v]
        return {name:"Дар фей · "+label,range:5,actionSlot:"bonus"}
    },
    targets(ctx,ignore){
        const t=enemies(ctx,ignore)[0]
        if(!t)return []
        // Help distracts an opponent within five feet of the helper.
        const ally=ctx.state.combatants.find(a=>a!==ctx.actor && a.team===ctx.actor.team && a.engaged!==false &&
            a.currentHP>0 && !a.dead && !a.srdIsolated && !effect(a,"fey-help"))
        return ally?[ally,t]:[]
    },
    score({actor,action},[ally]){
        const v=action.srd.originVariant
        return v==="hospitality"?actor.tempHP && ally.tempHP?2:9:v==="passage"?3:5
    },
    run(ctx,[ally,foe]){
        const {actor,action,roller}=ctx
        const variant=action.srd.originVariant
        attach(ctx,ally,{key:"fey-help",foe,remaining:1,spite:variant==="spite"})
        if(variant==="hospitality"){
            const temp=roller.die(6)+actor.proficiencyBonus
            offerTemporaryHP(actor,temp)
            offerTemporaryHP(ally,temp)
        }
        if(variant==="passage")for(const t of [actor,ally])attach(ctx,t,{key:"fey-passage",remaining:1,speedChange:10})
    }
}
const pushPower={
    data:()=>({name:"Телекинетический толчок",range:30,actionSlot:"bonus"}),
    targets:enemies,
    score(ctx,[t]){return nearby(ctx,ctx.actor,t,5) && ctx.sim.isRangedOrCaster(ctx.actor,ctx.state.options)?4:0},
    run(ctx,[t]){push(ctx,t,5)}
}
export const influence={
    "daunting-roar":fear,"dragon-fear":fear,grovel:distract,"draconic-cry":distract,taunt,
    "fey-gift":gift,"hidden-step":hidden,"telekinetic-push":pushPower
}
export function controlAttackMode(ctx,t,mode){
    const {actor}=ctx
    const help=effect(actor,"fey-help")
    const cry=effect(t,"origin-draconic-cry")
    const grovel=effect(t,"origin-grovel")
    const taunt=effect(actor,"kender-taunt")
    if(actor.readThoughts?.has(t) || cry && actor.team===cry.actor.team || grovel && grovel.actor!==actor && actor.team===grovel.actor.team ||
        help?.anyAttack || help?.foe===t)mode.advantage=true
    if(taunt && taunt.actor!==t || effect(actor,"fey-spite"))mode.disadvantage=true
}
export function breakHidden(ctx,actor){
    const invisible=effect(actor,"hidden-step")
    if(invisible)detach(ctx,invisible)
}
export function useControlAttack(ctx,t){
    const {actor}=ctx
    breakHidden(ctx,actor)
    const spite=effect(actor,"fey-spite")
    if(spite)detach(ctx,spite)
    const help=effect(actor,"fey-help")
    if(help?.anyAttack || help?.foe===t){
        if(help.spite)actor.pendingSpite=help
        detach(ctx,help)
    }
}
export function finishSpite(ctx,t,hit){
    const help=ctx.actor.pendingSpite
    if(!help)return
    delete ctx.actor.pendingSpite
    if(hit && help.foe===t)attach({...ctx,actor:help.actor,action:help.action},t,{key:"fey-spite",remaining:10})
}
export function removeFear(ctx,d){
    return (d.action?.conditionPayload?.id==="frightened" || d.action?.srd?.control==="frightened" ||
        ["fear","frightful-presence","intimidating-presence","phantasmal-killer","weird"].includes(d.action?.srd?.key) ||
        d.repeatCondition==="frightened") && expend(ctx.actor,originRule(ctx.actor,"overcome-fear"))
}
