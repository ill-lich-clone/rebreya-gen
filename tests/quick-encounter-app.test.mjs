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

test("local save, subscriber and external hook render once per revision", async () => {
  const { QuickEncounterStore, DEFAULT_QUICK_ENCOUNTER_STORE } = await import("../scripts/quick-encounter/quick-encounter-store.mjs");
  let state = structuredClone(DEFAULT_QUICK_ENCOUNTER_STORE);
  const store = new QuickEncounterStore({ settings: {
    get: () => state, set: async (_m, _k, next) => { state = structuredClone(next); }
  } });
  const app = new RebreyaQuickEncounterApplication({ store });
  await app.initialize();
  let renders = 0;
  app.render = () => { renders++; };
  app.rendered = true;
  await app.onChange({ target: { name: "initialDifficulty", value: 14 } });
  assert.equal(renders, 1);
  app.refresh(state.active, state.revision);
  assert.equal(renders, 1);
  app.refresh({ ...state.active, initialDifficulty: 22 }, state.revision + 1);
  app.refresh(state.active, state.revision);
  assert.equal(app.session.initialDifficulty, 22);
  assert.equal(renders, 2);
});

const {reduceQuickEncounter}=await import("../scripts/quick-encounter/quick-encounter-state.mjs");

function pendingDialog() {
  let session={...sessionFixture(),phase:"round-1-response",responseBudget:30};
  const events=[];
  const store={dispatch:async event=>{
    events.push(event);
    session=reduceQuickEncounter(session,event,{actorUserId:"gm-1"});
    return session;
  }};
  let finish, fail, signal;
  const opened=new Promise(resolve=>{signal=resolve});
  const dialog=new Promise((resolve,reject)=>{finish=resolve;fail=reject});
  function view() {
    const app=new RebreyaQuickEncounterApplication({store,adapter:{
      executeEnemyAction:async()=>{signal();return dialog}
    }});
    app.session=session;
    return app;
  }
  const app=view();
  const click=(instance,action,data)=>instance.onAction({target:{closest:()=>({dataset:{action,...data}})}});
  const call=click(app,"execute-enemy-action",{enemyAction:session.enemies[0].actions[0].id});
  return {app,call,view,events,opened,finish,fail,get:()=>session,
    manual:(instance,action)=>click(instance,action,{purchaseId:events[0].purchaseId})};
}

test("manual cancellation and commit are blocked while the Activity dialog is live, including after reopening",async()=>{
  for(const command of ["cancel-pending","commit-pending"]){
    const p=pendingDialog();
    await p.opened;
    const restored=p.view();
    assert.match(restored.renderContent(),/Выполняется/);
    assert.doesNotMatch(restored.renderContent(),/data-action="(?:commit|cancel)-pending"/);
    await p.manual(p.app,command);
    await p.manual(restored,command);
    assert.equal(p.events.length,1);
    p.finish({status:"committed",resultMessageUuid:"ChatMessage.result"});
    await p.call;
    assert.deepEqual(p.events.map(e=>e.type),["ENEMY_ACTION_PENDING","ENEMY_ACTION_COMMITTED"]);
    assert.equal(p.get().responseBudget,10);
    assert.equal(Object.values(p.get().purchases)[0].resultMessageUuid,"ChatMessage.result");
  }
});

test("an interrupted dialog remains available for manual resolution, while a system cancellation releases the reserve",async()=>{
  const p=pendingDialog();
  await p.opened;
  p.fail(new Error("connection lost"));
  await assert.rejects(p.call,/connection lost/);
  assert.match(p.app.renderContent(),/data-action="cancel-pending"/);
  await p.manual(p.app,"cancel-pending");
  assert.equal(p.get().responseBudget,30);
  assert.equal(Object.values(p.get().purchases)[0].status,"cancelled");
  const q=pendingDialog();
  await q.opened;
  q.finish({status:"cancelled"});
  await q.call;
  assert.equal(q.get().responseBudget,30);
  assert.equal(Object.values(q.get().purchases)[0].status,"cancelled");
});

test("two enemies with identical local IDs run the selected Activity and reserve its exact price", async () => {
  let session = { ...sessionFixture(), phase: "round-1-response", responseBudget: 30 };
  session.enemies = ["a", "b"].map((id, i) => ({
    actorUuid: "Actor." + id, name: "Двойник",
    actions: [{ id: "srd-spell", name: "Чары", itemUuid: "Actor." + id + ".Item.spell", cost: i ? 10 : 20 }]
  }));
  const calls = [], events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => {
      events.push(event);
      session = reduceQuickEncounter(session, event, { actorUserId: "gm-1" });
      return session;
    } },
    adapter: { executeEnemyAction: async action => { calls.push(action.itemUuid); return { status: "committed" }; } }
  });
  app.session = session;
  const click = enemyUuid => app.onAction({ target: { closest: () => ({ dataset: {
    action: "execute-enemy-action", enemyAction: "srd-spell", enemyUuid
  } }) } });
  await click("Actor.b");
  await click();
  assert.deepEqual(calls, ["Actor.b.Item.spell"]);
  assert.equal(events[0].enemyUuid, "Actor.b");
  assert.equal(events[0].sessionId, "qe-ui");
  assert.equal(session.responseBudget, 20);
  assert.equal(Object.values(session.purchases)[0].enemyUuid, "Actor.b");
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /data-action="execute-enemy-action"[^>]+data-enemy-uuid="Actor.b"/);
});

test("completion stays disabled during an unresolved Activity", async () => {
  const p = pendingDialog();
  await p.opened;
  const html = p.view().renderContent();
  p.finish({ status: "cancelled" });
  await p.call;
  assert.match(html, /data-action="complete-encounter"[^>]+disabled/);
});

test("the GM sees uncertain and excessive charges without locking manual choices", () => {
  const session = sessionFixture();
  const original = Object.values(session.submissions)[0];
  const row = { ...original, difficultyReduction: 0.5,
    resource: { kind: "magic-item", usesMax: 2, spentCharges: 1 }, chargeCountNeedsReview: true };
  session.submissions = { a: { ...row, id: "a", status: "accepted" },
    b: { ...row, id: "b", resource: { ...row.resource, spentCharges: 2 } } };
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /Проверьте число зарядов/);
  assert.match(html, /Заявлено 3 из 2/);
  assert.match(html, /data-action="accept-submission" data-submission-id="b"[^>]*>/);
  session.submissions.a.status = "removed";
  assert.doesNotMatch(renderQuickEncounterContent(session, { owner: true }), /Заявлено 3 из 2/);
});

test("opening an unsupported stored version leaves its archive in place and disposes the unattached application",async()=>{
  const {openQuickEncounterApplication}=await import("../scripts/quick-encounter/quick-encounter-app.mjs");
  const {QuickEncounterStore}=await import("../scripts/quick-encounter/quick-encounter-store.mjs");
  const raw={schemaVersion:2,revision:9,active:null,archive:[{id:"one"}]};
  let writes=0,active=0;
  const store=new QuickEncounterStore({settings:{get:()=>raw,set:()=>{writes++}}});
  store.subscribe=()=>{active++;return ()=>{active--}};
  await assert.rejects(openQuickEncounterApplication({store}),{code:"encounter-store-invalid"});
  assert.deepEqual({writes,active},{writes:0,active:0});
});

test("missing compendium sources stay disabled through later revisions without modifying the stored session",async()=>{
  const enemy={actorUuid:"Actor.foo",actions:[{id:"A",activityUuid:"Compendium.a.b.Actor.c.Item.d.Activity.e"}]};
  const active={id:"battle",phase:"players",enemies:[enemy]};
  let lookup=0;
  const app=new RebreyaQuickEncounterApplication({
    store:{load:async()=>({revision:1,active})},adapter:{restoreQuickEncounterSession:async s=>{
      lookup++;
      const copy=structuredClone(s);
      copy.enemies[0].actions[0].available=false;
      return copy;
    }}
  });
  await app.initialize();
  app.refresh({...active,phase:"response"},2);
  assert.equal(app.session.enemies[0].actions[0].available,false);
  assert.equal(active.enemies[0].actions[0].available,undefined);
  assert.equal(lookup,1);
  app.refresh({...active,id:"different"},3);
  assert.notEqual(app.session.enemies[0].actions[0].available,false);
});

test("a deleted owner can be replaced in the real application without a store revision",()=>{
  const app=new RebreyaQuickEncounterApplication({store:{}});
  app.session={...sessionFixture(),ownerUserId:"deleted"};
  assert.match(app.renderContent(),/data-action="takeover"/);
});
test("accept reads the visible price atomically, rejects blank or invalid input and keeps the original when unchanged",async()=>{
  const events=[];
  const app=new RebreyaQuickEncounterApplication({store:{dispatch:async event=>{events.push(event);return sessionFixture()}}});
  app.session=sessionFixture();
  const submissionId="ChatMessage.m1:Actor.hero.Item.surge";
  for(const value of ["","-1","2.3","NaN","1.5","0"]) {
    const control={dataset:{action:"accept-submission",submissionId},closest:()=>({querySelector:()=>({value})})};
    await app.onAction({preventDefault(){},target:{closest:()=>control}});
  }
  assert.deepEqual(events.map(e=>[e.type,e.difficultyReduction]),[["SUBMISSION_ACCEPTED",1.5],["SUBMISSION_ACCEPTED",0]]);
});
