import assert from "node:assert/strict";
import test from "node:test";

globalThis.foundry = {
  applications: { api: { ApplicationV2: class {
    constructor(options = {}) { this.options = options; this.rendered = false; }
    render() { this.rendered = true; return this; }
    bringToFront() { this.broughtToFront = true; }
    _onClose() { this.rendered = false; }
  } } },
  utils: { randomID: () => "generated-id" }
};
globalThis.game = { user: { id: "gm-1", isGM: true }, users: [{ id: "gm-1", active: true }] };
globalThis.ui = { notifications: { error() {}, warn() {}, info() {} } };

const {
  RebreyaQuickEncounterApplication,
  renderQuickEncounterContent
} = await import("../scripts/quick-encounter/quick-encounter-app.mjs");

function sessionFixture() {
  return {
    id: "qe-ui", ownerUserId: "gm-1", status: "active", phase: "round-1-players",
    round: 1, initialDifficulty: 30, currentDifficulty: 24, responseBudget: null,
    party: [{ actorUuid: "Actor.hero", name: "Hero", img: "hero.webp", level: 7, maxHP: 55 }],
    submissions: {
      "ChatMessage.m1:Actor.hero.Item.surge": {
        id: "ChatMessage.m1:Actor.hero.Item.surge", actorUuid: "Actor.hero",
        itemUuid: "Actor.hero.Item.surge", name: "Всплеск действий", difficultyReduction: 6,
        status: "pending", reason: "Короткий отдых."
      }
    },
    enemies: [{
      actorUuid: "Actor.dragon", name: "Дракон", img: "dragon.webp",
      actions: [{
        id: "Actor.dragon.Item.breath.Activity.use", name: "Дыхание", cost: 20,
        reason: "20 СЛ: площадное действие с перезарядкой.", executable: true
      }]
    }],
    purchases: {}, events: [], processedEventIds: []
  };
}

test("quick encounter renders the approved two-column player and enemy trees", () => {
  const html = renderQuickEncounterContent(sessionFixture(), { owner: true, systemSupported: true });
  assert.match(html, /class="ttg-quick-encounter__columns"/);
  assert.match(html, /data-party-actor="Actor\.hero"/);
  assert.match(html, /data-submission-id="ChatMessage\.m1:Actor\.hero\.Item\.surge"/);
  assert.match(html, /data-enemy-actor="Actor\.dragon"/);
  assert.match(html, /data-enemy-action="Actor\.dragon\.Item\.breath\.Activity\.use"/);
});

test("submission icons are accessible without visible approve reject words", () => {
  const html = renderQuickEncounterContent(sessionFixture(), { owner: true, systemSupported: true });
  assert.match(html, /data-action="accept-submission"[^>]+aria-label="Учесть заявку"/);
  assert.match(html, /data-action="remove-submission"[^>]+aria-label="Убрать заявку"/);
  assert.match(html, /data-action="edit-submission"[^>]+aria-label="Изменить стоимость"/);
  assert.doesNotMatch(html, />\s*Одобрить\s*</);
  assert.doesNotMatch(html, />\s*Отклонить\s*</);
});

test("submission pricing and manual actions use inline Foundry-safe controls", () => {
  const session = sessionFixture();
  session.status = "draft";
  session.phase = "draft";
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /name="submissionPrice"[^>]+value="6"/);
  assert.match(html, /class="ttg-quick-manual-action"/);
  assert.match(html, /name="manualActionName"/);
  assert.match(html, /name="manualActionCost"/);
});

test("enemy actions above budget are visible and disabled", () => {
  const session = sessionFixture();
  session.phase = "round-1-response";
  session.responseBudget = 14;
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /data-enemy-action="Actor\.dragon\.Item\.breath\.Activity\.use"[^>]+disabled/);
  assert.match(html, /20 СЛ/);
});

test("non-owner view is read-only and offers takeover only for inactive owner", () => {
  const activeHtml = renderQuickEncounterContent(sessionFixture(),
    { owner: false, ownerActive: true, systemSupported: true });
  assert.doesNotMatch(activeHtml, /data-action="takeover"/);
  assert.match(activeHtml, /data-read-only="true"/);

  const inactiveHtml = renderQuickEncounterContent(sessionFixture(),
    { owner: false, ownerActive: false, systemSupported: true });
  assert.match(inactiveHtml, /data-action="takeover"/);
});

test("unsupported dnd5e version explains why start controls are disabled", () => {
  const html = renderQuickEncounterContent(sessionFixture(), {
    owner: true,
    systemSupported: false,
    systemReason: "Поддерживается dnd5e 5.2.x; обнаружена 5.3.0."
  });
  assert.match(html, /обнаружена 5\.3\.0/);
  assert.match(html, /data-action="start-encounter"[^>]+disabled/);
});

test("pending purchase remains visible after recovery without spending twice", () => {
  const session = sessionFixture();
  session.phase = "round-1-response";
  session.responseBudget = 14;
  session.purchases = { p1: { id: "p1", actionId: "Activity.breath", cost: 20, status: "pending" } };
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /data-purchase-id="p1"/);
  assert.match(html, /Ожидает решения мастера/);
  assert.match(html, />14 СЛ</);
});

test("a recovered pending purchase blocks another execution until the GM resolves it", () => {
  const session = sessionFixture();
  session.phase = "round-1-response";
  session.responseBudget = 30;
  session.purchases = { p1: { id: "p1", actionId: "Activity.breath", cost: 20, status: "pending" } };
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /data-action="execute-enemy-action"[^>]+disabled/);
  assert.match(html, /data-action="advance-phase"[^>]+disabled/);
});

test("action locking turns two simultaneous requests into one dispatch", async () => {
  const events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => { events.push(event); return event; } }
  });
  await Promise.all([
    app.performLockedAction("accept:submission-1", () => app.store.dispatch({ type: "SUBMISSION_ACCEPTED" })),
    app.performLockedAction("accept:submission-1", () => app.store.dispatch({ type: "SUBMISSION_ACCEPTED" }))
  ]);
  assert.equal(events.length, 1);
});

test("event delegation dispatches exactly one semantic submission event", async () => {
  const events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => { events.push(event); return sessionFixture(); } }
  });
  app.session = sessionFixture();
  const control = { dataset: { action: "accept-submission", submissionId: "submission-1" }, disabled: false };
  await app.onAction({ preventDefault() {}, target: { closest: () => control } });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "SUBMISSION_ACCEPTED");
  assert.equal(events[0].submissionId, "submission-1");
});

test("submission pricing reads the inline row input without calling prompt", async () => {
  const events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => { events.push(event); return sessionFixture(); } }
  });
  app.session = sessionFixture();
  const originalPrompt = globalThis.prompt;
  globalThis.prompt = () => { throw new Error("prompt() is not supported"); };
  const row = { querySelector: selector => selector === '[name="submissionPrice"]' ? { value: "2.5" } : null };
  const control = {
    dataset: { action: "edit-submission", submissionId: "ChatMessage.m1:Actor.hero.Item.surge" },
    disabled: false,
    closest: selector => selector === ".ttg-quick-submission" ? row : null
  };
  try {
    await app.onAction({ preventDefault() {}, target: { closest: () => control } });
  }
  finally { globalThis.prompt = originalPrompt; }
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "SUBMISSION_PRICED");
  assert.equal(events[0].difficultyReduction, 2.5);
});

test("manual actions read inline form values without calling prompt", async () => {
  const events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => { events.push(event); return sessionFixture(); } }
  });
  app.session = { ...sessionFixture(), status: "draft", phase: "draft" };
  const originalPrompt = globalThis.prompt;
  globalThis.prompt = () => { throw new Error("prompt() is not supported"); };
  const fields = {
    '[name="manualActionName"]': { value: "Камнепад" },
    '[name="manualActionCost"]': { value: "15" }
  };
  const form = { querySelector: selector => fields[selector] ?? null };
  const control = {
    dataset: { action: "add-manual-action" }, disabled: false,
    closest: selector => selector === ".ttg-quick-manual-action" ? form : null
  };
  try {
    await app.onAction({ preventDefault() {}, target: { closest: () => control } });
  }
  finally { globalThis.prompt = originalPrompt; }
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "MANUAL_ACTION_ADDED");
  assert.equal(events[0].action.name, "Камнепад");
  assert.equal(events[0].action.cost, 15);
});

test("UI action boundary absorbs rejected handlers after the notification path", async () => {
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async () => { throw new Error("save failed"); } }
  });
  app.session = sessionFixture();
  const control = { dataset: { action: "remove-submission", submissionId: "submission-1" }, disabled: false };
  await assert.doesNotReject(() => app.runUiHandler(app.onAction, {
    preventDefault() {}, target: { closest: () => control }
  }));
});

test("draft enemy price selection dispatches the approved absolute category", async () => {
  const events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => { events.push(event); return sessionFixture(); } }
  });
  app.session = { ...sessionFixture(), status: "draft", phase: "draft" };
  await app.onChange({ target: {
    name: "enemyActionCost",
    value: "15",
    dataset: { enemyUuid: "Actor.dragon", enemyAction: "Actor.dragon.Item.breath.Activity.use" }
  } });
  assert.equal(events.length, 1);
  assert.deepEqual({ type: events[0].type, enemyUuid: events[0].enemyUuid,
    actionId: events[0].actionId, cost: events[0].cost }, {
    type: "ENEMY_ACTION_REPRICED",
    enemyUuid: "Actor.dragon",
    actionId: "Actor.dragon.Item.breath.Activity.use",
    cost: 15
  });
});

test("closing the window removes its store subscription", () => {
  let unsubscribed = 0;
  const app = new RebreyaQuickEncounterApplication({
    store: { subscribe: () => () => { unsubscribed += 1; } }
  });
  app._onClose({});
  assert.equal(unsubscribed, 1);
});
