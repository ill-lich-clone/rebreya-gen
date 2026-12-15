# Rebreya-gen NPC Generator Design

## Goal

Rename the module from Tentaculus Tavern Generator to Rebreya-gen and add an NPC generator that uses module compendium RollTables visible in Foundry's Compendium Packs tab.

## Scope

- Change the technical module id to `rebreya-gen` and display title to `Rebreya-gen`.
- Update internal module constants, Foundry routes, scene controls, API naming, and macro usage to the new id/name.
- Keep a temporary `TentaculusTavernGenerator` global alias that points to the new API so old macros keep working.
- Create a module compendium pack for NPC RollTables, visible in the Foundry Libraries/Compendium tab.
- Extract NPC table values from `NPC-gen.txt` once during development; the runtime generator must not parse Roll20 import text.
- Reuse race, sex, age, and name generation data from the existing tavern generator.
- Add a native Foundry `ApplicationV2` NPC generator window with controls similar to the tavern generator.

## Data Model

The module will include a new RollTable pack:

- Pack id: `rebreya-npc-tables`
- Pack label: `Rebreya: NPC Tables`
- Document type: `RollTable`
- Path: `packs/rebreya-npc-tables`
- Ownership: world-visible, module-provided content

Initial RollTables:

- `Черта характера`
- `Черта внешности`
- `Секрет`
- `Цель`
- `Занятие`
- `Отношение к группе`
- `Текущие ставки`
- Race, sex, age, and name-related tables derived from the tavern generator where practical.

The generator can use these compendium RollTables through Foundry APIs. It may also keep small local helpers for tavern-style name generation if a name is better produced by combining first-name and surname lists rather than by one flat table.

## NPC Generator UI

The NPC generator will be a new `ApplicationV2` class. It will follow the tavern workflow:

- `Сгенерировать полностью`
- `Перегенерировать незакрепленное`
- Per-row reroll
- Per-row lock
- Optional row remove
- Export to Journal

Fields:

- Имя
- Раса
- Пол
- Возраст
- Занятие
- Черта характера
- Черта внешности
- Секрет
- Цель
- Отношение к группе
- Текущие ставки

The first implementation creates Journal entries only. It does not create Actor documents because the source data describes narrative NPC traits, not dnd5e statblocks.

## Scene Controls And API

The scene-control tab will be renamed to `Rebreya-gen` and include:

- Tavern generator
- NPC generator
- Encounter calculator
- Combat simulator

The public API will be exposed as `globalThis.RebreyaGen` with methods:

- `openTavernGenerator()`
- `openNpcGenerator()`
- `openEncounterCalculator()`
- `openEncounterSimulator()`

Compatibility aliases:

- `RebreyaGen.open()` opens the tavern generator for existing usage style.
- `globalThis.TentaculusTavernGenerator = RebreyaGen` for a transition period.

## Error Handling

- If the NPC RollTable pack is missing or not loaded, the NPC window shows a clear warning and disables generation.
- If a specific table is missing, that row shows an error state instead of breaking the whole generator.
- Journal export validates that at least one generated row has a value.
- All GM-only restrictions remain consistent with the existing tavern generator.

## Testing

Because the existing module has no test harness, add a small Node-based test setup for pure helpers:

- Roll20 import extraction script behavior, if kept as a development utility.
- Static generated table data shape.
- NPC generation helper behavior: lock handling, reroll selection, and missing-table handling.

Foundry UI behavior will be smoke-tested manually in Foundry after implementation.

## Non-Goals

- No Actor creation in the first pass.
- No runtime parsing of `NPC-gen.txt`.
- No migration of existing worlds or old compendium ids.
- No removal of the old compatibility global in this pass.
