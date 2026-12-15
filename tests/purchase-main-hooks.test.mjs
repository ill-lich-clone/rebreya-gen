import assert from "node:assert/strict";
import test from "node:test";
import { getPurchaseSettlementStore } from "../scripts/purchase/purchase-settlement-store.mjs";
import { registerPurchasePanelTool, resetPurchasePanelRegistrationForTests } from "../scripts/purchase/purchase-panel-integration.mjs";

const tick = () => new Promise(resolve => setImmediate(resolve));
test("Main publishes late during ready, Hooks skip unrelated updates and macros protect an unresolved reservation", async () => {
  const handlers = {};
  const on = (key, callback) => (handlers[key] ??= []).push(callback);
  const emit = (key, ...args) => { for (const fn of handlers[key] ?? []) fn(...args); };
  const user = { id: "gm", active: true, isGM: true };
  const values = new Map();
  let dates = 0, catalogs = 0, writes = 0, reads = 0, panels = 0, listeners = 0, month = 1;
  globalThis.Hooks = { on, once: on };
  globalThis.foundry = { applications: { api: { ApplicationV2: class {} } } };
  globalThis.game = { user, users: { activeGM: user }, modules: new Map([["rebreya-gen", {}]]),
    system: { id: "dnd5e", version: "6.0.6" }, keybindings: { register() {} }, socket: { on() { listeners++; } },
    settings: {
      register(m,k,o) { values.set(k, structuredClone(o.default)); },
      get(m,k) { if (k === "shoppingSettlement") reads++; return values.get(k); },
      set(m,k,v) { writes++; values.set(k, structuredClone(v)); }
    } };
  await import("../scripts/rebreya-gen.mjs");
  emit("init");
  await tick();
  emit("ready");
  game.modules.set("rebreya-main", { api: {
    registerPanelTool() { panels++; },
    getModel() { catalogs++; return { cities: [{ id: "a", name: "Город" }] }; },
    getCalendarSnapshot() { dates++; return { year: 2026, month, isoDate: "2026-" + month + "-01" }; }
  } });
  await tick();
  const store = getPurchaseSettlementStore();
  assert.deepEqual([panels, listeners, catalogs, dates, store.listCities().length], [1,1,1,1,1]);
  for (const count of [0, 250]) {
    const initial = values.get("shoppingSettlement");
    initial.rollReceipts = Array.from({length:count}, (_,i) => ({requestId:"r"+i, total:4}));
    initial.stockReservations = Array.from({length:count}, (_,i) => ({transactionId:"t"+i, actorUuid:"Actor.x", epoch:1}));
    dates = reads = writes = 0;
    for (let i = 0; i < 50; i++) {
      emit("updateActor", { id: "other", type: "npc" }, { system: { attributes: { hp: { value: i } } } });
      emit("updateSetting", { key: "another.setting" }, { value: i });
    }
    await tick();
    assert.deepEqual([dates, reads, writes], [0,0,0]);
  }
  for (const key of ["groupState", "groupClockState", "calendarState"]) {
    dates = writes = 0;
    month++;
    emit("updateSetting", { key: "rebreya-main." + key }, { value: "changed" });
    await tick();
    assert.deepEqual([dates, writes, store.load().lastMonth], [1,1,month]);
  }
  dates = 0;
  emit("updateActor", { type: "group", id: "party" }, { system: { members: [] } });
  await tick();
  assert.equal(dates, 1);
  dates = 0;
  emit("createSetting", { key: "rebreya-main.calendarState" });
  emit("updateSetting", { key: "rebreya-main.groupState" }, { name: "unchanged" });
  await tick();
  assert.equal(dates, 1);
  dates = 0;
  game.user = { id: "buyer", isGM: false };
  const hero = { id: "hero", type: "character" };
  emit("updateActor", hero, { "ownership.other": 3 });
  emit("updateActor", hero, { system: { attributes: { hp: { value: 5 } } } });
  assert.equal(dates, 0);
  emit("updateActor", hero, { ownership: { buyer: 3 } });
  emit("updateActor", hero, { "ownership.-=buyer": null });
  emit("updateActor", hero, { "==ownership": { default: 1 } });
  await tick();
  assert.equal(dates, 3);
  game.user = user;
  const actor = { id: "hero", uuid: "Actor.hero", isOwner: true, flags: { "rebreya-gen": { purchaseDraft: {
    pendingPurchase: { transactionId: "tx", fingerprint: "fp" }, revision: 1, rows: []
  } } }, update() { writes++; } };
  values.get("shoppingSettlement").stockReservations = [{ transactionId: "tx", actorUuid: actor.uuid, senderId: user.id, epoch: 0, status: "reserved" }];
  writes = 0;
  for (const reset of [RebreyaGen.resetActorPurchaseDraft, RebreyaGen.resetPendingPurchase]) {
    await assert.rejects(reset(actor), /не подтверждён/u);
  }
  assert.equal(writes, 0);
  game.modules.get("rebreya-main").api.getCalendarSnapshot = () => { throw Error("offline"); };
  await store.checkCalendar();
  assert.equal(writes, 0);
  assert.equal(store.load().lastMonth, 4);
});

test("Main panel errors do not escape and do not block a later successful registration", () => {
  resetPurchasePanelRegistrationForTests();
  const open = () => {};
  assert.equal(registerPurchasePanelTool({ open, mainApi: { registerPanelTool() { throw Error("Main failed"); } } }), false);
  assert.equal(registerPurchasePanelTool({ open, mainApi: { registerPanelTool() {} } }), true);
});
