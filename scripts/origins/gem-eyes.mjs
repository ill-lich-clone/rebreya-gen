import {attach,canSee,heal,healableHP,mod} from "../srd/core.mjs"
import {check} from "../srd/checks.mjs"
import {allied,wounded,self} from "./active-common.mjs"

const abilities={wis:"Мудрость",dex:"Ловкость",con:"Телосложение",int:"Интеллект",cha:"Харизма",str:"Сила"}
const bonus=v=>v.startsWith("quick-")
const stabilize=v=>v.endsWith("stabilize")
const trained=(a,ability)=>a.srd.origins.saveTraining?.includes(ability) || a.srd.features?.["diamond-soul"]

export function projectGems(doc,a,gem){
    const gen=doc.flags?.["rebreya-gen"]?.origin
    if(gem.gem==="diamond"){
        a.srd.origins.saveTraining=Object.keys(abilities).filter(k=>doc.system?.abilities?.[k]?.proficient>=1)
    }
    if(gem.gem==="topaz" && !gen)a.senses.darkvision=(a.senses.darkvision||0)+30
    for(const id of gem.skills??[]){
        const skill=a.srd.skills?.[id]
        if(!skill)continue
        if(!skill.proficient){
            skill.proficient=true
            skill.total+=a.proficiencyBonus
        }
        const sheet=doc.system?.skills?.[id]
        if(!Number.isFinite(sheet?.total) || !gen && !sheet?.roll?.bonus)skill.total++
    }
}

function variants(r){
    if(r.gem==="diamond")return Object.keys(abilities)
    if(r.gem==="ruby")return ["quick-heal","heal","quick-stabilize","stabilize"]
    return r.gem==="topaz" || r.gem==="amethyst"?[""]:[]
}
const eyes={
    variants,aid:true,
    resource:(_,r,v)=>stabilize(v)?null:r.resource,
    data(a,r,v){
        if(r.gem==="ruby"){
            const name=stabilize(v)?"Стабилизация":"Лечение"
            return {name:"Рубин · "+name,actionSlot:bonus(v)?"bonus":"action",range:v==="heal"?30:5}
        }
        const name=r.gem==="amethyst"?"Аметист":r.gem==="topaz"?"Топаз":"Алмаз · "+abilities[v]
        return {name,actionSlot:"bonus"}
    },
    allowed:({actor:a,action},r)=>r.gem==="ruby" || !a.activeGem &&
        (r.gem!=="diamond" || !trained(a,action.srd.originVariant)),
    targets(ctx,ignore,r){
        if(r.gem!=="ruby")return self(ctx)
        if(!stabilize(ctx.action.srd.originVariant))return wounded(ctx,ignore)
        return allied(ctx,ignore).filter(t=>!t.awakeAtZero && !t.currentHP && t.lifeState==="unstable")
            .sort((x,y)=>y.deathFailures-x.deathFailures)
    },
    score({actor:a,action,state,sim},[t],r){
        const v=action.srd.originVariant
        if(r.gem==="ruby"){
            if(stabilize(v))return v==="stabilize"?10:Math.min(1,(11+(a.srd.skills?.med?.total??mod(a,"wis")))/20)*12
            return (t.currentHP<=0?30:Math.min(a.level,healableHP(t)))+(bonus(v)?2:0)
        }
        if(r.gem==="topaz")return 1
        if(r.gem==="diamond")return (["wis","dex","con"].includes(v)?6:3)-.1*mod(a,v)
        return state.combatants.some(t=>t.team!==a.team && t.engaged!==false && !t.hidden && !t.dead &&
            canSee({sim,state},a,t) && (t.concentration || t.turnSpellCast))?7:2
    },
    run(ctx,[t],r){
        const {actor:a,action}=ctx,v=action.srd.originVariant
        if(r.gem==="ruby"){
            if(!stabilize(v))heal(ctx,t,a.level)
            else if(!bonus(v) || check(ctx,a,"wis",10,{skill:"med"})>=10){
                t.lifeState="stable"
                t.deathSuccesses=t.deathFailures=0
            }
            return
        }
        a.activeGem=attach(ctx,a,{key:"gem-eyes",gem:r.gem,ability:v,remaining:r.gem==="topaz"?100:10,
            onDetach(){delete a.activeGem}})
    }
}
export const gemPowers={"gem-eyes":eyes}
