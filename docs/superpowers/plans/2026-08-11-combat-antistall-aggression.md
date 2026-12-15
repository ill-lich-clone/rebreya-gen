# Combat Antistall Aggression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent living combatants from repeating risk-averse `Dodge` turns indefinitely by escalating each combatant's aggression after consecutive rounds without dealing damage.

**Architecture:** Store a per-combatant damage-free-round counter and a per-round damage marker on `CombatantModel`. Update them once per completed combat round, derive a small aggression profile from the counter, and feed that profile into action selection and tactical movement scoring without bypassing collision or action legality.

**Tech Stack:** JavaScript ES modules, Node.js built-in test runner, Foundry VTT combat simulator models.

## Global Constraints

- Escalation thresholds are fixed internally at 3, 4, and 5 damage-free rounds; no UI setting is added.
- Damage received, healing, temporary HP, and effects do not reset aggression.
- Positive applied damage from any action, including reactions, resets only its source combatant.
- Escalation never ignores occupied cells, creates movement, or teleports a combatant.
- `maxRounds` and winner rules remain unchanged.

---

### Task 1: Track individual damage-free rounds

**Files:**
- Modify: `scripts/combat-simulator.mjs`
- Test: `tests/combat-simulator-position.test.mjs`

**Interfaces:**
- Produces: `CombatantModel.roundsWithoutDamage: number`
- Produces: `CombatantModel.dealtDamageThisRound: boolean`
- Produces: `EncounterSimulator.updateCombatantDamageStreaks(state): void`

- [ ] **Step 1: Write failing integration tests**

Add deterministic combatants proving that a successful attacker remains at `0`, a missing attacker increments independently, and a combatant receiving damage without dealing it still increments. Assert `roundsWithoutDamage` in the mapped run result.

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `node --test --test-name-pattern="damage-free aggression" tests/combat-simulator-position.test.mjs`

Expected: FAIL because run results do not expose or update `roundsWithoutDamage`.

- [ ] **Step 3: Implement minimal tracking**

Initialize and reset the two fields in `CombatantModel` and `cloneForRun()`. In `applyDamage()`, set `actor.dealtDamageThisRound = true` only when `applied > 0`. At the end of every completed round, reset a living actor's counter when marked, otherwise increment it, then clear the marker for the next round. Include `roundsWithoutDamage` in `mapCombatantResult()`.

- [ ] **Step 4: Run focused tests and verify GREEN**

Run: `node --test --test-name-pattern="damage-free aggression" tests/combat-simulator-position.test.mjs`

Expected: all matching tests pass.

### Task 2: Escalate damage choice and movement

**Files:**
- Modify: `scripts/combat-simulator.mjs`
- Test: `tests/combat-simulator-position.test.mjs`
- Modify: `docs/combat-simulator-behavior.md`

**Interfaces:**
- Produces: `getCombatantAggressionProfile(combatant)` returning approach, hold, risk, and damage-score multipliers derived from `roundsWithoutDamage`.
- Consumes: the counter from Task 1.

- [ ] **Step 1: Write the failing cautious-standoff regression test**

Extend the existing aura-versus-breath setup to several rounds. Assert that ordinary caution remains during the first two damage-free rounds, then the fighter moves toward a legal melee attack by the fifth damage-free round instead of continuing `Dodge`. Enable reasoning and assert an aggression diagnostic containing the actor's individual streak.

- [ ] **Step 2: Write the failing low-intelligence ranged-damage test**

Create a low-intelligence NPC with a preferred melee attack and a currently usable ranged attack. After its individual stall threshold, assert it selects the usable damaging option rather than indefinitely chasing the melee option.

- [ ] **Step 3: Run focused tests and verify RED**

Run: `node --test --test-name-pattern="antistall|damage-free aggression" tests/combat-simulator-position.test.mjs`

Expected: tracking tests pass and antistall behavior tests fail because scoring is unchanged.

- [ ] **Step 4: Implement the minimal aggression profile**

For streaks `0..2`, return neutral multipliers. At `3`, boost approach and damaging-action scores while reducing the hold bonus. At `4`, additionally reduce incoming-damage risk. At `5+`, make any legal distance-reducing position beat holding when the selected action cannot yet affect a target, while retaining overlap rejection. Use the same profile to let primitive tactics prefer a currently usable damaging attack after stalling.

- [ ] **Step 5: Add reasoning diagnostics and behavior documentation**

When the profile is non-neutral, append `aggression <streak>r` and the applied movement factors to positioning reasoning. Document the individual reset rules and 3/4/5 thresholds in `docs/combat-simulator-behavior.md`.

- [ ] **Step 6: Run focused tests and verify GREEN**

Run: `node --test --test-name-pattern="antistall|damage-free aggression|hold an aura position" tests/combat-simulator-position.test.mjs`

Expected: all matching tests pass, including the unchanged one-round cautious behavior.

### Task 3: Regression and scenario verification

**Files:**
- Verify: `scripts/combat-simulator.mjs`
- Verify: `tests/combat-simulator-position.test.mjs`

**Interfaces:**
- Consumes: completed tracking and scoring behavior from Tasks 1–2.

- [ ] **Step 1: Run the full simulator test suite**

Run: `node --test tests/combat-simulator-position.test.mjs tests/encounter-simulator-ui.test.mjs`

Expected: zero failures.

- [ ] **Step 2: Replay the latest saved encounter deterministically**

Load `D:/FoundryVTT/Data/rebreya-gen-debug/encounter-actions-testovyj3-1786404825975.json`, override only the seed, debug verbosity, and `maxRounds: 100`, then run one simulation. Report winner, timeout status, last round with damage, final living counts, and aggregate `Dodge`/`Dash` uses.

Expected: the run no longer settles into dozens of consecutive zero-damage rounds; if it still times out, its final inactive streak must be materially shorter than the original rounds 86–100 plateau.

- [ ] **Step 3: Inspect the final diff**

Confirm changes are limited to the simulator, its focused tests, behavior documentation, and approved design/plan documents. This workspace has no Git repository, so no commit step is possible.
