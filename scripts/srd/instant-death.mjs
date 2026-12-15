import {applyCondition,attach,detach,effect,originalTeam,save,usePool} from "./core.mjs"

export function kill(ctx,target) {
    if (target.dead) return false
    const ward=effect(target,"death-ward")
    if (ward) {
        detach(ctx,ward)
        return false
    }
    const {state,sim}=ctx
    target.currentHP=0
    target.fellToZero=true
    target.firstDropRound ||= state.round
    if (!target.summonedById && !target.srdFamiliarOf && !target.srdBoundUndeadOf &&
        originalTeam(target)==="party" && !state.firstPartyDropRound) {
        state.firstPartyDropRound=state.round
        ctx.roundStats.firstPartyDrop=true
    }
    delete target.srdRegenerating
    sim.finishDeath(ctx,target,false,true)
    if (target.concentration) sim.endConcentration(state,target,{reason:"death"})
    ctx.event({...ctx,actor:target},"drop")
    return true
}

export function magicSave(ctx,target,ability,dc) {
    const action={...ctx.action,srd:{...ctx.action.srd,magical:true}}
    return save({...ctx,action},target,ability,dc)
}

export function takeLife(ctx,target,blade) {
    const {actor}=ctx
    if (target.dead || !(actor.pools[blade.pool]>0) || magicSave(ctx,target,"con",blade.dc)) return
    if (kill(ctx,target)) usePool(actor,blade.pool)
}

export function maceOutcome(ctx,target,mace,natural) {
    if (!mace.active || !mace.formula || target.dead || target.currentHP>25) return
    const kind=target.srd?.kind || target.creatureType
    if (mace.key==="mace-of-smiting") {
        if (natural && kind==="construct") kill(ctx,target)
    } else if (mace.dc && (kind==="fiend" || kind==="undead")) {
        if (!magicSave(ctx,target,"wis",mace.dc)) kill(ctx,target)
        else {
            const key="mace-of-disruption"
            const action={...ctx.action,srd:{...ctx.action.srd,magical:true,control:"frightened"}}
            const previous=effect(target,key)
            if (previous?.actor===ctx.actor) detach(ctx,previous)
            if (applyCondition(ctx,target,"frightened",action))
                attach({...ctx,action},target,{key,condition:"frightened",remaining:1,expireEnd:true})
        }
    }
}
