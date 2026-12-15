import {cloudEscape} from "./giants.mjs"
import {resistsDamage} from "../combat/damage-traits.mjs"
import {active,attach,canReact,canSee,takeReaction} from "../srd/core.mjs"
import {originRule,originRules,originAmount,charged,expend} from "./rules.mjs"

const ranged=action=>action?.tags?.some(t=>["ranged","rwak","rsak"].includes(t))
export function originReduction(ctx,details,value){
    const {target,parts,action}=details
    const {origins}=target.srd
    for(const r of originRules(target,"absorb")){
        if(r.armor && r.armor!==origins.armor || r.ranged && !ranged(action))continue
        const matches=type=>!r.damage || (Array.isArray(r.damage)?r.damage.includes(type):r.damage===type)
        let typed=0
        if(parts?.length){
            for(const part of parts)if(!part.ignoreAbsorption && matches(part.type))typed+=part.adjusted??part.amount
        }else if(matches(action?.damageType))typed=value
        value-=Math.min(typed,value,originAmount(target,r.amount,r))
    }
    const stone=originRule(target,"stone-endurance")
    const tough=stone && originRule(target,"goliath-endurance")
    if(tough)value=Math.max(0,value-(target.pools[stone.resource]||0))
    if(value<=0 || !canReact(target) || !active(ctx,target))return value
    const machines=originRule(target,"nanomachines")
    if(ctx.state.options.useResistances!==false && charged(target,machines)){
        let amount=0
        if(parts?.length){
            for(const p of parts)if(!p.ignoreResistance && p.type && resistsDamage(target,p.type))
                amount+=p.adjusted??p.amount
        }else if(action?.damageType && resistsDamage(target,action.damageType))amount=value
        amount=Math.min(value,amount)
        if(amount>1 && takeReaction(target) && expend(target,machines))return value-amount+1
    }
    if(origins.rules["giant-legacy"]?.[0]?.tribe==="cloud" && action?.type==="attack")return cloudEscape(ctx,details,value)
    if(ctx.state.options.useResistances!==false && originRule(target,"chromatic-reaction")){
        let best=0,chosen,element
        for(const r of originRules(target,"chromatic-reaction")){
            if(!charged(target,r))continue
            for(const type of r.types){
                if(resistsDamage(target,type))continue
                let susceptible=0
                if(parts?.length){
                    for(const p of parts)if(type===p.type && !p.ignoreResistance)susceptible+=p.adjusted??p.amount
                }else if(type===action?.damageType)susceptible=value
                if(susceptible>best){best=susceptible;chosen=r;element=type}
            }
        }
        if(chosen && takeReaction(target) && expend(target,chosen)){
            attach({...ctx,actor:target,action:{id:chosen.owner,srd:{}}},target,
                {key:"chromatic-reaction",remaining:1,activeEffect:{resistances:[element]}})
            return value-Math.ceil(Math.min(value,best)/2)
        }
    }
    if(charged(target,stone) && ctx.roller && takeReaction(target) && expend(target,stone)){
        if(tough)attach({...ctx,actor:target,action:{id:stone.owner,srd:{}}},target,{key:"stone-ward",remaining:1})
        const reduced=Math.max(0,ctx.roller.die(stone.die)+originAmount(target,stone.ability,stone))
        ctx.sim.log(ctx.state,target.name+" — выносливость камня, поглощено "+Math.min(reduced,value))
        return Math.max(0,value-reduced)
    }
    return value
}
export function endure(state,actor) {
    const rule=originRule(actor,"reb-endurance")
    if(!expend(actor,rule))return false
    actor.currentHP=Math.min(actor.maxHP,originAmount(actor,rule.amount,rule))
    return true
}

export function witnessDeath(ctx) {
    const {actor,state}=ctx
    if(!actor.dead || actor.originDeathSeen)return
    actor.originDeathSeen=true
    if(state.originWitnessCount!==state.combatants.length){
        state.originWitnesses=state.combatants.filter(a=>originRule(a,"reb-endurance")?.onAllyDeath)
        state.originWitnessCount=state.combatants.length
    }
    for(const ally of state.originWitnesses){
        if(ally===actor || ally.team!==actor.team || ally.dead)continue
        const rule=originRule(ally,"reb-endurance")
        if(rule?.onAllyDeath && ally.pools[rule.resource]===0 && active(ctx,ally) && canSee(ctx,ally,actor))
            ally.pools[rule.resource]=1
    }
}

export function cancelCritical(ctx,target){
    const rule=originRule(target,"cancel-crit")
    return charged(target,rule) && (!rule.unarmored || !target.srd.armored) && expend(target,rule)
}
