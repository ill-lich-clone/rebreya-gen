import assert from "node:assert/strict";
import test from "node:test";

globalThis.foundry = {
  applications: {
    api: {
      ApplicationV2: class {
        constructor() {}
        render() {}
        _onClose() {}
      }
    }
  }
};
globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
globalThis.game = { settings: { get() { return {}; } }, world: { id: "test", title: "Test" } };
globalThis.canvas = { scene: null };
globalThis.document = {
  createElement() {
    return {
      _text: "",
      set textContent(value) { this._text = String(value ?? ""); },
      get innerHTML() {
        return this._text
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll('"', "&quot;");
      }
    };
  }
};

const { CombatActionModel, CombatantModel } = await import("../scripts/combat-simulator.mjs");
const { FoundryActorAdapter } = await import("../scripts/foundry-actor-adapter.mjs");
const { EncounterSimulatorApp } = await import("../scripts/encounter-simulator-app.mjs");

function fakeActor({ hp = { value: 20, max: 20, temp: 0 }, ci = [], items = [] } = {}) {
  return {
    type: "character",
    id: "actor",
    uuid: "Actor.actor",
    name: "Actor",
    img: "actor.webp",
    items,
    system: {
      attributes: {
        hp,
        ac: { value: 15 },
        init: { mod: 0 },
        movement: { walk: 30 },
        prof: 3,
        spelldc: 15
      },
      details: { level: 5 },
      abilities: {
        str: { mod: 0, save: 0 },
        dex: { mod: 0, save: 0 },
        con: { mod: 0, save: 0 },
        int: { mod: 3, save: 3 },
        wis: { mod: 0, save: 0 },
        cha: { mod: 0, save: 0 }
      },
      traits: {
        size: "med",
        dr: { value: [] },
        dv: { value: [] },
        di: { value: [] },
        ci: { value: ci }
      },
      spells: { spell1: { value: 1, max: 1 } }
    }
  };
}

function sleepSpell() {
  return {
    type: "spell",
    id: "sleep",
    uuid: "Actor.actor.Item.sleep",
    name: "Sleep",
    img: "sleep.webp",
    system: {
      level: 1,
      preparation: { prepared: true, mode: "prepared" },
      activation: { type: "action" },
      range: { value: 90 },
      activities: [{
        type: "damage",
        id: "sleep-activity",
        uuid: "Actor.actor.Item.sleep.Activity.sleep",
        activation: { type: "action" },
        range: { value: 90 },
        target: { type: "sphere", value: 20, units: "ft" },
        damage: { parts: [{ formula: "5d8", type: "" }] }
      }]
    }
  };
}

test("SLP-2 imported sleep is immutable unsupported", () => {
  const combatant = FoundryActorAdapter.fromActor(fakeActor({ items: [sleepSpell()] }));
  const sleep = combatant.actions.find(action => action.name === "Sleep");

  assert.ok(sleep);
  assert.equal(sleep.supportStatus, "unsupported");
  assert.equal(sleep.executable, false);
  sleep.disabled = false;
  assert.equal(sleep.executable, false);

  const app = new EncounterSimulatorApp({ combatants: [combatant] });
  const html = app.renderActionDetails(sleep, 0, combatant.actions.indexOf(sleep));
  assert.match(html, /не поддерживается/i);
  assert.doesNotMatch(html, /data-action="toggle-action"/);
});

test("HP-2 adapter reads actor hp.value", () => {
  const combatant = FoundryActorAdapter.fromActor(fakeActor({ hp: { value: 7, max: 20, temp: 0 } }));

  assert.equal(combatant.maxHP, 20);
  assert.equal(combatant.currentHP, 7);
});

test("CONDITION-1 ci is not current condition", () => {
  const combatant = FoundryActorAdapter.fromActor(fakeActor({ ci: ["poisoned"] }));

  assert.deepEqual(combatant.conditions, []);
  assert.deepEqual(combatant.conditionImmunities, ["poisoned"]);
});

test("CONDITION-2 condition metadata is executable and disclosed", () => {
  const conditionOnly = new CombatActionModel({
    name: "Poison Gaze",
    type: "save",
    saveDC: 15,
    saveAbility: "con",
    condition: "poisoned",
    damageFormula: "",
    disabled: false
  });
  const combatant = new CombatantModel({
    name: "Medusa",
    team: "enemy",
    maxHP: 100,
    conditions: [{ id: "poisoned", sourceCombatantId: "snake", remainingRounds: 2 }],
    conditionImmunities: ["poisoned"],
    actions: [conditionOnly]
  });
  const app = new EncounterSimulatorApp({ combatants: [combatant] });

  const details = app.renderCombatantDetails(combatant, 0);
  const plan = app.renderActionPlan(combatant.actions);
  const snapshot = app.buildDebugActionSnapshot("condition-test");

  assert.equal(conditionOnly.supportStatus, "supported");
  assert.equal(conditionOnly.executable, true);
  assert.match(details, /Активные состояния/i);
  assert.match(details, /Отравлен.*2 раунд/i);
  assert.match(details, /помеха атак/i);
  assert.match(details, /Иммунитеты к состояниям/i);
  assert.match(details, /учитываются симулятором/i);
  assert.match(plan, /Poison Gaze/);
  assert.deepEqual(snapshot.combatants[0].conditionImmunities, ["poisoned"]);
  assert.equal(snapshot.combatants[0].conditions[0].sourceCombatantId, "snake");
  assert.equal(snapshot.combatants[0].actions[0].supportStatus, "supported");
  assert.equal(snapshot.combatants[0].actions[0].executable, true);
});

test("metric activity ranges and templates respect their own units and keep count dimensionless",()=>{
  const spell=sleepSpell()
  spell.name="Cloud"
  const a=spell.system.activities[0]
  Object.assign(a,{range:{value:9,units:"m"},target:{template:{type:"line",size:6,width:1.5,height:3,units:"m"},affects:{count:4}}})
  a.damage.parts[0].type="cold"
  const attack=FoundryActorAdapter.fromActor(fakeActor({items:[spell]})).actions.find(a=>a.name==="Cloud")
  assert.ok(attack)
  assert.ok(Math.abs(attack.range-9/.3048)<1e-6,attack.range)
  assert.ok(Math.abs(attack.areaSize-6/.3048)<1e-6,attack.areaSize)
  assert.ok(Math.abs(attack.areaWidth-1.5/.3048)<1e-6,attack.areaWidth)
  assert.ok(Math.abs(attack.areaHeight-3/.3048)<1e-6,attack.areaHeight)
  assert.equal(attack.targetCount,4)
})
