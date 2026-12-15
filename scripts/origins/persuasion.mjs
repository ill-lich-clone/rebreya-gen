import {share} from "./rounding.mjs"
import {active,attach,canHear,canReact,canSee,canSpeakCommand,detach,kind,nearby,takeReaction} from "../srd/core.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {contest,check} from "../srd/checks.mjs"
import {treat} from "../srd/restoration.mjs"
import {enemies,maxStrikes} from "./active-common.mjs"
import {originRule,charged,expend} from "./rules.mjs"

const offer=(name,range=30)=>({
    variants:()=>["bonus","replace"],
    data:(_a,_r,v)=>({name:name+(v==="replace"?" · вместо атаки":""),range,actionSlot:v==="bonus"?"bonus":"action"})
})
function after(ctx,t){
    if(ctx.action.actionSlot==="action")ctx.sim.finishAttackAction(ctx,t)
}
const humanoid=t=>kind(t)==="humanoid"
const speak=(ctx,t)=>canSee(ctx,t,ctx.actor) || canHear(ctx,t,ctx.actor,30)
const seen=(ctx,ignore)=>enemies(ctx,ignore).filter(t=>t!==ctx.actor)
const empath={
    ...offer("Эмпат"),
    targets(ctx,ignore){return seen(ctx,ignore).filter(t=>humanoid(t) && !ctx.actor.readThoughts?.has(t)).slice(0,1)},
    score:({actor,action})=>action.actionSlot==="bonus"?8:maxStrikes(actor)>1?5:1,
    run(ctx,[t]){
        const {actor:a}=ctx
        if(contest(ctx,{actor:a,skill:"ins",ability:"wis",advantage:a.emotions?.has(t)},
            {actor:t,skill:"dec",ability:"cha"})){
            const e=attach(ctx,a,{key:"empathy-"+t.id,remaining:1,expireEnd:true,
                onDetach(){a.readThoughts.delete(t)}})
            ;(a.readThoughts??=new Map()).set(t,e)
        }
        after(ctx,t)
    }
}

function mainType(a){
    const scores=new Map()
    for(const x of a.actions){
        if(x.disabled || !x.damageType || !(x.averageDamage>0))continue
        scores.set(x.damageType,Math.max(x.averageDamage,scores.get(x.damageType)??0))
    }
    return [...scores].sort((x,y)=>y[1]-x[1])[0]?.[0]
}
export function deceivedBy(t,a){
    if(!t.duped)return false
    for(const e of t.duped.values())if(e.friends.has(a))return true
    return false
}
export function protectFriend(ctx,d){
    const {actor:t}=ctx
    if(d.automatic)return
    for(const [a,e] of t.duped){
        if(!e.master || d.target===a || d.target.team!==a.team || !canReact(a) || !active(ctx,a) || !nearby(ctx,t,a,30))continue
        const penalty=originRule(a,"propaganda")?3:2
        if(d.attackTotal-penalty>=getArmorClass(d.target,d.cover) || !takeReaction(a))continue
        ctx.sim.emit(ctx.state,"origin",a,{name:"Это не твоё дело",targetId:t.id,amount:-penalty})
        return true
    }
}
function fooled(ctx,a,t){
    const master=!!originRule(a,"deception"),story=originRule(a,"propaganda")
    const e=attach(ctx,t,{key:"duped-"+a.id,master,remaining:master?10:1,friends:new Set([a]),
        onPhase:master?undefined:(next,phase,entry)=>{
            if(phase==="end" && next.actor===a)detach(next,entry)
        },
        onDetach(){
            t.duped.delete(a)
            if(!t.duped.size)delete t.duped
            const rules=story?.protect?a.speechWards:t.inventedWeakness
            rules?.delete(e)
        }})
    ;(t.duped??=new Map()).set(a,e)
    if(story){
        const type=mainType(story.protect?t:a)
        if(!type)return
        const rules=story.protect?(a.speechWards??=new Map()):(t.inventedWeakness??=new Map())
        rules.set(e,{type,value:share(a,a.level)})
    }
}

const sweet={
    ...offer("Сладкие слова"),
    allowed:({actor,state})=>actor.lieTurn!==(state.srdTurn??0) || originRule(actor,"propaganda"),
    targets(ctx,ignore){
        const {actor:a,state}=ctx
        const master=originRule(a,"deception")
        const choices=seen(ctx,ignore).filter(t=>(master || humanoid(t)) && speak(ctx,t))
        const foe=choices.find(t=>!t.duped?.has(a))
        if(foe)return [foe]
        if(master)for(const t of choices){
            const e=t.duped?.get(a)
            const friend=state.combatants.find(b=>b.team===a.team && active(ctx,b) && !e.friends.has(b) &&
                nearby(ctx,a,b,30) && canSee(ctx,a,b) && speak(ctx,b))
            if(friend){ctx.share=e;return [friend]}
        }
        return []
    },
    score:({actor,action,share})=>share?2:action.actionSlot==="bonus"?6:maxStrikes(actor)>1?4:1,
    run(ctx,[t]){
        const {actor:a,state}=ctx
        a.lieTurn=state.srdTurn??0
        if(ctx.share)ctx.share.friends.add(t)
        else if(contest(ctx,{actor:a,skill:"dec",ability:"cha"},{actor:t,skill:"ins",ability:"wis"}))fooled(ctx,a,t)
        after(ctx,ctx.share?undefined:t)
    }
}

function fears(t){
    const out=[]
    for(const c of t.conditions)if(c.id==="frightened" && !c.calmId){
        const source=t.srdEffects?.find(e=>e.actorId===c.sourceCombatantId && e.action?.id===c.sourceActionId &&
            e.condition?.includes("frightened"))
        const dc=c.fearDC || c.endSave?.dc || source?.action?.saveDC
        if(dc>0)out.push({source,condition:c,dc})
    }
    return out
}
const convince={
    ...offer("Уверенный дипломат",120),
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        const {actor:a,state}=ctx
        const list=ctx.afraid=new Map()
        for(const t of state.combatants){
            if(t.team!==a.team || t.dead || t.engaged===false || !t.conditions?.length ||
                !canHear(ctx,t,a,ignore?Infinity:120))continue
            const pending=fears(t)
            if(pending.length)list.set(t,pending)
        }
        return [...list.keys()]
    },
    score:(_ctx,ts)=>ts.length*10,
    run(ctx){
        const dc=Math.min(...[...ctx.afraid.values()].flat().map(x=>x.dc))+1
        const n=check(ctx,ctx.actor,"cha",dc,{skill:"prf"})
        for(const [t,fear] of ctx.afraid)treat(ctx,t,fear.filter(x=>x.dc<n))
        after(ctx)
    }
}
export const persuasion={"sweet-words":sweet,empathy:empath,convince}

export function falseWeakness(t,parts){
    let best=0,part
    const bonuses=new Map()
    for(const {type,value} of t.inventedWeakness.values())bonuses.set(type,(bonuses.get(type)??0)+value)
    for(const p of parts){
        const n=bonuses.get(p.type)
        if(p.amount>0 && n>best){best=n;part=p}
    }
    if(part)part.amount+=best
}

export function charmCheck(ctx,t,missing){
    for(const a of ctx.state.aristocrats){
        const r=originRule(a,"aristocratic-charm")
        const n=Math.max(1,a.abilityMods.cha||0)
        if(a.team!==t.team || missing>n || !charged(a,r) || !active(ctx,a) || !canReact(a) ||
            !canSpeakCommand(a) || !nearby(ctx,t,a,r.range) || !takeReaction(a) || !expend(a,r))continue
        ctx.sim.emit(ctx.state,"origin",a,{name:"Обаяние аристократов",targetId:t.id,amount:n})
        return n
    }
    return 0
}
