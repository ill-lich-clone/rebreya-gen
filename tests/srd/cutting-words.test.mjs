import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { fighter,setup } from "./duel.mjs"
import { resolveSrdAction } from "../../scripts/srd/effects.mjs"

function encounter(key,second=false) {
    const bard=fighter("bard","enemy",["cutting-words","bardic-inspiration"],{position:{x:5,y:2}})
    const other=second ? fighter("other","enemy",["cutting-words","bardic-inspiration"],{position:{x:5,y:3}}) : null
    const ctx=setup(key?[key]:[],[],[bard,...other?[other]:[]])
    const {actor,sim,state,roller,roundStats,target}=ctx
    const pool=bard.srd.poolKeys["bardic-inspiration"]
    roller.die=n=>n===10 ? 5 : n===6 ? 4 : 2
    roller.d20=()=>1
    const spent=()=>3-bard.pools[pool]
    function attack(d20,formula="2d6",type="fire"){
        roller.d20Result=()=>({value:d20,rolls:[d20]})
        const a=new CombatActionModel({name:"hit",type:"attack",tags:["melee"],attackBonus:5,damageFormula:formula,damageType:type})
        sim.resolveAttackDamage(state,actor,target,a,roller,roundStats)
    }
    return {...ctx,bard,other,attack,spent,pool}
}

test("a possible miss spends the bard's reaction on the attack. Critical and certain hits allow reducing a damage roll",()=>{
    for(const [d20,damage,spent] of [[1,0,0],[5,0,0],[10,0,1],[19,3,1],[20,11,1]]) {
        const t=encounter()
        t.attack(d20)
        assert.equal(t.target.damageTaken,damage,String(d20))
        assert.equal(t.spent(),spent)
        assert.equal(t.bard.reactionAvailable,!spent)
    }
})

test("damage reduction applies to one roll before resistance and never changes the action",()=>{
    const t=encounter()
    t.target.resistances=["fire"]
    t.attack(19)
    assert.equal(t.target.damageTaken,1)
    t.attack(19)
    assert.equal(t.target.damageTaken,5)
    assert.equal(t.spent(),1)
})

test("one shared Fireball roll is reduced only once with two bards, including its value on a successful save",()=>{
    const t=encounter("fireball",true)
    t.sim.chooseTargets=()=>[t.target,t.bard,t.other]
    t.other.saveBonuses.dex=30
    assert.ok(resolveSrdAction(t))
    assert.equal(t.target.damageTaken,27)
    assert.equal(t.bard.damageTaken,27)
    assert.equal(t.other.damageTaken,13)
    assert.equal(t.spent(),1)
    assert.equal(t.other.reactionAvailable,true)
})

test("one shared Missile roll or initial burning zone retains the same reduction on every target",()=>{
    for(const key of ["magic-missile","wall-of-fire"]) {
        const t=encounter(key,true)
        t.actor.position={x:11,y:2}
        assert.ok(resolveSrdAction(t))
        assert.equal(t.target.damageTaken,key==="magic-missile"?0:5)
        assert.equal(t.spent(),1)
        assert.equal(t.other.reactionAvailable,true)
    }
})

test("hearing, sight, charm immunity, range and a flat amount prevent payment on damage",()=>{
    for(const option of ["deaf","blind","immune","far","flat","immune-to-fire"]){
        const t=encounter()
        if (option==="deaf") t.actor.conditions.push({id:"deafened"})
        if (option==="blind") t.bard.conditions.push({id:"blinded"})
        if (option==="immune") t.actor.conditionImmunities.push("charmed")
        if (option==="far") t.bard.position.x=20
        if (option==="immune-to-fire") t.target.immunities=["fire"]
        t.attack(19,option==="flat"?"9":"2d6")
        assert.equal(t.spent(),0,option)
        assert.equal(t.bard.reactionAvailable,true)
    }
})

test("authored saving-throw actions keep their own dice and reduce the rolled pool once across targets",()=>{
    const t=encounter(null,true)
    const action=new CombatActionModel({name:"effect",type:"save",tags:["saveHalf"],saveDC:18,
        damageFormula:"2d6",damageType:"cold",targetCount:2,range:90})
    t.sim.chooseTargets=()=>[t.target,t.bard]
    assert.ok(t.sim.resolveTurnAction(t.state,t.actor,action,t.roller,t.roundStats))
    assert.equal(t.target.damageTaken,3)
    assert.equal(t.bard.damageTaken,3)
    assert.equal(t.other.reactionAvailable,true)
    assert.equal(action.damageFormula,"2d6")
})
