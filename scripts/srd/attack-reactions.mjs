import { active, attach, canSee, damage, detach, isWeapon, isolate, kind, knows, mod, nearby, takeReaction, usePool, canReact } from "./core.mjs"
import { shotsLeft } from "./weapon-skills.mjs"

export const ownTurn=(state,actor)=>!state.turn?.actor || state.turn.actor===actor

// Use the modifier to convert a miss only when it suffices. Otherwise it is
// still available on a later hit, including a hit made with a spell attack.
export function foeSlayer({actor,state},target,shortfall=0) {
    if (!knows(actor,"foe-slayer") || !ownTurn(state,actor) || actor.srdSlayerTurn===(state.srdTurn ?? 0)) return 0
    const wis=mod(actor,"wis")
    if (wis<=0 || shortfall>wis) return 0
    const enemy=kind(target)
    if (![1,6,14].some(n=>actor.srd.choices?.["favoredEnemy-"+n]===enemy)) return 0
    actor.srdSlayerTurn=state.srdTurn ?? 0
    return wis
}

const hurlKey="hurl-through-hell"
export function hurlPool(actor,target) {
    if (knows(actor,hurlKey) && actor.team!==target.team && !target.srdIsolated)
        return actor.srd.poolKeys?.[hurlKey]
}

export function hurl(ctx,target) {
    const {actor,state}=ctx
    const key=hurlKey, pool=hurlPool(actor,target)
    if (!pool || !usePool(actor,pool)) return
    // This is a class feature, even when a spell hit triggered it. The
    // damage on return is neither another attack nor a concentration effect.
    const action={id:key,name:"Hurl Through Hell",type:"effect",tags:["feature"],srd:{key}}
    const next={...ctx,action,concentrationId:null}
    const start=state.round
    const entry=attach(next,target,{key,remaining:1,expireEnd:true,
        onPhase(turn,phase,entry) {
            if (actor.dead && phase==="start" && state.round>start) detach(turn,entry)
        }})
    isolate(entry,ctx,turn=>{
        if (kind(target)!=="fiend" && !target.dead) {
            const roller=turn.roller ?? ctx.roller
            damage({...next,roller,roundStats:turn.roundStats ?? ctx.roundStats},target,roller.roll("10d10"),"psychic")
        }
    })
}

export function recordDefense(state,target,actor) {
    if (!knows(target,"multiattack-defense")) return
    if (!target.srdDefense || target.srdDefense.turn!==state.srdTurn)
        target.srdDefense={turn:state.srdTurn,sources:new Set()}
    target.srdDefense.sources.add(actor.id)
}

const hasShot=(actor,action)=>!action.srd?.ammunition || shotsLeft(actor,action)>0

export function adjacentReaction(ctx,target,action,missed,attackPart) {
    const {actor,state,roller,sim,roundStats}=ctx
    if (!roller || !action || actor.houndOwner || target.dead || target.team===actor.team) return
    const part=attackPart ?? action.attacks?.[0] ?? action
    if (knows(actor,"horde-breaker") && isWeapon(action) && ownTurn(state,actor) && actor.srdHordeTurn!==(state.srdTurn ?? 0)
        && active(ctx,actor) && hasShot(actor,action)) {
        const valid=t=>t!==target && t.team===target.team && active(ctx,t) &&
            nearby(ctx,target,t,5) && sim.canTarget(state,actor,t,action)
        const other=state.combatants.find(valid)
        if (other) {
            actor.srdHordeTurn=state.srdTurn ?? 0
            sim.resolveAttackDamage(state,actor,other,action,roller,roundStats,part,null,
                {candidates:()=>state.combatants.filter(valid)})
        }
    }
    if (!canReact(target) || !active(ctx,target)) return
    if (knows(target,"giant-killer") && (actor.size?.width>=2 || actor.srd?.sizeRank>=3) && canSee(ctx,target,actor) && nearby(ctx,actor,target,5)) {
        const weapon=sim.reactionAttack(state,target,actor,null,true)?.action ??
            target.actions.find(a=>a.type==="attack" && a.actionSlot==="action" && !a.components.length &&
                isWeapon(a) && sim.isActionAvailable(a,state.options,target) && sim.canTarget(state,target,actor,a))
        if (weapon && sim.consumeAttackReaction(target,weapon,"Убийца великанов")) {
            sim.resolveAttackDamage(state,target,actor,weapon,roller,roundStats,weapon.attacks[0],null,{candidates:()=>[]})
        }
    } else if (missed && target.team!==actor.team && knows(target,"stand-against-the-tide") &&
        (part.tags?.includes("melee") || action.tags?.includes("melee")) && !part.tags?.includes("ranged")) {
        const other=state.combatants.find(t=>t!==actor && t.team===actor.team && active(ctx,t) && sim.canTarget(state,actor,t,action))
        if (other) {
            takeReaction(target)
            sim.resolveAttackDamage(state,actor,other,action,roller,roundStats,part)
        }
    }
}
