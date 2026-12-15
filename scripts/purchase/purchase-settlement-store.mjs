import {
  buildDefaultSettlementContext,
  degradeTradeDie,
  formatTradeDieLabel,
  getUrbanizationDefinition,
  normalizeSettlementContext,
  resolveItemRarityPenalty,
  TRADE_DIE_STEPS
} from "./purchase-trade-reserves.mjs";
import { PurchaseSettlementSync } from "./purchase-settlement-sync.mjs";
import { getMainApi } from "./purchase-panel-integration.mjs";
import { actorCurrencyToCopper, isWorldPurchaseActor, priceToCopper, purchasePayloadFingerprint, readPurchaseDraftFlag } from "./purchase-core.mjs";

function reservationDenied(message) {
  return Object.assign(new Error(message), { code: "reservation-denied" });
}

function sameQuantities(expected, rows) {
  return Array.isArray(rows) && rows.length === Object.keys(expected).length
    && new Set(rows.map(row => row.sourceUuid)).size === rows.length
    && rows.every(row => expected[row.sourceUuid] === row.quantity);
}

function matchesRequest(reservation, receipt) {
  const { transactionId, senderId, actorUuid, fingerprint } = reservation;
  const request = receipt?.request;
  if (!request || !fingerprint || receipt.id !== transactionId || request.transactionId !== transactionId
    || actorUuid !== `Actor.${request.actorId}` || request.requestedByUserId !== senderId
    || receipt.fingerprint !== fingerprint || request.fingerprint !== fingerprint
    || !sameQuantities(reservation.rows, request.rows)) return false;
  try { return purchasePayloadFingerprint(request) === fingerprint; }
  catch { return false; }
}

// A split stack keeps Main's transaction flag. Counting matching Items alone
// could charge the buyer for another row that is no longer present.
function matchesDelivery(actor, receipt) {
  if (!["prepared", "items-applied", "currency-applied", "compensating"].includes(receipt.phase)) return true;
  if (receipt.phase === "prepared") {
    // No debit is possible before the items-applied checkpoint. A matching
    // post-payment balance at this stage belongs to a different operation.
    const before = receipt.descriptor?.currency?.beforeCopper;
    if (!Number.isSafeInteger(before) || !actor.system?.currency) return false;
    try { if (actorCurrencyToCopper(actor.system.currency) !== before) return false; }
    catch { return false; }
  }
  const items = actor.items?.contents ?? actor.items?.values?.() ?? actor.items;
  if (!items?.[Symbol.iterator]) return false;
  const rows = [...receipt.request.rows].sort((a, b) => a.rowId.localeCompare(b.rowId));
  const pending = new Map(rows.map((row, i) => [row.rowId, { row, uuid: receipt.itemUuids?.[i] }]));
  if (pending.size !== rows.length) return false;
  const checkpoint = receipt.itemUuids != null;
  if (checkpoint && (!Array.isArray(receipt.itemUuids) || receipt.itemUuids.length !== rows.length ||
      new Set(receipt.itemUuids).size !== rows.length)) return false;
  if (!checkpoint && ["items-applied", "currency-applied"].includes(receipt.phase)) return false;
  for (const item of items) {
    const flag = item.flags?.["rebreya-main"]?.purchaseBasketTransaction ??
      item._source?.flags?.["rebreya-main"]?.purchaseBasketTransaction;
    if (flag?.transactionId !== receipt.id) continue;
    const match = pending.get(flag.rowId);
    if (!match || flag.version !== 1 || flag.sourceUuid !== match.row.sourceUuid ||
        item.system?.quantity !== match.row.quantity ||
        (checkpoint && match.uuid !== (item.uuid ?? actor.uuid + ".Item." + item.id))) return false;
    pending.delete(flag.rowId);
  }
  if (!pending.size) return true;
  return pending.size === rows.length && ((receipt.phase === "prepared" && !checkpoint) || receipt.phase === "compensating");
}

function confirmedOutcome(reservation, receipt) {
  if (receipt?.terminal !== true || receipt.phase !== receipt.result?.status || !matchesRequest(reservation, receipt)) return;
  const { result } = receipt;
  if (result.transactionId !== reservation.transactionId || result.actorId !== reservation.actorId) return;
  if (receipt.phase === "rejected-before-apply" || receipt.phase === "compensated") return { status: receipt.phase };
  if (receipt.phase !== "committed") return;
  try {
    const total = receipt.request.rows.reduce((sum, row) => sum + row.quantity * priceToCopper(row.unitPrice), 0);
    if (!Number.isSafeInteger(total) || total !== result.totalPriceCopper) return;
    // Only retain verifiable settlement facts, never the item documents or buyer's balance.
    return { status: "committed", transactionId: result.transactionId, actorId: result.actorId, totalPriceCopper: total };
  } catch { return; }
}

function unconfirmedPurchase() {
  return Object.assign(new Error("Уже есть резерв, но журнал Main не подтверждает исход. Нужна сверка мастером. Повторное списание заблокировано."), { code: "purchase-unconfirmed" });
}
function confirmedReturn(reservation, receipt) {
  if (receipt?.terminal !== true || receipt.phase !== receipt.result?.status) return false;
  const { request, result, phase } = receipt;
  if (phase !== "rejected-before-apply" && phase !== "compensated") return false;
  const { transactionId, senderId, fingerprint, actorUuid } = reservation;
  // Old compensated purchases may predate both request metadata and fingerprints.
  if (!fingerprint && !request && phase === "compensated") {
    return (!receipt.id || receipt.id === transactionId)
      && (!result.transactionId || result.transactionId === transactionId)
      && (!result.actorId || actorUuid === `Actor.${result.actorId}`);
  }
  if (!request || receipt.id !== transactionId || request.transactionId !== transactionId
      || result.transactionId !== transactionId || request.requestedByUserId !== senderId
      || result.actorId !== request.actorId || actorUuid !== `Actor.${request.actorId}`
      || !sameQuantities(reservation.rows, request.rows)) return false;
  const actual = purchasePayloadFingerprint(request);
  return actual === receipt.fingerprint && actual === request.fingerprint
    && (fingerprint ? actual === fingerprint : phase === "compensated");
}

const MODULE_ID = "rebreya-gen";
export const SHOPPING_SETTLEMENT_SETTING_KEY = "shoppingSettlement";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function stateRevision(value) {
  return Number.isSafeInteger(value?.revision) && value.revision >= 0 ? value.revision : 0;
}

export function registerShoppingSettlementSetting(settings = globalThis.game?.settings, { onChange } = {}) {
  settings?.register?.(MODULE_ID, SHOPPING_SETTLEMENT_SETTING_KEY, {
    name: "Shopping settlement context",
    hint: "Current settlement, urbanization level, and trade reserve die state for character purchases.",
    scope: "world",
    config: false,
    type: Object,
    default: buildDefaultSettlementContext(),
    onChange: (value) => {
      onChange?.(normalizeSettlementContext(value));
    }
  });
}

export class PurchaseSettlementStore {
  #activeGMProvider;
  #calendarProvider;
  #ChatMessageClass;
  #cities = [];
  #citiesProvider;
  #currentUserProvider;
  #fromUuid;
  #lastCalendarIsoDate = "";
  #listeners = new Set();
  #mutationTail = Promise.resolve();
  #notifiedSignature = "";
  #purchaseReceiptProvider;
  #RollClass;
  #settings;
  #socketState = null;
  #sync;

  constructor({
    settings = globalThis.game?.settings,
    socket = globalThis.game?.socket,
    currentUserProvider = () => globalThis.game?.user,
    activeGMProvider = () => globalThis.game?.users?.activeGM,
    userLookup = id => globalThis.game?.users?.get?.(id),
    calendarProvider = () => getMainApi()?.getCalendarSnapshot?.(),
    citiesProvider = async () => (await getMainApi()?.getModel?.())?.cities ?? [],
    fromUuid = uuid => globalThis.fromUuid?.(uuid) ?? globalThis.foundry?.utils?.fromUuid?.(uuid),
    purchaseReceiptProvider = id => getMainApi()?.purchaseBasketJournalRepository?.find?.(id),
    RollClass = globalThis.Roll,
    ChatMessageClass = globalThis.ChatMessage,
    requestTimeoutMs = 10000,
    readinessTimeoutMs = 2000
  } = {}) {
    this.#settings = settings;
    this.#currentUserProvider = currentUserProvider;
    this.#activeGMProvider = activeGMProvider;
    this.#calendarProvider = calendarProvider;
    this.#citiesProvider = citiesProvider;
    this.#fromUuid = fromUuid;
    this.#purchaseReceiptProvider = purchaseReceiptProvider;
    this.#RollClass = RollClass;
    this.#ChatMessageClass = ChatMessageClass;
    this.#sync = new PurchaseSettlementSync({
      socket,
      currentUserProvider,
      activeGMProvider,
      userLookup,
      requestTimeoutMs,
      readinessTimeoutMs,
      handleRequest: (action, payload, context) => this.#handleRequest(action, payload, context),
      handleStateUpdate: state => this.#receiveSocketState(state)
    });
  }

  initializeSocket() { this.#sync.initialize(); }

  subscribe(listener) {
    if (typeof listener !== "function") return () => false;
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  notify(data) {
    const incoming = normalizeSettlementContext(data);
    const visible = this.load();
    const context = visible.revision > incoming.revision ? visible : incoming;
    const signature = JSON.stringify({ ...context, revision: undefined });
    if (signature === this.#notifiedSignature) return;
    this.#notifiedSignature = signature;
    for (const listener of this.#listeners) {
      try { listener(context); }
      catch (error) { console.error(`${MODULE_ID} | Settlement listener failed:`, error); }
    }
  }

  getCalendar() {
    try {
      return this.#calendarProvider?.() ?? null;
    } catch (error) {
      console.warn(`${MODULE_ID} | Календарь Main недоступен:`, error);
      return null;
    }
  }

  #normalizeForCurrentMonth(state, calendar = this.getCalendar()) {
    return normalizeSettlementContext(state, {
      currentMonth: calendar?.month ?? null,
      currentYear: calendar?.year ?? null
    });
  }

  async checkCalendar() {
    const calendar = this.getCalendar();
    const visible = this.load();
    if (!calendar) return visible;
    const isoDate = String(calendar.isoDate ?? "");
    if (isoDate !== this.#lastCalendarIsoDate) {
      this.#lastCalendarIsoDate = isoDate;
      this.#notifiedSignature = "";
      this.notify(visible);
    }
    if (this.#currentUserProvider?.()?.isGM && Number.isInteger(calendar.month)
        && (visible.lastMonth !== calendar.month
          || (Number.isInteger(calendar.year) && visible.lastYear !== null && visible.lastYear !== calendar.year))) {
      return this.refreshMonth(calendar);
    }
    return visible;
  }

  listCities() {
    return [...this.#cities];
  }

  async loadCities() {
    const modelCities = await this.#citiesProvider?.();
    this.#cities = Array.isArray(modelCities)
      ? modelCities.filter(city => city?.name).map(city => ({
        id: String(city.id ?? ""),
        name: String(city.name ?? ""),
        rank: getUrbanizationDefinition(city.rank).level
      })).sort((a, b) => a.name.localeCompare(b.name, "ru"))
      : [];
    this.#notifiedSignature = "";
    this.notify(this.load());
    return this.listCities();
  }

  load() {
    const stored = this.#settings?.get?.(MODULE_ID, SHOPPING_SETTLEMENT_SETTING_KEY);
    if (this.#socketState && this.#socketState.revision <= stateRevision(stored)) this.#socketState = null;
    return normalizeSettlementContext(this.#socketState ?? stored);
  }

  #receiveSocketState(state) {
    if (!Number.isSafeInteger(state?.revision) || state.revision <= this.load().revision) return;
    this.#socketState = normalizeSettlementContext(state);
    this.notify(this.#socketState);
  }

  async save(patch) {
    const user = this.#currentUserProvider();
    const allowedKeys = user?.isGM
      ? new Set(["cityName", "urbanization", "currentDie"])
      : new Set(["cityName", "urbanization"]);
    const cleanPatch = this.#validatePatch(patch, allowedKeys);
    if (await this.#shouldRunLocally()) return this.#runExclusive(() => this.#applyPatch(cleanPatch));
    return this.#sync.request("save", cleanPatch);
  }

  async refreshMonth(calendar) {
    if (await this.#shouldRunLocally()) return this.#runExclusive(() => this.#applyPatch({}, calendar));
    return this.#sync.request("refreshMonth");
  }

  #isActiveGM() {
    const user = this.#currentUserProvider?.();
    return Boolean(user?.isGM && user.id === this.#activeGMProvider?.()?.id);
  }

  async #shouldRunLocally() {
    if (this.#isActiveGM()) return true;
    const activeGM = this.#activeGMProvider?.();
    if (!activeGM?.id || activeGM.active === false) {
      if (this.#currentUserProvider?.()?.isGM) return true;
      throw Object.assign(new Error("Для изменения торговых запасов нужен активный мастер."), {
        code: "gm-unavailable"
      });
    }
    if (await this.#sync.activeGMReady()) return false;
    if (this.#currentUserProvider?.()?.isGM) return true;
    throw Object.assign(new Error("Нужно обновить модуль rebreya-gen на сервере и у активного мастера."), {
      code: "gm-module-unavailable"
    });
  }

  #runExclusive(operation) {
    const task = this.#mutationTail.then(operation, operation);
    this.#mutationTail = task.catch(() => undefined);
    return task;
  }

  #validatePatch(patch, allowedKeys) {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("Некорректное изменение поселения.");
    const clean = {};
    for (const [key, value] of Object.entries(patch)) {
      if (!allowedKeys.has(key)) throw new Error(`Изменение ${key} недоступно.`);
      if (key === "cityName") {
        const name = String(value ?? "").trim();
        if (!name || name.length > 100) throw new Error("Укажите название поселения до 100 символов.");
        clean.cityName = name;
      }
      else if (key === "urbanization") {
        if (!Number.isInteger(value) || value < 0 || value > 9) throw new Error("УУ должен быть от 0 до 9.");
        clean.urbanization = value;
      }
      else if (key === "currentDie") {
        if (value !== null && !TRADE_DIE_STEPS.includes(value)) throw new Error("Неверная кость запасов.");
        clean.currentDie = value;
      }
      else if (key === "currentPenalty") {
        if (!Number.isSafeInteger(value) || value < 0) throw new Error("Неверный штраф запасов.");
        clean.currentPenalty = value;
      }
      else if (key === "exhaustedItems") {
        if (!Array.isArray(value) || value.some(item => typeof item !== "string")) throw new Error("Неверный список исчерпанных товаров.");
        clean.exhaustedItems = value;
      }
    }
    return clean;
  }

  async #applyPatch(patch, calendar) {
    const current = this.#normalizeForCurrentMonth(this.load(), calendar);
    const nextUrbanization = patch.urbanization ?? current.urbanization;
    const changedSettlement = (patch.cityName !== undefined && patch.cityName !== current.cityName)
      || (patch.urbanization !== undefined && patch.urbanization !== current.urbanization);
    const updated = normalizeSettlementContext({
      ...current,
      ...patch,
      ...(changedSettlement ? {
        currentDie: getUrbanizationDefinition(nextUrbanization).die,
        currentPenalty: 0,
        exhaustedItems: [],
        stockAvailableUnits: {},
        stockEpoch: current.stockEpoch + 1
      } : {})
    });
    return this.#persistState(updated);
  }

  async #persistState(updated) {
    const stored = this.#settings?.get?.(MODULE_ID, SHOPPING_SETTLEMENT_SETTING_KEY);
    if (JSON.stringify(stored) !== JSON.stringify(updated)) {
      const revision = Math.max(stateRevision(stored), stateRevision(updated)) + 1;
      if (!Number.isSafeInteger(revision)) throw new Error("Счётчик изменений торговых запасов переполнен.");
      updated = { ...updated, revision };
      await this.#settings?.set?.(MODULE_ID, SHOPPING_SETTLEMENT_SETTING_KEY, updated);
      this.notify(updated);
      this.#sync.broadcastState(updated);
    }
    return updated;
  }

  #handleRequest(action, payload, { sender, requestId }) {
    if (!this.#isActiveGM()) throw new Error("Активный мастер недоступен.");
    if (action === "save") {
      const keys = sender?.isGM
        ? new Set(["cityName", "urbanization", "currentDie"])
        : new Set(["cityName", "urbanization"]);
      const patch = this.#validatePatch(payload, keys);
      return this.#runExclusive(() => this.#applyPatch(patch));
    }
    if (action === "refreshMonth") return this.#runExclusive(() => this.#applyPatch({}));
    if (action === "rollStock") return this.#runExclusive(() => this.#performStockRoll(payload, { sender, requestId }));
    if (action === "reservePurchase") return this.#runExclusive(() => this.#performReservePurchase(payload, { sender }));
    if (action === "releasePurchase") return this.#runExclusive(() => this.#performReleasePurchase(payload, { sender }));
    if (action === "recordPurchase") return this.#runExclusive(() => this.#performRecordPurchase(payload, { sender }));
    throw new Error(`Неизвестное действие ${action}.`);
  }

  async rollStock({
    actor,
    row,
    modifier = 0,
    advantage = 0,
    requestId = globalThis.crypto?.randomUUID?.() ?? `stock-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    RollClass = this.#RollClass,
    ChatMessageClass = this.#ChatMessageClass
  }) {
    if (!actor?.uuid || !row?.sourceUuid) throw new Error("Выберите персонажа и предмет для проверки запасов.");
    if (!Number.isSafeInteger(modifier) || !Number.isInteger(advantage) || Math.abs(advantage) > 1) {
      throw new Error("Неверная поправка броска.");
    }
    if (await this.#shouldRunLocally()) {
      return this.#runExclusive(() => this.#performStockRoll({
        actorUuid: actor.uuid,
        sourceUuid: row.sourceUuid,
        modifier,
        advantage
      }, { requestId, RollClass, ChatMessageClass }));
    }
    if (modifier || advantage) throw new Error("Поправка броска доступна только мастеру.");
    return this.#sync.request("rollStock", { actorUuid: actor.uuid, sourceUuid: row.sourceUuid }, { id: requestId });
  }

  async #performStockRoll(payload, { sender = this.#currentUserProvider?.(), requestId, RollClass = this.#RollClass, ChatMessageClass = this.#ChatMessageClass } = {}) {
    const actorUuid = String(payload?.actorUuid ?? "").trim();
    const sourceUuid = String(payload?.sourceUuid ?? "").trim();
    if (!actorUuid || !sourceUuid || !requestId) throw new Error("Неверный запрос броска запасов.");
    const current = this.#normalizeForCurrentMonth(this.load());
    const previous = current.rollReceipts.find(receipt => receipt.requestId === requestId);
    if (previous) {
      if (previous.senderId !== sender?.id || previous.actorUuid !== actorUuid || previous.sourceUuid !== sourceUuid) {
        throw new Error("Идентификатор броска уже использован.");
      }
      return previous;
    }
    const actor = await this.#fromUuid?.(actorUuid);
    const item = await this.#fromUuid?.(sourceUuid);
    if (actor?.documentName !== "Actor" || actor.type !== "character") throw new Error("Персонаж для броска не найден.");
    if (item?.documentName !== "Item") throw new Error("Исходный предмет для броска не найден.");
    if (sender?.isGM !== true && actor.testUserPermission?.(sender, "OWNER") !== true) {
      throw new Error("У вас нет прав на этого персонажа.");
    }
    if (sender?.isGM !== true) {
      if (item.testUserPermission?.(sender, "LIMITED") !== true) {
        throw new Error("У вас нет прав на исходный предмет.");
      }
      const draft = readPurchaseDraftFlag(actor);
      if (!draft?.rows?.some(row => row.sourceUuid === sourceUuid)) {
        throw new Error("Предмет отсутствует в черновике закупки персонажа.");
      }
    }
    if (current.exhaustedItems.includes(sourceUuid)) throw new Error(`Предмет «${item.name}» недоступен в поселении до восстановления запасов.`);
    if (!current.currentDie) throw new Error(`В поселении «${current.cityName}» отсутствуют запасы редких товаров.`);

    const rarity = String(item.system?.rarity ?? "common").trim() || "common";
    const rarityPenalty = resolveItemRarityPenalty(rarity);
    const modifier = sender?.isGM ? Number(payload?.modifier ?? 0) : 0;
    const advantage = sender?.isGM ? Number(payload?.advantage ?? 0) : 0;
    const totalModifier = rarityPenalty - current.currentPenalty + modifier;
    let formula = `${advantage > 0 ? "2" : "1"}${current.currentDie}`;
    if (advantage > 0) formula += "kh";
    else if (advantage < 0) formula = `2${current.currentDie}kl`;
    if (totalModifier < 0) formula += ` - ${Math.abs(totalModifier)}`;
    else if (totalModifier > 0) formula += ` + ${totalModifier}`;
    if (typeof RollClass !== "function") throw new Error("Механизм бросков Foundry недоступен.");
    const roll = new RollClass(formula);
    await roll.evaluate();
    const total = Number(roll.total);
    if (!Number.isFinite(total)) throw new Error("Бросок запасов не вернул числовой результат.");
    const isFailure = total <= 1;
    const nextDie = isFailure ? degradeTradeDie(current.currentDie) : current.currentDie;
    const nextPenalty = isFailure ? 0 : current.currentPenalty + Math.abs(rarityPenalty);
    const availableUnits = (current.stockAvailableUnits[sourceUuid] ?? 0) + 1;
    if (!Number.isSafeInteger(availableUnits)) throw new Error("Количество проверенных экземпляров переполнено.");
    const receipt = {
      requestId,
      senderId: sender?.id,
      actorUuid,
      sourceUuid,
      actorName: actor.name,
      itemName: item.name,
      cityName: current.cityName,
      urbanization: current.urbanization,
      currentDie: current.currentDie,
      rarity,
      rarityPenalty,
      accumulatedPenalty: current.currentPenalty,
      modifier,
      formula,
      total,
      isFailure,
      nextDie,
      nextPenalty,
      availableUnits
    };
    await this.#persistState(normalizeSettlementContext({
      ...current,
      currentDie: nextDie,
      currentPenalty: nextPenalty,
      exhaustedItems: isFailure ? [...current.exhaustedItems, sourceUuid] : current.exhaustedItems,
      stockAvailableUnits: {
        ...current.stockAvailableUnits,
        [sourceUuid]: availableUnits
      },
      rollReceipts: [...current.rollReceipts, receipt]
    }));
    const outcome = isFailure
      ? `<div class="rg-stock-card__depleted">Запасы истощены: кость снижена до ${escapeHtml(formatTradeDieLabel(nextDie))}, накопленный штраф сброшен. Общий остаток: ${availableUnits} экз.; новые проверки предмета запрещены до восстановления.</div>`
      : `<div class="rg-stock-card__success">Общий остаток предмета: ${availableUnits} экз. Накопленный штраф следующего броска: −${nextPenalty}.</div>`;
    const flavor = `<div class="rg-stock-card">
      <h4>${escapeHtml(actor.name)} проверяет торговые запасы: ${escapeHtml(current.cityName)}</h4>
      <p>УУ ${current.urbanization}, ${escapeHtml(formatTradeDieLabel(current.currentDie))} · ${escapeHtml(item.name)} (${escapeHtml(rarity)})</p>
      <p>Редкость ${rarityPenalty}; предыдущие проверки −${current.currentPenalty}; поправка ${modifier}; итог ${total}.</p>
      ${outcome}
    </div>`;
    try {
      await roll.toMessage({ speaker: ChatMessageClass?.getSpeaker?.({ actor }) ?? {}, flavor });
    }
    catch (error) { console.error(`${MODULE_ID} | Stock roll chat card failed:`, error); }
    return receipt;
  }

  // The setting hook is only a hint. Resolve the actual receipt again on the
  // active GM, inside the same queue as reserve and release.
  async capturePurchaseOutcome(setting) {
    if (setting?.key !== "rebreya-main.purchaseBasketJournal" || !this.#isActiveGM()) return;
    let value = setting.value;
    if (typeof value === "string") {
      try { value = JSON.parse(value); } catch { return; }
    }
    const hint = Array.isArray(value?.records) ? value.records.at(-1) : null;
    if (!hint?.id || hint.terminal !== true) return;
    const find = state => state?.stockReservations?.findLast?.(r => r?.transactionId === hint.id);
    const needed = r => r?.status === "reserved" && r.fingerprint && !r.outcome;
    if (!needed(find(this.#settings?.get?.(MODULE_ID, SHOPPING_SETTLEMENT_SETTING_KEY)))) return;
    return this.#runExclusive(async () => {
      const current = this.load();
      const reservation = find(current);
      if (!this.#isActiveGM() || !needed(reservation)) return;
      const outcome = confirmedOutcome(reservation, await this.#purchaseReceiptProvider?.(hint.id));
      if (!outcome || !this.#isActiveGM()) return;
      await this.#persistState({ ...current, stockReservations: current.stockReservations.map(r =>
        r === reservation ? { ...r, outcome } : r) });
    });
  }

  async #resumePurchase(previous, payload, sender) {
    const { transactionId, actorUuid, senderId } = previous;
    const actor = await this.#fromUuid?.(actorUuid);
    if (!isWorldPurchaseActor(actor) || actor.uuid !== actorUuid || (sender?.isGM !== true &&
        (senderId !== sender?.id || actor.testUserPermission?.(sender, "OWNER") !== true))) throw unconfirmedPurchase();
    const draft = readPurchaseDraftFlag(actor);
    const legacy = !previous.fingerprint;
    const fingerprint = previous.fingerprint || draft?.pendingPurchase?.fingerprint;
    if (!fingerprint || !senderId || draft?.pendingPurchase?.transactionId !== transactionId ||
        draft.pendingPurchase.fingerprint !== fingerprint || purchasePayloadFingerprint({ actorId: actor.id, rows: draft.rows }) !== fingerprint ||
        (legacy && purchasePayloadFingerprint({ actorId: actor.id, rows: payload.rows }) !== fingerprint))
      throw unconfirmedPurchase();
    const receipt = !legacy && previous.outcome ? null : await this.#purchaseReceiptProvider?.(transactionId);
    // A legacy record alone cannot authorize another attempt. Only a terminal
    // receipt can prove its outcome against the actor's saved pending order.
    const result = legacy ? confirmedOutcome({ ...previous, actorId: actor.id, fingerprint }, receipt)
      : previous.outcome ?? confirmedOutcome(previous, receipt);
    if (result?.status === "committed" && result.transactionId === transactionId && result.actorId === actor.id)
      return { ...previous, checkout: "complete", result };
    if (result?.status === "rejected-before-apply" || result?.status === "compensated") {
      await this.#performReleasePurchase(payload, { sender, checkedReceipt: receipt, checkedFingerprint: fingerprint });
      throw Object.assign(new Error("Закупка уже отменена. Резерв освобождён."), { code: "reservation-released" });
    }
    if (!legacy && senderId === sender?.id && receipt?.terminal === false && matchesRequest(previous, receipt)
        && matchesDelivery(actor, receipt)
        && ["prepared", "items-applied", "currency-applied", "committed", "compensating", "compensated"].includes(receipt.phase))
      return { ...previous, checkout: "submit" };
    throw unconfirmedPurchase();
  }
  async reservePurchase({ actor, transactionId, rows, checkout = false } = {}) {
    if (!isWorldPurchaseActor(actor)) throw reservationDenied("Выберите персонажа мира для закупки.");
    const payload = { actorUuid: actor.uuid, transactionId, rows, checkout };
    if (await this.#shouldRunLocally()) {
      return this.#runExclusive(() => this.#performReservePurchase(payload, { sender: this.#currentUserProvider?.() }));
    }
    return this.#sync.request("reservePurchase", payload);
  }

  async #performReservePurchase(payload, { sender } = {}) {
    const actorUuid = String(payload?.actorUuid ?? "").trim();
    const transactionId = String(payload?.transactionId ?? "").trim();
    const rows = payload?.rows;
    if (!/^Actor\.[^.]+$/u.test(actorUuid)) throw reservationDenied("Выберите персонажа мира для закупки.");
    if (!actorUuid || !transactionId || transactionId.length > 120 || !Array.isArray(rows) || !rows.length
      || rows.some(row => typeof row?.sourceUuid !== "string" || !row.sourceUuid.trim()
        || !Number.isSafeInteger(row.quantity) || row.quantity < 1)) {
      throw new Error("Неверный запрос резервирования закупки.");
    }
    const quantities = Object.fromEntries(rows.map(row => [row.sourceUuid, row.quantity]));
    if (Object.keys(quantities).length !== rows.length) throw new Error("Предмет повторяется в закупке.");
    const current = this.#normalizeForCurrentMonth(this.load());
    const previous = current.stockReservations.find(entry => entry.transactionId === transactionId);
    if (previous) {
      if ((previous.senderId !== sender?.id && !(sender?.isGM === true && payload.checkout === true)) || previous.actorUuid !== actorUuid
        || !sameQuantities(previous.rows, rows)
        || (previous.fingerprint && previous.fingerprint !== purchasePayloadFingerprint({ actorId: previous.actorId, rows }))) {
        throw new Error("Идентификатор закупки уже использован.");
      }
      if (previous.status === "released") {
        throw Object.assign(new Error("Эта закупка уже отменена. Начните новую транзакцию."), { code: "reservation-released" });
      }
      return payload.checkout === true ? this.#resumePurchase(previous, payload, sender) : previous;
    }
    const actor = await this.#fromUuid?.(actorUuid);
    if (actor?.documentName !== "Actor" || !isWorldPurchaseActor(actor) || actor.uuid !== actorUuid) {
      throw reservationDenied("Персонаж мира для закупки не найден.");
    }
    if (sender?.isGM !== true && actor.testUserPermission?.(sender, "OWNER") !== true) {
      throw reservationDenied("У вас нет прав на этого персонажа.");
    }
    const draft = readPurchaseDraftFlag(actor);
    if (draft?.pendingPurchase?.transactionId !== transactionId || !Array.isArray(draft.rows)) {
      throw reservationDenied("Закупка отсутствует в ожидающем черновике персонажа.");
    }
    if (!sameQuantities(quantities, draft.rows)) {
      throw reservationDenied("Количество предметов не совпадает с черновиком закупки.");
    }
    const fingerprint = draft.pendingPurchase.fingerprint;
    if (fingerprint && (purchasePayloadFingerprint({ actorId: actor.id, rows }) !== fingerprint
        || purchasePayloadFingerprint({ actorId: actor.id, rows: draft.rows }) !== fingerprint)) {
      throw reservationDenied("Содержимое закупки не совпадает с черновиком.");
    }
    const nextUnits = { ...current.stockAvailableUnits };
    const consumed = {};
    for (const row of rows) {
      const available = nextUnits[row.sourceUuid] ?? 0;
      const exhausted = current.exhaustedItems.includes(row.sourceUuid);
      if (exhausted && row.quantity > available) {
        const name = draft.rows.find(candidate => candidate.sourceUuid === row.sourceUuid)?.name ?? row.sourceUuid;
        throw reservationDenied(available
          ? `Для «${name}» доступно только ${available} экз. Уменьшите количество до ${available}.`
          : `Для «${name}» доступно только 0 экз. Новые проверки недоступны до восстановления запасов.`);
      }
      consumed[row.sourceUuid] = Math.min(row.quantity, available);
      nextUnits[row.sourceUuid] = available - consumed[row.sourceUuid];
    }
    const reservation = {
      transactionId, actorUuid, actorId: actor.id, senderId: sender?.id, rows: quantities, fingerprint,
      consumed, epoch: current.stockEpoch, status: "reserved"
    };
    await this.#persistState(normalizeSettlementContext({
      ...current,
      stockAvailableUnits: nextUnits,
      stockReservations: [...current.stockReservations, reservation]
    }));
    return payload.checkout === true ? { ...reservation, checkout: "submit" } : reservation;
  }

  async releasePurchase({ actor, transactionId } = {}) {
    if (!actor?.uuid || !transactionId) throw new Error("Укажите ожидающую закупку для отмены.");
    const payload = { actorUuid: actor.uuid, transactionId };
    if (await this.#shouldRunLocally()) {
      return this.#runExclusive(() => this.#performReleasePurchase(payload, { sender: this.#currentUserProvider?.() }));
    }
    return this.#sync.request("releasePurchase", payload);
  }

  async #performReleasePurchase(payload, { sender, checkedReceipt, checkedFingerprint } = {}) {
    const current = this.#normalizeForCurrentMonth(this.load());
    const reservation = current.stockReservations.find(entry => entry.transactionId === payload?.transactionId);
    if (!reservation) throw new Error("Резерв закупки не подтверждён. Повторите покупку с тем же идентификатором.");
    if (reservation.actorUuid !== payload?.actorUuid || (sender?.isGM !== true && reservation.senderId !== sender?.id)) {
      throw new Error("Закупка принадлежит другому участнику.");
    }
    if (reservation.status === "released") return { released: true };
    const receipt = reservation.outcome ? null : checkedReceipt ?? await this.#purchaseReceiptProvider?.(reservation.transactionId);
    const proof = !reservation.fingerprint && checkedFingerprint
      ? { ...reservation, fingerprint: checkedFingerprint } : reservation;
    if (reservation.outcome?.status === "committed" || receipt?.phase === "committed" || receipt?.result?.status === "committed") {
      throw new Error("Закупка уже проведена; повторите её с тем же идентификатором для очистки черновика.");
    }
    if (!["compensated", "rejected-before-apply"].includes(reservation.outcome?.status) && !confirmedReturn(proof, receipt)) {
      throw new Error("Исход закупки ещё не подтверждён журналом Rebreya Main. Повторите покупку, не сбрасывая ожидание.");
    }
    const nextUnits = { ...current.stockAvailableUnits };
    if (reservation.epoch === current.stockEpoch) {
      for (const [uuid, quantity] of Object.entries(reservation.consumed)) {
        nextUnits[uuid] = (nextUnits[uuid] ?? 0) + quantity;
      }
    }
    await this.#persistState(normalizeSettlementContext({
      ...current,
      stockAvailableUnits: nextUnits,
      stockReservations: current.stockReservations.map(entry => entry.transactionId === reservation.transactionId
        ? { ...entry, status: "released" } : entry)
    }));
    return { released: true };
  }

  async recordPurchase({ transactionId } = {}) {
    const id = String(transactionId ?? "").trim();
    if (!id || id.length > 120) throw new Error("Неверный идентификатор закупки.");
    if (await this.#shouldRunLocally()) return this.#runExclusive(() => this.#performRecordPurchase({ transactionId: id }, { sender: this.#currentUserProvider?.() }));
    return this.#sync.request("recordPurchase", { transactionId: id });
  }

  async #performRecordPurchase(payload, { sender } = {}) {
    const id = String(payload?.transactionId ?? "").trim();
    if (!id || id.length > 120) throw new Error("Неверный идентификатор закупки.");
    const current = this.#normalizeForCurrentMonth(this.load());
    if (current.processedPurchases.includes(id)) return { ...current, alreadyRecorded: true };
    const receipt = await this.#purchaseReceiptProvider?.(id);
    if (receipt?.phase !== "committed" || receipt?.terminal !== true || receipt?.result?.status !== "committed") {
      throw new Error("Закупка не подтверждена журналом Rebreya Main.");
    }
    const basket = receipt.request;
    if (sender?.isGM !== true && basket?.requestedByUserId !== sender?.id) {
      throw new Error("Закупка принадлежит другому участнику.");
    }
    if (!Array.isArray(basket?.rows) || basket.rows.length === 0) throw new Error("В журнале закупки нет предметов.");
    for (const row of basket.rows) {
      if (!Number.isSafeInteger(row.quantity) || row.quantity < 1 || !row.sourceUuid) throw new Error("Некорректная строка закупки в журнале.");
    }
    return this.#persistState(normalizeSettlementContext({
      ...current,
      processedPurchases: [...current.processedPurchases, id]
    }));
  }
}

let worldSettlementStore = null;

export function getPurchaseSettlementStore() {
  worldSettlementStore ??= new PurchaseSettlementStore();
  return worldSettlementStore;
}
