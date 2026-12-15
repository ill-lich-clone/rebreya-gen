import {attach,detach,effect,mod} from "../srd/core.mjs"
import {raiseStrength,strengthBeforeLoss,strengthScore} from "../srd/giant-strength.mjs"
import {self} from "./active-common.mjs"

// Use the spell-slot version of the mana table. Spend the entire grant at
// once, preferring higher levels, with no unspendable one-point remainder.
const slots={
    minutes:{4:[2]},short:{2:[2],4:[3]},long:{1:[3],2:[5,1],4:[5,4]},
    permanent:{1:[5,5],2:[5,4,3],4:[5,5,5,5,1]}
}
const table=r=>slots[r.duration]??slots.long
const con=t=>t.srd.constitution??10+2*mod(t,"con")
const modifier=n=>Math.floor((n-10)/2)
const hpCost=(t,n)=>t.level*(mod(t,"con")-modifier(con(t)-n))

export function spendBurn(actor,level){
    const list=actor.burnSlots
    const i=list.indexOf(level)
    if(i>=0)list.splice(i,1)
    if(!list.length)delete actor.burnSlots
}
export function cureBurn(ctx,t){
    if(!t.burnCount)return
    for(const e of [...t.srdEffects].reverse())if(e.burn && !e.permanent)detach(ctx,e)
}

function changeBody({state},t,delta){
    const {srd}=t,old=con(t),prior=strengthScore(t)
    const change=modifier(old+delta)-mod(t,"con")
    srd.constitution=old+delta
    t.saveBonuses.con=(t.saveBonuses.con??mod(t,"con"))+change
    t.abilityMods.con+=change
    raiseStrength(t,strengthBeforeLoss(t)+delta,state,true)
    if(srd.carryingCapacity>0 && prior>0){
        srd.carryingCapacity=srd.carryingCapacity*strengthScore(t)/prior
        srd.overCapacity=srd.load>srd.carryingCapacity
    }
}
const burn={
    variants:r=>Object.keys(table(r)),
    data:(_t,_r,v)=>({name:"Сожжение тела · −"+v,actionSlot:"bonus"}),
    targets(ctx){
        const {actor:t,action}=ctx,n=Number(action.srd.originVariant)
        if(t.burnSlots || strengthScore(t)-n<2 || con(t)-n<2 || hpCost(t,n)>=t.currentHP ||
            t.srdForm || effect(t,"battle-cry") || !t.actions.some(a=>a.consumesSpellSlot && a.spellLevel<=5))return []
        return self(ctx)
    },
    score({actor:t,action,sim,state},ts,r){
        // Only sacrifice health when the actor actually lacks a castable slot.
        const level=table(r)[action.srd.originVariant][0]
        let desired=0
        for(const a of t.actions){
            if(!a.consumesSpellSlot || a.disabled || a.actionSlot!=="action" || a.srd?.pactOnly)continue
            if(sim.isActionAvailable(a,state.options,t))return 0
            if(a.spellLevel<=level)desired=Math.max(desired,a.spellLevel)
        }
        return desired && !t.turnActionSpent?Math.max(0,8+desired*3-Number(action.srd.originVariant)-hpCost(t,Number(action.srd.originVariant))*.4):0
    },
    run(ctx,ts,r){
        const {actor:t,action,sim}=ctx
        const n=Number(action.srd.originVariant),loss=hpCost(t,n)
        const e=attach(ctx,t,{key:"body-burn-"+(t.burnSerial=(t.burnSerial??0)+1),burn:n,hpLoss:loss,
            permanent:r.duration==="permanent",remaining:r.duration==="minutes"?100:Infinity})
        changeBody(ctx,t,-n)
        t.currentHP-=loss
        sim.refreshMaximumHP(t)
        t.burnCount=(t.burnCount??0)+1
        e.onDetach=()=>{
            changeBody(ctx,t,n)
            t.burnCount--
        }
        t.burnSlots=[...table(r)[n]]
        for(const k of t.burnSlots){
            const slot=t.spellSlots[k]??={max:0,value:0}
            slot.value++
        }
        sim.log(ctx.state,`[burn] ${t.name} · −${loss} хитов, ячейки ${t.burnSlots.join(", ")}`)
    }
}
export const burnPowers={"burn-body":burn}
