import {attach,canSee,canHear,detach,has,inside,nearby,sizeRank} from "./core.mjs"
import {rollSpellDamage} from "./spell-damage.mjs"
import {findSpaces} from "./summon-placement.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"

export function validPassword(value) {
    return value==null || typeof value==="string" && value.length<=64
}

export function planHound(ctx,anchor) {
    const {actor,action}=ctx
    if (!validPassword(action.srd.houndPassword)) return
    const spaces=findSpaces(ctx,anchor,{width:1,height:1})
    if (!spaces) return
    const hound={position:spaces(1)[0],size:{width:1,height:1},team:actor.team,etherealPlane:ethereal(actor),
        senses:{seeInvisibility:30},ignoresIllusions:true,invisible:true,houndOwner:actor.id}
    return {hound,canBite:anchor!==actor && nearby(ctx,hound,anchor,5) && canSee(ctx,hound,anchor)}
}

export const linkedHound=({actor,action})=>actor.srdEffects?.find(e=>e.hound && e.id===action.srd.link)

function recognizes(ctx,entry,t) {
    const word=t.srd?.spokenPassword
    const knows=word ? word===entry.password : entry.friends.has(t.id)
    return knows && t.currentHP>0 && !has(t,"unconscious") && !has(t,"paralyzed") && !has(t,"petrified") &&
        !has(t,"silence") && !has(t,"silenced") && canHear(ctx,entry.hound,t,30)
}

// Track arrivals at the guard, not at its creator. Rechecking a stationary
// visitor neither broadcasts again nor reveals them to the party.
function watch(ctx,entry,visitors) {
    const {sim,state}=ctx
    const {hound,seen,actor,action}=entry
    if (antimagicAt(state,hound)) {
        seen.clear()
        return
    }
    const silent=state.srdZones?.some(e=>e.zone.kind==="silence" && inside(state,e,hound))
    let bark=false,foe
    for (const t of visitors) {
        if (!t.position || t.dead || t.hidden || t.excluded || t.srdIsolated ||
            sim.distance(state,hound,t)>30 || !canSee(ctx,hound,t)) {
            seen.delete(t.id)
            continue
        }
        if (!silent && t!==actor && (t.srd?.sizeRank ?? (t.size.width<1 ? 0 : sizeRank(t)))>0) {
            if (!seen.has(t.id)) {
                seen.add(t.id)
                if (!recognizes(ctx,entry,t)) bark=true
            }
        } else seen.delete(t.id)
        if (!foe && t.team!==actor.team && t.team!=="neutral" && t.currentHP>0 &&
            nearby(ctx,hound,t,5)) foe=t
    }
    if (bark) {
        sim.log(state,actor.name+" — раздаётся лай верного пса")
        sim.emit(state,"bark",actor,{position:{...hound.position}})
        sim.spellSound(state,hound,action,hound.position,120)
    }
    return foe
}

function bite(ctx,entry,t) {
    const {sim,state,roller,roundStats}=ctx,{hound,actor,action,strike}=entry
    hound.team=actor.team
    const cast={...ctx,actor,action,castDamage:entry.castDamage,key:entry.key}
    const first=(formula,critical)=>rollSpellDamage(cast,[{type:"piercing",formula}],critical)[0].amount
    // Use normal attack defenses from the hound's square. Only the totals
    // belong to its maker, not visibility, armor, reactions or on-hit riders.
    sim.resolveAttackDamage(state,hound,t,strike,roller,roundStats,strike,first,{candidates:()=>[]})
    if (hound.damageDealt>0) {
        actor.damageDealt+=hound.damageDealt
        actor.dealtDamageThisRound=true
        hound.damageDealt=0
    }
    actor.kills+=hound.kills
    hound.kills=0
}

function phase(ctx,when,entry) {
    if (when!=="start" && when!=="move") return
    const {actor,hound}=entry
    if (ctx.actor===actor && (!actor.position || ctx.sim.distance(ctx.state,actor,hound)>100)) {
        detach(ctx,entry)
        return
    }
    if (when!=="start" || ctx.actor!==actor) {
        watch(ctx,entry,[ctx.actor])
        return
    }
    const t=watch(ctx,entry,ctx.state.combatants)
    if (t) bite(ctx,entry,t)
}

export function guard(ctx) {
    const {sim,state,actor,action}=ctx
    const hound=Object.assign(new actor.constructor({id:actor.id+"-hound",team:actor.team,name:"Верный пёс"}),ctx.summonPlan.hound)
    const friends=new Set(state.combatants.filter(t=>t.team===actor.team).map(t=>t.id))
    const entry=attach(ctx,actor,{hound,friends,password:action.srd.houndPassword || null,seen:new Set(),
        onPhase:phase,
        onDetach(next,e) {next.state.srdHounds?.delete(e)}})
    hound.id=hound.baseId=entry.id
    entry.strike={...action,type:"attack",range:5,damageType:"piercing",
        damageFormula:"4d8",damageParts:[{type:"piercing",formula:"4d8",magical:true}],
        attackBonus:(action.srd.castMod ?? actor.srd.mod)+actor.proficiencyBonus,tags:["spell","melee","msak"]}
    entry.follow=new action.constructor({id:entry.id+"-end",name:action.name+" · Завершить",sourceId:action.sourceId,
        type:"srd",actionSlot:"action",tags:["feature","dismiss-hound"],srd:{key:"dismiss-hound",link:entry.id}})
    actor.actions.push(entry.follow)
    ;(state.srdHounds??=new Set()).add(entry)
    sim.emit(state,"hound",actor,{position:{...hound.position}})
    watch(ctx,entry,state.combatants)
}

export function alertHounds(sim,state,visitors=state.combatants) {
    for (const e of state.srdHounds) watch({sim,state},e,visitors)
}
