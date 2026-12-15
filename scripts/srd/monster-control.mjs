import {preservesLife} from "../origins/auras.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {applyCondition,attach,heal,canSee,detach,effect,kind,protectedFromControl,save} from "./core.mjs"
import {syncControl} from "./domination.mjs"

const vampire="vampire-charm",fiend="fiend-charm",enslave="aboleth-enslave"
const separated=(a,b)=>!!a.srdBanished!==!!b.srdBanished || ethereal(a)!==ethereal(b) ||
    !!effect(a,"demiplane")!==!!effect(b,"demiplane")

export function controlTarget(ctx,target) {
    const {actor,action,state}=ctx,key=action.srd.key
    if (!target.currentHP || actor===target || target.srdOrder || target.srdFeyCharm ||
        key!==enslave && kind(target)!=="humanoid" || protectedFromControl(ctx,target,"charmed") ||
        separated(actor,target) || !canSee(ctx,actor,target)) return false
    if (key===vampire) return canSee(ctx,target,actor)
    return key!==fiend || !(actor.srdFiendImmune?.get(target)>state.round)
}

function immune(actor,target,state) {
    ;(actor.srdFiendImmune??=new Map()).set(target,state.round+14400)
}

function retry(ctx,entry) {
    const {actor,target,action}=entry
    const roller=ctx.roller??ctx.state.turn?.roller??ctx.state.roller??entry.roller
    if (save({...ctx,actor,action,roller,castSaves:undefined},target,action.saveAbility,action.saveDC,{action}))
        detach(ctx,entry)
}

function maintain(ctx,phase,e) {
    const {actor,target}=e
    if (ctx.actor!==actor && ctx.actor!==target) return
    if (actor.dead || target.dead || actor.excluded || target.excluded ||
        e.key!==fiend && separated(actor,target)) return detach(ctx,e)
    if (e.key===enslave && !(e.distantSave>ctx.state.round) && ctx.sim.distance(ctx.state,actor,target)>=5280) {
        e.distantSave=ctx.state.round+14400
        retry(ctx,e)
    }
}

function release(ctx,e) {
    const {actor,target}=e
    actor.srdCharmed.delete(e)
    if (target.srdFeyCharm===e) delete target.srdFeyCharm
    if (target.srdOrder===e) delete target.srdOrder
    if (e.key===fiend) immune(actor,target,ctx.state)
}

function harm(ctx,entry,damage) {
    if (entry.key!==vampire && !damage || entry.key===vampire &&
        (ctx.environmental || ctx.actor.team!==entry.actor.team)) return
    retry(ctx,entry)
}

export function castControl(ctx,target) {
    const {actor,action,state,key}=ctx
    if (save(ctx,target,action.saveAbility,action.saveDC,{action})) {
        if (key===fiend) immune(actor,target,state)
        return
    }
    if (!applyCondition(ctx,target,"charmed")) return
    if (key===fiend && actor.srdCharmed)
        for (const old of actor.srdCharmed) if(old.key===key) detach(ctx,old)
    const entry=attach(ctx,target,{roller:ctx.roller,planeBound:key!==fiend,onPhase:maintain,onDetach:release,onHarm:harm})
    ;(actor.srdCharmed??=new Set()).add(entry)
    target.srdFeyCharm=entry
    if (key===vampire) {
        entry.follow=new action.constructor({id:action.id+"-release-"+target.id,
            name:"Прекратить очарование ("+target.name+")",type:"srd",range:0,tags:["feature"],
            actionSlot:"bonus",srd:{key:"fey-charm-release"}})
        actor.actions.push(entry.follow)
    } else {
        entry.team=target.team
        ;(state.dominations??=new Set()).add(entry)
        syncControl(state)
    }
}

export function drainLife(ctx,target,action,parts,applied) {
    const drain=action.srd.drain
    const amount=drain==="bite" ? Math.min(applied,parts?.find(p=>p.type==="necrotic")?.adjusted??0) : applied
    if (!amount) return false
    if (action.srd.clayDC) {
        if (save({...ctx,action},target,"con",action.srd.clayDC)) return false
    } else if (drain!=="kiss") heal(ctx,ctx.actor,amount)
    if (drain==="psychic" || preservesLife(target)) return false
    const fatal=amount>=target.maxHP
    const key=action.srd.clayDC ? "clay-wound" : "monster-drain"
    const old=effect(target,key)
    if (old) old.hpLoss+=amount
    else attach({...ctx,action},target,{key,hpLoss:amount,remaining:Infinity})
    ctx.sim.refreshMaximumHP(target)
    if (fatal) target.currentHP=0
    return fatal
}
