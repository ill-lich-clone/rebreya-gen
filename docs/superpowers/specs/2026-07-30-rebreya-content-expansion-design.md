# Rebreya Content Expansion Design

## Goal

Substantially expand the Russian-language NPC and tavern content in `rebreya-gen` while preserving the current intentionally chaotic random-combination workflow.

The expansion must:

- add more names, occupations, goals, traits, secrets, attitudes, and stakes for NPCs;
- add eight playable races with complete name coverage;
- add much more tavern content for every terrain;
- mix Victorian and gaslamp-fantasy material directly into city and global tavern lists;
- preserve the current UI, locks, rerolls, custom RollTable overrides, and Journal export.

## Chosen Approach

Extend the existing source lists directly instead of introducing profiles, tags, style selectors, or a new runtime data layer.

This deliberately permits surprising and comic combinations. Victorian details are not a separate mode. They may combine with ordinary fantasy races, magic, food, rumors, performances, and incidents.

## NPC Scope

### Existing races

Retain and expand:

- Human
- Elf
- Dwarf
- Dragonborn
- Tiefling
- Halfling
- Orc
- Gnome

The smallest existing name pools, especially Dragonborn, Halfling, Orc, and Gnome, receive the largest additions.

### New races

Add:

- Aasimar
- Genasi
- Goliath
- Goblin
- Hobgoblin
- Kenku
- Lizardfolk
- Tabaxi

Each new race receives:

- at least 50 masculine first names;
- at least 50 feminine first names;
- at least 30 masculine surnames or second-name components;
- at least 30 feminine surnames or second-name components.

Kenku and Tabaxi may use descriptive phrase-like names, but they must still fit the generator's first-name plus surname composition.

### Narrative table targets

- Occupations: at least 150 entries.
- Goals: at least 150 entries.
- Personality traits: at least 140 entries.
- Appearance traits: at least 140 entries.
- Secrets: at least 140 entries.
- Attitudes to the party: at least 30 entries.
- Current stakes: at least 80 entries.

New entries should cover ordinary work, civic institutions, transport, industry, occult services, entertainment, crime, scholarship, religion, wilderness, and magical trades.

Obvious accidental duplicates and spelling errors may be corrected. Strange, dramatic, and humorous content remains in scope.

## Tavern Scope

The current fields and DOM structure remain unchanged.

Expand:

- tavern-name components;
- terrain-specific meals and drinks for all 13 terrains;
- atmosphere;
- rumors and overheard conversation topics;
- incidents and events;
- proprietor skills, weaknesses, dislikes, and secrets;
- performances, subjects, and styles;
- all five after-party consequence lists.

Every terrain-specific meal and drink list should contain at least eight results rather than one or two.

Global tavern lists should approximately double where practical:

- rumors/topics: at least 90;
- events: at least 80;
- atmosphere: at least 50;
- proprietor detail lists: at least 20 each;
- performance lists: at least 25 each;
- after-party lists: at least 15 each.

## Victorian And Gaslamp Content

Victorian content is mixed directly into the normal generator.

City food and drink lists receive dishes, cocktails, tea service, preserved foods, pies, eel dishes, coffee, absinthe-like drinks, and industrial-fantasy concoctions.

Global lists receive compatible but freely mixable details involving:

- gas lighting;
- brick townhouses and lodging houses;
- railways and tram conductors;
- telegraphy and newspapers;
- factories and guild workshops;
- clerks, inspectors, constables, engineers, and undertakers;
- scientific societies and public lectures;
- séances, licensed mediums, occult clubs, and spiritualist frauds;
- municipal politics, patents, insurance, and industrial accidents.

No selector, weighting system, or compatibility filter is added. Existing uniform random selection remains.

## Source And Build Changes

Primary source files:

- `site/js/tavern.js` for races, names, and tavern content;
- `NPC-gen.txt` for narrative NPC RollTable entries;
- `scripts/npc/npc-table-builder.mjs` for the race-to-name-source mapping;
- `packs/rebreya-npc-tables.db` as generated output;
- `module.json` for the release version.

The positional race mapping must be extended in matching order. Existing race indices must not change.

The generated NPC pack remains a static module compendium. Runtime parsing of `NPC-gen.txt` is not introduced.

## Compatibility

The implementation must preserve:

- existing race labels and table names;
- `rebreya-gen.rebreya-npc-tables`;
- all current NPC field keys;
- all current tavern field keys and checkbox IDs;
- custom Foundry RollTable drag-and-drop behavior;
- Journal export DOM expectations;
- current direct random-selection behavior used by the NPC generator.

No existing field is renamed or removed.

## Error Handling

- The pack builder must omit no race that appears in the race table.
- Every race must have masculine and feminine first-name tables.
- Missing surname tables remain technically optional at runtime, but the shipped data must provide them for every race.
- Empty content entries are filtered during pack generation.
- Generated RollTable IDs remain stable and unique.

## Verification

Keep verification focused:

- one content-integrity test covering all 16 races and their four name tables;
- assertions for minimum narrative table sizes;
- assertions that generated RollTables contain non-empty results and valid ranges;
- rebuild the NPC compendium;
- parse the rebuilt JSONL pack;
- one manual Foundry smoke check for NPC generation and tavern generation.

A full statistical or editorial test suite is not required.

## Non-Goals

- No tavern style selector.
- No coherence tags or compatibility engine.
- No native Foundry rewrite of the iframe tavern generator.
- No new tavern UI fields.
- No Actor creation.
- No attempt to eliminate humorous or tonally inconsistent combinations.
