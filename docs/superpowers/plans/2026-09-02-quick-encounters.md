# Quick Encounters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a durable, GM-owned, two-round quick-encounter tool that receives player ability links from Foundry chat and lets the GM spend the remaining difficulty on imported enemy actions.

**Architecture:** Keep pricing and phase transitions in pure JavaScript, persist a versioned event-reduced snapshot in one hidden world setting, and isolate Foundry/dnd5e 5.2.x document access in one adapter. A dedicated ApplicationV2 renders the approved two-column tree UI; the existing composition root only registers the setting, hook, keybinding, scene-control tool, and public API.

**Tech Stack:** Foundry VTT 13 ApplicationV2 and Hooks, dnd5e 5.2.5 Activity API, native ES modules, Node.js `node:test`, existing Rebreya Gen CSS conventions.

**Spec:** `docs/superpowers/specs/2026-09-02-quick-encounters-design.md`

## Global Constraints

- Foundry compatibility remains `minimum: 13`, `verified: 13`.
- The implemented and live-tested dnd5e range is `>=5.2.0 <5.3.0`; other versions return an explicit unsupported-version result instead of reading guessed fields.
- Bump `module.json` from `1.5.9` to `1.6.0` in the first implementation commit; no client-delivered change may remain on `1.5.9`.
- Starting difficulty is entered by the GM. Never derive it from CR, XP, party level, or enemy count.
- Enemy action prices are the absolute set `4`, `10`, `15`, `20`; they are not fractions of difficulty.
- Player resource prices exactly follow the approved Golkrand table, including half-point magic-item charges and encounter-ending level 7–9 spells.
- Preserve all existing API keys, Hook signatures, settings, generated pack data, and unrelated dirty-worktree files.
- Do not add React, TypeScript, templates, a bundler, sockets, Combat documents, automatic HP mutation, or automatic damage application.
- Use a public dnd5e `Activity.use()` call only after resolving `flags.dnd5e.activity.uuid` or an Activity from the stored Item snapshot.
- Run focused tests during Tasks 1–6. Run the complete repository verification once in Task 7 after HEAD stops changing.

## File Structure

| File | Responsibility |
|---|---|
| `scripts/quick-encounter/quick-encounter-rules.mjs` | Pure player-resource pricing, dice averages, party HP baseline, and enemy action category selection. |
| `scripts/quick-encounter/quick-encounter-state.mjs` | Session schema, event names, reducer, phase invariants, deduplication, and archive compaction. |
| `scripts/quick-encounter/quick-encounter-store.mjs` | Hidden world-setting registration, serialized writes, revisioning, load recovery, and takeover checks. |
| `scripts/quick-encounter/quick-encounter-dnd5e-adapter.mjs` | Drop resolution, group expansion, chat submission extraction, actor/action snapshots, and Activity execution. |
| `scripts/quick-encounter/quick-encounter-app.mjs` | ApplicationV2 window, two-column tree rendering, drag/drop, icon actions, and phase controls. |
| `scripts/quick-encounter/quick-encounter-integration.mjs` | Singleton store/app lifecycle, createChatMessage routing, system capability check, and opening function. |
| `scripts/rebreya-gen.mjs` | Composition-root imports, public API additions, scene tool, init call, and keybinding. |
| `styles/rebreya-gen.css` | Scoped responsive quick-encounter styles. |
| `module.json` | `1.6.0` client-cache version. |
| `README.md` | GM workflow and public macro call. |
| `tests/quick-encounter-rules.test.mjs` | Exact rule-table and action-category behavior. |
| `tests/quick-encounter-state.test.mjs` | Phase flow, budgets, idempotency, compensation, and completion. |
| `tests/quick-encounter-store.test.mjs` | Persistence, revision, archive cap, write serialization, recovery, and takeover. |
| `tests/quick-encounter-dnd5e-adapter.test.mjs` | Complete dnd5e 5.2.5 fixtures for chat flags, groups, resources, actions, and Activity use. |
| `tests/quick-encounter-app.test.mjs` | Semantic UI rendering, responsive structure, icon accessibility, and event delegation. |
| `tests/quick-encounter-integration.test.mjs` | Hook ownership, public registration, scene tool, keybinding, manifest, and no duplicate registration. |

---

### Task 1: Pure Golkrand Rules and Release Version

**Files:**
- Create: `tests/quick-encounter-rules.test.mjs`
- Create: `scripts/quick-encounter/quick-encounter-rules.mjs`
- Modify: `module.json:4`
- Modify: `tests/purchase-panel-registration.test.mjs:113-118`

**Interfaces:**
- Consumes: Neutral values only; no Foundry globals.
- Produces: `pricePlayerResource(resource)`, `averageFormula(formula)`, `medianPartyMaxHP(party)`, `classifyEnemyAction(action, party)`.
- `pricePlayerResource` returns `{ difficultyReduction, endsEncounter, requiresReview, rule, reason }`.
- `classifyEnemyAction` returns `{ cost, tier, approximate, reason, metrics }`, where `cost` is one of `4 | 10 | 15 | 20`.

- [ ] **Step 1: Write failing rule-table tests with hand-derived values**

Create `tests/quick-encounter-rules.test.mjs` with table-driven literal expectations:

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  averageFormula,
  classifyEnemyAction,
  medianPartyMaxHP,
  pricePlayerResource
} from "../scripts/quick-encounter/quick-encounter-rules.mjs";

test("Golkrand player resources use the exact approved reductions", () => {
  const cases = [
    [{ kind: "feature", usesMax: 2, recoveryPeriods: ["sr", "lr"] }, 6, false],
    [{ kind: "feature", usesMax: 1, recoveryPeriods: ["lr"] }, 18, false],
    [{ kind: "feature", usesMax: 4, proficiencyBonus: 4, recoveryPeriods: ["lr"] }, 3, false],
    [{ kind: "magic-item", spentCharges: 1 }, 0.5, false],
    [{ kind: "magic-item", spentCharges: 5 }, 2.5, false],
    [{ kind: "magic-item", dawnOnce: true }, 9, false],
    [{ kind: "spell", spellLevel: 1 }, 1, false],
    [{ kind: "spell", spellLevel: 2 }, 2, false],
    [{ kind: "spell", spellLevel: 3 }, 3, false],
    [{ kind: "spell", spellLevel: 4 }, 5, false],
    [{ kind: "spell", spellLevel: 5 }, 6, false],
    [{ kind: "spell", spellLevel: 6 }, 9, false],
    [{ kind: "spell", spellLevel: 7 }, 0, true],
    [{ kind: "spell", spellLevel: 9 }, 0, true]
  ];

  for (const [resource, difficultyReduction, endsEncounter] of cases) {
    assert.deepEqual(
      { difficultyReduction: pricePlayerResource(resource).difficultyReduction,
        endsEncounter: pricePlayerResource(resource).endsEncounter },
      { difficultyReduction, endsEncounter }
    );
  }
});

test("ambiguous resources require GM pricing instead of inventing a reduction", () => {
  assert.deepEqual(pricePlayerResource({ kind: "unknown" }), {
    difficultyReduction: null,
    endsEncounter: false,
    requiresReview: true,
    rule: "unclassified",
    reason: "Не удалось доказательно определить стоимость ресурса."
  });
});

test("dice averages support the imported action formulas used by the examples", () => {
  assert.equal(averageFormula("2d8 + 4"), 13);
  assert.equal(averageFormula("4d12 + 9"), 35);
  assert.equal(averageFormula("12d10"), 66);
});

test("Golkrand examples classify to absolute 4 10 15 20 prices", () => {
  const party = [{ maxHP: 90 }, { maxHP: 100 }, { maxHP: 110 }, { maxHP: 120 }, { maxHP: 130 }];
  const cases = [
    [{ name: "Лук", damageFormula: "2d8+4", targetCount: 1 }, 4],
    [{ name: "Размашистый удар", damageFormula: "4d12+9", targetCount: 1, melee: true }, 10],
    [{ name: "Драконий укус", damageFormula: "4d10+10", targetCount: 1, melee: true }, 10],
    [{ name: "Камень", damageFormula: "4d10+6", targetCount: 1, ranged: true, heavy: true }, 15],
    [{ name: "Электрическое дыхание", damageFormula: "12d10", targetCount: 2, area: true, recharge: true }, 20],
    [{ name: "Обвал", damageFormula: "10d10", targetCount: 5, area: true, changesScene: true }, 20]
  ];
  for (const [action, cost] of cases) assert.equal(classifyEnemyAction(action, party).cost, cost);
});

test("missing HP uses the level estimate and marks the category approximate", () => {
  assert.equal(medianPartyMaxHP([{ level: 5 }, { level: 5 }]).value, 38);
  assert.equal(classifyEnemyAction({ damageFormula: "2d10", targetCount: 1 }, [{ level: 5 }]).approximate, true);
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `node --test tests/quick-encounter-rules.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `quick-encounter-rules.mjs`. This proves the test is exercising the new production boundary.

- [ ] **Step 3: Implement the minimal pure rules module**

Create `scripts/quick-encounter/quick-encounter-rules.mjs` with these exact exported constants and branches:

```js
const SPELL_REDUCTIONS = Object.freeze({ 1: 1, 2: 2, 3: 3, 4: 5, 5: 6, 6: 9 });
const ACTION_COSTS = Object.freeze([4, 10, 15, 20]);

function priced(difficultyReduction, endsEncounter, rule, reason) {
  return { difficultyReduction, endsEncounter, requiresReview: false, rule, reason };
}

function buildEnemyActionReason({ expectedDamage, ratio, targetCount, action, cost }) {
  const traits = [
    `${expectedDamage} среднего урона`,
    `${Math.round(ratio * 100)}% опорных HP`,
    `${targetCount} цел.`,
    action.multiattack ? "мультиатака" : "",
    action.recharge ? "перезарядка" : "",
    action.changesScene ? "меняет сцену" : ""
  ].filter(Boolean).join(", ");
  return `${cost} СЛ: ${traits}.`;
}

export function pricePlayerResource(resource = {}) {
  const kind = String(resource.kind ?? "unknown");
  const spellLevel = Number(resource.spellLevel ?? 0);
  if (kind === "spell" && spellLevel >= 7 && spellLevel <= 9) {
    return priced(0, true, "spell-7-9", `Заклинание ${spellLevel} уровня завершает энкаунтер.`);
  }
  if (kind === "spell" && SPELL_REDUCTIONS[spellLevel]) {
    return priced(SPELL_REDUCTIONS[spellLevel], false, `spell-${spellLevel}`, `Заклинание ${spellLevel} уровня.`);
  }
  if (kind === "magic-item" && resource.dawnOnce === true) {
    return priced(9, false, "magic-item-dawn", "Предмет восстанавливается на рассвете.");
  }
  if (kind === "magic-item" && Number(resource.spentCharges) > 0) {
    return priced(Number(resource.spentCharges) / 2, false, "magic-item-charges", "Половина потраченных зарядов.");
  }
  const usesMax = Number(resource.usesMax ?? 0);
  const periods = new Set(resource.recoveryPeriods ?? []);
  if (kind === "feature" && usesMax > 0 && usesMax === Number(resource.proficiencyBonus)) {
    return priced(3, false, "proficiency-uses", "Число использований равно бонусу мастерства.");
  }
  if (kind === "feature" && usesMax >= 1 && usesMax <= 2 && periods.has("sr")) {
    return priced(6, false, "short-rest", "Одно-два применения за короткий или продолжительный отдых.");
  }
  if (kind === "feature" && usesMax >= 1 && usesMax <= 2 && periods.has("lr")) {
    return priced(18, false, "long-rest", "Одно-два применения только за продолжительный отдых.");
  }
  return { difficultyReduction: null, endsEncounter: false, requiresReview: true,
    rule: "unclassified", reason: "Не удалось доказательно определить стоимость ресурса." };
}

export function averageFormula(formula) {
  const pattern = /([+-]?)\s*(?:(\d*)d(\d+)|(\d+(?:\.\d+)?))/gi;
  let total = 0;
  let matched = false;
  for (const match of String(formula ?? "").matchAll(pattern)) {
    matched = true;
    const sign = match[1] === "-" ? -1 : 1;
    if (match[3]) total += sign * Number(match[2] || 1) * (Number(match[3]) + 1) / 2;
    else total += sign * Number(match[4]);
  }
  return matched && Number.isFinite(total) ? Math.max(0, total) : 0;
}

export function medianPartyMaxHP(party = []) {
  let approximate = false;
  const values = party.map(member => {
    const maxHP = Number(member?.maxHP);
    if (Number.isFinite(maxHP) && maxHP > 0) return maxHP;
    approximate = true;
    return 8 + 6 * Math.max(1, Number(member?.level) || 1);
  }).sort((a, b) => a - b);
  if (!values.length) return { value: 14, approximate: true };
  const middle = Math.floor(values.length / 2);
  const value = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return { value, approximate };
}

export function classifyEnemyAction(action = {}, party = []) {
  const hp = medianPartyMaxHP(party);
  const attackDamage = (action.attacks ?? []).reduce(
    (sum, attack) => sum + averageFormula(attack.damageFormula), 0
  );
  const expectedDamage = Math.max(averageFormula(action.damageFormula), attackDamage);
  const ratio = expectedDamage / Math.max(1, hp.value);
  const targetCount = Math.max(1, Number(action.targetCount) || 1);
  let cost = 4;
  if (action.multiattack || (action.attacks?.length ?? 0) > 1 || ratio >= 0.15) cost = 10;
  if (ratio >= 0.35 || (action.ranged && action.heavy && ratio >= 0.25) || action.incapacitating) cost = 15;
  if (action.area && targetCount >= 2) cost = Math.max(cost, 15);
  if (targetCount >= 3 || action.changesScene || (action.area && targetCount >= 2 && action.recharge)) cost = 20;
  if (action.area && targetCount >= 2 && ratio >= 0.25) cost = 20;
  return {
    cost,
    tier: ACTION_COSTS.indexOf(cost),
    approximate: hp.approximate,
    reason: buildEnemyActionReason({ expectedDamage, ratio, targetCount, action, cost }),
    metrics: { expectedDamage, hpBaseline: hp.value, damageRatio: ratio, targetCount }
  };
}
```

Implement `averageFormula` with one `/(\d*)d(\d+)|([+-]?\s*\d+(?:\.\d+)?)/gi` scan. Sum dice as `count * (faces + 1) / 2`, sum constants, and return `0` for an unparseable formula. In `classifyEnemyAction`, compute total damage across `action.damageFormula` plus `action.attacks[].damageFormula`; then apply the six ordered classifier rules from the spec. Treat `heavy: true` as the explicit adapter signal for the 15-point heavy ranged branch.

- [ ] **Step 4: Verify GREEN and run the mutation check**

Run: `node --test tests/quick-encounter-rules.test.mjs`

Expected: 5 passing tests. Temporarily changing spell level 4 from `5` to `4`, changing the bow cost from `4`, or removing the AoE/recharge promotion must make at least one test fail; restore the correct code after each check.

- [ ] **Step 5: Bump the release version and update the existing manifest assertion**

Change `module.json` to:

```json
"version": "1.6.0"
```

Change the existing assertion in `tests/purchase-panel-registration.test.mjs` to `assert.equal(manifest.version, "1.6.0")`. Validate JSON with:

```powershell
Get-Content -Raw module.json | ConvertFrom-Json | Select-Object id,version
```

Expected: `rebreya-gen`, `1.6.0`.

- [ ] **Step 6: Commit the rules slice**

```powershell
git add module.json tests/purchase-panel-registration.test.mjs tests/quick-encounter-rules.test.mjs scripts/quick-encounter/quick-encounter-rules.mjs
git commit -m "feat: add quick encounter rules"
```

---

### Task 2: Event-Reduced Session State

**Files:**
- Create: `tests/quick-encounter-state.test.mjs`
- Create: `scripts/quick-encounter/quick-encounter-state.mjs`

**Interfaces:**
- Consumes: Priced player submissions and enemy action snapshots from Task 1/Task 4.
- Produces: `QUICK_ENCOUNTER_SCHEMA_VERSION`, `QUICK_ENCOUNTER_EVENTS`, `createQuickEncounterSession(input)`, `reduceQuickEncounter(state, event, context)`, `compactCompletedSession(state)`.
- State phases are exactly `draft`, `round-1-players`, `round-1-response`, `round-2-players`, `round-2-response`, `complete`.

- [ ] **Step 1: Write failing state-transition tests**

Create literal tests that name the break each catches:

```js
import assert from "node:assert/strict";
import test from "node:test";
import {
  createQuickEncounterSession,
  reduceQuickEncounter
} from "../scripts/quick-encounter/quick-encounter-state.mjs";

const context = { actorUserId: "gm-1", ownerActive: true, now: 1000 };
const start = () => createQuickEncounterSession({
  id: "qe-1", ownerUserId: "gm-1", initialDifficulty: 30,
  party: [{ actorUuid: "Actor.hero", name: "Hero", maxHP: 40 }],
  enemies: [{ actorUuid: "Actor.ogre", name: "Ogre",
    actions: [{ id: "Activity.club", name: "Club", cost: 10 }] }], createdAt: 900
});

test("accepted player submissions reduce permanent difficulty once", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "queue", type: "SUBMISSION_QUEUED",
    submission: { id: "Message.m1:Actor.hero.Item.i1", difficultyReduction: 6 } }, context);
  state = reduceQuickEncounter(state, { eventId: "accept", type: "SUBMISSION_ACCEPTED",
    submissionId: "Message.m1:Actor.hero.Item.i1" }, context);
  const duplicate = reduceQuickEncounter(state, { eventId: "accept", type: "SUBMISSION_ACCEPTED",
    submissionId: "Message.m1:Actor.hero.Item.i1" }, context);
  assert.equal(state.currentDifficulty, 24);
  assert.deepEqual(duplicate, state);
});

test("response purchases spend phase budget without changing permanent difficulty", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "players-done", type: "PLAYER_PHASE_ENDED" }, context);
  state = reduceQuickEncounter(state, { eventId: "pending", type: "ENEMY_ACTION_PENDING",
    purchaseId: "purchase-1", actionId: "Activity.bite", cost: 10 }, context);
  state = reduceQuickEncounter(state, { eventId: "commit", type: "ENEMY_ACTION_COMMITTED",
    purchaseId: "purchase-1", resultMessageUuid: "ChatMessage.attack" }, context);
  assert.equal(state.currentDifficulty, 30);
  assert.equal(state.responseBudget, 20);
});

test("the same affordable enemy action can be purchased repeatedly", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "players-done", type: "PLAYER_PHASE_ENDED" }, context);
  for (const index of [1, 2, 3, 4]) {
    state = reduceQuickEncounter(state, { eventId: `pending-${index}`, type: "ENEMY_ACTION_PENDING",
      purchaseId: `bow-${index}`, actionId: "Activity.bow", cost: 4 }, context);
    state = reduceQuickEncounter(state, { eventId: `commit-${index}`, type: "ENEMY_ACTION_COMMITTED",
      purchaseId: `bow-${index}`, resultMessageUuid: `ChatMessage.bow-${index}` }, context);
  }
  assert.equal(state.responseBudget, 14);
  assert.equal(Object.values(state.purchases).filter(purchase => purchase.status === "committed").length, 4);
});

test("two response phases complete the encounter", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "p1", type: "PLAYER_PHASE_ENDED" }, context);
  state = reduceQuickEncounter(state, { eventId: "r1", type: "RESPONSE_PHASE_ENDED" }, context);
  state = reduceQuickEncounter(state, { eventId: "p2", type: "PLAYER_PHASE_ENDED" }, context);
  state = reduceQuickEncounter(state, { eventId: "r2", type: "RESPONSE_PHASE_ENDED" }, context);
  assert.equal(state.phase, "complete");
  assert.equal(state.status, "completed");
});

test("starting requires positive difficulty one party member and one enemy", () => {
  const invalidCases = [
    { ...start(), initialDifficulty: 0, currentDifficulty: 0 },
    { ...start(), party: [] },
    { ...start(), enemies: [] }
  ];
  for (const [index, state] of invalidCases.entries()) {
    assert.throws(() => reduceQuickEncounter(state,
      { eventId: `invalid-${index}`, type: "SESSION_STARTED" }, context), /начать/i);
  }
});

test("level seven spell and zero difficulty complete early", () => {
  let spell = reduceQuickEncounter(start(), { eventId: "start-spell", type: "SESSION_STARTED" }, context);
  spell = reduceQuickEncounter(spell, { eventId: "queue-spell", type: "SUBMISSION_QUEUED",
    submission: { id: "spell-7", difficultyReduction: 0, endsEncounter: true } }, context);
  spell = reduceQuickEncounter(spell, { eventId: "accept-spell", type: "SUBMISSION_ACCEPTED",
    submissionId: "spell-7" }, context);
  assert.equal(spell.phase, "complete");

  let zero = createQuickEncounterSession({ ...start(), id: "qe-zero", initialDifficulty: 6, currentDifficulty: 6 });
  zero = reduceQuickEncounter(zero, { eventId: "start-zero", type: "SESSION_STARTED" }, context);
  zero = reduceQuickEncounter(zero, { eventId: "queue-zero", type: "SUBMISSION_QUEUED",
    submission: { id: "feature-6", difficultyReduction: 6 } }, context);
  zero = reduceQuickEncounter(zero, { eventId: "accept-zero", type: "SUBMISSION_ACCEPTED",
    submissionId: "feature-6" }, context);
  assert.equal(zero.currentDifficulty, 0);
  assert.equal(zero.phase, "complete");
});

test("reverting an accepted submission creates a compensating increase", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "queue", type: "SUBMISSION_QUEUED",
    submission: { id: "feature-6", difficultyReduction: 6 } }, context);
  state = reduceQuickEncounter(state, { eventId: "accept", type: "SUBMISSION_ACCEPTED",
    submissionId: "feature-6" }, context);
  state = reduceQuickEncounter(state, { eventId: "revert", type: "SUBMISSION_REVERTED",
    submissionId: "feature-6" }, context);
  assert.equal(state.currentDifficulty, 30);
  assert.equal(state.submissions["feature-6"].status, "reverted");
});

test("an action above the response budget is rejected without mutation", () => {
  let state = createQuickEncounterSession({ ...start(), id: "qe-budget", initialDifficulty: 8, currentDifficulty: 8 });
  state = reduceQuickEncounter(state, { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "players-done", type: "PLAYER_PHASE_ENDED" }, context);
  const rejected = reduceQuickEncounter(state, { eventId: "too-expensive", type: "ENEMY_ACTION_PENDING",
    purchaseId: "purchase-10", actionId: "Activity.bite", cost: 10 }, context);
  assert.deepEqual(rejected, state);
});

test("a non-owner cannot mutate and an inactive owner permits explicit takeover", () => {
  const state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  assert.throws(() => reduceQuickEncounter(state, { eventId: "bad", type: "PLAYER_PHASE_ENDED" },
    { ...context, actorUserId: "gm-2" }), /владелец/i);
  const taken = reduceQuickEncounter(state, { eventId: "takeover", type: "OWNER_TAKEN_OVER",
    ownerUserId: "gm-2" }, { ...context, actorUserId: "gm-2", ownerActive: false });
  assert.equal(taken.ownerUserId, "gm-2");
});

test("an unpriced submission cannot apply until the GM assigns a half-step price", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "queue", type: "SUBMISSION_QUEUED",
    submission: { id: "unknown", difficultyReduction: null, requiresReview: true } }, context);
  assert.deepEqual(reduceQuickEncounter(state, { eventId: "bad-accept", type: "SUBMISSION_ACCEPTED",
    submissionId: "unknown" }, context), state);
  state = reduceQuickEncounter(state, { eventId: "price", type: "SUBMISSION_PRICED",
    submissionId: "unknown", difficultyReduction: 2.5 }, context);
  state = reduceQuickEncounter(state, { eventId: "accept", type: "SUBMISSION_ACCEPTED",
    submissionId: "unknown" }, context);
  assert.equal(state.currentDifficulty, 27.5);
});

test("duplicate submission ids and response-phase timing are deterministic", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "queue-1", type: "SUBMISSION_QUEUED",
    submission: { id: "same", difficultyReduction: 6 } }, context);
  const duplicate = reduceQuickEncounter(state, { eventId: "queue-2", type: "SUBMISSION_QUEUED",
    submission: { id: "same", difficultyReduction: 18 } }, context);
  assert.equal(Object.keys(duplicate.submissions).length, 1);
  assert.equal(duplicate.submissions.same.difficultyReduction, 6);

  state = reduceQuickEncounter(state, { eventId: "players-done", type: "PLAYER_PHASE_ENDED" }, context);
  state = reduceQuickEncounter(state, { eventId: "queue-response", type: "SUBMISSION_QUEUED",
    submission: { id: "next-round", difficultyReduction: 3 } }, context);
  assert.equal(state.submissions["next-round"].availableRound, 2);
});

test("draft enemy actions can be repriced and manual environment actions added", () => {
  let state = start();
  state = reduceQuickEncounter(state, { eventId: "reprice", type: "ENEMY_ACTION_REPRICED",
    enemyUuid: "Actor.ogre", actionId: "Activity.club", cost: 15 }, context);
  state = reduceQuickEncounter(state, { eventId: "manual", type: "MANUAL_ACTION_ADDED",
    enemyUuid: "environment", action: { id: "manual-collapse", name: "Обвал", cost: 20 } }, context);
  assert.equal(state.enemies.find(enemy => enemy.actorUuid === "Actor.ogre").actions[0].cost, 15);
  assert.equal(state.enemies.find(enemy => enemy.actorUuid === "environment").actions[0].cost, 20);
});
```

- [ ] **Step 2: Run the state test and verify RED**

Run: `node --test tests/quick-encounter-state.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for the new state module.

- [ ] **Step 3: Implement the schema and reducer**

Define immutable event names:

```js
export const QUICK_ENCOUNTER_EVENTS = Object.freeze({
  SESSION_STARTED: "SESSION_STARTED",
  PARTY_SET: "PARTY_SET",
  ENEMY_ADDED: "ENEMY_ADDED",
  DIFFICULTY_SET: "DIFFICULTY_SET",
  SUBMISSION_QUEUED: "SUBMISSION_QUEUED",
  SUBMISSION_PRICED: "SUBMISSION_PRICED",
  SUBMISSION_ACCEPTED: "SUBMISSION_ACCEPTED",
  SUBMISSION_REMOVED: "SUBMISSION_REMOVED",
  SUBMISSION_REVERTED: "SUBMISSION_REVERTED",
  ENEMY_REMOVED: "ENEMY_REMOVED",
  ENEMY_ACTION_REPRICED: "ENEMY_ACTION_REPRICED",
  MANUAL_ACTION_ADDED: "MANUAL_ACTION_ADDED",
  PLAYER_PHASE_ENDED: "PLAYER_PHASE_ENDED",
  ENEMY_ACTION_PENDING: "ENEMY_ACTION_PENDING",
  ENEMY_ACTION_COMMITTED: "ENEMY_ACTION_COMMITTED",
  ENEMY_ACTION_CANCELLED: "ENEMY_ACTION_CANCELLED",
  RESPONSE_PHASE_ENDED: "RESPONSE_PHASE_ENDED",
  OWNER_TAKEN_OVER: "OWNER_TAKEN_OVER",
  SESSION_COMPLETED: "SESSION_COMPLETED"
});
```

`reduceQuickEncounter` must:

1. Reject events without a non-empty `eventId`.
2. Return the original state object when `processedEventIds` already includes `eventId`.
3. Return the original state object when `SUBMISSION_QUEUED` contains a submission id already present, even if the event id differs.
4. Reject mutations when `context.actorUserId !== state.ownerUserId`, except valid takeover with `context.ownerActive === false`.
5. Clone arrays/records before changes.
6. Append a compact event ledger entry and `eventId` only after a successful transition.
7. Set a purchase to `pending` without spending; spend exactly once on `committed`; spend nothing on `cancelled`.
8. Permit repeated purchases of one action when each purchase has a unique `purchaseId` and the remaining budget covers it.
9. Clamp `currentDifficulty` and `responseBudget` to zero.
10. Queue submissions received in response phases with `availableRound` set to the next player round.
11. Complete immediately for an accepted `endsEncounter` submission or zero current difficulty.
12. Reject acceptance while `difficultyReduction === null`; `SUBMISSION_PRICED` must set a non-negative half-step first.
13. Allow enemy removal, action repricing, and manual environment actions only in `draft`; preserve used action snapshots after start.
14. Reject `SESSION_STARTED` unless difficulty is positive and both party and enemy arrays are non-empty.

- [ ] **Step 4: Verify GREEN**

Run: `node --test tests/quick-encounter-rules.test.mjs tests/quick-encounter-state.test.mjs`

Expected: all rule and state tests pass with no warnings.

- [ ] **Step 5: Commit the state slice**

```powershell
git add tests/quick-encounter-state.test.mjs scripts/quick-encounter/quick-encounter-state.mjs
git commit -m "feat: model quick encounter phases"
```

---

### Task 3: Durable World Store and Recovery

**Files:**
- Create: `tests/quick-encounter-store.test.mjs`
- Create: `scripts/quick-encounter/quick-encounter-store.mjs`

**Interfaces:**
- Consumes: `reduceQuickEncounter`, `compactCompletedSession` from Task 2.
- Produces: `QUICK_ENCOUNTER_SETTING_KEY`, `DEFAULT_QUICK_ENCOUNTER_STORE`, `registerQuickEncounterSetting()`, `QuickEncounterStore`.
- `QuickEncounterStore` constructor accepts `{ settings, users, currentUser, now, createId }` for real behavior with deterministic tests.
- Public methods: `load()`, `createDraft(input)`, `dispatch(event)`, `takeover()`, `clearArchive()`, `subscribe(listener)`.

- [ ] **Step 1: Write failing real-store behavior tests**

Use an in-memory settings fake that actually stores values rather than asserting calls:

```js
function settingsFixture(initial = { schemaVersion: 1, revision: 0, active: null, archive: [] }) {
  let value = structuredClone(initial);
  return {
    get: () => structuredClone(value),
    set: async (_module, _key, next) => { value = structuredClone(next); return value; },
    read: () => structuredClone(value)
  };
}

test("serialized dispatch persists increasing revisions without dropping events", async () => {
  const settings = settingsFixture();
  const store = new QuickEncounterStore({ settings, currentUser: () => ({ id: "gm-1", isGM: true }),
    users: () => [{ id: "gm-1", active: true }], now: () => 1000, createId: () => "qe-1" });
  await store.createDraft({ initialDifficulty: 30, party: [], enemies: [] });
  await Promise.all([
    store.dispatch({ eventId: "difficulty", type: "DIFFICULTY_SET", value: 40 }),
    store.dispatch({ eventId: "party", type: "PARTY_SET", party: [{ actorUuid: "Actor.hero" }] })
  ]);
  assert.equal(settings.read().revision, 3);
  assert.equal(settings.read().active.initialDifficulty, 40);
  assert.equal(settings.read().active.party.length, 1);
});
```

Add literal tests for:

- registering `scope: "world"`, `config: false`, `type: Object`, schema version 1;
- loading a missing/malformed value as the exact default;
- restoring missing UUID snapshots without deleting them;
- archiving a completed session and retaining exactly the newest 50;
- refusing archive clear and writes for non-GM users;
- allowing takeover only when the recorded owner is inactive;
- notifying subscribers only after a successful persisted write;
- leaving the last persisted snapshot intact when `settings.set` rejects.

- [ ] **Step 2: Run the store test and verify RED**

Run: `node --test tests/quick-encounter-store.test.mjs`

Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `quick-encounter-store.mjs`.

- [ ] **Step 3: Implement registration and queued persistence**

Use this setting shape:

```js
export const QUICK_ENCOUNTER_SETTING_KEY = "quickEncounterStore";
export const DEFAULT_QUICK_ENCOUNTER_STORE = Object.freeze({
  schemaVersion: 1,
  revision: 0,
  active: null,
  archive: []
});

export function registerQuickEncounterSetting(settings = globalThis.game?.settings) {
  settings?.register?.("rebreya-gen", QUICK_ENCOUNTER_SETTING_KEY, {
    name: "Quick encounter state",
    hint: "Durable active quick encounter and recent history.",
    scope: "world",
    config: false,
    type: Object,
    default: structuredClone(DEFAULT_QUICK_ENCOUNTER_STORE)
  });
}
```

Implement the store write queue as a promise chain that catches a failed write without poisoning later writes:

```js
#enqueue(operation) {
  const run = this.#writeQueue.then(operation, operation);
  this.#writeQueue = run.catch(() => undefined);
  return run;
}
```

Every queued operation must reload the current setting inside the queue, apply exactly one change, increment `revision`, persist, then publish the persisted clone. Archive compaction calls `compactCompletedSession` and slices `archive.slice(-49)` before appending the new entry.

- [ ] **Step 4: Verify GREEN**

Run: `node --test tests/quick-encounter-state.test.mjs tests/quick-encounter-store.test.mjs`

Expected: all state/store tests pass, including concurrent `Promise.all` dispatch.

- [ ] **Step 5: Commit the durable store**

```powershell
git add tests/quick-encounter-store.test.mjs scripts/quick-encounter/quick-encounter-store.mjs
git commit -m "feat: persist quick encounter sessions"
```

---

### Task 4: dnd5e 5.2.5 Adapter for Groups, Chat, and Activities

**Files:**
- Create: `tests/quick-encounter-dnd5e-adapter.test.mjs`
- Create: `scripts/quick-encounter/quick-encounter-dnd5e-adapter.mjs`

**Interfaces:**
- Consumes: dnd5e 5.2.5 Actor, Item, Activity, ChatMessage, TokenDocument; `FoundryActorAdapter.fromActor`; Task 1 pricing.
- Produces: `supportsQuickEncounterSystem(system)`, `resolveDroppedActor(dropData)`, `snapshotPartyGroup(groupActor)`, `snapshotEnemyActor(actor, party)`, `submissionFromChatMessage(message, session)`, `executeEnemyAction(action, dependencies)`.
- All returned objects are structured-cloneable neutral data.

- [ ] **Step 1: Write complete dnd5e fixtures and failing adapter tests**

Fixtures must mirror the used 5.2.5 fields, including both Item and Activity uses:

```js
function itemFixture({ id = "item-1", uuid = "Actor.hero.Item.item-1", type = "feat",
  level = 0, uses = { max: 1, spent: 0, recovery: [{ period: "lr", type: "recoverAll" }] },
  activities = [] } = {}) {
  return {
    id, uuid, name: "Ability", img: "ability.webp", type, isOwner: true,
    system: { level, uses, activities: new Map(activities.map(activity => [activity.id, activity])) }
  };
}

function messageFixture({ actorId = "hero", itemUuid = "Actor.hero.Item.item-1",
  activityUuid = "Actor.hero.Item.item-1.Activity.use", content = "" } = {}) {
  return {
    id: "m1", uuid: "ChatMessage.m1", speaker: { actor: actorId }, user: { id: "player-1" }, content,
    flags: { dnd5e: { messageType: "usage",
      item: { type: "feat", id: "item-1", uuid: itemUuid },
      activity: { type: "utility", id: "use", uuid: activityUuid } } },
    getFlag(scope, path) {
      return String(path).split(".").reduce((value, key) => value?.[key], this.flags?.[scope]);
    }
  };
}
```

Add tests proving:

1. `supportsQuickEncounterSystem({ id: "dnd5e", version: "5.2.5" })` is supported, `5.1.9` and `5.3.0` are unsupported-version, and another system is unsupported-system.
2. A dnd5e group expands `system.members`; a missing member resolves by UUID; empty direct members fall back to `game.rebreyaMain.getGroupContext({ groupActorId })`.
3. A Token drop resolves its Actor; Actor UUID and compendium drops resolve through the injected `fromUuid`/packs boundary.
4. `flags.dnd5e.item.uuid` and `flags.dnd5e.activity.uuid` take precedence over content parsing.
5. A plain `@UUID[Actor.hero.Item.item-1]{Ability}` link resolves when no usage flags exist.
6. The speaker must be a party member; author ownership fallback is accepted only for exactly one owned member.
7. Spell, feature, PB-use, magic-charge, and dawn Items produce the neutral resource descriptors required by Task 1.
8. `snapshotEnemyActor` maps real `FoundryActorAdapter.fromActor` actions, keeps `action.id` as Activity UUID, keeps `sourceUuid` as Item UUID, calculates total damage, classifies price, and strips class instances.
9. `executeEnemyAction` calls `activity.use()` once and reports committed only for a non-void result.
10. A void result is cancelled; a thrown error is failed; neither result claims a budget commit.
11. A descriptive action calls injected `ChatMessage.create` with escaped plain text and reports committed only when a message exists.

- [ ] **Step 2: Run the adapter test and verify RED**

Run: `node --test tests/quick-encounter-dnd5e-adapter.test.mjs`

Expected: FAIL because the adapter module does not exist.

- [ ] **Step 3: Implement version and document resolution boundaries**

Implement a numeric semver tuple comparison for the narrow range; do not compare strings lexicographically:

```js
export function supportsQuickEncounterSystem(system = globalThis.game?.system) {
  if (system?.id !== "dnd5e") return { status: "unsupported-system", systemId: system?.id ?? "" };
  const [major, minor] = String(system.version ?? "0.0.0").split(".").map(Number);
  return major === 5 && minor === 2
    ? { status: "supported", systemId: "dnd5e", systemVersion: system.version }
    : { status: "unsupported-version", systemId: "dnd5e", systemVersion: system.version };
}
```

Use `TextEditor.getDragEventData(event)` in the app and pass its plain result to `resolveDroppedActor`. Resolve in this order: `dropData.uuid`, compendium `pack + id`, world Actor id, Token id.

- [ ] **Step 4: Implement chat extraction and pricing**

Resolve source UUIDs in this order:

```js
const itemUuid = message.flags?.dnd5e?.item?.uuid
  ?? message.getFlag?.("dnd5e", "item.uuid")
  ?? extractUuidLinks(message.content).find(uuid => uuid.includes(".Item."));
const activityUuid = message.flags?.dnd5e?.activity?.uuid
  ?? message.getFlag?.("dnd5e", "activity.uuid")
  ?? "";
```

Implement `extractUuidLinks` with `/@UUID\[([^\]]+)\](?:\{[^}]*\})?/g` and return captured UUIDs in message order.

Construct `submission.id` as `${message.uuid}:${item.uuid}` and return `null` for an already present id. Preserve `messageUuid`, `itemUuid`, `activityUuid`, `actorUuid`, user id, name, image, resource descriptor, pricing result, and a `chargeCountNeedsReview` boolean.

Build the neutral resource descriptor with this exact priority:

1. `item.type === "spell"` → `{ kind: "spell", spellLevel: item.system.level }`.
2. For an Item/Activity use message, prefer `activity.uses` when it has a positive max; otherwise use `item.system.uses`.
3. Normalize `uses.recovery[].period` to the literal array consumed by Task 1 (`sr`, `lr`, `dawn`).
4. Treat `weapon`, `equipment`, `consumable`, and `tool` items with uses or consumption as `magic-item`; treat `feat` as `feature`.
5. Set `dawnOnce` when the selected use source contains recovery period `dawn`.
6. Derive consumed charges from `message.flags.dnd5e.use.consumed.item[item.id]`: sum positive `delta` values whose `keyPath` is `system.uses.spent` or matches `system.activities.<activityId>.uses.spent`.
7. If the consumed flag has no matching delta, default `spentCharges` to `1` and set `chargeCountNeedsReview: true`.
8. Read proficiency bonus from `actor.system.attributes.prof`; compare it to the prepared numeric `uses.max` for the PB-use rule.

Do not read legacy `flags.dnd5e.use.itemUuid`; dnd5e 5.2.5 migrates that legacy shape to `flags.dnd5e.item.uuid`, which is the supported contract for this feature.

- [ ] **Step 5: Implement enemy snapshots and execution**

Call `FoundryActorAdapter.fromActor(actor, { team: "enemy" })`, then convert each executable action to a plain object with:

```js
{
  id: action.id,
  itemUuid: action.sourceUuid,
  activityUuid: String(action.id).includes(".Activity.") ? action.id : "",
  name: action.name,
  img: action.img || action.sourceImg,
  damageFormula: action.damageFormula,
  attacks: action.attacks?.map(({ damageFormula, targetCount }) => ({ damageFormula, targetCount })) ?? [],
  targetCount: action.targetCount || 1,
  area: ["cone", "cube", "cylinder", "line", "radius", "sphere"].includes(action.templateType),
  recharge: action.recharge?.required === true || action.rechargeTarget > 0,
  multiattack: (action.attacks?.length ?? 0) > 1,
  executable: action.executable !== false
}
```

Resolve an Activity by `activityUuid` first; otherwise resolve the Item and select `item.system.activities.get(action.activityId)` only when the snapshot has an exact activity id. Call public `await activity.use()` with no private configuration. Treat returned `{ message }`, `{ message: { uuid } }`, or any non-void ActivityUsageResults as committed; treat `undefined` as cancelled.

- [ ] **Step 6: Verify GREEN**

Run:

```powershell
node --test tests/quick-encounter-rules.test.mjs tests/quick-encounter-dnd5e-adapter.test.mjs
```

Expected: all rule/adapter cases pass without importing a real Foundry global at module top level.

- [ ] **Step 7: Commit the adapter**

```powershell
git add tests/quick-encounter-dnd5e-adapter.test.mjs scripts/quick-encounter/quick-encounter-dnd5e-adapter.mjs
git commit -m "feat: import quick encounter actions"
```

---

### Task 5: Two-Column ApplicationV2 UI

**Files:**
- Create: `tests/quick-encounter-app.test.mjs`
- Create: `scripts/quick-encounter/quick-encounter-app.mjs`
- Modify: `styles/rebreya-gen.css` after the existing encounter styles and inside the existing responsive section where applicable

**Interfaces:**
- Consumes: `QuickEncounterStore`, adapter drop snapshots, adapter action execution, and the active session schema.
- Produces: `RebreyaQuickEncounterApplication`, `renderQuickEncounterContent(session, viewContext)`, `openQuickEncounterApplication(dependencies)`.
- The app exposes `store`, `refresh(session)`, `renderContent()`, and `performLockedAction(key, operation)` for integration and honest behavior tests; it does not expose private mutation helpers.

- [ ] **Step 1: Write failing semantic UI tests**

Use the existing lightweight ApplicationV2/document stubs from `tests/encounter-simulator-ui.test.mjs`. Assert observable markup and action results:

```js
function sessionFixture() {
  return {
    id: "qe-ui", ownerUserId: "gm-1", status: "active", phase: "round-1-players",
    round: 1, initialDifficulty: 30, currentDifficulty: 24, responseBudget: null,
    party: [{ actorUuid: "Actor.hero", name: "Hero", img: "hero.webp", level: 7, maxHP: 55 }],
    submissions: {
      "ChatMessage.m1:Actor.hero.Item.surge": {
        id: "ChatMessage.m1:Actor.hero.Item.surge", actorUuid: "Actor.hero",
        itemUuid: "Actor.hero.Item.surge", name: "Всплеск действий", difficultyReduction: 6,
        status: "pending", reason: "Короткий отдых."
      }
    },
    enemies: [{
      actorUuid: "Actor.dragon", name: "Дракон", img: "dragon.webp",
      actions: [{
        id: "Actor.dragon.Item.breath.Activity.use", name: "Дыхание", cost: 20,
        reason: "20 СЛ: площадное действие с перезарядкой.", executable: true
      }]
    }],
    purchases: {}, events: [], processedEventIds: []
  };
}

test("quick encounter renders the approved two-column player and enemy trees", () => {
  const html = renderQuickEncounterContent(sessionFixture(), { owner: true, systemSupported: true });
  assert.match(html, /class="ttg-quick-encounter__columns"/);
  assert.match(html, /data-party-actor="Actor\.hero"/);
  assert.match(html, /data-submission-id="ChatMessage\.m1:Actor\.hero\.Item\.surge"/);
  assert.match(html, /data-enemy-actor="Actor\.dragon"/);
  assert.match(html, /data-enemy-action="Actor\.dragon\.Item\.breath\.Activity\.use"/);
});

test("submission icons are accessible without visible approve reject words", () => {
  const html = renderQuickEncounterContent(sessionFixture(), { owner: true, systemSupported: true });
  assert.match(html, /data-action="accept-submission"[^>]+aria-label="Учесть заявку"/);
  assert.match(html, /data-action="remove-submission"[^>]+aria-label="Убрать заявку"/);
  assert.match(html, /data-action="edit-submission"[^>]+aria-label="Изменить стоимость"/);
  assert.doesNotMatch(html, />\s*Одобрить\s*</);
  assert.doesNotMatch(html, />\s*Отклонить\s*</);
});

test("enemy actions above budget are visible and disabled", () => {
  const session = sessionFixture();
  session.phase = "round-1-response";
  session.responseBudget = 14;
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /data-enemy-action="Actor\.dragon\.Item\.breath\.Activity\.use"[^>]+disabled/);
  assert.match(html, /20 СЛ/);
});

test("non-owner view is read-only and offers takeover only for inactive owner", () => {
  const activeHtml = renderQuickEncounterContent(sessionFixture(),
    { owner: false, ownerActive: true, systemSupported: true });
  assert.doesNotMatch(activeHtml, /data-action="takeover"/);
  assert.match(activeHtml, /data-read-only="true"/);

  const inactiveHtml = renderQuickEncounterContent(sessionFixture(),
    { owner: false, ownerActive: false, systemSupported: true });
  assert.match(inactiveHtml, /data-action="takeover"/);
});

test("unsupported dnd5e version explains why start controls are disabled", () => {
  const html = renderQuickEncounterContent(sessionFixture(), {
    owner: true,
    systemSupported: false,
    systemReason: "Поддерживается dnd5e 5.2.x; обнаружена 5.3.0."
  });
  assert.match(html, /обнаружена 5\.3\.0/);
  assert.match(html, /data-action="start-encounter"[^>]+disabled/);
});

test("pending purchase remains visible after recovery without spending twice", () => {
  const session = sessionFixture();
  session.phase = "round-1-response";
  session.responseBudget = 14;
  session.purchases = { p1: { id: "p1", actionId: "Activity.breath", cost: 20, status: "pending" } };
  const html = renderQuickEncounterContent(session, { owner: true, systemSupported: true });
  assert.match(html, /data-purchase-id="p1"/);
  assert.match(html, /Ожидает решения мастера/);
  assert.match(html, />14 СЛ</);
});

test("action locking turns two simultaneous requests into one dispatch", async () => {
  const events = [];
  const app = new RebreyaQuickEncounterApplication({
    store: { dispatch: async event => { events.push(event); return event; } }
  });
  await Promise.all([
    app.performLockedAction("accept:submission-1", () => app.store.dispatch({ type: "SUBMISSION_ACCEPTED" })),
    app.performLockedAction("accept:submission-1", () => app.store.dispatch({ type: "SUBMISSION_ACCEPTED" }))
  ]);
  assert.equal(events.length, 1);
});
```

- [ ] **Step 2: Run the app test and verify RED**

Run: `node --test tests/quick-encounter-app.test.mjs`

Expected: FAIL because `quick-encounter-app.mjs` does not exist.

- [ ] **Step 3: Implement the ApplicationV2 shell and renderer**

Use the established application shape:

```js
export class RebreyaQuickEncounterApplication extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "rebreya-gen-quick-encounter-app",
    classes: ["rebreya-gen", "rebreya-quick-encounter"],
    tag: "section",
    window: { title: "Быстрый энкаунтер", icon: "fa-solid fa-bolt", resizable: true },
    position: { width: 1040, height: 760 }
  };

  constructor({ store, adapter, capability } = {}, appOptions = {}) {
    super(appOptions);
    this.store = store;
    this.adapter = adapter;
    this.capability = capability;
    this.actionLocks = new Set();
  }

  async performLockedAction(key, operation) {
    if (this.actionLocks.has(key)) return undefined;
    this.actionLocks.add(key);
    try { return await operation(); }
    finally { this.actionLocks.delete(key); }
  }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "ttg-quick-encounter";
    root.innerHTML = this.renderContent();
    root.addEventListener("click", event => { void this.onAction(event); });
    root.addEventListener("change", event => { void this.onChange(event); });
    root.addEventListener("dragover", event => this.onDragOver(event));
    root.addEventListener("dragleave", event => this.onDragLeave(event));
    root.addEventListener("drop", event => { void this.onDrop(event); });
    return root;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }
}
```

Render buttons with `type="button"`, `data-action`, `title`, `aria-label`, and Font Awesome icons. Escape every persisted name, reason, and description. Use `data-drop-zone="party"` and `data-drop-zone="enemy"` and `TextEditor.getDragEventData` before adapter resolution.

- [ ] **Step 4: Wire state mutations and safe enemy execution**

For an enemy action click:

1. Generate one `purchaseId` and dispatch `ENEMY_ACTION_PENDING`.
2. Await `executeEnemyAction`.
3. Dispatch `ENEMY_ACTION_COMMITTED` with the same `purchaseId` only on committed.
4. Dispatch `ENEMY_ACTION_CANCELLED` on cancelled or failed; show the error only to the GM.
5. Keep the click lock until the terminal event persists.

All other controls dispatch exactly one event through the store. Editing a price must validate a non-negative multiple of `0.5`; enemy manual actions must validate one of `4`, `10`, `15`, `20`.

Map UI controls to state events exactly:

- edit a pending player price → `SUBMISSION_PRICED`;
- remove an enemy in draft → `ENEMY_REMOVED`;
- raise/lower/select an enemy price in draft → `ENEMY_ACTION_REPRICED`;
- add an environment action in draft → `MANUAL_ACTION_ADDED`;
- resolve a recovered pending purchase → `ENEMY_ACTION_COMMITTED` or `ENEMY_ACTION_CANCELLED` with the original `purchaseId`.

- [ ] **Step 5: Add scoped responsive styles**

Add only selectors rooted at `.rebreya-gen .ttg-quick-encounter`. Required layout rules:

```css
.rebreya-gen .ttg-quick-encounter__columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  gap: 12px;
  min-height: 0;
}

.rebreya-gen .ttg-quick-tree__children {
  margin-inline-start: 20px;
  padding-inline-start: 12px;
  border-inline-start: 2px solid var(--color-border-light-primary);
}

.rebreya-gen .ttg-quick-icon-button:focus-visible {
  outline: 2px solid var(--color-shadow-highlight);
  outline-offset: 2px;
}

@media (max-width: 840px) {
  .rebreya-gen .ttg-quick-encounter__columns { grid-template-columns: 1fr; }
}
```

Add explicit disabled, pending, accepted, unavailable-document, dragover, and read-only states using icon/opacity/border differences in addition to color.

- [ ] **Step 6: Verify GREEN**

Run:

```powershell
node --test tests/quick-encounter-app.test.mjs tests/quick-encounter-state.test.mjs tests/quick-encounter-store.test.mjs
```

Expected: all app/state/store tests pass; rendered Russian text contains no mojibake patterns used by the existing simulator UI test.

- [ ] **Step 7: Commit the UI slice**

```powershell
git add tests/quick-encounter-app.test.mjs scripts/quick-encounter/quick-encounter-app.mjs styles/rebreya-gen.css
git commit -m "feat: add quick encounter window"
```

---

### Task 6: Chat Hook, Active GM Ownership, and Rebreya Gen Registration

**Files:**
- Create: `tests/quick-encounter-integration.test.mjs`
- Create: `scripts/quick-encounter/quick-encounter-integration.mjs`
- Modify: `scripts/rebreya-gen.mjs:1-27, 261-305, 370-436, 454-468`

**Interfaces:**
- Consumes: Tasks 3–5.
- Produces: `initializeQuickEncounterFeature()`, `handleQuickEncounterChatMessage(message)`, `openQuickEncounter()`, `canUseQuickEncounter()`, `getQuickEncounterApplication()`, and test-only `resetQuickEncounterIntegrationForTests()`.
- Adds `openQuickEncounter`, `canUseQuickEncounter`, `QuickEncounterApplication` to the existing public API without removing or renaming keys.

- [ ] **Step 1: Write failing integration tests against behavior and exported definitions**

Tests must exercise a real fake Hook registry and store, not grep source text:

```js
function hookRegistryFixture() {
  const handlers = new Map();
  return {
    on(name, handler) { const list = handlers.get(name) ?? []; list.push(handler); handlers.set(name, list); },
    count(name) { return (handlers.get(name) ?? []).length; },
    async call(name, ...args) { for (const handler of handlers.get(name) ?? []) await handler(...args); }
  };
}

function settingsRegistrationFixture() {
  const registrations = [];
  return { registrations, register(module, key, options) { registrations.push({ module, key, options }); } };
}

function storeFixture(active = { ownerUserId: "gm-1", phase: "round-1-players", submissions: {} }) {
  const events = [];
  return {
    events,
    async load() { return { active: structuredClone(active) }; },
    async dispatch(event) {
      if (event.type === "SUBMISSION_QUEUED" && active.submissions[event.submission.id]) return active;
      events.push(event);
      if (event.type === "SUBMISSION_QUEUED") active.submissions[event.submission.id] = event.submission;
      return active;
    }
  };
}

function messageFixture() {
  return { id: "m1", uuid: "ChatMessage.m1", speaker: { actor: "hero" }, user: { id: "player-1" } };
}

test("initialization registers one world setting and one createChatMessage handler", () => {
  resetQuickEncounterIntegrationForTests();
  const hooks = hookRegistryFixture();
  const settings = settingsRegistrationFixture();
  initializeQuickEncounterFeature({ hooks, settings, store: storeFixture() });
  initializeQuickEncounterFeature({ hooks, settings, store: storeFixture() });
  assert.equal(hooks.count("createChatMessage"), 1);
  assert.equal(hooks.count("updateSetting"), 1);
  assert.equal(settings.registrations.filter(entry => entry.key === "quickEncounterStore").length, 1);
});

test("only the active owner GM turns a party chat card into one queued submission", async () => {
  resetQuickEncounterIntegrationForTests();
  const store = storeFixture({ ownerUserId: "gm-1", phase: "round-1-players" });
  const dependencies = {
    store,
    currentUser: () => ({ id: "gm-1", isGM: true }),
    submissionFromChatMessage: async () => ({ id: "ChatMessage.m1:Actor.hero.Item.i1" })
  };
  await handleQuickEncounterChatMessage(messageFixture(), dependencies);
  await handleQuickEncounterChatMessage(messageFixture(), dependencies);
  assert.equal(store.events.filter(event => event.type === "SUBMISSION_QUEUED").length, 1);
});
```

Add tests proving:

- a non-owner GM and a player enqueue nothing;
- no active session and completed session enqueue nothing;
- opening twice brings one rendered app to front;
- non-GM access warns and returns `null`;
- unsupported system/version warns and returns `null`;
- the scene-control definition has name `rebreya-gen-quick-encounter`, order 35, icon `fa-solid fa-bolt`, GM visibility, and calls `openQuickEncounter`;
- the restricted keybinding is named `openQuickEncounter` and has no default editable keys;
- public API preserves all earlier keys and adds the three approved keys;
- manifest is `1.6.0` and has no hard dnd5e relationship added.

- [ ] **Step 2: Run integration tests and verify RED**

Run: `node --test tests/quick-encounter-integration.test.mjs`

Expected: FAIL because the integration module and root registrations do not exist.

- [ ] **Step 3: Implement one idempotent integration singleton**

`initializeQuickEncounterFeature` must register the setting and Hook once per page load:

```js
let initialized = false;
let activeApp = null;

export function initializeQuickEncounterFeature(dependencies = {}) {
  if (initialized) return;
  initialized = true;
  registerQuickEncounterSetting(dependencies.settings);
  (dependencies.hooks ?? globalThis.Hooks)?.on?.("createChatMessage", message => {
    void handleQuickEncounterChatMessage(message, dependencies);
  });
  (dependencies.hooks ?? globalThis.Hooks)?.on?.("updateSetting", setting => {
    if (setting?.key !== "rebreya-gen.quickEncounterStore") return;
    void refreshQuickEncounterFromStore(dependencies);
  });
}
```

Export `resetQuickEncounterIntegrationForTests()` only if tests need to isolate module state; do not attach it to `RebreyaGen`.

- [ ] **Step 4: Add composition-root imports, menu tool, API, init, and keybinding**

Add imports at the top of `scripts/rebreya-gen.mjs`, then insert this tool between encounter and simulator:

```js
[`rebreya-gen-quick-encounter`]: {
  name: "rebreya-gen-quick-encounter",
  title: "Быстрый энкаунтер",
  icon: "fa-solid fa-bolt",
  order: 35,
  button: true,
  visible: game.user?.isGM,
  onChange: createSafeControlAction(openQuickEncounter, "Quick encounter control click failed.")
}
```

Inside `Hooks.once("init")`, call `initializeQuickEncounterFeature()` after existing settings registration. Register:

```js
game.keybindings.register(MODULE_ID, "openQuickEncounter", {
  name: "Открыть быстрый энкаунтер",
  hint: "Открывает двухраундовый быстрый энкаунтер Rebreya-gen.",
  editable: [],
  restricted: true,
  onDown: () => Boolean(openQuickEncounter())
});
```

Add the three public API keys and named exports while leaving `open`, `TentaculusTavernGenerator`, and all previous application aliases untouched.

- [ ] **Step 5: Verify GREEN with the complete focused feature set**

Run:

```powershell
node --test tests/quick-encounter-rules.test.mjs tests/quick-encounter-state.test.mjs tests/quick-encounter-store.test.mjs tests/quick-encounter-dnd5e-adapter.test.mjs tests/quick-encounter-app.test.mjs tests/quick-encounter-integration.test.mjs tests/purchase-panel-registration.test.mjs
```

Expected: all quick-encounter and touched registration tests pass.

- [ ] **Step 6: Commit the integration slice**

```powershell
git add tests/quick-encounter-integration.test.mjs scripts/quick-encounter/quick-encounter-integration.mjs scripts/rebreya-gen.mjs
git commit -m "feat: register quick encounters"
```

---

### Task 7: Documentation, Full Verification, and Live Foundry QA

**Files:**
- Modify: `README.md:11-25, 47-57`
- Verify: `module.json`
- Verify: all files changed in Tasks 1–6

**Interfaces:**
- Consumes: the complete implementation.
- Produces: documented public use, one fully verified HEAD, live screenshots/observations, and a final implementation commit only if documentation or QA fixes change files.

- [ ] **Step 1: Update README with the visible workflow**

Add **Быстрый энкаунтер** to the GM tool list and the macro call:

```js
RebreyaGen.openQuickEncounter();
```

Add a “Quick Encounters” section stating, in plain language:

- the GM drops a dnd5e group and enemies;
- the GM enters difficulty manually;
- players post Item/Activity links in chat;
- the GM uses the check/cross/edit icons;
- enemy action costs are fixed at 4/10/15/20;
- the encounter has two rounds and survives window close/reload;
- only the active owner GM mutates the session.

- [ ] **Step 2: Run the complete repository verification exactly once on the final code HEAD**

Run:

```powershell
node --test tests/*.test.mjs
git diff --check
$files = git ls-files '*.js' '*.mjs'
foreach ($file in $files) { node --check $file; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE } }
Get-Content -Raw module.json | ConvertFrom-Json | Out-Null
rg -n '1\.5\.9' module.json scripts styles README.md
```

Expected:

- zero failed tests;
- zero syntax, JSON, or diff-check errors;
- the final `rg` returns no matches in client/runtime files;
- successful logs are summarized as pass counts rather than pasted into the handoff.

Do not rerun this full suite unless a source, test, style, manifest, or README file changes afterward.

- [ ] **Step 3: Load the browser-control skill and reuse one authenticated Foundry world tab**

Before browser actions, read `browser:control-in-app-browser/SKILL.md`. Reuse an existing authenticated tab. If the tab is at login, ask the user to sign in once and continue in the same binding. Do not invent a world URL or credentials.

Evaluate this read-only runtime probe and record the exact values:

```js
({
  ready: game.ready,
  foundry: game.version,
  systemId: game.system.id,
  systemVersion: game.system.version,
  moduleActive: game.modules.get("rebreya-gen")?.active,
  api: Object.keys(game.modules.get("rebreya-gen")?.api ?? {})
})
```

Require Foundry 13, dnd5e 5.2.x, active module, and `openQuickEncounter` in the API before proceeding.

- [ ] **Step 4: Exercise the GM happy path and persistence**

In the real test world:

1. Open once with `RebreyaGen.openQuickEncounter()` and assert one `.ttg-quick-encounter` root.
2. Drop a disposable dnd5e group token and at least two NPC tokens using semantic drag data or the real UI.
3. Enter difficulty `30`, start round 1, and post from a player a usage message whose flags contain `dnd5e.item.uuid` and `dnd5e.activity.uuid`.
4. Confirm the submission appears under the correct actor exactly once.
5. Accept it and verify current difficulty changes by the displayed amount.
6. Enter the response phase, invoke a 4-point action more than once, and verify response budget changes while permanent difficulty does not.
7. Close the window, reload, reopen, and verify round, phase, submissions, purchases, and budgets restore.
8. Complete round 2 and verify a compact archived session exists while no new chat submission is accepted.

Capture one window screenshot at normal width and inspect console errors/deprecation warnings after the flow.

- [ ] **Step 5: Exercise permissions, recovery, and responsive states**

Verify with real GM/player identities:

- player cannot open or mutate the tool but can submit through chat;
- a second active GM sees read-only state while the owner is active;
- after the owner disconnects, the second GM can take over once and continue;
- duplicate ChatMessage delivery and a double click do not double-reduce difficulty or budget;
- deleted Item/Actor UUIDs render unavailable and do not crash;
- a cancelled Activity dialog does not spend response budget;
- level 7 spell acceptance completes immediately;
- light theme, dark theme, viewport above 840 px, and viewport below 840 px have no clipped controls or unwanted horizontal overflow;
- focus-visible state and icon `aria-label` values are present.

Capture a narrow-layout screenshot and record zero new console exceptions, failed assets, and deprecation warnings.

- [ ] **Step 6: Run only checks affected by QA fixes, then commit final documentation/fixes**

If QA changes code, run the focused tests for the changed file plus the full suite once more because HEAD changed. If QA changes only README, run `git diff --check` and JSON validation without repeating unit tests.

Stage only intended files and inspect the staged shortstat:

```powershell
git add README.md module.json scripts/quick-encounter scripts/rebreya-gen.mjs styles/rebreya-gen.css tests/quick-encounter-*.test.mjs tests/purchase-panel-registration.test.mjs
git diff --cached --check
git diff --cached --stat
git commit -m "docs: explain quick encounters"
```

If README was already committed with Task 6 and QA required no changes, do not create an empty commit.

- [ ] **Step 7: Prepare the implementation handoff**

Report:

- final commit hash and `git diff --stat`/cleanliness for the intended feature paths;
- focused and full test pass/fail counts;
- exact Foundry build and dnd5e version exercised;
- GM/player, reload, duplicate, takeover, theme, and viewport results;
- screenshot paths produced by browser QA;
- any intentionally untested system versions or unsupported action shapes;
- unrelated pre-existing dirty-worktree paths left untouched.
