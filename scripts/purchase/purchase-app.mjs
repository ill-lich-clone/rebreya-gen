import {
  PURCHASE_DENOMINATIONS,
  addPurchaseItem,
  basketFingerprint,
  buildPurchasePayload,
  calculateDraftTotalCopper,
  formatCopperAsGold,
  hasUnresolvedPurchasePrice,
  isWorldPurchaseActor,
  purchasePayloadFingerprint,
  priceToCopper,
  removePurchaseRow,
  resolvePurchaseFormulaPrice,
  updatePurchaseRow
} from "./purchase-core.mjs";
import { PurchaseDraftConflictError, PurchaseDraftStore } from "./purchase-draft-store.mjs";
import { getMainApi } from "./purchase-panel-integration.mjs";
import { formatRebreyaPrice } from "./rebreya-price-adapter.mjs";
import {
  PurchaseSettlementStore,
  getPurchaseSettlementStore,
  registerShoppingSettlementSetting
} from "./purchase-settlement-store.mjs";
import {
  TRADE_DIE_STEPS,
  URBANIZATION_LEVELS,
  formatTradeDieLabel
} from "./purchase-trade-reserves.mjs";

const MODULE_ID = "rebreya-gen";
const APP_ID = `${MODULE_ID}-purchase`;

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function documentName(document) {
  return document?.documentName ?? document?.constructor?.documentName ?? "";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function isUncertainError(error) {
  const code = cleanText(error?.code).toLowerCase();
  return code.includes("timeout") || code === "request-timeout" || code === "socket-timeout";
}

function actorCurrency(actor) {
  const currency = actor?.system?.currency ?? {};
  return Object.fromEntries(Object.keys(PURCHASE_DENOMINATIONS).map(key => [key, Number(currency[key] ?? 0)]));
}

function actorCopper(actor) {
  return Object.entries(actorCurrency(actor)).reduce((total, [key, amount]) => (
    total + (Number.isFinite(amount) ? amount * PURCHASE_DENOMINATIONS[key] : 0)
  ), 0);
}

function formatPrice(price) {
  return `${price.value} ${price.denomination}`;
}

function actorTokenImage(actor) {
  return cleanText(actor?.prototypeToken?.texture?.src)
    || cleanText(actor?.img)
    || "icons/svg/mystery-man.svg";
}

async function resolveDropDocument(dropData, { fromUuid, game, canvas }) {
  const uuid = cleanText(dropData?.uuid);
  if (uuid && typeof fromUuid === "function") {
    const document = await fromUuid(uuid);
    if (document || dropData.type === "Actor" || dropData.type === "Token") return document;
  }
  if (dropData?.pack && dropData?.id) {
    const document = await game?.packs?.get?.(dropData.pack)?.getDocument?.(dropData.id);
    if (document) return document;
  }
  if (dropData?.type === "Token" && dropData?.id) {
    return canvas?.tokens?.get?.(dropData.id)?.document ?? canvas?.tokens?.get?.(dropData.id) ?? null;
  }
  if (dropData?.type === "Actor" && dropData?.id) return game?.actors?.get?.(dropData.id) ?? null;
  if (dropData?.type === "Item" && dropData?.id) return game?.items?.get?.(dropData.id) ?? null;
  return null;
}

function assertWorldPayer(actor) {
  if (!isWorldPurchaseActor(actor)) {
    throw new TypeError("Для закупки выберите персонажа мира или связанный с ним токен. У отвязанного токена отдельный кошелёк.");
  }
}

export async function resolvePurchaseTokenDrop(dropData, {
  fromUuid = uuid => globalThis.fromUuid?.(uuid) ?? globalThis.foundry?.utils?.fromUuid?.(uuid),
  user = globalThis.game?.user,
  game = globalThis.game,
  canvas = globalThis.canvas
} = {}) {
  if (!["Token", "Actor"].includes(dropData?.type)) throw new TypeError("Перетащите токен или персонажа.");
  const document = await resolveDropDocument(dropData, { fromUuid, game, canvas });
  const actor = dropData.type === "Actor" ? document : document?.actor;
  if (!actor || actor.type !== "character") throw new TypeError("Перетащите токен или персонажа типа character.");
  assertWorldPayer(actor);
  if (user?.isGM !== true && actor.isOwner !== true) throw new Error("У вас нет прав на этого персонажа.");
  return actor;
}

export async function resolvePurchaseItemDrop(dropData, {
  fromUuid = uuid => globalThis.fromUuid?.(uuid) ?? globalThis.foundry?.utils?.fromUuid?.(uuid),
  game = globalThis.game,
  canvas = globalThis.canvas
} = {}) {
  if (dropData?.type !== "Item") throw new TypeError("Перетащите Foundry Item.");
  const item = await resolveDropDocument(dropData, { fromUuid, game, canvas });
  if (!item || documentName(item) !== "Item") throw new TypeError("Перетащенный документ не является Item.");
  return item;
}

export async function openPurchaseDocument(uuid, {
  fromUuid = value => globalThis.fromUuid?.(value) ?? globalThis.foundry?.utils?.fromUuid?.(value)
} = {}) {
  const documentUuid = cleanText(uuid);
  if (!documentUuid || typeof fromUuid !== "function") throw new TypeError("Документ недоступен.");
  const document = await fromUuid(documentUuid);
  if (!document || typeof document.sheet?.render !== "function") throw new Error("Документ больше не найден.");
  document.sheet.render(true);
  return document;
}

async function evaluatePurchasePriceFormula(formula) {
  const RollClass = globalThis.Roll;
  if (typeof RollClass !== "function") throw new Error("Механизм бросков Foundry недоступен.");
  const roll = new RollClass(formula);
  const evaluated = await roll.evaluate();
  return evaluated ?? roll;
}

async function postPurchasePriceRoll({ actor, row, roll }) {
  if (typeof roll?.toMessage !== "function") throw new Error("Не удалось отправить бросок цены в чат.");
  const ChatMessageClass = globalThis.ChatMessage;
  const total = Number(roll.total);
  await roll.toMessage({
    speaker: ChatMessageClass?.getSpeaker?.({ actor }) ?? {},
    flavor: `Цена предмета «${escapeHtml(row.name)}»: ${escapeHtml(row.priceFormula.formula)} = ${escapeHtml(formatRebreyaPrice(total, row.priceFormula.denomination))}`
  });
}

async function confirmPurchaseItemClear({ pending = false } = {}) {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== "function") throw new Error("Окно подтверждения Foundry недоступно.");
  const content = pending
    ? "<p>Текущая закупка ожидает подтверждения транзакции. Очистить черновик и сбросить ожидание?</p>"
    : "<p>Удалить все предметы из текущего черновика закупки?</p>";
  return DialogV2.confirm({
    window: { title: "Очистить предметы" },
    content,
    modal: true,
    rejectClose: false
  });
}

function clearIdentity(actor, draft) {
  return JSON.stringify([actor?.uuid, draft?.revision, draft?.pendingPurchase?.transactionId,
    draft?.pendingPurchase?.fingerprint, basketFingerprint({ actorId: actor?.id, rows: draft?.rows })]);
}

export async function clearPurchaseItemsWithConfirmation(workflow, { confirm = confirmPurchaseItemClear } = {}) {
  if (typeof workflow?.clearItems !== "function") throw new TypeError("Черновик закупки недоступен.");
  const actor = workflow.actor;
  if (workflow.editing) await workflow.flush();
  if (actor !== workflow.actor) throw new PurchaseDraftConflictError();
  const draft = workflow.draft;
  const confirmed = clearIdentity(actor, draft);
  if (await confirm({ pending: Boolean(draft?.pendingPurchase) }) !== true) return false;
  await workflow.clearItems({ force: true, confirmed });
  return true;
}

export async function rollBasketStockQuantity({ settlementStore, actor, row, requestId }) {
  if (!Number.isSafeInteger(row?.quantity) || row.quantity < 1) throw new Error("Укажите корректное количество предметов.");
  if (typeof requestId !== "string" || !requestId.trim()) throw new Error("Не задан идентификатор проверки запасов.");
  let checked = 0;
  let lastReceipt = null;
  for (let index = 0; index < row.quantity; index += 1) {
    lastReceipt = await settlementStore.rollStock({ actor, row, requestId: `${requestId}:${index}` });
    checked += 1;
    if (lastReceipt.isFailure) break;
  }
  return {
    requested: row.quantity,
    checked,
    stopped: Boolean(lastReceipt?.isFailure),
    available: settlementStore.load().stockAvailableUnits?.[row.sourceUuid] ?? 0
  };
}

const checkingOut = new Set();

function assertIdle(actor) {
  if (checkingOut.has(actor?.id)) {
    throw Object.assign(new Error("Закупка этого персонажа уже выполняется."), { code: "purchase-busy" });
  }
}

function checkoutId(actor, draft, randomId) {
  // Two clients reading the same saved revision must submit one identity to Main.
  if (draft.revision > 0 && Number.isSafeInteger(draft.updatedAt) && draft.updatedAt > 0) {
    return `purchase_basket_${actor.id}_${draft.updatedAt.toString(36)}_${draft.revision.toString(36)}`;
  }
  return `purchase_basket_${cleanText(randomId())}`;
}

export class PurchaseWorkflow {
  #actor = null;
  #draft = null;
  #mainApi;
  #postPriceRoll;
  #randomId;
  #rollPriceFormula;
  #settlementStore;
  #store;
  #userProvider;

  constructor({
    store = new PurchaseDraftStore(),
    mainApi,
    settlementStore = null,
    randomId,
    rollPriceFormula = evaluatePurchasePriceFormula,
    postPriceRoll = postPurchasePriceRoll,
    userProvider = () => globalThis.game?.user
  } = {}) {
    if (typeof mainApi?.purchaseItemBasket !== "function") throw new TypeError("Rebreya Main purchase API недоступен.");
    this.#store = store;
    this.#mainApi = mainApi;
    this.#settlementStore = settlementStore;
    this.#randomId = randomId ?? (() => globalThis.foundry?.utils?.randomID?.() ?? globalThis.crypto?.randomUUID?.());
    this.#rollPriceFormula = rollPriceFormula;
    this.#postPriceRoll = postPriceRoll;
    this.#userProvider = userProvider;
  }

  get actor() { return this.#actor; }
  get editing() { return this.#store.hasQueuedEdit?.(this.#actor?.id) === true; }
  get draft() { return structuredClone(this.#draft); }
  get editable() { return isWorldPurchaseActor(this.#actor) && !checkingOut.has(this.#actor.id) && !this.#draft?.pendingPurchase; }

  selectActor(actor) {
    if (actor) assertWorldPayer(actor);
    this.#actor = actor ?? null;
    this.#draft = actor ? this.#store.load(actor) : null;
    return this.draft;
  }

  refreshActor(actor) {
    if (!isWorldPurchaseActor(actor) || actor.id !== this.#actor?.id) return false;
    this.#actor = actor;
    return true;
  }

  async addItem(item) {
    this.#assertEditable();
    return this.#persist(addPurchaseItem(this.#draft, item));
  }

  async updateRow(rowId, patch) {
    this.#assertEditable();
    const row = this.#draft.rows.find(candidate => candidate.rowId === rowId);
    if (!row) throw new Error("Строка закупки больше не найдена.");
    if (patch.unitPrice !== undefined && row.priceFormula) {
      if (!row.priceFormula.rolled) throw new Error("Сначала бросьте формульную цену.");
      if (this.#userProvider()?.isGM !== true) throw new Error("Только мастер может исправить выпавшую цену.");
      if (patch.unitPrice?.denomination !== row.priceFormula.denomination) {
        throw new Error("Валюта формульной цены задаётся предметом Ребреи.");
      }
    }
    return this.#persist(updatePurchaseRow(this.#draft, rowId, patch));
  }

  async rollPrice(rowId) {
    this.#assertEditable();
    const actor = this.#actor;
    await this.flush();
    if (actor !== this.#actor) throw new PurchaseDraftConflictError();
    const draft = this.#draft;
    const row = this.#draft.rows.find(candidate => candidate.rowId === rowId);
    if (!row) throw new Error("Строка закупки больше не найдена.");
    if (!row.priceFormula) throw new Error("У предмета нет формулы цены.");
    if (row.priceFormula.rolled) throw new Error("Цена этого предмета уже определена.");

    const roll = await this.#rollPriceFormula(row.priceFormula.formula);
    if (actor !== this.#actor || draft !== this.#draft) throw new PurchaseDraftConflictError();
    this.#assertEditable();
    const total = Number(roll?.total);
    const nextDraft = resolvePurchaseFormulaPrice(draft, rowId, total);
    try {
      const saved = await this.#store.save(actor, nextDraft, { expectedRevision: this.#draft.revision });
      if (this.#actor === actor) this.#draft = saved;
    }
    catch (error) {
      if (this.#actor === actor && error instanceof PurchaseDraftConflictError) this.#draft = this.#store.load(actor);
      throw error;
    }
    await this.#postPriceRoll({ actor, row, roll });
    return this.draft;
  }

  async removeRow(rowId) {
    this.#assertEditable();
    return this.#persist(removePurchaseRow(this.#draft, rowId));
  }

  async clearItems({ force = false, confirmed } = {}) {
    assertIdle(this.#actor);
    if (!force) this.#assertEditable();
    else if (!this.#actor) throw new Error("Выберите персонажа.");
    const changed = () => confirmed !== undefined && confirmed !== clearIdentity(this.#actor, this.#draft);
    if (changed()) throw new PurchaseDraftConflictError();
    if (!this.#draft.rows.length && !this.#draft.pendingPurchase) return this.draft;
    const actor = this.#actor;
    await this.flush();
    if (this.#actor !== actor || changed()) throw new PurchaseDraftConflictError();
    return this.#finishDraft(actor, this.#draft, { clear: true, release: true });
  }

  async resetPendingPurchase() {
    assertIdle(this.#actor);
    const actor = this.#actor;
    if (!actor) throw new Error("Выберите персонажа.");
    if (!this.#draft?.pendingPurchase) return this.draft;
    await this.flush();
    if (this.#actor !== actor) throw new PurchaseDraftConflictError();
    return this.#finishDraft(actor, this.#draft, { release: true });
  }

  async #saveDraft(actor, draft, changes) {
    try {
      const saved = await this.#store.save(actor, { ...draft, ...changes }, { expectedRevision: draft.revision });
      if (this.#actor === actor && this.#draft.revision <= saved.revision) this.#draft = saved;
      return saved;
    } catch (error) {
      if (this.#actor === actor && error instanceof PurchaseDraftConflictError) this.#draft = this.#store.load(actor);
      throw error;
    }
  }

  async #finishDraft(actor, draft, { release = false, clear = false } = {}) {
    if (release && draft.pendingPurchase && this.#settlementStore) {
      await this.#settlementStore.releasePurchase({ actor, transactionId: draft.pendingPurchase.transactionId });
    }
    return this.#saveDraft(actor, draft, { pendingPurchase: null, ...(clear ? { rows: [] } : {}) });
  }

  async flush() {
    if (!this.#actor) return null;
    const actor = this.#actor;
    const saved = await this.#store.flush(actor.id);
    if (saved && this.#actor === actor && this.#draft.revision <= saved.revision) this.#draft = saved;
    return this.draft;
  }

  async cleanupEmptyDraft() {
    if (!this.#actor || checkingOut.has(this.#actor.id)) return false;
    await this.flush();
    if (this.#draft.rows.length || this.#draft.pendingPurchase) return false;
    const actor = this.#actor;
    const expectedRevision = this.#draft.revision;
    this.#draft = await this.#store.clear(actor, {
      expectedRevision,
      fingerprint: basketFingerprint({ actorId: actor.id, rows: [] })
    });
    return true;
  }

  async purchase() {
    if (!this.#actor || !this.#draft?.rows?.length) throw new Error("Добавьте персонажа и предметы для закупки.");
    assertWorldPayer(this.#actor);
    assertIdle(this.#actor);
    const actor = this.#actor;
    checkingOut.add(actor.id);
    try { return await this.#checkout(actor); }
    finally { checkingOut.delete(actor.id); }
  }

  async #checkout(actor) {
    if (typeof this.#mainApi?.purchaseItemBasket !== "function") throw new Error("Rebreya Main purchase API недоступен.");
    await this.flush();
    if (actor !== this.#actor) throw new PurchaseDraftConflictError();
    let draft = this.#draft;
    const retry = Boolean(draft.pendingPurchase);
    let transactionId = draft.pendingPurchase?.transactionId;
    if (!transactionId) {
      const settlement = this.#settlementStore?.load?.() ?? {};
      const unavailable = draft.rows.find(row =>
        settlement.exhaustedItems?.includes(row.sourceUuid)
        && row.quantity > (settlement.stockAvailableUnits?.[row.sourceUuid] ?? 0));
      if (unavailable) {
        const available = settlement.stockAvailableUnits?.[unavailable.sourceUuid] ?? 0;
        throw new Error(available
          ? `Для «${unavailable.name}» доступно только ${available} экз. Уменьшите количество до ${available}.`
          : `Для «${unavailable.name}» доступно только 0 экз. Новые проверки недоступны до восстановления запасов.`);
      }
      const totalCopper = calculateDraftTotalCopper(draft);
      const availableCopper = actorCopper(actor);
      if (availableCopper < totalCopper) {
        throw new Error("Недостаточно средств у персонажа для совершения закупки.");
      }
      transactionId = checkoutId(actor, draft, this.#randomId);
    }
    const payload = buildPurchasePayload(draft, { actorId: actor.id, transactionId });
    const fingerprint = purchasePayloadFingerprint(payload);
    if (!retry) {
      draft = await this.#saveDraft(actor, draft, { pendingPurchase: { transactionId, fingerprint } });
    } else if (draft.pendingPurchase.fingerprint !== fingerprint) {
      throw new PurchaseDraftConflictError("Содержимое закупки не совпадает с ожидающей транзакцией.");
    }

    let reservation;
    if (this.#settlementStore?.reservePurchase) {
      try {
        reservation = await this.#settlementStore.reservePurchase({ actor, transactionId, rows: payload.rows, checkout: true });
        if (retry && reservation?.status && !["complete", "submit"].includes(reservation.checkout)) {
          throw Object.assign(new Error("Для безопасного повтора обновите модуль у активного мастера."), { code: "purchase-unconfirmed" });
        }
      } catch (error) {
        // Losing the response to a reservation write does not prove that the stock is free.
        if (error?.code === "reservation-released" || error?.code === "reservation-denied"
            || (!retry && ["gm-unavailable", "gm-module-unavailable"].includes(error?.code))) {
          await this.#finishDraft(actor, draft);
        }
        throw error;
      }
    }
    let result;
    try {
      result = reservation?.checkout === "complete" ? reservation.result : await this.#mainApi.purchaseItemBasket(payload);
    } catch (error) {
      if (!isUncertainError(error) && error?.code !== "purchase-unconfirmed") {
        await this.#finishDraft(actor, draft, { release: true });
      }
      throw error;
    }
    if (result?.status !== "committed" || (result.transactionId != null && result.transactionId !== transactionId)
        || (result.actorId != null && result.actorId !== actor.id)) {
      throw Object.assign(new Error("Закупка ещё не подтверждена Rebreya Main."), { code: "purchase-unconfirmed" });
    }
    await this.#finishDraft(actor, draft, { clear: true });
    return result;
  }

  async #persist(nextDraft) {
    const actor = this.#actor;
    const expectedRevision = this.#draft.revision;
    const optimistic = structuredClone(nextDraft);
    this.#draft = optimistic;
    try {
      const saved = await this.#store.queueSave(actor, nextDraft, { expectedRevision });
      if (this.#actor?.id === actor.id && this.#draft === optimistic) this.#draft = saved;
      return this.draft;
    }
    catch (error) {
      if (this.#actor === actor && error instanceof PurchaseDraftConflictError) {
        this.#draft = this.#store.load(actor);
      }
      throw error;
    }
  }

  #assertEditable() {
    if (!this.#actor) throw new Error("Сначала выберите персонажа.");
    assertIdle(this.#actor);
    assertWorldPayer(this.#actor);
    if (!this.editable) throw new Error("Закупка ожидает результат предыдущей транзакции.");
  }
}

let activePurchaseApp = null;

export class RebreyaPurchaseApplication extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: [MODULE_ID, "rebreya-main", "rebreya-purchase"],
    tag: "section",
    window: { title: "Закупка персонажа", icon: "fa-solid fa-basket-shopping", resizable: true },
    position: { width: 1180, height: 720 }
  };

  #unsubscribeSettlement = null;
  #stockRequestIds = new Map();

  constructor({ store, settlementStore, mainApi, ...options } = {}) {
    super(options);
    this.store = store ?? new PurchaseDraftStore();
    this.settlementStore = settlementStore ?? getPurchaseSettlementStore();
    this.workflow = new PurchaseWorkflow({ store: this.store, settlementStore: this.settlementStore, mainApi: mainApi ?? getMainApi() });
    this.busy = false;
    this.error = "";
    this.#unsubscribeSettlement = this.settlementStore.subscribe(() => {
      if (this.rendered) this.render({ force: true, focus: false });
    });
  }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "rg-purchase rm-app-shell";
    root.innerHTML = this.#render();
    root.addEventListener("click", event => { void this.#onClick(event); });
    root.addEventListener("change", event => { void this.#onChange(event); });
    root.addEventListener("dragover", event => this.#onDragOver(event));
    root.addEventListener("dragleave", event => this.#onDragLeave(event));
    root.addEventListener("drop", event => { void this.#onDrop(event); });
    return root;
  }

  _replaceHTML(result, content) { content.replaceChildren(result); }

  async _onClose(options) {
    if (activePurchaseApp === this) activePurchaseApp = null;
    this.#unsubscribeSettlement?.();
    this.#unsubscribeSettlement = null;
    this.#stockRequestIds.clear();
    try { await this.workflow.cleanupEmptyDraft(); }
    catch (error) { console.error(`${MODULE_ID} | Purchase draft cleanup failed.`, error); }
    return super._onClose(options);
  }

  refreshActor(actor, { reloadDraft = true } = {}) {
    if (!isWorldPurchaseActor(actor) || actor.id !== this.workflow.actor?.id) return false;
    if (reloadDraft && !this.workflow.editing) this.workflow.selectActor(actor);
    else this.workflow.refreshActor(actor);
    this.render({ force: true, focus: false });
    return true;
  }

  #render() {
    const actor = this.workflow.actor;
    const draft = this.workflow.draft ?? { rows: [], pendingPurchase: null };
    const totalCopper = calculateDraftTotalCopper(draft);
    const availableCopper = actorCopper(actor);
    const actorOptions = this.store.listAvailableActors(globalThis.game?.actors?.contents ?? [], {
      nonEmptyOnly: globalThis.game?.user?.isGM === true
    });
    if (actor && !actorOptions.some(option => option.id === actor.id)) actorOptions.unshift(actor);
    const frozen = !this.workflow.editable || this.busy;
    const pending = Boolean(draft.pendingPurchase);
    const unresolvedPrice = hasUnresolvedPurchasePrice(draft);
    const cannotAfford = !pending && availableCopper < totalCopper;

    const settlement = this.settlementStore.load();
    const blockedItem = !pending && draft.rows.some(row => settlement.exhaustedItems?.includes(row.sourceUuid)
      && row.quantity > (settlement.stockAvailableUnits?.[row.sourceUuid] ?? 0));
    const calendar = this.settlementStore.getCalendar();
    const cities = this.settlementStore.listCities();
    const dateLabel = calendar
      ? `${calendar.day ?? ""} ${calendar.monthName || calendar.month || ""} ${calendar.year ?? ""}`.trim()
      : "";

    return `
      <div class="rg-purchase__layout ${frozen ? "is-frozen" : ""}">
        <aside class="rg-purchase__character rm-app-sidebar">
          <h2>Персонаж</h2>
          <div class="rg-purchase__token-drop" data-drop-zone="token">
            ${actor ? `<img src="${escapeHtml(actorTokenImage(actor))}" alt=""><button type="button" class="rm-link-button rg-purchase__actor-link" data-action="open-document" data-uuid="${escapeHtml(actor.uuid)}">${escapeHtml(actor.name)}</button>` : `<i class="fa-solid fa-user-plus"></i><span>Токен или персонаж</span>`}
          </div>
          <div class="rm-field rg-purchase__actor-field">
            <label>Черновик персонажа</label>
            <select data-action="select-actor" ${this.busy ? "disabled" : ""}>
              <option value="">— выберите —</option>
              ${actorOptions.map(option => `<option value="${escapeHtml(option.id)}" ${option.id === actor?.id ? "selected" : ""}>${escapeHtml(option.name)}</option>`).join("")}
            </select>
          </div>
          <dl class="rg-purchase__summary">
            ${Object.entries(actorCurrency(actor)).map(([key, value]) => `<div><dt>${key.toUpperCase()}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}
            <div class="rg-purchase__total"><dt>Стоимость</dt><dd>${escapeHtml(formatCopperAsGold(totalCopper))}</dd></div>
            <div><dt>Остаток</dt><dd>${escapeHtml(formatCopperAsGold(actor ? availableCopper - totalCopper : 0))}</dd></div>
          </dl>

          <section class="rg-purchase__settlement">
            <div class="rg-purchase__settlement-header">
              <h3>Поселение и запасы</h3>
              ${dateLabel ? `<span class="rg-purchase__calendar-date" title="Дата по календарю группы"><i class="fa-regular fa-calendar"></i> ${escapeHtml(dateLabel)}</span>` : ""}
            </div>

            <div class="rm-field rg-purchase__city-field">
              <label>Город / поселение</label>
              <input type="text" list="rg-purchase-cities" data-action="change-city" value="${escapeHtml(settlement.cityName)}" placeholder="Квадрант" ${this.busy ? "disabled" : ""}>
              <datalist id="rg-purchase-cities">
                ${cities.map(city => `<option value="${escapeHtml(city.name)}"></option>`).join("")}
              </datalist>
            </div>

            <div class="rm-field rg-purchase__urban-field">
              <label>Уровень урбанизации (УУ)</label>
              <select data-action="change-urbanization" ${this.busy ? "disabled" : ""}>
                ${URBANIZATION_LEVELS.map(entry => `<option value="${entry.level}" ${entry.level === settlement.urbanization ? "selected" : ""}>${escapeHtml(entry.label)}</option>`).join("")}
              </select>
            </div>

            <div class="rg-purchase__stock-status">
              <div class="rg-purchase__stock-stat">
                <span class="rg-purchase__stock-title">Кость запасов:</span>
                <span class="rg-purchase__stock-badge ${settlement.currentDie ? "is-active" : "is-empty"}">
                  <i class="fa-solid fa-dice-d20"></i> ${escapeHtml(formatTradeDieLabel(settlement.currentDie))}
                </span>
              </div>
              ${globalThis.game?.user?.isGM === true ? `<div class="rm-field rg-purchase__manual-die"><label>Поправка мастера</label>
                <select data-action="change-current-die" aria-label="Скорректировать кость запасов" ${this.busy ? "disabled" : ""}>
                  <option value="" ${settlement.currentDie === null ? "selected" : ""}>Исчерпано</option>
                  ${TRADE_DIE_STEPS.map(die => `<option value="${die}" ${settlement.currentDie === die ? "selected" : ""}>${escapeHtml(formatTradeDieLabel(die))}</option>`).join("")}
                </select>
              </div>` : ""}
              <div class="rg-purchase__stock-stat">
                <span class="rg-purchase__stock-title">Штраф:</span>
                <span class="rg-purchase__stock-badge is-penalty">
                  ${settlement.currentPenalty ? `-${settlement.currentPenalty}` : "0"}
                </span>
              </div>
            </div>
          </section>
          ${pending ? `
            <div class="rg-purchase__pending-box">
              <p class="rg-purchase__pending"><i class="fa-solid fa-clock-rotate-left"></i> Ожидается подтверждение. Повтор использует ту же транзакцию.</p>
              <button type="button" class="rm-button rg-purchase__reset-pending" data-action="reset-pending" ${this.busy ? "disabled" : ""}>
                <i class="fa-solid fa-arrow-rotate-left"></i> Сбросить ожидание
              </button>
            </div>
          ` : ""}
          ${this.error ? `<p class="rg-purchase__error">${escapeHtml(this.error)}</p>` : ""}
        </aside>
        <main class="rg-purchase__basket rm-app-main" data-drop-zone="item">
          <div class="rg-purchase__rows">
            ${draft.rows.length ? draft.rows.map(row => this.#renderRow(row, frozen, settlement)).join("") : `<p class="rg-purchase__empty">Предметы ещё не добавлены.</p>`}
          </div>
        </main>
      </div>
      <footer class="rg-purchase__footer">
        <button type="button" class="rm-button rm-button--danger rg-purchase__clear" data-action="clear-items" ${(!draft.rows.length && !pending) || this.busy ? "disabled" : ""}>
          <i class="fa-solid fa-trash"></i> Очистить предметы
        </button>
        <button type="button" class="rm-button rm-button--primary rg-purchase__buy" data-action="purchase" ${!actor || !draft.rows.length || this.busy || unresolvedPrice || cannotAfford || blockedItem ? "disabled" : ""}>
          <i class="fa-solid fa-coins"></i> ${pending ? "Повторить покупку" : "Купить"}
        </button>
      </footer>`;
  }

  #renderRow(row, frozen, settlement) {
    const formulaPrice = row.priceFormula ?? null;
    const unresolvedPrice = Boolean(formulaPrice && !formulaPrice.rolled);
    const canEditPrice = !frozen && (!formulaPrice || (formulaPrice.rolled && globalThis.game?.user?.isGM === true));
    const priceLock = frozen ? "disabled" : canEditPrice ? "" : "readonly";
    const priceControl = unresolvedPrice
      ? `<div class="rg-purchase-row__price-roll"><input type="text" value="${escapeHtml(formulaPrice.formula)}" title="${escapeHtml(`${formulaPrice.formula} ${formulaPrice.denomination}`)}" readonly><button type="button" class="rm-icon-button" data-action="roll-price" title="Бросить цену" aria-label="Бросить цену" ${frozen ? "disabled" : ""}><i class="fa-solid fa-dice"></i></button></div>`
      : `<input type="number" min="0" step="${1 / PURCHASE_DENOMINATIONS[row.unitPrice.denomination]}" data-field="price" value="${escapeHtml(row.unitPrice.value)}" ${priceLock}>`;
    const exhausted = settlement?.exhaustedItems?.includes(row.sourceUuid) === true;
    const available = settlement?.stockAvailableUnits?.[row.sourceUuid] ?? 0;
    const exceedsStock = exhausted && row.quantity > available;
    return `<article class="rg-purchase-row ${exhausted ? "is-exhausted" : ""}" data-row-id="${escapeHtml(row.rowId)}">
      <img src="${escapeHtml(row.img)}" alt="">
      <div class="rg-purchase-row__name"><button type="button" class="rm-link-button rg-purchase-row__document" data-action="open-document" data-uuid="${escapeHtml(row.sourceUuid)}">${escapeHtml(row.name)}</button><small>${escapeHtml(row.sourceUuid)}</small>${row.rarity ? `<small>Редкость: ${escapeHtml(row.rarity)}</small>` : ""}${exhausted ? `<small class="rg-purchase-row__exhausted">Осталось ${available} экз. из общего запаса.${exceedsStock ? (available ? ` Уменьшите количество до ${available}.` : " Больше экземпляров нет.") : ""} Новые проверки недоступны.</small>` : ""}</div>
      <div class="rm-field rg-purchase-row__field"><label>Цена</label>${priceControl}</div>
      <div class="rm-field rg-purchase-row__field"><label>Валюта</label><select data-field="denomination" ${frozen || formulaPrice ? "disabled" : ""}>${Object.keys(PURCHASE_DENOMINATIONS).map(key => `<option value="${key}" ${key === row.unitPrice.denomination ? "selected" : ""}>${key}</option>`).join("")}</select></div>
      <div class="rm-field rg-purchase-row__field"><label>Кол-во</label><input type="number" min="1" step="1" data-field="quantity" value="${row.quantity}" ${frozen ? "disabled" : ""}></div>
      <div class="rm-field rg-purchase-row__field rg-purchase-row__subtotal"><label>Сумма</label><output>${unresolvedPrice ? "—" : formatPrice({ value: priceToCopper(row.unitPrice) * row.quantity / PURCHASE_DENOMINATIONS[row.unitPrice.denomination], denomination: row.unitPrice.denomination })}</output></div>
      <button type="button" class="rm-icon-button rg-purchase-row__roll-stock" data-action="roll-stock" title="Бросить кость торговых запасов" aria-label="Бросить кость торговых запасов" ${frozen || !this.workflow.actor || !settlement?.currentDie || exhausted ? "disabled" : ""}><i class="fa-solid fa-boxes-stacked"></i></button>
      <button type="button" class="rm-icon-button rm-button--danger" data-action="remove-row" title="Удалить" aria-label="Удалить" ${frozen ? "disabled" : ""}><i class="fa-solid fa-trash"></i></button>
    </article>`;
  }

  async #onClick(event) {
    if (this.busy) return;
    const button = event.target?.closest?.("[data-action]");
    if (!button) return;
    if (button.dataset.action === "open-document") {
      await this.#run(() => openPurchaseDocument(button.dataset.uuid));
      return;
    }
    if (button.dataset.action === "reset-pending") {
      await this.#run(() => this.workflow.resetPendingPurchase(), { success: "Ожидание транзакции сброшено." });
      return;
    }
    if (button.dataset.action === "remove-row") {
      await this.#run(() => this.workflow.removeRow(button.closest("[data-row-id]")?.dataset.rowId));
      return;
    }
    if (button.dataset.action === "roll-stock") {
      const rowId = button.closest("[data-row-id]")?.dataset.rowId;
      const row = this.workflow.draft?.rows?.find(candidate => candidate.rowId === rowId);
      if (row) {
        const requestId = this.#stockRequestIds.get(rowId)
          ?? globalThis.crypto?.randomUUID?.()
          ?? `stock-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        this.#stockRequestIds.set(rowId, requestId);
        const outcome = await this.#run(() => rollBasketStockQuantity({
          settlementStore: this.settlementStore, actor: this.workflow.actor, row, requestId
        }), { busy: true });
        if (outcome?.ok && outcome.result.stopped && row.quantity > outcome.result.available) {
          globalThis.ui?.notifications?.warn?.(
            `Для «${row.name}» доступно только ${outcome.result.available} экз. из ${row.quantity}. Уменьшите количество до ${outcome.result.available}.`
          );
        }
        if (outcome?.ok || outcome?.error?.code !== "socket-timeout") this.#stockRequestIds.delete(rowId);
      }
      return;
    }
    if (button.dataset.action === "clear-items") {
      await this.#run(() => clearPurchaseItemsWithConfirmation(this.workflow));
      return;
    }
    if (button.dataset.action === "roll-price") {
      await this.#run(() => this.workflow.rollPrice(button.closest("[data-row-id]")?.dataset.rowId), { busy: true });
      return;
    }
    if (button.dataset.action === "purchase") {
      await this.#run(() => this.workflow.purchase(), { busy: true, success: "Закупка завершена." });
    }
  }

  async #onChange(event) {
    if (this.busy) return;
    const target = event.target;
    if (target?.dataset?.action === "select-actor") {
      await this.workflow.flush();
      const actor = globalThis.game?.actors?.get?.(target.value) ?? globalThis.game?.actors?.contents?.find?.(candidate => candidate.id === target.value);
      this.workflow.selectActor(actor ?? null);
      this.error = "";
      this.render({ force: true, focus: false });
      return;
    }
    if (target?.dataset?.action === "change-city") {
      const cityName = String(target.value ?? "").trim();
      const matchedCity = this.settlementStore.listCities().find(city => city.name.toLowerCase() === cityName.toLowerCase());
      await this.#run(() => this.settlementStore.save({
        cityName: cityName || "Квадрант",
        ...(matchedCity ? { urbanization: matchedCity.rank } : {})
      }));
      return;
    }
    if (target?.dataset?.action === "change-urbanization") {
      const urbanization = Number(target.value);
      await this.#run(() => this.settlementStore.save({ urbanization }));
      return;
    }
    if (target?.dataset?.action === "change-current-die") {
      if (globalThis.game?.user?.isGM !== true) return;
      await this.#run(() => this.settlementStore.save({ currentDie: target.value || null }));
      return;
    }
    const rowElement = target?.closest?.("[data-row-id]");
    if (!rowElement || !target.dataset.field) return;
    const row = this.workflow.draft.rows.find(candidate => candidate.rowId === rowElement.dataset.rowId);
    const patch = target.dataset.field === "quantity"
      ? { quantity: Number(target.value) }
      : { unitPrice: {
          value: target.dataset.field === "price" ? target.value : row.unitPrice.value,
          denomination: target.dataset.field === "denomination" ? target.value : row.unitPrice.denomination
        } };
    await this.#run(() => this.workflow.updateRow(row.rowId, patch));
  }

  #onDragOver(event) {
    const zone = event.target?.closest?.("[data-drop-zone]");
    if (!zone) return;
    event.preventDefault();
    zone.classList.add("is-dragover");
  }

  #onDragLeave(event) {
    const zone = event.target?.closest?.("[data-drop-zone]");
    if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("is-dragover");
  }

  async #onDrop(event) {
    const zone = event.target?.closest?.("[data-drop-zone]");
    if (!zone) return;
    event.preventDefault();
    zone.classList.remove("is-dragover");
    await this.#run(async () => {
      const dropData = readDropData(event);
      if (zone.dataset.dropZone === "token") {
        await this.workflow.flush();
        this.workflow.selectActor(await resolvePurchaseTokenDrop(dropData));
      }
      else {
        await this.workflow.addItem(await resolvePurchaseItemDrop(dropData));
      }
    });
  }

  async #run(callback, { busy = false, success = "" } = {}) {
    if (this.busy) return;
    this.busy = busy;
    this.error = "";
    try {
      const result = await callback();
      if (success) globalThis.ui?.notifications?.info?.(success);
      return { ok: true, result };
    }
    catch (error) {
      this.error = error?.message ?? "Операция закупки не выполнена.";
      globalThis.ui?.notifications?.error?.(this.error);
      return { ok: false, error };
    }
    finally {
      if (busy) this.busy = false;
      this.render({ force: true, focus: false });
    }
  }
}

function readDropData(event) {
  const editor = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  if (typeof editor?.getDragEventData === "function") return editor.getDragEventData(event);
  const raw = event?.dataTransfer?.getData?.("text/plain");
  try { return JSON.parse(raw || "{}"); }
  catch { return {}; }
}

export function openPurchaseApp({ actor = null } = {}) {
  if (actor) {
    try { assertWorldPayer(actor); }
    catch (error) { globalThis.ui?.notifications?.warn?.(error.message); return null; }
  }
  if (!getMainApi()?.purchaseItemBasket) {
    globalThis.ui?.notifications?.error?.("Для закупки требуется активный Rebreya Main 1.4.168 или новее.");
    return null;
  }
  if (activePurchaseApp?.rendered) {
    if (actor) activePurchaseApp.workflow.selectActor(actor);
    activePurchaseApp.render({ force: true });
    activePurchaseApp.bringToFront();
    return activePurchaseApp;
  }
  activePurchaseApp = new RebreyaPurchaseApplication({ mainApi: getMainApi() });
  void activePurchaseApp.settlementStore.loadCities?.().catch(error => {
    console.warn(`${MODULE_ID} | Не удалось загрузить каталог городов:`, error);
  });
  void activePurchaseApp.settlementStore.checkCalendar?.().catch(error => {
    console.warn(`${MODULE_ID} | Не удалось проверить календарь закупки:`, error);
  });
  if (actor) activePurchaseApp.workflow.selectActor(actor);
  activePurchaseApp.render(true);
  return activePurchaseApp;
}

export function refreshOpenPurchaseApp(actor, options) {
  if (!actor && activePurchaseApp?.rendered) {
    activePurchaseApp.render({ force: true, focus: false });
    return true;
  }
  return activePurchaseApp?.refreshActor(actor, options) ?? false;
}
