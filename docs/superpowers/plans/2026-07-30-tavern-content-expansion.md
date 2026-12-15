# Tavern Content Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Greatly expand tavern generation, including Victorian and gaslamp material mixed directly into normal city and global results.

**Architecture:** Preserve the legacy synchronous iframe generator and extend its existing semicolon-separated lists in `site/js/tavern.js`. Add one focused source-integrity test that extracts list variables from real function blocks; do not introduce JSON loading, profiles, tags, or new UI fields.

**Tech Stack:** Legacy browser JavaScript, jQuery 1.11, Node.js built-in test runner, Foundry VTT v13 iframe integration.

## Global Constraints

- Keep all current tavern field keys, checkbox IDs, reroll controls, custom RollTable drops, and Journal export DOM structure.
- Victorian content is mixed into city-specific and global pools without a style selector.
- Preserve uniform random selection and intentionally surprising combinations.
- Every terrain-specific food and drink list must contain at least sixteen non-empty entries.
- Do not add new tavern UI rows.
- Keep verification focused; do not run encounter or simulator tests.
- This workspace has no Git metadata, so commit steps are replaced by review checkpoints.

---

### Task 1: Tavern Content Inventory Test

**Files:**
- Create: `tests/tavern-content.test.mjs`
- Read: `site/js/tavern.js`

**Interfaces:**
- Produces local test helpers `extractFunctionBlock(source, functionName)` and `extractList(block, variableName)`.
- Later tasks use the test only; runtime code remains unchanged.

- [ ] **Step 1: Write the failing source-integrity test**

Implement helpers:

```js
function extractFunctionBlock(source, functionName) {
  const marker = `function ${functionName}`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Missing function ${functionName}`);
  const next = source.indexOf("\n\tfunction ", start + marker.length);
  return source.slice(start, next === -1 ? source.length : next);
}

function extractList(block, variableName) {
  const match = new RegExp(`var\\s+${variableName}\\s*=\\s*"([^"]*)"`).exec(block);
  assert.ok(match, `Missing ${variableName}`);
  return match[1].split(";").map(value => value.trim()).filter(Boolean);
}
```

Assert minimum counts for:

```js
const terrainFunctions = [
  "dish_swamp_m", "dish_swamp_d", "dish_city_m", "dish_city_d",
  "dish_mountains_m", "dish_mountains_d", "dish_village_m", "dish_village_d",
  "dish_old_road_m", "dish_old_road_d", "dish_underdark_m", "dish_underdark_d",
  "dish_port_m", "dish_port_d", "dish_north_m", "dish_north_d",
  "dish_desert_m", "dish_desert_d", "dish_field_m", "dish_field_d",
  "dish_tropics_m", "dish_tropics_d", "dish_forest_m", "dish_forest_d",
  "dish_yuck_m", "dish_yuck_d"
];
```

Each meal (`_m`) function must expose at least sixteen entries through `nl1`. Each drink (`_d`) function must expose at least sixteen entries through `nl2`.

- [ ] **Step 2: Run the focused test and confirm RED**

Run:

```powershell
node --test tests\tavern-content.test.mjs
```

Expected: failures for the currently shallow terrain lists.

- [ ] **Step 3: Review checkpoint**

Confirm helper extraction matches the actual `var nl1="..."` formatting before editing content.

---

### Task 2: Expand All Terrain Meals And Drinks

**Files:**
- Modify: `site/js/tavern.js`
- Test: `tests/tavern-content.test.mjs`

**Interfaces:**
- Consumes existing terrain dispatch in `dish_type1(terrain)` and `dish_type2(terrain)`.
- Produces at least sixteen meal results and sixteen drink results for each of 13 terrains.

- [ ] **Step 1: Expand every terrain list**

Add distinct Russian-language entries to each existing `dish_<terrain>_m` and `dish_<terrain>_d` list. Preserve function signatures and return formatting.

City lists must include Victorian/gaslamp entries such as:

```text
Пирог с копчёным угрём и яблочным соусом
Ростбиф с можжевеловой подливой
Сэндвич кондуктора с горчицей и маринованным луком
Пудинг из чёрного хлеба с патокой
Крепкий чай со сливками
Зелёный анисовый настой «Лунный проводник»
Кофе из медного сифона
Джин с алхимическим тоником
```

Other terrains must remain recognizably local while permitting fantasy humor.

- [ ] **Step 2: Run the focused test and confirm GREEN for terrain lists**

Run:

```powershell
node --test tests\tavern-content.test.mjs
```

Expected: all 26 terrain list assertions pass.

- [ ] **Step 3: Review checkpoint**

Inspect only changed terrain functions for embedded commas that accidentally split one dish into multiple results.

---

### Task 3: Expand Global Tavern Situation And Proprietor Lists

**Files:**
- Modify: `site/js/tavern.js`
- Modify: `tests/tavern-content.test.mjs`

**Interfaces:**
- Produces expanded content through existing functions `tavern_atm`, `tavern_theme`, `tavern_event`, `host_skill`, `host_weakness`, `host_nopatience`, and `host_secret`.

- [ ] **Step 1: Add failing minimum assertions**

Assert:

```js
const minimums = new Map([
  ["tavern_atm", 50],
  ["tavern_theme", 90],
  ["tavern_event", 80],
  ["host_skill", 20],
  ["host_weakness", 20],
  ["host_nopatience", 20],
  ["host_secret", 20]
]);
```

Use the primary comma-separated list in each function.

- [ ] **Step 2: Run the focused test and confirm RED**

Run:

```powershell
node --test tests\tavern-content.test.mjs
```

Expected: count failures for the current global lists.

- [ ] **Step 3: Expand atmosphere, rumors, and events**

Add grounded fantasy, comic, city, industrial, occult, maritime, frontier, and magical entries. Required Victorian examples:

```text
Газовые рожки мигают в такт музыке
За соседним столом спорят о патенте на говорящий котёл
Инспектор требует предъявить лицензию на публичные заклинания
Во время спиритического сеанса отвечает не тот покойник
Телеграфный аппарат за стойкой печатает угрозы неизвестному посетителю
```

- [ ] **Step 4: Expand proprietor details**

Add skills, weaknesses, dislikes, and secrets involving bureaucracy, engineering, theater, occult fraud, printing, transport, insurance, hospitality, and magic. Keep phrases usable for any generated race or sex where practical.

- [ ] **Step 5: Run the focused test and confirm GREEN**

Run:

```powershell
node --test tests\tavern-content.test.mjs
```

Expected: all global and terrain minimums pass.

- [ ] **Step 6: Review checkpoint**

Confirm no new string contains raw HTML and no existing custom field key changed.

---

### Task 4: Expand Names, Performances, And After-Party Results

**Files:**
- Modify: `site/js/tavern.js`
- Modify: `tests/tavern-content.test.mjs`

**Interfaces:**
- Produces expanded content through existing `tavern_name`, `mus_instr`, `mus_about`, `mus_how`, and five `afterparty_*` functions.

- [ ] **Step 1: Add failing minimum assertions**

Assert:

```js
const minimums = new Map([
  ["mus_instr", 25],
  ["mus_about", 25],
  ["mus_how", 25],
  ["afterparty_cleanup", 15],
  ["afterparty_damage", 15],
  ["afterparty_lost_item", 15],
  ["afterparty_sleeper", 15],
  ["afterparty_consequence", 15]
]);
```

For `tavern_name`, assert each grammatical component list used by the function contains at least 25 non-empty entries.

- [ ] **Step 2: Run the focused test and confirm RED**

Run:

```powershell
node --test tests\tavern-content.test.mjs
```

Expected: failures for performance, name-component, and after-party counts.

- [ ] **Step 3: Expand tavern name components**

Add city/Victorian components such as `Медный`, `Газовый`, `Часовой`, `Туманный`, `Латунный`, `Телеграф`, `Фонарь`, `Дирижабль`, `Инспектор`, `Медиум`, and `Патент`, placing each in the grammatically correct existing list.

- [ ] **Step 4: Expand performance lists**

Include mechanical instruments, political satire, public lectures, shadow theater, trained familiars, spiritualist acts, factory-worker songs, and ordinary fantasy performances.

- [ ] **Step 5: Expand after-party lists**

Add comic and actionable remains, damage, lost items, sleepers, and consequences. Keep each entry a single result without internal commas.

- [ ] **Step 6: Run the focused test and confirm GREEN**

Run:

```powershell
node --test tests\tavern-content.test.mjs
```

Expected: all tavern content assertions pass.

- [ ] **Step 7: Review checkpoint**

Confirm generated names retain Russian adjective/noun agreement under the existing templates.

---

### Task 5: Integrated Release Verification

**Files:**
- Modify: `module.json`
- Read: `packs/rebreya-npc-tables.db`
- Test: `tests/tavern-content.test.mjs`
- Test: `tests/npc-table-builder.test.mjs`
- Test: `tests/npc-generator-core.test.mjs`

**Interfaces:**
- Consumes the completed NPC and tavern expansion plans.
- Produces module release version `1.4.0`.

- [ ] **Step 1: Set the release version**

Change:

```json
"version": "1.4.0"
```

- [ ] **Step 2: Run only the relevant tests**

Run:

```powershell
node --test tests\npc-table-builder.test.mjs tests\npc-generator-core.test.mjs tests\tavern-content.test.mjs
```

Expected: all relevant tests pass with zero failures.

- [ ] **Step 3: Validate manifest and pack**

Run:

```powershell
node -e "JSON.parse(require('fs').readFileSync('module.json','utf8')); console.log('module.json valid')"
```

Then parse every non-empty line of `packs/rebreya-npc-tables.db` with `JSON.parse`.

Expected: manifest and pack parse successfully.

- [ ] **Step 4: Manual Foundry smoke check**

After fully restarting Foundry:

- Confirm module version `1.4.0`.
- Generate at least five NPCs and observe races beyond the original eight.
- Generate at least five city taverns and reroll meals, drinks, rumors, and events.
- Confirm locks, individual rerolls, custom RollTable drops, and Journal export still work.

- [ ] **Step 5: Release checkpoint**

Record final counts for races, name tables, NPC narrative tables, terrain food/drink lists, rumors, events, performances, and after-party lists.
