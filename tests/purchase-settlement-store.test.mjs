import assert from "node:assert/strict";
import test from "node:test";

import {
  PurchaseSettlementStore,
  registerShoppingSettlementSetting
} from "../scripts/purchase/purchase-settlement-store.mjs";
import { buildDefaultSettlementContext } from "../scripts/purchase/purchase-trade-reserves.mjs";

class SocketBus {
  listeners = new Map();
  messages = [];

  on(channel, listener) {
    const listeners = this.listeners.get(channel) ?? new Set();
    listeners.add(listener);
    this.listeners.set(channel, listeners);
    return () => listeners.delete(listener);
  }

  emit(channel, message, transportSenderId) {
    this.messages.push({ channel, message: structuredClone(message), transportSenderId });
    for (const listener of this.listeners.get(channel) ?? []) listener(structuredClone(message), transportSenderId);
  }
}

function fixture({
  initial = buildDefaultSettlementContext({ month: 3, year: 1200 }),
  delayedSet = false,
  laggedClientSettings = false,
  rollTotals = [],
  receipts = new Map()
} = {}) {
  const socket = new SocketBus();
  const gm = { id: "gm", isGM: true, active: true };
  const otherGM = { id: "other-gm", isGM: true, active: true };
  const player = { id: "player", isGM: false, active: true };
  const users = new Map([[gm.id, gm], [otherGM.id, otherGM], [player.id, player]]);
  let activeGM = gm;
  const writes = [];
  const chatFlavors = [];
  const rollFormulas = [];
  const actor = {
    id: "actor-a", uuid: "Actor.actor-a", documentName: "Actor", type: "character", name: "Роланд",
    flags: { "rebreya-gen": { purchaseDraft: { rows: [{ sourceUuid: "Item.mask" }] } } },
    testUserPermission: sender => sender?.id === player.id || sender?.id === gm.id
  };
  const item = {
    uuid: "Item.mask", documentName: "Item", name: "Защитная маска",
    system: { rarity: "rare" },
    testUserPermission: sender => sender?.id === player.id || sender?.id === gm.id
  };
  const documents = new Map([[actor.uuid, actor], [item.uuid, item]]);
  class MockRoll {
    constructor(formula) { this.formula = formula; rollFormulas.push(formula); }
    async evaluate() { this.total = rollTotals.shift() ?? 5; return this; }
    async toMessage({ flavor }) { chatFlavors.push(flavor); }
  }
  let state = structuredClone(initial);
  const settings = {
    get: () => structuredClone(state),
    async set(_module, _key, value) {
      if (delayedSet) await new Promise(resolve => setTimeout(resolve, 5));
      state = structuredClone(value);
      writes.push(structuredClone(value));
    }
  };
  let staleState = structuredClone(initial);
  const clientSettings = laggedClientSettings
    ? { get: () => structuredClone(staleState) }
    : settings;
  const options = {
    settings,
    calendarProvider: () => ({ month: 3, year: 1200 }),
    activeGMProvider: () => activeGM,
    userLookup: id => users.get(id),
    fromUuid: async uuid => documents.get(uuid) ?? null,
    purchaseReceiptProvider: async transactionId => receipts.get(transactionId) ?? null,
    RollClass: MockRoll,
    ChatMessageClass: { getSpeaker: ({ actor: speakerActor }) => ({ actor: speakerActor?.id }) },
    // Delivery can span multiple CPU quota intervals on a capped test host.
    // The separate readiness timeout still exercises an unreachable GM.
    requestTimeoutMs: 2000,
    readinessTimeoutMs: 10
  };
  const endpoint = user => ({
    on: (channel, listener) => socket.on(channel, listener),
    emit: (channel, message) => socket.emit(channel, message, user.id)
  });
  const gmStore = new PurchaseSettlementStore({ ...options, socket: endpoint(gm), currentUserProvider: () => gm });
  const otherGMStore = new PurchaseSettlementStore({ ...options, settings: clientSettings, socket: endpoint(otherGM), currentUserProvider: () => otherGM });
  const playerStore = new PurchaseSettlementStore({ ...options, settings: clientSettings, socket: endpoint(player), currentUserProvider: () => player });
  return { gmStore, otherGMStore, playerStore, socket, writes, settings, clientSettings, actor, item, documents, chatFlavors, rollFormulas, syncClientSettings: () => { staleState = structuredClone(state); }, setActiveGM: value => { activeGM = value; } };
}

test("socket request rejects a forged GM sender ID from a player transport", async () => {
  const { gmStore, socket, settings } = fixture();
  gmStore.initializeSocket();
  socket.emit("module.rebreya-gen", {
    type: "request", requestId: "forged-gm", action: "save", senderId: "gm", gmId: "gm",
    payload: { currentDie: "d20" }
  }, "player");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(settings.get().currentDie, "d5");
});

test("player ignores a forged GM readiness pong from a player transport", async () => {
  const { playerStore, socket, settings } = fixture();
  playerStore.initializeSocket();
  const pending = playerStore.save({ cityName: "Чужой ответ" });
  const requestId = socket.messages.at(-1).message.requestId;
  socket.emit("module.rebreya-gen", {
    type: "readiness-pong", requestId, recipientId: "player", gmId: "gm"
  }, "player");
  await assert.rejects(pending, error => error.code === "gm-module-unavailable");
  assert.equal(settings.get().cityName, "Квадрант");
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, 0);
});

test("player ignores a forged result and waits for the authenticated GM", async () => {
  const { gmStore, playerStore, socket, settings } = fixture({ delayedSet: true });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  const pending = playerStore.save({ cityName: "Настоящий город" });
  await new Promise(resolve => setTimeout(resolve, 0));
  const requestId = socket.messages.find(entry => entry.message.type === "request")?.message.requestId;
  assert.ok(requestId);
  socket.emit("module.rebreya-gen", {
    type: "result", requestId, recipientId: "player", gmId: "gm", ok: true,
    result: { cityName: "Подделка" }
  }, "player");
  const result = await pending;
  assert.equal(result.cityName, "Настоящий город");
  assert.equal(settings.get().cityName, "Настоящий город");
});

test("active GM commits a player city request and the player waits for its answer", async () => {
  const { gmStore, playerStore, settings } = fixture();
  gmStore.initializeSocket();
  playerStore.initializeSocket();

  const result = await playerStore.save({ cityName: "Квадрант новый", urbanization: 5 });
  assert.equal(result.cityName, "Квадрант новый");
  assert.equal(result.currentDie, "d6");
  assert.equal(settings.get().cityName, "Квадрант новый");
  assert.equal(playerStore.load().urbanization, 5);
});

test("player cannot claim a local settlement update while no active GM is online", async () => {
  const { playerStore, settings, setActiveGM } = fixture();
  setActiveGM(null);
  await assert.rejects(playerStore.save({ cityName: "Тихий город" }), /активн.*мастер/u);
  assert.equal(settings.get().cityName, "Квадрант");
});

test("another connected GM can adjust the die through the active GM", async () => {
  const { gmStore, otherGMStore, playerStore, settings, socket } = fixture();
  gmStore.initializeSocket();
  otherGMStore.initializeSocket();
  playerStore.initializeSocket();
  const updated = await otherGMStore.save({ currentDie: "d6" });
  assert.equal(updated.currentDie, "d6");
  assert.equal(settings.get().currentDie, "d6");
  assert.ok(socket.messages.some(entry => entry.message.type === "request" && entry.message.senderId === "other-gm"));
  await assert.rejects(playerStore.save({ currentDie: "d20" }), /недоступно/u);
});

test("nonactive GM saves locally when the active GM has no module listener", async () => {
  const { otherGMStore, settings, socket } = fixture();
  otherGMStore.initializeSocket();
  const updated = await otherGMStore.save({ cityName: "Квадрант новый", urbanization: 5 });
  assert.equal(updated.currentDie, "d6");
  assert.equal(settings.get().cityName, "Квадрант новый");
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, 0);
});

test("nonactive GM can save when socket emit fails before a ping reaches the GM", async () => {
  let state = buildDefaultSettlementContext({ month: 3, year: 1200 });
  const settings = {
    get: () => structuredClone(state),
    set: async (_module, _key, value) => { state = structuredClone(value); }
  };
  const store = new PurchaseSettlementStore({
    settings,
    socket: { on() {}, emit() { throw new Error("socket disconnected"); } },
    currentUserProvider: () => ({ id: "other-gm", isGM: true }),
    activeGMProvider: () => ({ id: "gm", isGM: true, active: true }),
    calendarProvider: () => ({ month: 3, year: 1200 }),
    readinessTimeoutMs: 10
  });
  await store.save({ cityName: "Сохранено локально" });
  assert.equal(state.cityName, "Сохранено локально");
});

test("nonactive GM stock roll remains available when the active GM has old code", async () => {
  const { otherGMStore, actor, settings, rollFormulas, socket } = fixture({ rollTotals: [1] });
  otherGMStore.initializeSocket();
  const receipt = await otherGMStore.rollStock({ actor, row: { sourceUuid: "Item.mask" }, requestId: "fallback-gm-roll" });
  assert.equal(receipt.isFailure, true);
  assert.equal(settings.get().currentDie, "d4");
  assert.deepEqual(rollFormulas, ["1d5 - 2"]);
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, 0);
});

test("nonactive GM persists the month reset when the active GM has old code", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 2, year: 1200 }),
    currentDie: "d3", currentPenalty: 4, exhaustedItems: ["Item.mask"]
  };
  const { otherGMStore, settings, socket } = fixture({ initial });
  otherGMStore.initializeSocket();
  await otherGMStore.checkCalendar();
  assert.equal(settings.get().lastMonth, 3);
  assert.equal(settings.get().currentDie, "d5");
  assert.equal(settings.get().currentPenalty, 0);
  assert.deepEqual(settings.get().exhaustedItems, []);
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, 0);
});

test("nonactive GM records a committed purchase without adding stock penalty", async () => {
  const transactionId = "purchase_basket_fallback";
  const receipts = new Map([[transactionId, {
    phase: "committed", terminal: true, result: { status: "committed" },
    request: { actorId: "actor-a", requestedByUserId: "other-gm", rows: [{ sourceUuid: "Item.mask", quantity: 1 }] }
  }]]);
  const { otherGMStore, settings, socket } = fixture({ receipts });
  otherGMStore.initializeSocket();
  await otherGMStore.recordPurchase({ transactionId });
  assert.equal(settings.get().currentPenalty, 0);
  assert.deepEqual(settings.get().processedPurchases, [transactionId]);
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, 0);
});

test("player gets an actionable error instead of a silent old-GM timeout", async () => {
  const { playerStore, settings, socket } = fixture();
  playerStore.initializeSocket();
  await assert.rejects(playerStore.save({ cityName: "Не сохранено" }), error => {
    assert.equal(error.code, "gm-module-unavailable");
    assert.match(error.message, /обновить.*сервер.*мастер/iu);
    return true;
  });
  assert.equal(settings.get().cityName, "Квадрант");
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, 0);
});

test("changing city resets the former city's degraded reserves", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    currentDie: "d3",
    currentPenalty: 3,
    exhaustedItems: ["Item.mask"]
  };
  const { gmStore } = fixture({ initial });
  const result = await gmStore.save({ cityName: "Лиара’Кен", urbanization: 3 });
  assert.equal(result.currentDie, "d4");
  assert.equal(result.currentPenalty, 0);
  assert.deepEqual(result.exhaustedItems, []);
});

test("concurrent GM patches serialize against the latest setting", async () => {
  const { gmStore } = fixture({ delayedSet: true });
  await Promise.all([
    gmStore.save({ cityName: "Новый город" }),
    gmStore.save({ urbanization: 6 })
  ]);
  assert.equal(gmStore.load().cityName, "Новый город");
  assert.equal(gmStore.load().urbanization, 6);
  assert.equal(gmStore.load().currentDie, "d8");
});

test("month reset persists once on GM without a recursive load-save loop", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 2, year: 1200 }),
    currentDie: "d3",
    currentPenalty: 4,
    exhaustedItems: ["Item.mask"]
  };
  const { gmStore, writes, settings } = fixture({ initial });
  await gmStore.refreshMonth();
  assert.equal(settings.get().currentDie, "d5");
  assert.equal(settings.get().lastMonth, 3);
  assert.deepEqual(settings.get().exhaustedItems, []);
  assert.equal(writes.length, 1);
});

test("player view keeps the persisted reserve die until a GM saves a calendar reset", async () => {
  const persisted = {
    ...buildDefaultSettlementContext({ month: 4, year: 402 }),
    cityName: "Цугентрим", urbanization: 9, baseDie: "d12", currentDie: "d8"
  };
  const store = new PurchaseSettlementStore({
    settings: { get: () => structuredClone(persisted), set: () => { throw new Error("player must not reset world state"); } },
    currentUserProvider: () => ({ id: "player", isGM: false }),
    activeGMProvider: () => ({ id: "gm", isGM: true, active: true }),
    calendarProvider: () => ({ isoDate: "402-05-07", month: 5, year: 402 })
  });
  assert.equal(store.load().currentDie, "d8");
  assert.equal((await store.checkCalendar()).currentDie, "d8");
});

test("calendar change refreshes subscribed windows and persists a new month once", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 2, year: 1200 }),
    currentDie: "d3", currentPenalty: 2
  };
  const { settings, writes } = fixture({ initial });
  let calendar = { isoDate: "1200-02-28", day: 28, month: 2, year: 1200 };
  const store = new PurchaseSettlementStore({
    settings,
    currentUserProvider: () => ({ id: "gm", isGM: true }),
    activeGMProvider: () => ({ id: "gm", isGM: true }),
    calendarProvider: () => calendar
  });
  const updates = [];
  store.subscribe(state => updates.push(state.currentDie));
  await store.checkCalendar();
  calendar = { isoDate: "1200-03-01", day: 1, month: 3, year: 1200 };
  await store.checkCalendar();
  await store.checkCalendar();
  assert.equal(settings.get().currentDie, "d5");
  assert.equal(writes.length, 1);
  assert.deepEqual(updates, ["d3", "d3", "d5"]);
});

test("city choices load from the asynchronous Main model instead of fabricated fallback", async () => {
  const { settings } = fixture();
  const store = new PurchaseSettlementStore({
    settings,
    citiesProvider: async () => [
      { id: "city-a", name: "Альфа", rank: 7 },
      { id: "city-b", name: "Бета", rank: 2 }
    ]
  });
  assert.deepEqual(store.listCities(), []);
  await store.loadCities();
  assert.deepEqual(store.listCities().map(city => city.name), ["Альфа", "Бета"]);
});

test("world setting registration forwards changes to subscribed windows", () => {
  let registered;
  const received = [];
  registerShoppingSettlementSetting({ register(_module, _key, config) { registered = config; } }, {
    onChange: value => received.push(value.cityName)
  });
  registered.onChange({ ...buildDefaultSettlementContext(), cityName: "Север" });
  assert.deepEqual(received, ["Север"]);
});

test("player stock roll uses the source Item rarity on GM and accrues its penalty immediately", async () => {
  const initial = { ...buildDefaultSettlementContext({ month: 3, year: 1200 }), currentPenalty: 2 };
  const { gmStore, playerStore, actor, settings, rollFormulas, chatFlavors } = fixture({ initial, rollTotals: [5] });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  const result = await playerStore.rollStock({
    actor,
    row: { sourceUuid: "Item.mask", name: "Подменённое название", rarity: "common" },
    requestId: "roll-rare-1"
  });
  assert.equal(result.isFailure, false);
  assert.equal(settings.get().currentPenalty, 4);
  assert.deepEqual(rollFormulas, ["1d5 - 4"]);
  assert.match(chatFlavors[0], /Роланд/u);
  assert.match(chatFlavors[0], /Защитная маска/u);
});

test("each successful uncommon stock check accumulates its penalty before the next roll", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    cityName: "Цугентрим", urbanization: 9, baseDie: "d12", currentDie: "d10"
  };
  const { gmStore, playerStore, actor, item, documents, settings, rollFormulas, chatFlavors } = fixture({
    initial, rollTotals: [5, 6, 0, 4]
  });
  item.system.rarity = "uncommon";
  const nextItem = { ...item, uuid: "Item.next", name: "Следующий плащ" };
  documents.set(nextItem.uuid, nextItem);
  actor.flags["rebreya-gen"].purchaseDraft.rows.push({ sourceUuid: nextItem.uuid });
  gmStore.initializeSocket();
  playerStore.initializeSocket();

  const roll = (sourceUuid, requestId) => playerStore.rollStock({ actor, row: { sourceUuid }, requestId });
  const first = await roll(item.uuid, "stock-uncommon-1");
  assert.equal(first.nextPenalty, 1);
  assert.equal(settings.get().currentPenalty, 1);
  const second = await roll(item.uuid, "stock-uncommon-2");
  assert.equal(second.nextPenalty, 2);
  assert.equal(settings.get().currentPenalty, 2);
  const third = await roll(item.uuid, "stock-uncommon-3");
  assert.equal(third.isFailure, true);
  assert.equal(settings.get().currentDie, "d8");
  assert.equal(settings.get().currentPenalty, 0);
  const fourth = await roll(nextItem.uuid, "stock-uncommon-next");
  assert.equal(fourth.nextPenalty, 1);
  assert.deepEqual(rollFormulas, ["1d10 - 1", "1d10 - 2", "1d10 - 3", "1d8 - 1"]);
  assert.doesNotMatch(chatFlavors[0], /после покупки/iu);
});

test("player stock roll reads the Actor draft when Foundry rejects the module flag scope", async () => {
  const { gmStore, playerStore, actor, rollFormulas } = fixture();
  actor.getFlag = () => { throw new Error('Flag scope "rebreya-gen" is not valid or not currently active'); };
  gmStore.initializeSocket();
  playerStore.initializeSocket();

  const result = await playerStore.rollStock({
    actor,
    row: { sourceUuid: "Item.mask" },
    requestId: "roll-inactive-flag-scope"
  });
  assert.equal(result.isFailure, false);
  assert.deepEqual(rollFormulas, ["1d5 - 2"]);
});

test("player cannot roll an Item absent from the owned actor draft", async () => {
  const { gmStore, playerStore, actor, rollFormulas } = fixture();
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  actor.flags["rebreya-gen"].purchaseDraft.rows = [];
  await assert.rejects(playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" } }), /черновик/u);
  assert.deepEqual(rollFormulas, []);
});

test("player cannot reveal an Item hidden from their user", async () => {
  const { gmStore, playerStore, actor, item, rollFormulas } = fixture();
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  item.testUserPermission = () => false;
  await assert.rejects(playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" } }), /прав.*предмет/u);
  assert.deepEqual(rollFormulas, []);
});

test("failure degrades the die and makes that Item unavailable until reset", async () => {
  const { gmStore, playerStore, actor, settings } = fixture({ rollTotals: [1] });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  const result = await playerStore.rollStock({
    actor,
    row: { sourceUuid: "Item.mask" },
    requestId: "roll-fail-1"
  });
  assert.equal(result.isFailure, true);
  assert.equal(settings.get().currentDie, "d4");
  assert.deepEqual(settings.get().exhaustedItems, ["Item.mask"]);
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], 1);
  assert.equal(settings.get().currentPenalty, 0);
  await assert.rejects(playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" } }), /недоступен/u);
});

test("five sequential checks leave five shared copies when the fifth depletes the Item", async () => {
  const { gmStore, playerStore, actor, settings, rollFormulas } = fixture({ rollTotals: [8, 8, 8, 8, 1] });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  for (let index = 0; index < 5; index += 1) {
    await playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" }, requestId: `stack-${index}` });
  }
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], 5);
  assert.equal(settings.get().exhaustedItems.includes("Item.mask"), true);
  await assert.rejects(playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" }, requestId: "stack-6" }), /недоступен/u);
  assert.equal(rollFormulas.length, 5);
});

test("two buyers atomically claim four and one shared copies while a sixth is rejected", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    exhaustedItems: ["Item.mask"], stockAvailableUnits: { "Item.mask": 5 }
  };
  const { gmStore, otherGMStore, playerStore, actor, documents, settings, clientSettings } = fixture({
    initial, delayedSet: true, laggedClientSettings: true
  });
  gmStore.initializeSocket();
  otherGMStore.initializeSocket();
  playerStore.initializeSocket();
  actor.flags["rebreya-gen"].purchaseDraft.pendingPurchase = { transactionId: "tx-4" };
  actor.flags["rebreya-gen"].purchaseDraft.rows[0].quantity = 4;
  const otherActor = {
    ...actor, id: "actor-b", uuid: "Actor.actor-b",
    flags: { "rebreya-gen": { purchaseDraft: { pendingPurchase: { transactionId: "tx-1" }, rows: [{ sourceUuid: "Item.mask", quantity: 1 }] } } }
  };
  documents.set(otherActor.uuid, otherActor);
  await Promise.all([
    playerStore.reservePurchase({ actor, transactionId: "tx-4", rows: [{ sourceUuid: "Item.mask", quantity: 4 }] }),
    playerStore.reservePurchase({ actor: otherActor, transactionId: "tx-1", rows: [{ sourceUuid: "Item.mask", quantity: 1 }] })
  ]);
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], 0);
  assert.equal(clientSettings.get().stockAvailableUnits["Item.mask"], 5);
  assert.equal(playerStore.load().stockAvailableUnits["Item.mask"], 0);
  assert.equal(otherGMStore.load().stockAvailableUnits["Item.mask"], 0);
  const writes = settings.get().revision;
  await playerStore.reservePurchase({ actor, transactionId: "tx-4", rows: [{ sourceUuid: "Item.mask", quantity: 4 }] });
  assert.equal(settings.get().revision, writes);
  actor.flags["rebreya-gen"].purchaseDraft.pendingPurchase = { transactionId: "tx-6" };
  actor.flags["rebreya-gen"].purchaseDraft.rows[0].quantity = 1;
  await assert.rejects(playerStore.reservePurchase({ actor, transactionId: "tx-6", rows: [{ sourceUuid: "Item.mask", quantity: 1 }] }), /доступ/u);
});

test("only a compensated Main transaction restores its reserved shared copies", async () => {
  const receipts = new Map();
  const initial = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    exhaustedItems: ["Item.mask"], stockAvailableUnits: { "Item.mask": 2 }
  };
  const { gmStore, playerStore, actor, settings } = fixture({ initial, receipts });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  actor.flags["rebreya-gen"].purchaseDraft.pendingPurchase = { transactionId: "tx-release" };
  actor.flags["rebreya-gen"].purchaseDraft.rows[0].quantity = 1;
  await playerStore.reservePurchase({ actor, transactionId: "tx-release", rows: [{ sourceUuid: "Item.mask", quantity: 1 }] });
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], 1);
  await assert.rejects(playerStore.releasePurchase({ actor, transactionId: "tx-release" }), /не подтверждён/u);
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], 1);
  receipts.set("tx-release", { phase: "compensated", terminal: true, result: { status: "compensated" } });
  await playerStore.releasePurchase({ actor, transactionId: "tx-release" });
  await playerStore.releasePurchase({ actor, transactionId: "tx-release" });
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], 2);
});

test("releasing a previous month's reserve never adds copies to the current month", async () => {
  const receipts = new Map([["tx-old", {
    phase: "compensated", terminal: true, result: { status: "compensated" }
  }]]);
  const initial = {
    ...buildDefaultSettlementContext({ month: 2, year: 1200 }),
    exhaustedItems: ["Item.mask"], stockAvailableUnits: { "Item.mask": 0 },
    stockEpoch: 2,
    stockReservations: [{
      transactionId: "tx-old", actorUuid: "Actor.actor-a", senderId: "player",
      rows: { "Item.mask": 1 }, consumed: { "Item.mask": 1 }, epoch: 2, status: "reserved"
    }]
  };
  const { gmStore, playerStore, actor, settings } = fixture({ initial, receipts });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  await gmStore.refreshMonth();
  assert.equal(settings.get().stockEpoch, 3);
  await playerStore.releasePurchase({ actor, transactionId: "tx-old" });
  assert.equal(settings.get().stockAvailableUnits["Item.mask"], undefined);
});

test("degraded reserve die reaches clients while their world setting cache is stale", async () => {
  const initial = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    cityName: "Цугентрим", urbanization: 9, baseDie: "d12", currentDie: "d12"
  };
  const { gmStore, otherGMStore, playerStore, actor, settings, clientSettings, socket, syncClientSettings } = fixture({
    initial, laggedClientSettings: true, rollTotals: [1]
  });
  gmStore.initializeSocket();
  otherGMStore.initializeSocket();
  playerStore.initializeSocket();
  const playerUpdates = [];
  const otherGMUpdates = [];
  playerStore.subscribe(state => playerUpdates.push(state.currentDie));
  otherGMStore.subscribe(state => otherGMUpdates.push(state.currentDie));

  const receipt = await playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" }, requestId: "roll-stale-client-state" });
  assert.equal(receipt.nextDie, "d10");
  assert.equal(settings.get().currentDie, "d10");
  assert.equal(clientSettings.get().currentDie, "d12");
  assert.equal(playerStore.load().currentDie, "d10");
  assert.equal(otherGMStore.load().currentDie, "d10");
  assert.deepEqual(playerUpdates, ["d10"]);
  assert.deepEqual(otherGMUpdates, ["d10"]);

  const requestCount = socket.messages.filter(entry => entry.message.type === "request").length;
  await otherGMStore.checkCalendar();
  assert.equal(socket.messages.filter(entry => entry.message.type === "request").length, requestCount);

  socket.emit("module.rebreya-gen", {
    type: "state-updated", senderId: "gm", state: { ...initial, revision: 99, currentDie: "d20" }
  }, "player");
  socket.emit("module.rebreya-gen", {
    type: "state-updated", senderId: "gm", state: { ...initial, revision: 0, currentDie: "d12" }
  }, "gm");
  assert.equal(playerStore.load().currentDie, "d10");
  assert.deepEqual(playerUpdates, ["d10"]);

  const firstState = settings.get();
  await otherGMStore.save({ currentDie: "d8" });
  assert.equal(settings.get().revision, firstState.revision + 1);
  assert.equal(playerStore.load().currentDie, "d8");
  socket.emit("module.rebreya-gen", { type: "state-updated", senderId: "gm", state: firstState }, "gm");
  assert.equal(playerStore.load().currentDie, "d8");
  syncClientSettings();
  playerStore.notify(clientSettings.get());
  assert.deepEqual(playerUpdates, ["d10", "d8"]);
});

test("repeating a roll request id returns the first receipt without rolling twice", async () => {
  const { gmStore, actor, settings, rollFormulas } = fixture({ rollTotals: [1, 1] });
  const input = { actor, row: { sourceUuid: "Item.mask" }, requestId: "same-roll" };
  const first = await gmStore.rollStock(input);
  const repeated = await gmStore.rollStock(input);
  assert.equal(repeated.total, first.total);
  assert.equal(settings.get().currentDie, "d4");
  assert.deepEqual(rollFormulas, ["1d5 - 2"]);
});

test("repeating a successful stock request does not accrue the penalty twice", async () => {
  const { gmStore, actor, settings, rollFormulas } = fixture({ rollTotals: [5, 5] });
  const input = { actor, row: { sourceUuid: "Item.mask" }, requestId: "same-successful-roll" };
  const first = await gmStore.rollStock(input);
  const repeated = await gmStore.rollStock(input);
  assert.equal(first.nextPenalty, 2);
  assert.equal(repeated.nextPenalty, 2);
  assert.equal(settings.get().currentPenalty, 2);
  assert.deepEqual(rollFormulas, ["1d5 - 2"]);
});

test("another user cannot reuse a GM roll receipt ID", async () => {
  const { gmStore, playerStore, actor, rollFormulas } = fixture();
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  await gmStore.rollStock({ actor, row: { sourceUuid: "Item.mask" }, requestId: "gm-receipt" });
  await assert.rejects(playerStore.rollStock({ actor, row: { sourceUuid: "Item.mask" }, requestId: "gm-receipt" }), /идентификатор/iu);
  assert.deepEqual(rollFormulas, ["1d5 - 2"]);
});

test("recording a committed basket does not add the already accrued stock penalty", async () => {
  const transactionId = "purchase_basket_tx-1";
  const receipts = new Map([[transactionId, {
    phase: "committed", terminal: true, result: { status: "committed" },
    request: { actorId: "actor-a", requestedByUserId: "player", rows: [{ sourceUuid: "Item.mask", quantity: 2 }] }
  }]]);
  const initial = { ...buildDefaultSettlementContext({ month: 3, year: 1200 }), currentPenalty: 2 };
  const { gmStore, playerStore, settings } = fixture({ initial, receipts });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  const recorded = await playerStore.recordPurchase({ transactionId });
  assert.equal(recorded.currentPenalty, 2);
  await playerStore.recordPurchase({ transactionId });
  assert.equal(settings.get().currentPenalty, 2);
  assert.deepEqual(settings.get().processedPurchases, [transactionId]);
});

test("purchase penalty rejects an uncommitted or unrelated Main receipt", async () => {
  const receipts = new Map([["tx-fake", {
    phase: "prepared", request: { actorId: "actor-a", requestedByUserId: "player", rows: [{ sourceUuid: "Item.mask", quantity: 1 }] }
  }]]);
  const { gmStore, playerStore, settings } = fixture({ receipts });
  gmStore.initializeSocket();
  playerStore.initializeSocket();
  await assert.rejects(playerStore.recordPurchase({ transactionId: "tx-fake" }), /подтвержден/u);
  assert.equal(settings.get().currentPenalty, 0);
});

test("a reservation rejects a synthetic actor or a different document resolved for a world UUID", async () => {
  const { gmStore, actor, documents, writes } = fixture();
  const rows = [{ sourceUuid: "Item.mask", quantity: 1 }];
  actor.flags["rebreya-gen"].purchaseDraft = { rows, pendingPurchase: { transactionId: "tx-world" } };
  const token = { ...actor, isToken: true, uuid: "Scene.s.Token.t.Actor.actor-a" };
  documents.set(token.uuid, token);
  documents.set(actor.uuid, token);
  for (const payer of [token, actor]) {
    await assert.rejects(gmStore.reservePurchase({ actor: payer, transactionId: "tx-world", rows }),
      { code: "reservation-denied" });
  }
  assert.equal(writes.length, 0);
});
