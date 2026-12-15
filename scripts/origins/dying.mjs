import {attach,detach,has} from "../srd/core.mjs"
import {blockReactions} from "../srd/compulsion.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"

const action={id:"conscious-dying",name:"Реанимированный",tags:[],srd:{key:"conscious-dying"}}
export function fighting(t){
    return t.currentHP>0 || !!t.awakeAtZero && t.lifeState==="unstable" && !t.dead
}
export function canStayAwake(ctx,t,massive,team){
    return team==="party" && ctx.state.options.useDeathSaves && !!t.srd?.origins?.rules["conscious-dying"] &&
        !t.summonedById && !t.srdFamiliarOf && !t.srdBoundUndeadOf && !massive && !ctx.suffocation &&
        !t.dead && !has(t,"unconscious")
}
export function stayAwake(ctx,t){
    if(t.awakeAtZero || t.dead || t.currentHP>0)return
    const entry=attach({...ctx,actor:t,action,concentrationId:null},t,{key:"conscious-dying",remaining:Infinity})
    t.awakeAtZero=entry
    t.srdSlowed=true
    blockReactions(entry)
    const cleanup=entry.onDetach
    entry.onDetach=()=>{
        delete t.awakeAtZero
        if(!t.srdEffects?.some(e=>e.key==="slow" || e.key==="slowing-breath" || e.key==="stone-golem-slow"))
            delete t.srdSlowed
        cleanup()
    }
    ctx.sim.emit(ctx.state,"origin",t,{name:action.name})
}
export function leaveDying(ctx,t,unconscious=false){
    if(!t.awakeAtZero)return
    detach(ctx,t.awakeAtZero)
    if(!unconscious)return
    if(!has(t,"unconscious"))t.conditions.push({id:"unconscious",level:1,sourceCombatantId:"",
        sourceActionId:"",remainingRounds:0,endSave:null,supported:true})
    if(t.concentration)ctx.sim.endConcentration(ctx.state,t,{reason:"incapacitated"})
    if(t.srdRaging)ctx.sim.leaveRage(ctx.state,t)
}
export function redirectHealing(ctx,target,amount){
    if(!target.awakeAtZero)return false
    if(ctx.state.turn?.actor!==target){
        if(amount>0)leaveDying(ctx,target)
        return false
    }
    if(offerTemporaryHP(target,amount))ctx.sim.emit(ctx.state,"origin",target,{name:action.name+" · временные хиты",amount})
    return true
}
