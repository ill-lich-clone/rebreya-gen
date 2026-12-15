import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel,CombatActionModel,EncounterSimulator,SimulationState} from "../scripts/combat-simulator.mjs"

function line(team){
    const bow=new CombatActionModel({name:"Bow",type:"attack",damageType:"piercing",damageFormula:"1d6+2",
        attackBonus:5,range:80,tags:["weaponAttack","ranged","rwak"]})
    const foe=team==="party"?"enemy":"party"
    const unit=(id,side,x,y,AC,maxHP)=>new CombatantModel({id,name:id,team:side,position:{x,y},AC,maxHP,actions:[bow]})
    const a=unit("archer",team,1,1,13,12),tank=unit("front",foe,6,1,20,35),mage=unit("back",foe,7,3,11,10)
    const combatants=[a,tank,mage]
    const sim=new EncounterSimulator({combatants,options:{seed:"test-targets",useTacticalVariance:true}})
    const fail=()=>assert.fail("combat dice must not enter a target preview")
    const state=new SimulationState({combatants,options:sim.options,rng:fail,tacticalRng:fail})
    state.round=1
    const reset=index=>state.teamRng={runIndex:index,actors:new Map()}
    reset(0)
    const pick=level=>{
        state.options[team+"TacticalIntelligence"]=level
        return sim.chooseTargets(state,a,bow)[0]?.id
    }
    return {a,tank,mage,bow,state,sim,reset,pick}
}

for(const side of ["enemy","party"]){
    test(side+" is progressively less distracted by the armored front on the same shot",()=>{
        const {pick,reset}=line(side)
        const totals=Array(11).fill(0)
        for(let n=0;n<320;n++){
            for(let l=0;l<=10;l++){
                reset(n)
                const t=pick(l)
                assert.equal(pick(l),t,"do not change posture halfway through a volley")
                assert.ok(["front","back"].includes(t))
                totals[l]+=Number(t==="back")
            }
        }
        assert.equal(totals[0],0)
        assert.equal(totals[1],0)
        assert.equal(totals[10],320)
        for(let l=2;l<=10;l++)assert.ok(totals[l]>totals[l-1]+10,totals.join(","))
    })
}

test("tunnel vision cannot force an ineffective shot or skip a visible finishing hit",()=>{
    const {tank,mage,pick,reset}=line("enemy")
    tank.immunities=["piercing"]
    for(let n=0;n<24;n++){reset(n);assert.equal(pick(2),"back")}
    tank.immunities=[]
    mage.currentHP=1
    for(let n=0;n<24;n++){reset(n);assert.equal(pick(2),"back")}
})

test("a disabled variance needs no tactical draw and low levels favor the guard until a clear finish",()=>{
    const {mage,pick,state}=line("enemy")
    state.options.useTacticalVariance=false
    state.teamRng=null
    assert.equal(pick(2),"front")
    assert.equal(pick(10),"back")
    mage.currentHP=1
    assert.equal(pick(2),"back")
})

test("allies seeing the same guard and exposed mage share their round's approach, not a target lock",()=>{
    const {state,a,tank,mage,pick,sim,bow,reset}=line("enemy")
    const ally=new CombatantModel({id:"scout",team:"enemy",position:{x:1,y:2},actions:[bow]})
    state.combatants.push(ally)
    const right=()=>sim.chooseTargets(state,ally,bow)[0]?.id
    for(let n=0;n<24;n++){
        reset(n)
        const first=pick(5)
        assert.equal(first,right())
        const victim=first==="front"?tank:mage
        victim.currentHP=0
        assert.notEqual(right(),first)
        victim.currentHP=victim.maxHP
    }
})

test("manual decisions without a seed or round can share an approach without a separate tactical generator",()=>{
    const {pick,state}=line("enemy")
    state.options.seed=""
    state.teamRng=undefined
    state.tacticalRng=undefined
    state.rng=undefined
    state.round=undefined
    assert.equal(pick(2),"front")
    assert.equal(pick(9),"back")
})
