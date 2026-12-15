const TEXT_RESULT_TYPE = "text";
const TABLE_IMAGE = "icons/svg/d20-grey.svg";
const RESULT_IMAGE = "icons/svg/d20-black.svg";

const NAME_SOURCES = Object.freeze([
  { prefix: "human", raceIndex: 1 },
  { prefix: "elf", raceIndex: 2 },
  { prefix: "dwarf", raceIndex: 3 },
  { prefix: "dragonborn", raceIndex: 4 },
  { prefix: "tifling", raceIndex: 5 },
  { prefix: "halfling", raceIndex: 6 },
  { prefix: "orc", raceIndex: 7 },
  { prefix: "gnome", raceIndex: 8 },
  { prefix: "aasimar", raceIndex: 9 },
  { prefix: "genasi", raceIndex: 10 },
  { prefix: "goliath", raceIndex: 11 },
  { prefix: "goblin", raceIndex: 12 },
  { prefix: "hobgoblin", raceIndex: 13 },
  { prefix: "kenku", raceIndex: 14 },
  { prefix: "lizardfolk", raceIndex: 15 },
  { prefix: "tabaxi", raceIndex: 16 }
]);

const SEX_LABELS = Object.freeze({
  m: {
    value: "Мужчина",
    table: "мужские"
  },
  f: {
    value: "Женщина",
    table: "женские"
  }
});

function parseRoll20ImportTables(source = "") {
  const tables = new Map();
  const lines = String(source ?? "").split(/\r?\n/u);

  for (const line of lines) {
    const tableMatch = /^!import-table\s+--(.+?)\s+--(hide|show)\s*$/u.exec(line.trim());
    if (tableMatch) {
      const id = tableMatch[1].trim();
      tables.set(id, {
        id: slugifyTableId(id),
        importId: id,
        name: normalizeImportTableName(id),
        visibility: tableMatch[2],
        entries: []
      });
      continue;
    }

    const itemMatch = /^!import-table-item\s+--(.+?)\s+--(.+?)\s+--(\d+)\s+--/u.exec(line.trim());
    if (!itemMatch) continue;

    const importId = itemMatch[1].trim();
    const text = itemMatch[2].trim();
    const weight = Math.max(1, Number(itemMatch[3]) || 1);
    if (!text) continue;

    if (!tables.has(importId)) {
      tables.set(importId, {
        id: slugifyTableId(importId),
        importId,
        name: normalizeImportTableName(importId),
        visibility: "hide",
        entries: []
      });
    }

    for (let index = 0; index < weight; index += 1) tables.get(importId).entries.push(text);
  }

  return [...tables.values()].filter(table => table.entries.length > 0);
}

function extractTavernNpcTables(source = "") {
  const raceEntries = extractRaceEntries(source);
  const ageEntries = extractAgeEntries(source);
  const core = [
    { id: "race", name: "Раса", entries: raceEntries },
    { id: "sex", name: "Пол", entries: [SEX_LABELS.m.value, SEX_LABELS.f.value] },
    { id: "age", name: "Возраст", entries: ageEntries }
  ].filter(table => table.entries.length > 0);
  const nameParts = extractNamePartTables(source, raceEntries);

  return { core, nameParts };
}

function buildRollTableDocument({ id, name, entries = [], sort = 0 } = {}) {
  const safeEntries = entries.map(entry => String(entry ?? "").trim()).filter(Boolean);
  const safeName = String(name ?? id ?? "RollTable").trim() || "RollTable";
  const safeId = String(id ?? safeName).trim() || safeName;

  return {
    _id: stableId(`table:${safeId}`),
    name: safeName,
    img: TABLE_IMAGE,
    description: "",
    results: safeEntries.map((text, index) => ({
      _id: stableId(`result:${safeId}:${index}:${text}`),
      type: TEXT_RESULT_TYPE,
      name: "",
      description: text,
      img: RESULT_IMAGE,
      weight: 1,
      range: [index + 1, index + 1],
      drawn: false,
      flags: {}
    })),
    formula: `1d${Math.max(1, safeEntries.length)}`,
    replacement: true,
    displayRoll: true,
    folder: null,
    sort,
    ownership: {
      default: 0
    },
    flags: {
      "rebreya-gen": {
        tableId: safeId,
        source: "npc-generator"
      }
    }
  };
}

function buildNpcPackDocuments({ npcSource = "", tavernSource = "" } = {}) {
  const importTables = parseRoll20ImportTables(npcSource);
  const tavernTables = extractTavernNpcTables(tavernSource);
  const tableSeeds = [
    ...importTables,
    ...tavernTables.core,
    ...tavernTables.nameParts
  ];

  return tableSeeds.map((table, index) => buildRollTableDocument({
    id: table.id,
    name: table.name,
    entries: table.entries,
    sort: (index + 1) * 100000
  }));
}

function extractRaceEntries(source) {
  const matches = [...String(source ?? "").matchAll(/var\s+RACE_(\d+)_m\s*=\s*"([^"]+)"/gu)];
  return matches
    .sort((left, right) => Number(left[1]) - Number(right[1]))
    .map(match => match[2].trim())
    .filter(Boolean);
}

function extractAgeEntries(source) {
  const block = extractFunctionBlock(source, "host_age");
  const ageText = extractVarString(block, "nl1");
  return splitList(ageText, /,/u);
}

function extractNamePartTables(source, raceEntries) {
  const tables = [];

  for (const sourceInfo of NAME_SOURCES) {
    const race = raceEntries[sourceInfo.raceIndex - 1];
    if (!race) continue;

    for (const sex of ["m", "f"]) {
      const fn = `${sourceInfo.prefix}_${sex}`;
      const block = extractFunctionBlock(source, fn);
      if (!block) continue;

      const firstNames = splitList(extractVarString(block, "nl1"), /,/u);
      const surnames = splitList(extractVarString(block, "nl2"), /,/u);
      const sexLabel = SEX_LABELS[sex].table;

      if (firstNames.length) {
        tables.push({
          id: `${sourceInfo.prefix}-${sex}-first`,
          name: `Имена: ${race} (${sexLabel})`,
          entries: firstNames
        });
      }

      if (surnames.length) {
        tables.push({
          id: `${sourceInfo.prefix}-${sex}-surname`,
          name: `Фамилии: ${race} (${sexLabel})`,
          entries: surnames
        });
      }
    }
  }

  return tables;
}

function extractFunctionBlock(source, functionName) {
  const pattern = new RegExp(`function\\s+${escapeRegExp(functionName)}\\s*\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\n\\s*\\}`, "u");
  return pattern.exec(String(source ?? ""))?.[1] ?? "";
}

function extractVarString(block, variableName) {
  const pattern = new RegExp(`var\\s+${escapeRegExp(variableName)}\\s*=\\s*"([^"]*)"`, "u");
  return pattern.exec(String(block ?? ""))?.[1] ?? "";
}

function splitList(value, separator) {
  return String(value ?? "")
    .split(separator)
    .map(entry => entry.trim())
    .filter(Boolean);
}

function normalizeImportTableName(value) {
  return String(value ?? "")
    .trim()
    .replace(/-/gu, " ")
    .replace(/\s+/gu, " ");
}

function slugifyTableId(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/ё/gu, "е")
    .replace(/[^a-zа-я0-9]+/giu, "-")
    .replace(/^-+|-+$/gu, "");
}

function stableId(seed, length = 16) {
  const alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const chars = [...String(seed || "id")];
  let hash = 2166136261;
  let id = "";

  for (let index = 0; index < chars.length; index += 1) {
    hash ^= chars[index].codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  for (let index = 0; index < length; index += 1) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    hash >>>= 0;
    id += alphabet[hash % alphabet.length];
  }

  return id;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

export {
  buildNpcPackDocuments,
  buildRollTableDocument,
  extractTavernNpcTables,
  parseRoll20ImportTables
};
