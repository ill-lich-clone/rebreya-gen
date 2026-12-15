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

test("rarity survives a persisted purchase draft without entering the Main basket payload", () => {
  const mask = {
    ...rope,
    uuid: "Item.mask",
    name: "Защитная маска",
    system: { ...rope.system, rarity: "rare" }
  };
  const draft = addPurchaseItem(normalizePurchaseDraft(), mask, { randomId: () => "row-mask" });
  const reloaded = normalizePurchaseDraft(draft);
  assert.equal(reloaded.rows[0].rarity, "rare");
  assert.equal(buildPurchasePayload(reloaded, { actorId: "actor-a", transactionId: "tx-a" }).rows[0].rarity, undefined);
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

test("decimal unit prices never default to free and quantity multiplies whole copper",()=>{
  for (const [denomination,value,copper] of [["gp",0.29,29],["gp",0.1,10],["ep",0.58,29],["pp",0.001,1],["sp",1.1,11],["cp",0,0]]) {
    const price={denomination,value};
    const draft=addPurchaseItem({}, {...rope,system:{price}}, {randomId:()=>"decimal"});
    const basket=updatePurchaseRow(draft,"decimal",{quantity:3});
    assert.deepEqual(normalizePurchaseDraft(basket).rows[0].unitPrice,price);
    assert.equal(calculateDraftTotalCopper(basket),3*copper);
    const payload=buildPurchasePayload(basket,{actorId:"hero",transactionId:"purchase"});
    assert.equal(priceToCopper(payload.rows[0].unitPrice),copper);
    assert.equal(basketFingerprint({actorId:"hero",rows:basket.rows}),basketFingerprint(payload));
    assert.equal(payload.rows[0].quantity,3);
  }
});

test("an invalid source price or a total outside the whole-copper range cannot reach settlement",()=>{
  for(const price of [{denomination:"gp",value:0.001},{denomination:"gp",value:0.29001},
      {denomination:"ep",value:0.01},{denomination:"gp",value:-1},{denomination:"gp",value:Number.MAX_SAFE_INTEGER},
      {denomination:"gp",value:""},{denomination:"unknown",value:0}]) {
    assert.throws(()=>addPurchaseItem({}, {...rope,system:{price}}, {randomId:()=>"bad"}),/цен|медн/iu);
  }
  const draft=addPurchaseItem({},rope,{randomId:()=>"rope"});
  assert.throws(()=>updatePurchaseRow(draft,"rope",{quantity:Number.MAX_SAFE_INTEGER}),/вели/iu);
  draft.rows[0].quantity=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>buildPurchasePayload(draft,{actorId:"hero",transactionId:"purchase"}),/вели/iu);
});
