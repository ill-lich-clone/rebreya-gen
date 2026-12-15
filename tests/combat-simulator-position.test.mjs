import assert from "node:assert/strict";
import test from "node:test";
import {
  CombatActionModel,
  CombatantModel,
  DiceRoller,
  EncounterSimulator,
  SimulationState
} from "../scripts/combat-simulator.mjs";

function runOne(combatants, options = {}) {
  const simulator = new EncounterSimulator({
    combatants,
    options: {
      useInitiative: false,
      showDebugRun: true,
      maxRounds: 1,
      seed: "position-test",
      ...options
    }
  });
  return simulator.runOnce(0);
}

function countLogMatches(log, pattern) {
  return log.filter(line => pattern.test(line)).length;
}

test("melee combatant moves into reach before attacking", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 30,
      AC: 16,
      speed: 30,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Longsword",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 10,
      AC: 10,
      position: { x: 7, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Fighter moves/);
  assert.match(log, /\[attack\] Fighter -> Ogre/);
  assert.ok(result.party[0].position.x > 0);
});

test("combatant with two action slots can dash once and still attack", () => {
  const result = runOne([
    new CombatantModel({
      name: "Anfisa",
      team: "party",
      maxHP: 140,
      AC: 14,
      speed: 30,
      actionSlotsPerTurn: 2,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Halberd",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 50,
      AC: 10,
      speed: 0,
      position: { x: 13, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Anfisa moves \(0, 0\) -> \(6, 0\) toward Dragon/);
  assert.match(log, /\[dash\] Anfisa uses Dash: \(6, 0\) -> \(12, 0\) toward Dragon/);
  assert.match(log, /\[attack\] Anfisa -> Dragon/);
  assert.equal(result.party[0].position.x, 12);
});

test("combatant with two action slots can convert both actions into extra movement", () => {
  const result = runOne([
    new CombatantModel({
      name: "Anfisa",
      team: "party",
      maxHP: 140,
      AC: 14,
      speed: 30,
      actionSlotsPerTurn: 2,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Halberd",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 50,
      AC: 10,
      speed: 0,
      position: { x: 18, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Anfisa moves \(0, 0\) -> \(6, 0\) toward Dragon/);
  assert.match(log, /\[dash\] Anfisa uses Dash: \(6, 0\) -> \(12, 0\) toward Dragon/);
  assert.match(log, /\[dash\] Anfisa uses Dash: \(12, 0\) -> \(17, 0\) toward Dragon/);
  assert.doesNotMatch(log, /\[attack\] Anfisa -> Dragon/);
  assert.equal(result.party[0].position.x, 17);
});

test("single action combatant can dash into reach but cannot attack after spending the action", () => {
  const result = runOne([
    new CombatantModel({
      name: "Runner",
      team: "party",
      maxHP: 30,
      AC: 14,
      speed: 30,
      actionSlotsPerTurn: 1,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Spear",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      speed: 0,
      position: { x: 13, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[dash\] Runner uses Dash: \(6, 0\) -> \(12, 0\) toward Ogre/);
  assert.doesNotMatch(log, /\[attack\] Runner -> Ogre/);
  assert.equal(result.party[0].position.x, 12);
});

// Spending the last 5 feet does not reduce speed to zero. A creature
// whose speed is actually zero can take Dodge but gets no protection.
for (const speed of [0,5]) test("combatant dodges when no action can affect a target after movement, speed "+speed, () => {
  const result = runOne([
    new CombatantModel({
      name: "Pinned",
      team: "party",
      maxHP: 30,
      AC: 14,
      speed,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Dagger",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Archer",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      speed: 0,
      position: { x: 20, y: 0 },
      actions: [new CombatActionModel({
        name: "Shortbow",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 150,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[dodge\] Pinned uses Dodge/);
  assert.match(log, /\[attack\] Archer -> Pinned/);
  if (speed>0) assert.match(log, /\[attack\] Archer -> Pinned .*disadvantage: Pinned protected/);
  else assert.doesNotMatch(log, /\[attack\] Archer -> Pinned .*disadvantage/);
  assert.doesNotMatch(log, /\[attack\] Pinned -> Archer/);
});

test("damage log includes target hit points after a hit", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 30,
      AC: 16,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Sword",
        type: "attack",
        attackBonus: 99,
        damageFormula: "5",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 20,
      AC: 10,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /Fighter наносит Ogre 5 урона \(Sword\); HP 15\/20/);
});

test("melee movement respects occupied size when closing on a large target", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 30,
      AC: 16,
      speed: 30,
      position: { x: 3, y: 0 },
      actions: [new CombatActionModel({
        name: "Longsword",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 10,
      AC: 10,
      position: { x: 10, y: 0 },
      size: { width: 4, height: 4 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 10,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Fighter moves/);
  assert.match(log, /\[attack\] Fighter -> Dragon/);
  assert.equal(result.party[0].position.x, 9);
});

test("melee action range is used as reach when explicit reach is missing", () => {
  const result = runOne([
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 300,
      AC: 22,
      speed: 0,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 15,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Hero",
      team: "party",
      maxHP: 10,
      AC: 10,
      speed: 0,
      position: { x: 3, y: 0 },
      actions: [new CombatActionModel({
        name: "Punch",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.doesNotMatch(log, /\[movement\] Dragon/);
  assert.match(log, /\[attack\] Dragon -> Hero \(Bite\)/);
});

test("movement positions stay on whole grid cells", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 30,
      AC: 16,
      speed: 30,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Longsword",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 10,
      AC: 10,
      position: { x: 7, y: 3 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const movementLines = result.debugLog.filter(line => line.includes("[movement]"));
  assert.ok(movementLines.length > 0);
  assert.ok(movementLines.every(line => !/\d+\.\d/.test(line)), movementLines.join("\n"));
  assert.ok(Number.isInteger(result.party[0].position.x));
  assert.ok(Number.isInteger(result.party[0].position.y));
});

test("ranged combatant backs away from melee threat and logs opportunity attack", () => {
  const result = runOne([
    new CombatantModel({
      name: "Archer",
      team: "party",
      maxHP: 40,
      AC: 15,
      initiativeBonus: 5,
      speed: 30,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Longbow",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 150,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 10,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Archer moves/);
  assert.match(log, /\[opportunity\] Ogre attacks Archer/);
  assert.ok(result.party[0].position.x < 10);
});

test("opportunity attack uses a weapon melee attack instead of a melee spell cantrip", () => {
  const result = runOne([
    new CombatantModel({
      name: "Archer",
      team: "party",
      maxHP: 40,
      AC: 15,
      initiativeBonus: 5,
      speed: 30,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Longbow",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 150,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    }),
    new CombatantModel({
      name: "Spellblade",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Booming Blade",
          type: "attack",
          attackBonus: 99,
          damageFormula: "100",
          reach: 5,
          tags: ["spell", "cantrip", "melee", "msak"]
        }),
        new CombatActionModel({
          name: "Sword",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          reach: 5,
          tags: ["weaponAttack", "melee", "mwak"]
        })
      ]
    })
  ], { opportunityDisengageDropChance: 2 });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[opportunity\] Spellblade attacks Archer \(Sword\)/);
  assert.doesNotMatch(log, /\[opportunity\] Spellblade attacks Archer \(Booming Blade\)/);
});

test("lethal opportunity risk makes a ranged combatant disengage", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 10,
      AC: 12,
      initiativeBonus: 5,
      speed: 30,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Fire Bolt",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 120,
        tags: ["spell", "cantrip", "ranged", "rsak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Crushing Club",
        type: "attack",
        attackBonus: 99,
        damageFormula: "2d6 + 8",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { seed: "disengage-safe" });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Wizard disengages/);
  assert.doesNotMatch(log, /\[opportunity\] Ogre attacks Wizard/);
  assert.doesNotMatch(log, /Fire Bolt/);
});

test("decision reasoning log explains opportunity risk when enabled", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 10,
      AC: 12,
      initiativeBonus: 5,
      speed: 30,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Fire Bolt",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 120,
        tags: ["spell", "cantrip", "ranged", "rsak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Crushing Club",
        type: "attack",
        attackBonus: 99,
        damageFormula: "2d6 + 8",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { seed: "disengage-risk", showDecisionReasons: true });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[reasoning\] Wizard action candidates:/);
  assert.match(log, /\[reasoning\] Wizard opportunity risk .*threshold 80%.*risk tolerance 20%/);
});

test("decision reasoning log is hidden by default", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 10,
      AC: 12,
      initiativeBonus: 5,
      speed: 30,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Fire Bolt",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 120,
        tags: ["spell", "cantrip", "ranged", "rsak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Crushing Club",
        type: "attack",
        attackBonus: 99,
        damageFormula: "2d6 + 8",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { seed: "disengage-risk" });

  assert.doesNotMatch(result.debugLog.join("\n"), /\[reasoning\]/);
});

test("effect scoring values haste on the best ally instead of only the caster", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 30,
      AC: 12,
      spellSlots: { 3: { value: 1, max: 1 } },
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Haste",
          type: "effect",
          actionSlot: "action",
          spellLevel: 3,
          consumesSpellSlot: true,
          targetMode: "allies",
          range: 30,
          effect: {
            kind: "haste",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            hastedWeaponAttack: true,
            skipTurnOnEnd: true
          },
          tags: ["spell", "concentration", "haste"]
        }),
        new CombatActionModel({
          name: "Fire Bolt",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          range: 120,
          tags: ["spell", "cantrip", "ranged", "rsak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Anfisa",
      team: "party",
      maxHP: 140,
      AC: 14,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({
        name: "Halberd",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1d12 + 20",
        reach: 10,
        tags: ["weapon", "weaponAttack", "mwak", "melee", "heavy"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 300,
      AC: 10,
      position: { x: 3, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], {
    effectActionScoreThreshold: 520,
    showDecisionReasons: true,
    partyTacticalIntelligence: 10
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /Wizard uses Haste on Anfisa/);
  assert.match(log, /\[reasoning\] Wizard action effect: .*Haste .*target Anfisa/);
});

test("self effects resolve on the caster even when the action has default target mode", () => {
  const result = runOne([
    new CombatantModel({
      name: "Barbarian",
      team: "party",
      maxHP: 80,
      AC: 14,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Rage",
          type: "effect",
          actionSlot: "bonus",
          effect: {
            kind: "rage",
            damageBonus: 2
          },
          tags: ["rage"]
        }),
        new CombatActionModel({
          name: "Greataxe",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1d12 + 4",
          reach: 5,
          tags: ["weapon", "weaponAttack", "mwak", "melee", "str"]
        })
      ]
    }),
    new CombatantModel({
      name: "Champion",
      team: "party",
      maxHP: 200,
      AC: 20,
      position: { x: 0, y: 1 },
      actions: [new CombatActionModel({
        name: "Nova Strike",
        type: "attack",
        attackBonus: 99,
        damageFormula: "12d12",
        reach: 5,
        tags: ["weapon", "weaponAttack", "mwak", "melee"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 200,
      AC: 10,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { showDecisionReasons: true });

  const log = result.debugLog.join("\n");
  assert.match(log, /Barbarian uses Rage on Barbarian/);
  assert.doesNotMatch(log, /Barbarian uses Rage on Champion/);
});

test("sustained caster effects are not recast on the same living target", () => {
  const result = runOne([
    new CombatantModel({
      name: "Ranger",
      team: "party",
      maxHP: 80,
      AC: 16,
      initiativeBonus: 5,
      spellSlots: { 1: { value: 2, max: 2 } },
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Hunter's Mark",
          type: "effect",
          actionSlot: "bonus",
          spellLevel: 1,
          consumesSpellSlot: true,
          range: 90,
          effect: {
            kind: "hunters-mark",
            concentration: true,
            durationRounds: 10,
            targetTeam: "enemy",
            applyToCaster: true,
            weaponDamageParts: [{ formula: "1d6", type: "force" }]
          },
          tags: ["spell", "concentration"]
        }),
        new CombatActionModel({
          name: "Longbow",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          range: 150,
          tags: ["weapon", "weaponAttack", "ranged", "rwak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 999,
      AC: 10,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], {
    maxRounds: 2,
    showDecisionReasons: true
  });

  assert.equal(countLogMatches(result.debugLog, /Ranger uses Hunter's Mark on Ogre/), 1);
  assert.equal(countLogMatches(result.debugLog, /Ranger loses Hunter's Mark \(new concentration\)/), 0);
});

test("ally buffs do not move away from and back toward an enemy before casting", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 30,
      AC: 12,
      spellSlots: { 3: { value: 1, max: 1 } },
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Haste",
          type: "effect",
          actionSlot: "action",
          spellLevel: 3,
          consumesSpellSlot: true,
          targetMode: "allies",
          range: 30,
          effect: {
            kind: "haste",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            hastedWeaponAttack: true,
            skipTurnOnEnd: true
          },
          tags: ["spell", "concentration", "haste"]
        }),
        new CombatActionModel({
          name: "Fire Bolt",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          range: 120,
          tags: ["spell", "cantrip", "ranged", "rsak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 120,
      AC: 18,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Greatsword",
        type: "attack",
        attackBonus: 99,
        damageFormula: "4d12 + 20",
        reach: 5,
        tags: ["weapon", "weaponAttack", "mwak", "melee"]
      })]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 999,
      AC: 10,
      speed: 30,
      position: { x: 6, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], {
    effectActionScoreThreshold: 200,
    showDecisionReasons: true,
    partyTacticalIntelligence: 10
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /Wizard uses Haste on Fighter/);
  assert.doesNotMatch(log, /\[movement\] Wizard moves away/);
  assert.doesNotMatch(log, /\[movement\] Wizard moves .*toward Dragon/);
});

test("melee spell attacks do not step away before closing", () => {
  const result = runOne([
    new CombatantModel({
      name: "Blade",
      team: "party",
      maxHP: 40,
      AC: 16,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Booming Blade",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        range: 5,
        tags: ["spell", "cantrip", "melee", "msak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 200,
      AC: 10,
      speed: 30,
      position: { x: 2, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { showDecisionReasons: true });

  const log = result.debugLog.join("\n");
  assert.doesNotMatch(log, /\[movement\] Blade moves away/);
  assert.match(log, /\[attack\] Blade -> Ogre .*Booming Blade/);
});

test("decision reasoning log shows target candidates even without tactical variance", () => {
  const result = runOne([
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Tank",
      team: "party",
      maxHP: 200,
      AC: 20,
      currentHP: 200,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({ name: "Punch", damageFormula: "1", attackBonus: -20 })]
    }),
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 30,
      AC: 10,
      currentHP: 10,
      position: { x: 1, y: 1 },
      actions: [new CombatActionModel({ name: "Dagger", damageFormula: "1", attackBonus: -20 })]
    })
  ], {
    enemyTacticalIntelligence: 10,
    showDecisionReasons: true,
    useTacticalVariance: false
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[reasoning\] Ogre target candidates for Club: Wizard .* \| Tank /);
});

test("zero tactical intelligence uses a basic attack against the tank", () => {
  const result = runOne([
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Fireball",
          type: "save",
          saveDC: 99,
          damageFormula: "8d6",
          range: 150,
          tags: ["spell", "aoe"]
        }),
        new CombatActionModel({
          name: "Club",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          reach: 5,
          tags: ["weaponAttack", "melee", "mwak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Tank",
      team: "party",
      maxHP: 200,
      AC: 20,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({ name: "Punch", damageFormula: "1", attackBonus: -20 })]
    }),
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 1, y: 1 },
      actions: [new CombatActionModel({ name: "Dagger", damageFormula: "1", attackBonus: -20 })]
    })
  ], {
    enemyTacticalIntelligence: 0,
    showDecisionReasons: true
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[reasoning\] Ogre tactical intelligence 0\/10/);
  assert.match(log, /\[attack\] Ogre -> Tank .*Club/);
  assert.doesNotMatch(log, /Ogre Fireball/);
});

test("very low tactical intelligence still favors basic tank pressure over optimized plays", () => {
  const result = runOne([
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Fireball",
          type: "save",
          saveDC: 99,
          damageFormula: "8d6",
          range: 150,
          tags: ["spell", "aoe"]
        }),
        new CombatActionModel({
          name: "Club",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          reach: 5,
          tags: ["weaponAttack", "melee", "mwak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Tank",
      team: "party",
      maxHP: 200,
      AC: 20,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({ name: "Punch", damageFormula: "1", attackBonus: -20 })]
    }),
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 1, y: 1 },
      actions: [new CombatActionModel({ name: "Dagger", damageFormula: "1", attackBonus: -20 })]
    })
  ], {
    enemyTacticalIntelligence: 1,
    showDecisionReasons: true
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[reasoning\] Ogre tactical intelligence 1\/10/);
  assert.match(log, /\[attack\] Ogre -> Tank .*Club/);
  assert.doesNotMatch(log, /Ogre Fireball/);
});

test("high tactical intelligence focuses the vulnerable target", () => {
  const result = runOne([
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Tank",
      team: "party",
      maxHP: 200,
      AC: 20,
      currentHP: 200,
      position: { x: 1, y: 0 },
      actions: [new CombatActionModel({ name: "Punch", damageFormula: "1", attackBonus: -20 })]
    }),
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 30,
      AC: 10,
      currentHP: 10,
      position: { x: 1, y: 1 },
      actions: [new CombatActionModel({ name: "Dagger", damageFormula: "1", attackBonus: -20 })]
    })
  ], {
    enemyTacticalIntelligence: 10
  });

  assert.match(result.debugLog.join("\n"), /\[attack\] Ogre -> Wizard .*Club/);
});

test("opportunity risk tolerance can make a ranged combatant provoke instead of disengaging", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 10,
      AC: 12,
      initiativeBonus: 5,
      speed: 30,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Fire Bolt",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 120,
        tags: ["spell", "cantrip", "ranged", "rsak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Crushing Club",
        type: "attack",
        attackBonus: 99,
        damageFormula: "2d6 + 8",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { seed: "disengage-safe", opportunityRiskTolerance: 1 });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[movement\] Wizard moves away/);
  assert.match(log, /\[opportunity\] Ogre attacks Wizard/);
});

test("advantage attack log shows both d20 rolls and power attack math", () => {
  const result = runOne([
    new CombatantModel({
      name: "Anfisa",
      team: "party",
      maxHP: 140,
      AC: 14,
      proficiencyBonus: 5,
      position: { x: 0, y: 0 },
      passiveEffects: [
        { kind: "reckless-attack", label: "Reckless Attack", grantsAdvantage: true },
        { kind: "great-weapon-master", label: "Great Weapon Master", attackPenalty: -5, damageBonus: 10, requiresHeavy: true }
      ],
      actions: [new CombatActionModel({
        name: "Halberd +2",
        type: "attack",
        attackBonus: 12,
        damageFormula: "1d10 + 7",
        reach: 10,
        tags: ["weapon", "weaponAttack", "mwak", "melee", "str", "heavy", "twoHanded", "reach"]
      })]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 300,
      AC: 22,
      position: { x: 2, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 10,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { seed: "advantage-log" });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[advantage\] Anfisa uses Reckless Attack/);
  assert.match(log, /\[power-attack\] Anfisa uses Great Weapon Master/);
  assert.match(log, /\[attack\] Anfisa -> Dragon .*d20 \d+\/\d+ keep \d+ \+ 12 - 5 = \d+ vs AC 22/);
});

test("misty step escapes reach and blocks leveled action spell during the same turn", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 12,
      AC: 12,
      initiativeBonus: 5,
      speed: 30,
      spellSlots: {
        2: { value: 1, max: 1 },
        3: { value: 1, max: 1 }
      },
      position: { x: 10, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Misty Step",
          type: "effect",
          actionSlot: "bonus",
          spellLevel: 2,
          consumesSpellSlot: true,
          range: 30,
          effect: { kind: "misty-step" },
          tags: ["spell", "teleport", "misty-step"]
        }),
        new CombatActionModel({
          name: "Fireball",
          type: "save",
          actionSlot: "action",
          spellLevel: 3,
          consumesSpellSlot: true,
          saveDC: 99,
          damageFormula: "8d6",
          range: 150,
          tags: ["spell", "aoe"]
        }),
        new CombatActionModel({
          name: "Fire Bolt",
          type: "attack",
          actionSlot: "action",
          spellLevel: 0,
          consumesSpellSlot: false,
          attackBonus: 99,
          damageFormula: "1",
          range: 120,
          tags: ["spell", "cantrip", "ranged", "rsak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      speed: 40,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 10,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ]);

  const log = result.debugLog.join("\n");
  assert.match(log, /\[teleport\] Wizard uses Misty Step/);
  assert.doesNotMatch(log, /Wizard uses Fireball|\[save\] Dragon vs Fireball|\[damage-roll\] Wizard Fireball/);
  assert.match(log, /Fire Bolt/);
});

test("misty step escape is skipped when the planned main action is melee", () => {
  const result = runOne([
    new CombatantModel({
      name: "Blade",
      team: "party",
      maxHP: 40,
      AC: 16,
      initiativeBonus: 5,
      speed: 30,
      spellSlots: { 2: { value: 1, max: 1 } },
      position: { x: 10, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Misty Step",
          type: "effect",
          actionSlot: "bonus",
          spellLevel: 2,
          consumesSpellSlot: true,
          range: 30,
          effect: { kind: "misty-step" },
          tags: ["spell", "teleport", "misty-step"]
        }),
        new CombatActionModel({
          name: "Booming Blade",
          type: "attack",
          attackBonus: 99,
          damageFormula: "3d8 + 10",
          reach: 5,
          range: 5,
          tags: ["spell", "cantrip", "melee", "msak"]
        }),
        new CombatActionModel({
          name: "Fire Bolt",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          range: 120,
          tags: ["spell", "cantrip", "ranged", "rsak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 200,
      AC: 10,
      speed: 30,
      position: { x: 11, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { showDecisionReasons: true });

  const log = result.debugLog.join("\n");
  assert.doesNotMatch(log, /\[teleport\] Blade uses Misty Step/);
  assert.match(log, /\[attack\] Blade -> Ogre .*Booming Blade/);
});

test("misty step can close distance for a valuable melee action", () => {
  const result = runOne([
    new CombatantModel({
      name: "Blade",
      team: "party",
      maxHP: 60,
      AC: 16,
      initiativeBonus: 5,
      speed: 30,
      spellSlots: { 2: { value: 1, max: 1 } },
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Misty Step",
          type: "effect",
          actionSlot: "bonus",
          spellLevel: 2,
          consumesSpellSlot: true,
          range: 30,
          effect: { kind: "misty-step" },
          tags: ["spell", "teleport", "misty-step"]
        }),
        new CombatActionModel({
          name: "Booming Blade",
          type: "attack",
          attackBonus: 99,
          damageFormula: "6d10 + 30",
          reach: 5,
          range: 5,
          tags: ["spell", "cantrip", "melee", "msak"]
        }),
        new CombatActionModel({
          name: "Fire Bolt",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1",
          range: 120,
          tags: ["spell", "cantrip", "ranged", "rsak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 200,
      AC: 10,
      speed: 30,
      position: { x: 12, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { showDecisionReasons: true });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[teleport\] Blade uses Misty Step .*toward Ogre/);
  assert.match(log, /\[attack\] Blade -> Ogre .*Booming Blade/);
});

test("bonus concentration effects do not replace a valuable active concentration", () => {
  const result = runOne([
    new CombatantModel({
      name: "Ranger",
      team: "party",
      maxHP: 80,
      AC: 16,
      initiativeBonus: 5,
      spellSlots: { 1: { value: 4, max: 4 } },
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Hunter's Mark",
          type: "effect",
          actionSlot: "bonus",
          spellLevel: 1,
          consumesSpellSlot: true,
          range: 90,
          effect: {
            kind: "hunters-mark",
            concentration: true,
            durationRounds: 10,
            targetTeam: "enemy",
            applyToCaster: true,
            weaponDamageParts: [{ formula: "1d6", type: "force" }]
          },
          tags: ["spell", "concentration"]
        }),
        new CombatActionModel({
          name: "Shield of Faith",
          type: "effect",
          actionSlot: "bonus",
          spellLevel: 1,
          consumesSpellSlot: true,
          targetMode: "allies",
          range: 60,
          effect: {
            kind: "shield-of-faith",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            acBonus: 2
          },
          tags: ["spell", "concentration"]
        }),
        new CombatActionModel({
          name: "Longbow",
          type: "attack",
          attackBonus: 99,
          damageFormula: "1d8 + 4",
          range: 150,
          tags: ["weapon", "weaponAttack", "ranged", "rwak"]
        })
      ]
    }),
    new CombatantModel({
      name: "Tank",
      team: "party",
      maxHP: 200,
      AC: 22,
      position: { x: 0, y: 1 },
      actions: [new CombatActionModel({
        name: "Punch",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 999,
      AC: 10,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 10,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], {
    maxRounds: 2,
    showDecisionReasons: true,
    partyTacticalIntelligence: 10
  });

  assert.equal(countLogMatches(result.debugLog, /Ranger uses Hunter's Mark on Dragon/), 1);
  assert.equal(countLogMatches(result.debugLog, /Ranger loses Hunter's Mark \(new concentration\)/), 0);
  assert.equal(countLogMatches(result.debugLog, /Ranger uses Shield of Faith/), 0);
});

test("twilight sanctuary grants end-of-turn temp hp only inside its aura", () => {
  const result = runOne([
    new CombatantModel({
      name: "Cleric",
      team: "party",
      maxHP: 80,
      AC: 18,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Twilight Sanctuary",
          type: "effect",
          actionSlot: "action",
          uses: 1,
          usesRemaining: 1,
          targetMode: "self",
          effect: {
            kind: "twilight-sanctuary",
            durationRounds: 10,
            auraRadius: 30,
            endOfTurnTempHpFormula: "6",
            tags: ["aura", "tempHP", "twilight-sanctuary"]
          },
          tags: ["feature", "aura", "twilight-sanctuary"]
        })
      ]
    }),
    new CombatantModel({
      name: "Near Ally",
      team: "party",
      maxHP: 30,
      AC: 12,
      speed: 0,
      position: { x: 6, y: 0 },
      actions: [new CombatActionModel({
        name: "Dagger",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Far Ally",
      team: "party",
      maxHP: 30,
      AC: 12,
      speed: 0,
      position: { x: 8, y: 0 },
      actions: [new CombatActionModel({
        name: "Dagger",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Ogre",
      team: "enemy",
      maxHP: 999,
      AC: 10,
      position: { x: 20, y: 0 },
      actions: [new CombatActionModel({
        name: "Club",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], {
    effectActionScoreThreshold: 500,
    showDecisionReasons: true
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /Cleric uses Twilight Sanctuary on Cleric/);
  assert.match(log, /Cleric grants Near Ally 6 temp HP \(Twilight Sanctuary\)/);
  assert.doesNotMatch(log, /Cleric grants Far Ally 6 temp HP/);
});

test("action-slot effects are shown with action abilities instead of disappearing", () => {
  const cleric = new CombatantModel({
    name: "Life",
    team: "party",
    actions: [new CombatActionModel({
      name: "Twilight Sanctuary",
      type: "effect",
      actionSlot: "action",
      effect: {
        kind: "twilight-sanctuary",
        auraRadius: 30,
        endOfTurnTempHpFormula: "1d6 + 8"
      },
      tags: ["feature", "effect", "twilight-sanctuary"]
    })]
  });

  assert.equal(cleric.abilityGroups.actions.length, 1);
  assert.equal(cleric.abilityGroups.actions[0].name, "Twilight Sanctuary");
});

test("twilight sanctuary scoring values teamwide temp hp over five rounds", () => {
  const partyActions = [new CombatActionModel({
    name: "Dagger",
    type: "attack",
    attackBonus: -20,
    damageFormula: "1",
    reach: 5,
    tags: ["weaponAttack", "melee", "mwak"]
  })];
  const result = runOne([
    new CombatantModel({
      name: "Life",
      team: "party",
      maxHP: 80,
      AC: 18,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [
        new CombatActionModel({
          name: "Twilight Sanctuary",
          type: "effect",
          actionSlot: "action",
          uses: 1,
          usesRemaining: 1,
          targetMode: "self",
          effect: {
            kind: "twilight-sanctuary",
            durationRounds: 10,
            auraRadius: 30,
            endOfTurnTempHpFormula: "1d6 + 8",
            tags: ["aura", "tempHP", "twilight-sanctuary"]
          },
          tags: ["feature", "aura", "twilight-sanctuary"]
        }),
        new CombatActionModel({
          name: "Toll the Dead",
          type: "damage",
          damageFormula: "1d12",
          range: 60,
          tags: ["spell"]
        })
      ]
    }),
    ...["A", "B", "C", "D"].map((suffix, index) => new CombatantModel({
      name: `Ally ${suffix}`,
      team: "party",
      maxHP: 50,
      AC: 14,
      speed: 0,
      position: { x: index + 1, y: 0 },
      actions: partyActions
    })),
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 999,
      AC: 10,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Bite",
        type: "attack",
        attackBonus: -20,
        damageFormula: "1",
        reach: 10,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], {
    effectActionScoreThreshold: 500,
    futureLookaheadRounds: 3,
    partyTacticalIntelligence: 10,
    showDecisionReasons: true
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /Life uses Twilight Sanctuary on Life/);
  assert.match(log, /Twilight Sanctuary .*gain 287\.50.*5 recipients.*57\.50\/round.*5r/);
});

test("sphere templates include targets by covered grid cells", () => {
  const result = runOne([
    new CombatantModel({
      name: "Wizard",
      team: "party",
      maxHP: 40,
      AC: 12,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Fireball",
        type: "save",
        saveDC: 99,
        saveAbility: "dex",
        damageFormula: "1",
        range: 150,
        areaSize: 20,
        isAoE: true,
        aoeShape: "sphere",
        targetCount: 20,
        tags: ["spell", "aoe", "saveHalf"]
      })]
    }),
    new CombatantModel({
      name: "Ogre A",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({ name: "Club", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Ogre B",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      position: { x: 13, y: 0 },
      actions: [new CombatActionModel({ name: "Club", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Ogre C",
      team: "enemy",
      maxHP: 30,
      AC: 10,
      position: { x: 20, y: 0 },
      actions: [new CombatActionModel({ name: "Club", attackBonus: -20, damageFormula: "1" })]
    })
  ], { showDecisionReasons: true });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[template\] Wizard places Fireball .*covering Ogre A, Ogre B/);
  assert.doesNotMatch(log, /\[template\] Wizard places Fireball .*Ogre C/);
  assert.match(log, /\[damage-roll\] Wizard Fireball: .*targets Ogre A, Ogre B/);
});

test("source-centered radius templates cover enemies around the actor space", () => {
  const result = runOne([
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 500,
      AC: 22,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      size: { width: 4, height: 4 },
      actions: [new CombatActionModel({
        name: "Wing Attack",
        type: "save",
        saveDC: 99,
        saveAbility: "dex",
        damageFormula: "1",
        range: 15,
        areaSize: 15,
        isAoE: true,
        aoeShape: "radius",
        areaOrigin: "self",
        targetCount: 20,
        tags: ["aoe", "save"]
      })]
    }),
    new CombatantModel({
      name: "Hero A",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 4, y: 0 },
      actions: [new CombatActionModel({ name: "Punch", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Hero B",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 0, y: 6 },
      actions: [new CombatActionModel({ name: "Punch", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Hero C",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 8, y: 0 },
      actions: [new CombatActionModel({ name: "Punch", attackBonus: -20, damageFormula: "1" })]
    })
  ], {
    enemyTacticalIntelligence: 10,
    showDecisionReasons: true
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[template\] Dragon places Wing Attack .*covering Hero A, Hero B/);
  assert.doesNotMatch(log, /\[template\] Dragon places Wing Attack .*Hero C/);
  assert.match(log, /\[damage-roll\] Dragon Wing Attack: .*targets Hero A, Hero B/);
});

test("cone templates can originate from grid intersections over a large creature", () => {
  const result = runOne([
    new CombatantModel({
      name: "Dragon",
      team: "enemy",
      maxHP: 500,
      AC: 22,
      initiativeBonus: 5,
      position: { x: 0, y: 0 },
      size: { width: 4, height: 4 },
      actions: [new CombatActionModel({
        name: "Fire Breath",
        type: "save",
        saveDC: 99,
        saveAbility: "dex",
        damageFormula: "1",
        range: 120,
        areaSize: 60,
        isAoE: true,
        aoeShape: "cone",
        targetCount: 20,
        tags: ["aoe", "saveHalf"]
      })]
    }),
    new CombatantModel({
      name: "Hero A",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 5, y: 12 },
      actions: [new CombatActionModel({ name: "Punch", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Hero B",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: 8, y: 12 },
      actions: [new CombatActionModel({ name: "Punch", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Hero C",
      team: "party",
      maxHP: 30,
      AC: 10,
      position: { x: -8, y: 12 },
      actions: [new CombatActionModel({ name: "Punch", attackBonus: -20, damageFormula: "1" })]
    })
  ], {
    enemyTacticalIntelligence: 10,
    showDecisionReasons: true
  });

  const log = result.debugLog.join("\n");
  assert.match(log, /\[template\] Dragon places Fire Breath \(cone 60 ft\) from \([0-4], [0-4]\).*covering Hero A, Hero B/);
  assert.doesNotMatch(log, /\[template\] Dragon places Fire Breath \(cone 60 ft\) from \([0-3]\.5, [0-3]\.5\)/);
  assert.doesNotMatch(log, /\[template\] Dragon places Fire Breath .*Hero C/);
});

test("combatants without positions spawn within thirty cells of map center", () => {
  const result = runOne([
    new CombatantModel({
      name: "Hero",
      team: "party",
      maxHP: 10,
      AC: 10,
      actions: [new CombatActionModel({ name: "Sword", damageFormula: "1", attackBonus: 99 })]
    }),
    new CombatantModel({
      name: "Goblin",
      team: "enemy",
      maxHP: 10,
      AC: 10,
      actions: [new CombatActionModel({ name: "Knife", damageFormula: "1", attackBonus: -20 })]
    })
  ]);

  for (const combatant of [...result.party, ...result.enemies]) {
    assert.ok(combatant.position.x >= 20 && combatant.position.x <= 80);
    assert.ok(combatant.position.y >= 20 && combatant.position.y <= 80);
  }
});

test("spawn settings can move missing positions to a configured center", () => {
  const result = runOne([
    new CombatantModel({
      name: "Hero",
      team: "party",
      maxHP: 10,
      AC: 10,
      actions: [new CombatActionModel({ name: "Sword", damageFormula: "1", attackBonus: 99 })]
    }),
    new CombatantModel({
      name: "Goblin",
      team: "enemy",
      maxHP: 10,
      AC: 10,
      actions: [new CombatActionModel({ name: "Knife", damageFormula: "1", attackBonus: -20 })]
    })
  ], {
    spawnCenterX: 25,
    spawnCenterY: 75,
    spawnRadiusCells: 0
  });

  for (const combatant of [...result.party, ...result.enemies]) {
    assert.equal(combatant.position.x, 25);
    assert.equal(combatant.position.y, 75);
  }
});

test("aura of protection adds the paladin charisma bonus to nearby ally saving throws", () => {
  const paladin = new CombatantModel({
    name: "Paladin",
    team: "party",
    maxHP: 60,
    AC: 18,
    position: { x: 0, y: 0 },
    passiveEffects: [{
      kind: "aura-of-protection",
      label: "Aura of Protection",
      auraRadius: 10,
      saveBonusFormula: "4",
      tags: ["aura", "saveBonus"]
    }],
    actions: [new CombatActionModel({ name: "Sword", attackBonus: -20, damageFormula: "1" })]
  });
  const ally = new CombatantModel({
    name: "Ally",
    team: "party",
    maxHP: 30,
    AC: 12,
    position: { x: 2, y: 0 },
    saveBonuses: { dex: 0 },
    abilityMods: { dex: 0 },
    actions: [new CombatActionModel({ name: "Dagger", attackBonus: -20, damageFormula: "1" })]
  });
  const enemy = new CombatantModel({
    name: "Caster",
    team: "enemy",
    maxHP: 30,
    AC: 10,
    position: { x: 4, y: 0 },
    actions: [new CombatActionModel({
      name: "Fire Burst",
      type: "save",
      saveAbility: "dex",
      saveDC: 99,
      damageFormula: "1",
      range: 60
    })]
  });
  const simulator = new EncounterSimulator({ combatants: [paladin, ally, enemy], options: { showDebugRun: true } });
  const state = new SimulationState({ combatants: [paladin, ally, enemy], options: { showDebugRun: true }, rng: () => 0 });
  state.round = 1;
  const roundStats = simulator.createRoundStats(state);

  simulator.resolveSaveDamage(state, enemy, ally, enemy.actions[0], new DiceRoller(() => 0), roundStats);

  assert.match(state.log.join("\n"), /\[save\] Ally vs Fire Burst: dex d20 1 \+ 0 \+ 4 \[4\] = 5 vs DC 99/);
});

test("movement prefers ending inside paladin aura when the attack still reaches", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 80,
      AC: 18,
      speed: 30,
      initiativeBonus: 10,
      position: { x: 3, y: 0 },
      actions: [new CombatActionModel({
        name: "Spear",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Paladin",
      team: "party",
      maxHP: 80,
      AC: 20,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 9, y: 3 },
      passiveEffects: [{
        kind: "aura-of-protection",
        label: "Aura of Protection",
        auraRadius: 10,
        saveBonusFormula: "5",
        saveAbilities: ["str", "dex", "con", "int", "wis", "cha"],
        tags: ["aura", "saveBonus"]
      }],
      actions: [new CombatActionModel({ name: "Sword", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Adult Red Dragon",
      team: "enemy",
      maxHP: 500,
      AC: 19,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 10, y: 0 },
      size: { width: 4, height: 4 },
      actions: [new CombatActionModel({
        name: "Fire Breath",
        type: "save",
        saveDC: 21,
        saveAbility: "dex",
        damageFormula: "18d6",
        range: 90,
        areaSize: 90,
        isAoE: true,
        aoeShape: "cone",
        targetCount: 20,
        tags: ["aoe", "saveHalf"]
      })]
    })
  ], {
    showDecisionReasons: true,
    partyTacticalIntelligence: 10
  });

  const fighter = result.party.find(entry => entry.name === "Fighter");
  const log = result.debugLog.join("\n");

  assert.deepEqual(fighter.position, { x: 9, y: 1 });
  assert.match(log, /\[movement\] Fighter moves \(3, 0\) -> \(9, 1\) toward Adult Red Dragon/);
  assert.match(log, /\[attack\] Fighter -> Adult Red Dragon/);
});

test("melee combatant can hold an aura position instead of dashing into expected breath damage", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 80,
      AC: 18,
      speed: 30,
      initiativeBonus: 10,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Spear",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Paladin",
      team: "party",
      maxHP: 80,
      AC: 20,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 0, y: 1 },
      passiveEffects: [{
        kind: "aura-of-protection",
        label: "Aura of Protection",
        auraRadius: 10,
        saveBonusFormula: "5",
        saveAbilities: ["str", "dex", "con", "int", "wis", "cha"],
        tags: ["aura", "saveBonus"]
      }],
      actions: [new CombatActionModel({ name: "Sword", attackBonus: -20, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Adult Red Dragon",
      team: "enemy",
      maxHP: 500,
      AC: 19,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 30, y: 0 },
      size: { width: 4, height: 4 },
      actions: [new CombatActionModel({
        name: "Fire Breath",
        type: "save",
        saveDC: 21,
        saveAbility: "dex",
        damageFormula: "18d6",
        range: 90,
        areaSize: 90,
        isAoE: true,
        aoeShape: "cone",
        targetCount: 20,
        tags: ["aoe", "saveHalf"]
      })]
    })
  ], {
    showDecisionReasons: true,
    partyTacticalIntelligence: 10
  });

  const fighter = result.party.find(entry => entry.name === "Fighter");
  const log = result.debugLog.join("\n");

  assert.deepEqual(fighter.position, { x: 0, y: 0 });
  assert.match(log, /\[dodge\] Fighter uses Dodge/);
  assert.doesNotMatch(log, /\[dash\] Fighter uses Dash/);
});

test("damage-free aggression tracks each combatant independently", () => {
  const result = runOne([
    new CombatantModel({
      name: "Accurate",
      team: "party",
      maxHP: 100,
      AC: 20,
      initiativeBonus: 20,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Accurate Shot",
        type: "damage",
        damageFormula: "1",
        range: 120,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    }),
    new CombatantModel({
      name: "Missing",
      team: "party",
      maxHP: 100,
      AC: 20,
      initiativeBonus: 10,
      position: { x: 0, y: 1 },
      actions: [new CombatActionModel({
        name: "Missing Shot",
        type: "attack",
        attackBonus: -99,
        damageFormula: "1",
        range: 120,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    }),
    new CombatantModel({
      name: "Target",
      team: "enemy",
      maxHP: 100,
      AC: 10,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Harmless",
        type: "attack",
        attackBonus: -99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    })
  ], { maxRounds: 3 });

  assert.equal(result.party.find(entry => entry.name === "Accurate").roundsWithoutDamage, 0);
  assert.equal(result.party.find(entry => entry.name === "Missing").roundsWithoutDamage, 3);
});

test("damage-free aggression is not reset by received damage", () => {
  const result = runOne([
    new CombatantModel({
      name: "Victim",
      team: "party",
      maxHP: 100,
      AC: 10,
      initiativeBonus: 10,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Miss",
        type: "attack",
        attackBonus: -99,
        damageFormula: "1",
        range: 120,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    }),
    new CombatantModel({
      name: "Shooter",
      team: "enemy",
      maxHP: 100,
      AC: 20,
      initiativeBonus: 0,
      position: { x: 10, y: 0 },
      actions: [new CombatActionModel({
        name: "Hit",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        range: 120,
        tags: ["weaponAttack", "ranged", "rwak"]
      })]
    })
  ], { maxRounds: 3 });

  const victim = result.party.find(entry => entry.name === "Victim");
  assert.equal(victim.damageTaken, 3);
  assert.equal(victim.roundsWithoutDamage, 3);
});

test("antistall aggression eventually breaks a cautious melee standoff", () => {
  const result = runOne([
    new CombatantModel({
      name: "Fighter",
      team: "party",
      maxHP: 800,
      AC: 18,
      speed: 30,
      initiativeBonus: 10,
      position: { x: 0, y: 0 },
      actions: [new CombatActionModel({
        name: "Spear",
        type: "attack",
        attackBonus: 99,
        damageFormula: "1",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      })]
    }),
    new CombatantModel({
      name: "Paladin",
      team: "party",
      maxHP: 800,
      AC: 20,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 0, y: 1 },
      passiveEffects: [{
        kind: "aura-of-protection",
        label: "Aura of Protection",
        auraRadius: 10,
        saveBonusFormula: "5",
        saveAbilities: ["str", "dex", "con", "int", "wis", "cha"],
        tags: ["aura", "saveBonus"]
      }],
      actions: [new CombatActionModel({ name: "Sword", attackBonus: -99, damageFormula: "1" })]
    }),
    new CombatantModel({
      name: "Adult Red Dragon",
      team: "enemy",
      maxHP: 500,
      AC: 19,
      speed: 0,
      initiativeBonus: 0,
      position: { x: 30, y: 0 },
      size: { width: 4, height: 4 },
      actions: [new CombatActionModel({
        name: "Fire Breath",
        type: "save",
        saveDC: 21,
        saveAbility: "dex",
        damageFormula: "18d6",
        range: 90,
        areaSize: 90,
        isAoE: true,
        aoeShape: "cone",
        targetCount: 20,
        tags: ["aoe", "saveHalf"]
      })]
    })
  ], {
    maxRounds: 8,
    showDecisionReasons: true,
    partyTacticalIntelligence: 10
  });

  const fighter = result.party.find(entry => entry.name === "Fighter");
  const log = result.debugLog.join("\n");
  assert.ok(fighter.position.x > 0);
  assert.ok(fighter.damageDealt > 0);
  assert.match(log, /Fighter positioning .*aggression [3-9]\d*r|Fighter positioning .*aggression [3-9]r/);
});

test("antistall aggression makes low intelligence prefer damage available now", () => {
  const ogre = new CombatantModel({
    name: "Ogre",
    team: "enemy",
    maxHP: 100,
    AC: 12,
    speed: 30,
    position: { x: 0, y: 0 },
    roundsWithoutDamage: 5,
    actions: [
      new CombatActionModel({
        name: "Greatclub",
        type: "attack",
        attackBonus: 6,
        damageFormula: "2d8 + 4",
        reach: 5,
        tags: ["weaponAttack", "melee", "mwak"]
      }),
      new CombatActionModel({
        name: "Rock",
        type: "attack",
        attackBonus: 6,
        damageFormula: "1d8 + 4",
        range: 120,
        tags: ["weaponAttack", "ranged", "rwak"]
      })
    ]
  });
  const target = new CombatantModel({
    name: "Target",
    team: "party",
    maxHP: 100,
    AC: 12,
    speed: 0,
    position: { x: 20, y: 0 },
    actions: [new CombatActionModel({ name: "Unarmed", attackBonus: 0, damageFormula: "1" })]
  });
  const simulator = new EncounterSimulator({
    combatants: [ogre, target],
    options: { enemyTacticalIntelligence: 0, showDebugRun: true, showDecisionReasons: true }
  });
  const state = new SimulationState({
    combatants: [ogre, target],
    options: simulator.options,
    rng: () => 0
  });

  const action = simulator.chooseAction(state, ogre, { slot: "action" });
  assert.equal(action.name, "Rock");
});

test("bonus healing raises the downed ally with the highest immediate turn value", () => {
  const paladin = new CombatantModel({
    name: "Paladin",
    team: "party",
    maxHP: 80,
    AC: 18,
    initiative: 30,
    position: { x: 0, y: 0 },
    actions: [
      new CombatActionModel({
        name: "Lay on Hands",
        type: "heal",
        actionSlot: "bonus",
        healingFormula: "35",
        uses: 1,
        usesRemaining: 1,
        consumesResource: true,
        tags: ["feature", "lay-on-hands"]
      }),
      new CombatActionModel({ name: "Sword", attackBonus: -20, damageFormula: "1" })
    ]
  });
  const squire = new CombatantModel({
    name: "Squire",
    team: "party",
    maxHP: 30,
    currentHP: 0,
    AC: 12,
    initiative: 20,
    position: { x: 1, y: 0 },
    actions: [new CombatActionModel({ name: "Knife", attackBonus: 99, damageFormula: "5" })]
  });
  const glassCannon = new CombatantModel({
    name: "Glass Cannon",
    team: "party",
    maxHP: 30,
    currentHP: 0,
    AC: 12,
    initiative: 19,
    position: { x: 1, y: 1 },
    actions: [new CombatActionModel({ name: "Nova", attackBonus: 99, damageFormula: "100" })]
  });
  const enemy = new CombatantModel({
    name: "Enemy",
    team: "enemy",
    maxHP: 200,
    AC: 10,
    initiative: 1,
    position: { x: 5, y: 0 },
    actions: [new CombatActionModel({ name: "Claw", attackBonus: -20, damageFormula: "1" })]
  });
  const simulator = new EncounterSimulator({ combatants: [paladin, squire, glassCannon, enemy], options: { showDebugRun: true, showDecisionReasons: true } });
  const state = new SimulationState({
    combatants: [paladin, squire, glassCannon, enemy],
    options: { showDebugRun: true, showDecisionReasons: true },
    rng: () => 0.5,
    tacticalRng: () => 0.5
  });
  state.round = 1;
  const roundStats = simulator.createRoundStats(state);

  simulator.runTurn(state, paladin, new DiceRoller(() => 0.5), roundStats);

  const log = state.log.join("\n");
  assert.match(log, /Paladin .*Glass Cannon/);
  assert.doesNotMatch(log, /Paladin .*Squire/);
  assert.ok(glassCannon.currentHP > 0);
  assert.equal(squire.currentHP, 0);
});

test("uninvolved and neutral tokens between two turns never change rescue initiative",()=>{
  const attack=(damage)=>new CombatActionModel({name:"Hit",attackBonus:30,damageFormula:String(damage)})
  const make=(id,initiative,team,hp,actions=[])=>new CombatantModel({id,initiative,team,maxHP:50,currentHP:hp,
    position:{x:0,y:0},actions})
  const healer=make("healer",20,"party",50,[attack(12),new CombatActionModel({name:"Rescue",type:"heal",healingFormula:"1",range:15})])
  const ally=make("ally",15,"party",0,[attack(15)])
  const foe=make("foe",10,"enemy",50,[attack(5)])
  const stranger=make("outsider",17,"enemy",50,[attack(99)])
  const sim=new EncounterSimulator({combatants:[healer,ally,foe],options:{useTacticalVariance:false}})
  const state=new SimulationState({combatants:[healer,ally,foe],options:sim.options})
  state.round=1
  const pick=()=>sim.chooseAction(state,healer).name
  assert.equal(pick(),"Rescue")
  stranger.engaged=false
  state.combatants.push(stranger)
  assert.equal(pick(),"Rescue")
  stranger.engaged=true
  stranger.team="neutral"
  assert.equal(pick(),"Rescue")
  stranger.team="enemy"
  assert.equal(pick(),"Hit")
})
