# Battle Simulator P1 Conditions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Model all 15 base D&D 5e conditions as state that changes simulator resolution and tactical choice.

**Architecture:** `CombatantModel.conditions` stores normalized condition instances; one declarative rule map derives combat effects. Engine resolution and tactical scoring query the same rule helpers, while adapter/UI preserve source, duration, expiry-save, immunity, and support metadata.

**Tech Stack:** JavaScript ES modules, Node built-in test runner, Foundry VTT adapter/UI models.

## Global Constraints

- Support exactly: `blinded`, `charmed`, `deafened`, `exhaustion`, `frightened`, `grappled`, `incapacitated`, `invisible`, `paralyzed`, `petrified`, `poisoned`, `prone`, `restrained`, `stunned`, `unconscious`.
- Keep P0 capability semantics: malformed or unknown condition actions are visible/non-executable and never invent payloads or damage.
- Preserve `lifeState` authority; synchronize `unconscious` only for living zero-HP actors.
- Apply 2014 D&D 5e six-level exhaustion and double all critical dice, including Divine Smite.
- Do not add reactions, legendary/lair/mythic actions, obstacles, LoS, area triggers, or new Haste mechanics.
- Write RED tests first, run focused tests per task, and run the complete suite once at final HEAD.

---

### Task 1: Normalize condition state and rule queries

**Files:**
- Modify: `scripts/combat-simulator.mjs:116-230, 2153-2433, 2554-2599`
- Create: `tests/combat-simulator-conditions.test.mjs`

**Interfaces:**
- Produces: `normalizeConditions(rows)`, `hasCondition(combatant, id)`, `getConditionAttackRollMode(actor, target, action, attackPart)`, `getConditionSaveRollMode(actor, ability)`, `getConditionMovementProfile(actor)`.

- [ ] **Step 1: Write RED contracts for canonical instances and immutable clone data**

```js
test("conditions normalize canonical ids and clone independently", () => {
  const actor = new CombatantModel({ conditions: ["Poisoned", { id: "frightened", sourceCombatantId: "dragon", remainingRounds: 2 }] });
  assert.deepEqual(actor.conditions.map(row => row.id), ["poisoned", "frightened"]);
  assert.equal(actor.conditions[1].sourceCombatantId, "dragon");
  assert.notEqual(actor.cloneForRun().conditions[0], actor.conditions[0]);
});
```

- [ ] **Step 2: Run RED**

Run: `node --test --test-name-pattern='conditions normalize canonical' tests/combat-simulator-conditions.test.mjs`

Expected: failure because legacy conditions are strings.

- [ ] **Step 3: Implement a canonical registry and normalizer**

```js
const CONDITION_IDS = new Set(["blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone", "restrained", "stunned", "unconscious"]);
function normalizeConditions(rows = []) {
  return rows.map(row => ({ id: normalizeConditionId(row), level: 1, sourceCombatantId: "", sourceActionId: "", remainingRounds: 0, endSave: null, supported: true }));
}
```

Replace constructor/clone/snapshot string handling with rows. Add rule-map query tests for poisoned, blinded, restrained, prone, paralyzed, and unconscious; then implement flags for advantage/disadvantage, auto-fail saves, melee criticals, speed zero, crawling, and incapacitation.

- [ ] **Step 4: Run focused green and commit**

Run: `node --test tests/combat-simulator-conditions.test.mjs`

```powershell
git add scripts/combat-simulator.mjs tests/combat-simulator-conditions.test.mjs
git commit -m "feat: model condition instances and rules"
```

### Task 2: Application, immunity, duration, and zero-HP synchronization

**Files:**
- Modify: `scripts/combat-simulator.mjs:568-648, 1194-1255, 1694-1745, 1924-1945`
- Modify: `tests/combat-simulator-conditions.test.mjs`

**Interfaces:**
- Produces: `applyCondition(state, actor, target, payload, roller)`, `expireConditions(combatant, state, roller)`, `syncUnconsciousCondition(combatant)`.

- [ ] **Step 1: Write RED lifecycle tests**

```js
test("immune target refuses a condition and logs the reason", () => {
  const target = new CombatantModel({ conditionImmunities: ["poisoned"] });
  assert.equal(simulator.applyCondition(state, caster, target, { id: "poisoned" }, roller), false);
  assert.deepEqual(target.conditions, []);
});
test("same source refreshes while another source remains", () => {
  simulator.applyCondition(state, casterA, target, { id: "frightened", remainingRounds: 1 }, roller);
  simulator.applyCondition(state, casterB, target, { id: "frightened", remainingRounds: 2 }, roller);
  assert.equal(target.conditions.filter(row => row.id === "frightened").length, 2);
});
```

- [ ] **Step 2: Run RED**

Run: `node --test --test-name-pattern='immune target|same source|end-turn save|zero-hp' tests/combat-simulator-conditions.test.mjs`

Expected: failure because actions do not apply condition payloads.

- [ ] **Step 3: Implement bounded lifecycle**

Normalize `action.conditionPayload`; after a successful attack/save, apply only complete supported rows. Reject immunity and malformed save-end data with a single warning. Same `{id, sourceCombatantId}` refreshes; different sources coexist. Call expiry at end turn beside `expireActiveEffects`; decrement duration and roll a declared end-save. Add/remove unconscious from actual damage/healing without changing stable/dead rules.

- [ ] **Step 4: Run focused green and commit**

Run: `node --test tests/combat-simulator-conditions.test.mjs`

```powershell
git add scripts/combat-simulator.mjs tests/combat-simulator-conditions.test.mjs
git commit -m "feat: apply and expire battle conditions"
```

### Task 3: Enforce every condition in real resolution and movement

**Files:**
- Modify: `scripts/combat-simulator.mjs:568-950, 1418-1593, 2028-2033, 2268-2274, 2554-2599, 3118-3127`
- Modify: `tests/combat-simulator-conditions.test.mjs`

**Interfaces:**
- Produces: `canCombatantAct(combatant)`, `canTargetCombatant(actor, target)`, `canMoveTowardConditionSource(actor, candidate)`, `getEffectiveMaxHP(combatant)`, `getConditionDamageMultiplier(target, damageType)`.

- [ ] **Step 1: Write RED behavior contracts**

```js
test("paralyzed melee hit is critical and doubles weapon and smite dice", () => {
  simulator.resolveAttackDamage(state, paladin, paralyzed, sword, roller, roundStats);
  assert.equal(paralyzed.currentHP, 1);
});
test("frightened combatant cannot move closer to its source", () => {
  simulator.moveTowardTargetRange(state, frightened, dragon, 5, roller, roundStats, claw);
  assert.deepEqual(frightened.position, { x: 6, y: 0 });
});
```

- [ ] **Step 2: Run RED**

Run: `node --test --test-name-pattern='paralyzed melee|frightened combatant|incapacitated actor|petrified target|exhaustion levels' tests/combat-simulator-conditions.test.mjs`

Expected: failure because turn, movement, and damage code ignore conditions.

- [ ] **Step 3: Wire condition rules through engine paths**

Use auto-fail before saving throws and critical-on-hit in `resolveAttackDamage`; merge condition roll modes in existing roll helpers. Block action/bonus slots for incapacitated, set movement zero/crawl, prohibit frightened approach and charmed source targeting. Apply petrified/exhaustion damage traits and exhaustion maximum HP/death. Add one contract each for remaining `charmed`, `deafened`, `invisible`, `poisoned`, `grappled`, `restrained`, `stunned`, and `unconscious`; Deafened proves tracked without fabricated modifier.

- [ ] **Step 4: Run focused green and commit**

Run: `node --test tests/combat-simulator-conditions.test.mjs tests/combat-simulator-correctness.test.mjs`

```powershell
git add scripts/combat-simulator.mjs tests/combat-simulator-conditions.test.mjs
git commit -m "feat: enforce condition combat rules"
```

### Task 4: Condition-driven tactical scoring

**Files:**
- Modify: `scripts/combat-simulator.mjs:2464-2503, 2635-2664, 2752-2821`
- Modify: `tests/combat-simulator-conditions.test.mjs`

**Interfaces:**
- Produces: `estimateConditionAdjustedDamage(actor, target, action, attackPart, state)` and condition-specific decision-log output.

- [ ] **Step 1: Write the paladin RED integration contract**

```js
test("melee paladin prioritizes a reachable paralyzed target for critical Divine Smite", () => {
  assert.equal(simulator.chooseTargets(state, paladin, sword)[0].name, "Paralyzed Ogre");
  assert.match(state.log.join("\n"), /paralyzed.*critical.*divine smite/i);
});
```

- [ ] **Step 2: Run RED**

Run: `node --test --test-name-pattern='melee paladin prioritizes' tests/combat-simulator-conditions.test.mjs`

Expected: failure because target scoring ignores future critical rider dice.

- [ ] **Step 3: Implement expected damage from actual parts/riders**

Add condition-adjusted hit chance and melee critical dice to target scoring. Double only dice averages for weapon and available Divine Smite, preserve flat modifiers once, apply target traits, and log condition/critical/smite contribution. Add contracts showing ranged attacks do not gain this melee preference, fear never selects illegal closer movement, and immunity removes the bonus.

- [ ] **Step 4: Run focused green and commit**

Run: `node --test tests/combat-simulator-conditions.test.mjs tests/combat-simulator-position.test.mjs`

```powershell
git add scripts/combat-simulator.mjs tests/combat-simulator-conditions.test.mjs
git commit -m "feat: score condition-driven combat choices"
```

### Task 5: Foundry mapping, UI/debug disclosure, final verification

**Files:**
- Modify: `scripts/foundry-actor-adapter.mjs:100-140, 1021-1105`
- Modify: `scripts/encounter-simulator-app.mjs:394-489, 931-954`
- Modify: `docs/combat-simulator-behavior.md`
- Create: `tests/foundry-actor-adapter-conditions.test.mjs`
- Modify: `tests/encounter-simulator-ui.test.mjs`

**Interfaces:**
- Produces: active-effect/activity condition instances and UI/debug rows with source, duration, end-save, support status.

- [ ] **Step 1: Write RED adapter/UI tests**

```js
test("adapter imports active restrained state and frightened activity payload", () => {
  const combatant = FoundryActorAdapter.fromActor(fakeActor({ effects: [restrainedEffect()], items: [frighteningAction()] }));
  assert.deepEqual(combatant.conditions.map(row => row.id), ["restrained"]);
  assert.equal(combatant.actions[0].conditionPayload.id, "frightened");
});
test("details and debug disclose condition source and duration", () => {
  const app = new EncounterSimulatorApp({ combatants: [combatant] });
  assert.match(app.renderCombatantDetails(combatant, 0), /Скован.*2 раунд/i);
  assert.equal(app.buildDebugActionSnapshot().combatants[0].conditions[0].sourceCombatantId, "web");
});
```

- [ ] **Step 2: Run RED**

Run: `node --test tests/foundry-actor-adapter-conditions.test.mjs tests/encounter-simulator-ui.test.mjs`

Expected: failure because adapter sets conditions empty and UI shows only immunity metadata.

- [ ] **Step 3: Implement bounded mapping and disclosure**

Map only Foundry active-effect status ids/changes and activity payloads carrying canonical ids and complete lifecycle data; never infer a condition from an item name. Render Russian active-condition badges with source/duration/save and unsupported label. Serialize full instances in debug and document tactical priority, critical/Divine Smite value, immunity, lifecycle, and neutral Deafened behavior.

- [ ] **Step 4: Focused verification, review, full suite, and commit**

Run:

```powershell
node --test tests/combat-simulator-conditions.test.mjs tests/foundry-actor-adapter-conditions.test.mjs tests/combat-simulator-correctness.test.mjs tests/combat-simulator-position.test.mjs tests/foundry-actor-adapter-capabilities.test.mjs tests/encounter-simulator-ui.test.mjs
$tests = Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object FullName
node --test $tests
```

Inspect `git diff HEAD~5..HEAD -- scripts tests docs` for P0 invariant regressions. If both commands exit `0`, commit:

```powershell
git add scripts/foundry-actor-adapter.mjs scripts/encounter-simulator-app.mjs docs/combat-simulator-behavior.md tests/foundry-actor-adapter-conditions.test.mjs tests/encounter-simulator-ui.test.mjs
git commit -m "feat: import and disclose battle conditions"
```
