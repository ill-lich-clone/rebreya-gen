import assert from "node:assert/strict";
import test from "node:test";
import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../scripts/combat-simulator.mjs";

test("conditions normalize canonical ids and clone independently", () => {
  const actor = new CombatantModel({
    name: "Target",
    conditions: ["Poisoned", { id: "frightened", sourceCombatantId: "dragon", remainingRounds: 2 }]
  });

  assert.deepEqual(actor.conditions.map(condition => condition.id), ["poisoned", "frightened"]);
  assert.equal(actor.conditions[1].sourceCombatantId, "dragon");
  assert.equal(actor.conditions[1].remainingRounds, 2);
  assert.notEqual(actor.cloneForRun().conditions[0], actor.conditions[0]);
});

test("paralyzed target gives melee advantage and an automatic critical hit", () => {
  const sword = new CombatActionModel({ name: "Sword", type: "attack", attackBonus: 10, damageFormula: "1d8", range: 5, tags: ["weapon"] });
  const attacker = new CombatantModel({ name: "Knight", team: "party", position: { x: 0, y: 0 }, actions: [sword] });
  const target = new CombatantModel({ name: "Paralyzed Ogre", team: "enemy", AC: 20, maxHP: 30, position: { x: 1, y: 0 }, conditions: ["paralyzed"] });
  const simulator = new EncounterSimulator({ combatants: [attacker, target], options: { useCriticalHits: true, showDebugRun: true } });
  const state = new SimulationState({ combatants: [attacker, target], options: simulator.options, rng: () => 0 });
  const stats = simulator.createRoundStats(state);

  simulator.resolveAttackDamage(state, attacker, target, sword, new DiceRoller(() => 0), stats);

  assert.equal(target.currentHP, 28);
  assert.match(state.log.join("\n"), /crit/i);
});

test("successful hit applies a declared condition unless the target is immune", () => {
  const sting = new CombatActionModel({ name: "Sting", attackBonus: 10, damageFormula: "1", conditionPayload: { id: "poisoned", remainingRounds: 2 } });
  const attacker = new CombatantModel({ name: "Spider", team: "enemy", actions: [sting] });
  const target = new CombatantModel({ name: "Hero", team: "party", AC: 10 });
  const immune = new CombatantModel({ name: "Immune", team: "party", AC: 10, conditionImmunities: ["poisoned"] });
  const simulator = new EncounterSimulator({ combatants: [attacker, target, immune], options: { showDebugRun: true } });
  const state = new SimulationState({ combatants: [attacker, target, immune], options: simulator.options, rng: () => 0 });
  const stats = simulator.createRoundStats(state);

  simulator.resolveAttackDamage(state, attacker, target, sting, new DiceRoller(() => 0.9), stats);
  simulator.resolveAttackDamage(state, attacker, immune, sting, new DiceRoller(() => 0.9), stats);

  assert.deepEqual(target.conditions.map(condition => condition.id), ["poisoned"]);
  assert.deepEqual(immune.conditions, []);
  assert.match(state.log.join("\n"), /immune.*poisoned/i);
});
