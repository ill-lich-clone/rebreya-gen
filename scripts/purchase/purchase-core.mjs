import { isSafePurchasePriceFormula, parseRebreyaMagicPrice } from "./rebreya-price-adapter.mjs";

export const PURCHASE_DRAFT_VERSION = 1;
export const PURCHASE_MAX_ROWS = 100;
export const PURCHASE_DENOMINATIONS = Object.freeze({
  pp: 1000,
  gp: 100,
  ep: 50,
  sp: 10,
  cp: 1
});
export const DENOMINATION_COPPER = PURCHASE_DENOMINATIONS;

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Require exact decimal round-tripping. A tolerance could accidentally accept
// a fractional copper, while direct multiplication rejects valid 0.29 gp.
function wholeCopper(price) {
  const multiplier = PURCHASE_DENOMINATIONS[price?.denomination];
  if (!Number.isFinite(multiplier) || !Number.isFinite(price?.value) || price.value < 0) return null;
  const amount = Math.round(price.value * multiplier);
  return Number.isSafeInteger(amount) && amount / multiplier === price.value ? amount : null;
}

const validPrice = price => wholeCopper(price) !== null;

function normalizePrice(price) {
  const raw = price?.value;
  const candidate = {
    value: typeof raw === "string" && raw.trim() ? Number(raw) : raw,
    denomination: cleanText(price?.denomination).toLowerCase()
  };
  return validPrice(candidate) ? candidate : null;
}

// Older Main versions validate an unrounded product. Preserve existing wire
// values and fingerprints where possible. Only send whole cp for a lossy unit.
function commandPrice(price) {
  const copper = wholeCopper(price);
  if (copper !== null && price.value * PURCHASE_DENOMINATIONS[price.denomination] !== copper) {
    return { value: copper, denomination: "cp" };
  }
  return { value: price.value, denomination: price.denomination };
}

function normalizeFormulaPrice(value, unitPrice) {
  const formula = cleanText(value?.formula).replace(/\s+/gu, "");
  const denomination = cleanText(value?.denomination).toLowerCase();
  if (!isSafePurchasePriceFormula(formula) || !PURCHASE_DENOMINATIONS[denomination]) return null;
  if (unitPrice?.denomination !== denomination) return null;
  return { formula, denomination, rolled: value?.rolled === true };
}

function normalizeRow(row) {
  const rowId = cleanText(row?.rowId);
  const sourceUuid = cleanText(row?.sourceUuid);
  const quantity = Number(row?.quantity);
  if (!rowId || !sourceUuid || !Number.isSafeInteger(quantity) || quantity < 1 || !validPrice(row?.unitPrice)) {
    return null;
  }
  const unitPrice = normalizePrice(row.unitPrice);
  const priceFormula = normalizeFormulaPrice(row.priceFormula, unitPrice);
  const rarity = cleanText(row.rarity);
  return {
    rowId,
    sourceUuid,
    name: cleanText(row.name) || "Предмет",
    img: cleanText(row.img),
    quantity,
    unitPrice,
    ...(rarity ? { rarity } : {}),
    ...(priceFormula ? { priceFormula } : {})
  };
}

function normalizePending(value) {
  const transactionId = cleanText(value?.transactionId);
  const fingerprint = cleanText(value?.fingerprint);
  return transactionId && fingerprint ? { transactionId, fingerprint } : null;
}

export function priceToCopper(price) {
  const candidate = normalizePrice(price);
  if (!candidate) throw new TypeError("Price must be representable as whole copper.");
  return wholeCopper(candidate);
}

export function actorCurrencyToCopper(currency = {}) {
  return Object.entries(PURCHASE_DENOMINATIONS).reduce((total, [denomination, multiplier]) => {
    const amount = Number(currency?.[denomination] ?? 0);
    if (!Number.isSafeInteger(amount) || amount < 0 || !Number.isSafeInteger(total + amount * multiplier)) {
      throw new TypeError("Actor currency must contain safe non-negative integers.");
    }
    return total + amount * multiplier;
  }, 0);
}

export function formatCopperAsGold(totalCopper, { locale = "ru-RU" } = {}) {
  const copper = Number(totalCopper);
  if (!Number.isSafeInteger(copper)) throw new TypeError("Copper total must be a safe integer.");
  const gold = copper / PURCHASE_DENOMINATIONS.gp;
  return `${new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    useGrouping: true
  }).format(gold)} зм`;
}

// Main resolves only game.actors.get(actorId), never a token's synthetic Actor.
export function isWorldPurchaseActor(actor) {
  return Boolean(actor?.id && actor.type === "character" && !actor.isToken && actor.uuid === `Actor.${actor.id}`);
}

export function normalizePurchaseDraft(value = {}) {
  const revision = Number.isSafeInteger(value?.revision) && value.revision >= 0 ? value.revision : 0;
  const rows = [];
  const rowIds = new Set();
  const sourceUuids = new Set();
  for (const candidate of Array.isArray(value?.rows) ? value.rows : []) {
    const row = normalizeRow(candidate);
    if (!row || rowIds.has(row.rowId) || sourceUuids.has(row.sourceUuid)) continue;
    rowIds.add(row.rowId);
    sourceUuids.add(row.sourceUuid);
    rows.push(row);
    if (rows.length >= PURCHASE_MAX_ROWS) break;
  }
  return {
    version: PURCHASE_DRAFT_VERSION,
    revision,
    updatedAt: Number.isFinite(value?.updatedAt) && value.updatedAt >= 0 ? value.updatedAt : 0,
    updatedBy: cleanText(value?.updatedBy),
    rows,
    pendingPurchase: normalizePending(value?.pendingPurchase)
  };
}

export const normalizeDraft = normalizePurchaseDraft;

export function isPurchaseDraftNonEmpty(value) {
  const draft = normalizePurchaseDraft(value);
  return draft.rows.length > 0 || draft.pendingPurchase !== null;
}

export function addPurchaseItem(value, item, { randomId = () => crypto.randomUUID() } = {}) {
  const draft = normalizePurchaseDraft(value);
  const documentName = item?.documentName ?? item?.constructor?.documentName;
  const sourceUuid = cleanText(item?.uuid);
  if (documentName !== "Item" || !sourceUuid) throw new TypeError("Можно добавить только доступный Item из мира Foundry.");
  const duplicate = draft.rows.find(row => row.sourceUuid === sourceUuid);
  if (duplicate) return updatePurchaseRow(draft, duplicate.rowId, { quantity: duplicate.quantity + 1 });
  if (draft.rows.length >= PURCHASE_MAX_ROWS) throw new RangeError(`В закупке может быть не больше ${PURCHASE_MAX_ROWS} строк.`);

  const rowId = cleanText(randomId());
  if (!rowId) throw new Error("Не удалось создать идентификатор строки закупки.");
  const rebreyaPrice = parseRebreyaMagicPrice(item);
  const basePrice = rebreyaPrice?.kind === "fixed"
    ? normalizePrice(rebreyaPrice)
    : rebreyaPrice?.kind === "formula"
      ? { value: 0, denomination: rebreyaPrice.denomination }
      : normalizePrice(item?.system?.price);
  if (!basePrice) throw new TypeError("У предмета нет корректной цены в целых медных монетах.");
  if (wholeCopper(basePrice) > Number.MAX_SAFE_INTEGER - sumRows(draft.rows)) {
    throw new RangeError("Стоимость закупки слишком велика.");
  }
  return {
    ...draft,
    rows: [...draft.rows, {
      rowId,
      sourceUuid,
      name: cleanText(item?.name) || "Предмет",
      img: cleanText(item?.img),
      quantity: 1,
      unitPrice: basePrice,
      ...(cleanText(item?.system?.rarity) ? { rarity: cleanText(item.system.rarity) } : {}),
      ...(rebreyaPrice?.kind === "formula" ? {
        priceFormula: {
          formula: rebreyaPrice.formula,
          denomination: rebreyaPrice.denomination,
          rolled: false
        }
      } : {})
    }]
  };
}

export function createDraftRow(item, options) {
  return addPurchaseItem(normalizePurchaseDraft(), item, options).rows[0];
}

export function updatePurchaseRow(value, rowId, patch = {}) {
  const draft = normalizePurchaseDraft(value);
  const id = cleanText(rowId);
  const index = draft.rows.findIndex(row => row.rowId === id);
  if (index < 0) throw new Error("Строка закупки больше не найдена.");
  const current = draft.rows[index];
  const quantity = patch.quantity === undefined ? current.quantity : Number(patch.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) throw new TypeError("Количество должно быть целым числом не меньше 1.");
  const unitPrice = patch.unitPrice === undefined ? current.unitPrice : normalizePrice(patch.unitPrice);
  if (!validPrice(unitPrice)) throw new TypeError("Цена должна быть неотрицательной и выражаться целым числом медных монет.");
  const rows = [...draft.rows];
  rows[index] = { ...current, quantity, unitPrice };
  sumRows(rows);
  return { ...draft, rows };
}

export function removePurchaseRow(value, rowId) {
  const draft = normalizePurchaseDraft(value);
  return { ...draft, rows: draft.rows.filter(row => row.rowId !== cleanText(rowId)) };
}

export function resolvePurchaseFormulaPrice(value, rowId, rolledValue) {
  const draft = normalizePurchaseDraft(value);
  const id = cleanText(rowId);
  const index = draft.rows.findIndex(row => row.rowId === id);
  if (index < 0) throw new Error("Строка закупки больше не найдена.");
  const current = draft.rows[index];
  if (!current.priceFormula) throw new Error("У предмета нет формулы цены.");
  if (current.priceFormula.rolled) throw new Error("Цена этого предмета уже определена.");
  const unitPrice = normalizePrice({
    value: rolledValue,
    denomination: current.priceFormula.denomination
  });
  if (!unitPrice) throw new TypeError("Результат броска цены некорректен.");
  const rows = [...draft.rows];
  rows[index] = {
    ...current,
    unitPrice,
    priceFormula: { ...current.priceFormula, rolled: true }
  };
  sumRows(rows);
  return { ...draft, rows };
}

export function hasUnresolvedPurchasePrice(value) {
  return normalizePurchaseDraft(value).rows.some(row => row.priceFormula && !row.priceFormula.rolled);
}

function sumRows(rows) {
  return rows.reduce((total, row) => {
    const next = total + row.quantity * wholeCopper(row.unitPrice);
    if (!Number.isSafeInteger(next)) throw new RangeError("Стоимость закупки слишком велика.");
    return next;
  }, 0);
}

export function calculateDraftTotalCopper(value) {
  return sumRows(normalizePurchaseDraft(value).rows);
}

export function buildPurchasePayload(value, { actorId, transactionId } = {}) {
  const draft = normalizePurchaseDraft(value);
  const normalizedActorId = cleanText(actorId);
  const normalizedTransactionId = cleanText(transactionId);
  if (!normalizedActorId || !normalizedTransactionId || draft.rows.length === 0) {
    throw new TypeError("Для покупки нужны персонаж, transactionId и хотя бы один предмет.");
  }
  if (draft.rows.some(row => row.priceFormula && !row.priceFormula.rolled)) throw new Error("Сначала бросьте все формульные цены.");
  sumRows(draft.rows);
  const rows = draft.rows.map(row => Object.freeze({
    rowId: row.rowId,
    sourceUuid: row.sourceUuid,
    quantity: row.quantity,
    unitPrice: Object.freeze(commandPrice(row.unitPrice))
  }));
  return Object.freeze({
    transactionId: normalizedTransactionId,
    actorId: normalizedActorId,
    rows: Object.freeze(rows)
  });
}

export function purchasePayloadFingerprint(payload) {
  const rows = [...(payload?.rows ?? [])].map(row => ({
    rowId: cleanText(row?.rowId),
    sourceUuid: cleanText(row?.sourceUuid),
    quantity: Number(row?.quantity),
    unitPrice: commandPrice({ value: Number(row?.unitPrice?.value), denomination: cleanText(row?.unitPrice?.denomination) })
  })).sort((left, right) => left.rowId.localeCompare(right.rowId));
  return JSON.stringify([cleanText(payload?.actorId), rows]);
}

export const basketFingerprint = purchasePayloadFingerprint;

export function canSelectActor(actor, user) {
  return actor?.type === "character" && (user?.isGM === true || actor.isOwner === true);
}

export function readPurchaseDraftFlag(actor, moduleId = "rebreya-gen", flagKey = "purchaseDraft") {
  return actor?.flags?.[moduleId]?.[flagKey] ?? actor?._source?.flags?.[moduleId]?.[flagKey];
}

export function listNonEmptyDraftActors(actors, user) {
  return [...(actors ?? [])]
    .filter(actor => canSelectActor(actor, user) && isPurchaseDraftNonEmpty(readPurchaseDraftFlag(actor)))
    .sort((left, right) => String(left.name ?? "").localeCompare(String(right.name ?? ""), "ru"));
}
