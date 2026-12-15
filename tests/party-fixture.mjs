import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {EncounterSimulator,SimulationState} from "../scripts/combat-simulator.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"
import {startEncounter} from "../scripts/combat/scene-combat.mjs"

export const road=()=>JSON.parse(readFileSync(new URL("../docs/combat-five/open.json",import.meta.url)))
export const position=(x,y)=>({x,y,levelId:"base",elevation:0})
export function encounter(raw,locations={},options={}){
    const data=readPreset(JSON.stringify(raw),true)
    if(Object.keys(locations).length){
        data.combatants=data.combatants.filter(a=>locations[a.id])
        data.scene.tokens=data.scene.tokens.filter(t=>locations[t.id])
        for(const a of [...data.combatants,...data.scene.tokens])a.position=position(...locations[a.id])
    }
    return new EncounterSimulator({...data,options:{...data.options,partyTacticalIntelligence:10,
        useTacticalVariance:false,showDebugRun:true,showDecisionReasons:true,...options}})
}
export function decide(sim,id){
    const combatants=sim.combatants
    const fail=()=>assert.fail("no die rolls or tactical noise during a deterministic preview")
    const state=new SimulationState({combatants,options:sim.options,rng:fail,tacticalRng:fail})
    startEncounter(sim,state,sim.scene)
    const actors=Object.fromEntries(combatants.map(a=>[a.baseId,a]))
    const actor=actors[id]
    state.round=1
    state.turn={state,actor,sim}
    state.srdTurn=1
    return {sim,state,actor,...actors}
}
