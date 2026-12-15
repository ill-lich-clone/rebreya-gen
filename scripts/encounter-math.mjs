const LEVEL_THRESHOLDS = Object.freeze({
  1: [25, 50, 75, 100],
  2: [50, 100, 150, 200],
  3: [75, 150, 225, 400],
  4: [125, 250, 375, 500],
  5: [250, 500, 750, 1100],
  6: [300, 600, 900, 1400],
  7: [350, 750, 1100, 1700],
  8: [450, 900, 1400, 2100],
  9: [550, 1100, 1600, 2400],
  10: [600, 1200, 1900, 2800],
  11: [800, 1600, 2400, 3600],
  12: [1000, 2000, 3000, 4500],
  13: [1100, 2200, 3400, 5100],
  14: [1250, 2500, 3800, 5700],
  15: [1400, 2800, 4300, 6400],
  16: [1600, 3200, 4800, 7200],
  17: [2000, 3900, 5900, 8800],
  18: [2100, 4200, 6300, 9500],
  19: [2400, 4900, 7300, 10900],
  20: [2800, 5700, 8500, 12700]
});

const CR_XP = Object.freeze({
  "0": 10,
  "1/8": 25,
  "1/4": 50,
  "1/2": 100,
  "1": 200,
  "2": 450,
  "3": 700,
  "4": 1100,
  "5": 1800,
  "6": 2300,
  "7": 2900,
  "8": 3900,
  "9": 5000,
  "10": 5900,
  "11": 7200,
  "12": 8400,
  "13": 10000,
  "14": 11500,
  "15": 13000,
  "16": 15000,
  "17": 18000,
  "18": 20000,
  "19": 22000,
  "20": 25000,
  "21": 33000,
  "22": 41000,
  "23": 50000,
  "24": 62000,
  "25": 75000,
  "26": 90000,
  "27": 105000,
  "28": 120000,
  "29": 135000,
  "30": 155000
});

const CR_VALUES = Object.freeze({
  "0": 0,
  "1/8": 0.125,
  "1/4": 0.25,
  "1/2": 0.5,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "10": 10,
  "11": 11,
  "12": 12,
  "13": 13,
  "14": 14,
  "15": 15,
  "16": 16,
  "17": 17,
  "18": 18,
  "19": 19,
  "20": 20,
  "21": 21,
  "22": 22,
  "23": 23,
  "24": 24,
  "25": 25,
  "26": 26,
  "27": 27,
  "28": 28,
  "29": 29,
  "30": 30
});

const MULTIPLIERS = Object.freeze([0.5, 1, 1.5, 2, 2.5, 3, 4, 5]);
const CR_LABELS = Object.freeze([
  "0",
  "1/8",
  "1/4",
  "1/2",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
  "29",
  "30"
]);
const DIFFICULTY_LABELS = Object.freeze(["Ниже легкой", "Легко", "Средне", "Сложно", "Смертельно", "Смертельно+"]);

function clampInteger(value, min, max, fallback = min) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(numeric)));
}

function clampNumber(value, min, max, fallback = min) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

function getValueFromObject(value) {
  if (!value || typeof value !== "object") return value;
  return value.value ?? value.number ?? value.rating ?? value.cr ?? value.level ?? "";
}

function normalizeFractionText(value) {
  return String(value ?? "")
    .trim()
    .replace(",", ".")
    .replace(/\s+/g, "")
    .replace("⅛", "1/8")
    .replace("¼", "1/4")
    .replace("½", "1/2");
}

function normalizeCr(value, fallback = "0") {
  const rawValue = getValueFromObject(value);
  const text = normalizeFractionText(rawValue);
  if (Object.hasOwn(CR_XP, text)) return text;

  const numeric = Number(text);
  if (!Number.isFinite(numeric)) return fallback;

  let closest = fallback;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (const [label, crValue] of Object.entries(CR_VALUES)) {
    const distance = Math.abs(crValue - numeric);
    if (distance < closestDistance) {
      closest = label;
      closestDistance = distance;
    }
  }
  return closest;
}

function getCrXp(cr) {
  return CR_XP[normalizeCr(cr)] ?? 0;
}

function getThresholdsForLevel(level) {
  const safeLevel = clampInteger(level, 1, 20, 1);
  return LEVEL_THRESHOLDS[safeLevel] ?? LEVEL_THRESHOLDS[1];
}

function getBaseMultiplierIndex(monsterCount) {
  const count = clampInteger(monsterCount, 0, Number.MAX_SAFE_INTEGER, 0);
  if (count <= 0) return 1;
  if (count === 1) return 1;
  if (count === 2) return 2;
  if (count <= 6) return 3;
  if (count <= 10) return 4;
  if (count <= 14) return 5;
  return 6;
}

function getMonsterMultiplier(monsterCount, partySize) {
  const partyCount = clampInteger(partySize, 0, Number.MAX_SAFE_INTEGER, 0);
  let multiplierIndex = getBaseMultiplierIndex(monsterCount);

  if (monsterCount > 0 && partyCount > 0 && partyCount < 3) multiplierIndex += 1;
  if (monsterCount > 0 && partyCount >= 6) multiplierIndex -= 1;

  multiplierIndex = Math.min(MULTIPLIERS.length - 1, Math.max(0, multiplierIndex));
  return MULTIPLIERS[multiplierIndex];
}

function expandCount(value) {
  return clampInteger(value, 1, 99, 1);
}

function calculatePartyThresholds(partyRows = []) {
  const thresholds = [0, 0, 0, 0];
  let partySize = 0;

  for (const row of Array.isArray(partyRows) ? partyRows : []) {
    if (row?.excluded === true) continue;

    const count = expandCount(row?.count);
    const level = clampInteger(row?.level, 1, 20, 1);
    const rowThresholds = getThresholdsForLevel(level);
    partySize += count;
    for (let index = 0; index < thresholds.length; index += 1) {
      thresholds[index] += rowThresholds[index] * count;
    }
  }

  return { thresholds, partySize };
}

function calculateMonsterXp(monsterRows = []) {
  let rewardXp = 0;
  let difficultyXp = 0;
  let multiplierMonsterCount = 0;
  let totalMonsterCount = 0;

  for (const row of Array.isArray(monsterRows) ? monsterRows : []) {
    if (row?.excluded === true) continue;

    const count = expandCount(row?.count);
    const xp = Math.max(0, Math.round(Number(row?.xp ?? getCrXp(row?.cr)) || 0));
    rewardXp += xp * count;
    totalMonsterCount += count;

    if (row?.ignored === true) continue;
    difficultyXp += xp * count;
    multiplierMonsterCount += count;
  }

  return { rewardXp, difficultyXp, multiplierMonsterCount, totalMonsterCount };
}

function getDifficultyLabel(adjustedXp, thresholds) {
  const [easy, medium, hard, deadly] = thresholds;
  if (!deadly || adjustedXp <= 0) return "Нет сцены";
  if (adjustedXp >= deadly * 2) return "Смертельно+";
  if (adjustedXp >= deadly) return "Смертельно";
  if (adjustedXp >= hard) return "Сложно";
  if (adjustedXp >= medium) return "Средне";
  if (adjustedXp >= easy) return "Легко";
  return "Ниже легкой";
}

function calculateEncounterDifficulty({ party = [], monsters = [] } = {}) {
  const { thresholds, partySize } = calculatePartyThresholds(party);
  const monsterXp = calculateMonsterXp(monsters);
  const multiplier = getMonsterMultiplier(monsterXp.multiplierMonsterCount, partySize);
  const adjustedXp = Math.round(monsterXp.difficultyXp * multiplier);
  const rewardPerCharacter = partySize > 0 ? Math.floor(monsterXp.rewardXp / partySize) : 0;
  const difficulty = getDifficultyLabel(adjustedXp, thresholds);

  return {
    thresholds,
    partySize,
    rewardXp: monsterXp.rewardXp,
    difficultyXp: monsterXp.difficultyXp,
    adjustedXp,
    multiplier,
    multiplierMonsterCount: monsterXp.multiplierMonsterCount,
    totalMonsterCount: monsterXp.totalMonsterCount,
    rewardPerCharacter,
    difficulty
  };
}

export {
  CR_LABELS,
  CR_XP,
  DIFFICULTY_LABELS,
  LEVEL_THRESHOLDS,
  calculateEncounterDifficulty,
  calculateMonsterXp,
  calculatePartyThresholds,
  clampInteger,
  clampNumber,
  getCrXp,
  getMonsterMultiplier,
  normalizeCr
};
