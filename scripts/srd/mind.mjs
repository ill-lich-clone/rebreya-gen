import {resistsCondition} from "../origins/fear.mjs"
import { applyCondition, attach, putToSleep, canSee, detach, effect, has, nearby, protectedFromControl, save } from "./core.mjs"

// Derived bonuses already contain proficiency and any Foundry effects. Apply
// just the modifier delta, then restore only fields that this spell changed.
export function feeblemind(ctx,target) {
    const entry=attach(ctx,target,{remaining:30*14400})
    const undo=[]
    const change=(object,key,value)=>{
        const had=Object.hasOwn(object,key), prior=object[key]
        if (prior===value) return
        object[key]=value
        undo.push(()=>{ if (object[key]===value) {
            if(had) object[key]=prior
            else delete object[key]
        }})
    }
    const mental=["int","cha"]
    const srd=target.srd
    for (const ability of mental) {
        const prior=target.abilityMods[ability] || 0
        const delta=-5-prior
        change(target.abilityMods,ability,-5)
        change(target.saveBonuses,ability,(target.saveBonuses[ability] ?? prior)+delta)
        if (!srd) continue
        for (const skill of Object.values(srd.skills || {})) {
            if (skill.ability===ability) change(skill,"total",skill.total+delta)
        }
        if (ability===srd.ability) {
            change(srd,"mod",-5)
            change(srd,"spellDC",srd.spellDC+delta)
        }
    }
    if (srd) {
        change(srd,"intelligence",1)
        change(srd,"languages",[])
        change(srd,"otherLanguages",false)
        if (srd.skills?.inv) change(srd,"investigation",srd.skills.inv.total)
    }
    entry.onDetach=()=>{for(const restore of undo) restore()}
}

// A new casting ends all recipients of the previous Foresight. Twinning a
// single casting does not end the effect on its first recipient.
export function foresee(ctx,entry) {
    const {actor}=ctx
    if (!ctx.foresight) {
        if (actor.srdForesight) for (const old of actor.srdForesight) detach(ctx,old)
        ctx.foresight=actor.srdForesight=new Set()
    }
    const group=ctx.foresight
    group.add(entry)
    entry.onDetach=()=>{
        group.delete(entry)
        if (actor.srdForesight===group && !group.size) delete actor.srdForesight
    }
}

const eligible=(ctx,target,id)=>!resistsCondition(ctx.actor,target,id) && !protectedFromControl(ctx,target,id)

export function presenceEligible(ctx,target) {
    return !(target.srdPresenceImmunity?.get(ctx.actor.id)>ctx.state.round) &&
        (eligible(ctx,target,"frightened") || eligible(ctx,target,"charmed"))
}
export function controlDuration(ctx) {
    const {key,slot,rule}=ctx
    if (key==="dominate-monster") return slot>=9 ? 4800 : 600
    if (key==="dominate-person" || key==="dominate-beast")
        return [10,100,600,4800][Math.max(0,Math.min(3,slot-(key==="dominate-beast"?4:5)))]
    if (key==="bestow-curse") return slot>=9 ? Infinity : slot>=7 ? 14400 : slot>=5 ? 4800 : slot===4 ? 100 : 10
    return rule.rounds ?? 10
}

export function interruptMemory(ctx,target) {
    if (!target.srdEffects?.length || !ctx.action?.tags?.includes("spell")) return
    const memory=effect(target,"modify-memory")
    if (memory) detach(ctx,memory)
}

export function setCurse({actor,action},entry) {
    const {target}=entry
    const many=a=>a.actions.some(x=>!x.disabled && x.type==="attack" && x.attacks?.length>1)
    if (actor.currentHP*3<=actor.maxHP && target.actions.some(a=>a.type==="attack")) entry.vsCaster=true
    else if (many(target)) {
        entry.onPhase=(turn,phase)=>{
            if (phase!=="start" || turn.actor!==target || !turn.sim.canAct(target) ||
                save({...turn,actor,action},target,"wis")) return
            target.actionSlotsRemaining=Math.max(0,(target.actionSlotsRemaining ?? 1)-1)
            turn.sim.log(turn.state,target.name+" теряет действие из-за проклятия")
        }
    } else if (many(actor)) entry.necrotic=true
    else {
        const spell=actor.actions.find(a=>a.id!==action.id && !a.disabled && a.saveAbility && a.tags.includes("spell"))
        entry.ability=spell?.saveAbility || "wis"
    }
}

// The caster owns the lifetime of every late arrival and repeat target.
// Detaching a victim on a save does not cancel the remaining casting.
function bind(anchor,entry) {
    if (!anchor.bound) {
        anchor.bound=new Set()
        anchor.onDetach=turn=>{
            for (const value of anchor.bound) detach(turn,value)
        }
    }
    anchor.bound.add(entry)
    entry.onDetach=()=>anchor.bound.delete(entry)
}

export function castPresence(ctx,targets) {
    const {actor,action}=ctx
    const count=id=>targets.reduce((n,t)=>n+Number(eligible(ctx,t,id)),0)
    const condition=count("frightened")>=count("charmed") ? "frightened" : "charmed"
    const key="draconic-presence-"+actor.id
    const source={...action,srd:{...action.srd,control:condition}}
    attach(ctx,actor,{condition:"",onPhase(turn,phase,aura) {
        const target=turn.actor
        if (phase!=="start" || actor.team===target.team || target.team==="neutral" || target.dead ||
            target.srdPresenceImmunity?.get(actor.id)>turn.state.round || !nearby(turn,actor,target,60)) return
        const next={...turn,actor,action:source,concentrationId:aura.concentrationId}
        if (!eligible(next,target,condition)) return
        const previous=effect(target,key)
        if (save(next,target,"wis")) {
            ;(target.srdPresenceImmunity ??= new Map()).set(actor.id,turn.state.round+14400)
            if (previous) detach(turn,previous)
        } else if (!previous && applyCondition(next,target,condition)) {
            bind(aura,attach(next,target,{key,condition,remaining:Infinity}))
        }
    }})
}

export function canUseGaze(ctx,target) {
    const entry=effect(target,"eyebite")
    const anchor=effect(ctx.actor,"eyebite")
    if (entry && !entry.follow || !canSee(ctx,ctx.actor,target)) return false
    return !(ctx.action.srd.follow && anchor?.resisted?.has(target.id))
}

export function castGaze(ctx,target) {
    const {actor}=ctx
    const anchor=effect(actor,"eyebite")
    if (!anchor?.follow) return
    const resisted=()=>{(anchor.resisted ??= new Set()).add(target.id)}
    const sleep=!target.srd?.features?.["fey-ancestry"] && !target.srd?.features?.["no-sleep"] && eligible(ctx,target,"unconscious") && !has(target,"unconscious")
    const panic=!sleep && eligible(ctx,target,"frightened") && !has(target,"frightened")
    const condition=sleep ? "unconscious" : panic ? "frightened" : ""
    const action={...ctx.action,srd:{...ctx.action.srd,control:condition}}
    const next={...ctx,action}
    if (save(next,target,"wis")) return resisted()
    if (panic && !applyCondition(next,target,condition)) return
    const entry=sleep ? putToSleep(next,target,{remaining:Infinity}) : attach(next,target,{condition,remaining:Infinity})
    if (!entry || entry.removed) return
    bind(anchor,entry)
    if (panic) {
        entry.directive="fear"
        entry.onPhase=(turn,phase)=>{
            if (phase==="move" && turn.actor===target && turn.sim.distance(turn.state,actor,target)>=60 &&
                !canSee(turn,target,actor)) detach(turn,entry)
        }
    } else if (!sleep) {
        entry.sickened=true
        entry.onPhase=(turn,phase)=>{
            if (phase==="end" && turn.actor===target && save({...turn,actor,action},target,"wis")) {
                resisted()
                detach(turn,entry)
            }
        }
    }
}
