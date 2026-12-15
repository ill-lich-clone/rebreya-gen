import { extractTableResultText } from "./table-result.mjs";
import {
  NPC_FIELD_DEFINITIONS,
  buildNpcJournalContent,
  getNameTableNames,
  rollNpcTableResult
} from "./npc/npc-generator-core.mjs";

const MODULE_ID = "rebreya-gen";
const LEGACY_MODULE_ID = "tentaculus-tavern-generator";
const APP_ID = `${MODULE_ID}-npc-generator`;
const NPC_PACK_NAME = "rebreya-npc-tables";
const NPC_FOLDER_NAME = "НПС";

let activeNpcApp = null;

class RebreyaNpcGeneratorApplication extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: [MODULE_ID, "rebreya-npc-generator"],
    tag: "section",
    window: {
      title: "Генератор НПС",
      icon: "fa-solid fa-user-pen",
      resizable: true
    },
    position: {
      width: 820,
      height: 680
    }
  };

  constructor(options = {}) {
    super(options);
    this.values = {};
    this.locked = new Set();
    this.errors = {};
    this.busy = false;
  }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "rg-npc";
    root.innerHTML = this.#render();
    root.addEventListener("click", event => this.#onClick(event));
    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onClose(options) {
    super._onClose(options);
    if (activeNpcApp === this) activeNpcApp = null;
  }

  #render() {
    const pack = getNpcPack();
    const disabled = this.busy || !pack;
    const warning = pack
      ? ""
      : `<p class="rg-npc-warning">Библиотека NPC-таблиц не найдена. Проверьте, что модуль Rebreya-gen включен и pack rebreya-npc-tables объявлен в module.json.</p>`;

    return `
      <div class="rg-npc__layout">
        <header class="rg-npc__toolbar">
          <div class="rg-npc__title">
            <strong>Генератор НПС</strong>
            <span>${escapeHtml(this.values.name || "ожидает генерации")}</span>
          </div>
          <div class="rg-npc__actions">
            <button type="button" class="ttg-button" data-action="generate-all" ${disabled ? "disabled" : ""}>
              <i class="fa-solid fa-wand-magic-sparkles"></i>
              <span>Сгенерировать полностью</span>
            </button>
            <button type="button" class="ttg-button ttg-button--secondary" data-action="reroll-unlocked" ${disabled ? "disabled" : ""}>
              <i class="fa-solid fa-arrows-rotate"></i>
              <span>Перегенерировать незакрепленное</span>
            </button>
            <button type="button" class="ttg-button ttg-button--ghost" data-action="export-journal" ${this.busy ? "disabled" : ""}>
              <i class="fa-solid fa-book"></i>
              <span>В журнал</span>
            </button>
          </div>
        </header>
        ${warning}
        <main class="rg-npc__sheet">
          ${NPC_FIELD_DEFINITIONS.map(field => this.#renderField(field)).join("")}
        </main>
      </div>
    `;
  }

  #renderField(field) {
    const value = this.values[field.key] || "";
    const error = this.errors[field.key] || "";
    const locked = this.locked.has(field.key);

    return `
      <article class="rg-npc-row ${locked ? "is-locked" : ""}" data-field="${escapeAttribute(field.key)}">
        <div class="rg-npc-row__label">
          <strong>${escapeHtml(field.label)}</strong>
          ${field.table ? `<small>${escapeHtml(field.table)}</small>` : "<small>из расовых таблиц имен</small>"}
        </div>
        <div class="rg-npc-row__value">
          ${value ? escapeHtml(value) : "<span>—</span>"}
          ${error ? `<em>${escapeHtml(error)}</em>` : ""}
        </div>
        <div class="rg-npc-row__tools">
          <button type="button" class="ttg-icon-button" data-action="reroll-field" data-field="${escapeAttribute(field.key)}" title="Обновить">
            <i class="fa-solid fa-arrows-rotate"></i>
          </button>
          <button type="button" class="ttg-icon-button ${locked ? "ttg-button--secondary" : "ttg-button--ghost"}" data-action="toggle-lock" data-field="${escapeAttribute(field.key)}" title="${locked ? "Открепить" : "Закрепить"}">
            <i class="fa-solid ${locked ? "fa-lock" : "fa-lock-open"}"></i>
          </button>
          <button type="button" class="ttg-icon-button ttg-icon-button--danger" data-action="clear-field" data-field="${escapeAttribute(field.key)}" title="Очистить">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </article>
    `;
  }

  async #onClick(event) {
    const button = event.target instanceof Element ? event.target.closest("[data-action]") : null;
    if (!button) return;

    event.preventDefault();
    const action = button.dataset.action;
    const field = button.dataset.field;

    if (action === "generate-all") {
      await this.#generate({ unlockedOnly: false });
      return;
    }

    if (action === "reroll-unlocked") {
      await this.#generate({ unlockedOnly: true });
      return;
    }

    if (action === "reroll-field" && field) {
      await this.#runBusy(async () => {
        await this.#rollField(field);
      });
      return;
    }

    if (action === "toggle-lock" && field) {
      if (this.locked.has(field)) this.locked.delete(field);
      else this.locked.add(field);
      this.#refresh();
      return;
    }

    if (action === "clear-field" && field) {
      delete this.values[field];
      delete this.errors[field];
      this.#refresh();
      return;
    }

    if (action === "export-journal") {
      await exportNpcToJournal({ values: this.values });
    }
  }

  async #generate({ unlockedOnly = true } = {}) {
    await this.#runBusy(async () => {
      const fields = NPC_FIELD_DEFINITIONS.filter(field => !unlockedOnly || !this.locked.has(field.key));
      const normalFields = fields.filter(field => field.kind !== "name");
      const nameField = fields.find(field => field.kind === "name");

      this.errors = {};
      for (const field of normalFields) await this.#rollField(field.key);
      if (nameField) await this.#rollField(nameField.key);
    });
  }

  async #runBusy(callback) {
    if (this.busy) return;

    this.busy = true;
    this.#refresh();
    try {
      await callback();
    }
    catch (error) {
      console.warn(`${MODULE_ID} | NPC generation failed.`, error);
      ui.notifications?.warn(error.message || "Не удалось сгенерировать НПС.");
    }
    finally {
      this.busy = false;
      this.#refresh();
    }
  }

  async #rollField(fieldKey) {
    const field = NPC_FIELD_DEFINITIONS.find(entry => entry.key === fieldKey);
    if (!field) return;

    try {
      if (field.kind === "name") {
        this.values.name = await this.#rollNpcName();
      }
      else {
        this.values[field.key] = await drawNpcTableText(field.table);
      }
      delete this.errors[field.key];
    }
    catch (error) {
      this.errors[field.key] = error.message || "Не удалось бросить таблицу.";
    }
  }

  async #rollNpcName() {
    if (!this.values.race) this.values.race = await drawNpcTableText("Раса");
    if (!this.values.sex) this.values.sex = await drawNpcTableText("Пол");

    const tableNames = getNameTableNames({
      race: this.values.race,
      sex: this.values.sex
    });
    const firstName = await drawNpcTableText(tableNames.first);
    const surname = await drawNpcTableText(tableNames.surname, { required: false });

    return [firstName, surname].filter(Boolean).join(" ");
  }

  #refresh() {
    this.render({ force: true });
  }
}

function canUseNpcGenerator() {
  return Boolean(game.user?.isGM);
}

function denyNpcAccess() {
  ui.notifications?.warn("Генератор НПС доступен только мастеру.");
  return null;
}

function openNpcGenerator() {
  if (!canUseNpcGenerator()) return denyNpcAccess();

  if (activeNpcApp?.rendered) {
    activeNpcApp.bringToFront();
    centerNpcWindow(activeNpcApp);
    return activeNpcApp;
  }

  activeNpcApp = new RebreyaNpcGeneratorApplication();
  activeNpcApp.render(true);
  requestAnimationFrame(() => centerNpcWindow(activeNpcApp));
  return activeNpcApp;
}

function centerNpcWindow(app) {
  if (!app?.setPosition) return;

  const horizontalMargin = 64;
  const verticalMargin = 96;
  const width = Math.min(820, Math.max(620, window.innerWidth - horizontalMargin));
  const height = Math.min(680, Math.max(560, window.innerHeight - verticalMargin));
  const left = Math.max(8, Math.round((window.innerWidth - width) / 2));
  const top = Math.max(8, Math.round((window.innerHeight - height) / 2));

  app.setPosition({ width, height, left, top });
}

function getNpcPack() {
  return game.packs?.get(`${MODULE_ID}.${NPC_PACK_NAME}`)
    ?? game.packs?.get(`${LEGACY_MODULE_ID}.${NPC_PACK_NAME}`)
    ?? null;
}

async function drawNpcTableText(tableName, { required = true } = {}) {
  const table = await getNpcTableDocument(tableName);
  if (!table) {
    if (required) throw new Error(`Таблица "${tableName}" не найдена в библиотеке NPC.`);
    return "";
  }

  const result = await rollNpcTableResult(table);
  const text = stripHtml(extractTableResultText(result)).trim();
  if (!text && required) throw new Error(`Таблица "${tableName}" вернула пустой результат.`);
  return text;
}

async function getNpcTableDocument(tableName) {
  const pack = getNpcPack();
  if (!pack) throw new Error("Библиотека Rebreya: NPC Tables не найдена.");

  const index = await pack.getIndex({ fields: ["name"] });
  const entry = collectionContents(index).find(entry => entry.name === tableName);
  if (!entry) return null;
  return pack.getDocument(entry._id ?? entry.id);
}

async function exportNpcToJournal({ values = {} } = {}) {
  if (!canUseNpcGenerator()) return { ok: false, error: "Генератор НПС доступен только мастеру." };

  const rows = NPC_FIELD_DEFINITIONS.filter(field => String(values[field.key] ?? "").trim());
  if (!rows.length) {
    ui.notifications?.warn("Сначала сгенерируйте хотя бы одно поле НПС.");
    return { ok: false, error: "Нет заполненных полей." };
  }

  const folder = await ensureNpcFolder();
  const name = sanitizeJournalName(values.name || "НПС");
  const journal = await JournalEntry.create({
    name,
    folder: folder.id,
    pages: [{
      name: "Описание",
      type: "text",
      title: { show: false },
      text: {
        format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
        content: buildNpcJournalContent({ title: name, values })
      }
    }]
  });

  journal.sheet?.render(true);
  ui.notifications?.info(`НПС сохранен в журнал "${journal.name}".`);
  return { ok: true, id: journal.id, uuid: journal.uuid, name: journal.name };
}

async function ensureNpcFolder() {
  const folder = game.folders.find(folder => folder.type === "JournalEntry" && folder.name === NPC_FOLDER_NAME);
  if (folder) return folder;

  return Folder.create({
    name: NPC_FOLDER_NAME,
    type: "JournalEntry",
    sorting: "a",
    color: "#6f4ca3"
  });
}

function sanitizeJournalName(value) {
  const text = stripHtml(String(value ?? ""))
    .replace(/[<>:"/\\|?*\u0000-\u001F]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return (text || "НПС").slice(0, 90);
}

function stripHtml(value) {
  const element = document.createElement("div");
  element.innerHTML = String(value ?? "");
  return element.textContent ?? "";
}

function collectionContents(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (collection instanceof Map) return [...collection.values()];
  if (typeof collection.values === "function") return [...collection.values()];
  return Object.values(collection);
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/"/gu, "&quot;");
}

export {
  RebreyaNpcGeneratorApplication,
  canUseNpcGenerator,
  exportNpcToJournal,
  openNpcGenerator
};
