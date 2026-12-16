import {wardsFor} from "./protective-items.mjs"
import {waterJetFall} from "../origins/genasi.mjs"
import {safeFall} from "./enhance-ability.mjs"
import { suspendMovement } from "./movement-effects.mjs"
import { applyCondition, attach, counter, damage, detach, effect, knows, level, nearby, spendReaction, takeReaction, canReact } from "./core.mjs"

export const airborne = actor => actor.flying || effect(actor, "levitate") || effect(actor, "fly") || effect(actor, "gaseous-form")

const impactAction={id:"fall",name:"Падение",tags:[],environmental:true}
const ringAction={id:"feather-ring",name:"Кольцо падения пёрышком",tags:["magicItem"],srd:{key:"feather-ring"}}

function move(ctx,target,elevation) {
    if (target.position.elevation===elevation) return
    target.position={...target.position,elevation}
    ctx.sim.moved(ctx.state,target,ctx.roller,ctx.roundStats,0)
}

export function impact(ctx,target,height) {
    const glide=target.srd?.origins?.rules.glide?.[0]
    const ring=wardsFor(target)?.fall
    if(glide && height>=10 && ctx.sim.canAct(target) && !ring){
        if(!glide.reaction)height=Math.max(0,height-100)
        else if(takeReaction(target))return
    }
    if(target.srd?.origins?.rules?.["element-burst"] && !ring)height=waterJetFall(ctx,target,height)
    const dice=Math.min(20,Math.floor(height/10))
    if (target.dead || !dice || ring || safeFall(ctx,target,height)) return
    let amount=ctx.roller.roll(dice+"d6")
    if (knows(target,"slow-fall") && ctx.sim.canAct(target) && takeReaction(target))
        amount=Math.max(0,amount-5*(!target.srd?.classes?.monk && target.srd?.origins?.rules["slow-fall"]?target.proficiencyBonus:level(target,"monk")))
    if (amount && damage(ctx,target,amount,"bludgeoning",1,impactAction)>0 && !target.dead)
        applyCondition(ctx,target,"prone",impactAction)
}

function drop(ctx,target,floor,protection) {
    const height=target.position.elevation-floor
    if (target.dead || target.srdIsolated || height<=0 || airborne(target)) return
    if (!protection || height<=60) {
        move(ctx,target,floor)
        if (!protection) impact(ctx,target,height)
        return
    }
    const {actor,action,slot}=protection
    const entry=attach({...ctx,actor,action,slot,concentrationId:null},target,{
        key:"feather-fall",remaining:action===ringAction ? Math.ceil(height/60) : 10,
        onPhase(turn,phase,slow) {
            if (phase!=="start" || turn.actor!==target || target.srdIsolated) return
            if (!airborne(target)) move(turn,target,Math.max(floor,target.position.elevation-60))
            if (target.position.elevation<=floor || airborne(target)) detach(turn,slow)
        },
        onDetach(turn) {
            if (target.position.elevation<=floor || airborne(target)) return
            drop({...ctx,...turn,actor,action,roller:turn.roller ?? ctx.roller,roundStats:turn.roundStats ?? ctx.roundStats},target,floor)
        }
    })
    if (!entry.removed) move(ctx,target,target.position.elevation-60)
}

// One reaction may catch several creatures falling at the same time.
export function settleFalls(ctx,raised,reverse=true) {
    const {state}=ctx
    for (const {victim,lift} of raised) if (lift) suspendMovement(victim,lift,false)
    const protectedTargets=new Map()
    const drops=({victim,floor})=>!victim.dead && !victim.srdIsolated &&
        victim.position.elevation>floor && !airborne(victim) && !effect(victim,"feather-fall")
    const eligible=row=>drops(row) && row.victim.position.elevation-row.floor>=10 &&
        !safeFall(ctx,row.victim,row.victim.position.elevation-row.floor)
    if (reverse) for (const row of raised) if (wardsFor(row.victim)?.fall && eligible(row))
        protectedTargets.set(row.victim,{actor:row.victim,action:ringAction,slot:0})
    if (reverse) for (const caster of state.combatants) {
        if (!canReact(caster) || !knows(caster,"feather-fall")) continue
        // A fall within 60 ft triggers the reaction. Only then can a
        // wider spell reach other creatures falling at the same time.
        if (!raised.some(t=>drops(t) && nearby(ctx,caster,t.victim,60))) continue
        const distant=knows(caster,"distant-spell")
        const falling=raised.filter(t=>eligible(t) && t.victim.team===caster.team &&
            state.world?.lineOfEffect?.(caster,t.victim)!==false &&
            !protectedTargets.has(t.victim) && nearby(ctx,caster,t.victim,distant ? 120 : 60))
            .sort((a,b)=>a.victim.currentHP-b.victim.currentHP)
        if (!falling.length) continue
        const far=distant && falling.slice(0,5).some(t=>!nearby(ctx,caster,t.victim,60))
        const onlyFar=far && !falling.some(t=>nearby(ctx,caster,t.victim,60))
        const use=spendReaction(ctx,caster,"feather-fall",far && "distant-spell",onlyFar ? a=>a.range>=120 : null)
        if (!use || counter({...ctx,actor:caster},use.action,use.slot)) continue
        const legal=far && use.action.range<120 ? falling.filter(t=>nearby(ctx,caster,t.victim,60)) : falling
        for (const row of legal.slice(0,5)) protectedTargets.set(row.victim,{...use,actor:caster})
    }
    for (const {victim,floor} of raised) {
        if (victim.dead || victim.srdIsolated || airborne(victim)) continue
        if (!reverse) move(ctx,victim,floor)
        else drop(ctx,victim,floor,protectedTargets.get(victim))
    }
}
