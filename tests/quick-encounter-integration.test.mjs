import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

globalThis.foundry = {
  applications: { api: { ApplicationV2: class {
    constructor() { this.rendered = false; }
    render() { this.rendered = true; return this; }
    bringToFront() { this.broughtToFront = true; }
  } } },
  utils: { randomID: () => "generated" }
};
globalThis.ui = { notifications: { warnings: [], warn(message) { this.warnings.push(message); }, error() {}, info() {} } };

const integration = await import("../scripts/quick-encounter/quick-encounter-integration.mjs");
const {
  RebreyaQuickEncounterApplication,
  canUseQuickEncounter,
  createQuickEncounterSceneTool,
  getQuickEncounterApplication,
  handleQuickEncounterChatMessage,
  initializeQuickEncounterFeature,
  openQuickEncounter,
  registerQuickEncounterKeybinding,
  resetQuickEncounterIntegrationForTests
} = integration;

function hookRegistryFixture() {
  const handlers = new Map();
  return {
    on(name, handler) { const list = handlers.get(name) ?? []; list.push(handler); handlers.set(name, list); },
    once(name, handler) { const list = handlers.get(name) ?? []; list.push(handler); handlers.set(name, list); },
    count(name) { return (handlers.get(name) ?? []).length; },
    async call(name, ...args) { for (const handler of handlers.get(name) ?? []) await handler(...args); }
  };
}

function settingsRegistrationFixture() {
  const registrations = [];
  return { registrations, register(module, key, options) { registrations.push({ module, key, options }); } };
}

function storeFixture(active = { ownerUserId: "gm-1", status: "active", phase: "round-1-players", submissions: {} }) {
  const events = [];
  return {
    events,
    async load() { return { active: active ? structuredClone(active) : null }; },
    async dispatch(event) {
      if (event.type === "SUBMISSION_QUEUED" && active.submissions[event.submission.id]) return active;
      events.push(event);
      if (event.type === "SUBMISSION_QUEUED") active.submissions[event.submission.id] = event.submission;
      return active;
    }
  };
}

function messageFixture() {
  return { id: "m1", uuid: "ChatMessage.m1", speaker: { actor: "hero" }, user: { id: "player-1" } };
}

test("initialization registers one world setting and one pair of handlers", () => {
  resetQuickEncounterIntegrationForTests();
  const hooks = hookRegistryFixture();
  const settings = settingsRegistrationFixture();
  initializeQuickEncounterFeature({ hooks, settings, store: storeFixture() });
  initializeQuickEncounterFeature({ hooks, settings, store: storeFixture() });
  assert.equal(hooks.count("createChatMessage"), 1);
  assert.equal(hooks.count("updateSetting"), 1);
  assert.equal(settings.registrations.filter(entry => entry.key === "quickEncounterStore").length, 1);
});

test("only the active owner GM turns a party chat card into one queued submission", async () => {
  resetQuickEncounterIntegrationForTests();
  const store = storeFixture();
  const dependencies = {
    store,
    currentUser: () => ({ id: "gm-1", isGM: true }),
    submissionFromChatMessage: async () => ({ id: "ChatMessage.m1:Actor.hero.Item.i1" })
  };
  await handleQuickEncounterChatMessage(messageFixture(), dependencies);
  await handleQuickEncounterChatMessage(messageFixture(), dependencies);
  assert.equal(store.events.filter(event => event.type === "SUBMISSION_QUEUED").length, 1);
});

test("players non-owner GMs and inactive sessions enqueue nothing", async () => {
  for (const [user, active] of [
    [{ id: "player", isGM: false }, { ownerUserId: "gm-1", status: "active", phase: "round-1-players", submissions: {} }],
    [{ id: "gm-2", isGM: true }, { ownerUserId: "gm-1", status: "active", phase: "round-1-players", submissions: {} }],
    [{ id: "gm-1", isGM: true }, null],
    [{ id: "gm-1", isGM: true }, { ownerUserId: "gm-1", status: "completed", phase: "complete", submissions: {} }]
  ]) {
    const store = storeFixture(active);
    await handleQuickEncounterChatMessage(messageFixture(), {
      store, currentUser: () => user, submissionFromChatMessage: async () => ({ id: "submission" })
    });
    assert.equal(store.events.length, 0);
  }
});

test("opening twice keeps one rendered application and brings it forward", async () => {
  resetQuickEncounterIntegrationForTests();
  const app = { rendered: true, bringToFront() { this.frontCount = (this.frontCount ?? 0) + 1; } };
  let opens = 0;
  const dependencies = {
    currentUser: () => ({ id: "gm-1", isGM: true }),
    system: () => ({ id: "dnd5e", version: "5.2.5" }),
    openApplication: async () => { opens += 1; return app; }
  };
  assert.equal(await openQuickEncounter(dependencies), app);
  assert.equal(await openQuickEncounter(dependencies), app);
  assert.equal(opens, 1);
  assert.equal(app.frontCount, 1);
  assert.equal(getQuickEncounterApplication(), app);
});

test("permission and system gates warn and do not open", async () => {
  resetQuickEncounterIntegrationForTests();
  ui.notifications.warnings.length = 0;
  assert.equal(canUseQuickEncounter({ currentUser: () => ({ isGM: false }),
    system: () => ({ id: "dnd5e", version: "5.2.5" }) }), false);
  assert.equal(await openQuickEncounter({ currentUser: () => ({ isGM: false }),
    system: () => ({ id: "dnd5e", version: "5.2.5" }) }), null);
  assert.equal(await openQuickEncounter({ currentUser: () => ({ id: "gm", isGM: true }),
    system: () => ({ id: "dnd5e", version: "5.3.0" }) }), null);
  assert.equal(ui.notifications.warnings.length, 2);
});

test("scene control and restricted keybinding expose the approved contracts", () => {
  let opened = 0;
  globalThis.game = { user: { isGM: true } };
  const tool = createQuickEncounterSceneTool({ open: () => { opened += 1; } });
  assert.deepEqual({ name: tool.name, title: tool.title, icon: tool.icon, order: tool.order,
    button: tool.button, visible: tool.visible }, {
    name: "rebreya-gen-quick-encounter", title: "Быстрый энкаунтер", icon: "fa-solid fa-bolt",
    order: 35, button: true, visible: true
  });
  tool.onChange();
  assert.equal(opened, 1);

  const registrations = [];
  registerQuickEncounterKeybinding({ register: (module, name, options) => registrations.push({ module, name, options }) },
    { open: () => true });
  assert.equal(registrations[0].name, "openQuickEncounter");
  assert.equal(registrations[0].options.restricted, true);
  assert.deepEqual(registrations[0].options.editable, []);
});

test("composition root preserves prior API and adds quick encounter entries", async () => {
  resetQuickEncounterIntegrationForTests();
  const hooks = hookRegistryFixture();
  globalThis.Hooks = hooks;
  const moduleRecord = {};
  const settings = { register() {}, get() { return {}; } };
  const keybindings = { register() {} };
  globalThis.game = {
    user: { id: "gm-1", isGM: true }, users: [], system: { id: "dnd5e", version: "5.2.5" },
    settings, keybindings, modules: { get: () => moduleRecord }, actors: { contents: [] },
    rebreyaMain: { registerPanelTool() {} }
  };
  await import(`../scripts/rebreya-gen.mjs?quick=${Date.now()}`);
  await hooks.call("init");
  assert.equal(typeof moduleRecord.api.open, "function");
  assert.equal(typeof moduleRecord.api.openPurchaseApp, "function");
  assert.equal(moduleRecord.api.openQuickEncounter, openQuickEncounter);
  assert.equal(moduleRecord.api.canUseQuickEncounter, canUseQuickEncounter);
  assert.equal(moduleRecord.api.QuickEncounterApplication, RebreyaQuickEncounterApplication);
});

test("manifest is 1.6.0 without a hard dnd5e relationship", async () => {
  const manifest = JSON.parse(await readFile(new URL("../module.json", import.meta.url), "utf8"));
  assert.equal(manifest.version, "1.6.0");
  assert.equal(manifest.relationships?.requires, undefined);
});
