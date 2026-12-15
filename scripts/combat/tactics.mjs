import {DEFAULT_COMBAT_BEHAVIOR_SETTINGS,normalizeCombatBehaviorSettingValue} from "../combat-behavior-settings.mjs"

// The slider is a property of the acting team, independent of the creature's INT.
export function getTacticalIntelligence(options={},actorOrTeam="enemy") {
    const team=typeof actorOrTeam==="string" ? actorOrTeam : actorOrTeam?.team
    const key=team==="party" ? "partyTacticalIntelligence" : "enemyTacticalIntelligence"
    const value=options[key] ?? (team==="party" ? undefined : options.tacticalIntelligence)
    return Number.isInteger(value) && value>=0 && value<=10 ? value : normalizeCombatBehaviorSettingValue(key,value)
}

// Probability of comparing vulnerable targets instead of defaulting to
// the front line. This is a decision bias, independent of hit chances.
export function focusChance(level) {
    return level<=1 ? 0 : (level-1)/9
}

export function usesDirectTactics(options,actorOrTeam) {
    return getTacticalIntelligence(options,actorOrTeam)<=5
}

const weights=Array.from({length:11},(_,level)=>level<=1 ? 0 : ((level-1)/9)**1.65)

export function getTacticalIntelligenceScale(options,actorOrTeam) {
    return weights[getTacticalIntelligence(options,actorOrTeam)]
}

// At the preset rating, retain the original opportunity cost. Let it
// approach twice that cost gradually so a valuable spell stays competitive.
const ordinary=weights[DEFAULT_COMBAT_BEHAVIOR_SETTINGS.partyTacticalIntelligence]
export function resourceConcern(options,actor) {
    const weight=getTacticalIntelligenceScale(options,actor)
    return 2*weight/(ordinary+weight)
}

const metamagic={
    "empowered-spell":"переброс урона",
    "quickened-spell":"бонусное действие",
    "heightened-spell":"помеха на спасбросок",
    "twinned-spell":"две цели",
    "distant-spell":"увеличенная дистанция",
    "extended-spell":"увеличенная длительность",
    "subtle-spell":"без слов и жестов",
    "careful-spell":"защита союзников"
}

// Keep the source name and statistics intact. Only the explanation needs
// to distinguish a modified cast from a second copy of the same spell.
export function choiceLabel(action) {
    const name=action?.name ?? "action"
    const meta=action?.srd?.metamagic
    return meta ? name+" (метамагия, "+(metamagic[meta] ?? meta)+")" : name
}

export function getDecisionVarianceFor(options = {}, actorOrTeam = "enemy") {
    const scale = getTacticalIntelligenceScale(options, actorOrTeam)
    return (normalizeVariance(options.decisionVariance ?? 0.1, 0.1) + 0.12) * (1 - scale)
}

export function getTargetVarianceFor(options = {}, actorOrTeam = "enemy") {
    const scale = getTacticalIntelligenceScale(options, actorOrTeam)
    return (normalizeVariance(options.targetVariance ?? 0.12, 0.12) + 0.18) * (1 - scale)
}

export function normalizeVariance(value, fallback = 0.1) {
    const n=Number(value)
    const numeric = Number.isFinite(n) ? n : fallback
    const ratio = numeric > 1 ? numeric / 100 : numeric
    return Math.min(0.35, Math.max(0, ratio))
}

export function intelligenceHint(options,key) {
    const team=key==="partyTacticalIntelligence" ? "party" : "enemy"
    const level=getTacticalIntelligence(options,team)
    if (level===0) return "Предпочитает базовую атаку по танку, даже если есть раненая цель."
    if (level===1) return "Идёт в лоб. Замечает добивание, использует серии атак, дыхание и прямой урон заклинаний. Не отходит ради дистанции."
    const percent=value=>Math.round(value*100)+"%"
    const weight=percent(getTacticalIntelligenceScale(options,team))
    const noise=options.useTacticalVariance!==false && level<10
        ? "Разброс оценок действий ±"+percent(getDecisionVarianceFor(options,team))+", целей ±"+percent(getTargetVarianceFor(options,team))+"."
        : "Сравнивает действия и цели без разброса."
    const direct=usesDirectTactics(options,team)
    const posture=direct ? "Идёт в лоб. Отходит от противника в упор только при четверти хитов или меньше. "
        : "Проворный стрелок может шагнуть за укрытие после выстрела. "
    const focus=options.useTacticalVariance===false
        ? direct ? "При атаке оружием чаще выбирает ближнего защитника. " : ""
        : level===10 ? "" : "В "+percent(1-focusChance(level))+" раундов отряд склонен бить оружием по защитнику, если нет явного добивания. "
    const knowledge=level!==10 ? "" : team==="enemy"
        ? " Знает позиции героев в бою и читает их листы. Преграды и видимость ограничивают атаки."
        : " Читает листы обнаруженных противников, играет без знания карты."
    return posture+focus+"Планирование "+weight+" от максимального веса. Влияет на добивание, срыв концентрации, расход ячеек и позицию. "+noise+knowledge
}
