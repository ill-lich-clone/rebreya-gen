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
