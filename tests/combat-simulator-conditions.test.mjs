import assert from "node:assert/strict";
import test from "node:test";
import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../scripts/combat-simulator.mjs";

function countingRng(value = 0.5) {
  let calls = 0;
  const rng = () => { calls += 1; return value; };
  rng.calls = () => calls;
  return rng;
}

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

  let rollIndex = 0;
  simulator.resolveAttackDamage(state, attacker, target, sword, new DiceRoller(() => [0, 0.5, 0, 0][rollIndex++]), stats);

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

test("same-source condition refreshes while different sources coexist", () => {
  const fear = new CombatActionModel({ id: "fear", name: "Fear", type: "save", conditionPayload: { id: "frightened", remainingRounds: 1 } });
  const strongerFear = new CombatActionModel({ id: "fear-2", name: "Fear", type: "save", conditionPayload: { id: "frightened", remainingRounds: 3 } });
  const casterA = new CombatantModel({ id: "a", name: "A", team: "enemy" });
  const casterB = new CombatantModel({ id: "b", name: "B", team: "enemy" });
  const target = new CombatantModel({ name: "Hero", team: "party" });
  const simulator = new EncounterSimulator({ combatants: [casterA, casterB, target] });
  const state = new SimulationState({ combatants: [casterA, casterB, target], options: simulator.options });

  simulator.applyCondition(state, casterA, target, fear);
  simulator.applyCondition(state, casterA, target, strongerFear);
  simulator.applyCondition(state, casterB, target, fear);

  assert.equal(target.conditions.length, 2);
  assert.equal(target.conditions.find(condition => condition.sourceCombatantId === "a").remainingRounds, 3);
  assert.equal(target.conditions.find(condition => condition.sourceCombatantId === "b").remainingRounds, 1);
});

test("incapacitated combatant cannot take a turn", () => {
  const actor = new CombatantModel({ name: "Stunned", conditions: ["stunned"], actions: [new CombatActionModel({ damageFormula: "9" })] });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy" });
  const simulator = new EncounterSimulator({ combatants: [actor, enemy] });
  const state = new SimulationState({ combatants: [actor, enemy], options: simulator.options, rng: () => 0 });

  assert.equal(simulator.runTurn(state, actor, new DiceRoller(() => 0), simulator.createRoundStats(state)), true);
  assert.equal(enemy.currentHP, enemy.maxHP);
});

test("melee paladin prioritizes a reachable paralyzed target for critical Divine Smite", () => {
  const sword = new CombatActionModel({ name: "Longsword", type: "attack", attackBonus: 6, damageFormula: "1d8+3", range: 5, tags: ["weapon", "melee"] });
  const paladin = new CombatantModel({
    name: "Paladin", team: "party", position: { x: 0, y: 0 }, actions: [sword],
    spellSlots: { 1: { value: 1, max: 1 } },
    riders: [{ name: "Divine Smite", kind: "divine-smite", trigger: "weapon-hit", spellLevel: 1, maxDice: 5 }]
  });
  const normal = new CombatantModel({ id: "normal", name: "Normal Ogre", team: "enemy", AC: 12, maxHP: 30, position: { x: 1, y: 1 } });
  const paralyzed = new CombatantModel({ id: "paralyzed", name: "Paralyzed Ogre", team: "enemy", AC: 12, maxHP: 30, position: { x: 1, y: 0 }, conditions: ["paralyzed"] });
  const simulator = new EncounterSimulator({ combatants: [paladin, normal, paralyzed], options: { showDebugRun: true, showDecisionReasons: true, useTacticalVariance: false } });
  const state = new SimulationState({ combatants: [paladin, normal, paralyzed], options: simulator.options, rng: () => 0.5, tacticalRng: () => 0.5 });

  assert.equal(simulator.chooseTargets(state, paladin, sword)[0].name, "Paralyzed Ogre");
  assert.match(state.log.join("\n"), /paralyzed.*critical.*Divine Smite/i);
});

test("all fifteen base conditions normalize without loss", () => {
  const ids = ["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"];
  assert.deepEqual(new CombatantModel({ conditions: ids }).conditions.map(condition => condition.id), ids);
});

test("charmed combatant refuses to target the charm source", () => {
  const attack = new CombatActionModel({ name: "Strike", attackBonus: 5, damageFormula: "1", range: 30 });
  const actor = new CombatantModel({ name: "Charmed", team: "party", actions: [attack], conditions: [{ id: "charmed", sourceCombatantId: "charmer" }] });
  const charmer = new CombatantModel({ id: "charmer", name: "Charmer", team: "enemy" });
  const other = new CombatantModel({ id: "other", name: "Other", team: "enemy" });
  const simulator = new EncounterSimulator({ combatants: [actor, charmer, other] });
  const state = new SimulationState({ combatants: [actor, charmer, other], options: simulator.options, rng: () => 0.5 });
  assert.equal(simulator.chooseTargets(state, actor, attack)[0].id, "other");
});

test("condition end save removes an incapacitating condition on its turn", () => {
  const actor = new CombatantModel({ name: "Stunned", conditions: [{ id: "stunned", endSave: { ability: "con", dc: 10 } }] });
  const enemy = new CombatantModel({ name: "Enemy", team: "enemy" });
  const simulator = new EncounterSimulator({ combatants: [actor, enemy], options: { showDebugRun: true } });
  const state = new SimulationState({ combatants: [actor, enemy], options: simulator.options, rng: () => 0.99 });
  simulator.runTurn(state, actor, new DiceRoller(() => 0.99), simulator.createRoundStats(state));
  assert.equal(actor.conditions.some(condition => condition.id === "stunned"), false);
});

test("exhaustion levels alter maximum hp and level six kills", () => {
  const levelFour = new CombatantModel({ maxHP: 40, currentHP: 40, conditions: [{ id: "exhaustion", level: 4 }] });
  const levelSix = new CombatantModel({ maxHP: 40, conditions: [{ id: "exhaustion", level: 6 }] });
  assert.equal(levelFour.maxHP, 20);
  assert.equal(levelFour.currentHP, 20);
  assert.equal(levelSix.dead, true);
});

test("attack-affecting conditions change real d20 roll mode while deafened stays neutral", () => {
  for (const [condition, expectedRolls] of [["blinded", 2], ["frightened", 2], ["poisoned", 2], ["prone", 2], ["restrained", 2], ["invisible", 2], ["deafened", 1]]) {
    const attack = new CombatActionModel({ name: "Strike", attackBonus: 20, damageFormula: "1", range: 5, tags: ["melee"] });
    const actor = new CombatantModel({ name: condition, team: "party", actions: [attack], conditions: [condition], position: { x: 0, y: 0 } });
    const target = new CombatantModel({ name: "Target", team: "enemy", position: { x: 1, y: 0 } });
    const simulator = new EncounterSimulator({ combatants: [actor, target] });
    const state = new SimulationState({ combatants: [actor, target], options: simulator.options });
    const rng = countingRng();
    simulator.resolveAttackDamage(state, actor, target, attack, new DiceRoller(rng), simulator.createRoundStats(state));
    assert.equal(rng.calls(), expectedRolls, condition);
  }
});

test("frightened combatant cannot approach its source", () => {
  const claw = new CombatActionModel({ name: "Claw", damageFormula: "1", range: 5, tags: ["melee"] });
  const actor = new CombatantModel({ id: "victim", name: "Victim", team: "party", speed: 30, position: { x: 6, y: 0 }, actions: [claw], conditions: [{ id: "frightened", sourceCombatantId: "dragon" }] });
  const dragon = new CombatantModel({ id: "dragon", name: "Dragon", team: "enemy", position: { x: 0, y: 0 } });
  const simulator = new EncounterSimulator({ combatants: [actor, dragon], options: { showDecisionReasons: true, showDebugRun: true } });
  const state = new SimulationState({ combatants: [actor, dragon], options: simulator.options });
  assert.equal(simulator.moveTowardTargetRange(state, actor, dragon, 5, new DiceRoller(() => 0.5), simulator.createRoundStats(state), claw), false);
  assert.deepEqual(actor.position, { x: 6, y: 0 });
});

test("grappled and restrained stop movement while prone and exhaustion reduce it", () => {
  for (const [condition, expectedX] of [["grappled", 0], ["restrained", 0], ["prone", 3], [{ id: "exhaustion", level: 2 }, 3], [{ id: "exhaustion", level: 5 }, 0]]) {
    const claw = new CombatActionModel({ name: "Claw", type: "attack", damageFormula: "1", range: 5, tags: ["melee"] });
    const actor = new CombatantModel({ name: "Mover", team: "party", speed: 30, position: { x: 0, y: 0 }, conditions: [condition], actions: [claw], roundsWithoutDamage: 5 });
    const target = new CombatantModel({ name: "Target", team: "enemy", position: { x: 10, y: 0 } });
    const simulator = new EncounterSimulator({ combatants: [actor, target] });
    const state = new SimulationState({ combatants: [actor, target], options: simulator.options });
    simulator.moveTowardTargetRange(state, actor, target, 5, new DiceRoller(() => 0.5), simulator.createRoundStats(state), claw);
    assert.equal(actor.position.x, expectedX, typeof condition === "string" ? condition : `exhaustion ${condition.level}`);
  }
});

test("applying and expiring exhaustion updates maximum hp", () => {
  const exhaustion = new CombatActionModel({ id: "drain", type: "save", conditionPayload: { id: "exhaustion", level: 4, remainingRounds: 1 } });
  const source = new CombatantModel({ id: "source", team: "enemy" });
  const target = new CombatantModel({ team: "party", maxHP: 40, currentHP: 40 });
  const simulator = new EncounterSimulator({ combatants: [source, target] });
  const state = new SimulationState({ combatants: [source, target], options: simulator.options });

  simulator.applyCondition(state, source, target, exhaustion);
  assert.equal(target.maxHP, 20);
  simulator.expireActiveEffects(target, state, new DiceRoller(() => 0.5));
  assert.equal(target.maxHP, 40);
  assert.equal(target.currentHP, 20);
});

test("petrified target auto-fails dexterity save and resists damage", () => {
  const blast = new CombatActionModel({ name: "Blast", type: "save", saveDC: 1, saveAbility: "dex", damageFormula: "10", damageType: "fire", tags: [] });
  const caster = new CombatantModel({ name: "Caster", team: "party" });
  const target = new CombatantModel({ name: "Statue", team: "enemy", maxHP: 20, conditions: ["petrified"] });
  const simulator = new EncounterSimulator({ combatants: [caster, target], options: { useAdvantage: false, useResistances: true } });
  const state = new SimulationState({ combatants: [caster, target], options: simulator.options });
  simulator.resolveSaveDamage(state, caster, target, blast, new DiceRoller(() => 0.99), simulator.createRoundStats(state));
  assert.equal(target.currentHP, 15);
});

test("condition-only save action applies its condition without invented fallback damage", () => {
  const gaze = new CombatActionModel({
    name: "Dreadful Gaze",
    type: "save",
    saveDC: 15,
    saveAbility: "wis",
    conditionPayload: { id: "frightened", remainingRounds: 2 }
  });
  const source = new CombatantModel({ id: "mummy", name: "Mummy", team: "enemy", actions: [gaze] });
  const target = new CombatantModel({ name: "Hero", team: "party", maxHP: 20 });
  const simulator = new EncounterSimulator({ combatants: [source, target], options: { showDebugRun: true } });
  const state = new SimulationState({ combatants: [source, target], options: simulator.options });

  assert.equal(gaze.damageFormula, "");
  assert.deepEqual(gaze.damageParts, []);
  simulator.resolveSaveDamage(state, source, target, gaze, new DiceRoller(() => 0), simulator.createRoundStats(state));

  assert.equal(target.currentHP, 20);
  assert.equal(target.conditions.some(condition => condition.id === "frightened" && condition.sourceCombatantId === "mummy"), true);
  assert.match(state.log.join("\n"), /suffers frightened/i);
});

test("automatic melee critical remains active when advantage rolls are disabled", () => {
  const sword = new CombatActionModel({ name: "Sword", type: "attack", attackBonus: 20, damageFormula: "1d8", range: 5, tags: ["melee"] });
  const attacker = new CombatantModel({ name: "Knight", team: "party", position: { x: 0, y: 0 } });
  const target = new CombatantModel({ name: "Paralyzed", team: "enemy", maxHP: 20, position: { x: 1, y: 0 }, conditions: ["paralyzed"] });
  const simulator = new EncounterSimulator({ combatants: [attacker, target], options: { useAdvantage: false, useCriticalHits: true } });
  const state = new SimulationState({ combatants: [attacker, target], options: simulator.options });

  simulator.resolveAttackDamage(state, attacker, target, sword, new DiceRoller(() => 0.05), simulator.createRoundStats(state));
  assert.equal(target.currentHP, 18);
});
