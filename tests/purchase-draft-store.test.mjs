import assert from "node:assert/strict";
import test from "node:test";

import { PurchaseDraftConflictError, PurchaseDraftStore } from "../scripts/purchase/purchase-draft-store.mjs";

function actorFixture({ id = "actor-a", owner = true, draft = null } = {}) {
  const writes = [];
  return {
    id,
    name: id,
    type: "character",
    img: `${id}.webp`,
    flags: { "rebreya-gen": draft ? { purchaseDraft: structuredClone(draft) } : {} },
    isOwner: owner,
    getFlag() {
      throw new Error('Flag scope "rebreya-gen" is not valid or not currently active');
    },
    setFlag() {
      throw new Error('Flag scope "rebreya-gen" is not valid or not currently active');
    },
    unsetFlag() {
      throw new Error('Flag scope "rebreya-gen" is not valid or not currently active');
    },
    async update(changes) {
      const value = changes?.flags?.["rebreya-gen"]?.purchaseDraft;
      if (value !== undefined) {
        this.flags["rebreya-gen"].purchaseDraft = structuredClone(value);
        writes.push(structuredClone(value));
      }
      if (Object.hasOwn(changes ?? {}, "flags.rebreya-gen.-=purchaseDraft")) {
        delete this.flags["rebreya-gen"].purchaseDraft;
        writes.push(null);
      }
    },
    writes
  };
}

test("store bypasses Foundry flag-scope helpers for a runtime-loaded module", async () => {
  const draft = { version: 1, revision: 2, rows: [], pendingPurchase: null };
  const actor = actorFixture({ draft });
  const store = new PurchaseDraftStore({ userProvider: () => ({ id: "gm", isGM: true }) });

  assert.equal(store.load(actor).revision, 2);
  const saved = await store.save(actor, draft, { expectedRevision: 2 });

  assert.equal(saved.revision, 3);
  assert.deepEqual(store.load(actor), saved);
});

test("store saves one revisioned shared draft on the Actor", async () => {
  const actor = actorFixture();
  const store = new PurchaseDraftStore();

  const saved = await store.save(actor, {
    version: 1,
    revision: 0,
    rows: [{
      rowId: "row-a",
      sourceUuid: "Item.rope",
      name: "Верёвка",
      img: "rope.webp",
      quantity: 1,
      unitPrice: { value: 2, denomination: "gp" }
    }],
    pendingPurchase: null
  }, { expectedRevision: 0 });

  assert.equal(saved.revision, 1);
  assert.equal(actor.writes.length, 1);
  assert.deepEqual(store.load(actor), saved);
});

test("store rejects stale revisions and non-owned player writes", async () => {
  const actor = actorFixture({ draft: { version: 1, revision: 2, rows: [], pendingPurchase: null } });
  const store = new PurchaseDraftStore({ userProvider: () => ({ isGM: false }) });

  await assert.rejects(
    store.save(actor, { version: 1, revision: 1, rows: [], pendingPurchase: null }, { expectedRevision: 1 }),
    PurchaseDraftConflictError
  );

  const notOwned = actorFixture({ owner: false });
  await assert.rejects(store.save(notOwned, store.load(notOwned), { expectedRevision: 0 }), /нет прав/u);
});

test("GM can list every non-empty character draft while player sees only owned actors", () => {
  const filled = { version: 1, revision: 1, rows: [{ rowId: "row", sourceUuid: "Item.x", name: "X", img: "", quantity: 1, unitPrice: { value: 0, denomination: "gp" } }], pendingPurchase: null };
  const owned = actorFixture({ id: "owned", draft: filled });
  const foreign = actorFixture({ id: "foreign", owner: false, draft: filled });
  const empty = actorFixture({ id: "empty" });
  const actors = [owned, foreign, empty];

  assert.deepEqual(
    new PurchaseDraftStore({ userProvider: () => ({ isGM: false }) }).listAvailableActors(actors).map(actor => actor.id),
    ["empty", "owned"]
  );
  assert.deepEqual(
    new PurchaseDraftStore({ userProvider: () => ({ isGM: true }) }).listAvailableActors(actors, { nonEmptyOnly: true }).map(actor => actor.id),
    ["foreign", "owned"]
  );
});

test("debounced writes flush on demand and coalesce the latest draft", async () => {
  const actor = actorFixture();
  const timers = [];
  const store = new PurchaseDraftStore({
    schedule: callback => { timers.push(callback); return callback; },
    cancel: () => undefined
  });

  const first = store.queueSave(actor, { version: 1, revision: 0, rows: [], pendingPurchase: null }, { expectedRevision: 0 });
  const second = store.queueSave(actor, { version: 1, revision: 0, rows: [], pendingPurchase: { transactionId: "tx", fingerprint: "fp" } }, { expectedRevision: 0 });
  const flushed = await store.flush(actor.id);

  assert.equal((await first).revision, 1);
  assert.equal((await second).revision, 1);
  assert.equal(flushed.pendingPurchase.transactionId, "tx");
  assert.equal(actor.writes.length, 1);
});

test("clear removes only the exact revision and basket fingerprint", async () => {
  const draft = { version: 1, revision: 4, rows: [{ rowId: "row", sourceUuid: "Item.x", name: "X", img: "", quantity: 1, unitPrice: { value: 1, denomination: "gp" } }], pendingPurchase: null };
  const actor = actorFixture({ draft });
  const store = new PurchaseDraftStore({ userProvider: () => ({ id: "gm", isGM: true }) });
  const fingerprint = JSON.stringify(["actor-a", [{ rowId: "row", sourceUuid: "Item.x", quantity: 1, unitPrice: { value: 1, denomination: "gp" } }]]);

  await assert.rejects(store.clear(actor, { expectedRevision: 3, fingerprint }), PurchaseDraftConflictError);
  await assert.rejects(store.clear(actor, { expectedRevision: 4, fingerprint: "other" }), PurchaseDraftConflictError);
  await store.clear(actor, { expectedRevision: 4, fingerprint });

  assert.equal(actor.writes.at(-1), null);
  assert.equal(store.load(actor).rows.length, 0);
});

test("flush waits for a save already started by the timer and chains a later edit", async () => {
  const actor = actorFixture();
  const timers = [];
  const store = new PurchaseDraftStore({ schedule: callback => { timers.push(callback); return callback; }, cancel() {} });
  const original = actor.update.bind(actor);
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  actor.update = async changes => { await barrier; return original(changes); };
  const row = { rowId: "item", sourceUuid: "Item.x", name: "X", img: "", quantity: 2, unitPrice: { value: 1, denomination: "gp" } };
  const edit = store.queueSave(actor, { rows: [row] }, { expectedRevision: 0 });
  timers.shift()();
  const flushing = store.flush(actor.id);
  const later = store.queueSave(actor, { rows: [{ ...row, quantity: 4 }] }, { expectedRevision: 0 });
  const latest = store.flush(actor.id);
  release();
  const [first, current, final, saved] = await Promise.all([edit, flushing, later, latest]);
  assert.equal(current?.revision, first.revision);
  assert.equal(saved.revision, 2);
  assert.equal(final.rows[0].quantity, 4);
  assert.equal(store.load(actor).rows[0].quantity, 4);
});

test("revision checks protect a document while another store awaits actor.update", async () => {
  const actor = actorFixture();
  const first = new PurchaseDraftStore();
  const second = new PurchaseDraftStore();
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const original = actor.update.bind(actor);
  actor.update = async changes => { await barrier; return original(changes); };
  const left = first.save(actor, { rows: [] }, { expectedRevision: 0 });
  const right = second.save(actor, { rows: [] }, { expectedRevision: 0 });
  release();
  await left;
  await assert.rejects(right, PurchaseDraftConflictError);
  assert.equal(actor.writes.length, 1);
});
