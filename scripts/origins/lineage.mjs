import {resistsCondition} from "./fear.mjs"
import {applyCondition,attach,effect,has,kind,nearby,save} from "../srd/core.mjs"
import {originRule,originRules} from "./rules.mjs"
import {difficulty,enemies} from "./active-common.mjs"

function hated(owner,t){
    return originRules(owner,"grudge").some(r=>r.kind?kind(t)===r.kind:!!r.race && t.srd?.origins?.id===r.race)
}
export function foeMode(state,a,t,part,mode){
    if(originRule(a,"renounce") && kind(t)==="celestial" ||
        state.round===1 && originRule(a,"grudge") && hated(a,t))mode.advantage=true
    if(part?.opportunity && originRule(t,"grudge") && hated(t,a))mode.disadvantage=true
}
export const fearPenalty=actor=>actor.srdEffects?.length?effect(actor,"origin-renounce")?.fear??0:0
const renounce={
    data:(actor,r)=>({name:"Отказ от божественности",actionSlot:"bonus",range:r.range,saveDC:difficulty(actor,r),saveAbility:"wis"}),
    targets:(ctx,ignore)=>enemies(ctx,ignore).filter(t=>!effect(t,"origin-renounce")),
    score:()=>8,
    run(ctx,[t]){
        const safe=save(ctx,t,"wis")
        const fear=safe || resistsCondition(ctx.actor,t,"frightened")?0:2
        // Rebreya's Сдержанный halves speed. Its fear penalty changes rolls instead of granting disadvantage.
        attach(ctx,t,{key:"origin-renounce",remaining:10,repeatSave:"wis",fear})
    }
}
const stomp={
    variants:r=>r.max===8?["bonus","exchange"]:[],
    data:(a,r,v)=>({name:"Демоническое пиршество • Топот",range:10,saveDC:12+a.proficiencyBonus,saveAbility:"str",
        actionSlot:v==="bonus"?"bonus":"action"}),
    allowed:({actor:a})=>a.originGrowth?.trait.key==="demon-form" && !a.originGrowth.stomped &&
        !a.flying && !has(a,"prone") && !a.swimming,
    targets(ctx){
        const {state,actor}=ctx
        return state.combatants.filter(t=>t!==actor && !t.dead && t.engaged!==false && !t.srdIsolated &&
            nearby(ctx,actor,t,10) && (!state.world || state.world.lineOfEffect(actor,t)))
    },
    score:({actor,action},ts)=>ts.reduce((n,t)=>n+(has(t,"prone")?0:t.team===actor.team?-7:5),action.actionSlot==="bonus"?0:-2),
    run(ctx,ts){
        const {actor,action}=ctx
        actor.originGrowth.stomped=true
        attach(ctx,actor,{key:"origin-stomp",remaining:600,zone:{kind:"difficultTerrain",position:{...actor.position},
            radius:10,blockedByWalls:true,auraBody:true,size:actor.size}})
        for(const t of ts)if(!save(ctx,t,"str"))applyCondition(ctx,t,"prone")
        if(action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
    }
}
export const lineagePowers={renounce,"blood-limit":stomp}
