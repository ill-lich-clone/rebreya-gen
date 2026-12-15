import assert from "node:assert/strict";
import { test } from "node:test";

import {
  NPC_FIELD_DEFINITIONS,
  buildNpcJournalContent,
  getNameTableNames,
  rollNpcTableResult
} from "../scripts/npc/npc-generator-core.mjs";

test("NPC_FIELD_DEFINITIONS contains the expected generator rows", () => {
  const keys = NPC_FIELD_DEFINITIONS.map(field => field.key);

  assert.deepEqual(keys, [
    "name",
    "race",
    "sex",
    "age",
    "occupation",
    "personality",
    "appearance",
    "secret",
    "goal",
    "attitude",
    "stakes"
  ]);
});

test("rollNpcTableResult selects directly from table results", async () => {
  const expected = { text: "Elf" };
  let rollCalls = 0;
  let drawCalls = 0;
  const table = {
    results: [{ text: "Human" }, expected, { text: "Dwarf" }],
    async roll() {
      rollCalls += 1;
      return { results: [] };
    },
    async draw() {
      drawCalls += 1;
      return { results: [] };
    }
  };

  const result = await rollNpcTableResult(table, () => 0.5);

  assert.equal(result, expected);
  assert.equal(rollCalls, 0);
  assert.equal(drawCalls, 0);
});

test("getNameTableNames resolves gendered first-name and surname tables", () => {
  assert.deepEqual(getNameTableNames({ race: "Человек", sex: "Мужчина" }), {
    first: "Имена: Человек (мужские)",
    surname: "Фамилии: Человек (мужские)"
  });
  assert.deepEqual(getNameTableNames({ race: "Эльф", sex: "Женщина" }), {
    first: "Имена: Эльф (женские)",
    surname: "Фамилии: Эльф (женские)"
  });
});

test("buildNpcJournalContent renders escaped generated rows", () => {
  const html = buildNpcJournalContent({
    title: "Ада <Тень>",
    values: {
      name: "Ада <Тень>",
      race: "Человек",
      secret: "Знает <тайну>"
    }
  });

  assert.match(html, /Ада &lt;Тень&gt;/u);
  assert.match(html, /Знает &lt;тайну&gt;/u);
  assert.doesNotMatch(html, /<тайну>/u);
});
