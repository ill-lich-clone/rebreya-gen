# Rebreya-gen for Foundry VTT v13

This local module wraps the original Russian tavern generator from `Etignis/Tavern_Generator` and adds GM-only generators and encounter tools for Foundry VTT v13.

## Use

1. Restart Foundry after copying or renaming the module folder to `rebreya-gen`.
2. Enable **Rebreya-gen** in your world.
3. Use the **Rebreya-gen** scene-control tab in the left scene toolbar.

The module registers these GM-only tools:

- **Генератор таверн**
- **Генератор НПС**
- **Калькулятор сложности**
- **Быстрый энкаунтер**
- **Симулятор боя**

The old `TentaculusTavernGenerator` global remains as a compatibility alias, but new macros should use `RebreyaGen`.

```js
RebreyaGen.openTavernGenerator();
RebreyaGen.openNpcGenerator();
RebreyaGen.openEncounterCalculator();
RebreyaGen.openQuickEncounter();
RebreyaGen.openEncounterSimulator();
```

## NPC Generator

The NPC generator uses the module compendium **Rebreya: NPC Tables**. The pack is generated from `NPC-gen.txt` and tavern generator name/race/sex/age data, then shipped as RollTable documents under `packs/rebreya-npc-tables.db`.

It rolls:

- name, race, sex, age;
- occupation, personality trait, appearance trait;
- secret, goal, attitude to the group, current stakes.

Rows can be rerolled, locked, cleared, and exported to a Journal Entry. Journal export creates or reuses the **НПС** folder.

## Tavern Generator

The original generator interface runs inside a Foundry `ApplicationV2` window. The window opens with an empty tavern sheet: sections, refresh buttons, and locks are visible, but generated values stay blank until you generate the full tavern or reroll a specific row.

Every field row accepts a dropped Foundry RollTable. Dropping a table rolls it immediately, stores it as that field's temporary source, and the row refresh button will reroll that custom table while the current window stays open.

Use **В журнал** to save the current tavern state as a new Journal Entry. The module creates or reuses a folder named **Таверны** and exports only rows that currently have values.

## Encounter Calculator

The calculator supports dropping dnd5e actors, tokens, and Rebreya groups into party/enemy blocks, manual CR entries, ignored weak enemies, temporary exclusions, and a visible calculation chain.

The math follows the 5e encounter method: party XP thresholds by character level, monster XP by CR, monster-count multipliers, and party-size multiplier adjustment.

## Quick Encounters

The GM drops a dnd5e group and one or more enemies into the two-column window, then enters the encounter difficulty manually. Players post Item or Activity links in ordinary Foundry chat. The active owner GM reviews each submission with the check, cross, and edit icons, then spends the response budget on imported enemy actions with fixed costs of 4, 10, 15, or 20.

A quick encounter has two rounds and its active state survives closing the window or reloading the world. Only the active owner GM can mutate the session; another GM receives read-only access and can take over only after the owner becomes inactive.

## Combat Simulator MVP

The simulator runs Monte Carlo combat on temporary JS objects only. It does not change actor HP, does not create Combat documents, and does not post rolls to chat.

Current MVP supports actor/token import, manual combatants, configurable iteration counts, chunked execution with cancel/partial results, lightweight dice formulas, basic attack/save/heal actions, crits, recharge, resistances, optional death saves, and summary danger stats.

The source tavern content is licensed as CC BY-NC-SA 3.0 by the original project.
