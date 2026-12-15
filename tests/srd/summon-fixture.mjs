import {setup} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"

export function prepare(key,{slot,profile,count,scene,element,rng,extra=[],runIndex=0,seed}={}) {
    const ctx=scene ? verticalScene([key],{x:7,...scene,extra}) : setup([key],[],extra)
    const {sim,actor,target,roller,roundStats,action}=ctx
    if (seed) {
        if (scene) throw Error("Use rng to configure a scene")
        ctx.state=new ctx.state.constructor({combatants:[actor,target,...extra],options:{...sim.options,seed},runIndex,rng:()=>.25})
        ctx.state.round=1
    }
    const {state}=ctx
    state.srdTurn=1
    actor.actionSlotsRemaining=1
    actor.turnSpellCast={}
    if (rng) state.summonRng=rng
    if (slot) for(const [i,s] of Object.entries(actor.spellSlots)) s.value=Number(i)===slot?1:0
    if (profile) action.srd.summonProfile=profile
    if (count) action.srd.summonCount=count
    if (element) action.srd.summonElement=element
    const next=()=>{
        actor.actionSlotsRemaining=1
        actor.turnSpellCast={}
        actor.turnActionSpent=actor.bonusSpent=false
        ++state.srdTurn
        ++state.round
    }
    function cast(direct=false) {
        const ok=direct?resolveSrdAction(ctx):sim.resolveTurnAction(state,actor,action,roller,roundStats)
        return ok
    }
    function finish() {
        for(let i=0;i<action.srd.castTurns;i++) {
            if (i) next()
            if (!cast()) return false
        }
        return true
    }
    const party=()=>state.combatants.filter(t=>t.summonedById===actor.id)
    return {...ctx,cast,finish,next,party}
}
