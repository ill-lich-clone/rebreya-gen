import {CombatantModel,DiceRoller,EncounterSimulator,SimulationState} from "../scripts/combat-simulator.mjs"
import {FoundryActorAdapter as Adapter} from "../scripts/foundry-actor-adapter.mjs"
import {captureScene,createSceneRuntime} from "../scripts/scene/scene.mjs"
import {attachWorld} from "../scripts/combat/scene-combat.mjs"
import {srdEvent} from "../scripts/srd/effects.mjs"

export const sourceOf=item=>item._stats?.compendiumSource || item.flags?.dnd5e?.sourceId
export const imported=doc=>Adapter.fromActor(doc,{team:"party",source:{position:{x:2,y:2}}})

export function opponent(id,x=3,y=2) {
    return new CombatantModel({id,name:id,team:"enemy",maxHP:150,AC:12,level:5,
        position:{x,y},abilityMods:{str:0,dex:0,con:0,int:0,wis:0,cha:0}})
}

export function trial(actor,extra=[]) {
    const target=opponent("target")
    const combatants=[actor,target,...extra]
    const sim=new EncounterSimulator({combatants,options:{useTacticalVariance:false,useDeathSaves:true}})
    const rng=()=>.2
    const state=new SimulationState({combatants,options:sim.options,rng})
    const roller=new DiceRoller(rng)
    state.round=state.srdTurn=1
    state.roller=roller
    for (const c of combatants) {
        c.engaged=true
        c.bonusSpent=false
        c.turnSpellCast={}
        c.actionSlotsRemaining=1
        c.reactionAvailable=true
    }
    const roundStats=sim.createRoundStats(state)
    const start=()=> {
        state.scene=captureScene({id:"trial",width:1400,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
            environment:{globalLight:{enabled:true,bright:true}}})
        state.world=createSceneRuntime(state.scene)
        for (const c of combatants) attachWorld(state,c)
        state.world.setTokens(combatants)
        return state.world
    }
    const cast=action=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const hit=(damage,damageType="bludgeoning",type="attack")=>sim.applyDamage(state,target,actor,
        {type,damageType,name:"Проверка",tags:type==="attack"?["weaponAttack","melee"]:[]},damage,roundStats,{roller})
    return state.turn={actor,sim,state,roller,roundStats,target,cast,start,hit,event:srdEvent}
}

export function record(row,error) {
    row.issues.push(String(error?.message || error).slice(0,190))
    row.triggered=false
}
