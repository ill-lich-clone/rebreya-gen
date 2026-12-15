import {check} from "../srd/checks.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {active,canHear,canReact,canSee,canSpeakCommand,heal,healableHP,mod,nearby,takeReaction} from "../srd/core.mjs"
import {understands} from "../srd/monster-support.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {charged,expend,originRule,originRules} from "./rules.mjs"
import {wounded} from "./active-common.mjs"

const command=(a,mode)=>originRules(a,"field-command").find(r=>r.mode===mode)
const eligible=(ctx,a,t)=>t.team===a.team && !t.hidden && !t.srdIsolated && active(ctx,t)
function speech(ctx){
    const {actor:a,sim,state}=ctx
    const r=originRule(a,"inspire-prep")
    const amount=a.level+mod(a,"cha")
    if(!charged(a,r) || amount<=0 || !canSpeakCommand(a))return
    const friends=state.combatants.filter(t=>eligible(ctx,a,t) && t.tempHP<amount && !t.srd?.monster?.swarm &&
        sim.distance(state,a,t)<=30 && understands(a,t) && (canSee(ctx,t,a) || canHear(ctx,t,a,30)))
        .sort((x,y)=>x.tempHP-y.tempHP || x.currentHP-y.currentHP).slice(0,6)
    if(!friends.length || !expend(a,r))return
    for(const t of friends)if(offerTemporaryHP(t,amount))
        sim.emit(state,"origin",a,{name:"Воодушевляющий лидер",targetId:t.id,amount})
}

function ambush(ctx,r){
    const {actor:a,sim,state}=ctx
    const ally=state.combatants.filter(t=>t!==a && eligible(ctx,a,t) && nearby(ctx,a,t,60) &&
        !t.commandInitiative).sort((x,y)=>y.initiative-x.initiative)[0]
    if((a.commandInitiative && !ally) || !expend(a,r))return
    for(const t of [a,ally])if(t && !t.commandInitiative){
        t.initiative+=a.proficiencyBonus
        t.commandInitiative=true
        sim.logSetup(state,t.name+" · Внезапная атака +"+a.proficiencyBonus)
    }
}

function designate(ctx){
    const {actor:a,sim,state}=ctx
    if(!canReact(a) || !canSpeakCommand(a) || !state.options.useAdvantage)return
    const target=state.combatants.filter(t=>t.team!==a.team && t.team!=="neutral" && !t.hidden && active(ctx,t) &&
        sim.distance(state,a,t)<=120 && canSee(ctx,a,t) && !a.openingTargets?.has(t.id))
        .sort((x,y)=>sim.distance(state,a,x)-sim.distance(state,a,y))[0]
    if(!target || !takeReaction(a))return
    for(const t of state.combatants){
        if(!eligible(ctx,a,t) || t!==a && !(canSee(ctx,t,a) || canHear(ctx,t,a,120)))continue
        ;(t.openingTargets??=new Set()).add(target.id)
    }
    sim.emit(state,"origin",a,{name:"Ликвидация",targetId:target.id})
}

// The characters in the reserve neither announce targets nor receive orders.
export function leadAtStart(ctx){
    const {actor:a,state}=ctx
    if(!active(ctx,a) || a.hidden || a.srdIsolated)return
    if(a.srd.origins.rules["inspire-prep"])speech(ctx)
    if(!state.options.useInitiative)return
    const r=command(a,"initiative")
    if(charged(a,r))ambush(ctx,r)
    if(a.srd.origins.rules.commander)designate(ctx)
}

export function rallyCommand(ctx,t,missing){
    if(!(missing>0))return 0
    for(const a of ctx.state.fieldCommanders){
        if(t.team!==a.team || missing>a.proficiencyBonus || !active(ctx,a) || !canReact(a) ||
            !canSpeakCommand(a) || !canHear(ctx,t,a,60))continue
        const r=command(a,"cry")
        if(!charged(a,r) || !takeReaction(a) || !expend(a,r))continue
        ctx.sim.emit(ctx.state,"origin",a,{name:"Сплочающий клич",targetId:t.id,amount:a.proficiencyBonus})
        return a.proficiencyBonus
    }
    return 0
}

export const leadershipPowers={"field-command":{
    aid:true,
    data:(a,r)=>r.mode==="word"?{name:"Вдохновляющее слово",range:60}:null,
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        const ts=wounded(ctx,ignore).filter(t=>t!==ctx.actor && canHear(ctx,t,ctx.actor,ignore?Infinity:60))
        if(healableHP(ctx.actor)>0)ts.push(ctx.actor)
        return ts
    },
    score:({actor:a},[t])=>Math.min(5.5+a.proficiencyBonus,healableHP(a))+
        (t===a?0:t.currentHP<=0?25:Math.min(5.5+a.proficiencyBonus,healableHP(t))),
    run(ctx,[t]){
        const amount=ctx.roller.die(10)+ctx.actor.proficiencyBonus
        heal(ctx,ctx.actor,amount)
        if(t!==ctx.actor)heal(ctx,t,amount)
    }
}}

export function analyzeOpponent(ctx,t){
    const {actor:a,sim,state}=ctx
    if(t.team===a.team || a.examined?.has(t.id))return
    const dc=10+t.proficiencyBonus
    if(check(ctx,a,"int",dc,{skill:"inv",subject:t})<dc)return
    const comparison=Math.sign(getArmorClass(t)-getArmorClass(a))
    ;(a.examined??=new Map()).set(t.id,comparison)
    const name="Анализ противника · КД "+(comparison<0?"ниже":comparison>0?"выше":"равен")
    sim.emit(state,"origin",a,{targetId:t.id,name})
    sim.log(state,a.name+" · "+name+" · "+t.name)
}
