import {applyCondition,attach,detach,has} from "../srd/core.mjs"
import {self} from "./active-common.mjs"

const leaving=a=>a?.srd?.originKey==="shell" && a.srd.originVariant==="leave"

export const shellActions={shell:{
    unlimited:true,
    variants:r=>r.cover?["enter"]:["enter","leave"],
    data:(a,r,v)=>v==="enter"?{name:"Панцирная защита"}:{name:"Выбраться из панциря",actionSlot:"bonus"},
    targets:self,
    allowed:({actor,action})=>leaving(action)?!!actor.originShell:!actor.originShell && !actor.flying,
    score({state,actor,action}){
        if(leaving(action))return state.srdTurn===actor.originShell.createdTurn?0:40
        if(actor.currentHP*4>actor.maxHP || actor.lastShelter+1>=state.round)return 0
        return state.combatants.some(t=>t!==actor && t.team===actor.team && t.engaged!==false && t.currentHP>0)?21:0
    },
    run(ctx,ts,r){
        const {actor,action}=ctx
        if(leaving(action)){
            detach(ctx,actor.originShell)
            return
        }
        const prone=!has(actor,"prone") && applyCondition(ctx,actor,"prone")
        actor.lastShelter=ctx.state.round
        actor.originShell=attach(ctx,actor,{key:"origin-shell",remaining:Infinity,trait:r,
            ...(prone && {condition:"prone"}),...(!r.cover && {activeEffect:{acBonus:r.ac}}),
            onDetach(){delete actor.originShell}})
    }
}}

export function emerge(ctx){
    const {sim,state,actor,roller,roundStats}=ctx
    const shell=actor.originShell
    if(!shell)return
    if(shell.trait.cover)return sim.standUp(state,actor)
    const action=actor.actions.find(leaving)
    if(action && !actor.bonusSpent)sim.resolveTurnAction(state,actor,action,roller,roundStats)
}

export function openShell(sim,state,actor){
    if(actor.originShell?.trait.cover)detach({sim,state,actor},actor.originShell)
}
