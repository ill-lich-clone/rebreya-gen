export const QUICK_ENCOUNTER_SCHEMA_VERSION = 1;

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

const ACTION_COSTS = new Set([4, 10, 15, 20]);
const PLAYER_PHASES = new Set(["round-1-players", "round-2-players"]);
const RESPONSE_PHASES = new Set(["round-1-response", "round-2-response"]);

function clone(value) {
  return structuredClone(value);
}

export function submissionPrice(value) {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return NaN;
  const price = Number(value);
  return price >= 0 && Number.isSafeInteger(price * 2) ? price : NaN;
}

function numericDifficulty(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

function complete(state, now) {
  state.status = "completed";
  state.phase = "complete";
  state.responseBudget = null;
  state.updatedAt = now;
}

function appendLedger(state, event, context) {
  state.events.push({
    eventId: event.eventId,
    type: event.type,
    at: context.now ?? Date.now(),
    actorUserId: context.actorUserId ?? ""
  });
  state.processedEventIds.push(event.eventId);
  state.updatedAt = context.now ?? Date.now();
  return state;
}

function draftOnly(state) {
  return state.phase === "draft" && state.status === "draft";
}

export function createQuickEncounterSession(input = {}) {
  const createdAt = Number(input.createdAt ?? Date.now());
  const initialDifficulty = numericDifficulty(input.initialDifficulty);
  const enemies = clone(input.enemies ?? []);
  return {
    schemaVersion: QUICK_ENCOUNTER_SCHEMA_VERSION,
    id: String(input.id ?? ""),
    ownerUserId: String(input.ownerUserId ?? ""),
    createdAt,
    updatedAt: Number(input.updatedAt ?? createdAt),
    status: "draft",
    round: 0,
    phase: "draft",
    initialDifficulty,
    currentDifficulty: Number.isFinite(numericDifficulty(input.currentDifficulty))
      ? numericDifficulty(input.currentDifficulty)
      : initialDifficulty,
    responseBudget: null,
    party: clone(input.party ?? []),
    enemies,
    submissions: clone(input.submissions ?? {}),
    purchases: clone(input.purchases ?? {}),
    actionSnapshots: clone(input.actionSnapshots ?? enemies.flatMap(enemy => enemy.actions ?? [])),
    events: clone(input.events ?? []),
    processedEventIds: clone(input.processedEventIds ?? [])
  };
}

// Item IDs are local to an Actor. An older button without a UUID is usable
// only if there is exactly one match anywhere in this session.
export function findQuickEnemyAction(session, enemyUuid, actionId) {
  if (!actionId) return null;
  let found = null;
  for (const enemy of session?.enemies ?? []) {
    if (enemyUuid != null && enemy.actorUuid !== enemyUuid) continue;
    for (const action of enemy.actions ?? []) {
      if (action.id !== actionId) continue;
      if (found) return null;
      found = { enemy, action };
    }
  }
  return found;
}

export function reduceQuickEncounter(state, event = {}, context = {}) {
  if (event.sessionId != null && state.id !== event.sessionId) return state;
  if (!String(event.eventId ?? "").trim()) throw new Error("Событие быстрого энкаунтера требует eventId.");
  if (state.processedEventIds?.includes(event.eventId)) return state;

  const takeover = event.type === QUICK_ENCOUNTER_EVENTS.OWNER_TAKEN_OVER;
  if (context.actorUserId !== state.ownerUserId) {
    if (!takeover || context.ownerActive !== false || event.ownerUserId !== context.actorUserId) {
      throw new Error("Только владелец быстрого энкаунтера может менять его состояние.");
    }
  }

  const next = clone(state);
  next.submissions ??= {};
  next.purchases ??= {};
  next.events ??= [];
  next.processedEventIds ??= [];
  const now = context.now ?? Date.now();
  let changed = true;

  switch (event.type) {
    case QUICK_ENCOUNTER_EVENTS.SESSION_STARTED: {
      if (!draftOnly(next) || !(next.initialDifficulty > 0) || !next.party.length || !next.enemies.length) {
        throw new Error("Нельзя начать быстрый энкаунтер: нужны положительная СЛ, группа и противник.");
      }
      next.status = "active";
      next.round = 1;
      next.phase = "round-1-players";
      next.currentDifficulty = next.initialDifficulty;
      next.responseBudget = null;
      next.actionSnapshots = clone(next.enemies.flatMap(enemy => enemy.actions ?? []));
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.PARTY_SET:
      if (!draftOnly(next) || !Array.isArray(event.party)) changed = false;
      else next.party = clone(event.party);
      break;
    case QUICK_ENCOUNTER_EVENTS.ENEMY_ADDED:
      if (!draftOnly(next) || !event.enemy) changed = false;
      else if (next.enemies.some(enemy => enemy.actorUuid === event.enemy.actorUuid)) changed = false;
      else next.enemies.push(clone(event.enemy));
      break;
    case QUICK_ENCOUNTER_EVENTS.DIFFICULTY_SET: {
      const value = numericDifficulty(event.value);
      if (!draftOnly(next) || !(value > 0)) changed = false;
      else {
        next.initialDifficulty = value;
        next.currentDifficulty = value;
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.SUBMISSION_QUEUED: {
      const submission = event.submission;
      if (next.status !== "active" || !submission?.id || next.submissions[submission.id]) changed = false;
      else {
        const availableRound = RESPONSE_PHASES.has(next.phase) ? next.round + 1 : next.round;
        next.submissions[submission.id] = {
          ...clone(submission),
          status: submission.status ?? "pending",
          availableRound: submission.availableRound ?? availableRound
        };
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.SUBMISSION_PRICED: {
      const submission = next.submissions[event.submissionId];
      const value = submissionPrice(event.difficultyReduction);
      if (!submission || submission.status === "accepted" || !Number.isFinite(value)) changed = false;
      else {
        submission.difficultyReduction = value;
        submission.requiresReview = false;
        submission.status = "pending";
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.SUBMISSION_ACCEPTED: {
      const submission = next.submissions[event.submissionId];
      const reduction = Object.hasOwn(event, "difficultyReduction")
        ? submissionPrice(event.difficultyReduction) : Number(submission?.difficultyReduction);
      if (!PLAYER_PHASES.has(next.phase) || !submission || submission.status !== "pending"
        || submission.availableRound > next.round || submission.difficultyReduction === null
        || !Number.isFinite(reduction) || reduction < 0) changed = false;
      else {
        submission.difficultyReduction = reduction;
        submission.requiresReview = false;
        submission.status = "accepted";
        submission.acceptedAt = now;
        next.currentDifficulty = Math.max(0, next.currentDifficulty - reduction);
        if (submission.endsEncounter === true || next.currentDifficulty === 0) complete(next, now);
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.SUBMISSION_REMOVED: {
      const submission = next.submissions[event.submissionId];
      if (!submission || submission.status !== "pending") changed = false;
      else submission.status = "removed";
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.SUBMISSION_REVERTED: {
      const submission = next.submissions[event.submissionId];
      if (!submission || submission.status !== "accepted") changed = false;
      else {
        submission.status = "reverted";
        submission.revertedAt = now;
        next.currentDifficulty += Number(submission.difficultyReduction) || 0;
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.ENEMY_REMOVED:
      if (!draftOnly(next)) changed = false;
      else {
        const filtered = next.enemies.filter(enemy => enemy.actorUuid !== event.enemyUuid);
        if (filtered.length === next.enemies.length) changed = false;
        else next.enemies = filtered;
      }
      break;
    case QUICK_ENCOUNTER_EVENTS.ENEMY_ACTION_REPRICED: {
      if (!draftOnly(next) || !ACTION_COSTS.has(Number(event.cost))) {
        changed = false;
        break;
      }
      const action = findQuickEnemyAction(next, event.enemyUuid, event.actionId)?.action;
      if (!action) changed = false;
      else action.cost = Number(event.cost);
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.MANUAL_ACTION_ADDED: {
      if (!draftOnly(next) || !event.action?.id || !ACTION_COSTS.has(Number(event.action.cost))) {
        changed = false;
        break;
      }
      let enemy = next.enemies.find(candidate => candidate.actorUuid === event.enemyUuid);
      if (!enemy) {
        enemy = { actorUuid: event.enemyUuid, name: "Окружение", actions: [] };
        next.enemies.push(enemy);
      }
      if (enemy.actions.some(action => action.id === event.action.id)) changed = false;
      else enemy.actions.push(clone(event.action));
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.PLAYER_PHASE_ENDED:
      if (!PLAYER_PHASES.has(next.phase)) changed = false;
      else {
        next.phase = `round-${next.round}-response`;
        next.responseBudget = Math.max(0, next.currentDifficulty);
      }
      break;
    case QUICK_ENCOUNTER_EVENTS.ENEMY_ACTION_PENDING: {
      const cost = Number(event.cost);
      const selected = findQuickEnemyAction(next, event.enemyUuid, event.actionId);
      if ((event.enemyUuid != null || event.sessionId != null) && (!selected
        || selected.enemy.available === false || selected.action.available === false
        || selected.action.executable === false || Number(selected.action.cost) !== cost)) return state;
      const reserved = Object.values(next.purchases)
        .filter(purchase => purchase.status === "pending")
        .reduce((total, purchase) => total + Number(purchase.cost || 0), 0);
      if (!RESPONSE_PHASES.has(next.phase) || !event.purchaseId || next.purchases[event.purchaseId]
        || !(cost > 0) || cost > next.responseBudget - reserved) changed = false;
      else {
        next.purchases[event.purchaseId] = {
          id: event.purchaseId,
          actionId: event.actionId,
          ...(selected && { enemyUuid: selected.enemy.actorUuid, actionName: selected.action.name, enemyName: selected.enemy.name }),
          cost,
          status: "pending",
          round: next.round,
          createdAt: now
        };
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.ENEMY_ACTION_COMMITTED: {
      const purchase = next.purchases[event.purchaseId];
      if (!purchase || purchase.status !== "pending" || purchase.cost > next.responseBudget) changed = false;
      else {
        purchase.status = "committed";
        purchase.resultMessageUuid = event.resultMessageUuid ?? "";
        purchase.resolvedAt = now;
        next.responseBudget = Math.max(0, next.responseBudget - purchase.cost);
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.ENEMY_ACTION_CANCELLED: {
      const purchase = next.purchases[event.purchaseId];
      if (!purchase || purchase.status !== "pending") changed = false;
      else {
        purchase.status = "cancelled";
        purchase.reason = event.reason ?? "";
        purchase.resolvedAt = now;
      }
      break;
    }
    case QUICK_ENCOUNTER_EVENTS.RESPONSE_PHASE_ENDED:
      if (!RESPONSE_PHASES.has(next.phase)
        || Object.values(next.purchases).some(purchase => purchase.status === "pending")) changed = false;
      else if (next.round === 1) {
        next.round = 2;
        next.phase = "round-2-players";
        next.responseBudget = null;
      }
      else complete(next, now);
      break;
    case QUICK_ENCOUNTER_EVENTS.OWNER_TAKEN_OVER:
      if (context.ownerActive !== false || !event.ownerUserId || event.ownerUserId !== context.actorUserId) changed = false;
      else next.ownerUserId = event.ownerUserId;
      break;
    case QUICK_ENCOUNTER_EVENTS.SESSION_COMPLETED:
      if (next.status === "completed" || Object.values(next.purchases).some(purchase => purchase.status === "pending")) changed = false;
      else complete(next, now);
      break;
    default:
      changed = false;
  }

  return changed ? appendLedger(next, event, context) : state;
}

export function compactCompletedSession(state) {
  const compact = clone(state);
  compact.actionSnapshots = [];
  compact.enemies = (compact.enemies ?? []).map(enemy => ({
    actorUuid: enemy.actorUuid,
    name: enemy.name,
    img: enemy.img,
    actions: (enemy.actions ?? []).map(action => ({
      id: action.id,
      name: action.name,
      img: action.img,
      cost: action.cost,
      executable: action.executable
    }))
  }));
  return compact;
}
