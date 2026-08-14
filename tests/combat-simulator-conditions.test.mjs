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
