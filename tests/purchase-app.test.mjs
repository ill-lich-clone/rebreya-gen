import assert from "node:assert/strict";
import test from "node:test";

globalThis.foundry = {
  applications: { api: { ApplicationV2: class {} } },
  utils: { randomID: () => "generated-id" }
};

const purchaseApp = await import(`../scripts/purchase/purchase-app.mjs?test=${Date.now()}`);
const {
  clearPurchaseItemsWithConfirmation,
  PurchaseWorkflow,
  RebreyaPurchaseApplication,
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

test("drop resolution supports compendium Items and unlinked scene Token ids", async () => {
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
