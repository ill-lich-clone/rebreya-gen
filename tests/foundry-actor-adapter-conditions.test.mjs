import assert from "node:assert/strict";
import test from "node:test";

const { FoundryActorAdapter } = await import("../scripts/foundry-actor-adapter.mjs");

function actorFixture() {
  return {
    type: "character", id: "hero", uuid: "Actor.hero", name: "Hero", img: "hero.webp",
    effects: [{ id: "web", origin: "Actor.spider", statuses: new Set(["restrained"]), duration: { rounds: 2, remaining: 2 } }],
    items: [{
      type: "feat", id: "gaze", uuid: "Actor.hero.Item.gaze", name: "Frightening Gaze",
      system: { activation: { type: "action" }, activities: [{
        type: "save", id: "gaze-save", name: "Gaze", activation: { type: "action" },
        save: { ability: "wis", dc: { value: 15 } }, damage: { parts: [] },
        effects: { condition: "frightened" }, duration: { value: 2 }, range: { value: 30 }, target: { value: 1 }
      }] }
    }],
    system: {
      attributes: { hp: { value: 20, max: 20, temp: 0 }, ac: { value: 15 }, init: { mod: 0 }, movement: { walk: 30 }, prof: 3 },
      details: { level: 5 }, abilities: { str: { mod: 0, save: 0 }, dex: { mod: 0, save: 0 }, con: { mod: 0, save: 0 }, int: { mod: 0, save: 0 }, wis: { mod: 0, save: 0 }, cha: { mod: 0, save: 0 } },
      traits: { size: "med", dr: { value: [] }, dv: { value: [] }, di: { value: [] }, ci: { value: [] } }, spells: {}
    }
  };
}

test("adapter imports active and action condition payloads", () => {
  const combatant = FoundryActorAdapter.fromActor(actorFixture());

  assert.deepEqual(combatant.conditions.map(condition => condition.id), ["restrained"]);
  assert.equal(combatant.conditions[0].sourceCombatantId, "spider");
  assert.equal(combatant.conditions[0].remainingRounds, 2);
  const gaze = combatant.actions.find(action => action.sourceId === "gaze");
  assert.equal(gaze.conditionPayload.id, "frightened");
  assert.equal(gaze.executable, true);
});

test("adapter preserves unknown condition actions as visible unsupported capabilities", () => {
  const actor = actorFixture();
  actor.items[0].system.activities[0].effects.condition = "custom-doom";
  const combatant = FoundryActorAdapter.fromActor(actor);
  const gaze = combatant.actions.find(action => action.sourceId === "gaze");

  assert.ok(gaze);
  assert.equal(gaze.conditionPayload.id, "custom-doom");
  assert.equal(gaze.conditionPayload.supported, false);
  assert.equal(gaze.executable, false);
  assert.equal(gaze.damageFormula, "");
});

import { EncounterSimulator, CombatantModel, getExhaustionLevel } from "../scripts/combat-simulator.mjs"
test("source links resolve Actor and synthetic token UUIDs on the copy, never matching a sibling token",()=>{
  for (const token of [false,true]) {
    const doc=actorFixture()
    doc.effects[0].statuses=new Set(["charmed","frightened"])
    doc.effects[0].origin=token?"Scene.S.Token.T.Actor.A.Item.spell":"Actor.A.Item.spell"
    const input=FoundryActorAdapter.fromActor(doc,{team:"party",source:{position:{x:1,y:1}}})
    const one=new CombatantModel({id:token?"T":"Actor.A",tokenId:token?"T":"",actorId:"A",team:"enemy",position:{x:2,y:1}})
    const two=new CombatantModel({id:"U",tokenId:"U",actorId:token?"A":"B",team:"enemy",position:{x:1,y:2}})
    const sim=new EncounterSimulator({combatants:[input,one,two]})
    const [hero,a,b]=sim.expandCombatants()
    for(const condition of hero.conditions) assert.equal(condition.sourceCombatantId,a.id)
    assert.equal(sim.canTarget({},hero,a,{range:60}),false)
    assert.equal(sim.canTarget({},hero,b,{range:60}),true)
    assert.equal(input.conditions[0].sourceCombatantId,token?"T":"A")
  }
})
test("prepared death and stable states survive cloning, two failures are not reset to zero",()=>{
  const doc=actorFixture()
  const attr=doc.system.attributes
  attr.hp.value=0
  attr.death={success:1,failure:2}
  const read=()=>FoundryActorAdapter.fromActor(doc,{team:"party"}).cloneForRun(0)
  const hero=read()
  assert.deepEqual([hero.deathSuccesses,hero.deathFailures,hero.lifeState],[1,2,"unstable"])
  const sim=new EncounterSimulator({options:{useDeathSaves:true}})
  sim.rollDeathSave({round:1,combatants:[hero],options:sim.options,log:[]},hero,{d20:()=>5})
  assert.equal(hero.dead,true)
  attr.death.failure=3
  assert.equal(read().lifeState,"dead")
  attr.death={success:0,failure:0}
  doc.statuses=new Set(["stable"])
  assert.equal(read().lifeState,"stable")
  doc.statuses=new Set(["dead"])
  assert.equal(read().dead,true)
  doc.statuses.clear()
  attr.hp.value=5
  attr.death.failure=3
  assert.equal(read().lifeState,"active")
  assert.equal(read().deathFailures,0)
})
test("system exhaustion does not reapply prepared half HP, temporary maximum, or movement reduction",()=>{
  const doc=actorFixture()
  const attr=doc.system.attributes
  doc.effects=[{statuses:new Set(["exhaustion"]),system:{level:4}}]
  attr.hp={value:22,max:20,tempmax:2,effectiveMax:22}
  attr.exhaustion=4
  attr.movement={speeds:{walk:15},max:15}
  doc.hasConditionEffect=id=>id==="halfHealth" || id==="halfMovement"
  const read=()=>FoundryActorAdapter.fromActor(doc,{team:"party"}).cloneForRun(0)
  const hero=read()
  assert.equal(getExhaustionLevel(hero),4)
  assert.equal(hero.currentHP,22)
  assert.equal(hero.maxHP,22)
  assert.equal(hero.speed,30)
  hero.conditions[0].level=3
  new EncounterSimulator().refreshMaximumHP(hero)
  assert.equal(hero.maxHP,42)
  doc.effects=[]
  attr.exhaustion=5
  assert.equal(getExhaustionLevel(read()),5)
  attr.exhaustion=6
  assert.equal(read().dead,true)
  delete attr.exhaustion
  doc.effects=[{statuses:new Set(["exhaustion"]),system:{level:3}}]
  assert.equal(getExhaustionLevel(read()),3)
})

test("an Actor origin still blocks charm when that Actor has two linked tokens",()=>{
  const doc=actorFixture()
  doc.effects[0].statuses=new Set(["charmed"])
  const input=FoundryActorAdapter.fromActor(doc,{team:"party",source:{position:{x:1,y:1}}})
  const opponents=["A","B"].map(id=>new CombatantModel({id,tokenId:id,actorId:"spider",team:"enemy",position:{x:2,y:1}}))
  const sim=new EncounterSimulator({combatants:[input,...opponents]})
  const [hero,a,b]=sim.expandCombatants()
  for(const t of [a,b]) assert.equal(sim.canTarget({},hero,t,{range:60}),false)
})

test("a temporary dnd5e noMovement status suppresses, then releases source and species speeds",()=>{
  const doc=actorFixture()
  const attrs=doc.system.attributes
  doc.effects[0].statuses=new Set(["paralyzed"])
  doc.hasConditionEffect=id=>id==="noMovement"
  attrs.movement={units:"ft",speeds:{walk:0,swim:0,fly:0},fromSpecies:{swim:"20"},bonus:"5",multiplier:1}
  doc.system._source={attributes:{movement:{speeds:{walk:"25",swim:"",fly:"0"}}}}
  const read=()=>FoundryActorAdapter.fromActor(doc,{team:"party",source:{position:{x:0,y:0}}}).cloneForRun(0)
  const hero=read()
  const enemy=new CombatantModel({id:"foe",team:"enemy",position:{x:4,y:0}})
  const sim=new EncounterSimulator({combatants:[hero,enemy]})
  const state={combatants:[hero,enemy],options:sim.options,round:1,log:[],warnings:[]}
  const walk=()=>sim.prepareMovementForAction(state,hero,{type:"attack",tags:["melee"],range:5})
  walk()
  assert.equal(hero.position.x,0)
  sim.expireActiveEffects(hero,state)
  sim.expireActiveEffects(hero,state)
  assert.equal(hero.conditions.length,0)
  assert.deepEqual(hero.movement,{walk:30,swim:25,fly:0})
  walk()
  assert.ok(hero.position.x>=3)
  assert.equal(attrs.movement.speeds.walk,0)
  doc.hasConditionEffect=()=>false
  assert.equal(read().speed,0)
})
test("crawl restores only masked modes and preserves existing movement bonuses and metric units",()=>{
  const doc=actorFixture()
  doc.effects[0].statuses=new Set(["prone"])
  doc.hasConditionEffect=id=>id==="crawl"
  doc.system.attributes.movement={units:"m",speeds:{walk:12,swim:0,fly:0},multiplier:1}
  doc._source={system:{attributes:{movement:{speeds:{walk:"9",swim:"6",fly:"0"}}}}}
  const hero=FoundryActorAdapter.fromActor(doc)
  assert.ok(Math.abs(hero.movement.walk - 12/.3048)<1e-6)
  assert.ok(Math.abs(hero.movement.swim - 6/.3048)<1e-6)
  assert.equal(hero.movement.fly,0)
})
