import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const source = readFileSync(new URL("../site/js/tavern.js", import.meta.url), "utf8");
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

function extractFunctionBlock(sourceText, functionName) {
  const signature = new RegExp(`function\\s+${functionName}\\s*\\([^)]*\\)\\s*\\{`);
  const match = signature.exec(sourceText);
  assert.ok(match, `Missing function ${functionName} in site/js/tavern.js`);

  const start = match.index + match[0].length;
  let depth = 1;
  let quote = null;
  let escaped = false;

  for (let index = start; index < sourceText.length; index += 1) {
    const character = sourceText[index];

    if (quote) {
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === quote) quote = null;
      continue;
    }

    if (character === '"' || character === "'" || character === "`") {
      quote = character;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}" && --depth === 0) {
      return sourceText.slice(start, index);
    }
  }

  assert.fail(`Missing closing brace for function ${functionName} in site/js/tavern.js`);
}

function extractPrimaryList(functionBlock, functionName) {
  const variableName = functionName.endsWith("_m") ? "nl1" : "nl2";
  const match = new RegExp(`var\\s+${variableName}\\s*=\\s*"((?:\\\\.|[^"\\\\])*)"`).exec(functionBlock);
  assert.ok(match, `Missing primary var ${variableName} list in function ${functionName}`);
  return match[1].split(";").map((entry) => entry.trim()).filter(Boolean);
}

const dishFunctions = [
  "dish_swamp_m", "dish_swamp_d", "dish_city_m", "dish_city_d",
  "dish_mountains_m", "dish_mountains_d", "dish_village_m", "dish_village_d",
  "dish_old_road_m", "dish_old_road_d", "dish_underdark_m", "dish_underdark_d",
  "dish_port_m", "dish_port_d", "dish_north_m", "dish_north_d",
  "dish_desert_m", "dish_desert_d", "dish_field_m", "dish_field_d",
  "dish_tropics_m", "dish_tropics_d", "dish_forest_m", "dish_forest_d",
  "dish_yuck_m", "dish_yuck_d",
];

for (const functionName of dishFunctions) {
  const listType = functionName.endsWith("_m") ? "meal" : "drink";
  test(`${functionName} has at least sixteen primary ${listType} entries`, () => {
    const block = extractFunctionBlock(source, functionName);
    const entries = extractPrimaryList(block, functionName);
    assert.ok(entries.length >= 16, `${functionName} has ${entries.length} non-empty primary entries; expected at least 16`);
    assertReadableRussianEntries(entries, functionName);
  });
}

function extractStringPool(functionBlock, variableName, delimiter) {
  const expression = new RegExp(`(?:var\\s+${variableName}\\s*=|${variableName}\\s*\\+=)\\s*(["'])([\\s\\S]*?)\\1`, "g");
  const fragments = [];
  let match;

  while ((match = expression.exec(functionBlock)) !== null) {
    fragments.push(match[2]);
  }

  assert.ok(fragments.length, `Missing ${variableName} list in target function`);
  return fragments.join("").split(delimiter).map((entry) => entry.trim()).filter(Boolean);
}

const expandedTavernPools = [
  { functionName: "tavern_atm", variableName: "nl1", delimiter: "|", minimum: 50 },
  { functionName: "tavern_theme", variableName: "ln", delimiter: ";", minimum: 90 },
  { functionName: "tavern_event", variableName: "ln", delimiter: ";", minimum: 80 },
  { functionName: "host_skill", variableName: "ln", delimiter: ";", minimum: 20 },
  { functionName: "host_weakness", variableName: "ln", delimiter: ";", minimum: 20 },
  { functionName: "host_nopatience", variableName: "ln", delimiter: ";", minimum: 20 },
  { functionName: "host_secret", variableName: "ln", delimiter: ";", minimum: 20 },
];

for (const { functionName, variableName, delimiter, minimum } of expandedTavernPools) {
  test(`${functionName} has at least ${minimum} runtime entries`, () => {
    const block = extractFunctionBlock(source, functionName);
    const entries = extractStringPool(block, variableName, delimiter);
    assert.ok(entries.length >= minimum, `${functionName} has ${entries.length} non-empty entries; expected at least ${minimum}`);
    assertReadableRussianEntries(entries, `${functionName}/${variableName}`);
  });
}

const requiredVictorianTavernEntries = [
  ["tavern_atm", "nl1", "|", "Газовые рожки мигают в такт музыке"],
  ["tavern_theme", "ln", ";", "За соседним столом спорят о патенте на говорящий котёл"],
  ["tavern_event", "ln", ";", "Инспектор требует предъявить лицензию на публичные заклинания"],
  ["tavern_event", "ln", ";", "Во время спиритического сеанса отвечает не тот покойник"],
  ["tavern_event", "ln", ";", "Телеграфный аппарат за стойкой печатает угрозы неизвестному посетителю"],
];

for (const [functionName, variableName, delimiter, requiredEntry] of requiredVictorianTavernEntries) {
  test(`${functionName} includes required Victorian entry: ${requiredEntry}`, () => {
    const block = extractFunctionBlock(source, functionName);
    const entries = extractStringPool(block, variableName, delimiter);
    const runtimeEntries = functionName === "tavern_atm"
      ? entries.map((entry) => entry.split(";")[0].trim())
      : entries;
    assert.ok(runtimeEntries.includes(requiredEntry), `${functionName} is missing required entry: ${requiredEntry}`);
  });
}

const taskFourPools = [
  { functionName: "mus_instr", variableName: "ln", delimiter: ";", minimum: 25 },
  { functionName: "mus_about", variableName: "ln", delimiter: ";", minimum: 25 },
  { functionName: "mus_how", variableName: "ln", delimiter: ";", minimum: 25 },
  { functionName: "afterparty_cleanup", variableName: "ln", delimiter: ";", minimum: 15 },
  { functionName: "afterparty_damage", variableName: "ln", delimiter: ";", minimum: 15 },
  { functionName: "afterparty_lost_item", variableName: "ln", delimiter: ";", minimum: 15 },
  { functionName: "afterparty_sleeper", variableName: "ln", delimiter: ";", minimum: 15 },
  { functionName: "afterparty_consequence", variableName: "ln", delimiter: ";", minimum: 15 },
];

for (const { functionName, variableName, delimiter, minimum } of taskFourPools) {
  test(`${functionName} has at least ${minimum} runtime entries for Task 4`, () => {
    const block = extractFunctionBlock(source, functionName);
    const entries = extractStringPool(block, variableName, delimiter);
    assert.ok(entries.length >= minimum, `${functionName} has ${entries.length} non-empty entries; expected at least ${minimum}`);
    assertReadableRussianEntries(entries, `${functionName}/${variableName}`);
  });
}

const tavernNameComponentLists = [
  "nl3", "pr_f1", "pr_m1", "pr__1", "pr_all", "pr_m2", "pr_all10",
  "ln_f1", "ln_m1", "ln__1", "ln_fm", "ln_f10", "ln_all2", "ln_all10", "ln_mm",
];

for (const variableName of tavernNameComponentLists) {
  test(`tavern_name component ${variableName} has at least twenty-five runtime entries`, () => {
    const block = extractFunctionBlock(source, "tavern_name");
    const entries = extractStringPool(block, variableName, ",");
    assert.ok(entries.length >= 25, `tavern_name ${variableName} has ${entries.length} non-empty entries; expected at least 25`);
    assertReadableRussianEntries(entries, `tavern_name/${variableName}`);
  });
}

test("tavern_name preserves its agreement branches and selection mechanics", () => {
  const block = extractFunctionBlock(source, "tavern_name");
  assert.ok((block.match(/\bif\s*\(/g) || []).length >= 12, "tavern_name must retain its agreement branches");
  assert.match(block, /shuffle\s*\(/, "tavern_name must retain randomized component selection");
  assert.match(block, /\.split\(","\)/, "tavern_name must retain comma-separated component parsing");
  assert.match(block, /return\s+t\+/, "tavern_name must retain its formatted return value");
  assert.match(block, /pr_f1[\s\S]*ln_f1/, "tavern_name must retain gendered prefix and suffix components");
});

const tavernNameGrammarCases = [
  { roll: 1, expected: "Таверна «Десять Ящеров»" },
  { roll: 2, expected: "Таверна «Два Ящера»" },
  { roll: 4, expected: "Таверна «Гарцующие Птицы»" },
  { roll: 7, expected: "Таверна «Гарцующее Солнце»" },
  { roll: 9, expected: "Таверна «Гарцующие Ящеры»" },
  { roll: 16, expected: "Таверна «Гарцующая Птица»" },
  { roll: 20, expected: "Таверна «Гарцующий Ящер»" },
];

test("tavern_name uses the intended component pairing in every runtime grammar branch", () => {
  const block = extractFunctionBlock(source, "tavern_name");
  const factory = new Function(
    "randd",
    "shuffle",
    "console",
    `return function tavern_name(){${block}};`
  );

  for (const { roll, expected } of tavernNameGrammarCases) {
    const rolls = [roll, 1];
    const randd = () => {
      assert.ok(rolls.length, `Unexpected random call while testing branch roll ${roll}`);
      return rolls.shift();
    };
    const tavernName = factory(randd, entries => entries, { log() {} });
    assert.equal(tavernName(), expected, `Unexpected tavern name for branch roll ${roll}`);
    assert.deepEqual(rolls, [], `Branch roll ${roll} must consume only the controlled random calls`);
  }
});
