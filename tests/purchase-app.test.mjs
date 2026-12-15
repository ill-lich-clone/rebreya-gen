import assert from "node:assert/strict";
import test from "node:test";
import { PurchaseDraftStore } from "../scripts/purchase/purchase-draft-store.mjs";
import { PurchaseSettlementStore } from "../scripts/purchase/purchase-settlement-store.mjs";
import { buildDefaultSettlementContext } from "../scripts/purchase/purchase-trade-reserves.mjs";

globalThis.foundry = {
  applications: { api: { ApplicationV2: class {} } },
  utils: { randomID: () => "generated-id" }
};

const purchaseApp = await import(`../scripts/purchase/purchase-app.mjs?test=${Date.now()}`);
const {
  clearPurchaseItemsWithConfirmation,
  PurchaseWorkflow,
  RebreyaPurchaseApplication,
  rollBasketStockQuantity,
  resolvePurchaseItemDrop,
  resolvePurchaseTokenDrop
} = purchaseApp;

function actorFixture() {
  return {
    id: "actor-a",
    uuid: "Actor.actor-a",
    name: "Алиса",
    img: "actor.webp",
    prototypeToken: { texture: { src: "prototype-token.webp" } },
    type: "character",
    isOwner: true,
    system: { currency: { pp: 0, gp: 10, ep: 0, sp: 0, cp: 0 } }
  };
}

function itemFixture() {
  return {
    uuid: "Item.rope",
    documentName: "Item",
    name: "Верёвка",
    img: "rope.webp",
    system: { price: { value: 2, denomination: "gp" } }
  };
}

class ImmediateStore {
  drafts = new Map();
  clears = [];
  writes = [];

  load(actor) {
    return structuredClone(this.drafts.get(actor.id) ?? { version: 1, revision: 0, rows: [], pendingPurchase: null });
  }

  async save(actor, draft, { expectedRevision }) {
    assert.equal(this.load(actor).revision, expectedRevision);
    const saved = { ...structuredClone(draft), revision: expectedRevision + 1 };
    this.drafts.set(actor.id, saved);
    this.writes.push(structuredClone(saved));
    return structuredClone(saved);
  }

  queueSave(actor, draft, options) {
    return this.save(actor, draft, options);
  }

  async flush() { return null; }

  async clear(actor, options) {
    this.clears.push({ actor, ...options });
    this.drafts.delete(actor.id);
    return { version: 1, revision: 0, rows: [], pendingPurchase: null };
  }

  listAvailableActors() { return []; }
}

test("purchase window renders aligned Rebreya Main fields and controls", async () => {
  const actor = actorFixture();
  actor.system.currency = { pp: 0, gp: 2000, ep: 0, sp: 8, cp: 0 };
  const store = new ImmediateStore();
  const app = new RebreyaPurchaseApplication({
    store,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) }
  });
  app.workflow.selectActor(actor);
  await app.workflow.addItem(itemFixture());

  const root = { className: "", innerHTML: "", addEventListener() {} };
  const originalDocument = globalThis.document;
  const originalGame = globalThis.game;
  globalThis.document = { createElement: () => root };
  globalThis.game = { actors: { contents: [actor] }, user: { isGM: false } };
  try {
    await app._renderHTML();
  }
  finally {
    globalThis.document = originalDocument;
    globalThis.game = originalGame;
  }

  assert.equal(RebreyaPurchaseApplication.DEFAULT_OPTIONS.classes.includes("rebreya-main"), true);
  assert.match(root.className, /\brm-app-shell\b/u);
  assert.equal((root.innerHTML.match(/class="rm-field rg-purchase-row__field/g) ?? []).length, 4);
  assert.match(root.innerHTML, /<label>Валюта<\/label>/u);
  assert.match(root.innerHTML, /<label>Сумма<\/label>/u);
  assert.match(root.innerHTML, /class="rm-button rm-button--primary rg-purchase__buy"/u);
  assert.match(root.innerHTML, /data-action="clear-items"/u);
  assert.match(root.innerHTML, />\s*<i class="fa-solid fa-trash"><\/i> Очистить предметы\s*<\/button>/u);
  assert.match(root.innerHTML, /class="rm-icon-button rm-button--danger"/u);
  assert.match(root.innerHTML, /src="prototype-token\.webp"/u);
  assert.match(root.innerHTML, /data-action="open-document" data-uuid="Actor\.actor-a"/u);
  assert.match(root.innerHTML, /data-action="open-document" data-uuid="Item\.rope"/u);
  assert.match(root.innerHTML, /<main class="rg-purchase__basket rm-app-main" data-drop-zone="item">/u);
  assert.doesNotMatch(root.innerHTML, /rg-purchase__item-drop/u);
  const normalizedHtml = root.innerHTML.replaceAll("&nbsp;", " ").replaceAll("\u00a0", " ");
  assert.match(normalizedHtml, /Стоимость<\/dt><dd>2 зм<\/dd>/u);
  assert.match(normalizedHtml, /Остаток<\/dt><dd>1 998,8 зм<\/dd>/u);
});

test("clear-all confirmation keeps the Actor and removes rows only after approval", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({ store, mainApi: { purchaseItemBasket: async () => ({}) } });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  assert.equal(await clearPurchaseItemsWithConfirmation(workflow, { confirm: async () => false }), false);
  assert.equal(workflow.draft.rows.length, 1);

  assert.equal(await clearPurchaseItemsWithConfirmation(workflow, { confirm: async () => true }), true);
  assert.equal(workflow.actor, actor);
  assert.deepEqual(workflow.draft.rows, []);
});

test("closing cleanup deletes an empty draft but preserves a non-empty one", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({ store, mainApi: { purchaseItemBasket: async () => ({}) } });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  assert.equal(await workflow.cleanupEmptyDraft(), false);
  assert.equal(store.clears.length, 0);

  await workflow.clearItems();
  const emptyRevision = workflow.draft.revision;
  assert.equal(await workflow.cleanupEmptyDraft(), true);
  assert.equal(store.clears.length, 1);
  assert.equal(store.clears[0].actor, actor);
  assert.equal(store.clears[0].expectedRevision, emptyRevision);
});

test("document links resolve their UUID and open the Foundry sheet", async () => {
  assert.equal(typeof purchaseApp.openPurchaseDocument, "function");
  const calls = [];
  const document = { sheet: { render: force => calls.push(force) } };

  assert.equal(await purchaseApp.openPurchaseDocument("Item.rope", { fromUuid: async () => document }), document);
  assert.deepEqual(calls, [true]);
});

test("currency refresh replaces the Actor reference without reloading draft rows", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const app = new RebreyaPurchaseApplication({ store, mainApi: { purchaseItemBasket: async () => ({}) } });
  app.render = () => undefined;
  app.workflow.selectActor(actor);
  await app.workflow.addItem(itemFixture());
  store.drafts.set(actor.id, { version: 1, revision: 99, rows: [], pendingPurchase: null });
  const updatedActor = { ...actor, system: { currency: { ...actor.system.currency, gp: 25 } } };

  app.refreshActor(updatedActor, { reloadDraft: false });

  assert.equal(app.workflow.actor, updatedActor);
  assert.equal(app.workflow.draft.rows.length, 1);
  assert.equal(app.workflow.draft.rows[0].sourceUuid, "Item.rope");
});

test("character field accepts both an owned scene Token and an Actor directory entry", async () => {
  const actor = actorFixture();
  const token = { documentName: "Token", actor };

  assert.equal(await resolvePurchaseTokenDrop({ type: "Token", uuid: "Scene.s.Token.t" }, { fromUuid: async () => token, user: { isGM: false } }), actor);
  assert.equal(await resolvePurchaseTokenDrop({ type: "Actor", uuid: actor.uuid }, { fromUuid: async () => actor, user: { isGM: false } }), actor);
  await assert.rejects(
    resolvePurchaseTokenDrop({ type: "Token", uuid: "Scene.s.Token.t" }, { fromUuid: async () => ({ ...token, actor: { ...actor, isOwner: false } }), user: { isGM: false } }),
    /прав/u
  );
});

test("item drop accepts an exact Foundry Item and never changes the source", async () => {
  const item = itemFixture();
  const snapshot = structuredClone(item);

  assert.equal(await resolvePurchaseItemDrop({ type: "Item", uuid: item.uuid }, { fromUuid: async () => item }), item);
  assert.deepEqual(item, snapshot);
  await assert.rejects(resolvePurchaseItemDrop({ type: "Actor", uuid: "Actor.a" }, { fromUuid: async () => ({ documentName: "Actor" }) }), /Item/u);
});

test("drop resolution supports compendium Items and linked scene Token ids", async () => {
  const actor = actorFixture();
  const item = itemFixture();
  const game = {
    packs: new Map([["world.gear", { getDocument: async id => id === "rope" ? item : null }]])
  };
  const canvas = { tokens: new Map([["token-a", { document: { documentName: "TokenDocument", actor } }]]) };

  assert.equal(await resolvePurchaseItemDrop({ type: "Item", pack: "world.gear", id: "rope" }, { fromUuid: async () => null, game }), item);
  assert.equal(await resolvePurchaseTokenDrop({ type: "Token", id: "token-a" }, { fromUuid: async () => null, canvas, user: { isGM: false } }), actor);
});

test("Actor directory drop resolves by world id when drag data has no uuid", async () => {
  const actor = actorFixture();
  const game = { actors: new Map([[actor.id, actor]]) };

  assert.equal(await resolvePurchaseTokenDrop(
    { type: "Actor", id: actor.id },
    { fromUuid: async () => null, game, user: { isGM: false } }
  ), actor);
});

test("workflow persists pending identity before commit and clears the draft after success", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const calls = [];
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async payload => { calls.push(structuredClone(payload)); return { status: "committed" }; } },
    randomId: () => "tx-a"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  const result = await workflow.purchase();

  assert.equal(result.status, "committed");
  assert.equal(store.writes.at(-2).pendingPurchase.transactionId, "purchase_basket_tx-a");
  assert.equal(store.writes.at(-1).pendingPurchase, null);
  assert.deepEqual(store.writes.at(-1).rows, []);
  assert.equal(calls[0].transactionId, "purchase_basket_tx-a");
});

test("exhausted source Item cannot enter a new basket commit", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  let called = false;
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async () => { called = true; return { status: "committed" }; } },
    settlementStore: { load: () => ({ exhaustedItems: ["Item.rope"] }), recordPurchase: async () => {} },
    randomId: () => "tx-exhausted"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  await assert.rejects(workflow.purchase(), /доступно только 0/u);
  assert.equal(called, false);
  assert.equal(workflow.draft.pendingPurchase, null);
});

test("an already added stack can buy four of five checked copies and leave one for another buyer", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const settlement = { exhaustedItems: ["Item.rope"], stockAvailableUnits: { "Item.rope": 5 } };
  const reserved = new Set();
  const settlementStore = {
    load: () => structuredClone(settlement),
    async reservePurchase({ transactionId, rows }) {
      if (reserved.has(transactionId)) return;
      assert.ok(rows[0].quantity <= settlement.stockAvailableUnits["Item.rope"]);
      settlement.stockAvailableUnits["Item.rope"] -= rows[0].quantity;
      reserved.add(transactionId);
    }
  };
  const workflow = new PurchaseWorkflow({
    store, settlementStore,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) },
    randomId: () => "tx-four"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  await workflow.updateRow(workflow.draft.rows[0].rowId, { quantity: 4 });
  await workflow.purchase();
  assert.equal(settlement.stockAvailableUnits["Item.rope"], 1);
  const second = new PurchaseWorkflow({
    store, settlementStore,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) },
    randomId: () => "tx-one"
  });
  second.selectActor({ ...actor, id: "actor-b", uuid: "Actor.actor-b" });
  await second.addItem(itemFixture());
  await second.purchase();
  assert.equal(settlement.stockAvailableUnits["Item.rope"], 0);
});

test("stock check of a six-copy stack stops after fifth failure and leaves quantity unchanged", async () => {
  const actor = actorFixture();
  const row = { sourceUuid: "Item.rope", quantity: 6 };
  const requestIds = [];
  const settlement = { stockAvailableUnits: { "Item.rope": 0 } };
  const settlementStore = {
    load: () => settlement,
    async rollStock({ requestId }) {
      requestIds.push(requestId);
      settlement.stockAvailableUnits["Item.rope"] += 1;
      return { isFailure: requestIds.length === 5 };
    }
  };
  const result = await rollBasketStockQuantity({ settlementStore, actor, row, requestId: "stack" });
  assert.deepEqual(requestIds, ["stack:0", "stack:1", "stack:2", "stack:3", "stack:4"]);
  assert.deepEqual(result, { requested: 6, checked: 5, stopped: true, available: 5 });
  assert.equal(row.quantity, 6);
});

test("local basket and stock stores share five checked copies across two Actors", async () => {
  const gm = { id: "gm", isGM: true, active: true };
  const originalGame = globalThis.game;
  globalThis.game = { user: gm };
  try {
    const actors = [actorFixture(), { ...actorFixture(), id: "actor-b", uuid: "Actor.actor-b", name: "Боб" }];
    for (const actor of actors) {
      actor.documentName = "Actor";
      actor.flags = {};
      actor.update = async ({ flags }) => { actor.flags = { ...actor.flags, ...flags }; };
    }
    const item = itemFixture();
    item.system.rarity = "common";
    const docs = new Map([...actors.map(actor => [actor.uuid, actor]), [item.uuid, item]]);
    let state = {
      ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
      urbanization: 9, baseDie: "d12", currentDie: "d12"
    };
    const totals = [8, 8, 8, 8, 1];
    class MockRoll {
      async evaluate() { this.total = totals.shift(); return this; }
      async toMessage() {}
    }
    const settlementStore = new PurchaseSettlementStore({
      settings: {
        get: () => structuredClone(state),
        set: async (_scope, _key, value) => { state = structuredClone(value); }
      },
      currentUserProvider: () => gm,
      activeGMProvider: () => gm,
      calendarProvider: () => ({ month: 3, year: 1200 }),
      fromUuid: uuid => docs.get(uuid),
      RollClass: MockRoll,
      ChatMessageClass: { getSpeaker: () => ({}) }
    });
    const draftStore = new PurchaseDraftStore({ delayMs: 0 });
    const mainApi = { purchaseItemBasket: async () => ({ status: "committed" }) };
    const first = new PurchaseWorkflow({ store: draftStore, settlementStore, mainApi, randomId: () => "local-four" });
    first.selectActor(actors[0]);
    await first.addItem(item);
    await first.updateRow(first.draft.rows[0].rowId, { quantity: 6 });
    const result = await rollBasketStockQuantity({
      settlementStore, actor: actors[0], row: first.draft.rows[0], requestId: "local-stack"
    });
    assert.equal(result.checked, 5);
    assert.equal(result.available, 5);
    await assert.rejects(first.purchase(), /доступно только 5/u);
    await first.updateRow(first.draft.rows[0].rowId, { quantity: 4 });
    await first.purchase();
    assert.equal(settlementStore.load().stockAvailableUnits[item.uuid], 1);
    const second = new PurchaseWorkflow({ store: draftStore, settlementStore, mainApi, randomId: () => "local-one" });
    second.selectActor(actors[1]);
    await second.addItem(item);
    await second.purchase();
    assert.equal(settlementStore.load().stockAvailableUnits[item.uuid], 0);
  }
  finally { globalThis.game = originalGame; }
});

test("retry after Main timeout reuses one stock reservation", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const settlement = { exhaustedItems: ["Item.rope"], stockAvailableUnits: { "Item.rope": 1 } };
  const reserved = new Set();
  let calls = 0;
  const workflow = new PurchaseWorkflow({
    store,
    settlementStore: {
      load: () => settlement,
      async reservePurchase({ transactionId }) {
        if (!reserved.has(transactionId)) {
          reserved.add(transactionId);
          settlement.stockAvailableUnits["Item.rope"] -= 1;
        }
      }
    },
    mainApi: { async purchaseItemBasket() {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error("timeout"), { code: "timeout" });
      return { status: "committed" };
    } },
    randomId: () => "tx-retry-stock"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  await assert.rejects(workflow.purchase(), /timeout/u);
  await workflow.purchase();
  assert.equal(settlement.stockAvailableUnits["Item.rope"], 0);
  assert.equal(reserved.size, 1);
});

test("compensated Main purchase returns its shared copy and clears pending identity", async () => {
  const actor = actorFixture();
  const settlement = { exhaustedItems: ["Item.rope"], stockAvailableUnits: { "Item.rope": 1 } };
  let releases = 0;
  const workflow = new PurchaseWorkflow({
    store: new ImmediateStore(),
    settlementStore: {
      load: () => settlement,
      async reservePurchase() { settlement.stockAvailableUnits["Item.rope"] -= 1; },
      async releasePurchase() { releases += 1; settlement.stockAvailableUnits["Item.rope"] += 1; }
    },
    mainApi: { purchaseItemBasket: async () => {
      throw Object.assign(new Error("compensated"), { code: "transaction-compensated" });
    } },
    randomId: () => "tx-compensated-stock"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  await assert.rejects(workflow.purchase(), /compensated/u);
  assert.equal(releases, 1);
  assert.equal(settlement.stockAvailableUnits["Item.rope"], 1);
  assert.equal(workflow.draft.pendingPurchase, null);
});

test("an unresolved stock reservation cannot be discarded with an uncertain Main outcome", async () => {
  const actor = actorFixture();
  const workflow = new PurchaseWorkflow({
    store: new ImmediateStore(),
    settlementStore: {
      load: () => ({ exhaustedItems: ["Item.rope"], stockAvailableUnits: { "Item.rope": 1 } }),
      async reservePurchase() {},
      async releasePurchase() { throw new Error("Исход закупки ещё не подтверждён журналом"); }
    },
    mainApi: { purchaseItemBasket: async () => {
      throw Object.assign(new Error("timeout"), { code: "timeout" });
    } },
    randomId: () => "tx-uncertain-stock"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  await assert.rejects(workflow.purchase(), /timeout/u);
  await assert.rejects(workflow.resetPendingPurchase(), /не подтверждён/u);
  await assert.rejects(workflow.clearItems({ force: true }), /не подтверждён/u);
  assert.equal(workflow.draft.rows.length, 1);
  assert.equal(workflow.draft.pendingPurchase.transactionId, "purchase_basket_tx-uncertain-stock");
});

test("committed basket completes without a second reserve accounting request", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const transactions = [];
  let accountingAttempts = 0;
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async payload => {
      transactions.push(payload.transactionId);
      return { status: "committed" };
    } },
    settlementStore: {
      load: () => ({ exhaustedItems: [] }),
      async recordPurchase() {
        accountingAttempts += 1;
        throw new Error("A purchase must not accrue stock penalty again");
      }
    },
    randomId: () => "tx-accounting"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  await workflow.purchase();
  assert.deepEqual(transactions, ["purchase_basket_tx-accounting"]);
  assert.equal(accountingAttempts, 0);
  assert.equal(workflow.draft.pendingPurchase, null);
  assert.deepEqual(workflow.draft.rows, []);
});

test("timeout freezes the draft and retry reuses the same transaction id", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const calls = [];
  let attempt = 0;
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async payload => {
      calls.push(payload.transactionId);
      attempt += 1;
      if (attempt === 1) throw Object.assign(new Error("timeout"), { code: "timeout" });
      return { status: "committed" };
    } },
    randomId: () => "tx-retry"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  await assert.rejects(workflow.purchase(), /timeout/u);
  assert.equal(workflow.draft.pendingPurchase.transactionId, "purchase_basket_tx-retry");
  assert.equal(workflow.editable, false);
  await workflow.purchase();

  assert.deepEqual(calls, ["purchase_basket_tx-retry", "purchase_basket_tx-retry"]);
  assert.deepEqual(workflow.draft.rows, []);
});

test("terminal compensation clears pending identity but keeps rows editable", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async () => { throw Object.assign(new Error("compensated"), { code: "transaction-compensated" }); } },
    randomId: () => "tx-compensated"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  await assert.rejects(workflow.purchase(), /compensated/u);

  assert.equal(workflow.draft.pendingPurchase, null);
  assert.equal(workflow.draft.rows.length, 1);
  assert.equal(workflow.editable, true);
});

test("rapid row edits are coalesced from optimistic local state", async () => {
  const actor = actorFixture();
  const pending = [];
  const store = new ImmediateStore();
  store.queueSave = (_actor, draft) => new Promise(resolve => pending.push({ draft: structuredClone(draft), resolve }));
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) },
    randomId: () => "tx"
  });
  workflow.selectActor(actor);
  const add = workflow.addItem(itemFixture());
  pending[0].resolve({ ...pending[0].draft, revision: 1 });
  await add;

  const rowId = workflow.draft.rows[0].rowId;
  const quantity = workflow.updateRow(rowId, { quantity: 3 });
  const price = workflow.updateRow(rowId, { unitPrice: { value: 1.5, denomination: "gp" } });
  assert.equal(pending[2].draft.rows[0].quantity, 3);
  assert.equal(pending[2].draft.rows[0].unitPrice.value, 1.5);
  const saved = { ...pending[2].draft, revision: 2 };
  pending[1].resolve(saved);
  pending[2].resolve(saved);
  await Promise.all([quantity, price]);

  assert.equal(workflow.draft.rows[0].quantity, 3);
  assert.equal(workflow.draft.rows[0].unitPrice.value, 1.5);
});

test("insufficient funds rejects new purchase before persisting pending state", async () => {
  const actor = actorFixture();
  actor.system.currency = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 10 };
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) },
    randomId: () => "tx-poor"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  await assert.rejects(workflow.purchase(), /Недостаточно средств/u);
  assert.equal(workflow.draft.pendingPurchase, null);
  assert.equal(workflow.editable, true);
});

test("resetPendingPurchase clears in-flight state and unfreezes the draft", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async () => { throw Object.assign(new Error("timeout"), { code: "timeout" }); } },
    randomId: () => "tx-stuck"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  await assert.rejects(workflow.purchase(), /timeout/u);
  assert.equal(workflow.draft.pendingPurchase.transactionId, "purchase_basket_tx-stuck");
  assert.equal(workflow.editable, false);

  await workflow.resetPendingPurchase();
  assert.equal(workflow.draft.pendingPurchase, null);
  assert.equal(workflow.editable, true);
  assert.equal(workflow.draft.rows.length, 1);
});

test("clearItems with force clears rows and resets pendingPurchase", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({
    store,
    mainApi: { purchaseItemBasket: async () => { throw Object.assign(new Error("timeout"), { code: "timeout" }); } },
    randomId: () => "tx-clear"
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());

  await assert.rejects(workflow.purchase(), /timeout/u);
  assert.equal(workflow.editable, false);

  await workflow.clearItems({ force: true });
  assert.equal(workflow.draft.pendingPurchase, null);
  assert.equal(workflow.draft.rows.length, 0);
  assert.equal(workflow.editable, true);
});

test("pending retry button is not disabled by insufficient funds and reset button is rendered", async () => {
  const actor = actorFixture();
  actor.system.currency = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 };
  const store = new ImmediateStore();
  store.drafts.set(actor.id, {
    version: 1,
    revision: 1,
    rows: [{
      rowId: "row-1",
      sourceUuid: "Item.rope",
      name: "Верёвка",
      img: "rope.webp",
      quantity: 1,
      unitPrice: { value: 2, denomination: "gp" }
    }],
    pendingPurchase: { transactionId: "purchase_basket_tx-pending", fingerprint: "fp" }
  });
  const app = new RebreyaPurchaseApplication({ store, mainApi: { purchaseItemBasket: async () => ({}) } });
  app.workflow.selectActor(actor);

  const root = { className: "", innerHTML: "", addEventListener() {} };
  const originalDocument = globalThis.document;
  const originalGame = globalThis.game;
  globalThis.document = { createElement: () => root };
  globalThis.game = { actors: { contents: [actor] }, user: { isGM: false } };
  try {
    await app._renderHTML();
  }
  finally {
    globalThis.document = originalDocument;
    globalThis.game = originalGame;
  }

  assert.match(root.innerHTML, /data-action="reset-pending"/u);
  assert.match(root.innerHTML, /Сбросить ожидание/u);
  assert.match(root.innerHTML, /data-action="purchase"[^>]*>\s*<i class="fa-solid fa-coins"><\/i>\s*Повторить покупку/u);
  assert.doesNotMatch(root.innerHTML, /data-action="purchase"\s+disabled/u);
  assert.doesNotMatch(root.innerHTML, /data-action="clear-items"\s+disabled/u);
});

test("GM can adjust the visible reserve die while a player sees its read-only value", async () => {
  const actor = actorFixture();
  const settlement = {
    cityName: "Квадрант", urbanization: 4, currentDie: "d5", currentPenalty: 0, exhaustedItems: []
  };
  const settlementStore = {
    load: () => settlement,
    getCalendar: () => ({ day: 15, monthName: "Маафир", year: 1200 }),
    listCities: () => [],
    subscribe: () => () => {}
  };
  const app = new RebreyaPurchaseApplication({
    store: new ImmediateStore(), settlementStore,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) }
  });
  app.workflow.selectActor(actor);
  const root = { className: "", innerHTML: "", addEventListener() {} };
  const originalDocument = globalThis.document;
  const originalGame = globalThis.game;
  globalThis.document = { createElement: () => root };
  try {
    globalThis.game = { actors: { contents: [actor] }, user: { isGM: true } };
    await app._renderHTML();
    assert.match(root.innerHTML, /data-action="change-current-die"/u);
    assert.match(root.innerHTML, /<option value="d20"/u);
    globalThis.game = { actors: { contents: [actor] }, user: { isGM: false } };
    await app._renderHTML();
    assert.doesNotMatch(root.innerHTML, /data-action="change-current-die"/u);
    assert.match(root.innerHTML, /15 Маафир 1200/u);
  }
  finally {
    globalThis.document = originalDocument;
    globalThis.game = originalGame;
  }
});

test("checkout joins the in-flight quantity save and preserves later input across the Actor update hook", async () => {
  const actor = actorFixture();
  actor.flags = {};
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let pause = false;
  const timers = [], commands = [];
  const store = new PurchaseDraftStore({ schedule: fn => { timers.push(fn); return fn; }, cancel() {} });
  const app = new RebreyaPurchaseApplication({ store, settlementStore: { subscribe() {} },
    mainApi: { purchaseItemBasket: async payload => { commands.push(payload); return { status: "committed" }; } }
  });
  app.render = () => {};
  actor.update = async ({ flags }) => {
    if (pause) await held;
    actor.flags = flags;
    app.refreshActor(actor);
  };
  const flow = app.workflow;
  flow.selectActor(actor);
  const adding = flow.addItem(itemFixture());
  timers.shift()();
  await adding;
  const rowId = flow.draft.rows[0].rowId;
  pause = true;
  const quantity = flow.updateRow(rowId, { quantity: 2 });
  timers.shift()();
  const more = flow.updateRow(rowId, { quantity: 3 });
  release();
  await quantity;
  const visible = flow.draft.rows[0].quantity;
  const bought = flow.purchase();
  await Promise.all([more, bought]);
  assert.equal(visible, 3);
  assert.equal(commands[0].rows[0].quantity, 3);
  assert.equal(flow.draft.rows.length, 0);
});

test("a price roll cannot update a different Actor selected during a slow roll", async () => {
  const store = new ImmediateStore();
  const actor = actorFixture();
  const other = { ...actor, id: "actor-b", uuid: "Actor.actor-b" };
  let finish, started;
  const ready = new Promise(resolve => { started = resolve; });
  const workflow = new PurchaseWorkflow({
    store, mainApi: { purchaseItemBasket: assert.fail },
    rollPriceFormula: () => { started(); return new Promise(resolve => { finish = resolve; }); },
    postPriceRoll: assert.fail
  });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  const draft = workflow.draft;
  draft.rows[0].priceFormula = { formula: "1d6", denomination: "gp", rolled: false };
  for (const target of [actor, other]) store.drafts.set(target.id, structuredClone(draft));
  workflow.selectActor(actor);
  const roll = workflow.rollPrice(draft.rows[0].rowId);
  await ready;
  workflow.selectActor(other);
  finish({ total: 4 });
  await assert.rejects(roll, { code: "draft-conflict" });
  assert.equal(store.writes.length, 1);
});

test("unlinked tokens, compendium Actors and stale UUIDs cannot replace the payer", async () => {
  const actor = actorFixture();
  const store = new ImmediateStore();
  const workflow = new PurchaseWorkflow({ store, mainApi: { purchaseItemBasket: assert.fail } });
  workflow.selectActor(actor);
  await workflow.addItem(itemFixture());
  const original = workflow.draft;
  for (const other of [
    { ...actor, isToken: true },
    { ...actor, uuid: "Scene.s.Token.t.Actor.actor-a" },
    { ...actor, uuid: "Compendium.world.a.Actor.actor-a" }
  ]) {
    await assert.rejects(resolvePurchaseTokenDrop({ type: "Token", id: "t" }, {
      fromUuid: async () => null, canvas: { tokens: new Map([["t", { actor: other }]]) }
    }), /связанн|миров|мира/u);
    assert.throws(() => workflow.selectActor(other), /связанн|миров|мира/u);
    assert.equal(workflow.refreshActor(other), false);
  }
  await assert.rejects(resolvePurchaseTokenDrop({ type: "Actor", uuid: "Scene.s.Token.t.Actor.actor-a", id: actor.id }, {
    fromUuid: async () => null, game: { actors: new Map([[actor.id, actor]]) }
  }));
  assert.equal(workflow.actor, actor);
  assert.deepEqual(workflow.draft, original);
  actor.isToken = true;
  await assert.rejects(workflow.purchase(), /связанн|миров|мира/u);
  assert.equal(store.writes.length, 1);
});

test("a second click or a second window cannot enter checkout during a slow write", async () => {
  const store = new ImmediateStore();
  const actor = actorFixture();
  const calls = [];
  const mainApi = { async purchaseItemBasket(payload) { calls.push(payload); return { status: "committed" }; } };
  const first = new PurchaseWorkflow({ store, mainApi });
  first.selectActor(actor);
  await first.addItem(itemFixture());
  const second = new PurchaseWorkflow({ store, mainApi });
  second.selectActor({ ...actor });
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const save = store.save.bind(store);
  store.save = async (...args) => { await barrier; return save(...args); };
  const checkout = first.purchase();
  const attempts = [first.purchase(), second.purchase(), first.clearItems({ force: true }),
    second.updateRow(second.draft.rows[0].rowId, { quantity: 3 })];
  const settled = Promise.allSettled(attempts);
  const editable = first.editable;
  release();
  await checkout;
  assert.equal(editable, false);
  for (const outcome of await settled) assert.equal(outcome.reason?.code, "purchase-busy");
  assert.equal(calls.length, 1);
  assert.equal(store.writes.length, 3);
  assert.equal(first.editable, true);
});

test("independent clients use one Main identity per saved basket and a fresh identity after editing", async () => {
  const actor = actorFixture();
  const source = new ImmediateStore();
  const api = { async purchaseItemBasket(payload) { return { ...payload, status: "committed" }; } };
  const first = new PurchaseWorkflow({ store: source, mainApi: api });
  first.selectActor(actor);
  await first.addItem(itemFixture());
  const draft = { ...first.draft, updatedAt: 1725123456789 };
  async function checkout(randomId, revision) {
    const store = new ImmediateStore();
    store.drafts.set(actor.id, { ...draft, revision });
    const workflow = new PurchaseWorkflow({ store, mainApi: api, randomId: () => randomId });
    workflow.selectActor(actor);
    return (await workflow.purchase()).transactionId;
  }
  const id = await checkout("client-a", 3);
  assert.equal(id, await checkout("client-b", 3));
  assert.notEqual(id, await checkout("client-a", 4));
});

test("exhausted Item row visibly blocks stock roll and a new purchase", async () => {
  const actor = actorFixture();
  const settlementStore = {
    load: () => ({ cityName: "Квадрант", urbanization: 4, currentDie: "d4", currentPenalty: 0, exhaustedItems: ["Item.rope"] }),
    getCalendar: () => null,
    listCities: () => [],
    subscribe: () => () => {}
  };
  const app = new RebreyaPurchaseApplication({
    store: new ImmediateStore(), settlementStore,
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) }
  });
  app.workflow.selectActor(actor);
  await app.workflow.addItem(itemFixture());
  const root = { className: "", innerHTML: "", addEventListener() {} };
  const originalDocument = globalThis.document;
  const originalGame = globalThis.game;
  globalThis.document = { createElement: () => root };
  globalThis.game = { actors: { contents: [actor] }, user: { isGM: false } };
  try { await app._renderHTML(); }
  finally {
    globalThis.document = originalDocument;
    globalThis.game = originalGame;
  }
  assert.match(root.innerHTML, /Осталось 0 экз/u);
  assert.match(root.innerHTML, /data-action="roll-stock"[^>]*disabled/u);
  assert.match(root.innerHTML, /data-action="purchase"[^>]*disabled/u);
});

test("depleted Item with five checked copies permits four but flags a six-copy basket", async () => {
  const actor = actorFixture();
  actor.system.currency.gp = 100;
  const state = {
    cityName: "Квадрант", urbanization: 9, currentDie: "d8", currentPenalty: 0,
    exhaustedItems: ["Item.rope"], stockAvailableUnits: { "Item.rope": 5 }
  };
  const app = new RebreyaPurchaseApplication({
    store: new ImmediateStore(),
    settlementStore: { load: () => state, getCalendar: () => null, listCities: () => [], subscribe: () => () => {} },
    mainApi: { purchaseItemBasket: async () => ({ status: "committed" }) }
  });
  app.workflow.selectActor(actor);
  await app.workflow.addItem(itemFixture());
  const rowId = app.workflow.draft.rows[0].rowId;
  const root = { className: "", innerHTML: "", addEventListener() {} };
  const originalDocument = globalThis.document;
  const originalGame = globalThis.game;
  globalThis.document = { createElement: () => root };
  globalThis.game = { actors: { contents: [actor] }, user: { isGM: false } };
  try {
    await app.workflow.updateRow(rowId, { quantity: 6 });
    await app._renderHTML();
    assert.match(root.innerHTML, /Уменьшите количество до 5/u);
    assert.match(root.innerHTML, /data-action="purchase"[^>]*disabled/u);
    await app.workflow.updateRow(rowId, { quantity: 4 });
    await app._renderHTML();
    assert.match(root.innerHTML, /Осталось 5 экз/u);
    assert.doesNotMatch(root.innerHTML, /data-action="purchase"[^>]*disabled/u);
    assert.match(root.innerHTML, /data-action="roll-stock"[^>]*disabled/u);
  }
  finally {
    globalThis.document = originalDocument;
    globalThis.game = originalGame;
  }
});

test("an open clear confirmation authorizes only the same Actor, revision, contents and pending purchase",async()=>{
  for (const change of ["actor","revision","quantity","pending"]) {
    const actor=actorFixture(),store=new ImmediateStore();
    const workflow=new PurchaseWorkflow({store,mainApi:{purchaseItemBasket:async()=>assert.fail()}});
    workflow.selectActor(actor);
    await workflow.addItem(itemFixture());
    const before=store.writes.length;
    await assert.rejects(clearPurchaseItemsWithConfirmation(workflow,{confirm:async()=>{
      const next=workflow.draft;
      const target=change==="actor"?{...actor,id:"actor-b",uuid:"Actor.actor-b"}:actor;
      if(change==="revision")next.revision++;
      if(change==="quantity")next.rows[0].quantity++;
      if(change==="pending")next.pendingPurchase={transactionId:"new-purchase"};
      store.drafts.set(target.id,next);
      workflow.selectActor(target);
      return true;
    }}),{name:"PurchaseDraftConflictError"},change);
    assert.equal(workflow.draft.rows.length,1);
    assert.equal(store.writes.length,before);
  }
});
