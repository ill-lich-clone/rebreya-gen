import {catchChain} from "./reach.mjs"
import {active,canReact,canSee,nearby} from "../srd/core.mjs"
import {halt} from "./sentinel.mjs"
import {originRule,originRules} from "./rules.mjs"
import {self} from "./active-common.mjs"

const pole=a=>a.srd?.polearm && !a.srd.haft && a.actionSlot==="action" && !a.disabled
export const polePowers={"polearm-master":{
    data:a=>a.actions.some(pole)?{name:"Стойка древка",actionSlot:"bonus"}:null,
    variants:r=>r.mode==="guard"?["guard"]:[],
    targets:self,
    allowed:({actor})=>!actor.poleGuard && canReact(actor),
    score:({actor,state,sim})=>state.combatants.some(t=>t.team!==actor.team && t.engaged!==false &&
        !t.dead && !t.hidden && t.currentHP>0 && sim.distance(state,actor,t)<=15)?7:0,
    run({actor}){actor.poleGuard=true}
}}

export function poleStrike(actor,action){
    if(!action.srd?.polearm || actor.poleAttack===false)actor.poleAttack=false
    else {
        actor.poleAttack=action.sourceId
        if(action.srd.poleReach)actor.poleLong=true
    }
}
export function poleStart(a){
    delete a.poleGuard
    delete a.poleAttack
    delete a.poleLong
}
export function poleEntry(ctx,previous){
    const {sim,actor:t,state,roller,roundStats}=ctx
    if(!t.currentHP || t.team==="neutral" || t.engaged===false || t.dead)return
    const avoids=t.disengaged || t.flying && t.srd?.monster?.flyby
    for(const a of state.polearms){
        if(a.foldedChain && a.team!==t.team && catchChain(ctx,a,previous)){
            if(!t.currentHP || t.dead)return
            continue
        }
        if(a.team===t.team || !canReact(a) || !active(ctx,a) || avoids && !originRule(a,"sentinel") ||
            !a.poleGuard && (!previous || !originRules(a,"polearm-master").some(r=>r.mode==="enter")))continue
        const before=previous?sim.distance(state,a,{...t,position:previous}):Infinity
        const weapon=a.actions.find(w=>{
            if(!pole(w))return false
            const reach=(w.attacks[0].reach||5)-(w.srd.turnReach||0)-(a.poleLong?0:w.srd.poleReach||0)
            return before>reach && nearby(ctx,a,t,reach) && sim.isActionAvailable(w,state.options,a)
        })
        if(!weapon || !canSee(ctx,a,t) || !sim.canTarget(state,a,t,weapon) ||
            !sim.consumeAttackReaction(a,weapon,"Мастер древкового оружия"))continue
        const guard=!!a.poleGuard
        delete a.poleGuard
        const hit=sim.resolveAttackDamage(state,a,t,weapon,roller,roundStats,
            {...weapon.attacks[0],opportunity:true,guardStrike:guard})
        if(hit && originRule(a,"sentinel"))halt({...ctx,actor:a},t)
        if(!t.currentHP || t.dead)return
    }
}
