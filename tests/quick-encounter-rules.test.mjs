import assert from "node:assert/strict";
import test from "node:test";

import {
  averageFormula,
  classifyEnemyAction,
  medianPartyMaxHP,
  pricePlayerResource
} from "../scripts/quick-encounter/quick-encounter-rules.mjs";

test("Golkrand player resources use the exact approved reductions", () => {
  const cases = [
    [{ kind: "feature", usesMax: 2, recoveryPeriods: ["sr", "lr"] }, 6, false],
    [{ kind: "feature", usesMax: 1, recoveryPeriods: ["lr"] }, 18, false],
    [{ kind: "feature", usesMax: 4, proficiencyBonus: 4, recoveryPeriods: ["lr"] }, 3, false],
    [{ kind: "magic-item", spentCharges: 1 }, 0.5, false],
    [{ kind: "magic-item", spentCharges: 5 }, 2.5, false],
    [{ kind: "magic-item", dawnOnce: true }, 9, false],
    [{ kind: "spell", spellLevel: 1 }, 1, false],
    [{ kind: "spell", spellLevel: 2 }, 2, false],
    [{ kind: "spell", spellLevel: 3 }, 3, false],
    [{ kind: "spell", spellLevel: 4 }, 5, false],
    [{ kind: "spell", spellLevel: 5 }, 6, false],
    [{ kind: "spell", spellLevel: 6 }, 9, false],
    [{ kind: "spell", spellLevel: 7 }, 0, true],
    [{ kind: "spell", spellLevel: 9 }, 0, true]
  ];

  for (const [resource, difficultyReduction, endsEncounter] of cases) {
    assert.deepEqual(
      {
        difficultyReduction: pricePlayerResource(resource).difficultyReduction,
        endsEncounter: pricePlayerResource(resource).endsEncounter
      },
      { difficultyReduction, endsEncounter }
    );
  }
});

test("ambiguous resources require GM pricing instead of inventing a reduction", () => {
  assert.deepEqual(pricePlayerResource({ kind: "unknown" }), {
    difficultyReduction: null,
    endsEncounter: false,
    requiresReview: true,
    rule: "unclassified",
    reason: "Не удалось доказательно определить стоимость ресурса."
  });
});

test("dice averages support the imported action formulas used by the examples", () => {
  assert.equal(averageFormula("2d8 + 4"), 13);
  assert.equal(averageFormula("4d12 + 9"), 35);
  assert.equal(averageFormula("12d10"), 66);
});

test("Golkrand examples classify to absolute 4 10 15 20 prices", () => {
  const party = [{ maxHP: 90 }, { maxHP: 100 }, { maxHP: 110 }, { maxHP: 120 }, { maxHP: 130 }];
  const cases = [
    [{ name: "Лук", damageFormula: "2d8+4", targetCount: 1 }, 4],
    [{ name: "Размашистый удар", damageFormula: "4d12+9", targetCount: 1, melee: true }, 10],
    [{ name: "Драконий укус", damageFormula: "4d10+10", targetCount: 1, melee: true }, 10],
    [{ name: "Камень", damageFormula: "4d10+6", targetCount: 1, ranged: true, heavy: true }, 15],
    [{ name: "Слабая волна", damageFormula: "2d4", targetCount: 2, area: true, recharge: true }, 20],
    [{ name: "Электрическое дыхание", damageFormula: "12d10", targetCount: 2, area: true, recharge: true }, 20],
    [{ name: "Обвал", damageFormula: "10d10", targetCount: 5, area: true, changesScene: true }, 20]
  ];
  for (const [action, cost] of cases) assert.equal(classifyEnemyAction(action, party).cost, cost);
});

test("missing HP uses the level estimate and marks the category approximate", () => {
  assert.equal(medianPartyMaxHP([{ level: 5 }, { level: 5 }]).value, 38);
  assert.equal(classifyEnemyAction({ damageFormula: "2d10", targetCount: 1 }, [{ level: 5 }]).approximate, true);
});

test("a short-rest feature matching proficiency does not receive the long-rest price", () => {
  const feature = { kind: "feature", proficiencyBonus: 2, usesMax: 2 };
  assert.equal(pricePlayerResource({ ...feature, recoveryPeriods: ["sr", "lr"] }).difficultyReduction, 6);
  assert.equal(pricePlayerResource({ ...feature, recoveryPeriods: ["lr"] }).difficultyReduction, 3);
  assert.equal(pricePlayerResource(feature).difficultyReduction, null);
  assert.equal(pricePlayerResource({ kind: "magic-item", usesMax: 7, spentCharges: 2, dawnOnce: true }).difficultyReduction, 1);
});

test("an attack sequence is counted once and priced from the same formula engine as combat", () => {
  const party = [{ maxHP: 30 }];
  const single = { damageFormula: "1d6 + 2" };
  const attack = classifyEnemyAction({ ...single, attacks: [single] }, party);
  assert.equal(attack.metrics.expectedDamage, 5.5);
  assert.equal(attack.cost, 10);
  const multi = classifyEnemyAction({ damageFormula: "2d6 + 4", attacks: [single, single] }, party);
  assert.equal(multi.metrics.expectedDamage, 11);
  assert.equal(classifyEnemyAction({ ...single, attacks: [{}] }, party).metrics.expectedDamage, 5.5);
  assert.equal(averageFormula("2 * (1d6 + 2) - 1d4"), 8.5);
  assert.equal(classifyEnemyAction({ damageFormula: "1d6+@invalid" }, party).approximate, true);
  assert.equal(classifyEnemyAction({ area: true, recharge: true, targetCount: 1 }, party).cost, 20);
});
