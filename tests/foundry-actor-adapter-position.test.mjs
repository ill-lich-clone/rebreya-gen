import assert from "node:assert/strict";
import test from "node:test";
import { FoundryActorAdapter } from "../scripts/foundry-actor-adapter.mjs";

function fakeActor(overrides = {}) {
  return {
    type: "npc",
    id: "dragon",
    uuid: "Actor.dragon",
    name: "Test Dragon",
    img: "dragon.webp",
    items: [],
    system: {
      attributes: {
        hp: { max: 200, value: 200, temp: 0 },
        ac: { value: 19 },
        init: { mod: 0 },
        movement: { walk: 40, fly: 80 },
        prof: 6,
        spelldc: 18
      },
      details: { cr: "10" },
      abilities: {
        str: { mod: 8, save: 8 },
        dex: { mod: 0, save: 0 },
        con: { mod: 6, save: 6 },
        int: { mod: 0, save: 0 },
        wis: { mod: 2, save: 2 },
        cha: { mod: 4, save: 4 }
      },
      traits: {
        size: "grg",
        dr: { value: [] },
        dv: { value: [] },
        di: { value: [] },
        ci: { value: [] }
      },
      spells: {}
    },
    ...overrides
  };
}

function fakeDamageSpell(index) {
  return {
    type: "spell",
    id: `spell-${index}`,
    uuid: `Actor.life.Item.spell-${index}`,
    name: `Damage Spell ${index}`,
    img: "spell.webp",
    system: {
      level: 0,
      activities: [{
        type: "save",
        id: `save-${index}`,
        name: "Save",
        range: { value: 60 },
        target: { value: 1 },
        save: { ability: "dex", dc: { value: 18 } },
        damage: { parts: [{ formula: "1d8", type: "radiant" }] }
      }]
    }
  };
}

function fakePreparedUtilitySpell(name = "Water Walk") {
  return {
    type: "spell",
    id: "utility-spell",
    uuid: "Actor.caster.Item.utility-spell",
    name,
    img: "utility.webp",
    system: {
      level: 3,
      preparation: { prepared: true, mode: "prepared" },
      activation: { type: "action" },
      range: { value: 30 },
      activities: [{
        type: "utility",
        id: "utility-activity",
        name: "Cast",
        activation: { type: "action" },
        range: { value: 30 }
      }]
    }
  };
}

test("fromToken imports grid position, token size, and flying speed", () => {
  const actor = fakeActor();
  const token = {
    id: "tok-dragon",
    actor,
    document: {
      id: "tok-dragon",
      x: 9500,
      y: 10500,
      width: 4,
      height: 4,
      texture: { src: "tokens/dragon-token.webp" },
      parent: { grid: { size: 100 } },
      actor
    }
  };

  const combatant = FoundryActorAdapter.fromToken(token);

  assert.equal(combatant.position.x, 95);
  assert.equal(combatant.position.y, 105);
  assert.equal(combatant.size.width, 4);
  assert.equal(combatant.size.height, 4);
  assert.equal(combatant.movement.walk, 40);
  assert.equal(combatant.movement.fly, 80);
  assert.equal(combatant.speed, 80);
  assert.equal(combatant.img, "tokens/dragon-token.webp");
});

test("fromToken warns and keeps raw position when scene grid is missing", () => {
  const actor = fakeActor();
  const token = {
    id: "tok-raw",
    actor,
    document: {
      id: "tok-raw",
      x: 95,
      y: 105,
      width: 4,
      height: 4,
      actor
    }
  };

  const combatant = FoundryActorAdapter.fromToken(token);

  assert.equal(combatant.position.x, 95);
  assert.equal(combatant.position.y, 105);
  assert.match(combatant.warnings.join("\n"), /Включите сетку/);
});

test("twilight sanctuary is preserved when many spells hit the action cap", () => {
  const actor = fakeActor({
    type: "character",
    id: "life",
    uuid: "Actor.life",
    name: "Life",
    system: {
      ...fakeActor().system,
      details: { level: 8 },
      classes: { cleric: { levels: 8, identifier: "cleric", name: "Cleric" } }
    },
    items: [
      ...Array.from({ length: 16 }, (_entry, index) => fakeDamageSpell(index + 1)),
      {
        type: "feat",
        id: "twilight-sanctuary",
        uuid: "Actor.life.Item.twilight",
        name: "Channel Divinity: Twilight Sanctuary",
        img: "twilight.webp",
        system: {
          uses: { max: "1", spent: 0 },
          activation: { type: "action" },
          description: { value: "<p>Twilight Sanctuary grants temporary hit points.</p>" }
        }
      }
    ]
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const sanctuary = combatant.actions.find(action => action.effect?.kind === "twilight-sanctuary");

  assert.ok(sanctuary);
  assert.equal(sanctuary.effect.auraRadius, 30);
  assert.equal(sanctuary.effect.endOfTurnTempHpFormula, "1d6 + 8");
});

test("twilight sanctuary imports from transliterated localized identifiers", () => {
  const actor = fakeActor({
    type: "character",
    id: "life",
    uuid: "Actor.life",
    name: "Life",
    system: {
      ...fakeActor().system,
      details: { level: 8 },
      classes: { cleric: { levels: 8, identifier: "cleric", name: "Cleric" } }
    },
    items: [{
      type: "feat",
      id: "twilight-sanctuary",
      uuid: "Actor.life.Item.twilight",
      name: "Проведение энергии",
      identifier: "provedenie-energii-sumerechnoe-svyatilisha",
      system: {
        identifier: "provedenie-energii-sumerechnoe-svyatilisha",
        uses: { max: "1", spent: 0 },
        activation: { type: "action" },
        description: { value: "<p>Localized feature.</p>" }
      }
    }]
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const sanctuary = combatant.actions.find(action => action.effect?.kind === "twilight-sanctuary");

  assert.ok(sanctuary);
  assert.equal(sanctuary.effect.endOfTurnTempHpFormula, "1d6 + 8");
});

test("prepared caster actions are not capped at sixteen imported actions", () => {
  const actor = fakeActor({
    type: "character",
    id: "caster",
    uuid: "Actor.caster",
    name: "Prepared Caster",
    system: {
      ...fakeActor().system,
      details: { level: 15 },
      classes: { cleric: { levels: 15, identifier: "cleric", name: "Cleric" } }
    },
    items: Array.from({ length: 20 }, (_entry, index) => fakeDamageSpell(index + 1))
  });

  const combatant = FoundryActorAdapter.fromActor(actor);

  assert.equal(combatant.actions.length, 20);
  assert.ok(combatant.actions.some(action => action.name.includes("Damage Spell 20")));
});

test("prepared utility spells import as visible disabled utility actions", () => {
  const actor = fakeActor({
    type: "character",
    id: "caster",
    uuid: "Actor.caster",
    name: "Prepared Caster",
    system: {
      ...fakeActor().system,
      details: { level: 8 }
    },
    items: [fakePreparedUtilitySpell()]
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const utility = combatant.actions.find(action => action.name === "Water Walk");

  assert.ok(utility);
  assert.equal(utility.type, "utility");
  assert.equal(utility.disabled, true);
  assert.equal(utility.spellLevel, 3);
  assert.equal(utility.consumesSpellSlot, true);
});

test("paladin class level derives aura of protection and lay on hands without feature items", () => {
  const actor = fakeActor({
    type: "character",
    id: "paladin",
    uuid: "Actor.paladin",
    name: "Paladin",
    system: {
      ...fakeActor().system,
      details: { level: 7 },
      classes: { paladin: { levels: 7, identifier: "paladin", name: "Paladin" } },
      abilities: {
        ...fakeActor().system.abilities,
        cha: { mod: 4, save: 4 }
      }
    },
    items: []
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const aura = combatant.passiveEffects.find(effect => effect.kind === "aura-of-protection");
  const layOnHands = combatant.actions.find(action => action.effect?.kind === "lay-on-hands" || action.tags.includes("lay-on-hands"));

  assert.ok(aura);
  assert.equal(aura.auraRadius, 10);
  assert.equal(aura.saveBonusFormula, "4");
  assert.ok(layOnHands);
  assert.equal(layOnHands.type, "heal");
  assert.equal(layOnHands.actionSlot, "bonus");
  assert.equal(layOnHands.healingFormula, "35");
});

test("high level paladin aura of protection expands to thirty feet", () => {
  const actor = fakeActor({
    type: "character",
    id: "paladin",
    uuid: "Actor.paladin",
    name: "Paladin",
    system: {
      ...fakeActor().system,
      details: { level: 18 },
      classes: { paladin: { levels: 18, identifier: "paladin", name: "Paladin" } },
      abilities: {
        ...fakeActor().system.abilities,
        cha: { mod: 5, save: 5 }
      }
    },
    items: []
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const aura = combatant.passiveEffects.find(effect => effect.kind === "aura-of-protection");

  assert.ok(aura);
  assert.equal(aura.auraRadius, 30);
  assert.equal(aura.saveBonusFormula, "5");
});

test("wing attack activities import as source-centered radius saves", () => {
  const actor = fakeActor({
    items: [{
      type: "feat",
      id: "wing-attack",
      uuid: "Actor.dragon.Item.wing",
      name: "Легендарное действие: Атака крыльями",
      img: "wing.webp",
      system: {
        activities: [{
          type: "save",
          id: "wing-save",
          name: "Спасбросок (Midi)",
          activation: { type: "legendary", cost: 2 },
          range: { value: 15 },
          target: { value: 1 },
          save: { ability: "dex", dc: { value: 25 } },
          damage: { parts: [{ formula: "2d6 + 10", type: "bludgeoning" }] }
        }]
      }
    }]
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const wingAttack = combatant.actions.find(action => action.name.includes("Атака крыльями"));

  assert.ok(wingAttack);
  assert.equal(wingAttack.actionSlot, "legendary");
  assert.equal(wingAttack.legendaryCost, 2);
  assert.equal(wingAttack.isAoE, true);
  assert.equal(wingAttack.aoeShape, "radius");
  assert.equal(wingAttack.areaOrigin, "self");
  assert.equal(wingAttack.areaSize, 15);
  assert.equal(wingAttack.targetCount, 20);
});

test("adult dragon breath imports cone template distance as ninety feet", () => {
  const actor = fakeActor({
    items: [{
      type: "feat",
      id: "fire-breath",
      uuid: "Actor.dragon.Item.fire-breath",
      name: "Fire Breath",
      img: "breath.webp",
      system: {
        activities: [{
          type: "save",
          id: "fire-save",
          name: "Fire Breath",
          range: { value: 90 },
          target: {
            value: 1,
            template: {
              type: "cone",
              distance: 90,
              angle: 53.13
            }
          },
          save: { ability: "dex", dc: { value: 21 } },
          damage: { parts: [{ formula: "18d6", type: "fire" }] }
        }]
      }
    }]
  });

  const combatant = FoundryActorAdapter.fromActor(actor);
  const breath = combatant.actions.find(action => action.name.includes("Fire Breath"));

  assert.ok(breath);
  assert.equal(breath.isAoE, true);
  assert.equal(breath.aoeShape, "cone");
  assert.equal(breath.areaSize, 90);
  assert.equal(breath.range, 90);
});

test("D&D 6 metric movement and senses are converted to feet exactly once, including legacy fields",()=>{
    const doc=fakeActor()
    const attr=doc.system.attributes
    attr.movement={speeds:{walk:9,fly:12,swim:6,burrow:3,climb:4.5},units:"m"}
    attr.senses={units:"m",ranges:{darkvision:18}}
    doc.type="character"
    const model=FoundryActorAdapter.fromActor(doc)
    for (const [mode,m] of Object.entries(attr.movement.speeds)) assert.ok(Math.abs(model.movement[mode]-m/.3048)<1e-6,mode)
    assert.ok(Math.abs(model.srd.swim-6/.3048)<1e-6)
    assert.ok(Math.abs(model.senses.darkvision-18/.3048)<1e-6)
    assert.deepEqual(model.cloneForRun(0).movement,model.movement)
    attr.movement={units:"м",walk:9,fly:0}
    const old=FoundryActorAdapter.fromActor(doc)
    assert.equal(old.speed,model.movement.walk)
    assert.equal(old.movement.fly,0)
    attr.movement={units:"m",speeds:{fly:0}}
    assert.equal(FoundryActorAdapter.fromActor(doc).movement.walk,30)
})
