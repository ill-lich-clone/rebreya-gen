import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import * as purchasePanelIntegration from "../scripts/purchase/purchase-panel-integration.mjs";

import {
  isPurchaseDraftActorChange,
  registerPurchasePanelTool,
  resetPurchasePanelRegistrationForTests,
  schedulePurchasePanelRegistration
} from "../scripts/purchase/purchase-panel-integration.mjs";

test("ready registration waits until sibling ready callbacks publish the Main API", () => {
  resetPurchasePanelRegistrationForTests();
  const deferred = [];
  const calls = [];
  let mainApi = null;

  schedulePurchasePanelRegistration({
    defer: callback => deferred.push(callback),
    mainApiProvider: () => mainApi,
    open: () => undefined
  });

  assert.equal(calls.length, 0);
  mainApi = { registerPanelTool: (owner, definition) => calls.push({ owner, definition }) };
  deferred[0]();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].owner, "rebreya-gen");
  assert.equal(calls[0].definition.name, "rebreya-gen-purchase");
});

test("Actor refresh filter accepts only purchase draft updates and deletion", () => {
  assert.equal(isPurchaseDraftActorChange({ flags: { "rebreya-gen": { purchaseDraft: { revision: 2 } } } }), true);
  assert.equal(isPurchaseDraftActorChange({ "flags.rebreya-gen.purchaseDraft": null }), true);
  assert.equal(isPurchaseDraftActorChange({ "flags.rebreya-gen.-=purchaseDraft": null }), true);
  assert.equal(isPurchaseDraftActorChange({ system: { currency: { gp: 2 } } }), false);
  assert.equal(isPurchaseDraftActorChange({ flags: { "rebreya-gen": { other: true } } }), false);
});

test("currency refresh filter accepts nested and flattened dnd5e wallet updates", () => {
  assert.equal(typeof purchasePanelIntegration.isPurchaseCurrencyActorChange, "function");
  assert.equal(purchasePanelIntegration.isPurchaseCurrencyActorChange({ system: { currency: { gp: 2 } } }), true);
  assert.equal(purchasePanelIntegration.isPurchaseCurrencyActorChange({ "system.currency.gp": 2 }), true);
  assert.equal(purchasePanelIntegration.isPurchaseCurrencyActorChange({ "system.currency": { gp: 2 } }), true);
  assert.equal(purchasePanelIntegration.isPurchaseCurrencyActorChange({ system: { attributes: { hp: { value: 10 } } } }), false);
});

test("purchase button registers once through the canonical Rebreya Main panel API", () => {
  resetPurchasePanelRegistrationForTests();
  const calls = [];
  const opened = [];
  const mainApi = {
    registerPanelTool: (owner, definition) => {
      calls.push({ owner, definition });
      return { registered: true };
    }
  };

  assert.equal(registerPurchasePanelTool({ mainApi, open: () => opened.push("open"), userProvider: () => ({ isGM: false }), actorsProvider: () => [{ type: "character", isOwner: true }] }), true);
  assert.equal(registerPurchasePanelTool({ mainApi, open: () => opened.push("again") }), false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].owner, "rebreya-gen");
  assert.deepEqual(
    Object.keys(calls[0].definition).sort(),
    ["icon", "name", "onChange", "order", "title", "visible"].sort()
  );
  assert.equal(calls[0].definition.name, "rebreya-gen-purchase");
  assert.equal(calls[0].definition.visible(), true);
  calls[0].definition.onChange();
  assert.deepEqual(opened, ["open"]);
});

test("every player sees the purchase button even without an owned world character", () => {
  resetPurchasePanelRegistrationForTests();
  let definition;
  registerPurchasePanelTool({
    mainApi: { registerPanelTool: (_owner, value) => { definition = value; } },
    open: () => undefined,
    userProvider: () => ({ isGM: false }),
    actorsProvider: () => [{ type: "character", isOwner: false }]
  });
  assert.equal(definition.visible(), true);

  resetPurchasePanelRegistrationForTests();
  registerPurchasePanelTool({
    mainApi: { registerPanelTool: (_owner, value) => { definition = value; } },
    open: () => undefined,
    userProvider: () => ({ isGM: true }),
    actorsProvider: () => []
  });
  assert.equal(definition.visible(), true);
});

test("composition root registers during init with a ready fallback and refreshes Actor drafts", async () => {
  const source = await readFile(new URL("../scripts/rebreya-gen.mjs", import.meta.url), "utf8");
  const initBlock = source.slice(
    source.indexOf('Hooks.once("init"'),
    source.indexOf('Hooks.on("getSceneControlButtons"')
  );

  assert.match(source, /openPurchaseApp/u);
  assert.match(source, /schedulePurchasePanelRegistration/u);
  assert.match(initBlock, /schedulePurchasePanelRegistration\(\{ open: openPurchaseApp \}\);/u);
  assert.match(source, /Hooks\.once\("ready"/u);
  assert.match(source, /Hooks\.on\("updateActor"/u);
  assert.match(source, /isPurchaseCurrencyActorChange/u);
  assert.match(source, /reloadDraft: draftChanged/u);
});

test("manifest publishes the purchase release without making Main a hard dependency", async () => {
  const manifest = JSON.parse(await readFile(new URL("../module.json", import.meta.url), "utf8"));

  assert.match(manifest.version, /^\d+\.\d+\.\d+$/u);
  assert.equal(manifest.socket, true);
  assert.equal(manifest.relationships?.requires, undefined);
});

test("missing Main panel API emits only one diagnostic and stays inert", () => {
  resetPurchasePanelRegistrationForTests();
  const originalWarn = console.warn;
  const warnings = [];
  console.warn = message => warnings.push(message);
  try {
    assert.equal(registerPurchasePanelTool({ mainApi: null, open: () => undefined }), false);
    assert.equal(registerPurchasePanelTool({ mainApi: null, open: () => undefined }), false);
    assert.equal(warnings.length, 1);
  }
  finally {
    console.warn = originalWarn;
  }
});
