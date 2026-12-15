import { getMainApi } from "./purchase/purchase-panel-integration.mjs";
import {
  CR_LABELS,
  calculateEncounterDifficulty,
  clampInteger,
  getCrXp,
  normalizeCr
} from "./encounter-math.mjs";
import { openEncounterSimulator } from "./encounter-simulator-app.mjs";

const MODULE_ID = "rebreya-gen";
const APP_ID = `${MODULE_ID}-encounter-calculator`;

let activeEncounterApp = null;

class RebreyaEncounterCalculatorApplication extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: APP_ID,
    classes: [MODULE_ID, "rebreya-encounter-calculator"],
    tag: "section",
    window: {
      title: "Калькулятор сложности",
      icon: "fa-solid fa-scale-balanced",
      resizable: true
    },
    position: {
      width: 1040,
      height: 760
    }
  };

  constructor(options = {}) {
    super(options);
    this.party = [];
    this.monsters = [];
    this.partyLevel = 1;
    this.partyCount = 4;
    this.enemyNameQuery = "";
    this.enemyCr = "1";
    this.enemyCount = 1;
  }

  async _renderHTML() {
    const root = document.createElement("div");
    root.className = "ttg-encounter";
    root.innerHTML = this.#render();

    root.addEventListener("click", event => this.#onClick(event));
    root.addEventListener("input", event => this.#onInput(event));
    root.addEventListener("change", event => this.#onInput(event));
    root.addEventListener("dragover", event => this.#onDragOver(event));
    root.addEventListener("dragleave", event => this.#onDragLeave(event));
    root.addEventListener("drop", event => this.#onDrop(event));

    return root;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(result);
  }

  _onClose(options) {
    super._onClose(options);
    if (activeEncounterApp === this) activeEncounterApp = null;
  }

  #render() {
    const summary = calculateEncounterDifficulty({
      party: this.party,
      monsters: this.monsters
    });

    return `
      <div class="ttg-encounter__layout">
        <header class="ttg-encounter__toolbar">
          <div class="ttg-encounter__title">
            <strong>Калькулятор сложности</strong>
            <span>${escapeHtml(summary.difficulty)}</span>
          </div>
          <div class="ttg-encounter__actions">
            <button type="button" class="ttg-button ttg-button--secondary" data-action="load-active-group">
              <i class="fa-solid fa-users-viewfinder"></i>
              <span>Активная группа Rebreya</span>
            </button>
            <button type="button" class="ttg-button ttg-button--secondary" data-action="simulate-battle">
              <i class="fa-solid fa-dice-d20"></i>
              <span>Симулировать бой</span>
            </button>
            <button type="button" class="ttg-button ttg-button--ghost" data-action="reset">
              <i class="fa-solid fa-rotate-left"></i>
              <span>Сброс</span>
            </button>
          </div>
        </header>

        <section class="ttg-encounter__summary">
          ${this.#renderSummaryTile("Порог легко", summary.thresholds[0])}
          ${this.#renderSummaryTile("Порог средне", summary.thresholds[1])}
          ${this.#renderSummaryTile("Порог сложно", summary.thresholds[2])}
          ${this.#renderSummaryTile("Порог смертельно", summary.thresholds[3])}
          ${this.#renderSummaryTile("Опыт за бой", summary.rewardXp)}
          ${this.#renderSummaryTile("Множитель", `x${formatMultiplier(summary.multiplier)}`)}
          ${this.#renderSummaryTile("Сложность XP", summary.adjustedXp)}
          ${this.#renderSummaryTile("XP каждому", summary.rewardPerCharacter)}
        </section>

        <main class="ttg-encounter__columns">
          <section class="ttg-encounter-panel" data-drop-target="party">
            <header class="ttg-encounter-panel__header">
              <div>
                <h3>Персонажи игроков</h3>
                <span>${summary.partySize} уч.</span>
              </div>
            </header>
            <div class="ttg-drop-zone">
              <i class="fa-solid fa-users"></i>
              <span>Перетащите токен группы или персонажа</span>
            </div>
            <div class="ttg-inline-form">
              <label>
                <span>Уровень</span>
                <select data-control="party-level">
                  ${renderLevelOptions(this.partyLevel)}
                </select>
              </label>
              <label>
                <span>Кол-во</span>
                <input type="number" min="1" max="99" step="1" value="${escapeAttribute(this.partyCount)}" data-control="party-count">
              </label>
              <button type="button" class="ttg-icon-button" data-action="add-party-row" title="Добавить строку">
                <i class="fa-solid fa-plus"></i>
              </button>
            </div>
            ${this.#renderPartyRows()}
          </section>

          <section class="ttg-encounter-panel" data-drop-target="monster">
            <header class="ttg-encounter-panel__header">
              <div>
                <h3>Противники</h3>
                <span>${summary.totalMonsterCount} шт.</span>
              </div>
            </header>
            <div class="ttg-drop-zone">
              <i class="fa-solid fa-skull-crossbones"></i>
              <span>Перетащите NPC или токен противника</span>
            </div>
            <div class="ttg-inline-form ttg-inline-form--enemy">
              <label class="ttg-inline-form__grow">
                <span>Имя</span>
                <input type="text" value="${escapeAttribute(this.enemyNameQuery)}" list="${APP_ID}-actors" data-control="enemy-name" placeholder="Имя актора или вручную">
              </label>
              <datalist id="${APP_ID}-actors">
                ${renderNpcDatalist()}
              </datalist>
              <label>
                <span>ПО</span>
                <select data-control="enemy-cr">
                  ${renderCrOptions(this.enemyCr)}
                </select>
              </label>
              <label>
                <span>Кол-во</span>
                <input type="number" min="1" max="99" step="1" value="${escapeAttribute(this.enemyCount)}" data-control="enemy-count">
              </label>
              <button type="button" class="ttg-icon-button" data-action="add-enemy-row" title="Добавить противника">
                <i class="fa-solid fa-plus"></i>
              </button>
            </div>
            ${this.#renderMonsterRows()}
          </section>
        </main>

        ${this.#renderCalculationNotes(summary)}
      </div>
    `;
  }

  #renderSummaryTile(label, value) {
    return `
      <article class="ttg-summary-tile">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(formatNumber(value))}</strong>
      </article>
    `;
  }

  #renderCalculationNotes(summary) {
    const thresholdLabel = summary.thresholds.map(value => formatNumber(value)).join(" / ");
    const rewardFormula = renderMonsterRewardFormula(this.monsters);
    const difficultyFormula = summary.difficultyXp === summary.rewardXp
      ? formatNumber(summary.rewardXp)
      : formatNumber(summary.difficultyXp);
    const ignoredNote = summary.difficultyXp === summary.rewardXp
      ? ""
      : `; для множителя считается ${formatNumber(summary.difficultyXp)} XP`;
    const deadlyDouble = summary.thresholds[3] * 2;
    const difficultyReason = getDifficultyReason(summary);

    return `
      <section class="ttg-calculation">
        <header class="ttg-calculation__header">
          <i class="fa-solid fa-calculator"></i>
          <strong>Как считается</strong>
        </header>
        <div class="ttg-calculation__grid">
          <article>
            <span>Пороги отряда</span>
            <strong>${escapeHtml(thresholdLabel)}</strong>
            <p>Складываются пороги всех персонажей: легко / средне / сложно / смертельно.</p>
          </article>
          <article>
            <span>Опыт за бой</span>
            <strong>${escapeHtml(rewardFormula)} = ${escapeHtml(formatNumber(summary.rewardXp))}</strong>
            <p>Это XP награды без множителя${escapeHtml(ignoredNote)}.</p>
          </article>
          <article>
            <span>Множитель</span>
            <strong>${escapeHtml(summary.multiplierMonsterCount)} учит. противн. / ${escapeHtml(summary.partySize)} гер. => x${escapeHtml(formatMultiplier(summary.multiplier))}</strong>
            <p>Берётся по числу учитываемых врагов и корректируется размером группы.</p>
          </article>
          <article>
            <span>Сложность</span>
            <strong>${escapeHtml(difficultyFormula)} x ${escapeHtml(formatMultiplier(summary.multiplier))} = ${escapeHtml(formatNumber(summary.adjustedXp))}</strong>
            <p>${escapeHtml(difficultyReason)}</p>
          </article>
          <article>
            <span>XP каждому</span>
            <strong>${escapeHtml(formatNumber(summary.rewardXp))} / ${escapeHtml(summary.partySize || 1)} = ${escapeHtml(formatNumber(summary.rewardPerCharacter))}</strong>
            <p>Делится именно XP награды, а не XP сложности.</p>
          </article>
          <article>
            <span>Двойной смертельный</span>
            <strong>${escapeHtml(formatNumber(deadlyDouble))}</strong>
            <p>Если XP сложности выше этого числа, итог помечается как смертельно+.</p>
          </article>
        </div>
      </section>
    `;
  }

  #renderPartyRows() {
    if (!this.party.length) {
      return `<p class="ttg-empty-row">Отряд пуст.</p>`;
    }

    const rows = this.party.map(row => `
      <tr class="${row.excluded ? "is-excluded" : ""}">
        <td class="ttg-name-cell">
          <div class="ttg-identity-cell">
            <img class="ttg-creature-thumb" src="${escapeAttribute(row.img || "icons/svg/mystery-man.svg")}" alt="">
            <span>${escapeHtml(row.name || "Персонажи")}</span>
          </div>
        </td>
        <td>
          <select data-party-field="level" data-row-id="${escapeAttribute(row.id)}">
            ${renderLevelOptions(row.level)}
          </select>
        </td>
        <td>
          <input type="number" min="1" max="99" step="1" value="${escapeAttribute(row.count)}" data-party-field="count" data-row-id="${escapeAttribute(row.id)}">
        </td>
        <td class="ttg-action-cell">
          <button type="button" class="ttg-icon-button ttg-icon-button--muted" data-action="toggle-party-row" data-row-id="${escapeAttribute(row.id)}" title="${row.excluded ? "Вернуть в расчёт" : "Исключить из расчёта"}">
            <i class="fa-solid ${row.excluded ? "fa-eye" : "fa-eye-slash"}"></i>
          </button>
        </td>
        <td class="ttg-action-cell">
          <button type="button" class="ttg-icon-button ttg-icon-button--danger" data-action="remove-party-row" data-row-id="${escapeAttribute(row.id)}" title="Убрать строку">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `).join("");

    return `
      <div class="ttg-table-wrap">
        <table class="ttg-encounter-table">
          <thead>
            <tr>
              <th>Имя</th>
              <th>Ур.</th>
              <th>Кол.</th>
              <th class="ttg-action-col"></th>
              <th class="ttg-action-col"></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  #renderMonsterRows() {
    if (!this.monsters.length) {
      return `<p class="ttg-empty-row">Противников нет.</p>`;
    }

    const rows = this.monsters.map(row => `
      <tr class="${row.ignored ? "is-ignored" : ""} ${row.excluded ? "is-excluded" : ""}">
        <td class="ttg-name-cell">
          <div class="ttg-identity-cell">
            <img class="ttg-creature-thumb" src="${escapeAttribute(row.img || "icons/svg/mystery-man.svg")}" alt="">
            <input type="text" value="${escapeAttribute(row.name || "Противник")}" data-monster-field="name" data-row-id="${escapeAttribute(row.id)}">
          </div>
        </td>
        <td>
          <select data-monster-field="cr" data-row-id="${escapeAttribute(row.id)}">
            ${renderCrOptions(row.cr)}
          </select>
        </td>
        <td>${escapeHtml(formatNumber(row.xp))}</td>
        <td>
          <input type="number" min="1" max="99" step="1" value="${escapeAttribute(row.count)}" data-monster-field="count" data-row-id="${escapeAttribute(row.id)}">
        </td>
        <td>
          <label class="ttg-check" title="Не учитывать в множителе сложности">
            <input type="checkbox" ${row.ignored ? "checked" : ""} ${row.excluded ? "disabled" : ""} data-monster-field="ignored" data-row-id="${escapeAttribute(row.id)}">
            <i class="fa-solid fa-eye-slash"></i>
          </label>
        </td>
        <td class="ttg-action-cell">
          <button type="button" class="ttg-icon-button ttg-icon-button--muted" data-action="toggle-monster-row" data-row-id="${escapeAttribute(row.id)}" title="${row.excluded ? "Вернуть в расчёт" : "Исключить из расчёта"}">
            <i class="fa-solid ${row.excluded ? "fa-eye" : "fa-eye-slash"}"></i>
          </button>
        </td>
        <td class="ttg-action-cell">
          <button type="button" class="ttg-icon-button ttg-icon-button--danger" data-action="remove-monster-row" data-row-id="${escapeAttribute(row.id)}" title="Убрать противника">
            <i class="fa-solid fa-trash"></i>
          </button>
        </td>
      </tr>
    `).join("");

    return `
      <div class="ttg-table-wrap">
        <table class="ttg-encounter-table ttg-encounter-table--monsters">
          <thead>
            <tr>
              <th>Имя</th>
              <th>ПО</th>
              <th>XP</th>
              <th>Кол.</th>
              <th class="ttg-action-col"></th>
              <th class="ttg-action-col"></th>
              <th class="ttg-action-col"></th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  async #onClick(event) {
    const button = closest(event.target, "[data-action]");
    if (!button) return;

    const action = button.dataset.action;
    if (!action) return;
    event.preventDefault();

    if (action === "add-party-row") {
      this.#addPartyRow({
        name: `Персонажи ${this.partyLevel} ур.`,
        level: this.partyLevel,
        count: this.partyCount
      });
      this.#refresh();
      return;
    }

    if (action === "add-enemy-row") {
      await this.#addEnemyFromControls();
      return;
    }

    if (action === "remove-party-row") {
      this.party = this.party.filter(row => row.id !== button.dataset.rowId);
      this.#refresh();
      return;
    }

    if (action === "toggle-party-row") {
      this.#togglePartyRow(button.dataset.rowId);
      this.#refresh();
      return;
    }

    if (action === "remove-monster-row") {
      this.monsters = this.monsters.filter(row => row.id !== button.dataset.rowId);
      this.#refresh();
      return;
    }

    if (action === "toggle-monster-row") {
      this.#toggleMonsterRow(button.dataset.rowId);
      this.#refresh();
      return;
    }

    if (action === "load-active-group") {
      await this.#loadActiveRebreyaGroup();
      return;
    }

    if (action === "simulate-battle") {
      await openEncounterSimulator({
        party: this.party,
        monsters: this.monsters
      });
      return;
    }

    if (action === "reset") {
      this.party = [];
      this.monsters = [];
      this.#refresh();
    }
  }

  #onInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement)) return;

    if (target.dataset.control) {
      this.#updateControlValue(target);
      return;
    }

    if (target.dataset.partyField) {
      this.#updatePartyRow(target, event.type);
      return;
    }

    if (target.dataset.monsterField) {
      this.#updateMonsterRow(target, event.type);
    }
  }

  #updateControlValue(target) {
    const control = target.dataset.control;
    if (control === "party-level") this.partyLevel = clampInteger(target.value, 1, 20, 1);
    if (control === "party-count") this.partyCount = clampInteger(target.value, 1, 99, 1);
    if (control === "enemy-name") this.enemyNameQuery = String(target.value ?? "");
    if (control === "enemy-cr") this.enemyCr = normalizeCr(target.value, "1");
    if (control === "enemy-count") this.enemyCount = clampInteger(target.value, 1, 99, 1);
  }

  #updatePartyRow(target, eventType = "input") {
    const row = this.party.find(entry => entry.id === target.dataset.rowId);
    if (!row) return;

    if (target.dataset.partyField === "level") row.level = clampInteger(target.value, 1, 20, 1);
    if (target.dataset.partyField === "count") {
      if (String(target.value ?? "").trim() === "") {
        if (eventType === "change") {
          row.count = 1;
          this.#refresh();
        }
        return;
      }
      row.count = clampInteger(target.value, 1, 99, 1);
      if (eventType === "input") return;
    }
    this.#refresh();
  }

  #updateMonsterRow(target, eventType = "input") {
    const row = this.monsters.find(entry => entry.id === target.dataset.rowId);
    if (!row) return;

    if (target.dataset.monsterField === "name") {
      row.name = String(target.value ?? "").trim();
      return;
    }
    if (target.dataset.monsterField === "cr") {
      row.cr = normalizeCr(target.value, "0");
      row.xp = getCrXp(row.cr);
    }
    if (target.dataset.monsterField === "count") {
      if (String(target.value ?? "").trim() === "") {
        if (eventType === "change") {
          row.count = 1;
          this.#refresh();
        }
        return;
      }
      row.count = clampInteger(target.value, 1, 99, 1);
      if (eventType === "input") return;
    }
    if (target.dataset.monsterField === "ignored") row.ignored = target.checked === true;
    this.#refresh();
  }

  #onDragOver(event) {
    const dropTarget = closest(event.target, "[data-drop-target]");
    if (!dropTarget) return;

    event.preventDefault();
    dropTarget.classList.add("is-dragover");
  }

  #onDragLeave(event) {
    const dropTarget = closest(event.target, "[data-drop-target]");
    if (!dropTarget) return;

    const relatedTarget = event.relatedTarget;
    if (relatedTarget instanceof Node && dropTarget.contains(relatedTarget)) return;
    dropTarget.classList.remove("is-dragover");
  }

  async #onDrop(event) {
    const dropTarget = closest(event.target, "[data-drop-target]");
    if (!dropTarget) return;

    event.preventDefault();
    dropTarget.classList.remove("is-dragover");

    const dropData = readDropData(event);
    if (!dropData) {
      ui.notifications?.warn("Не удалось прочитать перетаскиваемый объект.");
      return;
    }

    const targetType = dropTarget.dataset.dropTarget;
    if (targetType === "party") {
      await this.#handlePartyDrop(dropData);
      return;
    }

    if (targetType === "monster") {
      await this.#handleMonsterDrop(dropData);
    }
  }

  async #handlePartyDrop(dropData) {
    const document = await resolveDroppedDocument(dropData);
    const actor = getActorFromDocument(document);

    if (!actor) {
      ui.notifications?.warn("Перетащенный объект не связан с актором.");
      return;
    }

    if (actor.type === "group") {
      const members = await getGroupMemberActors(actor);
      if (!members.length) {
        ui.notifications?.warn("В группе не найдены участники.");
        return;
      }

      for (const member of members) this.#addPartyActor(member);
      ui.notifications?.info(`Добавлена группа: ${actor.name}.`);
      this.#refresh();
      return;
    }

    if (actor.type === "character") {
      this.#addPartyActor(actor);
      this.#refresh();
      return;
    }

    ui.notifications?.warn("В отряд можно перетащить персонажа или группу dnd5e.");
  }

  async #handleMonsterDrop(dropData) {
    const document = await resolveDroppedDocument(dropData);
    const actor = getActorFromDocument(document);

    if (!actor) {
      ui.notifications?.warn("Перетащенный объект не связан с актором.");
      return;
    }

    if (actor.type === "group") {
      const members = (await getGroupMemberActors(actor)).filter(member => member?.type === "npc");
      if (!members.length) {
        ui.notifications?.warn("В группе нет NPC для добавления в противники.");
        return;
      }

      for (const member of members) this.#addMonsterActor(member);
      this.#refresh();
      return;
    }

    if (actor.type === "encounter") await this.#addEncounter(actor);
    else this.#addMonsterActor(actor);
    this.#refresh();
  }

  async #addEnemyFromControls() {
    const query = this.enemyNameQuery.trim();
    const actor = query ? findActorByName(query, { preferNpc: true }) : null;

    if (actor) {
      if (actor.type === "encounter") await this.#addEncounter(actor, this.enemyCount);
      else this.#addMonsterActor(actor, this.enemyCount);
    }
    else {
      this.#addMonsterRow({
        name: query || `Противник ПО ${this.enemyCr}`,
        cr: this.enemyCr,
        xp: getCrXp(this.enemyCr),
        count: this.enemyCount
      });
    }

    this.#refresh();
  }

  async #loadActiveRebreyaGroup() {
    try {
      const context = await Promise.resolve(getMainApi()?.getGroupContext?.());
      const members = Array.isArray(context?.members) ? context.members : [];
      if (!members.length) {
        ui.notifications?.warn("Активная группа Rebreya пуста или не выбрана.");
        return;
      }

      for (const actor of members) this.#addPartyActor(actor);
      ui.notifications?.info(`Добавлена активная группа Rebreya: ${context.groupActor?.name ?? "группа"}.`);
      this.#refresh();
    }
    catch (error) {
      console.warn(`${MODULE_ID} | Failed to load active Rebreya group.`, error);
      ui.notifications?.warn(error?.message || "Активная группа Rebreya недоступна.");
    }
  }

  #addPartyActor(actor) {
    const actorUuid = actor.uuid ?? "";
    const existing = actorUuid ? this.party.find(row => row.actorUuid === actorUuid) : null;
    if (existing) return;

    this.#addPartyRow({
      name: actor.name ?? "Персонаж",
      level: getActorLevel(actor),
      count: 1,
      img: actor.img || "icons/svg/mystery-man.svg",
      actorUuid
    });
  }

  #addPartyRow(row) {
    this.party.push({
      id: createRowId("party"),
      name: String(row.name ?? "Персонажи").trim() || "Персонажи",
      level: clampInteger(row.level, 1, 20, 1),
      count: clampInteger(row.count, 1, 99, 1),
      img: row.img || "icons/svg/mystery-man.svg",
      excluded: row.excluded === true,
      actorUuid: row.actorUuid ?? ""
    });
  }

  #togglePartyRow(rowId) {
    const row = this.party.find(entry => entry.id === rowId);
    if (row) row.excluded = row.excluded !== true;
  }

  async #addEncounter(actor, count = 1) {
    const { system } = actor;
    const raw = collectionContents(system.members);
    const bulk = typeof system.getMembers === "function";
    let members;
    try {
      members = bulk ? collectionContents(await system.getMembers()) : raw;
    }
    catch {
      ui.notifications?.warn("Состав встречи недоступен.");
      return;
    }

    let missing = Math.max(0, raw.length - members.length);
    let unrolled = 0;
    let total = 0;
    const rows = new Map();
    for (const member of members) {
      const value = member?.quantity?.value;
      if (value === 0) continue;
      if (!Number.isSafeInteger(value) || value < 0) {
        unrolled++;
        continue;
      }
      let npc = member.actor;
      if (!bulk && !npc && member.uuid) {
        try { npc = getActorFromDocument(await resolveDroppedDocument({ uuid: member.uuid })); }
        catch { /* Report unavailable references together below. */ }
      }
      if (npc?.type !== "npc" || !npc.uuid) {
        missing++;
        continue;
      }
      total += value * count;
      if (total > 99 * 99) {
        ui.notifications?.warn("Слишком большая встреча. За один раз можно добавить до 9801 существа.");
        return;
      }
      const row = rows.get(npc.uuid) ?? { npc, quantity: 0 };
      row.quantity += value * count;
      rows.set(npc.uuid, row);
    }
    if (missing) ui.notifications?.warn(`Недоступных участников встречи пропущено — ${missing}.`);
    if (unrolled) ui.notifications?.warn(`Пропущено строк с неопределённым количеством — ${unrolled}. Задайте количество во встрече.`);
    if (!total && !missing && !unrolled) ui.notifications?.warn("Во встрече нет NPC для добавления.");
    for (const { npc, quantity } of rows.values()) this.#addMonsterActor(npc, quantity);
  }

  #addMonsterActor(actor, count = 1) {
    const actorUuid = actor.uuid ?? "";
    const cr = getActorCr(actor);
    const xp = getActorXp(actor, cr);
    const existing = actorUuid ? this.monsters.find(row => row.actorUuid === actorUuid && row.cr === cr && !row.excluded && !row.ignored && row.count < 99) : null;

    if (existing) {
      const added = Math.min(99 - existing.count, count);
      existing.count += added;
      count -= added;
    }
    for (; count > 0; count -= 99) {
      this.#addMonsterRow({
        name: actor.name ?? "Противник",
        cr,
        xp,
        count: Math.min(count, 99),
        img: actor.img || "icons/svg/mystery-man.svg",
        actorUuid
      });
    }
  }

  #addMonsterRow(row) {
    const cr = normalizeCr(row.cr, "0");
    this.monsters.push({
      id: createRowId("monster"),
      name: String(row.name ?? "Противник").trim() || "Противник",
      cr,
      xp: Math.max(0, Math.round(Number(row.xp ?? getCrXp(cr)) || 0)),
      count: clampInteger(row.count, 1, 99, 1),
      ignored: row.ignored === true,
      img: row.img || "icons/svg/mystery-man.svg",
      excluded: row.excluded === true,
      actorUuid: row.actorUuid ?? ""
    });
  }

  #toggleMonsterRow(rowId) {
    const row = this.monsters.find(entry => entry.id === rowId);
    if (row) row.excluded = row.excluded !== true;
  }

  #refresh() {
    this.render({ force: true });
  }
}

function canUseEncounterCalculator() {
  return Boolean(game.user?.isGM);
}

function denyEncounterAccess() {
  ui.notifications?.warn("Калькулятор сложности доступен только мастеру.");
  return null;
}

function openEncounterCalculator() {
  if (!canUseEncounterCalculator()) return denyEncounterAccess();

  if (activeEncounterApp?.rendered) {
    activeEncounterApp.bringToFront();
    centerEncounterWindow(activeEncounterApp);
    return activeEncounterApp;
  }

  activeEncounterApp = new RebreyaEncounterCalculatorApplication();
  activeEncounterApp.render(true);
  requestAnimationFrame(() => centerEncounterWindow(activeEncounterApp));
  return activeEncounterApp;
}

function centerEncounterWindow(app) {
  if (!app?.setPosition) return;

  const margin = 44;
  const width = Math.min(1040, Math.max(820, window.innerWidth - margin));
  const height = Math.min(760, Math.max(620, window.innerHeight - margin));
  const left = Math.max(8, Math.round((window.innerWidth - width) / 2));
  const top = Math.max(8, Math.round((window.innerHeight - height) / 2));

  app.setPosition({ width, height, left, top });
}

function closest(target, selector) {
  return target instanceof Element ? target.closest(selector) : null;
}

function createRowId(prefix) {
  const randomId = foundry.utils?.randomID?.(8) ?? Math.random().toString(36).slice(2, 10);
  return `${prefix}-${randomId}`;
}

function readDropData(event) {
  const transfer = event.dataTransfer;
  const rawData = transfer?.getData("text/plain")
    || transfer?.getData("application/json")
    || transfer?.getData("text");

  if (!rawData) return null;

  try {
    return JSON.parse(rawData);
  }
  catch (_error) {
    return { name: rawData };
  }
}

async function resolveDroppedDocument(dropData = {}) {
  const fromUuidFn = globalThis.fromUuid ?? foundry.utils?.fromUuid;

  if (dropData.uuid && fromUuidFn) {
    const document = await fromUuidFn(dropData.uuid);
    if (document) return document;
  }

  if (dropData.pack && dropData.id) {
    const document = await game.packs.get(dropData.pack)?.getDocument(dropData.id);
    if (document) return document;
  }

  const actorId = dropData.actorId ?? dropData.groupActorId ?? dropData.id;
  if (actorId && (dropData.type === "Actor" || dropData.type === "group" || dropData.type === "character" || dropData.type === "npc")) {
    return game.actors?.get?.(actorId) ?? null;
  }

  if (dropData.type === "Token" && dropData.id) {
    return canvas.tokens?.get?.(dropData.id)?.document ?? canvas.tokens?.get?.(dropData.id) ?? null;
  }

  if (dropData.name) {
    return findActorByName(dropData.name);
  }

  return null;
}

function getActorFromDocument(document) {
  if (!document) return null;
  if (document.documentName === "Actor" || document.constructor?.documentName === "Actor") return document;
  return document.actor ?? document.object?.actor ?? null;
}

async function getGroupMemberActors(groupActor) {
  const directMembers = [];
  const fromUuidFn = globalThis.fromUuid ?? foundry.utils?.fromUuid;

  for (const member of collectionContents(groupActor?.system?.members)) {
    const actor = member?.actor
      ?? game.actors?.get?.(member?.actorId)
      ?? game.actors?.get?.(member?.id)
      ?? null;

    if (actor) {
      directMembers.push(actor);
      continue;
    }

    if (member?.uuid && fromUuidFn) {
      const document = await fromUuidFn(member.uuid);
      const resolvedActor = getActorFromDocument(document);
      if (resolvedActor) directMembers.push(resolvedActor);
    }
  }

  if (directMembers.length) return directMembers;

  try {
    const context = await Promise.resolve(getMainApi()?.getGroupContext?.({ groupActorId: groupActor?.id }));
    if (Array.isArray(context?.members)) return context.members;
  }
  catch (_error) {
    return [];
  }

  return [];
}

function findActorByName(name, { preferNpc = false } = {}) {
  const query = String(name ?? "").trim().toLocaleLowerCase("ru");
  if (!query) return null;

  const actors = collectionContents(game.actors);
  const candidates = preferNpc
    ? [...actors.filter(actor => actor?.type === "npc"), ...actors.filter(actor => actor?.type !== "npc")]
    : actors;

  return candidates.find(actor => String(actor?.name ?? "").trim().toLocaleLowerCase("ru") === query)
    ?? candidates.find(actor => String(actor?.name ?? "").toLocaleLowerCase("ru").includes(query))
    ?? null;
}

function getActorLevel(actor) {
  const directLevel = readNumericValue(actor?.system?.details?.level);
  if (Number.isFinite(directLevel) && directLevel > 0) {
    return clampInteger(directLevel, 1, 20, 1);
  }

  const classLevels = collectionContents(actor?.items)
    .filter(item => item?.type === "class")
    .reduce((total, item) => total + Math.max(0, readNumericValue(item?.system?.levels ?? item?.system?.level) || 0), 0);

  return clampInteger(classLevels || 1, 1, 20, 1);
}

function getActorCr(actor) {
  return normalizeCr(actor?.system?.details?.cr?.value ?? actor?.system?.details?.cr ?? actor?.system?.details?.challenge, "0");
}

function getActorXp(actor, cr) {
  const systemXp = readNumericValue(actor?.system?.details?.xp);
  if (Number.isFinite(systemXp) && systemXp > 0) return Math.round(systemXp);
  return getCrXp(cr);
}

function readNumericValue(value) {
  const rawValue = value && typeof value === "object"
    ? value.value ?? value.number ?? value.level ?? value.total ?? value
    : value;
  const numeric = Number(rawValue);
  return Number.isFinite(numeric) ? numeric : Number.NaN;
}

function collectionContents(collection) {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection;
  if (Array.isArray(collection.contents)) return collection.contents;
  if (typeof collection.values === "function") return Array.from(collection.values());
  if (typeof collection[Symbol.iterator] === "function") return Array.from(collection);
  return [];
}

function renderLevelOptions(selectedLevel) {
  const selected = clampInteger(selectedLevel, 1, 20, 1);
  return Array.from({ length: 20 }, (_entry, index) => index + 1)
    .map(level => `<option value="${level}" ${level === selected ? "selected" : ""}>${level}</option>`)
    .join("");
}

function renderCrOptions(selectedCr) {
  const selected = normalizeCr(selectedCr, "0");
  return CR_LABELS
    .map(label => `<option value="${escapeAttribute(label)}" ${label === selected ? "selected" : ""}>${escapeHtml(label)}</option>`)
    .join("");
}

function renderNpcDatalist() {
  return collectionContents(game.actors)
    .filter(actor => actor?.type === "npc")
    .sort((left, right) => String(left?.name ?? "").localeCompare(String(right?.name ?? ""), "ru"))
    .slice(0, 250)
    .map(actor => `<option value="${escapeAttribute(actor.name ?? "")}"></option>`)
    .join("");
}

function renderMonsterRewardFormula(monsters = []) {
  const rows = (Array.isArray(monsters) ? monsters : []).filter(row => row?.excluded !== true);
  if (!rows.length) return "0";

  const terms = rows.slice(0, 4).map(row => {
    const xp = Math.max(0, Math.round(Number(row?.xp ?? getCrXp(row?.cr)) || 0));
    const count = clampInteger(row?.count, 1, 99, 1);
    return `${formatNumber(xp)} x ${formatNumber(count)}`;
  });

  const extraCount = rows.length - terms.length;
  return extraCount > 0 ? `${terms.join(" + ")} + еще ${extraCount}` : terms.join(" + ");
}

function getDifficultyReason(summary = {}) {
  const adjustedXp = Number(summary.adjustedXp ?? 0);
  const [easy, medium, hard, deadly] = summary.thresholds ?? [];

  if (!summary.partySize || !summary.totalMonsterCount) return "Добавьте отряд и противников, чтобы получить итог.";
  if (adjustedXp >= deadly * 2) return `${formatNumber(adjustedXp)} >= ${formatNumber(deadly * 2)}: смертельно+.`;
  if (adjustedXp >= deadly) return `${formatNumber(adjustedXp)} >= ${formatNumber(deadly)}: смертельно.`;
  if (adjustedXp >= hard) return `${formatNumber(adjustedXp)} >= ${formatNumber(hard)}: сложно.`;
  if (adjustedXp >= medium) return `${formatNumber(adjustedXp)} >= ${formatNumber(medium)}: средне.`;
  if (adjustedXp >= easy) return `${formatNumber(adjustedXp)} >= ${formatNumber(easy)}: легко.`;
  return `${formatNumber(adjustedXp)} ниже легкого порога ${formatNumber(easy)}.`;
}

function formatMultiplier(value) {
  return String(value).replace(".", ",");
}

function formatNumber(value) {
  if (typeof value === "string") return value;
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) return "0";
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(numeric);
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value ?? "");
  return element.innerHTML;
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/"/g, "&quot;");
}

const TentaculusEncounterCalculatorApplication = RebreyaEncounterCalculatorApplication;

export {
  RebreyaEncounterCalculatorApplication,
  TentaculusEncounterCalculatorApplication,
  calculateEncounterDifficulty,
  canUseEncounterCalculator,
  openEncounterCalculator
};
