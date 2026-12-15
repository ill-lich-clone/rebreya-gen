# NPC Content Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand the NPC generator to 16 fully named races and substantially enlarge every narrative NPC table.

**Architecture:** Preserve the existing development-time pipeline: race and name lists remain in `site/js/tavern.js`, narrative tables remain in `NPC-gen.txt`, and `tools/build-npc-rolltable-pack.mjs` produces the shipped JSONL RollTable pack. Extend the positional `NAME_SOURCES` mapping without changing the first eight indices.

**Tech Stack:** JavaScript ES modules, Node.js built-in test runner, Foundry VTT v13 RollTable JSONL.

## Global Constraints

- Preserve all existing race indices 1 through 8.
- Add races 9 through 16 in this order: Aasimar, Genasi, Goliath, Goblin, Hobgoblin, Kenku, Lizardfolk, Tabaxi.
- Every race must ship masculine and feminine first-name and surname tables.
- Preserve exact Russian RollTable naming: `Имена: <race> (мужские|женские)` and `Фамилии: <race> (мужские|женские)`.
- Do not introduce runtime parsing of `NPC-gen.txt`.
- Keep verification focused; do not run unrelated project tests.
- This workspace has no Git metadata, so commit steps are replaced by review checkpoints.

---

### Task 1: Real-Source Race Inventory Test

**Files:**
- Modify: `tests/npc-table-builder.test.mjs`
- Read: `site/js/tavern.js`
- Read: `scripts/npc/npc-table-builder.mjs`

**Interfaces:**
- Consumes: `buildNpcPackDocuments({npcSource, tavernSource})`
- Produces: regression coverage for all required race and name-table documents.

- [ ] **Step 1: Add a failing real-source test**

Read `NPC-gen.txt` and `site/js/tavern.js` with `node:fs/promises`, build documents, and assert:

```js
const requiredRaces = [
  "Человек", "Эльф", "Дворф", "Драконорожденный",
  "Тифлинг", "Полурослик", "Орк", "Гном",
  "Аасимар", "Дженази", "Голиаф", "Гоблин",
  "Хобгоблин", "Кенку", "Людоящер", "Табакси"
];

assert.deepEqual(
  documents.find(document => document.name === "Раса").results.map(result => result.text),
  requiredRaces
);

for (const race of requiredRaces) {
  for (const gender of ["мужские", "женские"]) {
    assert.ok(documents.find(document => document.name === `Имена: ${race} (${gender})`));
    assert.ok(documents.find(document => document.name === `Фамилии: ${race} (${gender})`));
  }
}
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: failure because the race table contains only eight races.

- [ ] **Step 3: Review checkpoint**

Confirm the failure is about missing races or name tables, not file encoding or fixture setup.

---

### Task 2: Add Eight Races And Name Sources

**Files:**
- Modify: `site/js/tavern.js`
- Modify: `scripts/npc/npc-table-builder.mjs`
- Test: `tests/npc-table-builder.test.mjs`

**Interfaces:**
- Produces these new function prefixes for `NAME_SOURCES`: `aasimar`, `genasi`, `goliath`, `goblin`, `hobgoblin`, `kenku`, `lizardfolk`, `tabaxi`.
- Each prefix provides `<prefix>_m` and `<prefix>_f`, each containing `nl1` and `nl2`.

- [ ] **Step 1: Add race constants without reordering existing constants**

Append:

```js
var RACE_9_m = "Аасимар";
var RACE_9_f = "Аасимар";
var RACE_10_m = "Дженази";
var RACE_10_f = "Дженази";
var RACE_11_m = "Голиаф";
var RACE_11_f = "Голиаф";
var RACE_12_m = "Гоблин";
var RACE_12_f = "Гоблинка";
var RACE_13_m = "Хобгоблин";
var RACE_13_f = "Хобгоблинка";
var RACE_14_m = "Кенку";
var RACE_14_f = "Кенку";
var RACE_15_m = "Людоящер";
var RACE_15_f = "Людоящерка";
var RACE_16_m = "Табакси";
var RACE_16_f = "Табакси";
```

Extend `host_race` to include `RACE_9_m` through `RACE_16_m`.

- [ ] **Step 2: Add balanced name functions**

For each new prefix add masculine and feminine functions following the existing contract:

```js
function aasimar_m(n) {
  var nl1 = "Азарий,Кассиэль,Люмен,...";
  var nl2 = "Светозар,Златокрыл,...";
  return compose_existing_name_result(nl1, nl2, n);
}
```

Use the exact return pattern already present in the neighboring race functions rather than adding a new helper. Each first-name list must have at least 50 unique entries and each surname list at least 30 unique entries. Kenku and Tabaxi may use descriptive words and phrases, but `nl1` and `nl2` must not contain commas inside an individual entry.

- [ ] **Step 3: Extend tavern owner name dispatch**

Add branches in `host_name` for all eight new `RACE_<n>_m` values and both sex values, calling the matching `<prefix>_m` or `<prefix>_f` function.

- [ ] **Step 4: Extend the pack-builder mapping**

Append to `NAME_SOURCES`:

```js
{ prefix: "aasimar", raceIndex: 9 },
{ prefix: "genasi", raceIndex: 10 },
{ prefix: "goliath", raceIndex: 11 },
{ prefix: "goblin", raceIndex: 12 },
{ prefix: "hobgoblin", raceIndex: 13 },
{ prefix: "kenku", raceIndex: 14 },
{ prefix: "lizardfolk", raceIndex: 15 },
{ prefix: "tabaxi", raceIndex: 16 }
```

- [ ] **Step 5: Run the focused race test and confirm GREEN**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: all tests in the file pass.

- [ ] **Step 6: Review checkpoint**

Confirm all 16 races have four non-empty name tables and no existing race index changed.

---

### Task 3: Expand Weak Existing Name Pools

**Files:**
- Modify: `site/js/tavern.js`
- Modify: `tests/npc-table-builder.test.mjs`

**Interfaces:**
- Consumes the existing `nl1` and `nl2` extraction contract.
- Produces minimum unique-name coverage for every race.

- [ ] **Step 1: Strengthen the real-source test**

For every race and gender assert at least 50 unique first names and at least 25 unique surnames:

```js
const values = document.results.map(result => result.text.trim());
assert.ok(new Set(values).size >= minimum);
```

- [ ] **Step 2: Run the focused test and confirm RED**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: failure for Dragonborn, Halfling, Orc, Gnome, and any other undersized table.

- [ ] **Step 3: Expand existing lists**

Add original Russian-compatible fantasy names to the undersized `dragonborn_*`, `halfling_*`, `orc_*`, and `gnome_*` `nl1`/`nl2` strings. Remove exact duplicate strings where they only create accidental weighting. Preserve deliberately shared family names between male and female variants.

- [ ] **Step 4: Run the focused test and confirm GREEN**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: all name coverage assertions pass.

- [ ] **Step 5: Review checkpoint**

Inspect only the changed name blocks for malformed commas, accidental HTML, and obvious spelling defects.

---

### Task 4: Narrative NPC Content Expansion

**Files:**
- Modify: `NPC-gen.txt`
- Modify: `tests/npc-table-builder.test.mjs`

**Interfaces:**
- Consumes Roll20 import lines in the existing form:

```text
!import-table-item --Цель --Создать сеть пневматической почты --1 --
```

- Produces minimum table sizes consumed unchanged by `parseRoll20ImportTables`.

- [ ] **Step 1: Add failing minimum-size assertions**

Add:

```js
const minimums = new Map([
  ["Занятие", 150],
  ["Цель", 150],
  ["Черта характера", 140],
  ["Черта внешности", 140],
  ["Секрет", 140],
  ["Отношение к группе", 30],
  ["Текущие ставки", 80]
]);
```

Assert each generated document exists, meets its minimum, and contains no blank result text.

- [ ] **Step 2: Run the focused test and confirm RED**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: failures showing current counts below the new minimums.

- [ ] **Step 3: Add occupations and goals**

Add at least 56 occupations and 60 goals. Include civic, industrial, gaslamp, magical, criminal, religious, maritime, wilderness, academic, transport, service, and entertainment roles. Keep each line atomic and compatible with any race or sex.

Representative required entries:

```text
!import-table-item --Занятие --Инспектор магических котлов --1 --
!import-table-item --Занятие --Телеграфист --1 --
!import-table-item --Занятие --Организатор спиритических сеансов --1 --
!import-table-item --Цель --Получить патент на опасное изобретение --1 --
!import-table-item --Цель --Раскрыть заговор в городском совете --1 --
!import-table-item --Цель --Провести железную дорогу через проклятые земли --1 --
```

- [ ] **Step 4: Add traits, secrets, attitudes, and stakes**

Add at least 40 personality traits, 40 appearance traits, 40 secrets, 18 attitudes, and 32 stakes. Prefer grammatically neutral phrases where possible.

Representative required entries:

```text
!import-table-item --Черта-характера --Говорит как официальный протокол --1 --
!import-table-item --Черта-внешности --Пахнет озоном и типографской краской --1 --
!import-table-item --Секрет --Подделывает лицензии на занятия магией --1 --
!import-table-item --Отношение-к-группе --Считает группу идеальным прикрытием --1 --
!import-table-item --Текущие-ставки --До рассвета нужно остановить запуск неисправного механизма --1 --
```

- [ ] **Step 5: Run the focused test and confirm GREEN**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: all minimum-size and non-empty assertions pass.

- [ ] **Step 6: Review checkpoint**

Confirm every added line has the correct table identifier, weight `1`, and closing `--`.

---

### Task 5: Rebuild And Validate The NPC Pack

**Files:**
- Modify (generated): `packs/rebreya-npc-tables.db`
- Read: `tools/build-npc-rolltable-pack.mjs`
- Test: `tests/npc-table-builder.test.mjs`

**Interfaces:**
- Consumes the completed `NPC-gen.txt` and `site/js/tavern.js`.
- Produces the final module RollTable JSONL pack.

- [ ] **Step 1: Rebuild the pack**

Run:

```powershell
node tools\build-npc-rolltable-pack.mjs
```

Expected: the command reports the new RollTable document count and writes `packs/rebreya-npc-tables.db`.

- [ ] **Step 2: Parse and validate JSONL**

Run:

```powershell
@'
const fs = require("fs");
const docs = fs.readFileSync("packs/rebreya-npc-tables.db", "utf8")
  .split(/\r?\n/).filter(Boolean).map(JSON.parse);
if (!docs.length) throw new Error("NPC pack is empty");
for (const doc of docs) {
  if (!doc.results?.length) throw new Error(`Empty table: ${doc.name}`);
  doc.results.forEach((result, index) => {
    const expected = index + 1;
    if (result.range?.[0] !== expected || result.range?.[1] !== expected) {
      throw new Error(`Invalid range in ${doc.name}`);
    }
  });
}
console.log(`Validated ${docs.length} RollTables`);
'@ | node -
```

Expected: successful validation with no empty tables or invalid ranges.

- [ ] **Step 3: Run the focused builder tests**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs
```

Expected: all tests pass.

- [ ] **Step 4: Review checkpoint**

Record final race count, RollTable count, and narrative table sizes for the release summary.
