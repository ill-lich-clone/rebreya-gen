export const URBANIZATION_LEVELS = Object.freeze([
  Object.freeze({ level: 0, label: "0 — Стоянка, лагерь (—)", description: "Стоянка, лагерь, временное поселение", die: null }),
  Object.freeze({ level: 1, label: "1 — Деревня (—)", description: "Деревня, небольшое поселение", die: null }),
  Object.freeze({ level: 2, label: "2 — Посёлок (к3)", description: "Посёлок, малая крепость, торговая деревня", die: "d3" }),
  Object.freeze({ level: 3, label: "3 — Малый город (к4)", description: "Малый город, центр региона", die: "d4" }),
  Object.freeze({ level: 4, label: "4 — Крупный город (к5)", description: "Крупный город, важный торговый узел", die: "d5" }),
  Object.freeze({ level: 5, label: "5 — Метрополия (к6)", description: "Метрополия, крупный экономический центр", die: "d6" }),
  Object.freeze({ level: 6, label: "6 — Технологический центр (к8)", description: "Технологический центр", die: "d8" }),
  Object.freeze({ level: 7, label: "7 — Знаковые города (к10)", description: "Самые знаковые города, малые школы магии", die: "d10" }),
  Object.freeze({ level: 8, label: "8 — Столица (к12)", description: "Столица государства, крупнейшие школы магии", die: "d12" }),
  Object.freeze({ level: 9, label: "9 — Столица крупного гос-ва (к12)", description: "Столица крупного государства", die: "d12" })
]);

export const TRADE_DIE_STEPS = Object.freeze(["d3", "d4", "d5", "d6", "d8", "d10", "d12", "d20"]);

export const RARITY_STOCK_PENALTIES = Object.freeze({
  common: 0,
  uncommon: -1,
  rare: -2,
  veryrare: -3,
  veryRare: -3,
  legendary: -3,
  artifact: -3
});

export function getUrbanizationDefinition(level) {
  const numericLevel = Number(level ?? 4);
  const normalizedLevel = Number.isFinite(numericLevel)
    ? Math.max(0, Math.min(9, Math.floor(numericLevel)))
    : 4;
  return URBANIZATION_LEVELS.find(entry => entry.level === normalizedLevel) ?? URBANIZATION_LEVELS[4];
}

export function degradeTradeDie(currentDie) {
  if (!currentDie) return null;
  const index = TRADE_DIE_STEPS.indexOf(currentDie);
  if (index <= 0) return null;
  return TRADE_DIE_STEPS[index - 1];
}

export function resolveItemRarityPenalty(rarity) {
  const normalized = String(rarity ?? "").trim().toLowerCase().replace(/[\s_-]+/gu, "");
  return RARITY_STOCK_PENALTIES[normalized] ?? 0;
}

export function formatTradeDieLabel(die) {
  if (!die) return "Исчерпано (—)";
  return `к${die.replace(/^d/u, "")}`;
}

export function buildDefaultSettlementContext({ month = null, year = null } = {}) {
  const def = getUrbanizationDefinition(4);
  return {
    cityName: "Квадрант",
    urbanization: 4,
    baseDie: def.die,
    currentDie: def.die,
    currentPenalty: 0,
    exhaustedItems: [],
    stockAvailableUnits: {},
    stockReservations: [],
    stockEpoch: 0,
    processedPurchases: [],
    rollReceipts: [],
    revision: 0,
    lastMonth: Number.isInteger(month) ? month : null,
    lastYear: Number.isInteger(year) ? year : null
  };
}

export function normalizeSettlementContext(input = {}, { currentMonth = null, currentYear = null } = {}) {
  const urbanization = getUrbanizationDefinition(input?.urbanization).level;
  const urbanDef = getUrbanizationDefinition(urbanization);
  const baseDie = urbanDef.die;

  let currentDie = input?.currentDie;
  if (!baseDie) currentDie = null;
  else if (currentDie === undefined) currentDie = baseDie;
  else if (currentDie !== null && !TRADE_DIE_STEPS.includes(currentDie)) {
    currentDie = baseDie;
  }

  const cityName = String(input?.cityName ?? "").trim() || "Квадрант";
  const numericPenalty = Number(input?.currentPenalty ?? 0);
  const currentPenalty = Number.isFinite(numericPenalty)
    ? Math.max(0, Math.floor(numericPenalty))
    : 0;
  const exhaustedItems = Array.isArray(input?.exhaustedItems)
    ? [...new Set(input.exhaustedItems.map(item => String(item ?? "").trim()).filter(Boolean))]
    : [];
  const processedPurchases = Array.isArray(input?.processedPurchases)
    ? [...new Set(input.processedPurchases.map(id => String(id ?? "").trim()).filter(Boolean))]
    : [];
  const rollReceipts = Array.isArray(input?.rollReceipts)
    ? input.rollReceipts.filter(receipt => receipt && typeof receipt.requestId === "string" && Number.isFinite(receipt.total))
      .map(receipt => ({ ...receipt }))
    : [];
  // Versions before quantity tracking stored only the depleted Item UUID. Each
  // check in the latest run through its failure represents one available copy.
  const legacyUnits = {};
  if (input?.stockAvailableUnits === undefined) {
    for (const sourceUuid of exhaustedItems) {
      const checks = rollReceipts.filter(receipt => receipt.sourceUuid === sourceUuid);
      const previousFailure = checks.slice(0, -1).findLastIndex(receipt => receipt.isFailure);
      legacyUnits[sourceUuid] = checks.length - previousFailure - 1;
    }
  }
  const stockAvailableUnits = Object.fromEntries(Object.entries(input?.stockAvailableUnits ?? legacyUnits)
    .filter(([uuid, count]) => uuid.trim() && Number.isSafeInteger(count) && count >= 0));
  const stockReservations = Array.isArray(input?.stockReservations)
    ? input.stockReservations.filter(reservation => reservation && typeof reservation.transactionId === "string"
      && typeof reservation.actorUuid === "string" && Number.isSafeInteger(reservation.epoch))
      .map(reservation => structuredClone(reservation))
    : [];
  const stockEpoch = Number.isSafeInteger(input?.stockEpoch) && input.stockEpoch >= 0 ? input.stockEpoch : 0;
  const revision = Number.isSafeInteger(input?.revision) && input.revision >= 0 ? input.revision : 0;

  let lastMonth = Number.isInteger(input?.lastMonth) ? input.lastMonth : null;
  let lastYear = Number.isInteger(input?.lastYear) ? input.lastYear : null;

  // If a new month is detected from the calendar, reset trade die and penalties to base
  if (Number.isInteger(currentMonth) && lastMonth !== null && (lastMonth !== currentMonth || (Number.isInteger(currentYear) && lastYear !== null && lastYear !== currentYear))) {
    currentDie = baseDie;
    lastMonth = currentMonth;
    lastYear = currentYear;
    return {
      cityName,
      urbanization,
      baseDie,
      currentDie,
      currentPenalty: 0,
      exhaustedItems: [],
      stockAvailableUnits: {},
      stockReservations,
      stockEpoch: stockEpoch + 1,
      processedPurchases,
      rollReceipts,
      revision,
      lastMonth,
      lastYear
    };
  }

  if (lastMonth === null && Number.isInteger(currentMonth)) {
    lastMonth = currentMonth;
    lastYear = currentYear;
  }

  return {
    cityName,
    urbanization,
    baseDie,
    currentDie,
    currentPenalty,
    exhaustedItems,
    stockAvailableUnits,
    stockReservations,
    stockEpoch,
    processedPurchases,
    rollReceipts,
    revision,
    lastMonth,
    lastYear
  };
}
