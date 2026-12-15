import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator,DiceRoller,SimulationState} from "../../scripts/combat-simulator.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
import {fighter} from "../srd/duel.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"

export const weapon=(id="spear",dice="1d6",props=["ver"],fields={})=>({
    id,name:id,type:"weapon",system:{identifier:id,type:{baseItem:id,value:"martialM"},properties:props,
    range:{units:"ft",reach:props.includes("rch")?10:5},equipped:true,quantity:1,proficient:1,
    actionType:"mwak",damage:{parts:[[dice+"+3","piercing"]]},...fields}})
export const feat=(ix,choices={})=>({id:"feat"+ix,name:"Черта",type:"feat",flags:{"rebreya-main":{managed:true,
    sourceType:"feat",featId:featByHeading.get(ix).id,choices}},system:{}})
export const shield={id:"shield",type:"equipment",name:"Щит",system:{type:{value:"shield"},armor:{value:2},equipped:true}}
export function equipped(items,level=9){
    const doc={id:"pc",name:"Боец",type:"character",items:[...items,
        {id:"class1",name:"Fighter",type:"class",system:{identifier:"fighter",levels:level}}],
        system:{attributes:{hp:{max:84,value:84},ac:{value:16},prof:4},details:{level},
            abilities:{str:{mod:3,value:16},dex:{mod:2,value:14}}}}
    const actor=FoundryActorAdapter.fromActor(doc,{team:"party"})
    actor.position={x:1,y:1}
    const target=fighter("other","enemy"),combatants=[actor,target]
    const sim=new EncounterSimulator({combatants})
    const state=new SimulationState({combatants,options:sim.options,rng:()=>.5})
    state.turn={actor}
    state.round=state.srdTurn=1
    const roller=new DiceRoller(()=>.5),roundStats=sim.createRoundStats(state)
    const c={doc,actor,target,sim,state,roller,roundStats,event:srdEvent,
        ready:a=>sim.isActionAvailable(a,state.options,actor),
        get:(id,slot="action")=>actor.actions.find(a=>a.sourceId===id && a.actionSlot===slot),
        start:who=>{state.turn={actor:who};srdEvent({...c,actor:who},"start")},
        attack:a=>sim.resolveAttackDamage(state,actor,target,a,c.roller,roundStats,a.attacks[0]),
        resolve:a=>sim.resolveTurnAction(state,actor,a,c.roller,roundStats)}
    rememberDefenders(state,actor)
    return c
}
