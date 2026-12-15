import {canReact,canSee,save} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"
import {control,difficulty} from "./active-common.mjs"

export function halt(ctx,t){
    if(t.dead || !t.currentHP)return
    const {state,actor}=ctx
    const legendary=t.legendaryActionsMax>0 || t.srd?.monster?.legendaryResistance
    if(legendary){
        const dc=difficulty(actor,{ability:"class"})
        const action={name:"Приземляющие атаки",id:"origin-sentinel",tags:["feature"],srd:{originKey:"sentinel"},saveDC:dc}
        const test={...ctx,action}
        if(save(test,t,"con",dc)){
            control(test,t,"restrained")
            return
        }
    }
    t.originGrounded=true
    ;(state.stoppedByGuard??=new Set()).add(t)
}
export function guardOthers(ctx,t){
    const {sim,state,actor:a,roller,roundStats}=ctx
    if(t===a || originRule(t,"sentinel"))return
    for(const guard of state.sentries){
        if(guard===t || guard===a || a.team===guard.team || guard.engaged===false ||
            !canReact(guard) || !originRule(guard,"sentinel") || !canSee(ctx,guard,a))continue
        // Not an opportunity attack. Mobility, Disengage and halting don't apply.
        const pair=sim.meleeStrike(state,guard,a,null,true)
        if(!pair || !sim.consumeAttackReaction(guard,pair.action,"Защитник"))continue
        sim.resolveAttackDamage(state,guard,a,pair.action,roller,roundStats,pair.attack)
        if(!sim.canAct(a))break
    }
}
