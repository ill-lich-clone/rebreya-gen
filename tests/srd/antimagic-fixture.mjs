import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {CombatActionModel,EncounterSimulator,SimulationState,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {attachWorld} from "../../scripts/combat/scene-combat.mjs"
import {resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"
import {attach,detach} from "../../scripts/srd/core.mjs"
import {blessFields} from "../../scripts/combat/bless.mjs"

export const warder=(id="mage",x=2)=>fighter(id,"enemy",["antimagic-field"],{position:{x,y:3}})
export const attack=new CombatActionModel({type:"attack",name:"Strike",attackBonus:6,damageFormula:"4",range:5,
    actionSlot:"action",damageType:"piercing",tags:["weaponAttack","melee","mwak"]})
export function arena({hero=fighter("hero","party",[],{AC:12}),extra=[],x=6,walls=[]}={}) {
    const actor=warder()
    hero.position={x,y:3}
    const combatants=[actor,hero,...extra]
    const sim=new EncounterSimulator({combatants,options:{useTacticalVariance:false}})
    const rng=()=>.51
    const state=new SimulationState({combatants,options:sim.options,rng})
    state.scene=captureScene({width:2100,height:1200,grid:{type:1,size:100,distance:5,units:"ft"},walls})
    state.world=createSceneRuntime(state.scene)
    state.world.setTokens(combatants)
    state.round=state.srdTurn=1
    const roller=state.roller=new DiceRoller(rng)
    const roundStats=sim.createRoundStats(state)
    const ctx={actor,state,sim,roller,roundStats,event:srdEvent}
    for(const t of combatants){t.engaged=true;attachWorld(state,t)}
    const field=(caster=actor)=>{
        const action=caster.actions.find(a=>a.srd?.key==="antimagic-field")
        assert.equal(resolveSrdAction({...ctx,actor:caster,action}),true)
        return [...state.srdAntimagic].find(e=>e.actor===caster)
    }
    const move=(t,x,y=3)=>{
        const from=t.position
        t.position={...t.position,x,y}
        srdEvent({...ctx,actor:t},"move",{from,to:t.position})
    }
    const buff=(kind,over={},caster=hero,target=hero)=>{
        const action=new CombatActionModel({name:kind,id:kind,actionSlot:"action",type:"effect",range:60,
            spellLevel:1,tags:["spell"],consumesSpellSlot:true,targetMode:"allies",
            effect:{kind,concentration:true,targetTeam:"allies",durationRounds:10,
                ...(kind==="bless"?blessFields().effect:{}),...over}})
        sim.resolveEffectAction(state,caster,action,roller,null,[target])
        return target.activeEffects.find(e=>e.kind===kind)
    }
    const spell=(key,details={})=>attach({...ctx,actor:hero,action:new CombatActionModel({id:key,
        type:"srd",name:key,spellLevel:1,tags:["spell"],srd:{key}})},hero,details)
    const strike=(from=actor,to=hero,roll=7)=>{
        const before=to.currentHP
        const dice=new DiceRoller(rng)
        dice.d20Result=()=>({value:roll,rolls:[roll],mode:"normal"})
        sim.resolveAttackDamage(state,from,to,attack,dice,roundStats,attack.attacks[0])
        return before-to.currentHP
    }
    return {...ctx,hero,move,buff,spell,field,strike,remove:e=>detach(ctx,e)}
}
