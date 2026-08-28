import assert from "node:assert/strict";
import test from "node:test";

import * as purchaseCore from "../scripts/purchase/purchase-core.mjs";

import {
  actorCurrencyToCopper,
  addPurchaseItem,
  basketFingerprint,
  buildPurchasePayload,
  calculateDraftTotalCopper,
  listNonEmptyDraftActors,
  normalizePurchaseDraft,
  priceToCopper,
  updatePurchaseRow
} from "../scripts/purchase/purchase-core.mjs";

const rope = {
  uuid: "Item.rope",
  documentName: "Item",
  name: "Верёвка",
  img: "rope.webp",
  system: { price: { value: 2, denomination: "gp" } }
};

test("gold display adapter converts exact copper totals into readable Russian gold", () => {
  assert.equal(typeof purchaseCore.formatCopperAsGold, "function");
  assert.equal(purchaseCore.formatCopperAsGold(163000).replaceAll("\u00a0", " "), "1 630 зм");
  assert.equal(purchaseCore.formatCopperAsGold(37080).replaceAll("\u00a0", " "), "370,8 зм");
  assert.equal(purchaseCore.formatCopperAsGold(0), "0 зм");
});

test("draft actor listing reads raw flags when Foundry rejects the module flag scope", () => {
  const draft = { version: 1, revision: 1, rows: [{ rowId: "row", sourceUuid: "Item.rope", name: "Верёвка", img: "", quantity: 1, unitPrice: { value: 2, denomination: "gp" } }], pendingPurchase: null };
  const actor = {
    id: "actor-a",
    name: "Герой",
    type: "character",
    isOwner: true,
    flags: { "rebreya-gen": { purchaseDraft: draft } },
    getFlag() { throw new Error('Flag scope "rebreya-gen" is not valid or not currently active'); }
  };

  assert.deepEqual(listNonEmptyDraftActors([actor], { isGM: false }), [actor]);
});

test("normalizes an empty actor draft and rejects malformed persisted rows", () => {
  const draft = normalizePurchaseDraft({
    revision: 3,
    rows: [{ sourceUuid: "", quantity: 0 }],
    pendingPurchase: { transactionId: "" }
  });

  assert.deepEqual(draft, { version: 1, revision: 3, updatedAt: 0, updatedBy: "", rows: [], pendingPurchase: null });
});

test("adding a world Item captures display data and dnd5e base price without mutating source", () => {
  const sourceBefore = structuredClone(rope);
  const draft = addPurchaseItem(normalizePurchaseDraft(), rope, { randomId: () => "row-a" });

  assert.deepEqual(draft.rows, [{
    rowId: "row-a",
    sourceUuid: "Item.rope",
    name: "Верёвка",
    img: "rope.webp",
    quantity: 1,
    unitPrice: { value: 2, denomination: "gp" }
  }]);
  assert.deepEqual(rope, sourceBefore);
  assert.equal(addPurchaseItem(draft, rope).rows[0].quantity, 2);
});

test("row edits clamp quantity and accept only prices representable in whole copper", () => {
  const draft = addPurchaseItem(normalizePurchaseDraft(), rope, { randomId: () => "row-a" });
  const changed = updatePurchaseRow(draft, "row-a", {
    quantity: 4,
    unitPrice: { value: 1.5, denomination: "gp" }
  });

  assert.equal(changed.rows[0].quantity, 4);
  assert.deepEqual(changed.rows[0].unitPrice, { value: 1.5, denomination: "gp" });
  assert.equal(calculateDraftTotalCopper(changed), 600);
  assert.throws(
    () => updatePurchaseRow(changed, "row-a", { unitPrice: { value: 0.01, denomination: "ep" } }),
    /медн/u
  );
});

test("currency helpers preserve electrum and canonical fingerprint ignores row order", () => {
  assert.equal(priceToCopper({ value: 0.02, denomination: "ep" }), 1);
  assert.throws(() => priceToCopper({ value: 0.01, denomination: "ep" }), /whole copper/u);
  assert.equal(actorCurrencyToCopper({ pp: 1, gp: 2, ep: 1, sp: 3, cp: 4 }), 1284);
  const rows = [
    { rowId: "b", sourceUuid: "Item.b", quantity: 1, unitPrice: { value: 1, denomination: "gp" } },
    { rowId: "a", sourceUuid: "Item.a", quantity: 2, unitPrice: { value: 5, denomination: "sp" } }
  ];
  assert.equal(
    basketFingerprint({ actorId: "actor-a", rows }),
    basketFingerprint({ actorId: "actor-a", rows: [...rows].reverse() })
  );
});

test("buildPurchasePayload freezes the exact Main command shape", () => {
  const draft = updatePurchaseRow(
    addPurchaseItem(normalizePurchaseDraft(), rope, { randomId: () => "row-a" }),
    "row-a",
    { quantity: 2 }
  );
  const payload = buildPurchasePayload(draft, { actorId: "actor-a", transactionId: "tx-a" });

  assert.deepEqual(payload, {
    transactionId: "tx-a",
    actorId: "actor-a",
    rows: [{
      rowId: "row-a",
      sourceUuid: "Item.rope",
      quantity: 2,
      unitPrice: { value: 2, denomination: "gp" }
    }]
  });
  assert.equal(Object.isFrozen(payload), true);
  assert.equal(Object.isFrozen(payload.rows[0]), true);
});
