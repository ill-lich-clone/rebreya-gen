import {
  executeEnemyAction,
  resolveDroppedActor,
  restoreQuickEncounterSession,
  snapshotEnemyActor,
  snapshotPartyGroup
} from "./quick-encounter-dnd5e-adapter.mjs";

import { findQuickEnemyAction, submissionPrice } from "./quick-encounter-state.mjs";

const ACTION_COSTS = [4, 10, 15, 20];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function eventId(prefix) {
  const id = globalThis.foundry?.utils?.randomID?.() ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
  return `${prefix}:${id}`;
}

function iconButton({ action, label, icon, data = "", disabled = false, className = "" }) {
  return `<button type="button" class="ttg-quick-icon-button ${className}" data-action="${action}" ${data} title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"${disabled ? " disabled" : ""}><i class="fa-solid ${icon}" aria-hidden="true"></i></button>`;
}

function groupSubmissions(submissions) {
  const byActor = new Map();
  const usage = new Map();
  for (const row of submissions) {
    const uuid = row.actorUuid || "";
    if (!byActor.has(uuid)) byActor.set(uuid, []);
    byActor.get(uuid).push(row);
    if (!row.itemUuid || !["pending", "accepted"].includes(row.status)) continue;
    const spent = Number(row.resource?.spentCharges) || 1;
    usage.set(row.itemUuid, (usage.get(row.itemUuid) ?? 0) + spent);
  }
  return { byActor, usage };
}

function renderSubmission(submission, { owner, playerPhase, usage }) {
  const id = escapeHtml(submission.id);
  const pending = submission.status === "pending";
  const claimed = usage.get(submission.itemUuid) ?? 0;
  const max = Number(submission.resource?.usesMax);
  const warnings = [
    submission.chargeCountNeedsReview && "Проверьте число зарядов.",
    max > 0 && claimed > max && `Заявлено ${claimed} из ${max}. Проверьте расход.`
  ].filter(Boolean).join(" ");
  const price = submission.difficultyReduction === null ? "?" : submission.difficultyReduction;
  const unavailable = submission.available === false ? " is-unavailable" : "";
  const actions = !owner ? "" : pending ? `
    ${iconButton({ action: "accept-submission", label: "Учесть заявку", icon: "fa-check", data: `data-submission-id="${id}"`, disabled: !playerPhase || submission.difficultyReduction === null })}
    ${iconButton({ action: "remove-submission", label: "Убрать заявку", icon: "fa-xmark", data: `data-submission-id="${id}"` })}
    ${iconButton({ action: "edit-submission", label: "Изменить стоимость", icon: "fa-pencil", data: `data-submission-id="${id}"` })}`
    : submission.status === "accepted" ? iconButton({
      action: "revert-submission", label: "Вернуть учтённую заявку", icon: "fa-rotate-left", data: `data-submission-id="${id}"`
    }) : "";
  const priceControl = owner && pending
    ? `<input name="submissionPrice" type="number" min="0" step="0.5" value="${escapeHtml(submission.difficultyReduction ?? 0)}" aria-label="Стоимость заявки ${escapeHtml(submission.name)}">`
    : `<output>${escapeHtml(price)} СЛ</output>`;
  return `<li class="ttg-quick-submission is-${escapeHtml(submission.status)}${unavailable}" data-submission-id="${id}">
    <img src="${escapeHtml(submission.img || "icons/svg/item-bag.svg")}" alt="">
    <span class="ttg-quick-tree__body"><strong>${escapeHtml(submission.name)}</strong><small>${escapeHtml(submission.reason)}</small>${warnings && owner ? `<small class="ttg-quick-warning">${escapeHtml(warnings)}</small>` : ""}</span>
    ${priceControl}<span class="ttg-quick-row__actions">${actions}</span>
  </li>`;
}

function renderPartyMember(member, submissions, context) {
  const actorUuid = escapeHtml(member.actorUuid);
  const rows = submissions.get(member.actorUuid) ?? [];
  const unavailable = member.available === false ? " is-unavailable" : "";
  return `<li class="ttg-quick-tree__node${unavailable}" data-party-actor="${actorUuid}">
    <div class="ttg-quick-tree__row"><img src="${escapeHtml(member.img || "icons/svg/mystery-man.svg")}" alt=""><span><strong>${escapeHtml(member.name)}</strong><small>${escapeHtml(`Ур. ${member.level ?? "?"} · ${member.maxHP ?? "?"} HP`)}</small></span></div>
    <ul class="ttg-quick-tree__children">${rows.length ? rows.map(row => renderSubmission(row, context)).join("") : "<li class=\"ttg-quick-empty\">Нет заявок</li>"}</ul>
  </li>`;
}

function renderEnemyAction(action, session, { owner, responsePhase, draft, enemyUuid }) {
  const actionId = escapeHtml(action.id);
  const affordable = responsePhase && Number(action.cost) <= Number(session.responseBudget);
  const pendingPurchase = Object.values(session.purchases ?? {}).some(purchase => purchase.status === "pending");
  const disabled = !owner || !affordable || pendingPurchase || action.executable === false || action.available === false;
  const priceControl = owner && draft
    ? `<select name="enemyActionCost" data-enemy-uuid="${escapeHtml(enemyUuid)}" data-enemy-action="${actionId}" aria-label="Стоимость действия">${ACTION_COSTS.map(cost => `<option value="${cost}"${Number(action.cost) === cost ? " selected" : ""}>${cost} СЛ</option>`).join("")}</select>`
    : `<button type="button" data-action="execute-enemy-action" data-enemy-uuid="${escapeHtml(enemyUuid)}" data-enemy-action="${actionId}" aria-label="Выполнить действие ${escapeHtml(action.name)}" title="Выполнить действие"${disabled ? " disabled" : ""}>${escapeHtml(action.cost)} СЛ</button>`;
  return `<li class="ttg-quick-enemy-action${disabled && !draft ? " is-disabled" : ""}" data-enemy-action="${actionId}"${disabled && !draft ? " disabled" : ""}>
    <img src="${escapeHtml(action.img || "icons/svg/sword.svg")}" alt="">
    <span class="ttg-quick-tree__body"><strong>${escapeHtml(action.name)}</strong><small>${escapeHtml(action.reason)}</small></span>
    ${priceControl}
  </li>`;
}

function renderEnemy(enemy, session, context) {
  const enemyUuid = escapeHtml(enemy.actorUuid);
  const draftControls = context.owner && session.phase === "draft"
    ? iconButton({ action: "remove-enemy", label: "Убрать противника", icon: "fa-trash", data: `data-enemy-uuid="${enemyUuid}"` })
    : "";
  return `<li class="ttg-quick-tree__node${enemy.available === false ? " is-unavailable" : ""}" data-enemy-actor="${enemyUuid}">
    <div class="ttg-quick-tree__row"><img src="${escapeHtml(enemy.img || "icons/svg/mystery-man.svg")}" alt=""><strong>${escapeHtml(enemy.name)}</strong>${draftControls}</div>
    <ul class="ttg-quick-tree__children">${(enemy.actions ?? []).map(action => renderEnemyAction(action, session, {
      ...context, owner: context.owner && enemy.available !== false, draft: session.phase === "draft", enemyUuid: enemy.actorUuid
    })).join("") || "<li class=\"ttg-quick-empty\">Нет действий</li>"}</ul>
  </li>`;
}

// A real Activity may leave a system dialog open across several renders.
// Keep the local invocation separate from persisted, recoverable reservations.
const executingPurchases = new Map();
const executionKey = (session, id) => JSON.stringify([session?.id, id]);

function renderPendingPurchases(session, owner) {
  const pending = Object.values(session.purchases ?? {}).filter(purchase => purchase.status === "pending");
  if (!pending.length) return "";
  return `<section class="ttg-quick-pending"><h3>Незавершённые действия</h3>${pending.map(purchase => executingPurchases.has(executionKey(session, purchase.id))
    ? `<div data-purchase-id="${escapeHtml(purchase.id)}"><span>Выполняется · ${escapeHtml(purchase.cost)} СЛ</span></div>` : `
    <div data-purchase-id="${escapeHtml(purchase.id)}"><span>${purchase.actionName ? escapeHtml([purchase.enemyName, purchase.actionName].filter(Boolean).join(" · ")) + " · " : ""}Ожидает решения мастера · ${escapeHtml(purchase.cost)} СЛ</span>${owner ? `
      ${iconButton({ action: "commit-pending", label: "Подтвердить выполнение", icon: "fa-check", data: `data-purchase-id="${escapeHtml(purchase.id)}"` })}
      ${iconButton({ action: "cancel-pending", label: "Отменить выполнение", icon: "fa-xmark", data: `data-purchase-id="${escapeHtml(purchase.id)}"` })}` : ""}</div>`).join("")}</section>`;
}

function phaseLabel(phase) {
  return ({
    draft: "Подготовка",
    "round-1-players": "Раунд 1 · игроки",
    "round-1-response": "Раунд 1 · ответ",
    "round-2-players": "Раунд 2 · игроки",
    "round-2-response": "Раунд 2 · ответ",
    complete: "Завершён"
  })[phase] ?? phase;
}

export function renderQuickEncounterContent(session, viewContext = {}) {
  const current = session ?? {
    id: "", ownerUserId: "", status: "draft", phase: "draft", round: 0,
    initialDifficulty: 0, currentDifficulty: 0, responseBudget: null,
    party: [], submissions: {}, enemies: [], purchases: {}
  };
  const owner = viewContext.owner === true;
  const ownerActive = viewContext.ownerActive !== false;
  const systemSupported = viewContext.systemSupported !== false;
  const playerPhase = ["round-1-players", "round-2-players"].includes(current.phase);
  const responsePhase = ["round-1-response", "round-2-response"].includes(current.phase);
  const hasPendingPurchase = Object.values(current.purchases ?? {}).some(purchase => purchase.status === "pending");
  const { byActor: submissions, usage } = groupSubmissions(Object.values(current.submissions ?? {}));
  const unknown = submissions.get("") ?? [];
  const canStart = owner && systemSupported && current.phase === "draft"
    && Number(current.initialDifficulty) > 0 && current.party?.length && current.enemies?.length;
  const nextPhase = playerPhase ? "Завершить фазу игроков" : responsePhase ? "Завершить ответ" : "";
  const systemReason = systemSupported ? "" : `<p class="ttg-quick-warning">${escapeHtml(viewContext.systemReason || "Система не поддерживается.")}</p>`;
  const takeover = !owner && !ownerActive
    ? `<button type="button" data-action="takeover"><i class="fa-solid fa-user-shield"></i> Перехватить владение</button>` : "";

  return `<div class="ttg-quick-encounter__content" data-read-only="${owner ? "false" : "true"}">
    <header class="ttg-quick-encounter__header">
      <div><h2>Быстрый энкаунтер</h2><span>${escapeHtml(phaseLabel(current.phase))}</span></div>
      <dl class="ttg-quick-summary"><div><dt>Исходная СЛ</dt><dd>${escapeHtml(current.initialDifficulty ?? 0)}</dd></div><div><dt>Текущая СЛ</dt><dd>${escapeHtml(current.currentDifficulty ?? 0)}</dd></div>${responsePhase ? `<div><dt>Бюджет</dt><dd>${escapeHtml(current.responseBudget)} СЛ</dd></div>` : ""}</dl>
      ${takeover}
    </header>
    ${systemReason}
    <div class="ttg-quick-encounter__columns">
      <section class="ttg-quick-panel" data-drop-zone="party"><header><h3>Группа и заявки</h3><span>Перетащите группу сюда</span></header>
        <ul class="ttg-quick-tree">${(current.party ?? []).map(member => renderPartyMember(member, submissions, { owner, playerPhase, usage })).join("") || "<li class=\"ttg-quick-empty\">Группа не выбрана</li>"}</ul>
        ${unknown.length ? `<section class="ttg-quick-unknown"><h4>Не определён персонаж</h4><ul>${unknown.map(row => renderSubmission(row, { owner, playerPhase, usage })).join("")}</ul></section>` : ""}
      </section>
      <section class="ttg-quick-panel" data-drop-zone="enemy"><header><h3>Противники и действия</h3><span>Перетащите противников сюда</span></header>
        <ul class="ttg-quick-tree">${(current.enemies ?? []).map(enemy => renderEnemy(enemy, current, { owner, responsePhase })).join("") || "<li class=\"ttg-quick-empty\">Противники не выбраны</li>"}</ul>
        ${owner && current.phase === "draft" ? `<div class="ttg-quick-manual-action">
          <input name="manualActionName" type="text" value="Действие окружения" aria-label="Название действия окружения">
          <select name="manualActionCost" aria-label="Стоимость действия окружения">${ACTION_COSTS.map(cost => `<option value="${cost}"${cost === 10 ? " selected" : ""}>${cost} СЛ</option>`).join("")}</select>
          <button type="button" data-action="add-manual-action"><i class="fa-solid fa-mountain"></i> Добавить</button>
        </div>` : ""}
      </section>
    </div>
    ${renderPendingPurchases(current, owner)}
    <footer class="ttg-quick-encounter__footer">
      <label>Сложность <input name="initialDifficulty" type="number" min="0.5" step="0.5" value="${escapeHtml(current.initialDifficulty ?? 0)}"${owner && current.phase === "draft" ? "" : " disabled"}></label>
      <button type="button" data-action="start-encounter"${canStart ? "" : " disabled"}><i class="fa-solid fa-play"></i> Начать</button>
      ${nextPhase && owner ? `<button type="button" data-action="advance-phase"${hasPendingPurchase ? " disabled" : ""}><i class="fa-solid fa-forward-step"></i> ${nextPhase}</button>` : ""}
      ${current.status === "active" && owner ? `<button type="button" data-action="complete-encounter"${hasPendingPurchase ? " disabled" : ""}><i class="fa-solid fa-flag-checkered"></i> Завершить</button>` : ""}
    </footer>
  </div>`;
}

const sourceOf = row => row.activityUuid || row.itemUuid || row.actorUuid;
function missingSources(session) {
  const missing = new Set();
  const check = row => { if (row.available === false && sourceOf(row)) missing.add(sourceOf(row)); };
  for (const row of session?.party ?? []) check(row);
  for (const enemy of session?.enemies ?? []) {
    check(enemy);
    for (const action of enemy.actions ?? []) check(action);
  }
  for (const row of Object.values(session?.submissions ?? {})) check(row);
  return missing;
}

// Availability is local to this client and must not be written into the world setting.
function applyMissingSources(session, missing) {
  if (!session || !missing?.size) return session;
  const check = row => missing.has(sourceOf(row)) && row.available == null ? { ...row, available: false } : row;
  return { ...session, party: (session.party ?? []).map(check),
    enemies: (session.enemies ?? []).map(enemy => ({ ...check(enemy), actions: (enemy.actions ?? []).map(check) })),
    submissions: Object.fromEntries(Object.entries(session.submissions ?? {}).map(([id,row]) => [id,check(row)])) };
}

export class RebreyaQuickEncounterApplication extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "rebreya-gen-quick-encounter-app",
    classes: ["rebreya-gen", "rebreya-quick-encounter"],
    tag: "section",
    window: { title: "Быстрый энкаунтер", icon: "fa-solid fa-bolt", resizable: true },
    position: { width: 1040, height: 760 }
  };

  constructor({ store, adapter = {}, capability = { status: "supported" } } = {}, appOptions = {}) {
    super(appOptions);
    this.store = store;
    this.adapter = {
      resolveDroppedActor: adapter.resolveDroppedActor ?? resolveDroppedActor,
      snapshotPartyGroup: adapter.snapshotPartyGroup ?? snapshotPartyGroup,
      snapshotEnemyActor: adapter.snapshotEnemyActor ?? snapshotEnemyActor,
      executeEnemyAction: adapter.executeEnemyAction ?? executeEnemyAction,
      restoreQuickEncounterSession: adapter.restoreQuickEncounterSession ?? restoreQuickEncounterSession
    };
    this.capability = capability;
    this.actionLocks = new Set();
    this.session = null;
    this.revision = -1;
    this.unsubscribe = this.store?.subscribe?.((snapshot, completed) =>
      this.refresh(completed ?? snapshot.active, snapshot.revision));
  }

  async initialize() {
    const snapshot = await this.store?.load?.();
    const restored = snapshot?.active ? await this.adapter.restoreQuickEncounterSession(snapshot.active) : null;
    if (restored && (this.revision < 0 || restored.id === this.session?.id)) {
      this.availabilitySession = restored.id;
      this.unavailable = missingSources(restored);
    }
    this.refresh(restored, snapshot?.revision);
    if (!this.session && this.store?.createDraft) {
      this.session = await this.store.createDraft({ initialDifficulty: 0, party: [], enemies: [] });
    }
    return this;
  }

  refresh(session, revision) {
    if (Number.isInteger(revision)) {
      if (revision <= this.revision) return this.session;
      this.revision = revision;
    }
    if (this.availabilitySession !== session?.id) this.unavailable = null;
    this.session = applyMissingSources(session, this.unavailable);
    if (this.rendered) this.render(false);
    return this.session;
  }

  renderContent() {
    const user = globalThis.game?.user;
    const owner = Boolean(user?.isGM && this.session?.ownerUserId === user.id);
    const users = globalThis.game?.users;
    const ownerId = this.session?.ownerUserId;
    const ownerUser = users?.get ? users.get(ownerId) : users?.find?.(candidate => candidate.id === ownerId);
    if (executingPurchases.size && this.rendered) {
      for (const id of Object.keys(this.session?.purchases ?? {})) {
        executingPurchases.get(executionKey(this.session, id))?.add(this);
      }
    }
    return renderQuickEncounterContent(this.session, {
      owner,
      ownerActive: ownerUser?.active === true,
      systemSupported: this.capability?.status === "supported",
      systemReason: this.capability?.reason
    });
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
    root.addEventListener("click", event => { void this.runUiHandler(this.onAction, event); });
    root.addEventListener("change", event => { void this.runUiHandler(this.onChange, event); });
    root.addEventListener("dragover", event => this.onDragOver(event));
    root.addEventListener("dragleave", event => this.onDragLeave(event));
    root.addEventListener("drop", event => { void this.runUiHandler(this.onDrop, event); });
    return root;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  _onClose(options) {
    this.unsubscribe?.();
    this.unsubscribe = null;
    super._onClose(options);
  }

  async runUiHandler(handler, event) {
    try { return await handler.call(this, event); }
    catch (error) {
      if (!error?.quickEncounterNotified) {
        globalThis.ui?.notifications?.error?.(error?.message || "Не удалось выполнить действие быстрого энкаунтера.");
      }
      return undefined;
    }
  }

  async #dispatch(event) {
    try {
      const session = await this.store.dispatch(event);
      if (!this.unsubscribe) this.refresh(session);
      return session;
    }
    catch (error) {
      globalThis.ui?.notifications?.error?.(error?.message || "Не удалось сохранить быстрый энкаунтер.");
      try { error.quickEncounterNotified = true; } catch (_ignored) { /* immutable external error */ }
      throw error;
    }
  }

  async onAction(event) {
    const control = event?.target?.closest?.("[data-action]");
    if (!control || control.disabled) return;
    event.preventDefault?.();
    const action = control.dataset.action;
    const submissionId = control.dataset.submissionId;
    const purchaseId = control.dataset.purchaseId;
    const sessionId = this.session?.id;
    const eventFor = (type, extra = {}) => ({ eventId: eventId(type.toLowerCase()), sessionId, type, ...extra });

    if (action === "takeover") {
      const session = await this.store.takeover();
      if (!this.unsubscribe) this.refresh(session);
      return;
    }
    if (action === "accept-submission" || action === "edit-submission") {
      const field = control.closest?.(".ttg-quick-submission")?.querySelector?.('[name="submissionPrice"]');
      const payload = { submissionId };
      if (field || action === "edit-submission") {
        const value = submissionPrice(field?.value);
        if (!Number.isFinite(value)) return globalThis.ui?.notifications?.warn?.("Стоимость должна быть неотрицательной и кратной 0,5.");
        payload.difficultyReduction = value;
      }
      if (action === "edit-submission") return this.#dispatch(eventFor("SUBMISSION_PRICED", payload));
      return this.performLockedAction(`accept:${submissionId}`,
        () => this.#dispatch(eventFor("SUBMISSION_ACCEPTED", payload)));
    }
    if (action === "remove-submission") return this.#dispatch(eventFor("SUBMISSION_REMOVED", { submissionId }));
    if (action === "revert-submission") return this.#dispatch(eventFor("SUBMISSION_REVERTED", { submissionId }));
    if (action === "start-encounter") return this.#dispatch(eventFor("SESSION_STARTED"));
    if (action === "advance-phase") return this.#dispatch(eventFor(
      this.session?.phase?.endsWith("players") ? "PLAYER_PHASE_ENDED" : "RESPONSE_PHASE_ENDED"
    ));
    if (action === "complete-encounter") return this.#dispatch(eventFor("SESSION_COMPLETED"));
    if (action === "remove-enemy") return this.#dispatch(eventFor("ENEMY_REMOVED", { enemyUuid: control.dataset.enemyUuid }));
    if ((action === "commit-pending" || action === "cancel-pending")
      && executingPurchases.has(executionKey(this.session, purchaseId))) return;
    if (action === "commit-pending") return this.#dispatch(eventFor("ENEMY_ACTION_COMMITTED", { purchaseId }));
    if (action === "cancel-pending") return this.#dispatch(eventFor("ENEMY_ACTION_CANCELLED", { purchaseId }));
    if (action === "add-manual-action") {
      const form = control.closest?.(".ttg-quick-manual-action");
      const name = String(form?.querySelector?.('[name="manualActionName"]')?.value ?? "").trim();
      const cost = Number(form?.querySelector?.('[name="manualActionCost"]')?.value);
      if (!name || !ACTION_COSTS.includes(cost)) return globalThis.ui?.notifications?.warn?.("Укажите название и цену 4, 10, 15 или 20.");
      return this.#dispatch(eventFor("MANUAL_ACTION_ADDED", {
        enemyUuid: "environment",
        action: { id: eventId("manual"), name, cost, descriptive: true, executable: true }
      }));
    }
    if (action === "execute-enemy-action") {
      const actionId = control.dataset.enemyAction;
      const selected = findQuickEnemyAction(this.session, control.dataset.enemyUuid, actionId);
      if (!selected || selected.enemy.available === false || selected.action.available === false || selected.action.executable === false) return;
      const { enemy: { actorUuid: enemyUuid }, action: enemyAction } = selected;
      const purchase = eventId("purchase");
      return this.performLockedAction(`enemy:${enemyUuid}:${actionId}`, async () => {
        const key = executionKey(this.session, purchase);
        if (executingPurchases.has(key)) return;
        const views = new Set([this]);
        executingPurchases.set(key, views);
        try {
          const pending = await this.#dispatch(eventFor("ENEMY_ACTION_PENDING", { purchaseId: purchase, enemyUuid, actionId, cost: enemyAction.cost }));
          if (pending?.purchases?.[purchase]?.status !== "pending" || executionKey(pending, purchase) !== key) return;
          const result = await this.adapter.executeEnemyAction(enemyAction);
          if (result.status === "committed") {
            return await this.#dispatch(eventFor("ENEMY_ACTION_COMMITTED", { purchaseId: purchase, resultMessageUuid: result.resultMessageUuid }));
          }
          await this.#dispatch(eventFor("ENEMY_ACTION_CANCELLED", { purchaseId: purchase, reason: result.error?.message ?? result.status }));
          if (result.status === "failed") globalThis.ui?.notifications?.error?.(result.error?.message || "Действие не выполнено.");
          return result;
        } finally {
          executingPurchases.delete(key);
          for (const view of views) {
            if (view.rendered && view.session?.purchases?.[purchase]?.status === "pending") view.render(false);
          }
        }
      });
    }
  }

  async onChange(event) {
    const input = event?.target;
    if (input?.name === "enemyActionCost") {
      const cost = Number(input.value);
      if (!ACTION_COSTS.includes(cost)) return globalThis.ui?.notifications?.warn?.("Цена действия должна быть 4, 10, 15 или 20.");
      return this.#dispatch({
        eventId: eventId("reprice"), sessionId: this.session?.id,
        type: "ENEMY_ACTION_REPRICED",
        enemyUuid: input.dataset.enemyUuid,
        actionId: input.dataset.enemyAction,
        cost
      });
    }
    if (input?.name !== "initialDifficulty") return;
    const value = Number(input.value);
    if (!(value > 0)) return globalThis.ui?.notifications?.warn?.("Сложность должна быть положительной.");
    return this.#dispatch({ eventId: eventId("difficulty"), sessionId: this.session?.id, type: "DIFFICULTY_SET", value });
  }

  onDragOver(event) {
    const zone = event?.target?.closest?.("[data-drop-zone]");
    if (!zone) return;
    event.preventDefault?.();
    zone.classList?.add?.("is-dragover");
  }

  onDragLeave(event) {
    event?.target?.closest?.("[data-drop-zone]")?.classList?.remove?.("is-dragover");
  }

  async onDrop(event) {
    const zone = event?.target?.closest?.("[data-drop-zone]");
    if (!zone || this.session?.phase !== "draft") return;
    event.preventDefault?.();
    zone.classList?.remove?.("is-dragover");
    const editor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const dropData = editor?.getDragEventData?.(event) ?? {};
    const sessionId = this.session.id;
    const actor = await this.adapter.resolveDroppedActor(dropData);
    if (!actor) return globalThis.ui?.notifications?.warn?.("Не удалось определить Actor.");
    if (zone.dataset.dropZone === "party") {
      const party = await this.adapter.snapshotPartyGroup(actor);
      return this.#dispatch({ eventId: eventId("party"), sessionId, type: "PARTY_SET", party });
    }
    const enemy = await this.adapter.snapshotEnemyActor(actor, this.session?.party ?? []);
    return this.#dispatch({ eventId: eventId("enemy"), sessionId, type: "ENEMY_ADDED", enemy });
  }
}

export async function openQuickEncounterApplication(dependencies = {}) {
  const app = new RebreyaQuickEncounterApplication(dependencies, dependencies.appOptions ?? {});
  try {
    await app.initialize();
    app.render(true);
    return app;
  } catch (error) {
    app.unsubscribe?.();
    app.unsubscribe = null;
    throw error;
  }
}
