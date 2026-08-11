# Battle Simulator P0 Correctness Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Rebreya Gen battle simulator enforce its declared P0 mechanics while refusing unsupported actions instead of silently inventing combat behavior.

**Architecture:** `CombatActionModel` owns immutable semantic capability (`supported | approximated | unsupported`) and derives `executable`; selection and resolution both enforce it. `CombatantModel` owns explicit life state and condition-immunity data. Target resolution separates hostile placement anchors from physical area membership so friendly fire and downed membership are modeled without adding a general condition engine.

**Tech Stack:** JavaScript ES modules, Node.js built-in test runner, Foundry VTT adapter/UI models.

## Global Constraints

- Write all EA-1..2, SLP-1..2, DS-1..7, UTIL-1..2, TARGET-1..2, SLOT-1..2, FF-1..2, DODGE-1, HP-1..2, and CONDITION-1..2 tests before production changes.
- Record a behavior-level RED reason for every new test.
- Preserve Aura of Protection at level 7+, Lay on Hands as bonus/full-pool, Relentless Rage at `2 × level` HP, Great Weapon Master at `−PB/+2×PB`, and Silvery Barbs `criticalOnly`.
- Do not add full conditions, reactions, lair/mythic, or additional Haste behavior.
- Run focused tests after each domain and exactly one full test run at final HEAD.
- The provided directory has no Git metadata; work in place and only commit if a Git root becomes available before completion.

---

### Task 1: Add the complete focused RED suite

**Files:**
- Create: `tests/combat-simulator-correctness.test.mjs`
- Create: `tests/foundry-actor-adapter-capabilities.test.mjs`

**Interfaces:**
- Consumes: `CombatActionModel`, `CombatantModel`, `DiceRoller`, `EncounterSimulator`, `SimulationOptions`, `SimulationState`, `FoundryActorAdapter`, `EncounterSimulatorApp`.
- Produces: 24 named P0 regression contracts.

- [ ] **Step 1: Write core failures EA-1..2, SLP-1, DS-1..7, UTIL-1..2**

  Assert one full action for Extra Attack; Dash consumes that action; Sleep is non-executable and cannot mutate HP/death; death saves stabilize/reset/wait for unstable actors/include downed actors in AoE/distinguish stable survivors from dead TPK; legacy `deathMode` is absent and warned; unsupported utility and disabled action lists never become `1d6` or a runtime fallback.

- [ ] **Step 2: Write core failures TARGET-1..2, SLOT-1..2, FF-1..2, DODGE-1, HP-1**

  Assert non-AoE `targetCount=2` resolves two distinct targets; two attack parts produce two rolls distributed across at most two targets; undeclared upcast is unavailable while declared Bless upcast is engine-supported and uses level 2 for four targets/resource reporting; AoE membership includes allies and safe equal-value placement wins; Dodge rolls Dex saves with advantage; clones preserve starting current HP.

- [ ] **Step 3: Write adapter/UI failures SLP-2, HP-2, CONDITION-1..2**

  Assert imported Sleep is immutable unsupported with no toggle; actor `hp.value` is imported; `traits.ci` populates `conditionImmunities`, not `conditions`; UI/debug discloses unsupported condition immunity and excludes condition-only actions from execution plans.

- [ ] **Step 4: Run each named test and record expected RED**

  Run `node --test --test-name-pattern='^EA-1 ' tests/combat-simulator-correctness.test.mjs` and repeat for every ID/prefix through `CONDITION-2`. Each command must fail on the asserted old behavior, not on syntax, fixture, or import errors.

### Task 2: Engine-owned action support and action economy

**Files:**
- Modify: `scripts/combat-simulator.mjs`
- Modify: `scripts/foundry-actor-adapter.mjs`

**Interfaces:**
- Produces: `CombatActionModel.supportStatus`, `CombatActionModel.executable`, and exact-slot/upcast eligibility derived by the engine.

- [ ] **Step 1: Derive action support in `CombatActionModel`**

  Normalize recognized attack/save/damage/heal/effect payloads as executable; mark utility, control/Sleep, condition-only, explicitly unsupported, and unknown payloads `unsupported`; ignore caller attempts to force `supportStatus` or `executable` to a more permissive value.

- [ ] **Step 2: Enforce support in every selection path**

  Make `isActionAvailable`, variants, primitive tactics, turn actions, and legendary selection reject `executable !== true`; make `resolveTurnAction` a defensive no-op with warning for unsupported input.

- [ ] **Step 3: Remove runtime generic fallback**

  Delete `fallbackAttack`; return `null` when no declared executable action exists so turn logic may Dodge/skip.

- [ ] **Step 4: Restore one full action for Extra Attack**

  Keep multiple attack parts within the weapon action, but default `actionSlotsPerTurn` to one unless explicitly supplied for an independent feature.

- [ ] **Step 5: Import Sleep visibly but unsupported**

  Let adapter mapping create the Sleep card; engine capability makes it non-executable regardless of serialized `disabled` state.

- [ ] **Step 6: Verify focused green**

  Run IDs `EA-*`, `SLP-*`, and `UTIL-*` plus existing combat/adapter suites.

### Task 3: Explicit life state and death-save outcomes

**Files:**
- Modify: `scripts/combat-simulator.mjs`

**Interfaces:**
- Produces: combatant `lifeState` (`active | unstable | stable | dead`), result `winnerReason`, result `tpk`, and survival semantics where stable non-dead actors survive.

- [ ] **Step 1: Normalize and clone life state**

  Preserve starting state, reset only per-run counters, and keep `lifeState` consistent with healing, nat20, stabilization, failed saves, and damage.

- [ ] **Step 2: Complete death saves**

  Third success becomes stable and clears counters; third failure becomes dead; healing above zero becomes active and clears counters; damage at zero adds one failure and can kill.

- [ ] **Step 3: Defer victory for unstable party members**

  With death saves enabled, enemy victory waits while any party member is unstable; stable-only party ends as `partyIncapacitated`; all dead ends as `partyEliminated` and `tpk=true`.

- [ ] **Step 4: Retire inert `deathMode`**

  Omit it from `SimulationOptions`; carry a unique migration/ignored warning into run results when legacy input contains it.

- [ ] **Step 5: Verify focused green**

  Run IDs `DS-*` and existing combat suite.

### Task 4: Targets, upcast, area membership, and Dodge

**Files:**
- Modify: `scripts/combat-simulator.mjs`
- Modify: `scripts/encounter-simulator-app.mjs`

**Interfaces:**
- Produces: distinct non-AoE target selection, declared upcast eligibility, all-combatant AoE membership, friendly-fire-aware placement score, and Dodge Dex-save advantage.

- [ ] **Step 1: Honor non-AoE target counts without multiplying attack parts**

  Select up to `targetCount` distinct targets; resolve each save/damage target once; distribute the existing attack-part list across selected targets without a Cartesian product.

- [ ] **Step 2: Require declared upcast scaling**

  Higher slots are eligible only when engine-recognized scaling metadata exists (P0: `effect.upcastTargets`); exact slots remain required otherwise. Consumption and resource reporting use the actual selected level.

- [ ] **Step 3: Separate AoE anchors from membership**

  Build placements from valid hostile anchors, evaluate intersection for all non-dead combatants including downed actors, score allied expected harm negatively, and log friendly-fire names.

- [ ] **Step 4: Complete the modeled Dodge subset**

  Add `dexSaveAdvantage: true` to the existing Dodge active effect; keep all other condition/action behavior out of scope.

- [ ] **Step 5: Verify focused green**

  Run IDs `TARGET-*`, `SLOT-*`, `FF-*`, `DODGE-*` and existing combat suite.

### Task 5: Starting HP, condition disclosure, and UI enforcement

**Files:**
- Modify: `scripts/combat-simulator.mjs`
- Modify: `scripts/foundry-actor-adapter.mjs`
- Modify: `scripts/encounter-simulator-app.mjs`

**Interfaces:**
- Produces: preserved `currentHP`, separate `conditionImmunities`, serialized support metadata, and immutable unsupported UI cards.

- [ ] **Step 1: Preserve current HP**

  `cloneForRun` keeps model `currentHP`; adapter reads `attributes.hp.value` with max-HP fallback; manual rows keep their provided current HP if present.

- [ ] **Step 2: Separate condition immunity metadata**

  Add/clone/serialize `conditionImmunities`; Foundry `traits.ci` maps there while `conditions` stays current-state-only.

- [ ] **Step 3: Enforce UI disclosure**

  Unsupported actions display “не поддерживается”, never appear in the execution plan, and render no toggle. Unsupported condition immunities are labeled “не учитывается”; debug serialization includes support fields and `conditionImmunities`.

- [ ] **Step 4: Verify focused green**

  Run IDs `HP-*`, `CONDITION-*`, `SLP-2` and existing adapter/UI suites.

### Task 6: Final verification and handoff

**Files:**
- Verify: all changed files and all tests.

- [ ] **Step 1: Lock house rules**

  Run existing aura, Lay on Hands, Relentless Rage, GWM, and Silvery Barbs tests or their containing focused suites; inspect diff to confirm no widening into P1 mechanics.

- [ ] **Step 2: Run the one full suite**

  Run PowerShell: `$tests = Get-ChildItem tests -Filter '*.test.mjs' | ForEach-Object FullName; node --test $tests`. Record pass/fail counts and real failures only.

- [ ] **Step 3: Commit if possible**

  If `git rev-parse --show-toplevel` succeeds, stage only this task and commit `fix: enforce battle simulator P0 correctness`. Otherwise report that commit was impossible because the supplied module directory has no Git repository.
