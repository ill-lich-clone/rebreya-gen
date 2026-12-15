import {active,attach,canHear,canReact,canSee,canSpeakCommand,effect,isWeapon,mod,nearby,takeReaction} from "../srd/core.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {understands} from "../srd/monster-support.mjs"
import {allied,enemies} from "./active-common.mjs"
import {originRule,expend} from "./rules.mjs"
import {weaponDie} from "./weapon-gifts.mjs"

const inTouch=(ctx,t)=>canSee(ctx,t,ctx.actor) || canHear(ctx,t,ctx.actor,ctx.action.range)
const actionOrBonus=(name,a,r,v)=>({name,actionSlot:v==="bonus"?"bonus":"action",range:r.range})
const exchange=()=>["bonus","attack"]
function reply(ctx,t){
    const {actor,state,sim}=ctx
    if(!active(ctx,t) || !canReact(t) || !understands(actor,t) || !canHear(ctx,t,actor,ctx.action.range))return
    let best
    for(const w of t.actions){
        if(w.type!=="attack" || w.actionSlot!=="action" || !isWeapon(w) || w.tags.includes("spell") ||
            w.tags.includes("unarmed") || !w.attacks.length || !sim.isActionAvailable(w,state.options,t))continue
        const part=w.attacks[0],die=weaponDie(part)
        if(!die)continue
        const foe=state.combatants.find(f=>f.engaged!==false && f.currentHP>0 && !f.dead && f.team!==actor.team &&
            f.team!=="neutral" && sim.canTarget(state,t,f,w) && canSee(ctx,t,f))
        if(!foe)continue
        const value=die+(part.attackBonus??0)
        if(!best || value>best.value)best={w,part,die,foe,value}
    }
    return best
}
const order={
    data:(a,r,v)=>actionOrBonus("Командный клич",a,r,v),
    variants:exchange,
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        for(const a of allied(ctx,ignore)){
            if(a===ctx.actor)continue
            const plan=reply(ctx,a)
            if(plan){ctx.plan=plan;return [a,plan.foe]}
        }
        return []
    },
    score:({action})=>action.actionSlot==="bonus"?9:3,
    run(ctx,[ally,foe]){
        const {sim,state,roller,roundStats,plan:{w,part,die}}=ctx
        if(!sim.consumeAttackReaction(ally,w,"Приказ в бой"))return
        const damageParts=part.damageParts.map((p,i)=>i?p:{...p,formula:"("+p.formula+") + 1d"+die})
        sim.resolveAttackDamage(state,ally,foe,w,roller,roundStats,{...part,damageParts})
        if(ctx.action.actionSlot==="action")sim.finishAttackAction(ctx,foe)
    }
}
const support={
    variants:exchange,
    data:(a,r,v)=>actionOrBonus("Поддерживающий клич",a,r,v),
    targets(ctx,ignore,r){
        const base=ctx.actor.proficiencyBonus+mod(ctx.actor,r.attribute||"cha")
        return allied(ctx,ignore).filter(t=>t.currentHP>0 && t.tempHP<base+8 && canSee(ctx,ctx.actor,t) && inTouch(ctx,t))
            .sort((a,b)=>a.tempHP-b.tempHP || a.currentHP/a.maxHP-b.currentHP/b.maxHP)
    },
    score:({action},[t])=>(action.actionSlot==="bonus"?8:3)-t.tempHP/2,
    run(ctx,[t],r){
        const {actor}=ctx
        const amount=ctx.roller.die(8)+actor.proficiencyBonus+mod(actor,r.attribute||"cha")
        if(offerTemporaryHP(t,amount) && amount>=10){
            t.roseVoice=attach(ctx,t,{key:"supporting-cry",remaining:1,expireOnTarget:true,onDetach(){delete t.roseVoice}})
        }
        if(ctx.action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
    }
}
const help={
    variants:()=>["bonus","encourage"],
    data:(_a,r,v)=>({name:v==="bonus"?"Быстрая помощь":"Невероятная подмога",range:r.range,
        actionSlot:v==="bonus"?"bonus":"action"}),
    targets(ctx,ignore){
        const {actor,action}=ctx
        const full=action.actionSlot==="action"
        const friends=allied(ctx,ignore || !full).filter(t=>t!==actor && active(ctx,t) && !effect(t,"fey-help"))
        if(full)return friends.slice(0,2)
        const foe=enemies(ctx,ignore)[0]
        return foe && friends.length?[friends[0],foe]:[]
    },
    score:({action},ts)=>action.actionSlot==="bonus"?5:ts.length*2,
    run(ctx,ts){
        const full=ctx.action.actionSlot==="action"
        for(const t of full?ts:[ts[0]])attach(ctx,t,{key:"fey-help",foe:full?null:ts[1],anyAttack:full,remaining:1})
    }
}
export const supportPowers={"order-attack":order,"supporting-cry":support,"tandem-help":help}

export function cornered(ctx,t){
    const r=originRule(t,"cornered")
    if(t.currentHP<=0 || t.currentHP*2>t.maxHP || t.cornered || !expend(t,r))return
    const action={id:"cornered",name:"Прижатый к стенке",tags:[],srd:{key:"cornered"}}
    t.cornered=attach({...ctx,actor:t,action,concentrationId:null},t,
        {key:"cornered",remaining:10,bonus:r.bonus,onDetach(){delete t.cornered}})
    ctx.sim.emit(ctx.state,"origin",t,{name:action.name})
}
export function commandLife(ctx,t,missing){
    if(!(missing>0) || (t.lastLiveCommand??-Infinity)+100>ctx.state.round)return 0
    for(const a of ctx.state.liveCommanders){
        const value=mod(a,"cha")
        if(value<missing || a.team!==t.team || !canReact(a) || !active(ctx,a) ||
            a!==t && !nearby(ctx,a,t,a.level>=18?30:a.level>=11?20:10) ||
            !originRule(a,"living-command") || !takeReaction(a))continue
        t.lastLiveCommand=ctx.state.round
        ctx.sim.emit(ctx.state,"origin",a,{targetId:t.id,name:"Команда: жить",amount:value})
        return value
    }
    return 0
}
