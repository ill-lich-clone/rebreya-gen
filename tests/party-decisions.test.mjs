import test from "node:test"
import {existsSync} from "node:fs"
import {packDirectory} from "./heroes/srd-fixture.mjs"
import assert from "node:assert/strict"
import {DiceRoller} from "../scripts/combat-simulator.mjs"
import {makeVariant} from "../tools/party-progression.mjs"
import {encounter,decide,road,position} from "./party-fixture.mjs"

function firstThrow(sim,index=0){
    const {resolveAttackDamage}=sim
    let shot
    sim.resolveAttackDamage=function(state,actor,target,action,...args){
        if(!shot && actor.baseId==="fighter" && action.tags.includes("rwak") && action.tags.includes("thrown"))
            shot={round:state.round,distance:this.distance(state,actor,target),spent:actor.movementSpent??0,
                target:target.baseId,normal:action.srd.normalRange}
        return resolveAttackDamage.call(this,state,actor,target,action,...args)
    }
    const result=sim.runOnce(index)
    return {shot,result,fighter:result.party.find(a=>a.baseId==="fighter")}
}

test("the road fighter uses free movement to avoid throwing with disadvantage on the second replay",()=>{
    const {shot,result}=firstThrow(encounter(road(),{},{useTacticalVariance:true}),1)
    assert.equal(shot.round,1)
    assert.equal(shot.normal,20)
    assert.ok(shot.distance<=shot.normal,JSON.stringify(shot))
    assert.ok(shot.spent>0 && shot.spent<=30)
    assert.equal(result.events.filter(e=>e.round===1 && e.actorId==="fighter-0" && e.type==="dash").length,0)
})

function throwOnly(x,options={},mutate=()=>{}){
    const raw=road()
    const warrior=raw.combatants[0]
    warrior.actions=warrior.actions.filter(a=>a.tags.includes("rwak") && a.tags.includes("thrown"))
    warrior.initiativeBonus=100
    mutate(raw)
    return firstThrow(encounter(raw,{fighter:[6,7],npc0:[x,7]},{maxRounds:1,...options}))
}

test("a voluntary approach never costs a second projectile, a bonus action or a Dash",()=>{
    for(const iq of [1,5,10]){
        const {shot,fighter}=throwOnly(14,{partyTacticalIntelligence:iq})
        assert.equal(shot.distance,20)
        assert.equal(shot.spent,20)
        assert.equal(fighter.resourceUses.Handaxe,1)
        assert.deepEqual(fighter.actionUses,{"Handaxe (бросок)":1})
    }
})
test("hold an ordinary shot, an unreachable improvement and a shot with the long range penalty disabled",()=>{
    for(const [x,options] of [[10,{}],[18,{}],[14,{useAdvantage:false}],[14,{partyTacticalIntelligence:0}]]){
        const {shot,fighter}=throwOnly(x,options)
        assert.equal(shot.distance,5*(x-6))
        assert.equal(shot.spent,0)
        assert.equal(fighter.resourceUses.Handaxe,1)
        assert.equal(fighter.actionUses.Dash,undefined)
    }
})
test("a window blocks the throw and never becomes a free route",()=>{
    const {shot,fighter}=throwOnly(14,{},p=>{
        p.scene.walls.push({id:"window",c:[8,0,8,15],levels:[],sight:0,light:0,sound:0,move:20,door:0,ds:0,dir:0})
    })
    assert.equal(shot,undefined)
    assert.equal(fighter.resourceUses.Handaxe,undefined)
})

function bowChoice({off=false,iq=10}={}){
    const raw=makeVariant(road(),iq,off?{id:"rogue",key:"sneak-attack"}:null)
    const sim=encounter(raw,{rogue:[5,7],fighter:[13,10],npc0:[12,4],npc1:[12,10]},
        {partyTacticalIntelligence:iq})
    const rig=decide(sim,"rogue")
    const bow=rig.actor.actions.find(a=>a.name==="Shortbow")
    const pick=()=>sim.chooseTargets(rig.state,rig.actor,bow)[0]?.id
    return {...rig,bow,pick}
}

test("an experienced rogue notices an ally adjacent to the second identical scout without consuming Sneak Attack",()=>{
    const {pick,actor}=bowChoice()
    const before=JSON.stringify([actor.turnRiderUses,actor.resourceUses,actor.pools])
    assert.equal(pick(),"npc1")
    assert.equal(pick(),"npc1")
    assert.equal(JSON.stringify([actor.turnRiderUses,actor.resourceUses,actor.pools]),before)
    assert.equal(bowChoice({off:true}).pick(),"npc0")
    assert.equal(bowChoice({iq:0}).pick(),"npc0")
    assert.equal(bowChoice({iq:1}).pick(),"npc0")
})
test("a rogue cannot plan around a spent rider, disadvantage, an unconscious ally or physical immunity",()=>{
    for(const change of [
        q=>q.actor.turnRiderUses["sneak-attack"]="srd-1",
        q=>q.actor.disadvantage=true,
        q=>q.fighter.currentHP=0,
        q=>q.npc1.immunities.push("piercing"),
        q=>q.fighter.engaged=false,
        q=>q.fighter.position=position(15,12)
    ]){
        const q=bowChoice()
        change(q)
        assert.equal(q.pick(),"npc0",String(change))
    }
    const q=bowChoice()
    q.actor.advantage=true
    q.actor.disadvantage=true
    assert.equal(q.pick(),"npc1","cancelling advantage and disadvantage still allows help from an ally")
})

function blessing(options={},edits=()=>{}){
    const sim=encounter(road(),{cleric:[5,7],fighter:[6,5],rogue:[4,6],ranger:[5,9],
        wizard:[3,8],npc0:[12,7]},options)
    const q=decide(sim,"cleric")
    q.npc0.currentHP=1
    edits(q)
    return {...q,chosen:sim.chooseAction(q.state,q.actor)}
}

test("an expert cleric can finish a last visible foe instead of automatically spending a slot on Bless",()=>{
    const {chosen,actor}=blessing()
    const farther=blessing({},q=>q.npc0.position=position(15,7)).chosen
    assert.ok(["guiding-bolt","sacred-flame"].includes(farther?.srd?.key),farther?.name)
    assert.ok(["guiding-bolt","sacred-flame"].includes(chosen?.srd?.key),chosen?.name)
    assert.equal(actor.spellSlots[1].value,2)
    assert.deepEqual(actor.actionUses,{})
    assert.equal(actor.concentration,null)
    assert.equal(blessing({partyTacticalIntelligence:5}).chosen.srd.key,"bless")
})

test("Bless still works as an action with no immediate attack and actually adds 1d4 to attacks and saves",()=>{
    const {sim,actor,state,chosen}=blessing({},q=>q.actor.actions=q.actor.actions.filter(a=>a.srd?.key==="bless"))
    assert.equal(chosen.srd.key,"bless")
    assert.equal(chosen.actionSlot,"action")
    const roller=new DiceRoller(()=>0.5)
    sim.resolveEffectAction(state,actor,chosen,roller)
    const targets=state.combatants.filter(t=>t.activeEffects.some(e=>e.kind==="bless"))
    assert.equal(targets.length,3)
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(actor.turnActionSpent,true)
    assert.notEqual(actor.bonusSpent,true)
    for(const target of targets){
        assert.equal(sim.rollActiveAttackBonus(state,target,roller).total,3)
        assert.equal(sim.rollActiveSaveBonus(state,target,"dex",roller).total,3)
    }
    sim.endConcentration(state,actor,{reason:"test"})
    assert.ok(targets.every(t=>sim.rollActiveAttackBonus(state,t,roller).total===0 &&
        sim.rollActiveSaveBonus(state,t,"dex",roller).total===0))
})

test("the hunter notices a wounded target, the Life cleric notices radiant immunity, and each rider is valued only once",{skip:!existsSync(packDirectory)},async()=>{
    const {buildProgression}=await import("../tools/party-progression-scenes.mjs")
    const scenes=await buildProgression([3,8])
    for(const [level,id,key,right,type,places] of [
        [3,"ranger","colossus-slayer","npc1","Longbow",{ranger:[5,7],npc0:[12,4],npc1:[12,10]}],
        [8,"cleric","divine-strike","npc4","Mace",{cleric:[5,7],npc0:[6,6],npc4:[6,8]}]
    ]){
        for(const off of [false,true]){
            const input=makeVariant(scenes["level-"+level],10,off?{id,key}:null)
            const q=decide(encounter(input,places),id)
            const weapon=q.actor.actions.find(a=>a.name.startsWith(type) && a.type==="attack")
            assert.ok(weapon)
            const pick=()=>q.sim.chooseTargets(q.state,q.actor,weapon)[0]?.id
            if(level===3){
                q[right].currentHP--
                q[right].AC++
            }else q.npc0.immunities.push("radiant")
            assert.equal(pick(),off?"npc0":right,key)
            assert.deepEqual(q.actor.turnRiderUses,{})
            q.actor.turnRiderUses[key]="srd-1"
            assert.equal(pick(),"npc0")
            q.state.srdTurn++
            if(level===8)q.state.turn.actor=q.npc0
            assert.equal(pick(),!off && level===3?right:"npc0")
        }
    }
})

import {missileValue,resourceWeight} from "../scripts/srd/tactical-value.mjs"
import {srdRule} from "../scripts/srd/rules.mjs"

function wizardStrike(){
    const q=decide(encounter(road(),{wizard:[3,9],npc0:[12,9]}),"wizard")
    const key="magic-missile"
    const action=q.actor.actions.find(a=>a.srd?.key===key)
    const ctx={...q,key,action,rule:srdRule(key),slot:1,up:0}
    const score=(hp,temp=0)=>{
        q.npc0.currentHP=hp
        q.npc0.tempHP=temp
        return missileValue(ctx,q.npc0)/resourceWeight(action,ctx.slot,ctx)
    }
    return {...q,score,action}
}
test("the wizard compares Mage Armor to a probable finish, respecting the actual one-roll missile distribution",()=>{
    const {actor,state,sim,score}=wizardStrike()
    assert.equal(score(6),18)
    assert.equal(score(16),10.5)
    // Single damage roll gives 6, 9, 12 or 15 for three darts.
    assert.ok(Math.abs(score(7)-(6.75+12*3/4))<1e-8)
    assert.equal(sim.chooseAction(state,actor).srd?.key,"magic-missile")
    assert.deepEqual(actor.actionUses,{})
    assert.equal(actor.spellSlots[1].value,2)
    assert.equal(score(6,1),score(7))
    assert.equal(score(6,10),score(16))
})

test("no finisher credit through active Shield, immunity, resistance or a ward",()=>{
    const {score,npc0,state}=wizardStrike()
    npc0.tempACBonus=5
    assert.equal(score(7),0)
    npc0.tempACBonus=0
    npc0.immunities.push("force")
    assert.equal(score(7),0)
    npc0.immunities.pop()
    npc0.resistances.push("force")
    assert.ok(score(7)<7)
    state.options.useResistances=false
    assert.ok(score(7)>10)
    npc0.srd.wards={brooch:true}
    assert.equal(score(7),0)
})

test("an injured level-one fighter uses Second Wind only if the feature and a use both exist",()=>{
    for(const [stateOfActor,expected] of [["full",0],["hurt",1],["spent",0],["omitted",0]]){
        const raw=makeVariant(road(),5,stateOfActor==="omitted"?{id:"fighter",key:"second-wind"}:null)
        const hero=raw.combatants[0]
        hero.initiativeBonus=100
        if(stateOfActor!=="full")hero.currentHP=1
        if(stateOfActor==="spent")hero.pools[hero.srd.poolKeys["second-wind"]]=0
        const sim=encounter(raw,{fighter:[6,7],npc0:[7,7]},{maxRounds:1,partyTacticalIntelligence:5})
        const fighter=sim.runOnce(0).party[0]
        assert.equal(fighter.actionUses["Second Wind"]??0,expected,stateOfActor)
        assert.equal(Number(fighter.healingDone>0),expected,stateOfActor)
    }
})

test("a throwing approach cannot spend movement into a danger zone or past a visible melee threat",()=>{
    for(const block of ["danger","reach","hold","cost","budget"]){
        const locations={fighter:[6,7],npc0:[14,7]}
        if(block==="reach")locations.npc1=[7,7]
        const {sim,state,actor}=decide(encounter(road(),locations),"fighter")
        const throwAttack=actor.actions.find(a=>a.tags.includes("thrown") && a.tags.includes("rwak"))
        if(block==="danger")state.world.hazards.push({contains:p=>p.x>=7})
        if(block==="hold")actor.srdHold={target:state.combatants.find(a=>a.baseId==="npc0")}
        // Isolate the approach. The separate retreat routine can legitimately step away.
        if(block==="reach")sim.sceneRetreat=()=>false
        if(block==="budget")actor.movementSpent=15
        if(block==="cost"){
            const path=state.world.path
            state.world.path=(...args)=>path(...args).map((s,i)=>i===2?{...s,cost:50}:s)
        }
        const pos={...actor.position},prior=actor.movementSpent
        sim.prepareMovementForAction(state,actor,throwAttack,new DiceRoller(()=>.5),{})
        assert.deepEqual(actor.position,pos,block)
        assert.equal(actor.movementSpent,prior,block)
        assert.deepEqual(actor.actionUses,{},block)
    }
})

test("the shared missile roll scales with tactics, the slot and existing spell modifiers",()=>{
    const {actor,state,action,score,npc0,sim}=wizardStrike()
    const values=[]
    for(let iq=1;iq<=10;iq++){
        state.options.partyTacticalIntelligence=iq
        values.push(score(7))
        assert.ok(Math.abs(score(6)-18)<1e-8)
        assert.ok(Math.abs(score(16)-10.5)<1e-8)
    }
    assert.ok(Math.abs(values[0]-7)<1e-8)
    assert.ok(values.slice(1).every((value,i)=>value>values[i]))
    const up={actor,state,sim,action,slot:2,up:1,key:"magic-missile",rule:srdRule("magic-missile")}
    npc0.currentHP=9
    assert.ok(Math.abs(missileValue(up,npc0)/resourceWeight(action,2,up)-17.75)<1e-8)
    actor.srd.features["empowered-evocation"]=true
    action.srd.wizardSpell=true
    action.srd.school="evo"
    assert.ok(Math.abs(score(7)-7)<1e-8)
})

test("Bless forecasts one usable attack routine, honours the threshold and preserves strong support",()=>{
    const prepare=q=>{
        q.npc0.currentHP=q.npc0.maxHP=150
        q.npc0.actions=[]
        const ranger=q.ranger
        const bow=ranger.actions.find(a=>a.name==="Longbow")
        bow.averageDamage=24
        ranger.actions=[bow]
    }
    const q=blessing({},prepare)
    assert.equal(q.chosen.srd?.key,"bless")
    const allies=[q.actor,q.fighter,q.rogue,q.ranger,q.wizard]
    const forecast=()=>q.sim.effectChoices(q.state,q.actor,q.actor.actions,[q.npc0],allies,"action","main").get(q.chosen)
    const original=forecast()
    assert.equal(original.rows[0].target,q.ranger)
    q.ranger.actions.push(...Array(4).fill(q.ranger.actions[0]))
    const repeated=forecast()
    assert.equal(repeated.score,original.score)
    assert.equal(repeated.futureGain,original.futureGain)
    q.ranger.actions[0].disabled=true
    assert.ok(forecast().futureGain<original.futureGain)
    q.ranger.actions[0].disabled=false
    q.state.options.effectActionScoreThreshold=original.score+1
    assert.notEqual(q.sim.chooseAction(q.state,q.actor)?.srd?.key,"bless")
    q.state.options.futureLookaheadRounds=1
    assert.ok(forecast().futureGain<original.futureGain)
    q.state.options.futureLookaheadRounds=3
    q.npc0.actions=q.fighter.actions
    assert.ok(forecast().futureGain<original.futureGain)
})

test("Bless does not lose to an unreachable attack",()=>{
    const q=blessing({},q=>{
        q.actor.actions=q.actor.actions.filter(a=>a.srd?.key==="bless" || a.name==="Mace")
    })
    assert.equal(q.chosen.srd.key,"bless")
    assert.equal(q.actor.spellSlots[1].value,2)
})

import {attach,effect} from "../scripts/srd/core.mjs"

function markedScout(key="guiding-bolt",{owner="fighter",previous=true,iq=10,off=false,ally=false}={}){
    const q=bowChoice({iq,off})
    if(!ally)q.fighter.position=position(15,12)
    const action={name:key,spellLevel:1,srd:{key},tags:["spell"]}
    const recipient=key==="vicious-mockery"?q.actor:q.npc1
    const mark=attach({...q,actor:q[owner],action},recipient,{key})
    if(previous)q.state.srdTurn++
    return {...q,mark,recipient,key}
}
function shoot(q,t=q.npc1,die=.7){
    const before=t.currentHP
    q.sim.resolveAttackDamage(q.state,q.actor,t,q.bow,new DiceRoller(()=>die),q.sim.createRoundStats(q.state),q.bow.attacks[0])
    return before-t.currentHP
}

test("a rogue can anticipate Guiding Bolt and use its advantage exactly once on the first shot",()=>{
    const q=markedScout()
    assert.equal(q.pick(),"npc1")
    assert.equal(q.pick(),"npc1")
    assert.equal(effect(q.recipient,q.key),q.mark)
    assert.deepEqual(q.actor.turnRiderUses,{})
    assert.ok(shoot(q)>0)
    assert.equal(q.actor.turnRiderUses["sneak-attack"],"srd-2")
    assert.equal(effect(q.recipient,q.key),undefined)
    const miss=markedScout()
    assert.equal(miss.pick(),"npc1")
    assert.equal(shoot(miss,miss.npc1,0),0)
    assert.equal(effect(miss.npc1,miss.key),undefined)
    assert.deepEqual(miss.actor.turnRiderUses,{})
})

test("True Strike belongs to its caster and only a later turn can use the mark",()=>{
    for(const [owner,previous,eligible] of [["fighter",true,false],["rogue",false,false],["rogue",true,true]]){
        const q=markedScout("true-strike",{owner,previous})
        assert.equal(q.pick(),eligible?"npc1":"npc0")
        assert.equal(effect(q.npc1,q.key),q.mark)
        assert.ok(shoot(q)>0)
        assert.equal(!!q.actor.turnRiderUses["sneak-attack"],eligible)
        assert.equal(!!effect(q.npc1,q.key),!eligible)
    }
})

test("Vicious Mockery prevents planning a Sneak Attack from adjacency without consuming the penalty",()=>{
    const q=markedScout("vicious-mockery",{ally:true,owner:"npc0"})
    assert.equal(q.pick(),"npc0")
    assert.equal(effect(q.actor,q.key),q.mark)
    assert.ok(shoot(q)>0)
    assert.equal(effect(q.actor,q.key),undefined)
    assert.deepEqual(q.actor.turnRiderUses,{})
    assert.equal(q.pick(),"npc1")
    const tie=markedScout("vicious-mockery",{ally:true,owner:"npc0"})
    tie.actor.advantage=true
    assert.equal(tie.pick(),"npc1")
    assert.ok(shoot(tie)>0)
    assert.equal(tie.actor.turnRiderUses["sneak-attack"],"srd-2")
})

test("a mark cannot grant advantage against an elusive scout, bypass disabled advantage or change direct tactics",()=>{
    const q=markedScout()
    q.npc1.srd.features.elusive=true
    assert.equal(q.pick(),"npc0")
    assert.ok(shoot(q)>0)
    assert.deepEqual(q.actor.turnRiderUses,{})
    assert.equal(effect(q.npc1,q.key),undefined)
    const noAdvantage=markedScout()
    noAdvantage.state.options.useAdvantage=false
    assert.equal(noAdvantage.pick(),"npc0")
    assert.equal(effect(noAdvantage.npc1,noAdvantage.key),noAdvantage.mark)
    for(const iq of [0,1])assert.equal(markedScout("guiding-bolt",{iq}).pick(),"npc0")
})

test("a submerged shortbow loses the adjacency benefit until the water penalty is removed",()=>{
    const q=bowChoice()
    q.state.world.hasWater=true
    q.state.world.waterAt=()=>({full:true})
    assert.equal(q.pick(),"npc0")
    assert.ok(shoot(q)>0)
    assert.deepEqual(q.actor.turnRiderUses,{})
    q.state.world.waterAt=()=>null
    assert.equal(q.pick(),"npc1")
})

function finalBless({before=false,extra=false,threat=false,paid=true,hostileTurn=true}={}){
    return blessing({maxRounds:extra?2:1},q=>{
        const {state,actor,npc0,ranger}=q
        npc0.currentHP=npc0.maxHP=400
        const shot=ranger.actions.find(a=>a.name==="Longbow")
        shot.averageDamage=160
        ranger.actions=[shot]
        q.rogue.actions=q.fighter.actions=q.wizard.actions=[]
        actor.actions=actor.actions.filter(a=>["bless","sacred-flame"].includes(a.srd?.key))
        npc0.actions=[]
        if(threat){
            const spell=actor.actions.find(a=>a.srd?.key==="sacred-flame")
            npc0.actions=[{...spell,type:"save",averageDamage:40,consumesSpellSlot:true,spellLevel:1,costs:[]}]
            npc0.spellSlots={1:{value:paid?1:0,max:1}}
        }
        const order=[q.fighter,q.wizard,q.rogue]
        if(!before)order.push(ranger)
        if(!hostileTurn)order.push(npc0)
        order.push(actor)
        if(before)order.push(ranger)
        if(hostileTurn)order.push(npc0)
        state.turnQueue={order,index:order.indexOf(actor)}
    })
}
function forecast(q) {
    const {sim,state,actor,npc0}=q
    const allies=state.combatants.filter(a=>a.team===actor.team)
    const bless=actor.actions.find(a=>a.srd?.key==="bless")
    return sim.effectChoices(state,actor,actor.actions,[npc0],allies,"action","main").get(bless)
}

test("Bless values only pending turns this round and still helps on a following round",()=>{
    const early=finalBless({before:true})
    const late=finalBless()
    assert.equal(early.chosen.srd.key,"bless")
    assert.ok(forecast(early).futureGain>0)
    assert.equal(forecast(late).futureGain,0)
    assert.equal(late.chosen.srd.key,"sacred-flame")
    assert.ok(forecast(finalBless({extra:true})).futureGain>0)
    assert.equal(late.actor.spellSlots[1].value,2)
    assert.equal(late.actor.concentration,null)
    assert.deepEqual(late.actor.actionUses,{})
})

test("Bless values only affordable save threats before the horizon and does not spend enemy slots",()=>{
    const active=finalBless({threat:true})
    const past=finalBless({threat:true,hostileTurn:false})
    const empty=finalBless({threat:true,paid:false})
    assert.ok(forecast(active).futureGain>0)
    assert.equal(forecast(empty).futureGain,0)
    assert.equal(forecast(past).futureGain,0)
    assert.ok(forecast(finalBless({threat:true,hostileTurn:false,extra:true})).futureGain>0)
    assert.equal(active.npc0.spellSlots[1].value,1)
    assert.equal(empty.npc0.spellSlots[1].value,0)
})

function targetValues(q) {
    let rows
    q.sim.logTargetCandidateReasoning=(_state,_actor,_action,ranked)=>{
        rows=new Map(ranked.map(r=>[r.candidate,r.baseScore]))
    }
    q.pick()
    return rows
}

test("a one-shot advantage only improves the first of two identical attack rolls",()=>{
    const q=markedScout("guiding-bolt",{off:true})
    q.bow.attacks.push({...q.bow.attacks[0]})
    const partial=targetValues(q)
    q.actor.advantage=true
    const both=targetValues(q)
    const ordinary=partial.get(q.npc0),first=partial.get(q.npc1),all=both.get(q.npc1)
    assert.ok(all>first && first>ordinary)
    assert.ok(Math.abs((ordinary+all)/2-first)<1e-8)
    assert.equal(effect(q.npc1,q.key),q.mark)
    assert.deepEqual(q.actor.turnRiderUses,{})
})

test("a submerged long-range miss has no expected hit or rider even with a Guiding Bolt mark",()=>{
    const q=markedScout("guiding-bolt",{ally:true})
    q.state.world.hasWater=true
    q.state.world.waterAt=()=>({full:true})
    q.bow.srd.normalRange=25
    const values=targetValues(q)
    assert.equal(values.get(q.npc1),0)
    assert.equal(shoot(q),0)
    assert.equal(effect(q.npc1,q.key),q.mark)
    assert.deepEqual(q.actor.turnRiderUses,{})
})
