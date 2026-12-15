import assert from "node:assert/strict";
import test from "node:test";
import {
  URBANIZATION_LEVELS,
  TRADE_DIE_STEPS,
  degradeTradeDie,
  resolveItemRarityPenalty,
  formatTradeDieLabel,
  buildDefaultSettlementContext,
  normalizeSettlementContext
} from "../scripts/purchase/purchase-trade-reserves.mjs";

test("URBANIZATION_LEVELS contains levels 0 through 9 with correct dice mapping", () => {
  assert.equal(URBANIZATION_LEVELS.length, 10);
  assert.equal(URBANIZATION_LEVELS[0].die, null);
  assert.equal(URBANIZATION_LEVELS[1].die, null);
  assert.equal(URBANIZATION_LEVELS[2].die, "d3");
  assert.equal(URBANIZATION_LEVELS[3].die, "d4");
  assert.equal(URBANIZATION_LEVELS[4].die, "d5");
  assert.equal(URBANIZATION_LEVELS[5].die, "d6");
  assert.equal(URBANIZATION_LEVELS[6].die, "d8");
  assert.equal(URBANIZATION_LEVELS[7].die, "d10");
  assert.equal(URBANIZATION_LEVELS[8].die, "d12");
  assert.equal(URBANIZATION_LEVELS[9].die, "d12");
});

test("degradeTradeDie steps down accurately through categories", () => {
  assert.equal(degradeTradeDie("d12"), "d10");
  assert.equal(degradeTradeDie("d10"), "d8");
  assert.equal(degradeTradeDie("d8"), "d6");
  assert.equal(degradeTradeDie("d6"), "d5");
  assert.equal(degradeTradeDie("d5"), "d4");
  assert.equal(degradeTradeDie("d4"), "d3");
  assert.equal(degradeTradeDie("d3"), null);
  assert.equal(degradeTradeDie(null), null);
});

test("resolveItemRarityPenalty matches Lich table specifications", () => {
  assert.equal(resolveItemRarityPenalty("common"), 0);
  assert.equal(resolveItemRarityPenalty("uncommon"), -1);
  assert.equal(resolveItemRarityPenalty("rare"), -2);
  assert.equal(resolveItemRarityPenalty("veryRare"), -3);
  assert.equal(resolveItemRarityPenalty("very rare"), -3);
  assert.equal(resolveItemRarityPenalty("veryrare"), -3);
  assert.equal(resolveItemRarityPenalty("legendary"), -3);
  assert.equal(resolveItemRarityPenalty("artifact"), -3);
  assert.equal(resolveItemRarityPenalty("unknown"), 0);
});

test("malformed settlement values cannot create a nonnumeric penalty or a die in a camp", () => {
  const normalized = normalizeSettlementContext({
    cityName: "Стоянка",
    urbanization: 0,
    currentDie: "d20",
    currentPenalty: "oops"
  });
  assert.equal(normalized.urbanization, 0);
  assert.equal(normalized.currentDie, null);
  assert.equal(normalized.currentPenalty, 0);
});

test("formatTradeDieLabel formats readable Russian die labels", () => {
  assert.equal(formatTradeDieLabel("d5"), "к5");
  assert.equal(formatTradeDieLabel("d12"), "к12");
  assert.equal(formatTradeDieLabel(null), "Исчерпано (—)");
});

test("normalizeSettlementContext defaults to Quadrant and clamps urbanization", () => {
  const normalized = normalizeSettlementContext({});
  assert.equal(normalized.cityName, "Квадрант");
  assert.equal(normalized.urbanization, 4);
  assert.equal(normalized.baseDie, "d5");
  assert.equal(normalized.currentDie, "d5");
  assert.equal(normalized.currentPenalty, 0);
  assert.deepEqual(normalized.exhaustedItems, []);
  assert.equal(normalized.revision, 0);
});

test("normalizeSettlementContext resets to base die when calendar month advances", () => {
  const degradedState = {
    cityName: "Квадрант",
    urbanization: 5,
    baseDie: "d6",
    currentDie: "d4",
    currentPenalty: 4,
    exhaustedItems: ["Item.mask"],
    lastMonth: 3,
    lastYear: 1200,
    revision: 7
  };

  // Same month -> retains degraded die
  const sameMonth = normalizeSettlementContext(degradedState, { currentMonth: 3, currentYear: 1200 });
  assert.equal(sameMonth.currentDie, "d4");
  assert.equal(sameMonth.currentPenalty, 4);

  // New month (month 4) -> resets to base die (d6) and clears penalty
  const nextMonth = normalizeSettlementContext(degradedState, { currentMonth: 4, currentYear: 1200 });
  assert.equal(nextMonth.currentDie, "d6");
  assert.equal(nextMonth.currentPenalty, 0);
  assert.deepEqual(nextMonth.exhaustedItems, []);
  assert.equal(nextMonth.lastMonth, 4);
  assert.equal(nextMonth.revision, 7);
});

test("month reset keeps purchase and roll receipts so late retries cannot double count", () => {
  const state = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    currentPenalty: 2,
    processedPurchases: ["purchase_basket_tx-1"],
    rollReceipts: [{ requestId: "roll-1", total: 1, isFailure: true }]
  };
  const reset = normalizeSettlementContext(state, { currentMonth: 4, currentYear: 1200 });
  assert.equal(reset.currentPenalty, 0);
  assert.deepEqual(reset.processedPurchases, ["purchase_basket_tx-1"]);
  assert.equal(reset.rollReceipts[0].requestId, "roll-1");
});

test("legacy exhausted checks become a shared count and month reset clears current stock", () => {
  const state = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    exhaustedItems: ["Item.mask"],
    rollReceipts: [
      { requestId: "old-failure", sourceUuid: "Item.mask", total: 1, isFailure: true },
      { requestId: "new-1", sourceUuid: "Item.mask", total: 5, isFailure: false },
      { requestId: "new-2", sourceUuid: "Item.mask", total: 1, isFailure: true }
    ]
  };
  delete state.stockAvailableUnits;
  const current = normalizeSettlementContext(state);
  assert.equal(current.stockAvailableUnits["Item.mask"], 2);
  const reset = normalizeSettlementContext(current, { currentMonth: 4, currentYear: 1200 });
  assert.deepEqual(reset.stockAvailableUnits, {});
  assert.deepEqual(reset.exhaustedItems, []);
});

test("month reset advances stock epoch while retaining pending reservation identity", () => {
  const state = {
    ...buildDefaultSettlementContext({ month: 3, year: 1200 }),
    exhaustedItems: ["Item.mask"],
    stockAvailableUnits: { "Item.mask": 1 },
    stockReservations: [{
      transactionId: "tx-old", actorUuid: "Actor.a", senderId: "player", rows: { "Item.mask": 1 },
      consumed: { "Item.mask": 1 }, epoch: 2, status: "reserved"
    }],
    stockEpoch: 2
  };
  const next = normalizeSettlementContext(state, { currentMonth: 4, currentYear: 1200 });
  assert.deepEqual(next.stockAvailableUnits, {});
  assert.equal(next.stockEpoch, 3);
  assert.equal(next.stockReservations[0].transactionId, "tx-old");
  assert.equal(next.stockReservations[0].epoch, 2);
});
