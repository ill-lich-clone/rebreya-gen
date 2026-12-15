import {active,attach,canHear,canSee,canSpeakCommand,has,kind,mod,protectedFromControl,save} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {originRule} from "./rules.mjs"
import {resistsCondition} from "./fear.mjs"
import {chooseFirst,control,difficulty,enemies} from "./active-common.mjs"

const susceptible=(ctx,t)=>!has(t,"frightened") && !resistsCondition(ctx.actor,t,"frightened") &&
    !protectedFromControl(ctx,t,"frightened")

const scare={
    data:()=>({name:"Пугающий",range:30,srd:{control:"frightened",fearValue:2}}),
    targets(ctx,ignore){
        const {actor}=ctx,extended=originRule(actor,"mass-threat")
        const t=enemies(ctx,ignore).find(t=>(kind(t)==="humanoid" || extended && t.srd?.intelligence>2) &&
            susceptible(ctx,t) && (canSee(ctx,t,actor) || canHear(ctx,t,actor,ignore?Infinity:30)))
        return t?[t]:[]
    },
    score:({actor})=>4+Math.max(0,mod(actor,"str"),mod(actor,"cha")),
    run(ctx,[t]){
        const dc=10+mod(t,"wis")
        if(check(ctx,ctx.actor,"cha",dc,{skill:"itm",opponent:t})>=dc)
            control(ctx,t,"frightened",{expireOnTarget:true})
        ctx.sim.finishAttackAction(ctx,t)
    }
}
const roar={
    data:(a,r)=>({name:"Устрашающий рык",range:30,saveAbility:"wis",saveDC:difficulty(a,r),
        srd:{control:"frightened"}}),
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        const {actor,state}=ctx
        const ts=state.combatants.filter(t=>t!==actor && !t.dead && !t.srdIsolated && t.currentHP>0 &&
            t.engaged!==false && susceptible(ctx,t) && canHear(ctx,t,actor,ignore?Infinity:30))
        return ts.some(t=>t.team!==actor.team && t.team!=="neutral")?ts:[]
    },
    score:({actor},ts)=>ts.reduce((s,t)=>s+(t.team===actor.team || t.team==="neutral"?-9:8),0),
    run(ctx,ts){
        const {action}=ctx
        for(const t of ts){
            const fearValue=save(ctx,t,"wis")?1:3
            control({...ctx,action:{...action,srd:{...action.srd,fearValue}}},t,"frightened",{expireOnTarget:true})
        }
    }
}
const shout={
    variants:()=>["strong","weak"],
    data(a,r,v){
        const weak=v==="weak"
        return {name:weak?"Слабый возглас":"Возглас в душу",actionSlot:weak?"bonus":"action",
            range:weak?5:30,saveDC:difficulty(a,r),saveAbility:"con",...(!weak && {
                isAoE:true,areaSize:30,aoeAngle:90,areaOrigin:"source",aoeShape:"cone",targetCount:20})}
    },
    allowed:roar.allowed,
    targets(ctx,ignore){
        const {actor,state,action}=ctx
        const ts=action.actionSlot==="action"?chooseFirst(ctx,ignore):state.combatants
        const heard=ts.filter(t=>t!==actor && t.engaged!==false && !t.srdIsolated && !t.dead && t.currentHP>0 &&
            canHear(ctx,t,actor,ignore?Infinity:action.range))
        return heard.some(t=>t.team!==actor.team && t.team!=="neutral")?heard:[]
    },
    score:({actor},ts)=>ts.reduce((s,t)=>s+(t.team===actor.team || t.team==="neutral"?-6:4),0),
    run(ctx,ts){
        const {sim,action}=ctx,weak=action.actionSlot==="bonus",feet=weak?5:10
        for(const t of ts){
            if(save(ctx,t,"con"))continue
            if(active(ctx,t) && sim.reactionRetreat(ctx,t,feet)>=feet)continue
            if(!weak && !t.dead && !t.originDazed)
                t.originDazed=attach(ctx,t,{key:"voice-daze",remaining:1,expireOnTarget:true,onDetach(){delete t.originDazed}})
        }
    }
}
export const intimidation={"strength-intimidation":scare,"mass-threat":roar,"push-voice":shout}
