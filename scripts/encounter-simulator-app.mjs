import {resistanceTypes,changeResistanceArmor,dragonScaleSource,dragonResistance} from "./srd/resistance-armor.mjs"
import {changeSummon,summonOptions} from "./combat/summon-options.mjs"
import {changeSpellChoice,spellOptions} from "./combat/spell-options.mjs"
import {ammunitionLabel} from "./combat/replay-labels.mjs"
import { EncounterTools, frameLabel, sceneFrame } from "./combat/controls.mjs"
import { SeriesController } from "./combat/series.mjs"
import { intelligenceHint } from "./combat/tactics.mjs"
import { EncounterSimulator, SimulationOptions, clampInteger, getExhaustionLevel } from "./combat-simulator.mjs"
import { copyCount, copyId, distinctParticipants } from "./combat/identity.mjs"
import { readPreset } from "./combat/preset.mjs"
import {
    COMBAT_BEHAVIOR_SETTING_DEFINITIONS,
    formatCombatBehaviorSettingValue,
    getCombatBehaviorSettings,
    isCombatBehaviorSetting,
    normalizeCombatBehaviorSettingValue,
    persistCombatBehaviorSettings,
    resetCombatBehaviorSettings
} from "./combat-behavior-settings.mjs"
import { FoundryActorAdapter } from "./foundry-actor-adapter.mjs"

const MODULE_ID = "rebreya-gen"
const APP_ID = `${MODULE_ID}-encounter-simulator`
const PRESET_KEY = `${MODULE_ID}.encounterSimulatorPreset`
const BEHAVIOR_INTELLIGENCE_KEYS = new Set(["enemyTacticalIntelligence", "partyTacticalIntelligence"])
const BATTLE_MAP_URL = `modules/${MODULE_ID}/80х80.jpg`
const BATTLE_MAP_CELLS = 80
const BATTLE_CELL_PIXELS = 70
const BATTLE_REPLAY_MIN_ZOOM = 0.35
const BATTLE_REPLAY_MAX_ZOOM = 2.25
const BATTLE_REPLAY_ZOOM_STEP = 0.1
const SIM_OPTION_HINTS = Object.freeze({
    iterations: "Сколько Monte Carlo-прогонов выполнить для расчета среднего результата.",
    iterationPresets: "Быстро поставить количество прогонов.",
    maxRounds: "Максимальная длина одного боя в раундах.",
    chunkSize: "Максимум боёв в одном задании для потока. Без воркеров расчёт также уступает время интерфейсу каждые 10 мс. На исход боёв размер пакета не влияет.",
    seed: "Одинаковый сид воспроизводит бои с тем же составом и настройками. Для случайного сида оставьте поле пустым.",
    useInitiative: "Бросать инициативу в начале боя. Если отключить, используется 10 + модификатор инициативы.",
    useCriticalHits: "Учитывать критические попадания.",
    useAdvantage: "Учитывать преимущество и помеху.",
    useResistances: "Учитывать сопротивления, уязвимости и иммунитеты к урону. Защита от состояний сохраняется в любом случае.",
    useRecharge: "Бросать кость для восстановления способности. Если отключить, её можно применять без перезарядки. Расход ячеек и зарядов сохраняется.",
    useDeathSaves: "Учитывать спасброски смерти у персонажей игроков.",
    useTacticalVariance: "Добавляет разброс к оценке действий и целей. На 10/10 у этой команды разброса нет. Броски костей сохраняются.",
    showDebugRun: "Записывать подробный лог одного боя.",
    showDecisionReasons: "Показывает причины выбора действий и целей. Включает лог одного боя."
})

let activeSimulatorApp = null

function withBehaviorDefaults(options={}) {
    const merged={...getCombatBehaviorSettings(),...options}
    const legacy=options.combatBehavior?.tacticalIntelligence ?? options.tacticalIntelligence
    if (legacy!=null && options.enemyTacticalIntelligence==null && options.combatBehavior?.enemyTacticalIntelligence==null)
        merged.enemyTacticalIntelligence=legacy
    if (options.showDecisionReasons===true) merged.showDebugRun=true
    return merged
}

class EncounterSimulatorApp extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: APP_ID,
        classes: [MODULE_ID, "rebreya-encounter-simulator"],
        tag: "section",
        window: {
            title: "Симулятор боя",
            icon: "fa-solid fa-dice-d20",
            resizable: true
        },
        position: {
            width: 1180,
            height: 840
        }
    }

    constructor({ combatants = [], warnings = [], options = {} } = {}, appOptions = {}) {
        super(appOptions)
        this.combatants = distinctParticipants(combatants)
        this.scene = null
        this.events = []
        this.removedTokens = new Map()
        this.tools = new EncounterTools(this)
        this.importWarnings = warnings
        this.simOptions = new SimulationOptions(withBehaviorDefaults(options))
        this.progress = {
            running: false,
            completed: 0,
            total: this.simOptions.iterations,
            percent: 0,
            cancelled: false
        }
        this.summary = null
        this.debugLog = []
        this.jsonBuffer = ""
        this.controller = null
        this.expandedCombatants = new Set()
        this.behaviorTab = "intelligence"
        this.battleReplayWindow = null
    }

    async _renderHTML() {
        const root = document.createElement("div")
        root.className = "ttg-sim"
        root.innerHTML = this.renderContent()
        if (this.progress.running || this.writingDefaults) {
            for (const field of root.querySelectorAll('input,select,textarea,button:not([data-action="stop-simulation"])')) field.disabled=true
        }

        root.addEventListener("click", event => this.onClick(event))
        root.addEventListener("input", event => this.onInput(event))
        root.addEventListener("change", event => this.onInput(event))

        return root
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result)
    }

    _onClose(options) {
        this.closing = true
        this.controller?.cancel()
        this.progress.running = false
        this.battleReplayWindow?.close?.()
        super._onClose(options)
        if (activeSimulatorApp === this) activeSimulatorApp = null
    }

    renderContent() {
        return `
            <div class="ttg-sim__layout">
                <header class="ttg-sim__toolbar">
                    <div class="ttg-sim__title">
                        <strong>Monte Carlo-симуляция боя</strong>
                        <span>${escapeHtml(dangerLabel(this.summary))}</span>
                    </div>
                    <div class="ttg-sim__actions">
                        <button type="button" class="ttg-button ttg-button--secondary" data-action="import-selected">
                            <i class="fa-solid fa-location-crosshairs"></i>
                            <span>${this.scene?"Вернуть выделенные":"Выделенные токены"}</span>
                        </button>
                        <button type="button" class="ttg-button ttg-button--secondary" data-action="add-manual">
                            <i class="fa-solid fa-user-plus"></i>
                            <span>Добавить вручную</span>
                        </button>
                        <button type="button" class="ttg-button ttg-button--ghost" data-action="save-preset">
                            <i class="fa-solid fa-floppy-disk"></i>
                            <span>Сохранить</span>
                        </button>
                        <button type="button" class="ttg-button ttg-button--ghost" data-action="load-preset">
                            <i class="fa-solid fa-folder-open"></i>
                            <span>Загрузить</span>
                        </button>
                        <button type="button" class="ttg-button ttg-button--ghost" data-action="export-debug-actions" title="Сохранить состав и журнал боя в Data/rebreya-gen-debug. В файл попадут и скрытые участники.">
                            <i class="fa-solid fa-file-code"></i>
                            <span>Сохранить отладку</span>
                        </button>
                    </div>
                </header>
                ${this.tools.render()}
                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Настройки</h3>
                    </header>
                    <div class="ttg-sim-settings">
                        <label class="ttg-sim-field" title="${escapeAttribute(SIM_OPTION_HINTS.iterations)}">
                            <span>Прогонов</span>
                            <input type="number" min="1" max="100000" step="1" value="${escapeAttribute(this.simOptions.iterations)}" data-option="iterations">
                        </label>
                        <div class="ttg-sim-quick" title="${escapeAttribute(SIM_OPTION_HINTS.iterationPresets)}">
                            ${[10, 100, 500, 1000].map(value => `
                                <button type="button" class="ttg-icon-button ttg-sim-quick__button" data-action="set-iterations" data-value="${value}">${value}</button>
                            `).join("")}
                        </div>
                        <label class="ttg-sim-field" title="${escapeAttribute(SIM_OPTION_HINTS.maxRounds)}">
                            <span>Лимит раундов</span>
                            <input type="number" min="1" max="100" step="1" value="${escapeAttribute(this.simOptions.maxRounds)}" data-option="maxRounds">
                        </label>
                        <label class="ttg-sim-field" title="${escapeAttribute(SIM_OPTION_HINTS.chunkSize)}">
                            <span>Пакет прогонов</span>
                            <input type="number" min="1" max="1000" step="1" value="${escapeAttribute(this.simOptions.chunkSize)}" data-option="chunkSize">
                        </label>
                        ${this.renderCheckbox("useInitiative", "Инициатива")}
                        ${this.renderCheckbox("useCriticalHits", "Криты")}
                        ${this.renderCheckbox("useAdvantage", "Преимущество")}
                        ${this.renderCheckbox("useResistances", "Сопротивления")}
                        ${this.renderCheckbox("useRecharge", "Перезарядка")}
                        ${this.renderCheckbox("useDeathSaves", "Спасброски смерти")}
                        ${this.renderCheckbox("useTacticalVariance", "Тактический разброс")}
                        ${this.renderCheckbox("showDebugRun", "Лог одного боя")}
                        ${this.renderCheckbox("showDecisionReasons", "Рассуждения")}
                        <label class="ttg-sim-field" title="${escapeAttribute(SIM_OPTION_HINTS.seed)}">
                            <span>Сид</span>
                            <input type="text" value="${escapeAttribute(this.simOptions.seed)}" data-option="seed" placeholder="опционально">
                        </label>
                    </div>
                    ${this.renderBehaviorSettings()}
                    <div class="ttg-sim-runbar">
                        <button type="button" class="ttg-button" data-action="start-simulation" ${this.progress.running ? "disabled" : ""}>
                            <i class="fa-solid fa-play"></i>
                            <span>Запустить симуляцию</span>
                        </button>
                        <button type="button" class="ttg-button ttg-button--ghost" data-action="stop-simulation" ${this.progress.running ? "" : "disabled"}>
                            <i class="fa-solid fa-stop"></i>
                            <span>Остановить</span>
                        </button>
                        <div class="ttg-sim-progress">
                            <div class="ttg-sim-progress__meta">
                                <strong>${escapeHtml(this.progress.completed)} / ${escapeHtml(this.progress.total)}</strong>
                                <span>${formatPercent(this.progress.percent)}</span>
                            </div>
                            <div class="ttg-sim-progress__bar">
                                <div style="width: ${Math.max(0, Math.min(100, this.progress.percent))}%"></div>
                            </div>
                        </div>
                    </div>
                </section>

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Участники</h3>
                        <span>${this.combatants.length} строк</span>
                    </header>
                    ${this.renderCombatants()}
                </section>

                ${this.renderResults()}

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>JSON</h3>
                        <div class="ttg-sim-panel__actions">
                            <button type="button" class="ttg-button ttg-button--ghost" data-action="export-json">Экспорт</button>
                            <button type="button" class="ttg-button ttg-button--ghost" data-action="import-json">Импорт</button>
                        </div>
                    </header>
                    <textarea class="ttg-sim-json" data-control="json" placeholder="JSON пресета">${escapeHtml(this.jsonBuffer)}</textarea>
                </section>
            </div>
        `
    }

    renderCheckbox(key, label) {
        const hint = SIM_OPTION_HINTS[key] ?? label
        return `
            <label class="ttg-sim-check" title="${escapeAttribute(hint)}">
                <input type="checkbox" ${this.simOptions[key] ? "checked" : ""} data-option="${escapeAttribute(key)}">
                <span>${escapeHtml(label)}</span>
            </label>
        `
    }

    renderBehaviorSettings() {
        const isAdvanced = this.behaviorTab === "advanced"
        const visibleDefinitions = COMBAT_BEHAVIOR_SETTING_DEFINITIONS.filter(definition => (
            isAdvanced
                ? !BEHAVIOR_INTELLIGENCE_KEYS.has(definition.key)
                : BEHAVIOR_INTELLIGENCE_KEYS.has(definition.key)
        ))

        return `
            <section class="ttg-sim-tactics" aria-label="Настройки поведения" title="На главной вкладке показывается только интеллект; остальные параметры живут в полных настройках.">
                <header class="ttg-sim-tactics__header">
                    <div class="ttg-sim-tactics__title">
                        <strong>Поведение существ</strong>
                    </div>
                    <div class="ttg-sim-tactics__actions">
                        <button type="button" class="ttg-button ttg-button--ghost" data-action="save-behavior-defaults" title="Сохранить ползунки поведения для новых окон симулятора в этом мире. Параметры прогонов останутся прежними.">
                            <i class="fa-solid fa-sliders"></i>
                            <span>Сохранить дефолты</span>
                        </button>
                        <button type="button" class="ttg-button ttg-button--ghost" data-action="reset-behavior-defaults" title="Вернуть ползунки поведения к исходным значениям модуля в этом окне и для всего мира.">
                            <i class="fa-solid fa-rotate-left"></i>
                            <span>Сброс</span>
                        </button>
                    </div>
                </header>
                <div class="ttg-sim-tactics__tabs" role="tablist" aria-label="Вкладки поведения">
                    <button type="button" class="${isAdvanced ? "" : "is-active"}" data-action="set-behavior-tab" data-tab="intelligence" role="tab" aria-selected="${isAdvanced ? "false" : "true"}" title="Быстрые настройки интеллекта существ.">
                        Интеллект
                    </button>
                    <button type="button" class="${isAdvanced ? "is-active" : ""}" data-action="set-behavior-tab" data-tab="advanced" role="tab" aria-selected="${isAdvanced ? "true" : "false"}" title="Все числовые параметры поведения, риска, дистанции и спавна.">
                        Полные настройки
                    </button>
                </div>
                <div class="ttg-sim-tactics__grid">
                    ${visibleDefinitions.map(definition => this.renderBehaviorSlider(definition)).join("")}
                </div>
            </section>
        `
    }

    renderBehaviorSlider(definition) {
        const value = this.simOptions[definition.key]
        const hint=BEHAVIOR_INTELLIGENCE_KEYS.has(definition.key) ? intelligenceHint(this.simOptions,definition.key) : definition.hint
        return `
            <label class="ttg-sim-slider" title="${escapeAttribute(hint)}">
                <span>
                    <strong>${escapeHtml(definition.label)}</strong>
                    <output>${escapeHtml(formatCombatBehaviorSettingValue(definition.key, value))}</output>
                </span>
                <input type="range"
                    min="${escapeAttribute(definition.min)}"
                    max="${escapeAttribute(definition.max)}"
                    step="${escapeAttribute(definition.step)}"
                    value="${escapeAttribute(value)}"
                    data-option="${escapeAttribute(definition.key)}">
            </label>
        `
    }

    renderCombatants() {
        if (!this.combatants.length) {
            return `<p class="ttg-empty-row">Участников нет. Импортируйте текущий энкаунтер, выделенные токены или добавьте строку вручную.</p>`
        }

        const rows = this.combatants.map((combatant, index) => {
            const expanded = this.expandedCombatants.has(String(index))
            return `
            <tr class="${combatant.excluded ? "is-excluded" : ""} ${expanded ? "is-expanded" : ""}">
                <td class="ttg-name-cell">
                    <div class="ttg-identity-cell ttg-sim-identity-cell">
                        <button type="button" class="ttg-icon-button ttg-icon-button--muted ttg-sim-expand" data-action="toggle-combatant-details" data-index="${index}" title="${expanded ? "Скрыть карточку" : "Раскрыть карточку"}">
                            <i class="fa-solid ${expanded ? "fa-chevron-down" : "fa-chevron-right"}"></i>
                        </button>
                        <button type="button" class="ttg-sim-open-combatant" data-action="open-combatant-sheet" data-index="${index}" title="Открыть карточку участника">
                            <img class="ttg-creature-thumb" src="${escapeAttribute(combatant.img || "icons/svg/mystery-man.svg")}" alt="">
                        </button>
                        <input type="text" value="${escapeAttribute(combatant.name)}" data-combatant-field="name" data-index="${index}">
                    </div>
                    ${combatant.hero ? heroWeaponNote(combatant) : ""}
                </td>
                <td>
                    <select data-combatant-field="team" data-index="${index}">
                        <option value="party" ${combatant.team === "party" ? "selected" : ""}>Игроки</option>
                        <option value="enemy" ${combatant.team === "enemy" ? "selected" : ""}>Враги</option>
                        ${this.scene ? `<option value="neutral" ${combatant.team === "neutral" ? "selected":""}>Нейтральные</option>` : ""}
                    </select>
                </td>
                <td><input type="number" min="1" max="99" value="${escapeAttribute(combatant.quantity)}" ${this.scene && combatant.tokenId ? "disabled":""} data-combatant-field="quantity" data-index="${index}"></td>
                <td><input type="number" min="1" max="${getExhaustionLevel(combatant)>=4?4999:9999}" value="${escapeAttribute(combatant.maxHP)}" data-combatant-field="maxHP" data-index="${index}"></td>
                <td><input type="number" min="1" max="60" value="${escapeAttribute(combatant.AC)}" data-combatant-field="AC" data-index="${index}"></td>
                <td><input type="number" value="${escapeAttribute(combatant.actions[0]?.saveDC ?? 12)}" data-action-field="saveDC" data-index="${index}"></td>
                <td>${this.renderCombatantActionSummary(combatant, index)}</td>
                <td>
                    <button type="button" class="ttg-icon-button ttg-icon-button--muted" data-action="toggle-combatant" data-index="${index}" title="${combatant.excluded ? "Вернуть" : "Исключить"}">
                        <i class="fa-solid ${combatant.excluded ? "fa-eye" : "fa-eye-slash"}"></i>
                    </button>
                </td>
                <td>
                    <button type="button" class="ttg-icon-button ttg-icon-button--danger" data-action="remove-combatant" data-index="${index}" title="Удалить">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
            ${this.tools.placement(combatant,index)}
            ${expanded ? `
                <tr class="ttg-sim-detail-row ${combatant.excluded ? "is-excluded" : ""}">
                    <td colspan="9">${this.renderCombatantDetails(combatant, index)}</td>
                </tr>
            ` : ""}
        `}).join("")

        return `
            <div class="ttg-sim-table-wrap">
                <table class="ttg-encounter-table ttg-sim-table">
                    <thead>
                        <tr>
                            <th>Имя</th>
                            <th>Сторона</th>
                            <th>Кол.</th>
                            <th>HP</th>
                            <th>AC</th>
                            <th>DC</th>
                            <th>Урон</th>
                            <th></th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `
    }

    renderCombatantActionSummary(combatant, index) {
        const actions = Array.isArray(combatant.actions) ? combatant.actions : []
        const enabledActions = actions.filter(action => action.disabled !== true && action.executable === true)
        const riders = Array.isArray(combatant.riders) ? combatant.riders : []
        if (!actions.length) return `<span class="ttg-sim-action-pill ttg-sim-action-pill--warn">нет действий</span>`
        if (!enabledActions.length) return `<button type="button" class="ttg-sim-action-pill ttg-sim-action-pill--warn" data-action="open-combatant-sheet" data-index="${index}">все выключены</button>`

        const primary = enabledActions[0]
        const pieces = [actionMechanicSummary(primary)]

        if (enabledActions.length > 1) pieces.push(`${enabledActions.length} действий в плане`)
        if (riders.length) pieces.push(`${riders.length} эффект`)

        const icon = primaryActionIconEntry(primary)

        return `
            <button type="button" class="ttg-sim-action-pill" data-action="open-combatant-sheet" data-index="${index}" title="Открыть действия участника">
                ${icon ? `
                    <span class="ttg-sim-action-icons">
                        <img src="${escapeAttribute(icon.src)}" title="${escapeAttribute(icon.title)}" alt="">
                    </span>
                ` : ""}
                <span>${escapeHtml(pieces.join(" · "))}</span>
            </button>
        `
    }

    renderCombatantDetails(combatant, index) {
        const actions = Array.isArray(combatant.actions) ? combatant.actions : []
        const riders = Array.isArray(combatant.riders) ? combatant.riders : []
        const warnings = Array.isArray(combatant.warnings) ? combatant.warnings : []
        const conditions = Array.isArray(combatant.conditions) ? combatant.conditions : []
        const conditionImmunities = Array.isArray(combatant.conditionImmunities) ? combatant.conditionImmunities : []
        return `
            <article class="ttg-sim-detail-card">
                <header class="ttg-sim-detail-card__header">
                    <div>
                        <strong>${escapeHtml(combatant.name)}</strong>
                        <span>${escapeHtml(combatant.team === "enemy" ? "противник" : "персонаж игроков")}</span>
                    </div>
                    <button type="button" class="ttg-button ttg-button--ghost" data-action="toggle-combatant-details" data-index="${index}">
                        <i class="fa-solid fa-chevron-up"></i>
                        <span>Свернуть</span>
                    </button>
                </header>
                <div class="ttg-sim-detail-stats">
                    ${renderDetailStat("Кол-во", combatant.quantity)}
                    ${renderDetailStat("HP", combatant.maxHP)}
                    ${renderDetailStat("AC", combatant.AC)}
                    ${renderDetailStat("Иниц.", signedNumber(combatant.initiativeBonus))}
                    ${renderDetailStat("Проф.", signedNumber(combatant.proficiencyBonus))}
                    ${renderDetailStat(combatant.team === "enemy" ? "ПО" : "Ур.", combatant.team === "enemy" ? combatant.cr || "0" : combatant.level || "0")}
                </div>
                ${conditionImmunities.length ? `<p class="ttg-sim-detail-note"><strong>Иммунитеты к состояниям:</strong> ${escapeHtml(conditionImmunities.join(", "))} · учитываются симулятором</p>` : ""}
                ${conditions.length ? `<p class="ttg-sim-detail-note"><strong>Активные состояния:</strong> ${conditions.map(renderConditionSummary).join(", ")}</p>` : ""}
                ${renderResistanceArmor(combatant.srd?.wards?.resistanceArmor,index,this.progress.running)}
                ${renderGuardianWearer(this,combatant,index)}
                ${actions.length ? this.renderActionPlan(actions) : ""}
                <div class="ttg-sim-action-list">
                    ${actions.length ? actions.map((action, actionIndex) => this.renderActionDetails(action, index, actionIndex)).join("") : `<p class="ttg-empty-row">Действия не извлечены.</p>`}
                </div>
                ${riders.length ? `
                    <div class="ttg-sim-rider-list">
                        <strong>На попадании</strong>
                        ${riders.map(rider => this.renderRiderDetails(rider)).join("")}
                    </div>
                ` : ""}
                ${warnings.length ? `
                    <ul class="ttg-sim-detail-warnings">
                        ${warnings.map(warning => `<li>${escapeHtml(warning)}</li>`).join("")}
                    </ul>
                ` : ""}
            </article>
        `
    }

    renderActionPlan(actions) {
        const enabledActions = actions.filter(action => action.disabled !== true && action.executable === true)
        return `
            <div class="ttg-sim-action-plan">
                <header>
                    <strong>Порядок применения</strong>
                    <span>учитывает иммунитеты, сопротивления и уязвимости цели</span>
                </header>
                <ol>
                    ${enabledActions.length ? enabledActions.map(action => `
                        <li>
                            <span>${escapeHtml(actionSheetSummary(action))}</span>
                            <small>${escapeHtml(actionPlanCondition(action))}</small>
                        </li>
                    `).join("") : `<li><span>Все действия выключены</span><small>Симуляция пропустит их до включения</small></li>`}
                </ol>
            </div>
        `
    }

    renderRiderDetails(rider) {
        return `
            <article class="ttg-sim-rider-card">
                <span>${escapeHtml(rider.name ?? "Эффект")}</span>
                <code>${escapeHtml(rider.kind === "divine-smite" ? "оружейное попадание · ячейка · radiant" : rider.trigger ?? "триггер")}</code>
            </article>
        `
    }

    renderActionDetails(action, combatantIndex = null, actionIndex = null) {
        const attacks = Array.isArray(action.attacks) ? action.attacks : []
        const alternatives = Array.isArray(action.alternatives) ? action.alternatives : []
        const tags = Array.isArray(action.tags) ? action.tags : []
        const unsupported = action.executable !== true || action.supportStatus === "unsupported"
        const disabled = action.disabled === true || unsupported
        return `
            <section class="ttg-sim-action-card ${disabled ? "is-disabled" : ""}">
                <header>
                    <div>
                        <strong>${escapeHtml(action.name ?? "Действие")}</strong>
                        <span>${escapeHtml(actionTypeLabel(action.type))} · ${escapeHtml(actionSlotLabel(action.actionSlot))}${unsupported ? " · не поддерживается" : ""}</span>
                    </div>
                    <div class="ttg-sim-action-card__tools">
                        <span>${escapeHtml(actionSourceLabel(action))}</span>
                        ${combatantIndex === null || actionIndex === null || unsupported ? "" : `
                            <button type="button" class="ttg-icon-button ttg-icon-button--muted" data-action="toggle-action" data-index="${combatantIndex}" data-action-index="${actionIndex}" title="${disabled ? "Включить в симуляции" : "Исключить из симуляции"}">
                                <i class="fa-solid ${disabled ? "fa-eye" : "fa-eye-slash"}"></i>
                            </button>
                        `}
                    </div>
                </header>
                <div class="ttg-sim-action-meta">
                    ${action.type === "attack" ? renderDetailStat("Атака", signedNumber(action.attackBonus)) : ""}
                    ${action.type === "save" ? renderDetailStat("DC", action.saveDC ?? "0") : ""}
                    ${action.type === "save" ? renderDetailStat("Спас", String(action.saveAbility ?? "-").toUpperCase()) : ""}
                    ${action.damageFormula ? renderDetailStat("Урон", action.damageFormula) : ""}
                    ${action.healingFormula ? renderDetailStat("Лечение", action.healingFormula) : ""}
                    ${action.targetCount > 1 ? renderDetailStat("Целей", action.targetCount) : ""}
                    ${action.range ? renderDetailStat("Дистанция", action.range) : ""}
                    ${action.recharge ? renderDetailStat("Recharge", `${action.recharge}-6`) : ""}
                    ${action.actionSlot === "legendary" ? renderDetailStat("Цена", action.legendaryCost ?? 1) : ""}
                </div>
                ${summonOptions(this.combatants?.[combatantIndex],action,combatantIndex,actionIndex,this.scene,escapeHtml)}
                ${spellOptions(action,combatantIndex,actionIndex,escapeAttribute,this.combatants?.[combatantIndex],this.combatants,this.scene?.objects)}
                ${attacks.length ? `
                    <div class="ttg-sim-attack-breakdown">
                        ${attacks.map((attack, attackIndex) => `
                            <div>
                                <span>${attackIndex + 1}</span>
                                <strong>${escapeHtml(attack.name ?? action.name ?? "Атака")}</strong>
                                <em>Атк. ${escapeHtml(signedNumber(attack.attackBonus))}</em>
                                <code>${escapeHtml(formatDamageParts(attack, action))}</code>
                                <small>${escapeHtml([attack.damageType, attack.sourceName && attack.sourceName !== attack.name ? attack.sourceName : ""].filter(Boolean).join(" · "))}</small>
                            </div>
                        `).join("")}
                    </div>
                ` : ""}
                ${alternatives.length ? `
                    <div class="ttg-sim-alternatives">
                        <strong>Альтернативы</strong>
                        ${alternatives.map((alternative, index) => this.renderAlternativeDetails(alternative, index)).join("")}
                    </div>
                ` : ""}
                ${tags.length ? `<div class="ttg-sim-tags">${tags.map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>` : ""}
            </section>
        `
    }

    renderAlternativeDetails(action, index) {
        const attacks = Array.isArray(action.attacks) ? action.attacks : []
        return `
            <article>
                <header>
                    <span>Вариант ${index + 1}</span>
                    <code>${escapeHtml(action.damageFormula ?? "")}</code>
                </header>
                ${attacks.length ? `
                    <div class="ttg-sim-attack-breakdown">
                        ${attacks.map((attack, attackIndex) => `
                            <div>
                                <span>${attackIndex + 1}</span>
                                <strong>${escapeHtml(attack.name ?? action.name ?? "Атака")}</strong>
                                <em>Атк. ${escapeHtml(signedNumber(attack.attackBonus))}</em>
                                <code>${escapeHtml(formatDamageParts(attack, action))}</code>
                                <small>${escapeHtml([attack.damageType, attack.sourceName && attack.sourceName !== attack.name ? attack.sourceName : ""].filter(Boolean).join(" · "))}</small>
                            </div>
                        `).join("")}
                    </div>
                ` : ""}
            </article>
        `
    }

    renderResults() {
        if (!this.summary) {
            return `
                <section class="ttg-sim-panel ttg-sim-results">
                    <header class="ttg-sim-panel__header">
                        <h3>Результаты</h3>
                    </header>
                    <p class="ttg-empty-row">${this.progress.cancelled ? "Остановлено до завершения первого боя." :
                        this.progress.running ? "Идёт расчёт." : "Запустите симуляцию, чтобы увидеть статистику."}</p>
                    ${this.renderWarnings(this.importWarnings.map(text => ({ text, count: 1 })))}
                </section>
            `
        }

        const summary = this.summary
        return `
            <section class="ttg-sim-results">
                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Главная сводка</h3>
                        <span>${escapeHtml(dangerLabel(summary))}${summary.danger.rated===false?"":` · риск ${Math.round(summary.danger.score)} · нестабильность ${Math.round(summary.danger.instability)}`}</span>
                    </header>
                    ${renderOutcomeLimits(summary)}
                    <div class="ttg-sim-cards">
                        ${renderCard("Прогонов", `${summary.completed} / ${summary.requestedIterations}`)}
                        ${renderCard("Победа группы", formatPercent(summary.partyWinRate))}
                        ${renderCard("Победа врагов", formatPercent(summary.enemyWinRate))}
                        ${renderCard("Таймаут", formatPercent(summary.roundLimitRate??summary.timeoutRate))}
                        ${summary.bothSidesOut ? renderCard("Обе стороны выбыли",summary.bothSidesOut):""}
                        ${summary.noContact ? renderCard("Нет контакта",summary.noContact):""}
                        ${renderCard("Победа за 3–4 раунда", `${summary.resolvedInThreeOrFour??0} / ${summary.completed}`)}
                        ${this.simOptions.maxRounds>10 ? renderCard("Дольше 10 раундов", `${summary.beyondTen??0} / ${summary.completed}`) : ""}
                        ${renderCard("Средняя длительность", formatNumber(summary.averageRounds))}
                        ${renderCard("Медиана", formatNumber(summary.medianRounds))}
                        ${renderCard("Мин / макс", `${summary.minRounds} / ${summary.maxRounds}`)}
                        ${renderCard("Частый финал", `${summary.mostCommonEndRound} раунд`)}
                    </div>
                </section>

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Выживаемость группы</h3>
                    </header>
                    <div class="ttg-sim-cards">
                        ${renderCard("Хотя бы 1 выжил", `${summary.anyPartySurvived} · ${formatPercent(summary.anyPartySurvivedRate)}`)}
                        ${summary.deathsModeled ? renderCard("Без смертей", `${summary.noDeaths} · ${formatPercent(summary.noDeathsRate)}`) : renderCard("Смертность","Не моделируется")}
                        ${renderCard("Без падений", `${summary.noDrops} · ${formatPercent(summary.noDropsRate)}`)}
                        ${summary.deathsModeled ? renderCard("TPK", `${summary.tpk} · ${formatPercent(summary.tpkRate)}`) : ""}
                        ${renderCard("Средне выживших", formatNumber(summary.averagePartySurvivors))}
                        ${renderCard("Средне падений", formatNumber(summary.averagePartyDrops))}
                        ${summary.deathsModeled ? renderCard("Средне смертей", formatNumber(summary.averagePartyDeaths)) : ""}
                        ${renderCard("Чаще падает", summary.mostFrequentDrop.name || "нет")}
                    </div>
                </section>

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Персонажи</h3>
                    </header>
                    ${renderStatsTable(summary.partyStats, true)}
                </section>

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Враги</h3>
                    </header>
                    ${renderStatsTable(summary.enemyStats, false)}
                </section>
                ${summary.summonStats?.length ? renderSummonStats(summary.summonStats) : ""}

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Ресурсы и раунды</h3>
                    </header>
                    <div class="ttg-sim-cards">
                        ${renderCard("Ресурсы группы", formatNumber(summary.resourceStats.averagePartyResources))}
                        ${renderCard("Ресурсы при победе", formatNumber(summary.resourceStats.averagePartyWinResources))}
                        ${renderCard("Ресурсы врагов", formatNumber(summary.resourceStats.averageEnemyResources))}
                        ${renderCard("Топ ресурс", summary.resourceStats.mostUsedResources?.[0]?.name ?? "нет")}
                        ${renderCard("Топ действие", summary.resourceStats.mostUsedActions[0]?.name ?? "нет")}
                        ${renderCard("Первое падение чаще", firstDropRound(summary.roundStats))}
                    </div>
                    ${renderAmmunition(summary)}
                    ${renderRoundTable(summary.roundStats)}
                </section>

                <section class="ttg-sim-panel">
                    <header class="ttg-sim-panel__header">
                        <h3>Предупреждения и debug</h3>
                        ${this.renderBattleReplayControl()}
                    </header>
                    ${this.tools.results()}
                    ${this.renderWarnings(summary.warnings)}
                    ${this.renderDebug()}
                </section>
            </section>
        `
    }

    renderWarnings(warnings = []) {
        if (!warnings.length) return `<p class="ttg-muted-line">Предупреждений нет.</p>`
        return `
            <ul class="ttg-sim-warnings">
                ${warnings.map(entry => `<li>${escapeHtml(entry.text ?? entry)} ${entry.count ? `<span>${escapeHtml(entry.count)}</span>` : ""}</li>`).join("")}
            </ul>
        `
    }

    renderDebug() {
        if (!this.debugLog.length) return ""
        return `
            <details class="ttg-sim-debug">
                <summary>Debug-лог одного боя</summary>
                <pre>${escapeHtml(this.debugLog.join("\n"))}</pre>
            </details>
        `
    }

    renderBattleReplayControl() {
        if (!this.debugLog.length) return ""
        return `
            <div class="ttg-sim-panel__actions">
                <button type="button" class="ttg-button ttg-button--secondary" data-action="open-battle-replay">
                    <i class="fa-solid fa-map-location-dot"></i>
                    <span>Посмотреть бой</span>
                </button>
            </div>
        `
    }

    async onClick(event) {
        const button = event.target instanceof Element ? event.target.closest("[data-action]") : null
        if (!button) return

        const action = button.dataset.action
        event.preventDefault()

        if (this.writingDefaults || this.progress.running && action!=="stop-simulation") return
        if (["import-scene","leave-scene","load-heroes","preview-hero","add-hero","save-hero","replay-run"].includes(action)) {
            try { await this.tools.command(action,button) }
            catch(error) { ui.notifications?.error(error.message) }
            return
        }
        if (action === "set-iterations") {
            const iterations=clampInteger(button.dataset.value, 1, 100000, 100)
            if (iterations===this.simOptions.iterations) return
            this.simOptions.iterations=iterations
            this.tools.invalidate({refreshing:true})
            this.progress.total = this.simOptions.iterations
            this.refresh()
            return
        }

        if (action === "add-manual") {
            const row = FoundryActorAdapter.fromManualRow({ name: "Новый участник" }, "enemy")
            const [added] = distinctParticipants([row],this.combatants)
            if (this.scene) {
                try { this.tools.place(added) } catch(error) { ui.notifications?.warn(error.message); return }
            }
            this.combatants.push(added)
            this.tools.invalidate({refreshing:true})
            this.refresh()
            return
        }

        if (action === "remove-combatant") {
            const [removed]=this.combatants.splice(Number(button.dataset.index), 1)
            if (!removed) return
            this.syncGuardianWearers(false)
            this.tools.invalidate({refreshing:true})
            this.expandedCombatants.clear()
            if (this.scene && removed.tokenId) this.removedTokens.set(removed.tokenId,removed)
            this.refresh()
            return
        }

        if (action === "toggle-combatant") {
            const combatant = this.combatants[Number(button.dataset.index)]
            if (!combatant) return
            combatant.excluded = combatant.excluded !== true
            this.syncGuardianWearers(false)
            this.tools.invalidate({refreshing:true})
            this.refresh()
            return
        }

        if (action === "toggle-combatant-details") {
            const index = String(button.dataset.index)
            if (this.expandedCombatants.has(index)) this.expandedCombatants.delete(index)
            else this.expandedCombatants.add(index)
            this.refresh()
            return
        }

        if (action === "set-behavior-tab") {
            this.behaviorTab = button.dataset.tab === "advanced" ? "advanced" : "intelligence"
            this.refresh()
            return
        }

        if (action === "toggle-action") {
            const combatant = this.combatants[Number(button.dataset.index)]
            const combatAction = combatant?.actions?.[Number(button.dataset.actionIndex)]
            if (combatAction?.executable !== true) return
            combatAction.disabled = combatAction.disabled !== true
            this.tools.invalidate({refreshing:true})
            this.refresh()
            return
        }

        if (action === "open-combatant-sheet") {
            this.openCombatantWindow(Number(button.dataset.index))
            return
        }

        if (action === "import-selected") {
            if (this.scene) {
                if (globalThis.canvas?.scene?.id!==this.scene.id) {
                    ui.notifications?.warn("Сначала обновите снимок сцены.")
                    return
                }
                const previousCount=this.combatants.length
                const selected=new Set((globalThis.canvas?.tokens?.controlled??[]).map(token=>token.document?.id??token.id))
                for(const token of this.scene.tokens) {
                    const restored=selected.has(token.id) && this.removedTokens.get(token.id)
                    if(!restored) continue
                    this.combatants.push(restored)
                    this.removedTokens.delete(token.id)
                }
                if (this.combatants.length===previousCount) return
                this.tools.invalidate({refreshing:true})
                this.expandedCombatants.clear()
                this.refresh()
                return
            }
            const imported = FoundryActorAdapter.fromSelectedTokens()
            this.combatants.push(...distinctParticipants(imported,this.combatants))
            if(imported.length) this.tools.invalidate({refreshing:true})
            if (!imported.length) ui.notifications?.warn("Выделенные токены с акторами не найдены.")
            this.expandedCombatants.clear()
            this.refresh()
            return
        }

        if (action === "start-simulation") {
            await this.startSimulation()
            return
        }

        if (action === "stop-simulation") {
            this.controller?.cancel()
            return
        }

        if (action === "open-battle-replay") {
            this.openBattleReplayWindow()
            return
        }

        if (action === "save-preset") {
            try { localStorage.setItem(PRESET_KEY, JSON.stringify(this.buildPreset())) }
            catch { ui.notifications?.error("Пресет не поместился в локальное хранилище. Используйте экспорт JSON."); return }
            ui.notifications?.info("Пресет симулятора сохранён.")
            return
        }

        if (action === "load-preset") {
            this.loadPreset(localStorage.getItem(PRESET_KEY))
            return
        }

        if (action==="save-behavior-defaults" || action==="reset-behavior-defaults") {
            this.writingDefaults=true
            this.refresh()
            try {
                if (!globalThis.game?.settings?.set) throw Error("Недоступны настройки мира.")
                if (action==="save-behavior-defaults") {
                    await persistCombatBehaviorSettings(this.simOptions)
                    ui.notifications?.info("Настройки поведения сохранены для этого мира.")
                } else {
                    const defaults=await resetCombatBehaviorSettings()
                    if (this.closing) return
                    if (Object.keys(defaults).some(key=>defaults[key]!==this.simOptions[key])) {
                        this.tools.invalidate({refreshing:true})
                        this.simOptions=new SimulationOptions({...this.simOptions,...defaults})
                    }
                    ui.notifications?.info("Восстановлены исходные настройки поведения.")
                }
            } catch (error) {
                ui.notifications?.error("Не удалось сохранить настройки поведения. "+error.message)
            } finally {
                this.writingDefaults=false
                if (!this.closing) this.refresh()
            }
            return
        }

        if (action === "export-debug-actions") {
            await this.writeDebugActionFile()
            return
        }

        if (action === "export-json") {
            this.jsonBuffer = JSON.stringify(this.buildPreset(), null, 2)
            navigator.clipboard?.writeText?.(this.jsonBuffer).catch(() => {})
            ui.notifications?.info("JSON пресета подготовлен и скопирован, если браузер разрешил.")
            this.refresh()
            return
        }

        if (action === "import-json") {
            this.loadPreset(this.jsonBuffer)
        }
    }

    onInput(event) {
        const target = event.target
        if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLSelectElement) && !(target instanceof HTMLTextAreaElement)) return

        if (this.progress.running || this.writingDefaults) return
        if (target.dataset.spellChoice) {
            if (event.type==="change") this.updateSpellChoice(target)
            return
        }
        if (target.dataset.summon) {
            if (event.type==="change") this.updateSummon(target)
            return
        }
        if (target.dataset.hero || target.dataset.heroChoice || target.dataset.position || target.dataset.series) {
            if(event.type==="change" || target.dataset.hero==="name") {
                try { this.tools.input(target) } catch(error) { ui.notifications?.error(error.message) }
            }
            return
        }
        if (target.dataset.option) {
            this.updateOption(target,event.type)
            return
        }

        if (target.dataset.combatantField) {
            this.updateCombatant(target,event.type)
            return
        }

        if (target.dataset.actionField) {
            this.updateAction(target)
            return
        }

        if (target.dataset.control === "json") {
            this.jsonBuffer = target.value
        }
    }

    updateOption(target,eventType) {
        const key = target.dataset.option
        const previous = this.simOptions[key]
        if (target.type === "checkbox") this.simOptions[key] = target.checked
        else if (isCombatBehaviorSetting(key)) this.simOptions[key] = normalizeCombatBehaviorSettingValue(key, target.value)
        else if (["iterations", "maxRounds", "chunkSize"].includes(key)) this.simOptions[key] = clampInteger(target.value,1,key==="maxRounds"?100:key==="chunkSize"?1000:100000,this.simOptions[key])
        else this.simOptions[key] = target.value

        if (eventType==="change" && target.type==="number") target.value=String(this.simOptions[key])
        if (key==="seed" && eventType==="change") target.value=this.simOptions.seed=target.value.trim()
        if (this.simOptions[key]===previous) return
        if (key === "showDecisionReasons" && this.simOptions.showDecisionReasons) this.simOptions.showDebugRun = true
        if (key === "showDebugRun" && !this.simOptions.showDebugRun) this.simOptions.showDecisionReasons=false

        this.progress.total = this.simOptions.iterations
        this.syncOptionControl(target, key)
        const refreshing=shouldRefreshAfterOptionInput(target)
        this.tools.invalidate({refreshing})
        if (refreshing) this.refresh()
        else if (key==="iterations") this.syncProgress()
    }

    syncOptionControl(target, key) {
        if (isCombatBehaviorSetting(key)) {
            const label=target.closest?.(".ttg-sim-slider")
            if (label && BEHAVIOR_INTELLIGENCE_KEYS.has(key)) label.title=intelligenceHint(this.simOptions,key)
            const output = label?.querySelector?.("output")
            if (output) output.textContent = formatCombatBehaviorSettingValue(key, this.simOptions[key])
        }
    }

    syncProgress() {
        const root=this.element?.querySelector?.(".ttg-sim-progress")
        if (!root) return
        const {completed,total,percent}=this.progress
        root.querySelector("strong").textContent = completed+" / "+total
        root.querySelector("span").textContent = formatPercent(percent)
        root.querySelector(".ttg-sim-progress__bar > div").style.width=percent+"%"
    }

    syncGuardianWearers(update=true) {
        // Bind to an individual copy. Removing the row must not accidentally
        // reassign its amulet when a document is imported again later.
        for (let i=0;i<this.combatants.length;i++) {
            const guard=this.combatants[i]
            if (!isShieldGuardian(guard)) continue
            const current=guard.srd.guardianWearer
            const field=update && this.element?.querySelector?.('[data-combatant-field="guardianWearer"][data-index="'+i+'"]')
            if (!current && !field) continue
            const choices=wearerChoices(this,guard)
            if (current && !choices.has(current)) delete guard.srd.guardianWearer
            if (field) field.innerHTML=wearerOptions(choices,guard.srd.guardianWearer)
        }
    }

    updateCombatant(target,eventType="change") {
        const combatant = this.combatants[Number(target.dataset.index)]
        if (!combatant) return
        const key = target.dataset.combatantField
        if (key==="guardianWearer") {
            if (eventType!=="change" || this.progress.running || !isShieldGuardian(combatant)) return
            const current=combatant.srd.guardianWearer || ""
            if (target.value===current) return
            if (target.value && !wearerChoices(this,combatant).has(target.value)) {
                target.value=current
                return
            }
            if (target.value) combatant.srd.guardianWearer=target.value
            else delete combatant.srd.guardianWearer
            this.tools.invalidate()
            return
        }
        if (key==="resistanceArmor") {
            if (eventType==="change" && !this.progress.running &&
                changeResistanceArmor(combatant.srd?.wards?.resistanceArmor,target.value)) this.tools.invalidate()
            return
        }
        const previous=combatant[key]
        if (key==="maxHP") {
            this.hpEdits??=new WeakMap()
            const before=this.hpEdits.get(target)??{current:combatant.currentHP,max:combatant.maxHP}
            if (eventType==="input") this.hpEdits.set(target,before)
            else this.hpEdits.delete(target)
            const factor=getExhaustionLevel(combatant)>=4?2:1
            const adjustment=(combatant.hpAdjustment || 0)*(factor-1)
            const minimum=Math.max(1,Math.ceil((1+adjustment)/factor))
            const maximum=Math.min(9999,Math.floor((9999+adjustment)/factor))
            const max=clampInteger(target.value,minimum,maximum,previous)
            if (eventType==="change") target.value=String(max)
            if (max===previous) return
            combatant.baseMaxHP=max*factor-adjustment
            combatant.maxHP=max
            combatant.currentHP=before.current===before.max?max:Math.min(before.current,max)
        } else if (["quantity","AC"].includes(key)) {
            combatant[key]=clampInteger(target.value,1,key==="AC"?60:99,previous)
            if (eventType==="change") target.value=String(combatant[key])
        } else combatant[key]=target.value
        if (eventType==="change" && (key==="team" || key==="quantity" || key==="name")) this.syncGuardianWearers()
        if (combatant[key]!==previous) this.tools.invalidate()
    }

    updateSpellChoice(target) {
        if (this.progress.running) return
        const {index,actionIndex,spellChoice}=target.dataset
        const actor=this.combatants[Number(index)]
        const action=actor?.actions?.[Number(actionIndex)]
        if (changeSpellChoice(action,spellChoice,target.value,actor,target.dataset.member,this.combatants,this.scene?.objects)) this.tools.invalidate()
        else if (target.dataset.member!=null && target.defaultValue!=null) target.value=target.defaultValue
    }

    updateSummon(target) {
        const i=Number(target.dataset.index),j=Number(target.dataset.actionIndex)
        const actor=this.combatants[i],action=actor?.actions?.[j]
        if (this.progress.running || !changeSummon(actor,action,target.dataset.summon,target.value)) return
        this.tools.invalidate()
        const panel=target.closest?.(".ttg-summon-options")
        if (panel && ["summonCount","summonElement"].includes(target.dataset.summon)) {
            const card=panel.parentElement
            panel.outerHTML=summonOptions(actor,action,i,j,this.scene,escapeHtml)
            card?.querySelector?.('[data-summon="'+target.dataset.summon+'"]')?.focus?.({preventScroll:true})
        }
    }

    updateAction(target) {
        const combatant = this.combatants[Number(target.dataset.index)]
        if (!combatant) return
        const original=combatant.actions[0]
        const previous=original?.[target.dataset.actionField]
        combatant.actions[0] ??= FoundryActorAdapter.fromManualRow({ name: combatant.name }, combatant.team).actions[0]

        const key = target.dataset.actionField
        if (["attackBonus", "saveDC"].includes(key)) {
            const value = Number(target.value) || 0
            combatant.actions[0][key] = value
            if (key === "attackBonus" && Array.isArray(combatant.actions[0].attacks)) {
                for (const attack of combatant.actions[0].attacks) attack.attackBonus = value
            }
        } else {
            combatant.actions[0][key] = target.value
            if (key === "damageFormula" && Array.isArray(combatant.actions[0].attacks) && combatant.actions[0].attacks.length === 1) {
                combatant.actions[0].attacks[0].damageFormula = target.value
            }
        }
        if (!original || previous!==original[key]) this.tools.invalidate()
    }

    async startSimulation() {
        if (this.progress.running || this.writingDefaults) return
        // Unalerted opposition on the map is valid. An absent side isn't a fight.
        const present=team=>this.combatants.some(t=>t.team===team && !t.excluded && !t.dead &&
            (t.currentHP>0 || team==="party" && this.simOptions.useDeathSaves && t.lifeState==="unstable"))
        if (!present("party") || !present("enemy")) {
            this.tools.invalidate()
            ui.notifications?.warn("Для симуляции нужны хотя бы один участник группы и один противник. Проверьте состав и исключения.")
            return
        }
        this.closing=false
        this.events=[]
        this.controller?.cancel()

        const simulator = new EncounterSimulator({
            combatants: this.combatants,
            scene: this.scene,
            options: this.simOptions
        })

        this.summary = null
        this.debugLog = []
        this.battleReplayWindow?.updateData({ combatants: this.combatants, debugLog: this.debugLog })
        this.progress = {
            running: true,
            completed: 0,
            total: this.simOptions.iterations,
            percent: 0,
            cancelled: false
        }
        this.refresh()

        try {
            const controller=this.controller=new SeriesController({
                simulator,workerCount:this.tools.workerCount,progressSummary:false,
                onProgress: progress => {
                    if(this.closing || controller!==this.controller) return
                    this.progress={...progress,running:true}
                    this.syncProgress()
                }
            })
            const progress=await controller.start()
            if (this.closing || controller!==this.controller) return
            this.progress={...progress,running:false}
            this.summary=progress.completed ? progress.summary : null
            if (progress.completed && !controller.received[this.tools.number-1]) this.tools.number=controller.firstRun
            if (progress.completed && !progress.cancelled && this.simOptions.showDebugRun) {
                this.refresh()
                if(!await this.tools.replayAsync("best")) return
            }
            this.refresh()
        } catch(error) {
            if(this.closing) return
            this.progress.running=false
            ui.notifications?.error(error.message)
            this.refresh()
        }
    }

    buildPreset() {
        return {
            version: this.scene ? 2 : 1,
            ...(this.scene && this.removedTokens.size?{removedTokens:[...this.removedTokens.values()]}:{}),
            scene: this.scene,
            workerCount: this.tools.workerCount,
            options: this.simOptions,
            combatants: this.combatants
        }
    }

    buildDebugActionSnapshot(reason = "manual") {
        return {
            version: 1,
            reason,
            moduleId: MODULE_ID,
            world: {
                id: game.world?.id ?? "",
                title: game.world?.title ?? ""
            },
            scene: {
                id: this.scene?.id ?? "",
                name: this.scene?.name ?? ""
            },
            generatedAt: new Date().toISOString(),
            options: this.simOptions,
            progress: this.progress,
            summary: this.summary,
            debugLog: this.debugLog,
            combatants: this.combatants.map(serializeCombatantDebug)
        }
    }

    async writeDebugActionFile({ silent = false, reason = "manual" } = {}) {
        const snapshot = this.buildDebugActionSnapshot(reason)
        const json = JSON.stringify(snapshot, null, 2)
        const directory = "rebreya-gen-debug"
        const filename = `encounter-actions-${sanitizeFilePart(game.world?.id || "world")}-${Date.now()}.json`

        const FilePicker = globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker
        if (typeof FilePicker?.upload === "function" && typeof File !== "undefined") {
            if (typeof FilePicker.createDirectory === "function") {
                await FilePicker.createDirectory("data", directory).catch(() => {})
            }
            const file = new File([json], filename, { type: "application/json" })
            await FilePicker.upload("data", directory, file, {}, { notify: false })
            if (!silent) ui.notifications?.info(`Отчёт сохранён в Data/${directory}/${filename}`)
            return `Data/${directory}/${filename}`
        }

        const saveDataToFile = globalThis.foundry?.utils?.saveDataToFile ?? globalThis.saveDataToFile
        if (typeof saveDataToFile === "function") {
            saveDataToFile(json, "application/json", filename)
            if (!silent) ui.notifications?.info("Отладочный отчёт подготовлен к скачиванию.")
            return filename
        }

        this.jsonBuffer = json
        if (!silent) ui.notifications?.info("Отладочный отчёт доступен на панели JSON.")
        this.refresh()
        return ""
    }

    loadPreset(rawValue) {
        if (!rawValue) {
            ui.notifications?.warn("Сохранённый пресет не найден.")
            return
        }

        try {
            const data=readPreset(rawValue,globalThis.game?.user?.isGM)
            const options=new SimulationOptions(withBehaviorDefaults(data.options))
            this.scene=data.scene
            this.combatants=distinctParticipants(data.combatants,[...data.removedTokens.values()])
            this.removedTokens=data.removedTokens
            this.tools.workerCount=data.workerCount
            this.importWarnings=data.scene?.warnings??[]
            this.simOptions=options
            this.tools.reset()
            ui.notifications?.info("Пресет симулятора загружен.")
            this.refresh()
        } catch (error) {
            console.warn(`${MODULE_ID} | Failed to import simulator preset.`, error)
            ui.notifications?.warn("JSON пресета не удалось прочитать.")
        }
    }

    refresh() {
        this.render({ force: true })
    }

    openCombatantWindow(index) {
        const combatant = this.combatants[index]
        if (!combatant) return
        const app = new CombatantAbilityWindow(combatant, {
            id: `${APP_ID}-combatant-${index}`
        })
        app.render(true)
    }

    replayData() {
        const scene = this.controller?.input?.scene ?? this.scene
        if (this.events.length && (scene || this.events[0]?.tokens)) {
            return {scene,events:this.events,debugLog:this.events.map(frameLabel),combatants:this.controller?.input?.combatants ?? this.combatants}
        }
        return {combatants:this.controller?.input?.combatants ?? this.combatants,debugLog:this.debugLog}
    }

    createBattleReplayWindow() {
        return new BattleReplayWindow(
            this.replayData(),
            {
                id: `${APP_ID}-battle-replay`
            }
        )
    }

    openBattleReplayWindow() {
        if (this.battleReplayWindow?.rendered) {
            this.battleReplayWindow.updateData(this.replayData())
            this.battleReplayWindow.bringToFront?.()
            return this.battleReplayWindow
        }

        this.battleReplayWindow = this.createBattleReplayWindow()
        this.battleReplayWindow.render(true)
        return this.battleReplayWindow
    }
}

class BattleReplayWindow extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: `${APP_ID}-battle-replay`,
        classes: [MODULE_ID, "rebreya-battle-replay-window"],
        tag: "section",
        window: {
            title: "Просмотр боя",
            icon: "fa-solid fa-map-location-dot",
            resizable: true
        },
        position: {
            width: 1320,
            height: 820
        }
    }

    constructor({ combatants = [], debugLog = [],scene=null,events=[] } = {}, appOptions = {}) {
        super({
            ...appOptions,
            position: {
                ...battleReplayWindowPosition(),
                ...(appOptions.position ?? {})
            }
        })
        this.combatants = combatants
        this.debugLog = debugLog
        this.scene=scene
        this.events=events
        this.frameIndex = 0
        this.zoom = 1
        this.root = null
        this.panState = null
    }

    async _renderHTML() {
        const root = document.createElement("div")
        root.className = "ttg-battle-window"
        root.innerHTML = this.renderContent()
        root.addEventListener("click", event => this.onClick(event))
        root.addEventListener("wheel", event => this.onWheel(event), { passive: false })
        root.addEventListener("pointerdown", event => this.onPointerDown(event))
        root.addEventListener("pointermove", event => this.onPointerMove(event))
        root.addEventListener("pointerup", event => this.onPointerUp(event))
        root.addEventListener("pointercancel", event => this.onPointerUp(event))
        return root
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result)
        this.root = result
        queueReplayCallback(() => this.scrollActiveIntoView())
    }

    renderContent() {
        const replay = this.currentReplay()
        const currentLine = this.debugLog[replay.frameIndex] ?? ""
        return `
            <header class="ttg-battle-window__toolbar">
                <div class="ttg-battle-window__title">
                    <strong>Карта боя</strong>
                    <span data-replay-frame>${escapeHtml(this.frameLabel())}</span>
                </div>
                <div class="ttg-battle-window__buttons">
                    <button type="button" class="ttg-icon-button" data-action="battle-frame-start" title="К началу">
                        <i class="fa-solid fa-backward-fast"></i>
                    </button>
                    <button type="button" class="ttg-icon-button" data-action="battle-frame-prev" title="Назад">
                        <i class="fa-solid fa-chevron-left"></i>
                    </button>
                    <button type="button" class="ttg-icon-button" data-action="battle-frame-next" title="Вперёд">
                        <i class="fa-solid fa-chevron-right"></i>
                    </button>
                    <button type="button" class="ttg-icon-button" data-action="battle-frame-end" title="К концу">
                        <i class="fa-solid fa-forward-fast"></i>
                    </button>
                    <span class="ttg-battle-window__divider"></span>
                    <button type="button" class="ttg-icon-button" data-action="battle-zoom-out" title="Уменьшить">
                        <i class="fa-solid fa-magnifying-glass-minus"></i>
                    </button>
                    <button type="button" class="ttg-icon-button" data-action="battle-zoom-reset" title="Сбросить масштаб">
                        <span data-replay-zoom>${escapeHtml(this.zoomLabel())}</span>
                    </button>
                    <button type="button" class="ttg-icon-button" data-action="battle-zoom-in" title="Увеличить">
                        <i class="fa-solid fa-magnifying-glass-plus"></i>
                    </button>
                </div>
            </header>
            ${this.scene?`<small>Золотой контур — ход участника, белый — видимые ему цели. Оранжевая дверь закрыта, зелёная открыта.</small>`:""}
            <div class="ttg-battle-window__line" data-replay-line>${escapeHtml(currentLine || "Нет строки debug для текущего кадра.")}</div>
            <div class="ttg-battle-window__map-scroll" data-replay-scroll>
                <div class="ttg-battle-map ttg-battle-window__map" data-replay-map style="${this.mapStyle()}">
                    ${this.renderMapContent(replay)}
                </div>
            </div>
            <ol class="ttg-sim-debug-log ttg-battle-window__log" data-replay-log>
                ${this.renderLogItems(replay.frameIndex)}
            </ol>
        `
    }

    updateData({ combatants = this.combatants, debugLog = this.debugLog, scene=null,events=[] } = {}) {
        this.scene=scene
        this.events=events
        if (events.length) this.frameIndex=0
        this.combatants = combatants
        this.debugLog = debugLog
        this.frameIndex = this.clampFrame(this.frameIndex)
        this.updateReplayDom()
    }

    currentReplay() {
        if (this.events.length) {
            const event=this.events[this.frameIndex]
            if (this.scene) return {frameIndex:this.frameIndex,event}
            return {frameIndex:this.frameIndex,event,activeId:event?.actorId ?? "",
                tokens:event?.tokens ?? [],auras:event?.auras ?? [],templates:event?.template?[event.template]:[]}
        }
        return buildBattleReplay(this.combatants, this.debugLog, this.frameIndex)
    }

    frameLabel() {
        const total = this.debugLog.length
        return total ? `${this.frameIndex + 1} / ${total}` : "0 / 0"
    }

    zoomLabel() {
        return `${Math.round(this.zoom * 100)}%`
    }

    cellPixels() {
        return BATTLE_CELL_PIXELS * this.zoom
    }

    mapPixels() {
        return BATTLE_MAP_CELLS * this.cellPixels()
    }

    mapStyle() {
        if (this.scene) return `width:${this.scene.bounds.width*this.cellPixels()}px;height:${this.scene.bounds.height*this.cellPixels()}px;`
        const pixels = this.mapPixels()
        return `width: ${pixels}px; height: ${pixels}px; background-image: url('${escapeAttribute(BATTLE_MAP_URL)}');`
    }

    renderTokens(replay = this.currentReplay()) {
        return replay.tokens.filter(token=>!token.excluded).map(token => renderBattleToken(token, replay.activeName, this.cellPixels(),replay.activeId)).join("")
    }

    renderMapContent(replay = this.currentReplay()) {
        if(this.scene && replay.event) return sceneFrame(this.scene,replay.event)
        return `${this.renderOverlays(replay)}${this.renderTokens(replay)}`
    }

    renderOverlays(replay = this.currentReplay()) {
        const rows = [
            ...replay.auras.map(aura => renderBattleAura(aura, this.cellPixels())),
            ...replay.templates.map(template => renderBattleTemplate(template, this.cellPixels()))
        ].filter(Boolean)
        if (!rows.length) return ""
        const pixels = this.mapPixels()
        return `
            <svg class="ttg-battle-overlays" viewBox="0 0 ${pixels} ${pixels}" width="${pixels}" height="${pixels}" aria-hidden="true">
                ${rows.join("")}
            </svg>
        `
    }

    renderLogItems(activeFrame = this.frameIndex) {
        return this.debugLog.map((line, index) => `
            <li class="${index === activeFrame ? "is-active" : ""}">
                <span>${index + 1}</span>
                <code>${escapeHtml(line)}</code>
            </li>
        `).join("")
    }

    onClick(event) {
        const button = event.target?.closest?.("[data-action]")
        if (!button) return

        const action = button.dataset.action
        event.preventDefault()

        if (action?.startsWith("battle-frame-")) {
            this.onReplayAction(action)
            return
        }

        if (action === "battle-zoom-in") this.zoomBy(BATTLE_REPLAY_ZOOM_STEP)
        else if (action === "battle-zoom-out") this.zoomBy(-BATTLE_REPLAY_ZOOM_STEP)
        else if (action === "battle-zoom-reset") this.setZoom(1)
    }

    onWheel(event) {
        if (!event.target?.closest?.("[data-replay-scroll]")) return
        event.preventDefault()
        this.zoomBy(event.deltaY < 0 ? BATTLE_REPLAY_ZOOM_STEP : -BATTLE_REPLAY_ZOOM_STEP, event)
    }

    onPointerDown(event) {
        if (event.button !== 0) return
        const scroller = event.target?.closest?.("[data-replay-scroll]")
        if (!scroller) return
        event.preventDefault()
        scroller.setPointerCapture?.(event.pointerId)
        scroller.classList?.add("is-panning")
        this.panState = {
            pointerId: event.pointerId,
            scroller,
            startX: event.clientX,
            startY: event.clientY,
            scrollLeft: Number(scroller.scrollLeft) || 0,
            scrollTop: Number(scroller.scrollTop) || 0
        }
    }

    onPointerMove(event) {
        if (!this.panState || this.panState.pointerId !== event.pointerId) return
        event.preventDefault()
        const { scroller, startX, startY, scrollLeft, scrollTop } = this.panState
        scroller.scrollLeft = scrollLeft - (event.clientX - startX)
        scroller.scrollTop = scrollTop - (event.clientY - startY)
    }

    onPointerUp(event) {
        if (!this.panState || this.panState.pointerId !== event.pointerId) return
        const { scroller } = this.panState
        scroller.releasePointerCapture?.(event.pointerId)
        scroller.classList?.remove("is-panning")
        this.panState = null
    }

    onReplayAction(action) {
        if (action === "battle-frame-start") return this.goToFrame(0)
        if (action === "battle-frame-prev") return this.goToFrame(this.frameIndex - 1)
        if (action === "battle-frame-next") return this.goToFrame(this.frameIndex + 1)
        if (action === "battle-frame-end") return this.goToFrame(this.debugLog.length - 1)
        return false
    }

    goToFrame(frameIndex) {
        const nextFrame = this.clampFrame(frameIndex)
        if (this.frameIndex === nextFrame) return false
        const previousFrame=this.frameIndex
        this.frameIndex = nextFrame
        this.updateReplayDom({previousFrame})
        return true
    }

    setZoom(value, anchorEvent = null) {
        const nextZoom = clampReplayZoom(value)
        if (nextZoom === this.zoom) return false

        const scroller = this.root?.querySelector?.("[data-replay-scroll]")
        const anchor = this.captureZoomAnchor(scroller, anchorEvent)
        this.zoom = nextZoom
        this.updateReplayDom({ scrollAnchor: anchor, previousFrame:this.frameIndex })
        return true
    }

    zoomBy(delta, anchorEvent = null) {
        return this.setZoom(this.zoom + delta, anchorEvent)
    }

    updateReplayDom({ scrollAnchor = null, previousFrame=null } = {}) {
        if (!this.root?.querySelector) return

        const replay = this.currentReplay()
        const currentLine = this.debugLog[replay.frameIndex] ?? ""
        const frameLabel = this.root.querySelector("[data-replay-frame]")
        const line = this.root.querySelector("[data-replay-line]")
        const zoom = this.root.querySelector("[data-replay-zoom]")
        const map = this.root.querySelector("[data-replay-map]")
        const log = this.root.querySelector("[data-replay-log]")

        if (frameLabel) frameLabel.textContent = this.frameLabel()
        if (line) line.textContent = currentLine || "Нет строки debug для текущего кадра."
        if (zoom) zoom.textContent = this.zoomLabel()
        if (map) {
            map.setAttribute("style", this.mapStyle())
            map.innerHTML = this.renderMapContent(replay)
        }
        if (log && previousFrame!==replay.frameIndex) {
            const before=log.children?.[previousFrame], after=log.children?.[replay.frameIndex]
            if (previousFrame!==null && before && after) {
                before.classList.remove("is-active")
                after.classList.add("is-active")
            } else log.innerHTML = this.renderLogItems(replay.frameIndex)
        }

        if (scrollAnchor) this.restoreZoomAnchor(scrollAnchor)
    }

    captureZoomAnchor(scroller, event = null) {
        if (!scroller) return null
        const rect = event ? scroller.getBoundingClientRect?.() : null
        const offsetX = rect ? event.clientX - rect.left : (Number(scroller.clientWidth) || 0) / 2
        const offsetY = rect ? event.clientY - rect.top : (Number(scroller.clientHeight) || 0) / 2
        return {
            x: ((Number(scroller.scrollLeft) || 0) + offsetX) / this.zoom,
            y: ((Number(scroller.scrollTop) || 0) + offsetY) / this.zoom,
            offsetX,
            offsetY
        }
    }

    restoreZoomAnchor(anchor) {
        const scroller = this.root?.querySelector?.("[data-replay-scroll]")
        if (!scroller || !anchor) return
        scroller.scrollLeft = Math.max(0, anchor.x * this.zoom - anchor.offsetX)
        scroller.scrollTop = Math.max(0, anchor.y * this.zoom - anchor.offsetY)
    }

    scrollActiveIntoView() {
        this.root?.querySelector?.(".ttg-battle-token.is-active")?.scrollIntoView?.({ block: "center", inline: "center" })
    }

    clampFrame(frameIndex) {
        const maxFrame = Math.max(0, this.debugLog.length - 1)
        return Math.max(0, Math.min(maxFrame, Number(frameIndex) || 0))
    }
}

class CombatantAbilityWindow extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: `${APP_ID}-combatant`,
        classes: [MODULE_ID, "rebreya-combatant-abilities"],
        tag: "section",
        window: {
            title: "Карточка участника",
            icon: "fa-solid fa-user-shield",
            resizable: true
        },
        position: {
            width: 780,
            height: 720
        }
    }

    constructor(combatant, appOptions = {}) {
        super(appOptions)
        this.combatant = combatant
    }

    async _renderHTML() {
        const root = document.createElement("div")
        root.className = "ttg-combatant-window"
        root.innerHTML = this.renderContent()
        return root
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result)
    }

    renderContent() {
        const combatant = this.combatant
        const groups = combatantAbilityGroups(combatant)
        return `
            <header class="ttg-ability-sheet__header">
                <img class="ttg-ability-sheet__avatar" src="${escapeAttribute(combatant.img || "icons/svg/mystery-man.svg")}" alt="">
                <div>
                    <strong>${escapeHtml(combatant.name)}</strong>
                    <span>${escapeHtml(combatant.team === "enemy" ? "противник" : "персонаж игроков")}</span>
                </div>
            </header>
            <div class="ttg-ability-sheet__stats">
                ${renderDetailStat("кол-во", combatant.quantity)}
                ${renderDetailStat("HP", combatant.maxHP)}
                ${renderDetailStat("AC", combatant.AC)}
                ${renderDetailStat("иниц.", signedNumber(combatant.initiativeBonus))}
                ${renderDetailStat("проф.", signedNumber(combatant.proficiencyBonus))}
                ${renderDetailStat(combatant.team === "enemy" ? "ПО" : "ур.", combatant.team === "enemy" ? combatant.cr || "0" : combatant.level || "0")}
            </div>
            <div class="ttg-ability-sheet__sections">
                ${this.renderAbilitySection("Действия", groups.actions, entry => this.renderActionAbility(entry))}
                ${this.renderAbilitySection("Бонусные действия", groups.bonusActions, entry => this.renderActionAbility(entry))}
                ${this.renderAbilitySection("Реакции", groups.reactions, entry => this.renderActionAbility(entry))}
                ${this.renderAbilitySection("Пассивные эффекты", groups.passiveEffects, entry => this.renderEffectAbility(entry, "passive"))}
                ${this.renderAbilitySection("Активные эффекты", groups.activeEffects, entry => this.renderEffectAbility(entry, "active"))}
                ${this.renderAbilitySection("Эффекты при попадании", groups.hitEffects, entry => this.renderRiderAbility(entry))}
            </div>
        `
    }

    renderAbilitySection(title, entries = [], renderer) {
        const rows = Array.isArray(entries) ? entries : []
        return `
            <section class="ttg-ability-section">
                <header>
                    <strong>${escapeHtml(title)}</strong>
                    <span>${rows.length}</span>
                </header>
                <div class="ttg-ability-section__grid">
                    ${rows.length ? rows.map(renderer).join("") : `<p class="ttg-empty-row">Нет данных.</p>`}
                </div>
            </section>
        `
    }

    renderActionAbility(action) {
        const icon = actionIconSrc(action)
        const attacks = Array.isArray(action.attacks) ? action.attacks : []
        return `
            <article class="ttg-ability-row">
                ${renderAbilityIcon(icon, actionSheetSummary(action))}
                <div class="ttg-ability-row__body">
                    <div class="ttg-ability-row__title">
                        <strong>${escapeHtml(actionSheetName(action))}</strong>
                        <span>${escapeHtml(actionSourceLabel(action))}</span>
                    </div>
                    <div class="ttg-ability-row__meta">
                        ${abilityMetricPills(action).map(piece => `<code>${escapeHtml(piece)}</code>`).join("")}
                    </div>
                    ${attacks.length > 1 ? `
                        <div class="ttg-ability-row__attacks">
                            ${attacks.map(attack => `
                                <span>
                                    ${renderAbilityIcon(attack.sourceImg || attack.img, attack.name)}
                                    <strong>${escapeHtml(attack.name ?? action.name)}</strong>
                                    <code>${escapeHtml(formatDamageParts(attack, action))}</code>
                                </span>
                            `).join("")}
                        </div>
                    ` : ""}
                </div>
            </article>
        `
    }

    renderEffectAbility(effect, mode) {
        return `
            <article class="ttg-ability-row ttg-ability-row--compact">
                ${renderAbilityIcon(effect.sourceImg || effect.img, effect.name || effect.label)}
                <div class="ttg-ability-row__body">
                    <div class="ttg-ability-row__title">
                        <strong>${escapeHtml(effect.name || effect.label || effect.kind)}</strong>
                        <span>${escapeHtml(mode === "active" ? "активен" : "пассивно")}</span>
                    </div>
                    <div class="ttg-ability-row__meta">
                        ${effectSummary(effect).map(piece => `<code>${escapeHtml(piece)}</code>`).join("")}
                    </div>
                </div>
            </article>
        `
    }

    renderRiderAbility(rider) {
        return `
            <article class="ttg-ability-row ttg-ability-row--compact">
                ${renderAbilityIcon(rider.sourceImg || rider.img, rider.name)}
                <div class="ttg-ability-row__body">
                    <div class="ttg-ability-row__title">
                        <strong>${escapeHtml(rider.name || rider.kind)}</strong>
                        <span>${escapeHtml(rider.kind || "rider")}</span>
                    </div>
                    <div class="ttg-ability-row__meta">
                        ${riderSummary(rider).map(piece => `<code>${escapeHtml(piece)}</code>`).join("")}
                    </div>
                </div>
            </article>
        `
    }
}

async function openEncounterSimulator(seedData = {}) {
    if (!game.user?.isGM) {
        ui.notifications?.warn("Симулятор боя доступен только мастеру.")
        return null
    }

    if (activeSimulatorApp?.rendered) {
        if (seedData.party || seedData.monsters) await activeSimulatorApp.importEncounter(seedData)
        activeSimulatorApp.bringToFront()
        centerSimulatorWindow(activeSimulatorApp)
        return activeSimulatorApp
    }

    const imported = await FoundryActorAdapter.fromCalculatorRows(seedData)
    activeSimulatorApp = new EncounterSimulatorApp(imported)
    activeSimulatorApp.render(true)
    requestAnimationFrame(() => centerSimulatorWindow(activeSimulatorApp))
    return activeSimulatorApp
}

EncounterSimulatorApp.prototype.importEncounter = async function importEncounter(seedData = {}) {
    const imported = await FoundryActorAdapter.fromCalculatorRows(seedData)
    this.removedTokens.clear()
    this.scene=null
    this.combatants = distinctParticipants(imported.combatants)
    this.importWarnings = imported.warnings
    this.tools.reset()
    this.refresh()
}

function centerSimulatorWindow(app) {
    if (!app?.setPosition) return

    const margin = 44
    const width = Math.min(1180, Math.max(900, window.innerWidth - margin))
    const height = Math.min(840, Math.max(680, window.innerHeight - margin))
    const left = Math.max(8, Math.round((window.innerWidth - width) / 2))
    const top = Math.max(8, Math.round((window.innerHeight - height) / 2))

    app.setPosition({ width, height, left, top })
}

function heroWeaponNote(hero) {
    const kit=hero.srd?.choices?.weaponKit
    if (kit==="starting" || !kit && hero.level<3) return "<small>Стартовое оружие</small>"
    if (kit==="level") {
        const bonus=hero.actions?.find(a=>a.srd?.weaponBonus)?.srd.weaponBonus
        if (Number.isInteger(bonus) && bonus>=1 && bonus<=3) return "<small>Оружие +"+bonus+"</small>"
    }
    return '<small title="Используется сохранённое снаряжение. Чтобы получить новый комплект по уровню, соберите героя заново.">Оружие из снимка</small>'
}

function dangerLabel(summary) {
    if(!summary?.danger) return "ожидает расчета"
    const provisional=summary.danger.rated!==false && (summary.completed<100 || summary.timeouts || summary.noContact)
    return (provisional?"Предварительно · ":"")+summary.danger.label
}

function renderOutcomeLimits({completed,partyWins,enemyWins,timeouts,roundLimits=timeouts,noContact}) {
    if(!timeouts && !noContact) return ""
    const decided=partyWins+enemyWins
    return `<p class="ttg-muted-line">Победитель определён в ${decided} из ${completed}.
        ${decided?`Доли побед посчитаны от всех ${completed} прогонов.`:""}
        ${roundLimits?"Лимит раундов остановил бой. Проверьте путь к цели и последние ходы в повторе.":""}
        ${noContact?"При отсутствии контакта проверьте видимость и отметки участников в начале боя.":""}</p>`
}

function renderCard(label, value) {
    return `
        <article class="ttg-summary-tile">
            <span>${escapeHtml(label)}</span>
            <strong>${escapeHtml(value)}</strong>
        </article>
    `
}

const resistanceLabels={acid:"кислота",cold:"холод",fire:"огонь",force:"силовое поле",lightning:"электричество",
    necrotic:"некротическая энергия",poison:"яд",psychic:"психическая энергия",radiant:"излучение",thunder:"звук"}

const dragonLabels={white:"Белый",bronze:"Бронзовый",green:"Зелёный",gold:"Золотой",red:"Красный",
    brass:"Латунный",copper:"Медный",silver:"Серебряный",blue:"Синий",black:"Чёрный"}

const isShieldGuardian=t=>!!(t.srd?.monster?.guardianBond || t.srd?.guardianShield)

function wearerChoices(app,guard) {
    const choices=new Map()
    if (guard.team==="neutral") return choices
    const sameName=new Map()
    for(const [index,t] of app.combatants.entries()) {
        if (t===guard || t.team!==guard.team || t.excluded || t.dead) continue
        const count=copyCount(t,app.scene)
        for(let i=0;i<count;i++) {
            const name=count>1 ? t.name+" #"+(i+1) : t.name
            const id=copyId(t,i)
            const other=sameName.get(name)
            if (other) {
                choices.set(other.id,name+" · строка "+other.row)
                choices.set(id,name+" · строка "+(index+1))
            } else {
                sameName.set(name,{id,row:index+1})
                choices.set(id,name)
            }
        }
    }
    return choices
}
function wearerOptions(choices,current) {
    return '<option value="">Не указан</option>'+Array.from(choices,([id,name])=>
        '<option value="'+escapeAttribute(id)+'"'+(id===current?' selected':'')+'>'+escapeHtml(name)+'</option>').join("")
}
function renderGuardianWearer(app,guard,index) {
    if (!isShieldGuardian(guard)) return ""
    return '<label class="ttg-sim-detail-note">Носитель амулета (для всех копий щитостража) '+
        '<select data-combatant-field="guardianWearer" data-index="'+index+'"'+(app.progress.running?' disabled':'')+'>'+
        wearerOptions(wearerChoices(app,guard),guard.srd.guardianWearer)+'</select></label>'
}

function renderResistanceArmor(ward,index,running) {
    if (!ward) return ""
    const scale=ward.origin===dragonScaleSource
    const label=scale?"<strong>Доспех из драконьей чешуи</strong>":"<strong>Доспех сопротивления</strong>"
    const dragon=key=>dragonLabels[key]+" · "+resistanceLabels[dragonResistance[key]]
    if (ward.mode==="fixed") {
        const name=scale && ward.dragon?dragon(ward.dragon):resistanceLabels[ward.type]
        return `<p class="ttg-sim-detail-note">${label} · ${escapeHtml(name)} (из предмета)</p>`
    }
    const value=scale ? ward.dragon ?? "unset" : ward.mode==="automatic" ? "auto" : ward.type
    const option=(key,name)=>`<option value="${key}"${value===key?" selected":""}>${escapeHtml(name)}</option>`
    const options=scale ?
        option("unset","Не задано")+Object.keys(dragonResistance).map(k=>option(k,dragon(k))).join("") :
        option("auto","к10 = "+(resistanceTypes.indexOf(ward.rolled)+1)+" · "+resistanceLabels[ward.rolled])+
            resistanceTypes.map(k=>option(k,resistanceLabels[k])).join("")
    return `<label class="ttg-sim-detail-note">${label}
        <select data-combatant-field="resistanceArmor" data-index="${index}"${running?" disabled":""}>
            ${options}
        </select>
    </label>`
}

function renderDetailStat(label, value) {
    return `
        <span class="ttg-sim-detail-stat">
            <small>${escapeHtml(label)}</small>
            <strong>${escapeHtml(value ?? "-")}</strong>
        </span>
    `
}

function combatantAbilityGroups(combatant) {
    const groups = combatant?.abilityGroups ?? {}
    const actions = Array.isArray(combatant?.actions) ? combatant.actions : []
    return {
        actions: Array.isArray(groups.actions) ? groups.actions : actions.filter(action => (action.actionSlot || "action") === "action"),
        bonusActions: Array.isArray(groups.bonusActions) ? groups.bonusActions : actions.filter(action => action.actionSlot === "bonus"),
        reactions: Array.isArray(groups.reactions) ? groups.reactions : actions.filter(action => action.actionSlot === "reaction"),
        passiveEffects: Array.isArray(groups.passiveEffects) ? groups.passiveEffects : (combatant?.passiveEffects ?? []),
        activeEffects: Array.isArray(groups.activeEffects) ? groups.activeEffects : (combatant?.activeEffects ?? []),
        hitEffects: Array.isArray(groups.hitEffects) ? groups.hitEffects : (combatant?.riders ?? [])
    }
}

function renderAbilityIcon(src, title = "") {
    const image = src || "icons/svg/d20-grey.svg"
    return `
        <span class="ttg-ability-icon" title="${escapeAttribute(title)}">
            <img src="${escapeAttribute(image)}" alt="">
        </span>
    `
}

function abilityMetricPills(action) {
    const pieces = [actionSlotLabel(action.actionSlot), actionMechanicSummary(action)]
    if (action.type === "attack" && Number.isFinite(Number(action.attackBonus))) pieces.push(`атака ${signedNumber(action.attackBonus)}`)
    if (action.type === "save") pieces.push(`DC ${action.saveDC ?? "?"} ${String(action.saveAbility ?? "").toUpperCase()}`)
    if (action.damageFormula) pieces.push(formatDamageParts(action))
    if (action.healingFormula) pieces.push(`лечение ${action.healingFormula}`)
    if (action.targetCount > 1) pieces.push(`${action.targetCount} цели`)
    if (action.recharge) pieces.push(`перезарядка ${action.recharge}-6`)
    if (action.uses > 0) pieces.push(`${action.usesRemaining ?? 0}/${action.uses}`)
    if (action.consumesSpellSlot) pieces.push(`ячейка ${action.spellLevel || 1}`)
    return [...new Set(pieces.filter(Boolean))]
}

function effectSummary(effect = {}) {
    const pieces = []
    if (effect.kind) pieces.push(effect.kind)
    if (effect.damageBonus) pieces.push(`урон ${signedNumber(effect.damageBonus)}`)
    if (effect.attackPenalty) pieces.push(`атака ${signedNumber(effect.attackPenalty)}`)
    if (effect.requiresHeavy) pieces.push("тяжелое оружие")
    if (effect.grantsAdvantage) pieces.push("преимущество")
    if (effect.grantsAttackersAdvantage) pieces.push("ответное преимущество")
    if (effect.saveAbility) pieces.push(`${String(effect.saveAbility).toUpperCase()} DC ${effect.dc || 10}`)
    if (effect.restoreFormula) pieces.push(`подъем ${effect.restoreFormula} HP`)
    if (effect.remainingRounds) pieces.push(`${effect.remainingRounds} р.`)
    if (Array.isArray(effect.resistances) && effect.resistances.length) pieces.push(`сопр. ${effect.resistances.join(", ")}`)
    return pieces
}

function riderSummary(rider = {}) {
    const pieces = []
    if (rider.trigger) pieces.push(rider.trigger === "damage-hit" ? "при уроне" : "при попадании")
    if (rider.damageFormula) pieces.push(`${rider.damageFormula} ${rider.damageType || ""}`.trim())
    if (rider.oncePerTurn) pieces.push("1/ход")
    if (rider.consumesSpellSlot) pieces.push(`ячейка ${rider.spellLevel || 1}+`)
    return pieces
}

const CONDITION_LABELS = {
    blinded: "Ослеплён", charmed: "Очарован", deafened: "Оглох", exhaustion: "Истощение",
    frightened: "Испуган", grappled: "Схвачен", incapacitated: "Недееспособен", invisible: "Невидим",
    paralyzed: "Парализован", petrified: "Окаменел", poisoned: "Отравлен", prone: "Сбит с ног",
    restrained: "Скован", stunned: "Ошеломлён", unconscious: "Без сознания"
}

const CONDITION_EFFECT_LABELS = {
    blinded: "помеха атак; атаки по цели с преимуществом", charmed: "не атакует источник", deafened: "отслеживается; применимого боевого правила нет",
    exhaustion: "штраф зависит от уровня", frightened: "помеха атак; не приближается к источнику", grappled: "скорость 0",
    incapacitated: "не может действовать", invisible: "атаки с преимуществом; по цели с помехой", paralyzed: "не действует; авто-провал STR/DEX; мили-крит",
    petrified: "не действует; сопротивление урону", poisoned: "помеха атак", prone: "ползёт; помеха атак", restrained: "скорость 0; помеха атак и DEX",
    stunned: "не действует; авто-провал STR/DEX", unconscious: "не действует; авто-провал STR/DEX; мили-крит"
}

function renderConditionSummary(condition = {}) {
    const pieces = [CONDITION_LABELS[condition.id] ?? condition.id ?? "Неизвестно"]
    if (CONDITION_EFFECT_LABELS[condition.id]) pieces.push(CONDITION_EFFECT_LABELS[condition.id])
    if (condition.id === "exhaustion" && condition.level) pieces.push(`ур. ${condition.level}`)
    if (condition.sourceCombatantId) pieces.push(`источник ${condition.sourceCombatantId}`)
    if (condition.remainingRounds > 0) pieces.push(`${condition.remainingRounds} раунд.`)
    if (condition.endSave) pieces.push(`${condition.endSave.ability.toUpperCase()} СЛ ${condition.endSave.dc} в конце хода`)
    if (condition.supported === false) pieces.push("не поддерживается")
    return escapeHtml(pieces.join(" · "))
}

function serializeCombatantDebug(combatant) {
    return {
        id: combatant.id,
        baseId: combatant.baseId,
        actorId: combatant.actorId,
        tokenId: combatant.tokenId,
        name: combatant.name,
        team: combatant.team,
        img: combatant.img,
        quantity: combatant.quantity,
        maxHP: combatant.maxHP,
        currentHP: combatant.currentHP,
        AC: combatant.AC,
        initiativeBonus: combatant.initiativeBonus,
        proficiencyBonus: combatant.proficiencyBonus,
        saveBonuses: combatant.saveBonuses,
        abilityMods: combatant.abilityMods,
        speed: combatant.speed,
        movement: combatant.movement,
        position: combatant.position,
        size: combatant.size,
        level: combatant.level,
        cr: combatant.cr,
        spellSlots: combatant.spellSlots,
        resistances: combatant.resistances,
        vulnerabilities: combatant.vulnerabilities,
        immunities: combatant.immunities,
        conditions: combatant.conditions,
        conditionImmunities: combatant.conditionImmunities,
        passiveEffects: combatant.passiveEffects,
        activeEffects: combatant.activeEffects,
        abilityGroups: combatant.abilityGroups,
        excluded: combatant.excluded,
        warnings: combatant.warnings,
        actions: (combatant.actions ?? []).map(serializeActionDebug),
        riders: (combatant.riders ?? []).map(serializeRiderDebug)
    }
}

function serializeActionDebug(action) {
    return {
        id: action.id,
        name: action.name,
        type: action.type,
        actionSlot: action.actionSlot,
        img: action.img,
        sourceImg: action.sourceImg,
        sourceId: action.sourceId,
        sourceUuid: action.sourceUuid,
        sourceName: action.sourceName,
        attackBonus: action.attackBonus,
        saveDC: action.saveDC,
        saveAbility: action.saveAbility,
        conditionPayload: action.conditionPayload,
        damageFormula: action.damageFormula,
        damageType: action.damageType,
        damageParts: action.damageParts,
        healingFormula: action.healingFormula,
        targetCount: action.targetCount,
        range: action.range,
        reach: action.reach,
        isAoE: action.isAoE,
        aoeShape: action.aoeShape,
        areaSize: action.areaSize,
        areaWidth: action.areaWidth,
        aoeAngle: action.aoeAngle,
        areaOrigin: action.areaOrigin,
        uses: action.uses,
        usesRemaining: action.usesRemaining,
        recharge: action.recharge,
        resourceLabel: action.resourceLabel,
        spellLevel: action.spellLevel,
        requiresSpellSlot: action.requiresSpellSlot,
        consumesSpellSlot: action.consumesSpellSlot,
        legendaryCost: action.legendaryCost,
        reaction: action.reaction,
        supportStatus: action.supportStatus,
        executable: action.executable,
        effect: action.effect,
        tags: action.tags,
        attacks: (action.attacks ?? []).map(serializeAttackDebug),
        components: (action.components ?? []).map(serializeActionDebug),
        alternatives: (action.alternatives ?? []).map(serializeActionDebug)
    }
}

function serializeAttackDebug(attack) {
    return {
        name: attack.name,
        attackBonus: attack.attackBonus,
        damageFormula: attack.damageFormula,
        damageType: attack.damageType,
        damageParts: attack.damageParts,
        reach: attack.reach,
        img: attack.img,
        sourceImg: attack.sourceImg,
        sourceId: attack.sourceId,
        sourceUuid: attack.sourceUuid,
        sourceName: attack.sourceName,
        tags: attack.tags
    }
}

function serializeRiderDebug(rider) {
    return {
        id: rider.id,
        name: rider.name,
        kind: rider.kind,
        trigger: rider.trigger,
        spellLevel: rider.spellLevel,
        damageFormula: rider.damageFormula,
        damageType: rider.damageType,
        oncePerTurn: rider.oncePerTurn,
        consumesSpellSlot: rider.consumesSpellSlot,
        img: rider.img,
        sourceImg: rider.sourceImg,
        sourceId: rider.sourceId,
        sourceUuid: rider.sourceUuid,
        sourceName: rider.sourceName,
        tags: rider.tags
    }
}

function primaryActionIconEntry(action) {
    const src = actionIconSrc(action)
    if (!src) return null
    return {
        src,
        title: actionSheetSummary(action)
    }
}

function actionIconSrc(action) {
    if (!action) return ""
    if (action.sourceImg || action.img) return action.sourceImg || action.img
    const attack = (action.attacks ?? []).find(entry => entry?.img || entry?.sourceImg)
    if (attack) return attack.sourceImg || attack.img
    const component = (action.components ?? []).map(actionIconSrc).find(Boolean)
    if (component) return component
    return (action.alternatives ?? []).map(actionIconSrc).find(Boolean) ?? ""
}

function actionMechanicSummary(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    if (tags.includes("sleep")) return `Sleep · ${action.damageFormula || "5d8"} HP`
    if (tags.includes("multiattack")) return `${action.attacks?.length || 1} ${attackPlural(action.attacks?.length || 1)}`
    if (action?.type === "attack") {
        const attacks = Array.isArray(action.attacks) && action.attacks.length ? action.attacks.length : 1
        return attacks > 1 ? `${attacks} ${attackPlural(attacks)}` : "1 удар"
    }
    if (action?.type === "save") return `DC ${action.saveDC ?? "?"}`
    if (action?.type === "heal") return "лечение"
    if (action?.type === "damage") return "урон"
    if (action?.type === "reaction") return "реакция"
    if (action?.type === "control") return "контроль"
    return actionTypeLabel(action?.type)
}

function sanitizeFilePart(value) {
    return String(value ?? "world")
        .replace(/[^a-z0-9_-]+/gi, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "world"
}

function actionTypeLabel(type) {
    if (type === "attack") return "атака"
    if (type === "save") return "спасбросок"
    if (type === "heal") return "лечение"
    if (type === "damage") return "урон"
    if (type === "control") return "контроль"
    return type || "действие"
}

function actionSlotLabel(slot) {
    if (slot === "bonus") return "бонусное действие"
    if (slot === "reaction") return "реакция"
    if (slot === "legendary") return "легендарное"
    if (slot === "lair") return "логово"
    return "действие"
}

function actionSourceLabel(action) {
    const tags = Array.isArray(action.tags) ? action.tags : []
    if (tags.includes("multiattack")) return "мультиатака"
    if (tags.includes("extraAttack")) return "доп. атака"
    if (tags.includes("spell")) return "заклинание"
    if (tags.includes("weaponAttack")) return "оружие"
    return "из актора"
}

function actionSheetSummary(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    const name = actionSheetName(action)
    if (tags.includes("multiattack")) return name
    if (action?.type === "attack") {
        const attacks = Array.isArray(action.attacks) && action.attacks.length ? action.attacks.length : 1
        return attacks > 1 ? `${name}, ${attacks} ${attackPlural(attacks)}` : name
    }
    if (action?.type === "save") return `${name}, DC ${action.saveDC ?? "?"}`
    if (action?.type === "heal") return `${name}, лечение`
    if (action?.type === "damage") return `${name}, урон`
    return name
}

function actionSheetName(action) {
    const raw = action?.sourceName || action?.name || actionTypeLabel(action?.type)
    return String(raw).replace(/\s+\(\d+\s+атак[аи]?\)$/iu, "").trim()
}

function attackPlural(count) {
    const mod10 = count % 10
    const mod100 = count % 100
    if (mod10 === 1 && mod100 !== 11) return "атака"
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "атаки"
    return "атак"
}

function actionPlanCondition(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    const pieces = []
    if (action?.recharge) pieces.push(`сначала, если перезаряжено ${action.recharge}-6`)
    if (action?.uses > 0) pieces.push("пока есть заряды")
    if (action?.consumesSpellSlot) pieces.push(`если есть ячейка ${action.spellLevel || 1}${action?.effect?.upcastTargets === true ? "+" : ""}`)
    if (action?.actionSlot === "bonus") pieces.push("бонусное действие")
    if (action?.actionSlot === "legendary") pieces.push(`легендарное, цена ${action.legendaryCost ?? 1}`)
    if (tags.includes("multiattack")) pieces.push("основной план атак")
    if (!pieces.length) pieces.push("если ожидаемый урон лучше с учетом защит цели")
    return pieces.join("; ")
}

function signedNumber(value) {
    const numeric = Number(value ?? 0)
    if (!Number.isFinite(numeric)) return String(value ?? "0")
    if (numeric > 0) return `+${numeric}`
    return String(numeric)
}

function shortFormula(value) {
    const text = String(value ?? "")
    return text.length > 24 ? `${text.slice(0, 21)}...` : text
}

function formatDamageParts(source = {}, fallback = {}) {
    const parts = Array.isArray(source.damageParts) && source.damageParts.length
        ? source.damageParts
        : []

    if (parts.length > 1) {
        return parts
            .map(part => part?.type ? `${part.formula} [${part.type}]` : part?.formula)
            .filter(Boolean)
            .join(" + ")
    }

    return source.damageFormula ?? fallback.damageFormula ?? "1d6"
}

function renderAmmunition({partyStats=[],enemyStats=[]}) {
    const rows=[]
    for (const [team,stats] of [["Группа",partyStats],["Враги",enemyStats]]) {
        for (const actor of stats) if (actor.ammunition) {
            for (const stock of Object.values(actor.ammunition)) {
                rows.push(`<tr>
                    <td>${team} · ${escapeHtml(actor.name)}</td>
                    <td>${escapeHtml(stock.label)} (${escapeHtml(stock.formula)})</td>
                    <td>${formatNumber(stock.averageInitial)}</td>
                    <td>${formatNumber(stock.averageFired)}</td>
                    <td>${formatNumber(stock.averageRemaining)}</td>
                    <td>${formatPercent(stock.emptyRate)}</td>
                </tr>`)
            }
        }
    }
    if (!rows.length) return ""
    return `<div class="ttg-sim-table-wrap">
        <table class="ttg-encounter-table ttg-sim-stat-table">
            <caption>Боезапас · в среднем на одно существо за бой</caption>
            <thead><tr><th>Участник</th><th>Снаряды</th><th>В начале</th>
                <th>Потрачено</th><th>Осталось</th><th>Без запаса к концу</th></tr></thead>
            <tbody>${rows.join("")}</tbody>
        </table>
    </div>`
}

function renderSummonStats(stats) {
    const rows=stats.flatMap(r=>r.hostile?[r,{name:r.name,uncontrolled:true,...r.hostile}]:[r])
    return `<section class="ttg-sim-panel">
        <header class="ttg-sim-panel__header"><h3>Призванные существа за серию</h3></header>
        <div class="ttg-sim-table-wrap"><table class="ttg-encounter-table ttg-sim-stat-table">
            <thead><tr><th>Существо</th><th>Сторона</th><th>Всего</th><th>Ходы</th>
                <th>Урон</th><th>Получено</th><th>Лечение</th></tr></thead>
            <tbody>${rows.map(r=>`<tr><td>${escapeHtml(r.name)}</td>
                <td>${r.uncontrolled?"Без контроля":r.team==="party"?"Группа":"Враги"}</td>
                <td>${r.count}${r.suppressed?`<br><small>Под преградой магии к концу боя · ${r.suppressed}</small>`:""}</td>
                <td>${r.turns}</td><td>${formatNumber(r.damageDealt)}</td>
                <td>${formatNumber(r.damageTaken)}</td><td>${formatNumber(r.healingDone)}</td></tr>`).join("")}</tbody>
        </table></div></section>`
}

function renderStatsTable(rows = [], party = true) {
    if (!rows.length) return `<p class="ttg-empty-row">Нет данных.</p>`

    return `
        <div class="ttg-sim-table-wrap">
            <table class="ttg-encounter-table ttg-sim-stat-table">
                <thead>
                    <tr>
                        <th>Имя</th>
                        <th>HP ост.</th>
                        <th>Потеря HP</th>
                        <th>${party ? "Выжил" : "Выжил"}</th>
                        <th>Падение</th>
                        <th>Урон</th>
                        <th>Получил</th>
                        <th>Лечение</th>
                        <th>Рес.</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows.map(row => `
                        <tr>
                            <td>${escapeHtml(row.name)}</td>
                            <td>${formatNumber(row.averageRemainingHP)}</td>
                            <td>${formatNumber(row.averageHpLost)}</td>
                            <td>${formatPercent(row.survivalRate)}</td>
                            <td>${formatPercent(row.dropRate)}</td>
                            <td>${formatNumber(row.averageDamageDealt)}</td>
                            <td>${formatNumber(row.averageDamageTaken)}</td>
                            <td>${formatNumber(row.averageHealingDone)}</td>
                            <td>${formatNumber(row.averageResourcesUsed)}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `
}

function renderRoundTable(rows = []) {
    if (!rows.length) return `<p class="ttg-empty-row">Нет данных по раундам.</p>`

    return `
        <div class="ttg-sim-table-wrap">
            <table class="ttg-encounter-table ttg-sim-round-table">
                <thead>
                    <tr>
                        <th>Раунд</th>
                        <th>Урон группы</th>
                        <th>Урон врагов</th>
                        <th>Живых перс.</th>
                        <th>Живых врагов</th>
                        <th>Первое падение</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows.slice(0, 12).map(row => `
                        <tr>
                            <td>${row.round}</td>
                            <td>${formatNumber(row.averagePartyDamage)}</td>
                            <td>${formatNumber(row.averageEnemyDamage)}</td>
                            <td>${formatNumber(row.averagePartyAlive)}</td>
                            <td>${formatNumber(row.averageEnemiesAlive)}</td>
                            <td>${formatPercent(row.firstDropRate)}</td>
                        </tr>
                    `).join("")}
                </tbody>
            </table>
        </div>
    `
}

function firstDropRound(rows = []) {
    const row = [...rows].sort((left, right) => right.firstDropRate - left.firstDropRate)[0]
    return row?.firstDropRate ? `${row.round} раунд · ${formatPercent(row.firstDropRate)}` : "нет"
}

function battleReplayWindowPosition() {
    const viewportWidth = Number(globalThis.window?.innerWidth ?? globalThis.innerWidth ?? 1440)
    const viewportHeight = Number(globalThis.window?.innerHeight ?? globalThis.innerHeight ?? 900)
    const maxWidth = Math.max(360, viewportWidth - 32)
    const maxHeight = Math.max(320, viewportHeight - 48)
    const width = Math.min(maxWidth, Math.max(960, Math.floor(viewportWidth * 0.94)))
    const height = Math.min(maxHeight, Math.max(680, Math.floor(viewportHeight * 0.9)))

    return {
        width,
        height,
        left: Math.max(8, Math.floor((viewportWidth - width) / 2)),
        top: Math.max(8, Math.floor((viewportHeight - height) / 2))
    }
}

function clampReplayZoom(value) {
    const numeric = Number(value)
    const zoom = Number.isFinite(numeric) ? numeric : 1
    return Math.round(Math.max(BATTLE_REPLAY_MIN_ZOOM, Math.min(BATTLE_REPLAY_MAX_ZOOM, zoom)) * 100) / 100
}

function queueReplayCallback(callback) {
    if (typeof globalThis.requestAnimationFrame === "function") {
        globalThis.requestAnimationFrame(callback)
        return
    }
    queueMicrotask(callback)
}

function buildBattleReplay(combatants = [], debugLog = [], frameIndex = 0) {
    const maxFrame = Math.max(0, debugLog.length - 1)
    const activeFrame = Math.max(0, Math.min(maxFrame, Number(frameIndex) || 0))
    const combatantRows = Array.isArray(combatants) ? combatants : []
    const tokens = new Map()
    const activeAuras = new Map()
    const activeEvent = parseBattleReplayEvent(debugLog[activeFrame])

    for (const combatant of combatantRows) {
        const name = String(combatant?.name ?? "").trim()
        if (!name) continue
        tokens.set(name, normalizeReplayToken(combatant))
        for (const aura of collectReplayAuras(combatant)) {
            activeAuras.set(replayAuraKey(aura), aura)
        }
    }

    for (let index = 0; index <= activeFrame; index += 1) {
        const event = parseBattleReplayEvent(debugLog[index])
        if (event && ["spawn", "movement", "teleport"].includes(event.kind)) {
            const token = tokens.get(event.name) ?? normalizeReplayToken({ name: event.name, team: "party" })
            token.position = event.to
            tokens.set(event.name, token)
        }

        const aura = parseReplayAuraActivation(debugLog[index], combatantRows)
        if (aura) activeAuras.set(replayAuraKey(aura), aura)
    }

    const replayTokens = [...tokens.values()]
        .filter(token => Number.isFinite(token.position?.x) && Number.isFinite(token.position?.y))
        .map(token => ({
            ...token,
            position: clampReplayPosition(token.position, token.size)
        }))
    const replayTokenMap = new Map(replayTokens.map(token => [token.name, token]))
    const activeTemplate = activeEvent?.kind === "template"
        ? completeReplayTemplate(activeEvent, replayTokenMap, combatantRows)
        : null

    return {
        frameIndex: activeFrame,
        activeName: activeEvent?.name ?? "",
        tokens: replayTokens,
        auras: [...activeAuras.values()]
            .map(aura => completeReplayAura(aura, replayTokenMap))
            .filter(Boolean),
        templates: activeTemplate ? [activeTemplate] : []
    }
}

function normalizeReplayToken(combatant = {}) {
    return {
        id: combatant.id ?? combatant.name ?? "",
        name: String(combatant.name ?? "Участник"),
        team: combatant.team === "enemy" ? "enemy" : "party",
        img: combatant.img || combatant.sourceImg || "",
        position: normalizeReplayPosition(combatant.position),
        size: normalizeReplaySize(combatant.size)
    }
}

function normalizeReplayPosition(position = null) {
    if (!position || typeof position !== "object") return null
    const x = Number(position.x)
    const y = Number(position.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return { x, y }
}

function normalizeReplaySize(size = {}) {
    const width = Math.max(1, Math.round(Number(size?.width ?? size?.value ?? 1) || 1))
    const height = Math.max(1, Math.round(Number(size?.height ?? size?.value ?? width) || width))
    return {
        width: Math.min(BATTLE_MAP_CELLS, width),
        height: Math.min(BATTLE_MAP_CELLS, height)
    }
}

function clampReplayPosition(position = {}, size = {}) {
    const width = Math.max(1, Number(size.width) || 1)
    const height = Math.max(1, Number(size.height) || 1)
    return {
        x: Math.max(0, Math.min(BATTLE_MAP_CELLS - width, Number(position.x) || 0)),
        y: Math.max(0, Math.min(BATTLE_MAP_CELLS - height, Number(position.y) || 0))
    }
}

function parseBattleReplayEvent(line = "") {
    const text = String(line ?? "")
    const pairs = parseCoordinatePairs(text)
    if (!pairs.length) return null

    if (text.includes("[template]")) {
        const templateMatch = /\[template\]\s+(.+?) places (.+?) \((sphere|cylinder|cube|cone|line) (-?\d+(?:\.\d+)?) ft\)(?: (from|at) \((-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\))?; covering (.*)$/i.exec(text)
        if (!templateMatch) return null
        return {
            kind: "template",
            name: templateMatch[1].trim(),
            actionName: templateMatch[2].trim(),
            shape: templateMatch[3].toLowerCase(),
            sizeFeet: Number(templateMatch[4]),
            originType: String(templateMatch[5] ?? "at").toLowerCase(),
            point: templateMatch[6] ? { x: Number(templateMatch[6]), y: Number(templateMatch[7]) } : pairs[0],
            targetNames: splitReplayNames(templateMatch[8])
        }
    }

    if (text.includes("[spawn]")) {
        const spawnMatch = /\[spawn\]\s+(.+):\s+\(/.exec(text)
        const name = spawnMatch?.[1]?.trim()
        return name ? { kind: "spawn", name, to: pairs[0] } : null
    }

    if (text.includes("[movement]")) {
        const name = extractMovementActorName(text)
        return name && pairs.length >= 2 ? { kind: "movement", name, from: pairs[0], to: pairs[pairs.length - 1] } : null
    }

    if (text.includes("[teleport]")) {
        const name = extractActorNameBefore(text, "[teleport]", " uses ")
        return name && pairs.length >= 2 ? { kind: "teleport", name, from: pairs[0], to: pairs[pairs.length - 1] } : null
    }

    return null
}

function collectReplayAuras(combatant = {}) {
    const sourceName = String(combatant?.name ?? "").trim()
    if (!sourceName) return []
    const effects = [
        ...(Array.isArray(combatant.activeEffects) ? combatant.activeEffects : []),
        ...(Array.isArray(combatant.passiveEffects) ? combatant.passiveEffects : [])
    ]
    return effects
        .map(effect => normalizeReplayAura(sourceName, effect))
        .filter(Boolean)
}

function normalizeReplayAura(sourceName, effect = {}) {
    const radiusFeet = Number(effect?.auraRadius ?? effect?.auraRadiusFeet ?? 0)
    if (!Number.isFinite(radiusFeet) || radiusFeet <= 0) return null
    return {
        sourceName,
        label: String(effect.label || effect.name || effect.sourceName || effect.kind || "Aura"),
        radiusFeet,
        kind: String(effect.kind || "aura")
    }
}

function parseReplayAuraActivation(line = "", combatants = []) {
    const text = String(line ?? "")
    if (!text.includes(" uses ")) return null
    for (const combatant of combatants) {
        const sourceName = String(combatant?.name ?? "").trim()
        if (!sourceName || !text.includes(`${sourceName} uses `)) continue
        for (const action of combatant.actions ?? []) {
            const effect = action?.effect ?? {}
            const aura = normalizeReplayAura(sourceName, {
                ...effect,
                label: effect.label || action.name,
                sourceName: action.sourceName || action.name
            })
            if (aura && text.includes(`${sourceName} uses ${action.name}`)) return aura
        }
    }
    return null
}

function replayAuraKey(aura = {}) {
    return `${aura.sourceName}:${aura.label}:${aura.kind}`
}

function completeReplayAura(aura, tokenMap) {
    const token = tokenMap.get(aura.sourceName)
    if (!token) return null
    return {
        ...aura,
        position: token.position,
        size: token.size,
        team: token.team
    }
}

function completeReplayTemplate(event, tokenMap, combatants = []) {
    if (!event?.point || !Number.isFinite(event.point.x) || !Number.isFinite(event.point.y)) return null
    const action = findReplayAction(combatants, event.name, event.actionName)
    const direction = inferReplayTemplateDirection(event, tokenMap)
    const sourceToken = event.originType === "from" ? tokenMap.get(event.name) : null
    return {
        ...event,
        sizeCells: Math.max(0, Number(event.sizeFeet) || 0) / 5,
        widthCells: Math.max(1, Number(action?.areaWidth ?? action?.templateWidth ?? 5) / 5),
        angleRadians: replayConeAngle(action),
        direction,
        sourcePosition: sourceToken?.position ?? null,
        sourceSize: sourceToken?.size ?? null
    }
}

function findReplayAction(combatants = [], actorName = "", actionName = "") {
    const combatant = combatants.find(row => String(row?.name ?? "") === actorName)
    return (combatant?.actions ?? []).find(action => String(action?.name ?? "") === actionName) ?? null
}

function inferReplayTemplateDirection(event, tokenMap) {
    const targets = (event.targetNames ?? [])
        .map(name => tokenMap.get(name))
        .filter(Boolean)
        .map(token => replayTokenCenter(token))
    if (!targets.length) return { x: 1, y: 0 }
    const center = {
        x: average(targets.map(target => target.x)),
        y: average(targets.map(target => target.y))
    }
    return normalizeReplayVector({
        x: center.x - event.point.x,
        y: center.y - event.point.y
    })
}

function replayTokenCenter(token = {}) {
    return {
        x: (token.position?.x ?? 0) + (token.size?.width ?? 1) / 2,
        y: (token.position?.y ?? 0) + (token.size?.height ?? 1) / 2
    }
}

function replayConeAngle(action = null) {
    const explicit = Number(action?.aoeAngle ?? action?.templateAngle ?? 0)
    if (Number.isFinite(explicit) && explicit > 0) return explicit * Math.PI / 180
    return 2 * Math.atan(0.5)
}

function normalizeReplayVector(vector = {}) {
    const x = Number(vector.x) || 0
    const y = Number(vector.y) || 0
    const length = Math.hypot(x, y)
    if (!length) return { x: 1, y: 0 }
    return { x: x / length, y: y / length }
}

function splitReplayNames(value = "") {
    return String(value ?? "")
        .split(",")
        .map(name => name.trim())
        .filter(Boolean)
}

function average(values = []) {
    const rows = values.filter(value => Number.isFinite(Number(value))).map(Number)
    if (!rows.length) return 0
    return rows.reduce((total, value) => total + value, 0) / rows.length
}

function parseCoordinatePairs(text = "") {
    return [...String(text).matchAll(/\((-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)\)/g)]
        .map(match => ({ x: Number(match[1]), y: Number(match[2]) }))
        .filter(position => Number.isFinite(position.x) && Number.isFinite(position.y))
}

function extractMovementActorName(text = "") {
    const start = text.indexOf("[movement]")
    if (start < 0) return ""
    const rest = text.slice(start + "[movement]".length).trim()
    const markers = [" disengages and moves ", " moves away ", " moves "]
    const markerIndex = markers
        .map(marker => ({ marker, index: rest.indexOf(marker) }))
        .filter(entry => entry.index >= 0)
        .sort((left, right) => left.index - right.index)[0]
    return markerIndex ? rest.slice(0, markerIndex.index).trim() : ""
}

function extractActorNameBefore(text = "", tag = "", separator = "") {
    const start = text.indexOf(tag)
    if (start < 0) return ""
    const rest = text.slice(start + tag.length).trim()
    const end = rest.indexOf(separator)
    return end >= 0 ? rest.slice(0, end).trim() : ""
}

function renderBattleToken(token, activeName = "", cellPixels = BATTLE_CELL_PIXELS,activeId) {
    const size = normalizeReplaySize(token.size)
    const position = clampReplayPosition(token.position, size)
    const pixels = Math.max(1, Number(cellPixels) || BATTLE_CELL_PIXELS)
    const left = position.x * pixels
    const top = position.y * pixels
    const width = size.width * pixels
    const height = size.height * pixels
    const teamClass = token.team === "enemy" ? "ttg-battle-token--enemy" : "ttg-battle-token--party"
    const activeClass = (activeId===undefined ? token.name===activeName : token.id===activeId) ? " is-active" : ""
    const hp=Number.isFinite(token.hp) ? ` · ${formatNumber(token.hp)} HP` : ""
    const img = token.img ? `<img src="${escapeAttribute(token.img)}" alt="${escapeAttribute(token.name)}">` : `<span class="ttg-battle-token__fallback">${escapeHtml(token.name.slice(0, 1))}</span>`

    return `
        <div class="ttg-battle-token ${teamClass}${activeClass}" data-token-id="${escapeAttribute(token.id)}" style="left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px;" title="${escapeAttribute(`${token.name} (${formatNumber(position.x)}, ${formatNumber(position.y)})${token.ammunition?" · "+ammunitionLabel(token):""}`)}">
            ${img}
            <span>${escapeHtml(token.name+hp)}</span>
        </div>
    `
}

function renderBattleAura(aura = {}, cellPixels = BATTLE_CELL_PIXELS) {
    const size = normalizeReplaySize(aura.size)
    const position = clampReplayPosition(aura.position, size)
    const pixels = Math.max(1, Number(cellPixels) || BATTLE_CELL_PIXELS)
    const radius = Math.max(0, Number(aura.radiusFeet) || 0) / 5 * pixels
    if (radius <= 0) return ""
    const left = position.x * pixels - radius
    const top = position.y * pixels - radius
    const width = size.width * pixels + (radius * 2)
    const height = size.height * pixels + (radius * 2)
    const labelX = position.x * pixels + (size.width * pixels) / 2
    const labelY = Math.max(14, top + 18)
    const teamClass = aura.team === "enemy" ? "ttg-battle-aura--enemy" : "ttg-battle-aura--party"
    const title = `${aura.label} (${formatNumber(aura.radiusFeet)} ft)`

    return `
        <g class="ttg-battle-aura ${teamClass}">
            <title>${escapeHtml(title)}</title>
            <rect x="${left}" y="${top}" width="${width}" height="${height}" rx="${radius}" ry="${radius}"></rect>
            <text x="${labelX}" y="${labelY}">${escapeHtml(aura.label)}</text>
        </g>
    `
}

function renderBattleTemplate(template = {}, cellPixels = BATTLE_CELL_PIXELS) {
    const pixels = Math.max(1, Number(cellPixels) || BATTLE_CELL_PIXELS)
    const shape = String(template.shape ?? "").toLowerCase()
    const className = `ttg-battle-template ttg-battle-template--${escapeAttribute(shape || "area")}`
    const title = `${template.actionName || "Template"} (${shape} ${formatNumber(template.sizeFeet)} ft)`
    const content = renderBattleTemplateShape(template, pixels, className)
    if (!content) return ""
    const labelPoint = template.point ?? { x: 0, y: 0 }

    return `
        <g class="ttg-battle-template-group">
            <title>${escapeHtml(title)}</title>
            ${content}
            <text class="ttg-battle-template__label" x="${labelPoint.x * pixels + 8}" y="${labelPoint.y * pixels - 8}">${escapeHtml(template.actionName || "Template")}</text>
        </g>
    `
}

function renderBattleTemplateShape(template, pixels, className) {
    const sizePixels = Math.max(0, Number(template.sizeCells) || 0) * pixels
    const point = template.point ?? { x: 0, y: 0 }
    const x = Number(point.x) * pixels
    const y = Number(point.y) * pixels
    if (!Number.isFinite(x) || !Number.isFinite(y) || sizePixels <= 0) return ""

    if (template.shape === "sphere" || template.shape === "cylinder") {
        if (template.sourcePosition && template.sourceSize) {
            const sourcePosition = clampReplayPosition(template.sourcePosition, normalizeReplaySize(template.sourceSize))
            const sourceSize = normalizeReplaySize(template.sourceSize)
            const left = sourcePosition.x * pixels - sizePixels
            const top = sourcePosition.y * pixels - sizePixels
            const width = sourceSize.width * pixels + (sizePixels * 2)
            const height = sourceSize.height * pixels + (sizePixels * 2)
            return `<rect class="${className}" x="${left}" y="${top}" width="${width}" height="${height}" rx="${sizePixels}" ry="${sizePixels}"></rect>`
        }
        return `<circle class="${className}" cx="${x}" cy="${y}" r="${sizePixels}"></circle>`
    }

    if (template.shape === "cube") {
        const side = sizePixels
        return `<rect class="${className}" x="${x - side / 2}" y="${y - side / 2}" width="${side}" height="${side}"></rect>`
    }

    if (template.shape === "line") {
        return `<polygon class="${className}" points="${battleLinePolygonPoints(template, pixels)}"></polygon>`
    }

    if (template.shape === "cone") {
        return `<path class="${className}" d="${battleConePath(template, pixels)}"></path>`
    }

    return ""
}

function battleLinePolygonPoints(template, pixels) {
    const origin = {
        x: Number(template.point?.x ?? 0) * pixels,
        y: Number(template.point?.y ?? 0) * pixels
    }
    const direction = normalizeReplayVector(template.direction)
    const length = Math.max(0, Number(template.sizeCells) || 0) * pixels
    const halfWidth = Math.max(1, Number(template.widthCells) || 1) * pixels / 2
    const perpendicular = { x: -direction.y, y: direction.x }
    const end = {
        x: origin.x + direction.x * length,
        y: origin.y + direction.y * length
    }
    return [
        { x: origin.x + perpendicular.x * halfWidth, y: origin.y + perpendicular.y * halfWidth },
        { x: end.x + perpendicular.x * halfWidth, y: end.y + perpendicular.y * halfWidth },
        { x: end.x - perpendicular.x * halfWidth, y: end.y - perpendicular.y * halfWidth },
        { x: origin.x - perpendicular.x * halfWidth, y: origin.y - perpendicular.y * halfWidth }
    ].map(point => `${point.x},${point.y}`).join(" ")
}

function battleConePath(template, pixels) {
    const origin = {
        x: Number(template.point?.x ?? 0) * pixels,
        y: Number(template.point?.y ?? 0) * pixels
    }
    const direction = normalizeReplayVector(template.direction)
    const radius = Math.max(0, Number(template.sizeCells) || 0) * pixels
    const baseAngle = Math.atan2(direction.y, direction.x)
    const halfAngle = Math.max(0.01, Number(template.angleRadians) || (2 * Math.atan(0.5))) / 2
    const left = {
        x: origin.x + Math.cos(baseAngle - halfAngle) * radius,
        y: origin.y + Math.sin(baseAngle - halfAngle) * radius
    }
    const right = {
        x: origin.x + Math.cos(baseAngle + halfAngle) * radius,
        y: origin.y + Math.sin(baseAngle + halfAngle) * radius
    }
    const largeArc = halfAngle * 2 > Math.PI ? 1 : 0
    return `M ${origin.x} ${origin.y} L ${left.x} ${left.y} A ${radius} ${radius} 0 ${largeArc} 1 ${right.x} ${right.y} Z`
}

function formatNumber(value) {
    const numeric = Number(value ?? 0)
    return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(Number.isFinite(numeric) ? numeric : 0)
}

function formatPercent(value) {
    return `${formatNumber(value)}%`
}

function shouldRefreshAfterOptionInput(target) {
    return target.type === "checkbox" || target.tagName === "SELECT"
}

function escapeHtml(value) {
    return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
}

function escapeAttribute(value) {
    return escapeHtml(value).replace(/"/g, "&quot;")
}

export { EncounterSimulatorApp, BattleReplayWindow, openEncounterSimulator }
