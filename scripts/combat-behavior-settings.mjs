const MODULE_ID = "rebreya-gen"
const SETTING_KEY = "combatBehaviorDefaults"

const COMBAT_BEHAVIOR_SETTING_DEFINITIONS = [
    {
        key: "enemyTacticalIntelligence",
        label: "Интеллект мобов",
        hint: "0 атакует танка. 1–5 идут в лоб. Чем выше уровень, тем реже отвлекаются на защитника. С 6 держат дистанцию, используют укрытия и закрывают двери. На 10 без разброса, знают позиции и листы героев в бою.",
        default: 6,
        min: 0,
        max: 10,
        step: 1,
        format: "rating"
    },
    {
        key: "partyTacticalIntelligence",
        label: "Интеллект игроков",
        hint: "0 атакует танка. 1–5 идут в лоб. Чем выше уровень, тем реже отвлекаются на защитника. С 6 держат дистанцию, используют укрытия и закрывают двери. На 10 без разброса, читают листы обнаруженных противников без знания карты.",
        default: 6,
        min: 0,
        max: 10,
        step: 1,
        format: "rating"
    },
    {
        key: "opportunityRiskTolerance",
        label: "Риск провокации",
        hint: "Вероятность рискнуть спровоцированной атакой вместо Отхода за действие при достижении порога. Если доступен Отход бонусным действием, он предпочтительнее.",
        default: 0.2,
        min: 0,
        max: 1,
        step: 0.05,
        format: "percent"
    },
    {
        key: "opportunityDisengageDropChance",
        label: "Порог Отхода",
        hint: "Минимальный шанс потерять все хиты от спровоцированной атаки, при котором существо рассматривает Отход за действие.",
        default: 0.8,
        min: 0,
        max: 1,
        step: 0.05,
        format: "percent"
    },
    {
        key: "threatMovementMultiplier",
        label: "Вес скорости угрозы",
        hint: "Стрелки учитывают досягаемость противника и его скорость, умноженную на это значение.",
        default: 1,
        min: 0,
        max: 2,
        step: 0.1,
        format: "number"
    },
    {
        key: "rangedDistanceThresholdFeet",
        label: "Дальник от",
        hint: "Отступать при дальности выше порога в футах. Явно отмеченные дальнобойные атаки учитываются при любом пороге.",
        default: 30,
        min: 5,
        max: 120,
        step: 5,
        format: "feet"
    },
    {
        key: "futureLookaheadRounds",
        label: "Горизонт выгоды",
        hint: "Сколько будущих раундов учитывается для баффов вроде Haste и Tenser.",
        default: 3,
        min: 1,
        max: 6,
        step: 1,
        format: "rounds"
    },
    {
        key: "effectActionScoreThreshold",
        label: "Порог баффа",
        hint: "Минимальный score, чтобы действием выбрать бафф вместо атаки.",
        default: 500,
        min: 0,
        max: 1000,
        step: 25,
        format: "score"
    },
    {
        key: "spawnCenterX",
        label: "Spawn X",
        hint: "Координата X для участников без заданной позиции, в клетках. На токены сцены не влияет.",
        default: 50,
        min: 0,
        max: 100,
        step: 1,
        format: "cells"
    },
    {
        key: "spawnCenterY",
        label: "Spawn Y",
        hint: "Координата Y для участников без заданной позиции, в клетках. На токены сцены не влияет.",
        default: 50,
        min: 0,
        max: 100,
        step: 1,
        format: "cells"
    },
    {
        key: "spawnRadiusCells",
        label: "Spawn radius",
        hint: "Радиус разброса в клетках для участников без заданной позиции. На токены сцены не влияет.",
        default: 30,
        min: 0,
        max: 30,
        step: 1,
        format: "cells"
    }
]

const DEFAULT_COMBAT_BEHAVIOR_SETTINGS = Object.freeze(Object.fromEntries(
    COMBAT_BEHAVIOR_SETTING_DEFINITIONS.map(definition => [definition.key, definition.default])
))

const COMBAT_BEHAVIOR_SETTING_MAP = Object.freeze(Object.fromEntries(
    COMBAT_BEHAVIOR_SETTING_DEFINITIONS.map(definition => [definition.key, definition])
))

function normalizeCombatBehaviorSettings(data = {}) {
    const source = data?.combatBehavior && typeof data.combatBehavior === "object"
        ? { ...data, ...data.combatBehavior }
        : data
    const normalized = {}

    const legacyTacticalIntelligence = source?.tacticalIntelligence
    for (const definition of COMBAT_BEHAVIOR_SETTING_DEFINITIONS) {
        const value = definition.key === "enemyTacticalIntelligence" && source?.[definition.key] == null
            ? legacyTacticalIntelligence
            : source?.[definition.key]
        normalized[definition.key] = normalizeCombatBehaviorSettingValue(definition.key, value)
    }

    return normalized
}

function normalizeCombatBehaviorSettingValue(key, value) {
    const definition = COMBAT_BEHAVIOR_SETTING_MAP[key]
    if (!definition) return value
    const numeric = Number(value)
    const fallback = definition.default
    const raw = Number.isFinite(numeric) ? numeric : fallback
    const stepped = definition.step >= 1 ? Math.round(raw) : raw
    return Math.min(definition.max, Math.max(definition.min, stepped))
}

function getCombatBehaviorSettingDefinition(key) {
    return COMBAT_BEHAVIOR_SETTING_MAP[key] ?? null
}

function isCombatBehaviorSetting(key) {
    return Boolean(COMBAT_BEHAVIOR_SETTING_MAP[key])
}

function formatCombatBehaviorSettingValue(key, value) {
    const definition = getCombatBehaviorSettingDefinition(key)
    const numeric = normalizeCombatBehaviorSettingValue(key, value)
    if (!definition) return String(value ?? "")
    if (definition.format === "percent") return `${Math.round(numeric * 100)}%`
    if (definition.format === "feet") return `${numeric} ft`
    if (definition.format === "cells") return `${numeric} кл.`
    if (definition.format === "rounds") return `${numeric} р.`
    if (definition.format === "score") return `${numeric}`
    if (definition.format === "rating") return `${numeric}/10`
    return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(2).replace(/0+$/, "").replace(/\.$/, "")
}

function getCombatBehaviorSettings(source = null) {
    if (source && typeof source === "object") return normalizeCombatBehaviorSettings(source)
    const stored = globalThis.game?.settings?.get?.(MODULE_ID, SETTING_KEY)
    return normalizeCombatBehaviorSettings(stored ?? DEFAULT_COMBAT_BEHAVIOR_SETTINGS)
}

function registerCombatBehaviorSettings() {
    if (!globalThis.game?.settings?.register) return
    globalThis.game.settings.register(MODULE_ID, SETTING_KEY, {
        name: "Battle simulator behavior",
        hint: "Default tactical behavior sliders for new Rebreya-gen battle simulator windows.",
        scope: "world",
        config: false,
        type: Object,
        default: { ...DEFAULT_COMBAT_BEHAVIOR_SETTINGS }
    })
}

async function persistCombatBehaviorSettings(data = {}) {
    const normalized = normalizeCombatBehaviorSettings(data)
    if (globalThis.game?.settings?.set) {
        await globalThis.game.settings.set(MODULE_ID, SETTING_KEY, normalized)
    }
    return normalized
}

async function resetCombatBehaviorSettings() {
    return persistCombatBehaviorSettings(DEFAULT_COMBAT_BEHAVIOR_SETTINGS)
}

export {
    COMBAT_BEHAVIOR_SETTING_DEFINITIONS,
    DEFAULT_COMBAT_BEHAVIOR_SETTINGS,
    formatCombatBehaviorSettingValue,
    getCombatBehaviorSettingDefinition,
    getCombatBehaviorSettings,
    isCombatBehaviorSetting,
    normalizeCombatBehaviorSettingValue,
    normalizeCombatBehaviorSettings,
    persistCombatBehaviorSettings,
    registerCombatBehaviorSettings,
    resetCombatBehaviorSettings
}
