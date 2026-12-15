import {applyCondition,attach,detach,has,kind,protectedFromControl,save} from "./core.mjs"

export function hearsMelody(ctx,t) {
    const {state,actor}=ctx
    return !actor.srdSong && !t.srdLured && (kind(t)==="humanoid" || kind(t)==="giant") &&
        !(t.srdSongImmunity?.get(actor)>state.round) && !protectedFromControl(ctx,t,"charmed")
}
export function immuneToSong(state,source,target) {
    ;(target.srdSongImmunity??=new Map()).set(source,state.round+14400)
}

export function lure(ctx,target) {
    const {actor,action,state}=ctx
    const sim=ctx.sim
    let song=actor.srdSong
    if (!song) {
        const bonus=action.srd.continueSong
        song=actor.srdSong={
            entries:new Set(),
            continuation:bonus && Object.assign(action.clone(),{id:bonus,name:action.name+" (продолжение)",actionSlot:"bonus",costs:[],srd:{key:"luring-song",magical:true}}),
            stop() {
                for (const entry of song.entries) detach({sim,state},entry)
            }
        }
    }
    const entry=attach(ctx,target,{condition:"charmed incapacitated",remaining:Infinity})
    target.srdLured=entry
    song.entries.add(entry)
    entry.onDetach=()=>{
        delete target.srdLured
        song.entries.delete(entry)
        if (!song.entries.size) delete actor.srdSong
    }
    // Resolve falls only after linking the save to this source.
    if (!applyCondition(ctx,target,"incapacitated")) entry.condition="charmed"
}

export function repeatMelody(ctx,target) {
    const e=target.srdLured
    if (!e || !has(target,"charmed") || target.dead ||
        !save({...ctx,actor:e.actor,action:e.action,castSaves:null},target,"wis",e.action.saveDC,{action:e.action})) return false
    immuneToSong(ctx.state,e.actor,target)
    detach(ctx,e)
    return true
}

export function continueSong({sim,state,actor}) {
    const song=actor.srdSong
    const action=song.continuation
    if (!action || !sim.canAct(actor) || actor.srdSilenced || has(actor,"silenced") ||
        state.turn?.confusion || actor.srdOrder || !sim.isActionAvailable(action,state.options,actor)) {
        song.stop()
        return
    }
    sim.consumeAction(actor,action)
    sim.log(state,actor.name+" — "+action.name)
    sim.emit(state,"action",actor,{name:action.name,actionId:action.id})
}

// Incapacitation from this song forbids actions and reactions. It does not
// prevent the prescribed movement or waive a grapple, paralysis or stun.
export function canFollowSong(actor,entry) {
    return !!entry && entry===actor.srdLured && actor.currentHP>0 && !actor.dead &&
        !actor.srdFrozen && !actor.srdIsolated && has(actor,"charmed") &&
        !["stunned","unconscious","petrified","paralyzed","surprised"].some(id=>has(actor,id))
}
