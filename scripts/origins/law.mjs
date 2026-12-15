import {attach,canSee,damage,detach,nearby} from "../srd/core.mjs"
import {understands} from "../srd/monster-support.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {allied,enemies,self} from "./active-common.mjs"
import {originRule} from "./rules.mjs"

const variant=ctx=>ctx.action.srd.originVariant
export function bindLaw(state,t){
    t.srdLaw=rule=>{
        for(const e of state.laws){
            if(e.rule===rule && !e.removed && !e.actor.dead && !t.srdIsolated && nearby(e.ctx,e.actor,t,100))return true
        }
        return false
    }
}
const cast=(a,rank)=>a.tags?.includes("spell") && "spell-"+(a.spellLevel||0)===rank
function score(ctx){
    const {state,actor}=ctx
    const rule=variant(ctx)
    let total=0
    for(const t of state.combatants){
        if(t.dead || !t.currentHP || t.hidden || t.engaged===false || t.team==="neutral" ||
            !nearby(ctx,actor,t,100) || !canSee(ctx,actor,t))continue
        const cost=rule==="reactions"?(t.actions.some(a=>a.actionSlot==="reaction")?6:1):
            t.actions.some(a=>cast(a,rule))?5:0
        total+=cost*(actor.team===t.team?-1:1)
    }
    return total
}
export const law={
    data:(a,r,v)=>({name:v==="reactions"?"Глас закона · реакции":"Глас закона · заклинания круга "+v.slice(6),
        range:100,actionSlot:"action"}),
    variants:(r,a)=>["reactions",...Array.from({length:1+Math.ceil(a.level/4)},(_,i)=>"spell-"+i)],
    targets:self,score,
    allowed:ctx=>!ctx.actor.declaredLaw,
    run(ctx){
        const {actor,state}=ctx
        state.laws??=new Set()
        const e=attach(ctx,actor,{key:"origin-law",remaining:600,rule:variant(ctx),ctx:{state,sim:ctx.sim},
            onDetach:()=>{state.laws.delete(e)
                if(!state.laws.size)for(const t of state.combatants)delete t.srdLaw}})
        if(e.removed)return
        actor.declaredLaw=true
        state.laws.add(e)
        if(state.laws.size===1)for(const t of state.combatants)bindLaw(state,t)
    }
}

const protects=ctx=>variant(ctx)==="protect"
function eligible(ctx,ignore){
    const {actor}=ctx
    const choices=protects(ctx)?allied(ctx,ignore).filter(t=>t!==actor && t.currentHP>0):
        enemies(ctx,ignore).filter(t=>understands(actor,t) || originRule(actor,"aura-of-protection"))
    return choices.filter(t=>!t.originWrit && canSee(ctx,actor,t))
        .sort((a,b)=>a.currentHP/a.maxHP-b.currentHP/b.maxHP).slice(0,1)
}
export const status={
    variants:(r,a)=>originRule(a,"oath")?.name==="law"?["protect","supervise"]:[],
    data:(a,r,v)=>({name:v==="protect"?"Под защитой закона":"Под надзором закона",range:60,actionSlot:"bonus"}),
    targets:eligible,
    score(ctx){
        const e=ctx.actor.originWritGiven
        if(e && !e.target.dead && e.target.currentHP>0)return 0
        return protects(ctx)?8:4
    },
    run(ctx,[t]){
        const {actor:a}=ctx
        if(a.originWritGiven)detach(ctx,a.originWritGiven)
        const e=attach(ctx,t,{key:"origin-legal-status",remaining:10,protect:protects(ctx),
            aura:Math.max(0,...(a.passiveEffects??[]).filter(p=>p.kind==="aura-of-protection").map(p=>p.auraRadius)),
            ctx:{state:ctx.state,sim:ctx.sim},onDetach:()=>{delete t.originWrit;delete a.originWritGiven}})
        if(e.removed)return
        t.originWrit=a.originWritGiven=e
        if(e.protect)offerTemporaryHP(t,Math.max(0,a.abilityMods.cha))
        else if(understands(a,t))damage(ctx,t,ctx.roller.die(4),"psychic")
    }
}
export function writAura(t){
    const e=t.originWrit
    return e?.aura && !e.removed && !e.actor.dead && nearby(e.ctx,e.actor,t,e.aura)?(e.protect?2:-2):0
}
export function writBonus(ctx,t,missing){
    const e=t.originWrit
    if(!e?.protect || e.used===ctx.state.round || missing>4 || !ctx.roller)return 0
    e.used=ctx.state.round
    return ctx.roller.die(4)
}
