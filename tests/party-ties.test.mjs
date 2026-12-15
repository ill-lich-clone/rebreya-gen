import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,CombatActionModel,EncounterSimulator,SimulationState} from "../scripts/combat-simulator.mjs"

function attack(id,name,extra={}) {
    return new CombatActionModel({id,name,type:"attack",attackBonus:6,damageType:"piercing",damageFormula:"9",
        range:80,tags:["weaponAttack","ranged","rwak"],...extra})
}

function encounter(team,level,actions=[attack("a","Bow")]) {
    const enemy=team==="party"?"enemy":"party"
    const make=(id,name,side,x,y)=>new CombatantModel({id,name,team:side,position:{x,y},AC:15,maxHP:42,
        actions:side===team?actions:[attack("c","Bow")]})
    const actor=make("source","Source",team,1,1)
    const first=make("last","Zulu",enemy,5,1),second=make("early","Alpha",enemy,1,5)
    const combatants=[actor,first,second]
    const sim=new EncounterSimulator({combatants,options:{seed:"ties",useTacticalVariance:level>1,
        targetVariance:0,decisionVariance:0,[team+"TacticalIntelligence"]:level}})
    const fail=()=>assert.fail("breaking a tie cannot consume a roll")
    let draws=0
    const state=new SimulationState({combatants,options:sim.options,rng:fail,tacticalRng:()=>{draws++;return .5}})
    state.round=1
    state.teamRng={actors:null,[team+"Focus"]:{round:1,roll:.999}}
    const target=()=>{
        draws=0
        const pick=sim.chooseTargets(state,actor,actor.actions[0])[0]?.id
        assert.equal(draws,level>1 && level<10?2:0,"only the two usual variance rolls")
        return pick
    }
    const basic=()=>{
        const choice=sim.chooseAction(state,actor)?.id
        assert.equal(draws,0)
        return choice
    }
    return {state,actor,first,second,basic,target}
}

for (const team of ["party","enemy"]) {
    for (const level of [0,1,2,5,9,10]) {
        test(team+" "+level+" equal defenses keep candidate order when the actors are renamed",()=>{
            const {target,first,second,state}=encounter(team,level)
            const order=state.combatants.map(c=>c.id)
            assert.equal(target(),first.id)
            first.name="Альфа"
            second.name="Янтарь"
            assert.equal(target(),first.id)
            first.name=second.name
            assert.equal(target(),first.id)
            assert.deepEqual(state.combatants.map(c=>c.id),order)
        })
    }
    for (const level of [0,1]) {
        test(team+" "+level+" basic attack keeps slot order across a translation, still excludes disabled attacks",()=>{
            const actions=[attack("locked","A",{disabled:true}),attack("z","Zulu"),attack("a","Alpha")]
            const {actor,basic}=encounter(team,level,actions)
            const ids=actor.actions.map(a=>a.id)
            assert.equal(basic(),"z")
            actor.actions[1].name="Альфа"
            actor.actions[2].name="Янтарь"
            assert.equal(basic(),"z")
            actor.actions[1].disabled=true
            assert.equal(basic(),"a")
            assert.deepEqual(actor.actions.map(a=>a.id),ids)
        })
    }
    test(team+" a stronger defender still wins, an obvious finish still overrides the front",()=>{
        const {state,target,second,first}=encounter(team,1)
        second.AC=20
        assert.equal(target(),second.id)
        first.currentHP=1
        assert.equal(target(),first.id)
        state.options[team+"TacticalIntelligence"]=0
        assert.equal(target(),second.id)
    })
    test(team+" melee preference survives at 0, at 1 an unreachable attack yields to the available one",()=>{
        const cards=[attack("ranged","Alpha"),attack("melee","Zulu",{range:5,tags:["weaponAttack","melee","mwak"]})]
        const {state,basic,actor}=encounter(team,0,cards)
        actor.speed=0
        assert.equal(basic(),"melee")
        state.options[team+"TacticalIntelligence"]=1
        assert.equal(basic(),"ranged")
    })
}
