import {inAntimagic} from "../scene/space-guards.mjs"
import {active,applyCondition,attach,canHear,canReact,canSee,has,isWeapon,mod,nearby,protectedFromControl,save,takeReaction} from "../srd/core.mjs"
import {srdRule} from "../srd/rules.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {charged,expend,originRule} from "./rules.mjs"

export const scare=(action,repeat)=>repeat==="frightened" || action?.srd?.control==="frightened" ||
    action?.conditionPayload?.id==="frightened" || srdRule(action?.srd?.key)?.condition==="frightened"
const ignoresFearImmunity=(actor,id)=>id==="frightened" && !!originRule(actor,"fear-master")
export const resistsCondition=(actor,t,id)=>t.conditionImmunities?.includes(id) && !ignoresFearImmunity(actor,id) &&
    !(t.srd?.itemConditions?.includes(id) && inAntimagic(t))
const value=a=>Math.max(2,Math.floor((a?.proficiencyBonus||2)/2))
export function markFear({state,actor},target,action,condition){
    const master=ignoresFearImmunity(actor,"frightened")
    if(action.saveDC>0)condition.fearDC=action.saveDC
    const pending=target.encouraged
    if(pending && pending.turn===state.srdTurn && pending.source===actor.id && pending.action===action.id)
        condition.courage=true
    delete target.encouraged
    if(master || action.srd?.fearValue || actor.srd?.origins?.source==="rebreya" ||
        target.srd?.origins?.source==="rebreya" || condition.courage)
        condition.fearValue=(action.srd?.fearValue||value(actor))+Number(master)
}
export function numericFear(ctx,a){
    if(!a.conditions?.length || !has(a,"frightened"))return 0
    let penalty=0
    for(const c of a.conditions){
        if(!c.fearValue || c.calmId || c.fearValue<=penalty)continue
        const source=c.fearPoint??ctx.state.combatants.find(t=>t.id===c.sourceCombatantId)
        if(source && canSee(ctx,a,source))penalty=c.fearValue
    }
    return penalty
}
export function facesFear(a,t){
    if(!a?.conditions?.length)return 0
    const own=originRule(a,"courage")
    const c=a.conditions.find(c=>c.id==="frightened" && !c.calmId && (own || c.courage) && c.sourceCombatantId===t.id)
    return c && has(a,"frightened")?c.fearValue||value(t):0
}
export function demoralize(ctx,t){
    const {actor,state}=ctx,r=originRule(actor,"demoralize")
    if(actor.lastDread===state.srdTurn || !t.currentHP || !isWeapon(ctx.action) || has(t,"frightened") ||
        resistsCondition(actor,t,"frightened") ||
        protectedFromControl(ctx,t,"frightened") || !expend(actor,r))return
    actor.lastDread=state.srdTurn
    const action={id:"origin-demoralize",name:"Деморализующий удар",tags:[],
        srd:{key:"origin-demoralize",control:"frightened"}}
    const turn={...ctx,action,concentrationId:null}
    const dc=actor.srd.spellDC||8+actor.proficiencyBonus+Math.max(mod(actor,"str"),mod(actor,"dex"))
    action.srd.fearValue=save(turn,t,"wis",dc)?1:3
    if(applyCondition(turn,t,"frightened"))
        attach(turn,t,{condition:"frightened",remaining:1,expireEnd:true})
}
export function heart(ctx,t,success,repeat){
    if(!success || !scare(ctx.action,repeat))return
    if(t.encouraged)delete t.encouraged
    if(originRule(t,"courage"))offerTemporaryHP(t,t.level)
}
export function encourage(ctx,details,missing){
    const {state,actor:t}=ctx
    if(!(missing>0) || !scare(details.action??ctx.action,details.repeatCondition))return 0
    for(const a of state.encouragers){
        const r=originRule(a,"courage")
        if(a.team!==t.team || !charged(a,r) || !canReact(a) || !active(ctx,a) ||
            !nearby(ctx,a,t,60) || !(canSee(ctx,t,a) || canHear(ctx,t,a,60)) ||
            !takeReaction(a) || !expend(a,r))continue
        if(missing>a.proficiencyBonus)t.encouraged={turn:state.srdTurn,source:details.caster?.id,action:details.action?.id}
        ctx.sim.emit(state,"origin",a,{name:"Отринуть страх",targetId:t.id,amount:a.proficiencyBonus})
        return a.proficiencyBonus
    }
    return 0
}
