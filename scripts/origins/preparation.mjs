import {stopTime} from "../srd/time-stop.mjs"
import {active,attach,canHear,canSpeakCommand,detach,effect,has} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {expend,originRule} from "./rules.mjs"
import {share} from "./rounding.mjs"
import {allied} from "./active-common.mjs"

export function distributePouches(ctx){
    const {actor:a,state}=ctx
    const r=originRule(a,"root-magic")
    if(!r?.resource || !a.pools[r.resource] || a.engaged===false || a.dead || a.srdIsolated)return
    const n=Math.min(a.level>=11?2:1,a.pools[r.resource])
    const ts=a.rootPouch?[]:[a]
    if(n>ts.length)for(const ally of state.combatants){
        if(ally!==a && !ally.rootPouch && ally.team===a.team && ally.engaged!==false && !ally.dead &&
            !ally.srdIsolated && !ally.summonedById && !ally.srdFamiliarOf && !originRule(ally,"root-magic")){
            ts.push(ally)
            if(ts.length===n)break
        }
    }
    if(!ts.length)return
    const die=check(ctx,a,"int",20,{skill:"rel",activity:"preparation"})>=20?5:3
    for(const t of ts)t.rootPouch={owner:a,rule:r,die}
}
export function usePouch(ctx,actor,missing){
    const {owner,rule,die}=actor.rootPouch
    if(!(missing>0 && missing<=die) || !expend(owner,rule))return 0
    delete actor.rootPouch
    const amount=ctx.roller.die(die)
    ctx.sim.emit(ctx.state,"origin",actor,{name:"Коренная магия",amount,sourceId:owner.id})
    return amount
}

const intScore=a=>a.srd?.intScore??(a.abilityMods?.int??0)*2+10
export function vocabulary(a,{opponent,skill}){
    if(!opponent || !["dec","itm","per","prf"].includes(skill) || !originRule(a,"vocabulary"))return 0
    return intScore(a)>intScore(opponent)?originRule(a,"memory")?3:2:-2
}

export function adviceBonus(ctx,actor){
    const advice=actor.historyAdvice
    if(!advice)return 0
    detach(ctx,advice)
    return advice.amount
}
export const preparationPowers={
    "sculpt-time":{
        data:()=>({name:"Ваяние времени",spellLevel:9,consumesSpellSlot:false,requiresSpellSlot:false,tags:["spell"],srd:{magical:true,vocal:true}}),
        targets:({actor,state})=>state.srdTimeStop?[]:[actor],
        score:()=>36,
        run(ctx){
            if(!ctx.event(ctx,"counter",{action:ctx.action,slot:9}))stopTime(ctx,true)
        }
    },
    "historic-help":{
    data:()=>({name:"Помощь · Историк",range:5}),
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        return allied(ctx,ignore).filter(t=>t!==ctx.actor && !effect(t,"historic-help") &&
            active(ctx,t) && (ignore || canHear(ctx,t,ctx.actor,5)))
            .sort((a,b)=>Number(urgent(b))-Number(urgent(a)))
    },
    score:({actor},[t])=>urgent(t)?actor.proficiencyBonus*2:0,
    run(ctx,[t]){
        const a=ctx.actor,pb=a.proficiencyBonus
        const amount=check(ctx,a,"int",20,{skill:"his"})>=20?pb:share(a,pb)
        t.historyAdvice=attach(ctx,t,{key:"historic-help",remaining:1,amount,
            onDetach(){delete t.historyAdvice}})
    }
}}
function urgent(t){return has(t,"grappled") || has(t,"restrained")}
