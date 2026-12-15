import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel as Action, CombatantModel as Fighter, DiceRoller as Dice, EncounterSimulator as Sim, SimulationState as State, SimulationProgressController as Progress, selectBestPartyDebugResult, averageFormula } from "../scripts/combat-simulator.mjs";
import {FoundryActorAdapter as Adapter} from "../scripts/foundry-actor-adapter.mjs";
const hit = new Action({name:"Strike", type:"attack",attackBonus:5,damageFormula:"1d8",range:5,tags:["melee"]});
const make = (data={}) => new Fighter({name:"Hero",id:"hero", team:"party",maxHP:20,position:{x:0,y:0},actions:[hit],...data});
const foe = (data={})=> make({name:"Foe",id:"foe",team:"enemy",position:{x:1,y:0},...data});
function setup(combatants,options={}) {
 const sim=new Sim({combatants, options:{useDeathSaves:true, showDebugRun:true,useInitiative:false,useTacticalVariance:false,seed:"quality-audit",...options}});
 const state=new State({combatants, options:sim.options,rng:()=>0.5,tacticalRng:()=>0.5});
 state.round=1;
 return {sim,state,rs:sim.createRoundStats(state)};
}

test("opportunity KO stops the entire turn before a posthumous win in all 100 audit rolls", () => {

for(const [conditions,hp,range] of [[[],5,150]]){
const actor=make({initiativeBonus:5,maxHP:hp,speed:30,position:{x:10,y:0},actions:[new Action({name:'Bolt',type:'attack',range,attackBonus:5,damageFormula:'2',tags:['ranged','rsak']})]});
const target=foe({maxHP:2,position:{x:11,y:0},conditions,actions:[new Action({name:'Touch',type:'attack',attackBonus:5,damageFormula:'7',range:5,reach:5,tags:['melee']})]});
const {sim}=setup([actor,target],{maxRounds:10,useTacticalVariance:true,useDeathSaves:false});
const cases=Array.from({length:100},(_,i)=>sim.runOnce(i));
const w=cases.filter(r=>r.winner==="party");
const wrong=w.filter(r=>r.party[0].currentHP===0);
const postDrop = wrong.filter(r=>{const j=r.debugLog.findIndex(line=>line.includes("HP 0/5"));return j>=0 && r.debugLog.slice(j+1).some(line=>line.includes("Hero наносит Foe"))});
assert.equal(postDrop.length,0)
assert.ok(w.length > 0 && w.length < 64)
assert.ok(cases.some(r=>r.winner==="enemy"))
}
})

test("only a hit becomes critical in melee against a paralyzed or unconscious opponent",()=>{
 for (const cond of ["paralyzed","unconscious"]) for (const d20 of [1,5,20]){
   const a=make(),t=foe({conditions:[cond],AC:25})
   const {sim,state,rs}=setup([a,t])
   sim.resolveAttackDamage(state,a,t,hit,new Dice(()=> (d20-1)/20+0.0001),rs)
   assert.equal(t.currentHP,d20===20?4:20)
 }
})

test("every drop starts a new death save episode, healing never repays negative HP",()=>{
 const a=make({maxHP:5}),h=make({id:"h",name:"Healer",position:{x:0,y:1}}),e=foe()
 const {sim,state,rs}=setup([a,h,e]);const roller=new Dice(()=>.4)
 for(let round=1;round<=2;round++){
   state.round=round
   sim.applyDamage(state,e,a,hit,7,rs,{roller})
   assert.deepEqual([a.currentHP,a.lifeState,a.fellToZero,a.firstDropRound],[0,"unstable",true,1])
   sim.runTurn(state,a,roller,rs)
   assert.equal(a.deathFailures,1)
   sim.resolveHealing(state,h,new Action({name:"Heal",type:"heal",healingFormula:"4",range:60}),roller,rs)
   assert.deepEqual([a.lifeState,a.currentHP,a.deathFailures],["active",4,0])
 }
})

test("incapacitating conditions forbid opportunities and critical damage at 0 causes 2 failures",()=>{
 for(const cond of ["paralyzed","stunned","incapacitated","unconscious","petrified"]){
   const a=make(),e=foe({conditions:[cond]})
   const {sim,state,rs}=setup([a,e])
   sim.resolveOpportunityAttacks(state,a,{x:0,y:0},{x:5,y:0},new Dice(()=>.75),rs)
   assert.equal(a.currentHP,20,cond)
 }
 const t=make({currentHP:0,conditions:["unconscious"]}),e=foe()
 const {sim,state,rs}=setup([t,e])
 sim.resolveAttackDamage(state,e,t,hit,new Dice(()=>.75),rs)
 assert.equal(t.deathFailures,2)
})

test("retreat and approach share one movement budget",()=>{
 const a=make({speed:30,position:{x:10,y:0},initiativeBonus:5,maxHP:40,actions:[new Action({name:"Bolt",type:"attack",range:15,attackBonus:5,damageFormula:"2",tags:["ranged","rsak"]})]})
 const e=foe({position:{x:11,y:0}})
 const {sim,state,rs}=setup([a,e])
 sim.runTurn(state,a,new Dice(()=>.5),rs)
 let traveled=0
 for(const line of state.log){
  const m=line.match(/\[movement\] Hero .*?\((-?\d+), (-?\d+)\) -> \((-?\d+), (-?\d+)\)/u)
  if(m) traveled+=Math.max(Math.abs(m[1]-m[3]),Math.abs(m[2]-m[4]))
 }
 assert.ok(traveled<=6,JSON.stringify(state.log))
})

test("a guaranteed loss is not moderate with death saves disabled",()=>{
 const heavy=new Action({name:"Heavy",type:"damage",damageFormula:"30",range:5,tags:["melee"]})
 const {sim}=setup([make({maxHP:18,initiativeBonus:-1}),foe({maxHP:80,initiativeBonus:5,actions:[heavy]})],{useDeathSaves:false})
 const t=sim.runMany({iterations:100})
 assert.equal(t.enemyWins,100)
 assert.equal(t.danger.label,"Раздавит")
 assert.equal(t.deathsModeled,false)
})

function importFeat(activities,uses={}) {
 const feat={type:"feat",id:"feat",uuid:"Actor.c.Item.feat",name:"Pulse",system:{uses,activities:activities.map((data,i)=>({name:String(i),type:"damage",id:"act"+i,uuid:"Actor.c.Item.feat.Activity.act"+i,activation:{type:"action"},range:{value:30},damage:{parts:[{formula:data.formula||"1d6",type:"force"}]},...data}))}}
 return Adapter.fromActor({type:"character",uuid:"Actor.c",id:"c",name:"Caster",items:[feat],system:{attributes:{hp:{max:100,value:100},ac:{value:12}},abilities:{},details:{level:4},spells:{}}},{team:"party"})
}
test("shared item pools and multi-charge uses are spent at the actual cost exactly once",()=>{
 for(const [available,cost,n] of [[1,1,2],[3,3,1],[5,2,2]]){
  const actor=importFeat(Array.from({length:n},()=>({consumption:{targets:[{type:"itemUses",target:"",value:String(cost)}]}})),{max:available,spent:0})
  const {sim}=setup([actor,foe({maxHP:300})],{maxRounds:8})
  for(const i of [0,1]){
   const r=sim.runOnce(i)
   assert.equal(r.debugLog.filter(l=>l.includes("Caster наносит")).length,Math.floor(available/cost))
   assert.equal(r.party[0].resourcesUsed,Math.floor(available/cost)*cost)
  }
 }
})
test("an activity's own uses are independent and unavailable choices stay unavailable in clones",()=>{
 const a=importFeat([{uses:{max:1,spent:0}},{uses:{max:1,spent:0}},{uses:{max:1,spent:1}}])
 const {sim}=setup([a,foe({maxHP:300})],{maxRounds:8})
 assert.equal(sim.runOnce(0).party[0].resourcesUsed,2)
})
test("dice arithmetic cannot silently discard unsupported syntax or unbound variables",()=>{
 assert.equal(new Dice(()=>.5).roll("2 * (1d8 + 4)"),18)
 assert.equal(averageFormula("2 * (1d8 + 4)"),17)
 assert.equal(new Dice(()=>.5).roll("2d6kh1 + 4"),8)
 assert.equal(new Dice(()=>.5).roll("floor(7/2)+1d4[fire]"),6)
 for(const formula of ["1d8 + @unmapped.bonus","1d8 + unknown(20)", "0/0", "2d6bogus + 40"]){
   const a=importFeat([{formula}])
   assert.equal(a.actions[0]?.executable,false,formula)
   const {sim}=setup([a,foe()],{maxRounds:1})
   assert.ok(sim.runOnce(0).warnings.some(w=>w.includes(formula)),formula)
 }
})
test("one movement decision inspects the same threat once, including when evaluating 169 cells",()=>{
 const actor=make(), enemy=foe({position:{x:9,y:0}})
 const {sim,state}=setup([actor,enemy])
 const actions=enemy.actions
 let reads=0
 Object.defineProperty(enemy,"actions",{get(){reads++;return actions}})
 sim.chooseMovementPosition(state,actor,enemy,5,6,actor.actions[0])
 assert.ok(reads<6 && reads>0,"scanned enemy actions "+reads+" times")
})
test("an item with two rechargeable modes only rolls once and refreshes both modes together",()=>{
 const actor=importFeat([{},{}],{max:1,spent:0,recovery:[{period:"recharge",formula:"5"}]})
 const {sim,state}=setup([actor,foe()])
 const [a,b]=actor.actions
 sim.consumeAction(actor,a)
 assert.equal(sim.isActionAvailable(b,sim.options,actor),false)
 let rolls=0
 sim.rollRecharges(actor,{die(){rolls++;return 6}},sim.options,state)
 assert.equal(rolls,1)
 assert.ok([a,b].every(action=>sim.isActionAvailable(action,sim.options,actor)))
})
test("Stroke of Luck turns one actual miss into a hit, preserving the cost of one use",()=>{
 const actor=make({srd:{features:{"stroke-of-luck":true},poolKeys:{"stroke-of-luck":"luck"}},pools:{luck:1}})
 const target=foe()
 const {sim,state,rs}=setup([actor,target])
 for(let i=0;i<2;i++) sim.resolveAttackDamage(state,actor,target,hit,new Dice(()=>0),rs)
 assert.equal(target.currentHP,19)
 assert.equal(actor.pools.luck,0)
})
test("an exhausted remote item and unbound charge amount never become unlimited resources",()=>{
 for(const target of [{type:"itemUses",target:"absent",value:1},{type:"itemUses",target:"",value:"@missing"}]){
 const actor=importFeat([{consumption:{targets:[target]}}],{max:5,spent:0})
 const {sim}=setup([actor,foe()])
 assert.equal(sim.isActionAvailable(actor.actions[0],sim.options,actor),false)
 }
})
test("concentration loss handles SRD only and mixed effects exactly once",()=>{
 for(const mixed of [false,true]){
 const actor=make(),target=foe()
 const {sim,state}=setup([actor,target])
 actor.concentration={id:"one",actionName:"Mixed"}
 const entry={actor,target,action:{id:"a"},key:"bless",concentrationId:"one"}
 state.srdEffects=new Set([entry])
 target.srdEffects=[entry]
 if(mixed) target.activeEffects=[{kind:"haste",concentrationId:"one"}]
 assert.equal(sim.endConcentration(state,actor),true)
 assert.equal(sim.endConcentration(state,actor),false)
 assert.equal(target.srdEffects.length,0)
 assert.equal(target.activeEffects.length,0)
 assert.equal(state.log.filter(l=>l.includes("loses Mixed")).length,1)
 }
})
test("an exhausted signature spell can still be cast as a normal reaction",async()=>{
 const {counter}=await import("../scripts/srd/core.mjs")
 const c={name:"Counterspell",type:"srd",srd:{key:"counterspell"},tags:["spell"],actionSlot:"reaction",spellLevel:3}
 const free=new Action({...c,requiresSpellSlot:false,consumesSpellSlot:false,costs:[{key:"signature",remaining:1,cost:1,label:"Signature"}]})
 const regular=new Action({...c,consumesSpellSlot:true})
 const hero=make(),enemy=foe({srd:{features:{counterspell:true}},actions:[free,regular],spellSlots:{3:{max:2,value:2}}})
 const {sim,state}=setup([hero,enemy])
 for(let i=0;i<2;i++){
   enemy.reactionAvailable=true
   assert.ok(counter({sim,state,actor:hero,roller:new Dice(()=>.5)},{tags:["spell"],spellLevel:1}))
   assert.equal(enemy.spellSlots[3].value,2-i)
   assert.equal(enemy.pools.signature,0)
 }
})
test("pact slots pay for lower level spells independently from normal spellcasting at the same level",()=>{
 const hero=Adapter.fromActor({type:"character",id:"h",name:"Warlock",items:[],system:{attributes:{hp:{value:10,max:10}},spells:{
  pact:{level:3,max:2,value:2},spell3:{level:3,max:1,value:1}
 }}})
 const step=new Action({name:"Misty Step",type:"effect",effect:{kind:"misty-step"},tags:["spell","misty-step"],range:30,actionSlot:"bonus",spellLevel:2,consumesSpellSlot:true})
 const {sim}=setup([hero,foe()])
 for(const i of [1,0]) {
  hero.bonusSpent=false
  assert.equal(sim.isActionAvailable(step,sim.options,hero),true)
  assert.equal(sim.consumeAction(hero,step),3)
  assert.equal(hero.spellSlots[3].pact.value,i)
  assert.equal(hero.spellSlots[3].value,1+i)
 }
 hero.bonusSpent=false
 assert.equal(sim.isActionAvailable(step,sim.options,hero),false)
 assert.equal(hero.cloneForRun().spellSlots[3].value,1)
})

test("an unresolved series cannot masquerade as moderate difficulty",()=>{
 const guard=make({speed:0,maxHP:1000})
 const enemy=foe({speed:0,maxHP:1000})
 const {sim}=setup([guard,enemy],{maxRounds:1,useDeathSaves:false})
 const all=sim.runMany({iterations:100})
 assert.equal(all.timeouts,100)
 assert.equal(all.partyWins+all.enemyWins,0)
 assert.equal(all.danger.label,"Без победителя")
 assert.equal(all.danger.rated,false)
 const raw=sim.runOnce(0)
 const mixed=sim.aggregateResults([raw,{...raw,timeout:false,winner:"enemy"},{...raw,timeout:false,winner:"noContact"}])
 assert.equal(mixed.danger.rated,true)
 assert.deepEqual([mixed.completed,mixed.enemyWins,mixed.timeouts,mixed.noContact],[3,1,1,1])
 assert.ok(Math.abs(mixed.timeoutRate-100/3)<.01)
})

test("pace totals separate resolved rounds, longer battles, empty scenes and a cutoff",()=>{
 const {sim}=setup([make({speed:0,maxHP:500}),foe({speed:0,maxHP:500})],{maxRounds:4})
 const run=sim.runOnce(0)
 const sample=(rounds,winner)=>({...run,rounds,winner,timeout:winner==="timeout"})
 const stats=sim.createStats(8)
 const rows=[[5,4,"timeout"],[6,11,"enemy"],[7,14,"timeout"],[4,3,"party"],
     [0,0,"noContact"],[3,4,"enemy"],[1,10,"party"],[2,3,"timeout"]]
 for(const [i,n,w] of rows)stats.add(sample(n,w),i)
 const result=stats.summary()
 assert.equal(result.resolvedInThreeOrFour,2)
 assert.equal(result.beyondTen,2)
 assert.equal(stats.timeout,2)
 assert.equal(stats.loss,3)
 assert.equal(result.timeouts,3)
 assert.equal(result.noContact,1)
})

test("pace includes a paid Dash on plain ground even without a scene",()=>{
 const {sim}=setup([make({speed:30,initiativeBonus:10}),foe({speed:0,position:{x:12,y:0}})],{maxRounds:1})
 const r=sim.runOnce()
 assert.equal(r.party[0].actionUses.Dash,1)
 assert.equal(r.events.filter(e=>e.type==="dash" && e.actorId===r.party[0].id).length,1)
})

test("damage at zero reports failures without a fake death roll, including the final failure",async()=>{
 const {frameLabel}=await import("../scripts/combat/replay-labels.mjs")
 const {replayPace}=await import("../scripts/combat/tempo.mjs")
 const t=make({currentHP:0,conditions:["unconscious"]}),e=foe()
 const {sim,state,rs}=setup([t,e])
 const strike=()=>sim.resolveAttackDamage(state,e,t,hit,new Dice(()=>.75),rs)
 strike()
 assert.equal(t.deathFailures,2)
 assert.equal(t.dead,false)
 strike()
 assert.equal(t.dead,true)
 assert.equal(t.deathFailures,3)
 const hits=state.events.filter(ev=>ev.type==="deathFailure")
 assert.deepEqual(hits.map(e=>[e.actorId,e.added,e.failures]),[[t.id,2,2],[t.id,1,3]])
 assert.match(frameLabel(hits[0]),/Урон при 0 хитов.*\+2.*2\/3/)
 assert.deepEqual(state.events.slice(-2).map(e=>e.type),["deathFailure","death"])
 assert.equal(replayPace({events:state.events,rounds:1}).deathSaves,0)
 assert.equal(state.log.filter(l=>l.includes("[death-failure]")).length,2)
 assert.ok(!state.log.some(l=>l.includes("[death-save]")))
})

test("full immunity is different from zero damage by rounding, a protected component or a weapon that can bypass it",async()=>{
 const {applyDamageTraits}=await import("../scripts/combat/damage-traits.mjs")
 const target=foe({immunities:["slashing"],resistances:["fire"],srd:{magicBypass:{di:true}}})
 const steel={type:"slashing",amount:11}
 const blocked=(parts,on=true)=>!!applyDamageTraits(structuredClone(parts),target,on).immune
 assert.ok(blocked([steel,steel]))
 assert.ok(!blocked([{...steel,magical:true}]))
 assert.ok(!blocked([{...steel,amount:0}]))
 assert.ok(!blocked([{type:"fire",amount:1}]))
 assert.ok(!blocked([steel,{type:"fire",amount:1}]))
 assert.ok(!blocked([steel,{type:"cold",amount:3}]))
 assert.ok(!blocked([steel],false))
})

test("visible immunity only stops a repeat surge when no other target or useful hit remains",async()=>{
 const {verticalScene}=await import("./srd/vertical-scene.mjs")
 const {attach}=await import("../scripts/srd/core.mjs")
 const stillBlocked=["immune","longstrider","darkvision","fly","see-invisibility","true-seeing"]
 for(const variant of ["blade-cantrip",...stillBlocked,"other","condition","bypass","off","later","removed","enchanted","favor","unknown"]) {
  const {state,actor,target,sim,roller,roundStats}=verticalScene([],{x:2})
  actor.srd.features["action-surge"]=true
  actor.srd.poolKeys["action-surge"]="surge"
  actor.pools.surge=1
  target.immunities=["slashing"]
  target.srd.magicBypass={di:true}
  if(variant==="off") state.options.useResistances=false
  const blade=new Action({id:"blade",name:"Strike",type:"attack",range:5,attackBonus:99,damageType:"slashing",
   damageFormula:"8",tags:["weaponAttack","mwak","melee",...(variant==="bypass"?["magicWeapon"]:[])]})
  if(variant==="blade-cantrip") {
   blade.tags.push("spell","cantrip","bladeCantrip","noExtraAttack")
   target.srd.magicBypass={}
  }
  actor.actions=[blade]
  state.turn={sim,actor,state,roller,roundStats}
  const buff=(key,extra)=>attach({...state.turn,action:{srd:{key},tags:["spell"]}},actor,extra)
  if(stillBlocked.includes(variant) && variant!=="immune") buff(variant)
  const changed=["enchanted","favor","unknown"].includes(variant)
  if(changed) buff("darkvision")
  sim.resolveAttackDamage(state,actor,target,blade,roller,roundStats,blade.attacks[0]??blade)
  if(changed || stillBlocked.includes(variant)) assert.equal(state.turn.blockedStrike?.target,target,variant)
  if(variant==="blade-cantrip") assert.ok(!state.turn.blockedStrike,variant)
  if(variant==="enchanted") buff("magic-weapon",{weaponId:blade.id,bonus:1})
  if(variant==="favor") buff("divine-favor")
  if(variant==="unknown") buff("custom-effect")
  if(variant==="condition") blade.conditionPayload={supported:true,id:"prone"}
  if(variant==="later") state.turn={actor}
  if(variant==="removed") target.immunities=[]
  if(variant==="other") {
   const next=foe({id:"other",position:{...target.position,x:1,y:1},engaged:true})
   state.combatants.push(next)
   state.world.setTokens(state.combatants)
  }
  actor.actionSlotsRemaining=0
  actor.turnActionSpent=true
  sim.tryActionSurge(state,actor,roller,roundStats)
  assert.equal(actor.pools.surge,stillBlocked.includes(variant)?1:0,variant)
  if(variant==="enchanted" || variant==="favor") assert.ok(target.currentHP<target.maxHP,variant)
 }
})

test("damage attribution follows the current teams before control changes, excluding allies, terrain and self",()=>{
 const a=make(),e=foe(),h=make({id:"ally"})
 const {sim,state,rs}=setup([a,e,h])
 const roller=new Dice(()=>.4)
 const damage=(source,t,action=hit)=>sim.applyDamage(state,source,t,action,1,rs,{roller})
 damage(a,e)
 damage(e,a)
 damage(a,h)
 damage(a,a)
 damage(a,e,{...hit,environmental:true})
 a.team="enemy"
 damage(a,e)
 damage(a,h)
 a.team="party"
 assert.deepEqual(state.events.filter(e=>e.type==="damage").map(e=>e.attackingTeam),
   ["party","enemy",undefined,undefined,undefined,undefined,"enemy"])
})

test("a quiet batch still exposes damage to the medium observer without retaining replay frames",()=>{
 const a=make(),e=foe()
 const {sim,state,rs}=setup([a,e],{showDebugRun:false})
 const observed=[],emit=sim.emit
 sim.emit=function(s,type,actor,data) {
  if(type==="damage") observed.push([actor.id,data.targetId,data.amount,data.attackingTeam])
  return emit.call(this,s,type,actor,data)
 }
 sim.applyDamage(state,a,e,hit,3,rs,{roller:new Dice(()=>.4)})
 assert.deepEqual(observed,[[a.id,e.id,3,undefined]])
 assert.equal(state.events?.length??0,0)
})

test("ongoing damage at zero cannot pad HP totals and the pace when death saves are off",async()=>{
 const {replayPace}=await import("../scripts/combat/tempo.mjs")
 const {frameLabel}=await import("../scripts/combat/replay-labels.mjs")
 for(const showDebugRun of [false,true]) for (const useDeathSaves of [false,true]){
  const target=make({maxHP:9}),healer=make({id:"ally",position:{x:0,y:1}}),fire=foe()
  const {sim,state,rs}=setup([target,healer,fire],{showDebugRun,useDeathSaves})
  const roller=new Dice(()=>.5)
  const burn=new Action({name:"Burn",type:"damage",damageFormula:"5",damageType:"fire"})
  sim.applyDamage(state,fire,target,burn,11,rs,{roller})
  assert.equal(target.currentHP,0)
  sim.updateCombatantDamageStreaks(state)
  state.round=2
  sim.applyDamage(state,fire,target,burn,5,rs,{roller})
  const counted=useDeathSaves?16:11
  assert.deepEqual([fire.damageDealt,target.damageTaken,rs.enemyDamage],[counted,counted,counted])
  assert.equal(target.deathFailures,useDeathSaves?1:0)
  sim.updateCombatantDamageStreaks(state)
  assert.equal(fire.roundsWithoutDamage,useDeathSaves?0:1)
  if(showDebugRun) {
   const second=state.events.filter(e=>e.type==="damage").at(-1)
   const pace=replayPace({events:state.events,rounds:2})
   assert.equal(second.amount,5)
   assert.equal(second.countedDamage,useDeathSaves?undefined:0)
   assert.equal(pace.lastEnemyDamage,useDeathSaves?2:1)
   assert.equal(pace.gap,useDeathSaves?0:1)
   assert.equal(pace.damagingRounds,useDeathSaves?2:1)
   if(!useDeathSaves) assert.match(frameLabel(second),/при 0 хитов.*зачтено 0/)
  }
  target.tempHP=2
  state.round=3
  sim.applyDamage(state,fire,target,burn,5,rs,{roller})
  assert.equal(target.tempHP,0)
  assert.equal(target.deathFailures,useDeathSaves?2:0)
  const withBuffer=counted+(useDeathSaves?5:2)
  assert.deepEqual([fire.damageDealt,target.damageTaken,rs.enemyDamage],[withBuffer,withBuffer,withBuffer])
  if(showDebugRun && !useDeathSaves) {
   const third=state.events.filter(e=>e.type==="damage").at(-1)
   assert.equal(third.countedDamage,2)
   assert.match(frameLabel(third),/зачтено 2/)
   assert.equal(replayPace({events:state.events,rounds:3}).lastEnemyDamage,3)
  }
  sim.resolveHealing(state,healer,new Action({name:"Heal",type:"heal",healingFormula:"4",range:60}),roller,rs)
  assert.equal(target.currentHP,4)
  sim.applyDamage(state,fire,target,burn,1,rs,{roller})
  assert.equal(target.currentHP,3)
  assert.equal(rs.enemyDamage,withBuffer+1)
 }
})
