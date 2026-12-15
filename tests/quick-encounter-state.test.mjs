import assert from "node:assert/strict";
import test from "node:test";
import {
  createQuickEncounterSession,
  reduceQuickEncounter
} from "../scripts/quick-encounter/quick-encounter-state.mjs";

const context = { actorUserId: "gm-1", ownerActive: true, now: 1000 };
const start = () => createQuickEncounterSession({
  id: "qe-1",
  ownerUserId: "gm-1",
  initialDifficulty: 30,
  party: [{ actorUuid: "Actor.hero", name: "Hero", maxHP: 40 }],
  enemies: [{ actorUuid: "Actor.ogre", name: "Ogre",
    actions: [{ id: "Activity.club", name: "Club", cost: 10 }] }],
  createdAt: 900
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

test("pending purchases reserve budget and must be resolved before the response ends", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "players-done", type: "PLAYER_PHASE_ENDED" }, context);
  state = reduceQuickEncounter(state, { eventId: "pending-20", type: "ENEMY_ACTION_PENDING",
    purchaseId: "purchase-20", actionId: "Activity.breath", cost: 20 }, context);
  const overReserved = reduceQuickEncounter(state, { eventId: "pending-15", type: "ENEMY_ACTION_PENDING",
    purchaseId: "purchase-15", actionId: "Activity.rock", cost: 15 }, context);
  assert.deepEqual(overReserved, state);
  assert.equal(state.responseBudget, 30);
  assert.deepEqual(reduceQuickEncounter(state, { eventId: "end-response", type: "RESPONSE_PHASE_ENDED" }, context), state);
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

test("a negative player reduction is never accepted", () => {
  let state = reduceQuickEncounter(start(), { eventId: "start", type: "SESSION_STARTED" }, context);
  state = reduceQuickEncounter(state, { eventId: "queue", type: "SUBMISSION_QUEUED",
    submission: { id: "negative", difficultyReduction: -6 } }, context);
  assert.deepEqual(reduceQuickEncounter(state, { eventId: "accept", type: "SUBMISSION_ACCEPTED",
    submissionId: "negative" }, context), state);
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

test("starting freezes the final draft enemy actions as neutral snapshots", () => {
  let state = start();
  state = reduceQuickEncounter(state, { eventId: "reprice", type: "ENEMY_ACTION_REPRICED",
    enemyUuid: "Actor.ogre", actionId: "Activity.club", cost: 15 }, context);
  state = reduceQuickEncounter(state, { eventId: "start", type: "SESSION_STARTED" }, context);
  assert.equal(state.actionSnapshots[0].cost, 15);
  assert.notEqual(state.actionSnapshots[0], state.enemies[0].actions[0]);
});

test("session, actor, executable action and frozen cost must match before reserving", () => {
  const state = { ...start(), phase: "round-1-response", status: "active", responseBudget: 30 };
  const event = { eventId: "e", sessionId: state.id, type: "ENEMY_ACTION_PENDING",
    purchaseId: "p", enemyUuid: "Actor.ogre", actionId: "Activity.club", cost: 10 };
  for (const change of [{ cost: 4 }, { sessionId: "previous" }, { enemyUuid: "Actor.other" }, { actionId: "gone" }]) {
    assert.equal(reduceQuickEncounter(state, { ...event, ...change }, context), state);
  }
  for (const field of ["executable", "available"]) {
    state.enemies[0].actions[0][field] = false;
    assert.equal(reduceQuickEncounter(state, event, context), state);
    delete state.enemies[0].actions[0][field];
  }
  const pending = reduceQuickEncounter(state, event, context);
  assert.equal(pending.purchases.p.enemyUuid, "Actor.ogre");
  assert.equal(reduceQuickEncounter(pending, { eventId: "end", type: "SESSION_COMPLETED" }, context), pending);
  assert.equal(reduceQuickEncounter(pending, { eventId: "late", sessionId: "other",
    type: "ENEMY_ACTION_COMMITTED", purchaseId: "p" }, context), pending);
});

test("one accepted event uses and stores the displayed price for both debit and undo",()=>{
  let state=reduceQuickEncounter(start(),{eventId:"start",type:"SESSION_STARTED"},context);
  state=reduceQuickEncounter(state,{eventId:"queue",type:"SUBMISSION_QUEUED",
    submission:{id:"card",difficultyReduction:6}},context);
  state.currentDifficulty=5;
  const accept={type:"SUBMISSION_ACCEPTED",eventId:"approval",submissionId:"card"};
  for(const value of ["",null,1.2,-1,NaN]) assert.deepEqual(reduceQuickEncounter(state,{...accept,difficultyReduction:value},context),state);
  const paid=reduceQuickEncounter(state,{...accept,difficultyReduction:1.5},context);
  assert.equal(paid.currentDifficulty,3.5);
  assert.equal(paid.submissions.card.difficultyReduction,1.5);
  assert.equal(paid.status,"active");
  assert.deepEqual(reduceQuickEncounter(paid,{...accept,difficultyReduction:1.5},context),paid);
  const undo=reduceQuickEncounter(paid,{type:"SUBMISSION_REVERTED",eventId:"undo",submissionId:"card"},context);
  assert.equal(undo.currentDifficulty,5);
});
