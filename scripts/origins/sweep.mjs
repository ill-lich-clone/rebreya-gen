import {share} from "./rounding.mjs"
import {active} from "../srd/core.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {hostile} from "./active-common.mjs"
import {technique} from "./momentum.mjs"
import {weaponDamage} from "./mastery.mjs"

export function swingTarget(ctx,current,part){
    const {actor:a,action,state,sim}=ctx,w=a.windup
    if(!current || w?.turn!==state.srdTurn || w.first.get(action.sourceId)?.target!==current ||
        w.swept && !technique(a,"sweep","repeat") || current.currentHP<=2*(a.abilityMods.str||1)+4)return current
    const reach=part.reach||5
    return state.combatants.find(t=>t!==current && hostile(ctx,t,reach) &&
        sim.canTarget(state,a,t,action) && t.AC<=part.attackBonus+14)??current
}

export const sweepPowers={sweep:{
    data:(a,r)=>r.mode==="whirl"?{name:"Круговой вихрь",range:5}:null,
    allowed:({actor,state})=>!(actor.swirlUntil>state.round),
    targets(ctx){
        const {state,actor:a,sim}=ctx
        if(a.srdSlowed)return []
        const attack=a.actions.find(w=>w.actionSlot==="action" && w.srd?.meleeStyle?.swing && sim.isActionAvailable(w,state.options,a))
        if(!attack)return []
        const foes=state.combatants.filter(t=>hostile({...ctx,action:attack},t,5))
        if(foes.length<2)return []
        ctx.swirl=attack
        return foes
    },
    score:(ctx,foes)=>foes.length*6,
    run(ctx,targets){
        const {actor:a,state,sim,swirl,roller,roundStats}=ctx
        a.swirlUntil=state.round+10
        for(const t of targets){
            if(!active(ctx,a) || sim.getWinner(state))break
            if(!hostile({...ctx,action:swirl},t,5))continue
            sim.resolveAttackDamage(state,a,t,swirl,roller,roundStats,{...swirl.attacks[0],swirling:true})
        }
    }
}}

function clearCircle(state,a,reach){
    if(!state.world)return true
    const {world}=state
    const units=reach/world.grid.feet
    for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
        const position={...a.position,x:a.position.x+dx*units,y:a.position.y+dy*units}
        if(!world.lineOfEffect(a,{size:a.size,position}))return false
    }
    return true
}
export function whirlPlan(ctx,t,p,wind){
    const {state,actor:a}=ctx
    if(wind.whirled || p.swirling || ctx.action.actionSlot!=="action")return 0
    const modes=a.srd?.origins?.rules.whirlwind
    const reach=p.reach||5
    if(!modes && !clearCircle(state,a,reach))return 0
    const wide=technique(a,"whirlwind","wide")
    const safe=technique(a,"whirlwind","careful")
    const others=[]
    let danger=false,expand=false,isolated=true
    for(const other of state.combatants){
        if(other===a || other===t || other.dead || other.srdIsolated || !other.position)continue
        const range=ctx.sim.distance(state,a,other)
        if(range>reach+(wide?5:0) || state.world && !state.world.lineOfEffect(a,other))continue
        if(range<=reach)isolated=false
        if(other.team===a.team || other.team==="neutral"){
            if(!safe)danger=true
        }else if(hostile(ctx,other,range)){
            if(range>reach)expand=true
            others.push(other)
        }
    }
    if(isolated && !others.length && technique(a,"whirlwind","single")){
        wind.whirled=ctx.extraSwing=true
        ctx.circle={targets:[],damaged:[],single:true}
        return 0
    }
    if(danger || !others.length || !modes && others.length<2)return 0
    wind.whirled=true
    ctx.circle={targets:others,damaged:[]}
    ctx.sim.emit(state,"origin",a,{name:expand?"Широкий круговой удар":"Круговая атака",targetId:t.id})
    return expand?-a.proficiencyBonus:0
}
export function whirlOthers(ctx,part,d20,total,threshold){
    if(d20===1 || !ctx.circle.targets.length)return
    const {state,roller}=ctx
    const base=part.damageParts[0]
    if(!base)return
    for(const other of ctx.circle.targets){
        if(other.dead || d20<threshold && total<getArmorClass(other))continue
        const critical=d20>=threshold && state.options.useCriticalHits && !other.srd?.stopCritical
        const amount=share(ctx.actor,roller.roll(base.formula,{critical}))
        if(weaponDamage(ctx,other,amount,base.type)>0)ctx.circle.damaged.push(other)
    }
}
export function whirlSpeed({circle,actor:a},target,damage=0){
    if(!technique(a,"whirlwind","mobile"))return
    if(damage>0)circle.damaged.push(target)
    a.movementBonusFeet=(a.movementBonusFeet||0)+5*circle.damaged.length
    if(circle.damaged.length===1)a.whirlEscape=circle.damaged[0]
}
