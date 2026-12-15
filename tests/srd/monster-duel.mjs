import {existsSync} from "node:fs"
import test from "node:test"
import {packDirectory} from "../heroes/srd-fixture.mjs"
import {fighter} from "./duel.mjs"
import {monster} from "./monster-fixture.mjs"
import {DiceRoller,EncounterSimulator,SimulationState} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"

export const check=existsSync(packDirectory) ? test : test.skip
export async function encounter(name,actionName,extra=[],keys=[]) {
    const actor=await monster(name,{position:{x:2,y:1}})
    const target=fighter("defender","party",keys,{AC:13,saveBonuses:{str:0,dex:0,con:0,wis:0}})
    const combatants=[actor,target,...extra]
    const sim=new EncounterSimulator({combatants})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.2})
    state.round=1
    state.srdTurn=1
    const roller=new DiceRoller(()=>.2)
    const action=actor.actions.find(a=>a.name===actionName)
    const ctx={sim,state,actor,target,roller,action,event:srdEvent,roundStats:sim.createRoundStats(state)}
    ctx.modes=[]
    ctx.attack=(...rolls)=>{
        roller.d20Result=(mode={})=>{
            ctx.modes.push({...mode})
            const value=rolls.shift() ?? 10
            return {value,rolls:[value],mode:"normal"}
        }
        const before=target.currentHP
        sim.resolveOffense(state,actor,ctx.action,roller,ctx.roundStats)
        return before-target.currentHP
    }
    return ctx
}
