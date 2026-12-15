import assert from "node:assert/strict"
import test from "node:test"
import {SimulationOptions,CombatActionModel as Action,DiceRoller} from "../scripts/combat-simulator.mjs"
import {srdActionScore,resolveSrdAction} from "../scripts/srd/effects.mjs"
import {igniteCreature,burnTurn} from "../scripts/srd/elemental-body.mjs"
import {setup,item,fighter} from "./srd/duel.mjs"
import {verticalScene,attack} from "./srd/vertical-scene.mjs"

function configure(c,options={}) {
    c.state.options=c.sim.options=new SimulationOptions({useTacticalVariance:false,...options})
    c.state.tacticalRng=()=>.35
    return c
}
const roll=p=>new DiceRoller(()=>p)
function pair(key,run) {
    return [false,true].map(value=>run(configure(verticalScene([],{x:2}),{[key]:value})))
}

test("initiative, critical hits, advantage and death rolls change actual dice or consequences",()=>{
    assert.deepEqual(pair("useInitiative",({sim,state,actor})=>{
        sim.rollInitiative(state,roll(.98))
        return actor.initiative-actor.initiativeBonus
    }),[10,20])
    assert.deepEqual(pair("useCriticalHits",({sim,state,actor,target,roundStats})=>{
        const action=new Action({name:"dice",type:"attack",tags:["melee"],attackBonus:5,damageFormula:"1d8+2",range:5})
        sim.resolveAttackDamage(state,actor,target,action,roll(.99),roundStats)
        return target.maxHP-target.currentHP
    }),[10,18])
    assert.deepEqual(pair("useAdvantage",({sim,state,actor,target,roundStats})=>{
        target.conditions=[{id:"prone"}]
        let i=0
        sim.resolveAttackDamage(state,actor,target,attack(5),new DiceRoller(()=>i++?.75:0),roundStats)
        return target.maxHP-target.currentHP
    }),[0,5])
    assert.deepEqual(pair("useDeathSaves",({sim,state,actor,roundStats})=>{
        Object.assign(actor,{lifeState:"unstable",currentHP:0})
        sim.runTurn(state,actor,roll(.75),roundStats)
        return actor.deathSuccesses
    }),[0,1])
})

test("a spent rechargeable ability and fire immunity respond to the same run options",()=>{
    assert.deepEqual(pair("useRecharge",({sim,state,actor})=>{
        const a=Object.assign(attack(5),{recharge:6,rechargeCharged:false})
        actor.actions=[a]
        sim.rollRecharges(actor,roll(.1),state.options,state)
        return sim.isActionAvailable(a,state.options,actor)
    }),[true,false])
    assert.deepEqual(pair("useResistances",c=>{
        c.target.immunities=["fire"]
        const ctx={...c,action:attack(5)}
        igniteCreature(ctx,c.target,{type:"fire",formula:"5"})
        if(c.target.srdBurn) burnTurn({...ctx,actor:c.target},"start")
        return c.target.maxHP-c.target.currentHP
    }),[5,0])
})

test("a disabled disadvantage never buys Heightened Spell, even when directly selected",()=>{
    for(const value of [false,true]){
        const c=configure(setup(["hold-person","heightened-spell",item("font-of-magic",{uses:{max:"3",spent:0}})]),{useAdvantage:value})
        const action=c.actor.actions.find(a=>a.srd?.metamagic==="heightened-spell")
        assert.equal(srdActionScore({...c,action})>0,value)
        assert.equal(!!resolveSrdAction({...c,action}),value)
        assert.equal(c.actor.pools["uses:font-of-magic"],value?0:3)
    }
})

test("with no critical hits paralysis has no extra critical or smite value in AI ranking",()=>{
    const c=configure(verticalScene([],{x:2}),{useCriticalHits:false,showDebugRun:true,showDecisionReasons:true})
    const {sim,state,actor,target}=c
    actor.riders=[{name:"Divine Smite",kind:"divine-smite",trigger:"weapon-hit",spellLevel:1,maxDice:5}]
    target.conditions=[{id:"paralyzed"}]
    const sword=new Action({name:"sword",type:"attack",attackBonus:6,damageFormula:"1d8+3",range:5,tags:["weapon","melee"]})
    sim.chooseTargets(state,actor,sword)
    assert.equal(state.conditionDecisionReasons.has(target.id),false)
    state.options.useCriticalHits=true
    sim.chooseTargets(state,actor,sword)
    assert.match(state.conditionDecisionReasons.get(target.id),/critical.*Smite/)
})

test("tactical variance can change a choice without replacing the dice stream",()=>{
    assert.deepEqual(pair("useTacticalVariance",({sim,state,actor})=>{
        actor.actions=[attack(60),Object.assign(attack(60),{id:"b",name:"b"})]
        let index=0
        state.tacticalRng=()=>[0,.99,.7][index++%3]
        state.rng=()=>assert.fail("used dice stream to rank an action")
        return sim.chooseAction(state,actor)?.name
    }),["strike","b"])
})

test("spawn settings affect only missing positions and keep imported coordinates",()=>{
    const spawn=(spawnCenterX,spawnCenterY,spawnRadiusCells)=>{
        const {sim,state,actor,target}=configure(setup([]),{spawnCenterX,spawnCenterY,spawnRadiusCells})
        const p={...target.position}
        actor.position=null
        state.tacticalRng=()=>.5
        sim.ensureCombatantPositions(state)
        assert.deepEqual(target.position,p)
        return actor.position
    }
    const p=spawn(10,15,0)
    assert.equal(spawn(20,15,0).x-p.x,10)
    assert.equal(spawn(10,25,0).y-p.y,10)
    assert.equal(spawn(10,15,10).x-p.x,-5)
})

test("each side has independent intelligence and benefits account for horizon and threshold",()=>{
    function choose(team,options){
        const {actor,target,state,sim}=configure(verticalScene([],{x:6}),{
            partyTacticalIntelligence:10,enemyTacticalIntelligence:10,effectActionScoreThreshold:520,
            futureLookaheadRounds:6,...options})
        actor.team=team
        target.team=team==="party"?"enemy":"party"
        const haste=new Action({name:"haste",type:"effect",range:30,targetMode:"allies",
            effect:{kind:"haste",durationRounds:10,targetTeam:"allies",concentration:true,hastedWeaponAttack:true,acBonus:2},
            tags:["spell","concentration","haste"]})
        actor.actions=[attack(5),haste]
        target.actions=[attack(5)]
        return sim.chooseAction(state,actor)?.name
    }
    for(const team of ["party","enemy"]){
        assert.equal(choose(team,{}),"haste")
        assert.equal(choose(team,{futureLookaheadRounds:1}),"strike")
        assert.equal(choose(team,{effectActionScoreThreshold:600}),"strike")
        assert.equal(choose(team,{partyTacticalIntelligence:1}),team==="party"?"strike":"haste")
        assert.equal(choose(team,{enemyTacticalIntelligence:1}),team==="enemy"?"strike":"haste")
    }
})

function retreat(options={},range=60,gap=1,props={}) {
    const c=configure(verticalScene([],{x:9+gap,...props}),{
        opportunityDisengageDropChance:.5,opportunityRiskTolerance:0,...options})
    const {actor,target,state,sim,roundStats}=c
    actor.position.x=9
    actor.speed=30
    actor.currentHP=1
    actor.AC=15
    actor.actionSlotsRemaining=1
    target.speed=30
    target.actions=[attack(5)]
    const a=range===60 ? attack(range) : new Action({type:"damage",name:"ray",damageFormula:"4",range,tags:[]})
    actor.actions=[a]
    const origin={...actor.position}
    const distance=()=>sim.distance(state,actor,target)
    const before=distance()
    const start=()=>sim.prepareMovementForAction(state,actor,a,roll(.7),roundStats)
    return {...c,a,start,origin,before,distance}
}

test("scene movement uses both reaction-risk settings and pays Disengage once on an actual exit",()=>{
    const safe=retreat()
    assert.ok(safe.start() && safe.distance()>5)
    assert.equal(safe.actor.actionUses.Disengage,1)
    assert.equal(safe.actor.actionSlotsRemaining,0)
    assert.equal(safe.actor.currentHP,1)
    assert.ok(safe.target.reactionAvailable)
    for (const options of [{opportunityRiskTolerance:1},{opportunityDisengageDropChance:1}]) {
        const risk=retreat(options)
        risk.start()
        assert.equal(risk.actor.currentHP,0)
        assert.equal(risk.actor.actionUses.Disengage,undefined)
        assert.equal(risk.target.reactionAvailable,false)
    }
    const rogue=retreat()
    rogue.actor.srd.features["cunning-action"]=true
    rogue.start()
    assert.equal(rogue.actor.actionUses.Disengage,1)
    assert.ok(rogue.actor.bonusSpent && rogue.actor.actionSlotsRemaining===1)
})

test("scene ranged movement respects the threat envelope, threshold, normal range and visibility",()=>{
    const far=retreat({threatMovementMultiplier:0},60,3)
    far.start()
    assert.deepEqual(far.actor.position,far.origin)
    const close=retreat({threatMovementMultiplier:1},60,3)
    assert.ok(close.start())
    assert.ok(close.distance()>close.before && close.distance()<=60)
    assert.equal(close.actor.actionSlotsRemaining,1)
    const short=retreat({rangedDistanceThresholdFeet:45},40,3)
    short.start()
    assert.deepEqual(short.actor.position,short.origin)
    const long=retreat({rangedDistanceThresholdFeet:30},40,3)
    assert.ok(long.start())
    assert.ok(long.distance()>15 && long.distance()<=40)
    const limited=retreat({rangedDistanceThresholdFeet:5},15,3)
    limited.start()
    assert.equal(limited.distance(),15)
    const wall={id:"stop",c:[900,0,900,1300],move:20,sight:20,sound:20,light:20}
    const blocked=retreat({},60,1,{walls:[wall,{...wall,id:"north",c:[900,200,1000,200]},
        {...wall,id:"south",c:[900,300,1000,300]}]})
    blocked.start()
    assert.equal(blocked.actor.actionSlotsRemaining,1)
    assert.ok(blocked.actor.currentHP>0 && blocked.target.reactionAvailable)
    assert.ok(blocked.state.world.canPlace(blocked.actor,blocked.actor.position,blocked.state.combatants))
})

test("in a full turn a free hand to shoot depends on the actual price of Disengage",()=>{
    for (const mode of ["action","bonus","risk"]) {
        const {sim,state,actor,target,distance,roundStats}=retreat({opportunityRiskTolerance:mode==="risk"?1:0})
        if(mode==="bonus") actor.srd.features["cunning-action"]=true
        sim.runTurn(state,actor,roll(.7),roundStats)
        assert.equal(actor.currentHP,mode==="risk"?0:1)
        assert.equal(actor.actionUses.strike??0,mode==="bonus"?1:0)
        assert.equal(actor.actionUses.Disengage??0,mode==="risk"?0:1)
        assert.equal(target.reactionAvailable,mode!=="risk")
        assert.equal(distance(),mode==="risk"?5:35)
    }
})

test("no extra bonus on a different creature's turn even after a previous Disengage",()=>{
    for (const previous of [false,true]) {
        const {state,actor,target,sim,roundStats}=retreat()
        actor.srd.features["cunning-action"]=true
        actor.disengaged=previous
        state.turn.actor=target
        sim.resolveOpportunityAttacks(state,actor,actor.position,{...actor.position,x:8},roll(.7),roundStats)
        assert.equal(actor.currentHP,0)
        assert.ok(!actor.bonusSpent)
    }
})

test("choose Disengage before the first visible reaction, including a later lethal threat",()=>{
    for(const reverse of [false,true]) {
        const weak=fighter("weak","enemy",[],{position:{x:10,y:3,levelId:"base",elevation:0}})
        weak.actions=[new Action({name:"tick",type:"attack",range:5,attackBonus:20,damageFormula:"1",tags:["melee"]})]
        const {state,actor,target,sim,roundStats}=retreat({},60,1,{extra:[weak]})
        actor.currentHP=5
        weak.engaged=true
        if (reverse) state.combatants.reverse()
        sim.resolveOpportunityAttacks(state,actor,actor.position,{...actor.position,x:8},roll(.7),roundStats,true)
        assert.equal(actor.currentHP,5)
        assert.ok(weak.reactionAvailable && target.reactionAvailable)
        assert.equal(actor.actionUses.Disengage,1)
    }
})

test("projected risk accounts for the same resistances as the actual incoming hit",()=>{
    for (const useResistances of [true,false]) {
        const c=retreat({useResistances,useCriticalHits:false})
        c.actor.currentHP=5
        c.actor.resistances=["slashing"]
        c.target.actions=[new Action({name:"sword",type:"attack",range:5,attackBonus:20,
            damageFormula:"1d6+3",damageType:"slashing",tags:["melee"]})]
        c.start()
        assert.equal(c.actor.currentHP,useResistances?1:5)
        assert.equal(c.actor.actionUses.Disengage??0,useResistances?0:1)
        assert.equal(c.target.reactionAvailable,!useResistances)
    }
})

test("opportunity danger uses critical dice, grouped resistance and bounded fallback for large attacks",()=>{
    const predicted=(parts,options={},hitPoints=2)=>{
        const {state,actor,target,sim}=retreat({opportunityDisengageDropChance:.01,...options})
        actor.currentHP=hitPoints
        actor.resistances=["slashing"]
        target.actions=[new Action({name:"sword",type:"attack",range:5,attackBonus:20,
            damageParts:parts.map(formula=>({formula,type:"slashing"})),tags:["melee"]})]
        return sim.shouldDisengage(state,actor,[target])
    }
    assert.equal(predicted(["1d3"],{useCriticalHits:false}),false)
    assert.equal(predicted(["1d3"],{useCriticalHits:true}),true)
    assert.equal(predicted(["1","3"]),true)
    assert.equal(predicted(["1","2"]),false)
    assert.equal(predicted(["3d12","3d12","3d12"]),true)
})
