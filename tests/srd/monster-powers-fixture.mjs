import {CombatantModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {instantiate,profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/effects.mjs"
import {verticalScene} from "./vertical-scene.mjs"

export const dice=value=>new DiceRoller(()=>value)
export function power(key,ability,opts={}) {
    const c=verticalScene([],{x:4,...opts})
    const {actor,state,sim,roundStats}=c
    const creature=typeof key==="string"?instantiate(CombatantModel,profileFor(key),actor.id,"party"):key
    Object.assign(actor,creature,{id:actor.id,team:"party",position:actor.position,engaged:true,actionSlotsRemaining:1})
    state.world.setTokens(state.combatants)
    state.options.useRecharge=true
    state.options.useTacticalVariance=false
    const action=actor.actions.find(a=>a.srd?.key===ability)
    const ctx={...c,action}
    const available=()=>!!action && sim.isActionAvailable(action,state.options,actor)
    const use=(n=.6)=>sim.resolveTurnAction(state,actor,action,typeof n==="number"?dice(n):n,roundStats)
    const score=()=>srdActionScore(ctx)
    const candidates=()=>srdTargets(ctx)
    const next=()=>{
        state.round++
        state.srdTurn++
        actor.turnActionSpent=actor.bonusSpent=false
        actor.actionSlotsRemaining=1
        actor.turnSpellCast={}
    }
    return {...ctx,use,next,available,score,candidates}
}
