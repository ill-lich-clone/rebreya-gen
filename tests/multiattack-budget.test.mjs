import test from "node:test"
import assert from "node:assert/strict"
import { EncounterSimulator,CombatantModel,CombatActionModel,SimulationState,DiceRoller } from "../scripts/combat-simulator.mjs"
import {FoundryActorAdapter} from "../scripts/foundry-actor-adapter.mjs"
function creature(spent=0,{bite=8,claw=3,uses,stock=1}={}){
  const attack=(id,bonus,uses)=>({id,uuid:"Actor.ape.Item."+id,name:id,type:"weapon",system:{actionType:"mwak",activation:{type:"action"},range:{value:5},damage:{parts:[[String(bonus),"piercing"]]},attackBonus:30,uses}})
  const actor={id:"ape",uuid:"Actor.ape",name:"Ape",type:"npc",system:{attributes:{hp:{max:100,value:100},movement:{walk:30}}},
    items:[attack("Bite",bite),attack("Claw",claw,{max:stock,spent}),{id:"multi",uuid:"Actor.ape.Item.multi",type:"feat",name:"Multiattack",
    system:{uses,description:{value:"The creature makes one Bite and two Claw attacks."},activation:{type:"action"}}}]}
  return FoundryActorAdapter.fromActor(actor,{team:"enemy",source:{position:{x:2,y:1}}})
}

function combat(input=creature()) {
  const actor=input.cloneForRun(0)
  const target=new CombatantModel({id:"hero",team:"party",position:{x:1,y:1},maxHP:1000,AC:1})
  const sim=new EncounterSimulator({combatants:[actor,target],options:{showDebugRun:true,useTacticalVariance:false}})
  const state=new SimulationState({combatants:sim.combatants,options:sim.options})
  state.round=1
  const roller=new DiceRoller(()=>.4),stats=sim.createRoundStats(state)
  const multi=actor.actions.find(a=>a.tags.includes("multiattack"))
  const resolve=(a=multi)=>sim.resolveTurnAction(state,actor,a,roller,stats)
  return {actor,target,sim,state,roller,stats,resolve,multi,turn:()=>sim.playTurn(state,actor,roller,stats)}
}
test("a text Multiattack pays the shared Item uses of its components once per available strike",()=>{
  for(const [spent,hits] of [[0,1],[1,0]]) {
    const {actor,target,resolve,multi}=combat(creature(spent))
    assert.ok(resolve())
    assert.equal(target.damageTaken,8+3*hits)
    assert.equal(actor.resourcesUsed,hits)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.pools["uses:Claw"]??0,0)
    assert.equal(multi.costs.length,0)
  }
})
test("a powerful but empty component cannot disable the rest, the parent has an independent cost",()=>{
  const {actor,target,resolve,multi,sim,state}=combat(creature(1,{claw:30,uses:{max:1,spent:0}}))
  assert.ok(resolve())
  assert.equal(actor.pools["uses:multi"],0)
  assert.equal(target.damageTaken,8)
  assert.equal(actor.resourcesUsed,1)
  assert.equal(sim.isActionAvailable(multi,state.options,actor),false)
})
test("components observe the standalone ability's disabled and recharge flags without touching source data",()=>{
  const input=creature()
  const claw=input.actions.find(a=>a.name==="Claw")
  for (const patch of [{disabled:true},{disabled:false,recharge:5,rechargeCharged:false}]) {
    Object.assign(claw,patch)
    const {actor,target,resolve}=combat(input)
    assert.ok(resolve())
    assert.equal(actor.resourcesUsed,0)
    assert.equal(target.damageTaken,8)
    assert.equal(claw.usesRemaining,1)
  }
})
test("a cancelled component cannot be recovered by a variant fallback or drain a cost outside its range",()=>{
  const c=combat()
  c.actor.actions.find(a=>a.name==="Bite").disabled=true
  c.actor.actions.find(a=>a.name==="Claw").disabled=true
  assert.equal(c.sim.isActionAvailable(c.multi,c.state.options,c.actor),false)
  assert.equal(c.resolve(),false)
  assert.equal(c.target.damageTaken,0)
  assert.equal(c.actor.actionSlotsRemaining,1)
})

test("an opportunity attack uses an actual available strike and cannot bypass a spent item through Multiattack",()=>{
  const c=combat(creature(1,{claw:30}))
  const pair=c.sim.reactionAttack(c.state,c.actor,c.target)
  assert.equal(pair.action.name,"Bite")
  c.actor.actions.find(a=>a.name==="Bite").disabled=true
  assert.equal(c.sim.reactionAttack(c.state,c.actor,c.target),null)
})
test("a component cannot spend its charges on an unreachable or hidden target",()=>{
  const c=combat()
  c.target.position.x=20
  assert.equal(c.resolve(),false)
  assert.equal(c.actor.actionSlotsRemaining,1)
  assert.equal(c.actor.resourcesUsed,0)
})
const haste={kind:"haste",label:"Haste",remainingRounds:10,durationRounds:10,hastedWeaponAttack:true,skipTurnOnEnd:true}
function blade(id,damage,tags=[],props={}) {
    return new CombatActionModel({type:"attack",id,name:id,sourceId:id,attackBonus:20,
        damageFormula:String(damage),range:5,tags:["melee","weaponAttack",...tags],...props})
}
function hasted(actions,extra={}) {
    const actor=new CombatantModel({id:"swift",name:"swift",team:"enemy",maxHP:90,speed:30,
        position:{x:2,y:1},actions,activeEffects:[haste],...extra})
    return combat(actor)
}
test("Haste adds a single strike to a sequence, even with multiple attacks and multiple actions",()=>{
    const npc=combat(creature(0,{stock:10}))
    npc.actor.activeEffects.push({...haste})
    npc.turn()
    assert.equal(npc.target.damageTaken,8+3+3+8)
    assert.equal(npc.actor.resourcesUsed,2)
    const hero=hasted([blade("main",4,["lightMain"]),blade("off",3,["offhand"],{actionSlot:"bonus",srd:{mainHand:"main"}})],
        {actionSlotsPerTurn:2})
    hero.turn()
    assert.equal(hero.target.damageTaken,4+4+4+3)
    assert.equal(hero.actor.bonusSpent,true)
    hero.turn()
    assert.equal(hero.target.damageTaken,30)
})
test("Haste grants one weapon strike after casting, never repeats a spell, reaction or unavailable item",()=>{
    const c=hasted([new CombatActionModel({name:"Ember",type:"damage",tags:["spell"],damageFormula:"20",range:30}),
        blade("limited",9,[],{uses:1,usesRemaining:0}),blade("melee",3)])
    c.turn()
    assert.equal(c.target.damageTaken,23)
    assert.equal(c.actor.actionUses.Ember,1)
    assert.equal(c.actor.resourcesUsed,0)
    assert.equal(c.actor.bonusSpent,false)
})
test("Haste doubles movement and its single extra action can instead pay for a Dash",()=>{
    for(const [distance,damage,dashes] of [[13,8,0],[14,4,1],[25,4,1]]) {
        const c=hasted([blade("main",4)])
        c.target.position.x=2+distance
        c.turn()
        assert.equal(c.actor.actionUses.Dash??0,dashes)
        assert.equal(c.target.damageTaken,damage)
    }
})
test("stacking Haste never grants multiple extra actions, a slowed multiattack makes only one attack",()=>{
    const c=hasted([blade("main",4)],{activeEffects:[haste,haste]})
    c.turn()
    assert.equal(c.target.damageTaken,8)
    const slowed=combat(creature(0,{stock:10}))
    slowed.actor.srdSlowed=true
    slowed.turn()
    assert.equal(slowed.target.damageTaken,8)
    assert.equal(slowed.actor.resourcesUsed,0)
})

test("when Haste ends by loss of concentration or expiry, lethargy prevents exactly the next turn",()=>{
    for(const expiry of ["natural","beforeTurn","duringTurn"]) {
        const c=hasted([blade("main",4)])
        const id="buff"
        Object.assign(c.actor.activeEffects[0],{concentrationId:id,concentrationOwnerId:c.actor.id,remainingRounds:expiry==="natural"?1:5})
        c.actor.concentration={id}
        if(expiry==="natural") c.turn()
        else {
            c.state.turn=expiry==="duringTurn"?{actor:c.actor}:null
            c.sim.endConcentration(c.state,c.actor)
            if(expiry==="duringTurn")c.sim.expireActiveEffects(c.actor,c.state,c.roller)
            c.state.turn=null
        }
        const prior=c.target.damageTaken
        c.state.round++
        c.turn()
        assert.equal(c.target.damageTaken,prior,expiry)
        c.state.round++
        c.turn()
        assert.equal(c.target.damageTaken,prior+4,expiry)
    }
})

test("AI scores live Multiattack strikes without exhausting any budget during planning",()=>{
  for (const [spent,damage] of [[1,12],[0,22]]) {
    const c=combat(creature(spent,{bite:2,claw:20}))
    c.actor.actions.push(blade("Tail",12))
    const selected=c.sim.chooseAction(c.state,c.actor)
    assert.equal(c.actor.resourcesUsed,0)
    assert.equal(c.actor.pools["uses:Claw"],1-spent)
    assert.equal(selected.name,spent?"Tail":c.multi.name)
    c.turn()
    assert.equal(c.target.damageTaken,damage)
    assert.equal(c.actor.resourcesUsed,1-spent)
  }
})
test("two attacks requiring the same last charge count only once in the AI decision",()=>{
  const c=combat(creature(0,{bite:2,claw:20}))
  c.actor.actions.push(blade("Tail",33))
  assert.equal(c.sim.immediateAction(c.state,c.actor).name,"Tail")
  c.turn()
  assert.equal(c.target.damageTaken,33)
  assert.equal(c.actor.pools["uses:Claw"],1)
})

test("previewing a multiattack never reports a payment event",()=>{
  const c=combat(creature())
  const pay=c.sim.payActionResources.bind(c.sim)
  let calls=0
  c.sim.payActionResources=(...args)=>{calls++;return pay(...args)}
  c.sim.chooseAction(c.state,c.actor)
  c.sim.immediateAction(c.state,c.actor)
  assert.equal(calls,0)
})
