import {
  PURCHASE_DENOMINATIONS,
  addPurchaseItem,
  basketFingerprint,
  buildPurchasePayload,
  calculateDraftTotalCopper,
  formatCopperAsGold,
  hasUnresolvedPurchasePrice,
  purchasePayloadFingerprint,
  removePurchaseRow,
  resolvePurchaseFormulaPrice,
  updatePurchaseRow
} from "./purchase-core.mjs";
import { PurchaseDraftConflictError, PurchaseDraftStore } from "./purchase-draft-store.mjs";
import { formatRebreyaPrice } from "./rebreya-price-adapter.mjs";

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
    if (document) return document;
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
  const evaluated = await roll.evaluate({ async: true });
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

async function confirmPurchaseItemClear() {
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.confirm !== "function") throw new Error("Окно подтверждения Foundry недоступно.");
  return DialogV2.confirm({
    window: { title: "Очистить предметы" },
    content: "<p>Удалить все предметы из текущего черновика закупки?</p>",
    modal: true,
    rejectClose: false
  });
}

export async function clearPurchaseItemsWithConfirmation(workflow, { confirm = confirmPurchaseItemClear } = {}) {
  if (typeof workflow?.clearItems !== "function") throw new TypeError("Черновик закупки недоступен.");
  if (await confirm() !== true) return false;
  await workflow.clearItems();
  return true;
}

export class PurchaseWorkflow {
  #actor = null;
  #draft = null;
  #mainApi;
  #postPriceRoll;
  #randomId;
  #rollPriceFormula;
  #store;
  #userProvider;

  constructor({
    store = new PurchaseDraftStore(),
    mainApi,
    randomId,
    rollPriceFormula = evaluatePurchasePriceFormula,
    postPriceRoll = postPurchasePriceRoll,
    userProvider = () => globalThis.game?.user
  } = {}) {
    if (typeof mainApi?.purchaseItemBasket !== "function") throw new TypeError("Rebreya Main purchase API недоступен.");
    this.#store = store;
    this.#mainApi = mainApi;
    this.#randomId = randomId ?? (() => globalThis.foundry?.utils?.randomID?.() ?? globalThis.crypto?.randomUUID?.());
    this.#rollPriceFormula = rollPriceFormula;
    this.#postPriceRoll = postPriceRoll;
    this.#userProvider = userProvider;
  }

  get actor() { return this.#actor; }
  get draft() { return structuredClone(this.#draft); }
  get editable() { return Boolean(this.#actor) && !this.#draft?.pendingPurchase; }

  selectActor(actor) {
    this.#actor = actor ?? null;
    this.#draft = actor ? this.#store.load(actor) : null;
    return this.draft;
  }

  refreshActor(actor) {
    if (!actor || actor.id !== this.#actor?.id) return false;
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
    await this.flush();
    const actor = this.#actor;
    const row = this.#draft.rows.find(candidate => candidate.rowId === rowId);
    if (!row) throw new Error("Строка закупки больше не найдена.");
    if (!row.priceFormula) throw new Error("У предмета нет формулы цены.");
    if (row.priceFormula.rolled) throw new Error("Цена этого предмета уже определена.");

    const roll = await this.#rollPriceFormula(row.priceFormula.formula);
    const total = Number(roll?.total);
    const nextDraft = resolvePurchaseFormulaPrice(this.#draft, rowId, total);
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

  async clearItems() {
    this.#assertEditable();
    if (!this.#draft.rows.length) return this.draft;
    return this.#persist({ ...this.#draft, rows: [] });
  }

  async flush() {
    if (!this.#actor) return null;
    const saved = await this.#store.flush(this.#actor.id);
    if (saved) this.#draft = saved;
    return this.draft;
  }

  async cleanupEmptyDraft() {
    if (!this.#actor) return false;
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
    await this.flush();

    let transactionId = this.#draft.pendingPurchase?.transactionId;
    if (!transactionId) {
      transactionId = `purchase_basket_${cleanText(this.#randomId())}`;
      const payload = buildPurchasePayload(this.#draft, { actorId: this.#actor.id, transactionId });
      this.#draft = await this.#store.save(this.#actor, {
        ...this.#draft,
        pendingPurchase: { transactionId, fingerprint: purchasePayloadFingerprint(payload) }
      }, { expectedRevision: this.#draft.revision });
    }

    const payload = buildPurchasePayload(this.#draft, { actorId: this.#actor.id, transactionId });
    if (this.#draft.pendingPurchase?.fingerprint !== purchasePayloadFingerprint(payload)) {
      throw new PurchaseDraftConflictError("Содержимое закупки не совпадает с ожидающей транзакцией.");
    }

    try {
      const result = await this.#mainApi.purchaseItemBasket(payload);
      this.#draft = await this.#store.save(this.#actor, {
        ...this.#draft,
        rows: [],
        pendingPurchase: null
      }, { expectedRevision: this.#draft.revision });
      return result;
    }
    catch (error) {
      if (!isUncertainError(error)) {
        this.#draft = await this.#store.save(this.#actor, {
          ...this.#draft,
          pendingPurchase: null
        }, { expectedRevision: this.#draft.revision });
      }
      throw error;
    }
  }

  async #persist(nextDraft) {
    const actor = this.#actor;
    const expectedRevision = this.#draft.revision;
    this.#draft = structuredClone(nextDraft);
    try {
      const saved = await this.#store.queueSave(actor, nextDraft, { expectedRevision });
      if (this.#actor === actor) this.#draft = saved;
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
    position: { width: 980, height: 680 }
  };

  constructor({ store, mainApi, ...options } = {}) {
    super(options);
    this.store = store ?? new PurchaseDraftStore();
    this.workflow = new PurchaseWorkflow({ store: this.store, mainApi: mainApi ?? getMainApi() });
    this.busy = false;
    this.error = "";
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
    try { await this.workflow.cleanupEmptyDraft(); }
    catch (error) { console.error(`${MODULE_ID} | Purchase draft cleanup failed.`, error); }
    return super._onClose(options);
  }

  refreshActor(actor, { reloadDraft = true } = {}) {
    if (actor?.id !== this.workflow.actor?.id) return false;
    if (reloadDraft) this.workflow.selectActor(actor);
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
          ${pending ? `<p class="rg-purchase__pending"><i class="fa-solid fa-clock-rotate-left"></i> Ожидается подтверждение. Повтор использует ту же транзакцию.</p>` : ""}
          ${this.error ? `<p class="rg-purchase__error">${escapeHtml(this.error)}</p>` : ""}
        </aside>
        <main class="rg-purchase__basket rm-app-main" data-drop-zone="item">
          <div class="rg-purchase__rows">
            ${draft.rows.length ? draft.rows.map(row => this.#renderRow(row, frozen)).join("") : `<p class="rg-purchase__empty">Предметы ещё не добавлены.</p>`}
          </div>
        </main>
      </div>
      <footer class="rg-purchase__footer">
        <button type="button" class="rm-button rm-button--danger rg-purchase__clear" data-action="clear-items" ${!draft.rows.length || frozen ? "disabled" : ""}>
          <i class="fa-solid fa-trash"></i> Очистить предметы
        </button>
        <button type="button" class="rm-button rm-button--primary rg-purchase__buy" data-action="purchase" ${!actor || !draft.rows.length || this.busy || unresolvedPrice || availableCopper < totalCopper ? "disabled" : ""}>
          <i class="fa-solid fa-coins"></i> ${pending ? "Повторить покупку" : "Купить"}
        </button>
      </footer>`;
  }

  #renderRow(row, frozen) {
    const formulaPrice = row.priceFormula ?? null;
    const unresolvedPrice = Boolean(formulaPrice && !formulaPrice.rolled);
    const canEditPrice = !frozen && (!formulaPrice || (formulaPrice.rolled && globalThis.game?.user?.isGM === true));
    const priceLock = frozen ? "disabled" : canEditPrice ? "" : "readonly";
    const priceControl = unresolvedPrice
      ? `<div class="rg-purchase-row__price-roll"><input type="text" value="${escapeHtml(formulaPrice.formula)}" title="${escapeHtml(`${formulaPrice.formula} ${formulaPrice.denomination}`)}" readonly><button type="button" class="rm-icon-button" data-action="roll-price" title="Бросить цену" aria-label="Бросить цену" ${frozen ? "disabled" : ""}><i class="fa-solid fa-dice"></i></button></div>`
      : `<input type="number" min="0" step="0.01" data-field="price" value="${escapeHtml(row.unitPrice.value)}" ${priceLock}>`;
    return `<article class="rg-purchase-row" data-row-id="${escapeHtml(row.rowId)}">
      <img src="${escapeHtml(row.img)}" alt="">
      <div class="rg-purchase-row__name"><button type="button" class="rm-link-button rg-purchase-row__document" data-action="open-document" data-uuid="${escapeHtml(row.sourceUuid)}">${escapeHtml(row.name)}</button><small>${escapeHtml(row.sourceUuid)}</small></div>
      <div class="rm-field rg-purchase-row__field"><label>Цена</label>${priceControl}</div>
      <div class="rm-field rg-purchase-row__field"><label>Валюта</label><select data-field="denomination" ${frozen || formulaPrice ? "disabled" : ""}>${Object.keys(PURCHASE_DENOMINATIONS).map(key => `<option value="${key}" ${key === row.unitPrice.denomination ? "selected" : ""}>${key}</option>`).join("")}</select></div>
      <div class="rm-field rg-purchase-row__field"><label>Кол-во</label><input type="number" min="1" step="1" data-field="quantity" value="${row.quantity}" ${frozen ? "disabled" : ""}></div>
      <div class="rm-field rg-purchase-row__field rg-purchase-row__subtotal"><label>Сумма</label><output>${unresolvedPrice ? "—" : formatPrice({ value: row.unitPrice.value * row.quantity, denomination: row.unitPrice.denomination })}</output></div>
      <button type="button" class="rm-icon-button rm-button--danger" data-action="remove-row" title="Удалить" aria-label="Удалить" ${frozen ? "disabled" : ""}><i class="fa-solid fa-trash"></i></button>
    </article>`;
  }

  async #onClick(event) {
    const button = event.target?.closest?.("[data-action]");
    if (!button) return;
    if (button.dataset.action === "open-document") {
      await this.#run(() => openPurchaseDocument(button.dataset.uuid));
      return;
    }
    if (button.dataset.action === "remove-row") {
      await this.#run(() => this.workflow.removeRow(button.closest("[data-row-id]")?.dataset.rowId));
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
    const target = event.target;
    if (target?.dataset?.action === "select-actor") {
      await this.workflow.flush();
      const actor = globalThis.game?.actors?.get?.(target.value) ?? globalThis.game?.actors?.contents?.find?.(candidate => candidate.id === target.value);
      this.workflow.selectActor(actor ?? null);
      this.error = "";
      this.render({ force: true, focus: false });
      return;
    }
    const rowElement = target?.closest?.("[data-row-id]");
    if (!rowElement || !target.dataset.field) return;
    const row = this.workflow.draft.rows.find(candidate => candidate.rowId === rowElement.dataset.rowId);
    const patch = target.dataset.field === "quantity"
      ? { quantity: Number(target.value) }
      : { unitPrice: {
          value: target.dataset.field === "price" ? Number(target.value) : row.unitPrice.value,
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
    this.busy = busy;
    this.error = "";
    try {
      await callback();
      if (success) globalThis.ui?.notifications?.info?.(success);
    }
    catch (error) {
      this.error = error?.message ?? "Операция закупки не выполнена.";
      globalThis.ui?.notifications?.error?.(this.error);
    }
    finally {
      this.busy = false;
      this.render({ force: true, focus: false });
    }
  }
}

function readDropData(event) {
  if (typeof globalThis.TextEditor?.getDragEventData === "function") return globalThis.TextEditor.getDragEventData(event);
  const raw = event?.dataTransfer?.getData?.("text/plain");
  try { return JSON.parse(raw || "{}"); }
  catch { return {}; }
}

function getMainApi() {
  return globalThis.game?.rebreyaMain ?? globalThis.game?.modules?.get?.("rebreya-main")?.api ?? null;
}

export function openPurchaseApp({ actor = null } = {}) {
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
  if (actor) activePurchaseApp.workflow.selectActor(actor);
  activePurchaseApp.render(true);
  return activePurchaseApp;
}

export function refreshOpenPurchaseApp(actor, options) {
  return activePurchaseApp?.refreshActor(actor, options) ?? false;
}
