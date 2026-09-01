const SPELL_REDUCTIONS = Object.freeze({ 1: 1, 2: 2, 3: 3, 4: 5, 5: 6, 6: 9 });
const ACTION_COSTS = Object.freeze([4, 10, 15, 20]);

function priced(difficultyReduction, endsEncounter, rule, reason) {
  return { difficultyReduction, endsEncounter, requiresReview: false, rule, reason };
}

function buildEnemyActionReason({ expectedDamage, ratio, targetCount, action, cost }) {
  const traits = [
    `${expectedDamage} среднего урона`,
    `${Math.round(ratio * 100)}% опорных HP`,
    `${targetCount} цел.`,
    action.multiattack ? "мультиатака" : "",
    action.recharge ? "перезарядка" : "",
    action.changesScene ? "меняет сцену" : ""
  ].filter(Boolean).join(", ");
  return `${cost} СЛ: ${traits}.`;
}

export function pricePlayerResource(resource = {}) {
  const kind = String(resource.kind ?? "unknown");
  const spellLevel = Number(resource.spellLevel ?? 0);
  if (kind === "spell" && spellLevel >= 7 && spellLevel <= 9) {
    return priced(0, true, "spell-7-9", `Заклинание ${spellLevel} уровня завершает энкаунтер.`);
  }
  if (kind === "spell" && SPELL_REDUCTIONS[spellLevel]) {
    return priced(SPELL_REDUCTIONS[spellLevel], false, `spell-${spellLevel}`, `Заклинание ${spellLevel} уровня.`);
  }
  if (kind === "magic-item" && resource.dawnOnce === true) {
    return priced(9, false, "magic-item-dawn", "Предмет восстанавливается на рассвете.");
  }
  if (kind === "magic-item" && Number(resource.spentCharges) > 0) {
    return priced(Number(resource.spentCharges) / 2, false, "magic-item-charges", "Половина потраченных зарядов.");
  }
  const usesMax = Number(resource.usesMax ?? 0);
  const periods = new Set(resource.recoveryPeriods ?? []);
  if (kind === "feature" && usesMax > 0 && usesMax === Number(resource.proficiencyBonus)) {
    return priced(3, false, "proficiency-uses", "Число использований равно бонусу мастерства.");
  }
  if (kind === "feature" && usesMax >= 1 && usesMax <= 2 && periods.has("sr")) {
    return priced(6, false, "short-rest", "Одно-два применения за короткий или продолжительный отдых.");
  }
  if (kind === "feature" && usesMax >= 1 && usesMax <= 2 && periods.has("lr")) {
    return priced(18, false, "long-rest", "Одно-два применения только за продолжительный отдых.");
  }
  return {
    difficultyReduction: null,
    endsEncounter: false,
    requiresReview: true,
    rule: "unclassified",
    reason: "Не удалось доказательно определить стоимость ресурса."
  };
}

export function averageFormula(formula) {
  const pattern = /(\d*)d(\d+)|([+-]?\s*\d+(?:\.\d+)?)/gi;
  let total = 0;
  let matched = false;
  for (const match of String(formula ?? "").matchAll(pattern)) {
    matched = true;
    if (match[2]) total += Number(match[1] || 1) * (Number(match[2]) + 1) / 2;
    else total += Number(String(match[3]).replace(/\s+/g, ""));
  }
  return matched && Number.isFinite(total) ? Math.max(0, total) : 0;
}

export function medianPartyMaxHP(party = []) {
  let approximate = false;
  const values = party.map(member => {
    const maxHP = Number(member?.maxHP);
    if (Number.isFinite(maxHP) && maxHP > 0) return maxHP;
    approximate = true;
    return 8 + 6 * Math.max(1, Number(member?.level) || 1);
  }).sort((a, b) => a - b);
  if (!values.length) return { value: 14, approximate: true };
  const middle = Math.floor(values.length / 2);
  const value = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
  return { value, approximate };
}

export function classifyEnemyAction(action = {}, party = []) {
  const hp = medianPartyMaxHP(party);
  const attackDamage = (action.attacks ?? []).reduce(
    (sum, attack) => sum + averageFormula(attack.damageFormula),
    0
  );
  const expectedDamage = averageFormula(action.damageFormula) + attackDamage;
  const ratio = expectedDamage / Math.max(1, hp.value);
  const targetCount = Math.max(1, Number(action.targetCount) || 1);
  let cost = 4;
  if (action.multiattack || (action.attacks?.length ?? 0) > 1 || ratio >= 0.15) cost = 10;
  if (ratio >= 0.35 || (action.ranged && action.heavy && ratio >= 0.25) || action.incapacitating) cost = 15;
  if (action.area && targetCount >= 2) cost = Math.max(cost, 15);
  if (targetCount >= 3 || action.changesScene || (action.area && targetCount >= 2 && action.recharge)) cost = 20;
  if (action.area && targetCount >= 2 && ratio >= 0.25) cost = 20;
  return {
    cost,
    tier: ACTION_COSTS.indexOf(cost),
    approximate: hp.approximate,
    reason: buildEnemyActionReason({ expectedDamage, ratio, targetCount, action, cost }),
    metrics: { expectedDamage, hpBaseline: hp.value, damageRatio: ratio, targetCount }
  };
}
