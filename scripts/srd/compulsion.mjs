import {effectSuppressed} from "../scene/space-guards.mjs"
import {spellSlow} from "./movement-effects.mjs"
import { gridDirections } from "../scene/path.mjs"
import { dropHeld } from "./objects.mjs"
import { applyCondition, detach, effect, has, inside, nearby, save } from "./core.mjs"
import { grappleContest,escapeDC } from "./checks.mjs"

// Turning is a distinct effect. Immunity to frightened does not prevent it.
const turning = new Set(["channel-divinity-turn-undead", "channel-divinity-turn-the-unholy"])
export const isTurning = key => turning.has(key)
const commands=new Set(["halt","grovel","drop","flee","approach"])
export function commandWord(ctx,targets) {
    const {actor,action,state}=ctx
    const canFall=targets.every(t=>!t.conditionImmunities.includes("prone") && !has(t,"prone") && !t.flying)
    if (action.srd.wandCommand) return canFall?"grovel":"flee"
    if (commands.has(action.srd.commandWord)) return action.srd.commandWord
    if (targets.every(t=>t.srdHold || t.srd?.heldObjects?.some(o=>!t.srdDropped?.has(o.sourceId)))) return "drop"
    if (actor.currentHP*3<actor.maxHP && targets.every(t=>nearby(ctx,actor,t,10))) return "flee"
    if (canFall && targets.some(t=>state.combatants.some(c=>c!==actor && c.team===actor.team && !c.dead &&
        c.engaged!==false && nearby(ctx,c,t,5) && c.actions.some(a=>a.tags.includes("melee"))))) return "grovel"
    if (actor.actions.some(a=>a.tags.includes("melee")) && targets.every(t=>!nearby(ctx,actor,t,10))) return "approach"
    return "halt"
}

// Only authored hazards and damaging spell areas can be known from this scene.
// A creature already inside the area must still be allowed to leave.
export function avoidDanger(state,actor,arrival=false,descentFrom=null) {
    const areas=state.srdZones?.filter(z=>!z.removed && z.rule?.damage && (arrival || !inside(state,z,actor)))
    const hazards=state.world?.hazards
    if (!hazards?.length && !areas?.length) return null
    return p=>{
        // For a vertical descent, a thin region may be between two grid
        // elevations. Test its actual lower boundary along that segment.
        if (hazards?.some(r=>r.contains(p) || descentFrom!=null && r.bottom!=null &&
            r.bottom>p.elevation && r.bottom<=descentFrom && r.contains({...p,elevation:r.bottom}))) return true
        if (!areas?.length) return false
        const candidate={size:actor.size,depth:actor.depth,flying:actor.flying,srdEffects:actor.srdEffects,position:{x:p.x-p.w,y:p.y-p.h,elevation:p.elevation,levelId:p.levelId}}
        return areas.some(z=>{
            if (descentFrom!=null) {
                const center=z.zone.position?.elevation ?? 0
                candidate.position.elevation=Math.max(p.elevation,Math.min(center,descentFrom))
            }
            return inside(state,z,candidate)
        })
    }
}

export function markCompulsion(entry,word) {
    const { key, target, action } = entry
    if (key === "command") {
        entry.directive = word ?? "halt"
        entry.expireOnTarget = true
    }
    if (key === "confusion") blockReactions(entry)
    if (key === "fear") entry.directive = "fear"
    if (turning.has(key) || key === "wand-fear-cone" || key==="mace-of-terror") entry.directive = "retreat"
    const slow=key==="slow" || key==="slowing-breath" || key==="stone-golem-slow"
    if (entry.directive !== "retreat" && !slow) return
    if (slow) target.srdSlowed=true
    if (entry.directive==="retreat") entry.expireOnTarget=true
    blockReactions(entry)
}

export function blockReactions(entry) {
    const {target,key}=entry
    entry.blocksReactions = true
    lockReactions(target)
    entry.onDetach = () => {
        if (key==="slow" && !entry.slowMuted) target.AC+=2
        if (key==="fetid-poison") delete target.srdFetid
        if ((key==="slow" || key==="slowing-breath" || key==="stone-golem-slow") &&
            !target.awakeAtZero && !effect(target,"slow") && !effect(target,"slowing-breath") && !effect(target,"stone-golem-slow"))
            delete target.srdSlowed
        if (target.srdEffects?.some(e => e.blocksReactions && !effectSuppressed(target,e))) return
        if (target.srdSavedReaction===undefined) return
        target.reactionAvailable = target.srdSavedReaction
        delete target.srdSavedReaction
    }
}

// A suppressed ban must neither consume a saved reaction nor refund a spent one.
export function syncControl(target) {
    let slow=false,slowed=false,locked=false,changed=false
    for (const e of target.srdEffects ?? []) {
        if (!e.blocksReactions) continue
        const muted=effectSuppressed(target,e)
        if (e.magical && !e.antimagicImmune) changed=true
        if (e.key==="slow" && !!e.slowMuted!==muted) {
            target.AC+=muted ? 2 : -2
            e.slowMuted=muted
        }
        if (e.key==="slow" || e.key==="slowing-breath" || e.key==="stone-golem-slow") {
            slow=true
            if (!muted) slowed=true
        }
        if (!muted) locked=true
    }
    if (!changed) return
    if (slow) {
        if (slowed || target.awakeAtZero) target.srdSlowed=true
        else delete target.srdSlowed
    }
    if (locked) lockReactions(target)
    else if (target.srdSavedReaction!==undefined) {
        target.reactionAvailable=target.srdSavedReaction
        delete target.srdSavedReaction
    }
}

export function delaySpell(ctx,slot) {
    const {actor,action,roller,sim,state}=ctx
    if (!spellSlow(actor) || action.actionSlot!=="action" || !action.tags.includes("spell") ||
        action.srd?.follow || action.srd?.castTurns>1 || roller.d20()<11) return false
    // Hold only the spell and its actual price. Never retain the old turn,
    // roller, target list or round statistics across turns.
    actor.srdDelayedSpell={action,slot}
    sim.log(state,actor.name+" — Замедление задерживает "+action.name+" до следующего хода")
    sim.emit(state,"casting",actor,{action:action.name,delayed:true})
    return true
}

// A new turn refreshes the underlying reaction. Removing the last source of
// suppression must not refund a reaction already spent before the effect.
export function lockReactions(target) {
    target.srdSavedReaction = Boolean(target.srdSavedReaction || target.reactionAvailable)
    target.reactionAvailable = false
}

export function confusionTurn({state,actor,roller,sim}) {
    if (actor.srdDisease?.key!=="mindfire" && !effect(actor,"confusion")) return false
    lockReactions(actor)
    const roll=roller.die(10)
    if (roll>8) return false
    actor.actionSlotsRemaining=0
    actor.bonusSpent=true
    if (state.turn) {
        state.turn.confusion=roll
        state.turn.compelled=true
    }
    sim.log(state,actor.name+" — Смятение, к10 = "+roll)
    return true
}

// The follow-up belongs to this casting. It gives one direction to everyone
// still affected, even after the caster and the targets have moved apart.
export function tieCompulsion(ctx,entry) {
    const anchor=effect(ctx.actor,"compulsion")
    if (!anchor?.follow || anchor.concentrationId!==entry.concentrationId) return
    ;(anchor.bound ??= new Set()).add(entry)
    entry.onDetach=turn=>{
        anchor.bound.delete(entry)
        if (!anchor.bound.size) detach(turn,anchor)
    }
}

export function directCompulsion({state,actor,sim},targets) {
    let x=0,y=0
    for (const t of targets) {
        x+=t.position.x-actor.position.x
        y+=t.position.y-actor.position.y
    }
    let best=-Infinity,vector
    for (const d of gridDirections(state.world?.grid ?? {type:1})) {
        const score=(x*d[0]+y*d[1])/Math.hypot(...d)
        if (score>best) {best=score;vector=d}
    }
    for (const target of targets) effect(target,"compulsion").direction=vector
    sim.emit(state,"direction",actor,{dx:vector[0],dy:vector[1],count:targets.length})
}

export function takeDirection(ctx) {
    const {actor}=ctx
    const entry=effect(actor,"compulsion")
    if (!entry?.direction) return
    const vector=entry.direction
    delete entry.direction
    ctx.direction={entry,vector}
}

export function completeDirection(ctx) {
    const {actor,state,sim,roller,roundStats,direction:{entry,vector}}=ctx
    if (entry.removed || ctx.compelled || !sim.canAct(actor) || actor.srdIsolated) return
    ctx.compelled=true
    sim.moveInDirection(state,actor,roller,roundStats,vector,true)
    if (!entry.removed && !actor.dead && save({...ctx,actor:entry.actor,action:entry.action},actor,"wis")) detach(ctx,entry)
}

export function directiveFor(actor) {
    return actor.srdEffects?.find(e => e.directive && !effectSuppressed(actor,e) && (!e.condition || has(actor,e.condition)))
}

export function obeyCommand(ctx, entry) {
    if (entry.directive==="drop") {
        dropHeld(ctx,ctx.actor)
        ctx.sim.log(ctx.state,ctx.actor.name+" бросает предметы по приказу")
        return
    }
    if (entry.directive === "grovel") {
        applyCondition({...ctx, actor:entry.actor, action:entry.action},ctx.actor,"prone")
    }
    ctx.sim.log(ctx.state,ctx.actor.name + (entry.directive === "grovel" ? " падает ничком по приказу" : " останавливается по приказу"))
}

export function freeAlly(ctx){
    const {actor,sim,state}=ctx
    for(const hold of state.originTethers){
        const ally=hold.target
        if(ally.team!==actor.team || ally===actor || ally.dead || !ally.currentHP ||
            ally.currentHP*4>ally.maxHP && !(hold.vines && ally.currentHP<=hold.actor.level) ||
            sim.distance(state,actor,ally)>5 || state.world && !state.world.lineOfEffect(actor,ally))continue
        const ok=grappleContest(ctx,actor,hold.actor)
        actor.actionUses.Escape=(actor.actionUses.Escape||0)+1
        if(ok)detach(ctx,hold)
        sim.emit(state,"origin",actor,{targetId:ally.id,name:ok?"Союзник освобождён":"Не удалось освободить союзника"})
        return hold
    }
}
export function escapeHold(ctx) {
    const { actor, sim, state } = ctx
    const hold = effect(actor,"grapple") ?? actor.chainTether
    if (!hold) return false
    const success = hold.escapeDC ? escapeDC(ctx,actor,hold.escapeDC,hold.actor) : grappleContest(ctx,actor,hold.actor,true)
    actor.actionUses.Escape = (actor.actionUses.Escape || 0) + 1
    if (success) detach(ctx,hold)
    sim.log(state,actor.name + (success ? " вырывается из захвата" : " не удаётся вырваться из захвата"))
    return true
}
