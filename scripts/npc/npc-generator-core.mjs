const NPC_FIELD_DEFINITIONS = Object.freeze([
  { key: "name", label: "Имя", kind: "name" },
  { key: "race", label: "Раса", table: "Раса" },
  { key: "sex", label: "Пол", table: "Пол" },
  { key: "age", label: "Возраст", table: "Возраст" },
  { key: "occupation", label: "Занятие", table: "Занятие" },
  { key: "personality", label: "Черта характера", table: "Черта характера" },
  { key: "appearance", label: "Черта внешности", table: "Черта внешности" },
  { key: "secret", label: "Секрет", table: "Секрет" },
  { key: "goal", label: "Цель", table: "Цель" },
  { key: "attitude", label: "Отношение к группе", table: "Отношение к группе" },
  { key: "stakes", label: "Текущие ставки", table: "Текущие ставки" }
]);

function getNameTableNames({ race = "", sex = "" } = {}) {
  const normalizedRace = String(race ?? "").trim();
  const gender = String(sex ?? "").trim().toLowerCase() === "женщина" ? "женские" : "мужские";

  return {
    first: `Имена: ${normalizedRace} (${gender})`,
    surname: `Фамилии: ${normalizedRace} (${gender})`
  };
}

async function rollNpcTableResult(table, random = Math.random) {
  const collection = table?.results?.contents ?? table?.results ?? [];
  const results = Array.from(collection)
    .filter(result => table?.replacement || !result?.drawn);
  if (!results.length) return null;

  const randomValue = Number(random());
  const unit = Number.isFinite(randomValue)
    ? Math.min(Math.max(randomValue, 0), 1 - Number.EPSILON)
    : 0;
  return results[Math.floor(unit * results.length)] ?? null;
}

function buildNpcJournalContent({ title = "НПС", values = {} } = {}) {
  const rows = NPC_FIELD_DEFINITIONS
    .map(field => ({
      label: field.label,
      value: String(values[field.key] ?? "").trim()
    }))
    .filter(row => row.value)
    .map(row => `<dt>${escapeHtml(row.label)}</dt><dd>${escapeHtml(row.value)}</dd>`)
    .join("");

  return `<article class="rebreya-gen-npc-journal"><h1>${escapeHtml(title || "НПС")}</h1><dl>${rows}</dl></article>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/gu, "&amp;")
    .replace(/</gu, "&lt;")
    .replace(/>/gu, "&gt;")
    .replace(/"/gu, "&quot;")
    .replace(/'/gu, "&#39;");
}

export {
  NPC_FIELD_DEFINITIONS,
  buildNpcJournalContent,
  getNameTableNames,
  rollNpcTableResult
};
