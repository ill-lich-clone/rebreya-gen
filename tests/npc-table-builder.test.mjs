import assert from "node:assert/strict";
import { cp, readFile, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { extractPack } from "@foundryvtt/foundryvtt-cli";

import {
  buildNpcPackDocuments,
  buildRollTableDocument,
  extractTavernNpcTables,
  parseRoll20ImportTables
} from "../scripts/npc/npc-table-builder.mjs";

const commonMojibake = /(?:[ÃÂÐÑ]|вЂ|вњ|вќ|\uFFFD|Р[°±²³´µ¶·¸¹º»¼½¾¿]|С[ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ“”•–—™љ›њќћџ]|(?:[РС][А-Яа-яЁё]){3})/u;
const placeholderOnly = /^(?:\?|\s|[.,!…:;'"«»()\-—–_])+$/u;

function assertReadableRussianEntries(entries, label) {
  for (const entryValue of entries) {
    const entry = String(entryValue ?? "").trim();
    assert.match(entry, /[А-Яа-яЁё]/u, `${label} contains no readable Cyrillic: ${entry}`);
    assert.doesNotMatch(entry, placeholderOnly, `${label} contains a placeholder-only value: ${entry}`);
    assert.doesNotMatch(entry, /\?{2,}/u, `${label} contains repeated question-mark corruption: ${entry}`);
    assert.doesNotMatch(entry, commonMojibake, `${label} contains common mojibake: ${entry}`);
  }
}

test("parseRoll20ImportTables extracts Roll20 import values into named tables", () => {
  const source = [
    "!import-table --Черта-характера --hide",
    "!import-table-item --Черта-характера --Любопытный --1 --",
    "!import-table-item --Черта-характера --Хитрый --1 --",
    "",
    "!import-table --Цель --show",
    "!import-table-item --Цель --Найти артефакт --1 --"
  ].join("\n");

  const tables = parseRoll20ImportTables(source);

  assert.deepEqual(tables.map(table => table.name), ["Черта характера", "Цель"]);
  assert.deepEqual(tables[0].entries, ["Любопытный", "Хитрый"]);
  assert.equal(tables[0].visibility, "hide");
  assert.equal(tables[1].visibility, "show");
});

test("extractTavernNpcTables extracts race, sex, age, and name-part tables", () => {
  const tavernSource = `
    var RACE_1_m="Человек";
    var RACE_2_m="Эльф";
    var SEX_M = "М";
    var SEX_F = "Ж";

    function host_age(sex, age){
      var nl1="Молодой,Взрослый,Старый"
    }

    function human_m(n) {
      var nl1="Адам, Борис";
      var nl2="Серый, Черный";
    }

    function human_f(n) {
      var nl1="Ада, Бора";
      var nl2="Серая, Черная";
    }
  `;

  const tables = extractTavernNpcTables(tavernSource);

  assert.deepEqual(tables.core.find(table => table.id === "race").entries, ["Человек", "Эльф"]);
  assert.deepEqual(tables.core.find(table => table.id === "sex").entries, ["Мужчина", "Женщина"]);
  assert.deepEqual(tables.core.find(table => table.id === "age").entries, ["Молодой", "Взрослый", "Старый"]);
  assert.deepEqual(tables.nameParts.find(table => table.id === "human-m-first").entries, ["Адам", "Борис"]);
  assert.deepEqual(tables.nameParts.find(table => table.id === "human-f-surname").entries, ["Серая", "Черная"]);
});

test("buildRollTableDocument creates a Foundry RollTable JSON record", () => {
  const document = buildRollTableDocument({
    id: "sample-table",
    name: "Тестовая таблица",
    entries: ["Первое", "Второе"]
  });

  assert.equal(document.name, "Тестовая таблица");
  assert.equal(document.formula, "1d2");
  assert.equal(document.results.length, 2);
  assert.equal(document.results[0].type, "text");
  assert.equal(document.results[0].description, "Первое");
  assert.equal(document.results[0].name, "");
  assert.equal(Object.hasOwn(document.results[0], "text"), false);
  assert.deepEqual(document.results[1].range, [2, 2]);
});

test("buildRollTableDocument creates unique embedded result ids", () => {
  const document = buildRollTableDocument({
    id: "same-prefix-table",
    name: "Одинаковый префикс",
    entries: ["Альфа", "Бета", "Гамма"]
  });

  const ids = document.results.map(result => result._id);

  assert.equal(new Set(ids).size, ids.length);
});

test("buildNpcPackDocuments combines NPC import tables with tavern identity tables", () => {
  const npcSource = [
    "!import-table --Черта-характера --hide",
    "!import-table-item --Черта-характера --Любопытный --1 --"
  ].join("\n");
  const tavernSource = `
    var RACE_1_m="Человек";
    var SEX_M = "М";
    var SEX_F = "Ж";
    function host_age(){ var nl1="Молодой,Взрослый,Старый" }
    function human_m(n) {
      var nl1="Адам";
      var nl2="Серый";
    }
  `;

  const documents = buildNpcPackDocuments({ npcSource, tavernSource });
  const names = documents.map(document => document.name);

  assert.ok(names.includes("Черта характера"));
  assert.ok(names.includes("Раса"));
  assert.ok(names.includes("Имена: Человек (мужские)"));
  assert.ok(names.includes("Фамилии: Человек (мужские)"));
});

test("buildNpcPackDocuments includes the full real-source race and name-table inventory", async () => {
  const [npcSource, tavernSource] = await Promise.all([
    readFile(new URL("../NPC-gen.txt", import.meta.url), "utf8"),
    readFile(new URL("../site/js/tavern.js", import.meta.url), "utf8")
  ]);
  const documents = buildNpcPackDocuments({ npcSource, tavernSource });
  const races = [
    "Человек",
    "Эльф",
    "Дворф",
    "Драконорожденный",
    "Тифлинг",
    "Полурослик",
    "Орк",
    "Гном",
    "Аасимар",
    "Дженази",
    "Голиаф",
    "Гоблин",
    "Хобгоблин",
    "Кенку",
    "Людоящер",
    "Табакси"
  ];
  const raceTable = documents.find(document => document.name === "Раса");
  const documentNames = documents.map(document => document.name);

  assert.ok(raceTable, "Expected the race table to be generated");
  assert.deepEqual(raceTable.results.map(result => result.description), races);

  for (const race of races) {
    for (const nameTable of [
      `Имена: ${race} (мужские)`,
      `Фамилии: ${race} (мужские)`,
      `Имена: ${race} (женские)`,
      `Фамилии: ${race} (женские)`
    ]) {
      assert.ok(documentNames.includes(nameTable), `Expected table: ${nameTable}`);
    }
  }

  const sizeFailures = [];

  for (const [raceIndex, race] of races.entries()) {
    for (const sex of ["мужские", "женские"]) {
      const firstNameTable = documents.find(document => document.name === `Имена: ${race} (${sex})`);
      const surnameTable = documents.find(document => document.name === `Фамилии: ${race} (${sex})`);
      const uniqueFirstNames = new Set(firstNameTable.results.map(result => result.description.trim()));
      const uniqueSurnames = new Set(surnameTable.results.map(result => result.description.trim()));
      const surnameMinimum = raceIndex >= 8 ? 30 : 25;

      try {
        assert.ok(uniqueFirstNames.size >= 50, `Expected at least 50 unique first names for ${race} (${sex}); found ${uniqueFirstNames.size}`);
      } catch (error) {
        sizeFailures.push(error.message);
      }

      try {
        assert.ok(uniqueSurnames.size >= surnameMinimum, `Expected at least ${surnameMinimum} unique surnames for ${race} (${sex}); found ${uniqueSurnames.size}`);
      } catch (error) {
        sizeFailures.push(error.message);
      }
    }
  }

  assert.deepEqual(sizeFailures, [], sizeFailures.join("\n"));
  assertReadableRussianEntries(
    documents.flatMap(document => document.results.map(result => result.description)),
    "real NPC/name source"
  );
});

test("real NPC source fulfills narrative table minima and provides text for every result", async () => {
  const npcSource = await readFile(new URL("../NPC-gen.txt", import.meta.url), "utf8");
  const documents = buildNpcPackDocuments({ npcSource });
  const minimums = [
    { name: "\u0417\u0430\u043d\u044f\u0442\u0438\u0435", minimum: 150 },
    { name: "\u0426\u0435\u043b\u044c", minimum: 150 },
    { name: "\u0427\u0435\u0440\u0442\u0430 \u0445\u0430\u0440\u0430\u043a\u0442\u0435\u0440\u0430", minimum: 140 },
    { name: "\u0427\u0435\u0440\u0442\u0430 \u0432\u043d\u0435\u0448\u043d\u043e\u0441\u0442\u0438", minimum: 140 },
    { name: "\u0421\u0435\u043a\u0440\u0435\u0442", minimum: 140 },
    { name: "\u041e\u0442\u043d\u043e\u0448\u0435\u043d\u0438\u0435 \u043a \u0433\u0440\u0443\u043f\u043f\u0435", minimum: 30 },
    { name: "\u0422\u0435\u043a\u0443\u0449\u0438\u0435 \u0441\u0442\u0430\u0432\u043a\u0438", minimum: 80 }
  ];
  const failures = [];

  for (const { name, minimum } of minimums) {
    const actual = documents.find(document => document.name === name)?.results.length ?? 0;
    if (actual < minimum) failures.push(`${name}: expected at least ${minimum}, found ${actual}`);
  }

  const itemPattern = /^!import-table-item\s+--(.+?)\s+--(.*?)\s+--1\s+--\s*$/u;
  for (const [index, rawLine] of npcSource.split(/\r?\n/u).entries()) {
    const line = rawLine.trim();
    if (!line.startsWith("!import-table-item")) continue;

    const item = itemPattern.exec(line);
    if (!item) {
      failures.push(`Malformed Roll20 result at source line ${index + 1}`);
    } else if (!item[2].trim()) {
      failures.push(`Empty Roll20 result at source line ${index + 1}`);
    }
  }

  assert.deepEqual(failures, [], failures.join("\n"));
  assertReadableRussianEntries(
    documents.flatMap(document => document.results.map(result => result.description)),
    "real NPC narrative source"
  );
});

test("shipped manifest LevelDB pack exactly matches freshly generated source documents", async (context) => {
  const moduleRoot = fileURLToPath(new URL("..", import.meta.url));
  const manifest = JSON.parse(await readFile(path.join(moduleRoot, "module.json"), "utf8"));
  const packDefinition = manifest.packs.find(pack => pack.name === "rebreya-npc-tables");

  assert.ok(packDefinition, "module.json must declare rebreya-npc-tables");
  const packPath = path.resolve(moduleRoot, packDefinition.path);
  const expectedPackPath = path.join(moduleRoot, "packs", "rebreya-npc-tables");
  assert.equal(packPath, expectedPackPath, "manifest must resolve to the native LevelDB pack directory");
  assert.ok((await stat(packPath)).isDirectory(), "manifest pack path must be a LevelDB directory");
  await assert.rejects(
    stat(`${packPath}.db`),
    error => error?.code === "ENOENT",
    "obsolete NeDB artifact must be absent"
  );

  const extractionDirectory = await import("node:fs/promises")
    .then(({ mkdtemp }) => mkdtemp(path.join(os.tmpdir(), "rebreya-pack-test-")));
  context.after(() => rm(extractionDirectory, { recursive: true, force: true }));

  const copy = path.join(extractionDirectory, "pack");
  const extracted = path.join(extractionDirectory, "extracted");
  await cp(packPath, copy, { recursive: true });
  await extractPack(copy, extracted, { log: false });
  const shippedDocuments = await readJsonDocuments(extracted);
  const [npcSource, tavernSource] = await Promise.all([
    readFile(path.join(moduleRoot, "NPC-gen.txt"), "utf8"),
    readFile(path.join(moduleRoot, "site", "js", "tavern.js"), "utf8")
  ]);
  const expectedDocuments = buildNpcPackDocuments({ npcSource, tavernSource });

  assert.equal(shippedDocuments.reduce((sum, doc) => sum + doc.results.length, 0), 4102);
  assert.equal(shippedDocuments.length, 74, "shipped pack must contain exactly 74 RollTables");
  assert.equal(
    shippedDocuments.filter(document => /-[mf]-(?:first|surname)$/u.test(document.flags?.["rebreya-gen"]?.tableId ?? "")).length,
    64,
    "shipped pack must contain exactly 64 name tables"
  );

  for (const document of shippedDocuments) {
    assert.equal(document._key, `!tables!${document._id}`, `${document.name} must use a RollTable LevelDB key`);
    for (const result of document.results) {
      assert.equal(
        result._key,
        `!tables.results!${document._id}.${result._id}`,
        `${document.name}/${result._id} must use an embedded TableResult LevelDB key`
      );
      assert.equal(result.type, "text", `${document.name}/${result._id} must use the v13 text result type`);
    }
  }

  assertReadableRussianEntries(
    shippedDocuments.flatMap(document => document.results.map(result => result.description ?? result.text)),
    "shipped LevelDB pack"
  );
  assert.deepEqual(
    shippedDocuments.map(removePackKeys).sort(compareDocumentIds),
    [...expectedDocuments].sort(compareDocumentIds),
    "shipped LevelDB documents must exactly match fresh source-derived documents"
  );
});

async function readJsonDocuments(directory) {
  const files = await collectJsonFiles(directory);
  return Promise.all(files.sort().map(async file => JSON.parse(await readFile(file, "utf8"))));
}

async function collectJsonFiles(directory) {
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectJsonFiles(entryPath));
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(entryPath);
  }

  return files;
}

function compareDocumentIds(left, right) {
  return String(left?._id ?? "").localeCompare(String(right?._id ?? ""));
}

function removePackKeys(document) {
  const normalized = structuredClone(document);
  delete normalized._key;
  delete normalized._stats;
  for (const result of normalized.results ?? []) {
    delete result._key;
    delete result._stats;
    if (!Object.hasOwn(result, "description") && Object.hasOwn(result, "text")) {
      result.description = result.text;
      result.name ??= "";
      delete result.text;
      if (result.documentCollection === "") delete result.documentCollection;
      if (result.documentId === "") delete result.documentId;
    }
  }
  return normalized;
}
