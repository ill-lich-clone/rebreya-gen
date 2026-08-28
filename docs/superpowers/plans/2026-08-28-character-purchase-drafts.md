# Character Purchase Drafts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Do not dispatch subagents unless the user explicitly authorizes them.

**Goal:** Add a persistent per-Actor purchase basket in Rebreya Gen, launched through Rebreya Main and committed as one authorized, recoverable multi-Item purchase.

**Architecture:** Rebreya Main adds a collision-safe external panel-tool registry and an Actor-scoped `purchaseItemBasket` transaction routed through its typed socket bus and active GM. Rebreya Gen adds pure basket/draft rules, optimistic Actor-flag persistence, an `ApplicationV2` drag-and-drop UI, pending-request recovery, and one registered panel button.

**Tech Stack:** Foundry VTT 13, dnd5e Actor/Item documents, native ES modules, `ApplicationV2`, Node `node:test`, Rebreya Main typed sockets, `DurableMutationJournal`.

**Spec:** `D:/FoundryVTT/Data/modules/rebreya-gen/docs/superpowers/specs/2026-08-28-character-purchase-drafts-design.md`

## Global Constraints

- Supported platform is Foundry VTT `13` with dnd5e currency at `system.currency`.
- Rebreya Main owns privileged Actor mutations, active-GM routing, typed socket validation, the world mutation journal, compensation, and recovery.
- Rebreya Gen owns the window and `flags.rebreya-gen.purchaseDraft`; source Item documents are always read-only.
- Denominations are exactly `pp=1000`, `gp=100`, `ep=50`, `sp=10`, `cp=1` copper.
- A basket contains at most `100` unique source UUIDs; requested quantity is a positive integer; unit price is nonnegative and must convert to integer copper.
- A pending purchase freezes Actor switching and basket editing and always reuses the same transaction ID and immutable fingerprint until a terminal result.
- No fallback panel injection, raw socket handler, second active-GM mechanism, direct client-side purchase mutation, Item-source consumption, or merge into existing Actor items.
- Rebreya Main methods changed or added in this work must be recorded in `docs/function-passport.md`; public contracts must also be added to `README.md`.
- Preserve all unrelated dirty/untracked files. Stage only exact task paths; never use `git add -A`.
- In Rebreya Main, work only on `lich_branch`, perform the repository's fetch/divergence preflight before editing, run focused tests during implementation, run the full suite once on the final unchanged HEAD, then commit and push.
- In Rebreya Gen, the current checkout intentionally contains many pre-existing untracked files. Do not clean them. Any required previously-untracked runtime file must be staged by its exact path only.

---

## File map

### Rebreya Main (`D:/FoundryVTT/Data/modules/rebreya-main`)

- Create `scripts/ui/panel-tool-registry.js`: validate, own, list, and unregister external Scene Control tools.
- Modify `scripts/hooks.js`: merge external tools into the canonical record/array builders and expose registry delegates.
- Create `scripts/application/purchase-basket-command.js`: exact socket payload validation and command constant.
- Create `scripts/features/trading/purchase-basket-service.js`: canonical request/fingerprint, phase machine, idempotence, compensation, and Actor serialization.
- Create `scripts/infrastructure/foundry/purchase-basket-journal-repository.js`: durable journal backed by one world setting through the existing mutation gateway.
- Create `scripts/infrastructure/foundry/purchase-basket-operations.js`: authoritative Actor/Item resolution, sanitized embedded creation, wallet debit, receipts, and compensation.
- Modify `scripts/constants.js`, `scripts/settings.js`, `scripts/main.js`: setting, composition, typed command, public APIs.
- Create focused tests: `tests/panel-tool-registry.test.mjs`, `tests/purchase-basket-service.test.mjs`, `tests/purchase-basket-foundry-operations.test.mjs`, `tests/purchase-basket-command-dispatch.test.mjs`.
- Modify `tests/bg3-hotbar-compat.test.mjs`, `README.md`, `docs/function-passport.md`, `module.json`; create the next versioned `scripts/main-<version>.js` forwarder.

### Rebreya Gen (`D:/FoundryVTT/Data/modules/rebreya-gen`)

- Create `scripts/purchase/purchase-core.mjs`: pure price, wallet, row, draft, fingerprint, and permission rules.
- Create `scripts/purchase/purchase-draft-store.mjs`: Actor-flag reads, revision-checked saves, debounce/flush, clear, and non-empty draft discovery.
- Create `scripts/purchase/purchase-app.mjs`: `ApplicationV2`, drop resolution, rendering, event flow, pending purchase retry, and cached opener.
- Modify `scripts/rebreya-gen.mjs`: public API, ready-time panel registration, and `updateActor` refresh hook.
- Modify `styles/rebreya-gen.css`: responsive two-column purchase UI.
- Modify `module.json`: feature version/description.
- Create focused tests: `tests/purchase-core.test.mjs`, `tests/purchase-draft-store.test.mjs`, `tests/purchase-app.test.mjs`, `tests/purchase-panel-registration.test.mjs`.

---

### Task 1: Repository preflight and baselines

**Files:**
- Read: `D:/FoundryVTT/Data/modules/rebreya-main/AGENTS.md`
- Read: `D:/FoundryVTT/Data/modules/rebreya-gen/AGENTS.md`

**Interfaces:**
- Consumes: current Git state in both repositories.
- Produces: verified safe starting revisions and recorded focused/full-test baselines.

- [ ] **Step 1: Verify Rebreya Main branch, remote divergence, and cleanliness**

Run from `D:/FoundryVTT/Data/modules/rebreya-main`:

```powershell
git status --short --branch
git branch --show-current
git fetch origin
git rev-list --left-right --count HEAD...origin/main
git log --oneline HEAD..origin/main
git rev-list --left-right --count HEAD...origin/lich_branch
```

Expected: branch is `lich_branch`; no unstaged/staged changes; remote `lich_branch` is not ahead. If these conditions fail or `origin/main` contains conflicting work, stop and report the exact divergence instead of editing.

- [ ] **Step 2: Record Rebreya Gen's intentional dirty baseline**

Run from `D:/FoundryVTT/Data/modules/rebreya-gen`:

```powershell
git status --short --branch
git branch --show-current
git rev-parse HEAD
git ls-files module.json scripts/rebreya-gen.mjs styles/rebreya-gen.css
```

Expected: many pre-existing untracked files remain. Save the short status in implementation notes and never remove or bulk-stage them.

- [ ] **Step 3: Run focused baselines before introducing failures**

```powershell
Set-Location 'D:/FoundryVTT/Data/modules/rebreya-main'
node --test tests/bg3-hotbar-compat.test.mjs tests/durable-mutation-journal.test.mjs tests/trade-purchase-transaction.test.mjs tests/trader-command-dispatch.test.mjs

Set-Location 'D:/FoundryVTT/Data/modules/rebreya-gen'
node --test tests/encounter-simulator-ui.test.mjs tests/npc-generator-core.test.mjs
```

Expected: all selected baseline tests pass. Record only passed/failed counts and real failures.

---

### Task 2: Rebreya Main external panel-tool registry

**Files:**
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/ui/panel-tool-registry.js`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/hooks.js`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/main.js`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/tests/panel-tool-registry.test.mjs`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/tests/bg3-hotbar-compat.test.mjs`

**Interfaces:**
- Produces: `PanelToolRegistry`, `registerExternalPanelTool(moduleId, definition)`, `unregisterExternalPanelTool(moduleId, toolName)`, `RebreyaMainModule.registerPanelTool()`, and `RebreyaMainModule.unregisterPanelTool()`.
- Definition shape: `{ name, title, icon, order, visible, onChange }`; stored keys are `${moduleId}:${name}`.

- [ ] **Step 1: Write failing registry unit tests**

Add tests proving validation, identical duplicate idempotence, ownership collision rejection, detached listing, unregister ownership, and refresh callbacks:

```js
test("panel registry is idempotent for one owner and rejects a conflicting owner", () => {
  const refreshes = [];
  const registry = new PanelToolRegistry({
    moduleProvider: (id) => ({ id, active: true }),
    refresh: () => refreshes.push("refresh")
  });
  const definition = {
    name: "rebreya-gen-purchase",
    title: "Закупка",
    icon: "fa-solid fa-cart-shopping",
    order: 45,
    visible: () => true,
    onChange: () => undefined
  };

  assert.equal(registry.register("rebreya-gen", definition).registered, true);
  assert.equal(registry.register("rebreya-gen", definition).registered, false);
  assert.throws(
    () => registry.register("another-module", definition),
    /already owned/u
  );
  assert.equal(registry.list()[0].name, "rebreya-gen-purchase");
  assert.equal(refreshes.length, 1);
});
```

- [ ] **Step 2: Run the registry test and verify RED**

Run: `node --test tests/panel-tool-registry.test.mjs`

Expected: FAIL because `scripts/ui/panel-tool-registry.js` does not exist.

- [ ] **Step 3: Implement the focused registry**

Create the class with this public surface and strict normalization:

```js
function requiredString(value, label) {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) throw new TypeError(`${label} must be a non-empty string`);
  return normalized;
}

function normalizeDefinition(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("panel tool definition must be an object");
  }
  const order = Number(value.order);
  if (!Number.isFinite(order)) throw new TypeError("panel tool order must be finite");
  if (typeof value.visible !== "function" || typeof value.onChange !== "function") {
    throw new TypeError("panel tool visible and onChange must be functions");
  }
  return Object.freeze({
    name: requiredString(value.name, "panel tool name"),
    title: requiredString(value.title, "panel tool title"),
    icon: requiredString(value.icon, "panel tool icon"),
    order,
    visible: value.visible,
    onChange: value.onChange
  });
}

function definitionsEqual(left, right) {
  return left.name === right.name
    && left.title === right.title
    && left.icon === right.icon
    && left.order === right.order
    && left.visible === right.visible
    && left.onChange === right.onChange;
}

export class PanelToolRegistry {
  #moduleProvider;
  #refresh;
  #tools = new Map();

  constructor({ moduleProvider, refresh }) {
    if (typeof moduleProvider !== "function" || typeof refresh !== "function") {
      throw new TypeError("moduleProvider and refresh must be functions");
    }
    this.#moduleProvider = moduleProvider;
    this.#refresh = refresh;
  }

  register(moduleId, definition) {
    const owner = requiredString(moduleId, "module id");
    if (this.#moduleProvider(owner)?.active !== true) {
      throw new Error(`panel tool owner is not active: ${owner}`);
    }
    const normalized = normalizeDefinition(definition);
    const existing = this.#tools.get(normalized.name);
    if (existing) {
      if (existing.moduleId === owner && definitionsEqual(existing.definition, normalized)) {
        return { registered: false, unregister: () => this.unregister(owner, normalized.name) };
      }
      throw new Error(`panel tool '${normalized.name}' is already owned by '${existing.moduleId}'`);
    }
    this.#tools.set(normalized.name, { moduleId: owner, definition: normalized });
    this.#refresh();
    return { registered: true, unregister: () => this.unregister(owner, normalized.name) };
  }

  unregister(moduleId, toolName) {
    const owner = requiredString(moduleId, "module id");
    const name = requiredString(toolName, "panel tool name");
    const existing = this.#tools.get(name);
    if (!existing || existing.moduleId !== owner) return false;
    this.#tools.delete(name);
    this.#refresh();
    return true;
  }

  list() {
    return [...this.#tools.values()]
      .map(({ definition }) => ({ ...definition }))
      .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name));
  }
}
```

Reject blank IDs/names/titles/icons, non-finite order, and non-functions for `visible`/`onChange`. Compare callbacks by identity for duplicate equality. Return detached wrapper objects but retain callback identities.

- [ ] **Step 4: Integrate the registry with both Scene Control shapes**

In `scripts/hooks.js`, create one module-level registry using `game.modules.get(id)` and `rerenderSceneControls`. Export delegates and append external definitions in both builders:

```js
export function registerExternalPanelTool(moduleId, definition) {
  return externalPanelToolRegistry.register(moduleId, definition);
}

export function unregisterExternalPanelTool(moduleId, toolName) {
  return externalPanelToolRegistry.unregister(moduleId, toolName);
}

function externalToolsRecord() {
  return Object.fromEntries(externalPanelToolRegistry.list().map((tool) => [tool.name, {
    ...tool,
    button: true,
    visible: tool.visible(),
    onChange: createSafeAction(tool.onChange, `${tool.name} control click failed.`)
  }]));
}
```

Merge `externalToolsRecord()` after built-ins. Update `bg3-hotbar-compat.test.mjs` so built-in ordering assertions allow the registered extension without changing GM visibility expectations.

- [ ] **Step 5: Publish registry delegates on the canonical API**

Import the two delegates in `scripts/main.js` and add:

```js
registerPanelTool(moduleId, definition) {
  return registerExternalPanelTool(moduleId, definition);
}

unregisterPanelTool(moduleId, toolName) {
  return unregisterExternalPanelTool(moduleId, toolName);
}
```

- [ ] **Step 6: Verify GREEN**

Run:

```powershell
node --test tests/panel-tool-registry.test.mjs tests/bg3-hotbar-compat.test.mjs
```

Expected: all tests pass with one external tool in record and array control shapes.

---

### Task 3: Rebreya Main basket request and durable phase machine

**Files:**
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/application/purchase-basket-command.js`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/features/trading/purchase-basket-service.js`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/tests/purchase-basket-service.test.mjs`

**Interfaces:**
- Produces: `PURCHASE_BASKET_COMMIT_COMMAND = "purchase-basket.commit"`, `isValidPurchaseBasketPayload(payload)`, `canonicalizePurchaseBasketRequest(payload, requestedByUserId)`, `PurchaseBasketError`, and `PurchaseBasketService.commit(payload, context)`.
- Consumes journal interface: `find(id)`, `start(record)`, `checkpoint(id, expected, next, patch)`, `finish(id, result)`.
- Consumes operations interface: `prepare(request)`, `readReceipts(record)`, `applyItems(record)`, `applyCurrency(record)`, `compensateItems(record)`.

- [ ] **Step 1: Write failing exact-payload and transaction tests**

Cover canonical ordering/fingerprint, invalid keys, duplicate UUID/row IDs, 101 rows, fractional copper, successful two-row commit, free basket, same-ID replay, changed request conflict, Actor serialization, Item failure, currency failure, lost acknowledgements, compensation failure, and reconciliation-required replay.

Use this canonical request fixture:

```js
const REQUEST = {
  transactionId: "purchase_basket_001",
  actorId: "actor-a",
  rows: [
    { rowId: "rope", sourceUuid: "Item.rope", quantity: 2, unitPrice: { value: 1.5, denomination: "gp" } },
    { rowId: "torch", sourceUuid: "Compendium.world.gear.Item.torch", quantity: 3, unitPrice: { value: 5, denomination: "sp" } }
  ]
};
```

Assert operation trace exactly equals `prepare → apply-items → apply-currency` and total is `450` copper.

- [ ] **Step 2: Run service tests and verify RED**

Run: `node --test tests/purchase-basket-service.test.mjs`

Expected: FAIL because command and service modules do not exist.

- [ ] **Step 3: Implement exact command validation and canonicalization**

The validator accepts only:

```js
{
  transactionId: nonEmptyString,
  actorId: nonEmptyString,
  rows: Array<{
    rowId: nonEmptyString,
    sourceUuid: nonEmptyString,
    quantity: integer >= 1,
    unitPrice: { value: finite number >= 0, denomination: "pp"|"gp"|"ep"|"sp"|"cp" }
  }> // length 1..100
}
```

Require exact keys at every object level and require `value * multiplier` to be an integer. Canonicalization trims strings, sorts rows by `rowId`, rejects duplicate row IDs/source UUIDs, and computes fingerprint with `JSON.stringify([actorId, canonicalRows])`.

- [ ] **Step 4: Implement the phase machine behind injected interfaces**

Use phases `prepared`, `items-applied`, `currency-applied`, `compensating`, `compensated`, `reconciliation-required`, and `committed`. `commit()` serializes by `actorId`, returns terminal stored results for matching fingerprints, and rejects changed fingerprints with `transaction-conflict`.

The forward path must be exactly:

```js
const descriptor = await operations.prepare(request);
let record = await journal.start({
  id: request.transactionId,
  kind: "purchase-basket",
  fingerprint: request.fingerprint,
  request,
  descriptor,
  phase: "prepared"
});
record = await resume(record);
return structuredClone(record.result);
```

`resume(record)` reads receipts before every effect. If Item receipts show the complete exact batch, checkpoint to `items-applied` without recreating. If wallet total equals `afterCopper`, checkpoint to `currency-applied` without a second debit. If wallet equals neither before nor after, finish as `reconciliation-required`. On currency failure with applied Items, checkpoint to `compensating`, delete only receipt Items, and finish as `compensated`; compensation failure finishes as `reconciliation-required` with both sanitized errors.

- [ ] **Step 5: Verify GREEN**

Run: `node --test tests/purchase-basket-service.test.mjs`

Expected: all transaction tests pass and operation counters prove no duplicate side effects.

---

### Task 4: Rebreya Main Foundry operations, journal repository, socket, and public API

**Files:**
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/infrastructure/foundry/purchase-basket-journal-repository.js`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/infrastructure/foundry/purchase-basket-operations.js`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/constants.js`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/settings.js`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/main.js`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/tests/purchase-basket-foundry-operations.test.mjs`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/tests/purchase-basket-command-dispatch.test.mjs`

**Interfaces:**
- Produces world setting key `purchaseBasketJournal`.
- Produces `PurchaseBasketJournalRepository` implementing the journal interface.
- Produces `PurchaseBasketFoundryOperations` implementing the service operations interface.
- Publishes `game.rebreyaMain.purchaseItemBasket(payload)`.

- [ ] **Step 1: Write failing Foundry-adapter tests**

Build fake Actor/Item documents and assert:

- sender OWNER/GM authorization and non-owner rejection;
- `fromUuid` must return exact `Item` documents;
- prepared ItemData strips `_id`, `folder`, `ownership`, `sort`, and parent metadata;
- requested `system.quantity` overrides source quantity;
- `flags.rebreya-main.purchaseBasketTransaction` contains transaction and row IDs;
- five-denomination funds include `ep`, while after-wallet is normalized to `pp/gp/sp/cp` with `ep: 0`;
- create uses one `createEmbeddedDocuments("Item", itemDataArray)` call;
- compensation deletes only exact created IDs carrying the exact transaction flag;
- source and unrelated Actor Items remain byte-for-byte unchanged.

- [ ] **Step 2: Run adapter/dispatch tests and verify RED**

Run:

```powershell
node --test tests/purchase-basket-foundry-operations.test.mjs tests/purchase-basket-command-dispatch.test.mjs
```

Expected: FAIL because infrastructure and command composition are missing.

- [ ] **Step 3: Add the world journal setting and repository**

Add `PURCHASE_BASKET_JOURNAL: "purchaseBasketJournal"` to `SETTINGS_KEYS` and register a hidden world `Object` setting with default `{ version: 1, records: [] }`.

Construct `DurableMutationJournal` with reads from `game.settings.get` and writes through `WorldSettingMutationRepository.replaceObject(SETTINGS_KEYS.PURCHASE_BASKET_JOURNAL, state)`. Expose only `find/start/checkpoint/finish` delegates.

- [ ] **Step 4: Implement authoritative Foundry operations**

Use injected `{ gameProvider, fromUuid, moduleId = "rebreya-main" }`. `prepare()` resolves the Actor, clones each source with `toObject()`, strips forbidden keys, writes requested quantity, and adds:

```js
itemData.flags[MODULE_ID].purchaseBasketTransaction = {
  version: 1,
  transactionId: request.transactionId,
  rowId: row.rowId,
  sourceUuid: row.sourceUuid
};
```

Return descriptor `{ actorId, items, totalPriceCopper, currency: { beforeCopper, afterCopper } }`. Throw `insufficient-funds` before journal start. `readReceipts()` scans only the target Actor's embedded Items for the exact transaction flag and compares current wallet copper with before/after. `applyCurrency()` rechecks the before total immediately before `actor.update`. `compensateItems()` verifies every candidate's parent/flag before one `deleteEmbeddedDocuments` call.

- [ ] **Step 5: Compose service, typed command, and public API**

In the `RebreyaMainModule` constructor, create repository, operations, and service after the world mutation infrastructure. Register:

```js
this.socketCommandBus.register(PURCHASE_BASKET_COMMIT_COMMAND, {
  validate: isValidPurchaseBasketPayload,
  authorize: (payload, { sender }) => traderActorIsOwnedByUser(resolveActor(payload.actorId), sender),
  execute: (payload, { sender }) => this.purchaseBasketService.commit(payload, { requestedByUserId: sender.id })
});
```

Publish:

```js
async purchaseItemBasket(payload) {
  if (!isValidPurchaseBasketPayload(payload)) throw new Error("Invalid purchase basket request");
  if (isActiveGmClient(globalThis.game)) {
    return this.purchaseBasketService.commit(payload, { requestedByUserId: String(game.user?.id ?? "") });
  }
  return this.socketCommandBus.request(PURCHASE_BASKET_COMMIT_COMMAND, payload, {
    requestId: payload.transactionId
  });
}
```

- [ ] **Step 6: Verify focused Main behavior**

Run:

```powershell
node --test tests/purchase-basket-service.test.mjs tests/purchase-basket-foundry-operations.test.mjs tests/purchase-basket-command-dispatch.test.mjs tests/trader-command-dispatch.test.mjs tests/durable-mutation-journal.test.mjs
```

Expected: all pass; existing trader commands remain unchanged.

---

### Task 5: Rebreya Main documentation, version, full verification, commit, and push

**Files:**
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/README.md`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/docs/function-passport.md`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-main/module.json`
- Create: `D:/FoundryVTT/Data/modules/rebreya-main/scripts/main-1.4.168.js` if `1.4.167` remains current; otherwise create the next patch forwarder from the preflight version.

**Interfaces:**
- Documents every public method, owner, data flow, invariant, socket command, setting, and focused test added in Tasks 2–4.

- [ ] **Step 1: Update the public API and function passport**

Add `registerPanelTool`, `unregisterPanelTool`, and `purchaseItemBasket` to `README.md` under Public API. Add two focused passport entries: Scene Control external tools and purchase-basket transaction. Include exact signatures, owning files, `purchase-basket.commit`, `purchaseBasketJournal`, recovery phases, forbidden direct mutations, and focused test paths.

- [ ] **Step 2: Bump the runtime entrypoint**

If current version is still `1.4.167`, set `module.json` version to `1.4.168`, point `esmodules` to `scripts/main-1.4.168.js`, and create the forwarder containing only:

```js
import "./main.js";
```

If preflight found a newer clean version, use exactly its next patch number and do not overwrite an existing forwarder.

- [ ] **Step 3: Stage and inspect only the exact Main feature paths**

```powershell
git add -- scripts/ui/panel-tool-registry.js scripts/hooks.js scripts/application/purchase-basket-command.js scripts/features/trading/purchase-basket-service.js scripts/infrastructure/foundry/purchase-basket-journal-repository.js scripts/infrastructure/foundry/purchase-basket-operations.js scripts/constants.js scripts/settings.js scripts/main.js tests/panel-tool-registry.test.mjs tests/bg3-hotbar-compat.test.mjs tests/purchase-basket-service.test.mjs tests/purchase-basket-foundry-operations.test.mjs tests/purchase-basket-command-dispatch.test.mjs README.md docs/function-passport.md module.json scripts/main-1.4.168.js
git diff --cached --check
git diff --cached --stat
git diff --cached
```

If the runtime forwarder uses a later preflight-derived version, replace only the last path with that exact forwarder. Confirm no unrelated path is staged.

- [ ] **Step 4: Run the one full Main verification on unchanged staged code**

```powershell
node --test tests/*.test.mjs
git diff --check
$files = git ls-files '*.js' '*.mjs'
foreach ($file in $files) { node --check $file }
$json = git ls-files '*.json'
foreach ($file in $json) { Get-Content -Raw -Encoding UTF8 $file | ConvertFrom-Json | Out-Null }
```

Expected: zero failed tests, zero syntax/JSON/diff errors. Do not rerun without a code or HEAD change.

- [ ] **Step 5: Commit and push the verified Main patch**

Confirm `git status --short` shows only the intended staged feature plus no unexpected worktree changes. Commit:

```powershell
git commit -m "feat(trading): add recoverable purchase baskets"
git push -u origin lich_branch
```

Record commit hash and the already-completed verification counts for handoff.

---

### Task 6: Rebreya Gen pure basket rules and draft persistence

**Files:**
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/scripts/purchase/purchase-core.mjs`
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/scripts/purchase/purchase-draft-store.mjs`
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/tests/purchase-core.test.mjs`
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/tests/purchase-draft-store.test.mjs`

**Interfaces:**
- Produces `DENOMINATION_COPPER`, `priceToCopper`, `actorCurrencyToCopper`, `normalizeDraft`, `createDraftRow`, `basketFingerprint`, `canSelectActor`, and `listNonEmptyDraftActors`.
- Produces `PurchaseDraftConflictError` and `PurchaseDraftStore` with `read`, `scheduleSave`, `flush`, `clear`, and `listNonEmptyActors`.

- [ ] **Step 1: Write failing pure-rule tests**

Use assertions such as:

```js
assert.equal(priceToCopper({ value: 1.5, denomination: "gp" }), 150);
assert.equal(priceToCopper({ value: 0.02, denomination: "ep" }), 1);
assert.throws(() => priceToCopper({ value: 0.01, denomination: "ep" }), /whole copper/u);
assert.equal(actorCurrencyToCopper({ pp: 1, gp: 2, ep: 1, sp: 3, cp: 4 }), 1284);
```

Test normalization of unknown properties, duplicate row/source IDs, 100-row limit, `pendingPurchase`, source snapshot fallback, player ownership, GM override, and stable fingerprint independent of input row ordering.

- [ ] **Step 2: Run pure tests and verify RED**

Run: `node --test tests/purchase-core.test.mjs`

Expected: FAIL because the core module does not exist.

- [ ] **Step 3: Implement minimal pure rules**

Use exact draft shape `{ version: 1, revision, updatedAt, updatedBy, pendingPurchase, rows }`. Freeze or clone returned values so tests prove callers cannot mutate stored inputs. `basketFingerprint()` uses sorted canonical rows and excludes snapshots, timestamps, revision, and user ID.

- [ ] **Step 4: Write failing draft-store tests**

Use fake Actors with `getFlag`, `setFlag`, and `unsetFlag`. Prove scheduled edits coalesce, close/switch `flush()` persists, revisions increment once per write, stale revision throws without calling update, clear refuses a changed revision/fingerprint, and GM discovery returns only non-empty normalized drafts.

- [ ] **Step 5: Run draft-store tests and verify RED**

Run: `node --test tests/purchase-draft-store.test.mjs`

Expected: FAIL because `PurchaseDraftStore` does not exist.

- [ ] **Step 6: Implement revision-checked autosave**

Constructor dependencies are `{ gameProvider, delayMs = 250, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now }`. `scheduleSave(actor, draft, expectedRevision)` keeps one pending write per Actor; `flush(actorId)` re-reads the flag immediately before `actor.setFlag`. `clear(actor, { expectedRevision, fingerprint })` removes only the exact committed draft and never erases a newer edit.

- [ ] **Step 7: Verify GREEN**

Run:

```powershell
node --test tests/purchase-core.test.mjs tests/purchase-draft-store.test.mjs
```

Expected: all pure and persistence tests pass.

---

### Task 7: Rebreya Gen purchase window and pending lifecycle

**Files:**
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/scripts/purchase/purchase-app.mjs`
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/tests/purchase-app.test.mjs`

**Interfaces:**
- Produces `RebreyaPurchaseApplication`, `resolvePurchaseDropData`, `openPurchaseApp`, and `refreshPurchaseAppForActor`.
- Consumes `PurchaseDraftStore`, `game.rebreyaMain.purchaseItemBasket`, `fromUuid`, `TextEditor.getDragEventData`, and pure basket rules.

- [ ] **Step 1: Write failing render/drop/lifecycle tests**

Test HTML has two columns, Token zone, five wallet denominations, GM draft selector only for GM, Item rows with base/editable price and quantity, unavailable source marker, and bottom `Купить` button. Test Token ownership rejection, GM selection, all three Item source kinds, duplicate drop increment, pending freeze, close flush, timeout retention, same-ID retry, commit clear, and compensated/reconciliation draft retention.

Use an injected main API spy:

```js
const calls = [];
const mainApi = {
  async purchaseItemBasket(payload) {
    calls.push(structuredClone(payload));
    return { transactionId: payload.transactionId, actorId: payload.actorId, createdItemUuids: ["Actor.a.Item.i"], totalPriceCopper: 150 };
  }
};
```

- [ ] **Step 2: Run app tests and verify RED**

Run: `node --test tests/purchase-app.test.mjs`

Expected: FAIL because `purchase-app.mjs` does not exist.

- [ ] **Step 3: Implement drop resolution and cached window**

Resolve drop data in this order: exact `uuid` via `fromUuid`, compendium `pack + id`, scene Token `type === "Token"`, then reject. Accept only documents whose `documentName`/constructor document name is exactly `Token`/`TokenDocument` for Actor selection or `Item` for basket rows.

The app constructor accepts `{ store, mainApiProvider, fromUuid, randomId, gameProvider }` for real-code testing. Event listeners use delegated `click`, `input`, `change`, `dragover`, and `drop`; every input mutation normalizes and schedules the Actor draft before rerender.

- [ ] **Step 4: Implement pending purchase flow**

On buy:

1. flush current draft;
2. if no `pendingPurchase`, create `purchase_basket_${randomId()}`, calculate fingerprint, save pending state, and flush again;
3. dispatch only `{ transactionId, actorId, rows }`;
4. on commit, clear only matching revision/fingerprint;
5. on compensated or reconciliation-required error, clear only `pendingPurchase` and retain rows;
6. on timeout/unknown error, retain pending state and keep the basket frozen for retry.

Do not generate another ID while pending exists. `_onClose()` awaits store flush and clears the cached app reference only.

- [ ] **Step 5: Verify GREEN**

Run:

```powershell
node --test tests/purchase-core.test.mjs tests/purchase-draft-store.test.mjs tests/purchase-app.test.mjs
```

Expected: all purchase UI/domain tests pass.

---

### Task 8: Rebreya Gen panel registration, styles, API, and Actor refresh

**Files:**
- Modify: `D:/FoundryVTT/Data/modules/rebreya-gen/scripts/rebreya-gen.mjs`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-gen/styles/rebreya-gen.css`
- Modify: `D:/FoundryVTT/Data/modules/rebreya-gen/module.json`
- Create: `D:/FoundryVTT/Data/modules/rebreya-gen/tests/purchase-panel-registration.test.mjs`

**Interfaces:**
- Publishes `game.modules.get("rebreya-gen").api.openPurchaseApp` and `PurchaseApplication`.
- Registers exactly one `rebreya-gen-purchase` tool through `game.rebreyaMain.registerPanelTool` on `ready`.

- [ ] **Step 1: Write failing registration tests**

Assert the ready handler calls:

```js
mainApi.registerPanelTool("rebreya-gen", {
  name: "rebreya-gen-purchase",
  title: "Закупка",
  icon: "fa-solid fa-cart-shopping",
  order: 45,
  visible: expectedFunction,
  onChange: expectedFunction
});
```

Calling registration twice must not add a second tool. Missing/inactive Rebreya Main logs one warning and does not mutate Scene Controls. `updateActor` refreshes only when `flags.rebreya-gen.purchaseDraft` appears in the change object.

- [ ] **Step 2: Run registration test and verify RED**

Run: `node --test tests/purchase-panel-registration.test.mjs`

Expected: FAIL because public API and ready registration are absent.

- [ ] **Step 3: Wire public API and lifecycle hooks**

Import the purchase opener/refresh helpers, add `openPurchaseApp` and `PurchaseApplication` to the module API, register on `Hooks.once("ready")`, and add a narrow `Hooks.on("updateActor")` check using `foundry.utils.hasProperty(changes, "flags.rebreya-gen.purchaseDraft")` or the equivalent deletion path.

Do not add the purchase tool to Rebreya Gen's existing GM-only Scene Control group. Its only launcher is the Rebreya Main registry.

- [ ] **Step 4: Add responsive purchase styles**

Add `.rg-purchase` styles scoped under `.rebreya-gen`, with desktop `grid-template-columns: minmax(250px, .42fr) minmax(420px, 1fr)`, visible drop targets, invalid/pending states, compact price/quantity controls, scrollable rows, and a `@media (max-width: 760px)` single-column layout. Reuse existing `ttg-button` variables/classes and do not alter NPC/simulator selectors.

- [ ] **Step 5: Update manifest metadata**

Set Rebreya Gen version from `1.4.0` to `1.5.0` and extend the description to include the persistent character purchase tool. Do not declare a hard manifest dependency because the approved behavior is a one-time diagnostic warning when Rebreya Main is unavailable.

- [ ] **Step 6: Verify focused integration**

Run:

```powershell
node --test tests/purchase-core.test.mjs tests/purchase-draft-store.test.mjs tests/purchase-app.test.mjs tests/purchase-panel-registration.test.mjs
```

Expected: all purchase-focused tests pass and the registration spy records exactly one tool.

---

### Task 9: Rebreya Gen exact staging, full verification, and commit

**Files:**
- Verify/stage only the Rebreya Gen files listed in Tasks 6–8.

**Interfaces:**
- Produces a tested Rebreya Gen commit that depends only on the documented Rebreya Main public APIs.

- [ ] **Step 1: Stage and inspect only exact Gen feature paths**

```powershell
git add -- scripts/purchase/purchase-core.mjs scripts/purchase/purchase-draft-store.mjs scripts/purchase/purchase-app.mjs scripts/rebreya-gen.mjs styles/rebreya-gen.css module.json tests/purchase-core.test.mjs tests/purchase-draft-store.test.mjs tests/purchase-app.test.mjs tests/purchase-panel-registration.test.mjs
git diff --cached --check
git diff --cached --stat
git diff --cached
git status --short
```

Confirm every unrelated pre-existing untracked path is still untracked and no unrelated path is staged.

- [ ] **Step 2: Run the one full Gen verification on unchanged staged code**

```powershell
node --test tests/*.test.mjs
git diff --check
$files = @(
  'scripts/purchase/purchase-core.mjs',
  'scripts/purchase/purchase-draft-store.mjs',
  'scripts/purchase/purchase-app.mjs',
  'scripts/rebreya-gen.mjs'
)
foreach ($file in $files) { node --check $file }
Get-Content -Raw -Encoding UTF8 module.json | ConvertFrom-Json | Out-Null
```

Expected: zero failed tests and zero syntax/JSON/diff errors. Do not include successful full logs in the handoff.

- [ ] **Step 3: Commit the verified Gen patch once**

```powershell
git diff --cached --check
git diff --cached --stat
git commit -m "feat: add persistent character purchase drafts"
```

Record commit hash, Main dependency commit/version, focused/full test counts, and the unchanged unrelated status.

- [ ] **Step 4: Perform a Foundry smoke test without changing code**

In a Foundry VTT 13 world with both final module versions enabled:

1. confirm one `Закупка` tool appears in the Rebreya Main panel for player and GM;
2. player drops an owned Token, adds world/compendium/embedded Items, edits price/denomination/quantity, closes and reopens, and sees the same basket;
3. GM selects that non-empty draft without a scene Token;
4. player buys with sufficient mixed currency including `ep` and receives exact quantities while sources remain unchanged;
5. insufficient funds and deleted source preserve the draft;
6. simulate/retry a timeout and confirm the same transaction ID is reused with no duplicate Items or debit.

Expected: every observable behavior matches the spec; no console error, duplicate tool, duplicate Item, or lost draft.
