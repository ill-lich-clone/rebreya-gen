# Character Purchase Drafts Design

## Goal

Add a player-facing purchase window owned by `rebreya-gen`, launched from the existing Rebreya Main scene-control panel. A player can select an owned character by dropping a Token, assemble a priced Item basket, close and reopen the window without losing it, and buy the whole basket in one recoverable transaction. A GM can open every non-empty character draft.

## Scope and ownership

The feature spans two modules with explicit ownership:

- `rebreya-main` owns the scene-control panel extension contract, authorization, active-GM routing, authoritative Item resolution, currency mutation, durable transaction state, compensation, and recovery.
- `rebreya-gen` owns the purchase window, Token and Item drag-and-drop, draft validation and presentation, Actor-flag persistence, GM draft discovery, and calls to the public Rebreya Main API.

The implementation must extend the existing Rebreya Main composition root, socket command bus, active-GM gateway, currency rules, and mutation journal. It must not create a second scene-control group, raw socket dispatcher, active-GM election mechanism, or direct privileged mutation path.

## Rebreya Main panel extension contract

Rebreya Main exposes these public API methods:

```js
game.rebreyaMain.registerPanelTool(moduleId, definition);
game.rebreyaMain.unregisterPanelTool(moduleId, toolName);
```

`moduleId` must identify an active Foundry module. A definition contains a stable `name`, `title`, Font Awesome `icon`, numeric `order`, a visibility callback, and an `onChange` callback. Rebreya Main namespaces ownership by `moduleId + name`, rejects attempts to replace another registration, and returns an unregister handle or an equivalent stable result. Registering the same identical tool twice is idempotent.

The canonical `buildToolsRecord()` and `buildToolsArray()` functions merge registered external tools into the existing `rebreya-main-rebreya` control. Rebreya Main remains responsible for Foundry v13 record/array compatibility. Registration or unregistration rerenders Scene Controls through the existing refresh helper.

On `ready`, `rebreya-gen` verifies that `rebreya-main` is active and the registration API exists, then registers one tool:

- name: `rebreya-gen-purchase`;
- title: `Закупка`;
- icon: `fa-solid fa-cart-shopping`;
- visible to players and GMs;
- action: `game.modules.get("rebreya-gen")?.api.openPurchaseApp()`.

If the dependency or contract is unavailable, Rebreya Gen logs one diagnostic warning and does not inject a private fallback into Rebreya Main internals.

## Window and actor selection

The `ApplicationV2` window uses a responsive two-column layout.

The left column contains:

- a Token drop zone;
- selected Actor portrait and name;
- the Actor wallet in `pp`, `gp`, `ep`, `sp`, and `cp`;
- basket cost and projected balance;
- for a GM only, a selector listing every world Actor whose Rebreya Gen purchase draft has at least one row.

The right column contains:

- an Item drop zone;
- one editable row per unique source UUID;
- the `Купить` action at the bottom.

A Token drop resolves the exact TokenDocument and then its Actor. A non-GM may select only an Actor they own; a GM may select any Actor. Dropping another Token flushes the pending save for the current Actor before switching. The GM selector permits opening a draft even when its Actor has no Token on the current scene.

The window is a single cached instance. Reopening brings it to the front. Closing destroys only the view state; it never clears the Actor draft.

## Item rows and pricing

The Item drop accepts any resolvable Foundry `Item`: a world Item, compendium Item, or embedded Item owned by another Actor. The source is read-only. Neither purchase nor compensation updates its quantity, ownership, flags, container, or parent.

The first drop creates a row. Dropping the same UUID again increments that row's requested quantity. Each row displays:

- source image, name, and type;
- read-only base price;
- editable nonnegative unit-price value;
- denomination selector for `pp`, `gp`, `ep`, `sp`, or `cp`;
- positive integer requested quantity;
- calculated row total;
- remove action.

The initial editable price is copied from `system.price.value` and `system.price.denomination`. Missing or malformed source prices default to `0 gp`. A decimal price is valid only when `value * denominationMultiplier` is an integer number of copper pieces. Zero-price rows are valid.

At purchase time, the created embedded copy receives `system.quantity` equal to the row's requested quantity, regardless of the source document's current quantity. Source `_id`, parent, folder, ownership, sort, and transient document metadata are stripped. All other safe Item data is retained. Each basket row creates a distinct embedded Item; the transaction does not merge into an existing Actor item.

## Draft state

Every Actor has at most one shared draft at:

```text
flags.rebreya-gen.purchaseDraft
```

The versioned payload is:

```js
{
  version: 1,
  revision: 7,
  updatedAt: 1787932800000,
  updatedBy: "user-id",
  pendingPurchase: null,
  rows: [{
    rowId: "stable-random-id",
    sourceUuid: "Compendium.world.items.Item.item-id",
    quantity: 2,
    unitPrice: { value: 1.5, denomination: "gp" },
    snapshot: {
      name: "Верёвка",
      img: "icons/...webp",
      type: "equipment",
      basePrice: { value: 1, denomination: "gp" }
    }
  }]
}
```

`pendingPurchase` is either `null` or `{ transactionId, fingerprint, startedAt }`. It persists the one in-flight semantic basket across window close and reconnect. The snapshot is presentation fallback only and is never accepted as purchase ItemData. Draft normalization drops unknown properties, invalid rows, duplicate row IDs, and duplicate source UUIDs. The basket is limited to 100 unique rows.

Edits save with a short debounce. Window close and Actor switch await the pending write. Saving compares the last loaded revision with the current Actor flag immediately before update. A stale writer is refused, reloads the current draft, and shows a conflict notification instead of overwriting it. Foundry Actor updates do not provide atomic compare-and-set, so this protects normal concurrent editing but does not claim lock-free multi-user collaboration. Purchase requires a successfully flushed current draft.

An `updateActor` hook refreshes the open window and GM selector when the purchase-draft flag changes. A successful purchase clears the draft with one revision-checked Actor update. Failed, compensated, timed-out, or reconciliation-required purchases leave it intact.

## Currency rules

All preview and authoritative calculations use integer copper values:

| Denomination | Copper value |
| --- | ---: |
| `pp` | 1000 |
| `gp` | 100 |
| `ep` | 50 |
| `sp` | 10 |
| `cp` | 1 |

The Actor's complete five-denomination wallet contributes to available funds. The authoritative remainder uses the existing Rebreya Main normalized breakdown: `pp`, `gp`, `sp`, and `cp`; `ep` is consumed into the total and becomes zero after normalization. This intentionally matches the current trader/inventory currency behavior.

The buy button is disabled when no Actor is selected, the basket is empty, a row is invalid or unresolved, funds are insufficient, the draft is stale or unsaved, or a purchase is already pending. Client preview is advisory; the active GM recalculates all values.

## Public purchase API and command

Rebreya Main exposes a single basket method:

```js
await game.rebreyaMain.purchaseItemBasket({
  transactionId,
  actorId,
  rows: [{ rowId, sourceUuid, quantity, unitPrice: { value, denomination } }]
});
```

The exact method and typed command use one shared payload validator. The command name is `purchase-basket.commit`. A direct call on the active-GM client invokes the same application service locally; every other client routes through the existing typed socket bus.

Authorization requires the authenticated sender to be a GM or OWNER of the target Actor. The active GM rejects unknown fields, repeated row/source identities, more than 100 rows, invalid UUIDs, non-Item documents, invalid quantities, invalid prices, fractional copper, and unsupported denominations. It resolves every UUID again and derives detached ItemData from the authoritative document. Arbitrary user-chosen nonnegative prices are allowed by design.

The immutable transaction fingerprint includes `actorId` and the ordered canonical rows with UUID, quantity, value, and denomination. Reusing a transaction ID with the same fingerprint returns the detached terminal result. Reusing it with different content returns a transaction-conflict error.

## Transaction and recovery

`purchaseItemBasket` is one Actor-scoped durable transaction, not a loop of ordinary trader purchases. It uses the existing active-GM mutation gateway and mutation-journal conventions with these phases:

1. validate request, authorize Actor, resolve sources, calculate total, and verify funds;
2. persist a prepared descriptor containing the immutable request, authoritative detached ItemData, wallet before/after totals, and empty receipts;
3. create all embedded Item copies in one batch and persist their exact IDs/UUIDs as the item receipt;
4. verify the current wallet still equals the prepared before-total, apply the normalized after-wallet, and persist the currency receipt;
5. mark committed and return `{ transactionId, actorId, createdItemUuids, totalPriceCopper }`.

Created Item copies carry a transaction flag so recovery can rediscover an applied batch if acknowledgement was lost. Recovery validates that every rediscovered document belongs to the target Actor and exact transaction before accepting it.

If Item creation fails, currency is untouched. If currency application fails after Item creation, compensation deletes only the exact transaction-created copies. A lost currency acknowledgement is resolved by comparing the Actor's current copper total with the recorded before/after totals. Compensation never deletes source documents or unrelated pre-existing Actor items. If state matches neither a safe forward phase nor a safe compensation phase, the transaction enters `reconciliation-required` and the draft remains unchanged.

Actor mutations are serialized by Actor ID. The transaction journal retains nonterminal rows and a bounded number of terminal rows according to existing Rebreya Main retention conventions.

## UI completion and errors

Before dispatch, Rebreya Gen flushes the draft, creates one transaction ID, saves `pendingPurchase`, and then sends the request. While that operation has no terminal result, basket editing and Actor switching are frozen. A timeout does not create a new ID automatically. Reopening the window or retrying resends the same immutable basket with the same ID until Rebreya Main reports committed, compensated, or reconciliation-required state. Only a terminal non-commit result clears `pendingPurchase` and unlocks the existing draft; commit clears the matching draft entirely. This prevents a late first request and a changed second basket from both committing.

On commit, the window clears the matching draft, refreshes the Actor wallet, and reports the number of created Item documents and total paid. On validation, ownership, insufficient-funds, missing-source, conflict, compensation, or reconciliation errors, it shows a Russian user-facing message and retains the draft. Technical details go to a namespaced console warning without dumping ItemData or socket payloads.

An Item whose UUID no longer resolves remains visible from its snapshot with an unavailable marker. It blocks purchase until the row is removed or the source is added again.

## Testing

Rebreya Gen focused tests cover:

- draft schema normalization and migration boundary;
- five-denomination price conversion and fractional-copper rejection;
- Token resolution, Actor ownership, and GM override;
- world, compendium, and embedded Item drops;
- duplicate-source quantity increment;
- debounced save, forced close/switch flush, reopen restoration, and revision conflict;
- GM discovery of every non-empty Actor draft;
- stale source presentation and purchase blocking;
- buy-button states and pending transaction-ID reuse;
- exactly one panel-tool registration through the Rebreya Main API.

Rebreya Main focused tests cover:

- external panel-tool registration, ownership collision, idempotence, removal, and record/array rendering;
- exact basket payload validation and sender authorization;
- authoritative UUID re-resolution and detached ItemData sanitization;
- wallet conversion including `ep`, normalized remainder, insufficient funds, and a zero-price basket;
- successful multi-row commit;
- duplicate transaction replay and changed-fingerprint conflict;
- failure before Item creation, partial/lost Item acknowledgement, currency failure, lost currency acknowledgement, compensation, compensation failure, and recovery after every persisted phase;
- proof that source documents and unrelated Actor items are never mutated or deleted.

Before completion, each repository runs its focused owner tests and its existing full test/check suite once on the final unchanged HEAD. Rebreya Main public API documentation and the relevant `docs/function-passport.md` sections are updated with every new or changed method.

## Non-goals

This feature does not implement vendors, stock limits, approval queues, discounts, taxes, selling, order history UI, remote catalogs, Item-source consumption, live collaborative cursors, or automatic merging into existing Actor items. It does not move the purchase window into Rebreya Main or create a second Rebreya scene-control panel.
