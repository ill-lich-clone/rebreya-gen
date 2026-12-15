import test from "node:test";
import assert from "node:assert/strict";
import { FoundryActorAdapter } from "../scripts/foundry-actor-adapter.mjs";
import { PurchaseDraftStore } from "../scripts/purchase/purchase-draft-store.mjs";
import { basketFingerprint } from "../scripts/purchase/purchase-core.mjs";

test("prepared initiative total wins, including zero and negative; legacy mod and Dex remain available", () => {
  for (const [init, expected] of [[{ mod: 2, total: 7 }, 7], [{ mod: 2, total: 0 }, 0],
    [{ mod: 2, total: -1 }, -1], [{ mod: 2, total: null }, 2], [{ mod: 2 }, 2], [{}, 3]]) {
    const result = FoundryActorAdapter.fromActor({ id: "hero", type: "character", items: [], effects: [],
      system: { attributes: { init, hp: { value: 21, max: 37 }, ac: { value: 16 } },
        abilities: { dex: { mod: 3, save: { value: 5 } } } } });
    assert.equal(result.initiativeBonus, expected);
    assert.equal(result.saveBonuses.dex, 5);
  }
});

test("roll table text prefers modern fields without invoking deprecated accessors", async () => {
  globalThis.foundry = { applications: { api: { ApplicationV2: class {} } } };
  globalThis.Hooks = { on() {}, once() {} };
  globalThis.game = { user: { isGM: true } };
  const { rollTableByUuid } = await import("../scripts/rebreya-gen.mjs");
  for (const [row, expected] of [
    [{ type: "text", description: "Слух", getChatText() { assert.fail("deprecated"); }, get text() { assert.fail("legacy text"); } }, "Слух"],
    [{ type: "text", description: "", name: "Только имя" }, "Только имя"],
    [{ type: "document", documentUuid: "Item.one", name: "Амулет", description: "Описание" }, "@UUID[Item.one]{Амулет}"],
    [{ description: "", text: "Слух" }, "Слух"],
    [{ description: "", _source: { text: "Слух" }, get text() { assert.fail("legacy shim"); } }, "Слух"],
    [{ text: "Старое поле" }, "Старое поле"], [{ getChatText: () => "Старый метод" }, "Старый метод"]
  ]) {
    globalThis.fromUuid = async () => ({ uuid: "RollTable.t", documentName: "RollTable", name: "Table",
      draw(options) { assert.deepEqual(options, { displayChat: false, recursive: true }); return { results: [row] }; } });
    assert.equal((await rollTableByUuid("RollTable.t")).text, expected);
  }
});

test("Foundry 14 draft deletion uses the native deletion operator and still checks the revision", async () => {
  const op = globalThis._del = {};
  let actual;
  const actor = { id: "hero", isOwner: true, update: data => { actual = data; } };
  const store = new PurchaseDraftStore();
  const fingerprint = basketFingerprint({actorId: actor.id, rows: []});
  await assert.rejects(store.clear(actor, { expectedRevision: 1, fingerprint }));
  await store.clear(actor, { expectedRevision: 0, fingerprint });
  assert.equal(actual.flags?.["rebreya-gen"]?.purchaseDraft, op);
});
