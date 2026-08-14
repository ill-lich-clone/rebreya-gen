import { CombatActionModel, CombatantModel, clampInteger, cleanFormula } from "./combat-simulator.mjs"
import { normalizeCr } from "./encounter-math.mjs"

class FoundryActorAdapter {
    static async fromCalculatorRows({ party = [], monsters = [] } = {}) {
        const combatants = []
        const warnings = []

        for (const row of party) {
            if (row?.excluded === true) continue
            const actor = await resolveActor(row.actorUuid)
            if (actor) {
                combatants.push(this.fromActor(actor, {
                    team: "party",
                    quantity: row.count,
                    source: row
                }))
                continue
            }

            combatants.push(this.fromManualRow(row, "party"))
            warnings.push(`${row?.name ?? "Персонаж"}: актор не найден, используются ручные значения`)
        }

        for (const row of monsters) {
            if (row?.excluded === true) continue
            const actor = await resolveActor(row.actorUuid)
            if (actor) {
                combatants.push(this.fromActor(actor, {
                    team: "enemy",
                    quantity: row.count,
                    source: row
                }))
                continue
            }

            combatants.push(this.fromManualRow(row, "enemy"))
            warnings.push(`${row?.name ?? "Противник"}: актор не найден, используются ручные значения`)
        }

        return { combatants, warnings }
    }

    static fromSelectedTokens() {
        const tokens = globalThis.canvas?.tokens?.controlled ?? []
        return tokens
            .map(token => this.fromToken(token))
            .filter(Boolean)
    }

    static fromToken(token, { team = null } = {}) {
        const document = token?.document ?? token
        const actor = token?.actor ?? document?.actor ?? null
        if (!actor) return null
        const grid = getTokenGridData(document)
        const position = getTokenGridPosition(document, grid)
        const size = getTokenSize(document, actor)

        return this.fromActor(actor, {
            team: team ?? inferTeam(actor),
            tokenId: document?.id ?? token?.id ?? "",
            quantity: 1,
            source: {
                img: getTokenImage(token, document),
                position,
                size,
                warnings: grid.warning ? [grid.warning] : []
            }
        })
    }

    static fromActor(actor, { team = null, tokenId = "", quantity = 1, source = {} } = {}) {
        const inferredTeam = team ?? inferTeam(actor)
        const level = getActorLevel(actor)
        const cr = normalizeCr(actor?.system?.details?.cr ?? actor?.system?.details?.cr?.value ?? actor?.system?.details?.challenge, "")
        const maxHP = getActorMaxHP(actor, { team: inferredTeam, cr, level })
        const abilities = getAbilityMods(actor)
        const saveBonuses = getSaveBonuses(actor)
        const proficiencyBonus = getProficiencyBonus(actor, level, cr)
        const passiveEffects = getActorPassiveEffects(actor, { level, proficiencyBonus })
        const actions = getActorActions(actor, {
            team: inferredTeam,
            cr,
            level,
            abilityMods: abilities,
            saveBonuses,
            proficiencyBonus
        })
        const warnings = []

        if (!actions.length) warnings.push("не удалось распознать действия")
        if (!actor?.system?.attributes?.hp) warnings.push("не удалось распознать HP")
        if (Array.isArray(source.warnings)) warnings.push(...source.warnings)
        const movement = getActorMovement(actor)

        return new CombatantModel({
            id: actor.uuid || actor.id,
            baseId: actor.uuid || actor.id,
            name: actor.name ?? "Участник",
            team: inferredTeam,
            actorId: actor.id ?? "",
            tokenId,
            img: source.img || actor.img || "icons/svg/mystery-man.svg",
            maxHP,
            currentHP: readNumber(actor?.system?.attributes?.hp?.value, maxHP),
            tempHP: readNumber(actor?.system?.attributes?.hp?.temp, 0),
            AC: getActorAC(actor, { team: inferredTeam, cr, level }),
            initiativeBonus: readNumber(actor?.system?.attributes?.init?.mod, abilities.dex ?? 0),
            proficiencyBonus,
            saveBonuses,
            abilityMods: abilities,
            movement,
            cr,
            level,
            quantity: quantity || source.count || 1,
            position: source.position,
            size: source.size ?? getActorSize(actor),
            actions: actions.length ? actions : [buildFallbackAction({ team: inferredTeam, cr, level, abilityMods: abilities, proficiencyBonus })],
            riders: getActorRiders(actor, {
                level,
                cr,
                abilityMods: abilities,
                saveBonuses,
                proficiencyBonus
            }),
            resources: getResources(actor),
            spellSlots: getSpellSlots(actor),
            resistances: getTraitValues(actor, "dr"),
            vulnerabilities: getTraitValues(actor, "dv"),
            immunities: getTraitValues(actor, "di"),
            conditions: getActorConditions(actor),
            conditionImmunities: getTraitValues(actor, "ci"),
            passiveEffects,
            warnings
        })
    }

    static fromManualRow(row = {}, team = "enemy") {
        const cr = normalizeCr(row.cr, team === "enemy" ? "1" : "")
        const level = clampInteger(row.level, 1, 20, team === "party" ? 1 : 0)
        const maxHP = clampInteger(row.maxHP ?? estimateHP({ team, cr, level }), 1, 9999, 10)
        const ac = clampInteger(row.AC ?? row.ac ?? estimateAC({ team, cr, level }), 1, 60, 12)
        const attackBonus = clampInteger(row.attackBonus ?? estimateAttackBonus({ team, cr, level }), -20, 40, 3)
        const damageFormula = cleanFormula(row.damageFormula || estimateDamageFormula({ team, cr, level }))

        return new CombatantModel({
            id: row.actorUuid || row.id || `${team}-${String(row.name ?? "manual").toLowerCase()}`,
            baseId: row.actorUuid || row.id || `${team}-${String(row.name ?? "manual").toLowerCase()}`,
            name: row.name ?? (team === "party" ? "Персонаж" : "Противник"),
            team,
            img: row.img || "icons/svg/mystery-man.svg",
            maxHP,
            currentHP: row.currentHP ?? row.hp?.value ?? maxHP,
            AC: ac,
            initiativeBonus: 0,
            proficiencyBonus: team === "party" ? Math.max(2, Math.ceil(level / 4) + 1) : 2,
            position: row.position,
            size: row.size,
            actionSlotsPerTurn: row.actionSlotsPerTurn ?? row.actionSlots ?? row.actionsPerTurn,
            cr,
            level,
            quantity: row.count || row.quantity || 1,
            manual: true,
            actions: [new CombatActionModel({
                name: "Ручная атака",
                type: "attack",
                attackBonus,
                damageFormula,
                damageType: row.damageType || "",
                atWill: true
            })],
            warnings: ["ручной участник: результат зависит от допущений"]
        })
    }
}

function getActorActions(actor, context) {
    const items = collectionContents(actor?.items)
    const actions = collectionContents(actor?.items)
        .filter(item => isSupportedActionItem(item))
        .flatMap(item => mapItemActions(item, actor, context))
        .filter(Boolean)
    const featureActions = items
        .flatMap(item => [
            mapRageAction(item, actor, context),
            mapWoundedRageAction(item, actor, context)
        ])
        .filter(Boolean)

    const actionSet = actor?.type === "npc"
        ? applyNpcMultiattack(actions, actor, context)
        : applyExtraAttack(actions, actor, context)
    const derivedActions = getDerivedClassActions(actor, context, actionSet)

    return sortActorActions(mergeActions(mergeActions(actionSet, derivedActions), featureActions))
}

function sortActorActions(actions) {
    return [...actions].sort((left, right) => actionListPriority(right) - actionListPriority(left))
}

function actionListPriority(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    const slotScore = action?.actionSlot === "action" || !action?.actionSlot
        ? 100000
        : action?.actionSlot === "bonus"
            ? 10000
            : action?.actionSlot === "legendary"
                ? 5000
                : 0
    const sourceScore = (tags.includes("multiattack") ? 900 : 0)
        + (tags.includes("extraAttack") ? 700 : 0)
        + (tags.includes("twilight-sanctuary") || action?.effect?.kind === "twilight-sanctuary" ? 1200 : 0)
        + (action?.effect?.endOfTurnTempHpFormula ? 1000 : 0)
        + (tags.includes("effect") ? 300 : 0)
        + (tags.includes("weaponAttack") ? 500 : 0)
        + (tags.includes("spell") ? 100 : 0)
    const payloadScore = Math.max(0, Number(action?.averageDamage) || Number(action?.averageHealing) || 0)
    return slotScore + sourceScore + payloadScore
}

function getActorRiders(actor, context = {}) {
    const items = collectionContents(actor?.items)
    const divineSmites = items
        .filter(item => isDivineSmiteItem(item))
        .map(item => ({
            id: item?.uuid || item?.id || "divine-smite",
            name: item?.name || "Divine Smite",
            kind: "divine-smite",
            trigger: "weapon-hit",
            spellLevel: 1,
            damageType: "radiant",
            consumesSpellSlot: true,
            oncePerTurn: false,
            img: item?.img ?? "",
            sourceImg: item?.img ?? "",
            sourceId: item?.id ?? item?._id ?? "",
            sourceUuid: item?.uuid ?? "",
            sourceName: item?.name ?? "",
            tags: ["smite", "spellSlot", "radiant"]
        }))
    const radiantSoul = items
        .map(item => mapRadiantSoulRider(item, actor, context))
        .filter(Boolean)

    return dedupeRiders([...divineSmites, ...radiantSoul])
}

function getActorPassiveEffects(actor, context = {}) {
    const itemPassives = collectionContents(actor?.items)
        .flatMap(item => [
            mapRelentlessRagePassive(item, actor, context),
            mapGreatWeaponMasterPassive(item, actor, context),
            mapRecklessAttackPassive(item, actor, context)
        ])
        .filter(Boolean)
    return dedupePassiveEffects([...itemPassives, ...getDerivedClassPassiveEffects(actor, context)])
}

function getDerivedClassActions(actor, context = {}, existingActions = []) {
    return [
        mapLayOnHandsAction(actor, context, existingActions)
    ].filter(Boolean)
}

function getDerivedClassPassiveEffects(actor, context = {}) {
    return [
        mapAuraOfProtectionPassive(actor, context)
    ].filter(Boolean)
}

function mapLayOnHandsAction(actor, context = {}, existingActions = []) {
    const paladinLevel = getPaladinLevel(actor) || 0
    if (paladinLevel < 1) return null
    if (existingActions.some(action => hasActionTag(action, "lay-on-hands") || normalizeText(action?.name).includes("lay on hands") || normalizeText(action?.name).includes("\u043d\u0430\u043b\u043e\u0436\u0435\u043d\u0438\u0435 \u0440\u0443\u043a"))) return null

    const pool = Math.max(1, paladinLevel * 5)
    return new CombatActionModel({
        id: `${actor?.uuid || actor?.id || "paladin"}-lay-on-hands`,
        name: "Lay on Hands",
        type: "heal",
        actionSlot: "bonus",
        healingFormula: String(pool),
        range: 5,
        uses: 1,
        usesRemaining: 1,
        consumesResource: true,
        resourceLabel: "Lay on Hands",
        sourceName: "Lay on Hands",
        img: "icons/magic/life/cross-yellow-green.webp",
        effect: {
            kind: "lay-on-hands",
            label: "Lay on Hands"
        },
        tags: ["feature", "paladin", "heal", "lay-on-hands"]
    })
}

function mapAuraOfProtectionPassive(actor, context = {}) {
    const paladinLevel = getPaladinLevel(actor) || 0
    if (paladinLevel < 7) return null
    const charismaBonus = Math.max(1, readNumber(context?.abilityMods?.cha ?? getAbilityMods(actor).cha, 0))
    return {
        id: `${actor?.uuid || actor?.id || "paladin"}-aura-of-protection`,
        kind: "aura-of-protection",
        name: "Aura of Protection",
        label: "Aura of Protection",
        sourceName: "Aura of Protection",
        auraRadius: paladinLevel >= 18 ? 30 : 10,
        saveBonusFormula: String(charismaBonus),
        saveAbilities: ["str", "dex", "con", "int", "wis", "cha"],
        tags: ["feature", "paladin", "aura", "saveBonus"]
    }
}

function hasActionTag(action, tag) {
    return Array.isArray(action?.tags) && action.tags.includes(tag)
}

function dedupePassiveEffects(effects = []) {
    const seen = new Set()
    return effects.filter(effect => {
        const key = `${effect.kind}:${effect.sourceId || effect.sourceUuid || normalizeText(effect.sourceName || effect.name)}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

function dedupeRiders(riders) {
    const seen = new Set()
    return riders.filter(rider => {
        const key = `${rider.kind}:${rider.trigger}:${rider.damageType}:${normalizeText(rider.name)}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

function isDivineSmiteItem(item) {
    if (!["feat", "spell"].includes(item?.type)) return false
    const raw = `${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`.toLowerCase()
    const text = normalizeText(`${raw} ${stripHtml(item?.system?.description?.value ?? "")}`)
    return raw.includes("divinesmite")
        || raw.includes("divine-smite")
        || text.includes("divine smite")
        || text.includes("paladin smite")
        || text.includes("paladin s smite")
        || text.includes("божественная кара")
        || text.includes("божественная кара паладина")
        || text.includes("паладинская кара")
}

function mapRadiantSoulRider(item, actor, context = {}) {
    if (!isRadiantSoulItem(item)) return null

    const level = clampInteger(context.level || getActorLevel(actor), 1, 20, 1)
    const riderContext = {
        ...context,
        level,
        abilityMods: context.abilityMods ?? getAbilityMods(actor),
        saveBonuses: context.saveBonuses ?? getSaveBonuses(actor),
        proficiencyBonus: context.proficiencyBonus ?? getProficiencyBonus(actor, level, context.cr ?? "")
    }
    const damageParts = collectionContents(item?.system?.activities)
        .flatMap(activity => getActivityDamageParts(activity, item, actor, riderContext))
        .filter(part => part?.formula)
    const firstPart = damageParts[0] ?? {}

    return {
        id: item?.uuid || item?.id || "radiant-soul",
        name: item?.name || "Radiant Soul",
        kind: "radiant-soul",
        trigger: "damage-hit",
        damageFormula: cleanFormula(firstPart.formula || String(level)),
        damageType: cleanFormula(firstPart.type || "radiant"),
        consumesSpellSlot: false,
        oncePerTurn: true,
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        tags: ["hitEffect", "radiant-soul", "radiant"]
    }
}

function isRadiantSoulItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    const description = normalizeText(stripHtml(item?.system?.description?.value ?? ""))
    return identifier.includes("radiant-soul")
        || identifier.includes("radiantsoul")
        || name === "radiant soul"
        || name.includes("\u0441\u0438\u044f\u044e\u0449\u0430\u044f \u0434\u0443\u0448\u0430")
        || (description.includes("extra radiant damage") && description.includes("attack or a spell"))
}

function mapRelentlessRagePassive(item, actor, context = {}) {
    if (!isRelentlessRageItem(item)) return null

    const barbarianLevel = getBarbarianLevel(actor) || context.level || getActorLevel(actor) || 1
    return {
        id: item?.uuid || item?.id || "relentless-rage",
        kind: "relentless-rage",
        name: item?.name || "Relentless Rage",
        label: item?.name || "Relentless Rage",
        sourceName: item?.name ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        saveAbility: "con",
        dc: 10,
        barbarianLevel,
        restoreFormula: String(barbarianLevel * 2),
        tags: ["passive", "rage", "relentless-rage"]
    }
}

function mapGreatWeaponMasterPassive(item, actor, context = {}) {
    if (!isGreatWeaponMasterItem(item)) return null

    const proficiencyBonus = context.proficiencyBonus ?? getProficiencyBonus(actor, context.level || getActorLevel(actor), context.cr ?? "")
    return {
        id: item?.uuid || item?.id || "great-weapon-master",
        kind: "great-weapon-master",
        name: item?.name || "Great Weapon Master",
        label: item?.name || "Great Weapon Master",
        sourceName: item?.name ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        attackPenalty: -Math.max(1, proficiencyBonus),
        damageBonus: Math.max(1, proficiencyBonus) * 2,
        requiresHeavy: true,
        tags: ["passive", "attack-modifier", "great-weapon-master"]
    }
}

function mapRecklessAttackPassive(item, actor, context = {}) {
    if (!isRecklessAttackItem(item)) return null

    return {
        id: item?.uuid || item?.id || "reckless-attack",
        kind: "reckless-attack",
        name: item?.name || "Reckless Attack",
        label: item?.name || "Reckless Attack",
        sourceName: item?.name ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        grantsAdvantage: true,
        grantsAttackersAdvantage: true,
        tags: ["passive", "advantage", "reckless-attack"]
    }
}

function isGreatWeaponMasterItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    return identifier.includes("great-weapon-master")
        || identifier.includes("great weapon master")
        || name.includes("great weapon master")
        || name.includes("\u043c\u0430\u0441\u0442\u0435\u0440 \u0431\u043e\u043b\u044c\u0448\u043e\u0433\u043e \u043e\u0440\u0443\u0436\u0438\u044f")
}

function isRecklessAttackItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    return identifier.includes("reckless-attack")
        || identifier.includes("reckless attack")
        || name.includes("reckless attack")
        || name.includes("\u0431\u0435\u0437\u0440\u0430\u0441\u0441\u0443\u0434\u043d\u0430\u044f \u0430\u0442\u0430\u043a\u0430")
}

function isRelentlessRageItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    return identifier.includes("relentless-rage")
        || identifier.includes("relentless rage")
        || name === "relentless rage"
        || name.includes("\u043d\u0435\u043f\u0440\u0435\u043a\u043b\u043e\u043d\u043d\u0430\u044f \u044f\u0440\u043e\u0441\u0442\u044c")
}

function isSupportedActionItem(item) {
    const type = item?.type
    return ["weapon", "spell", "feat"].includes(type)
}

function isUsableAction(item) {
    return mapItemActions(item, item?.actor ?? null, {}).length > 0
}

function isPreparedOrAlwaysSpell(item, actor) {
    if (item?.type !== "spell") return true
    if (getSpellLevel(item) <= 0) return true
    if (actor?.type === "npc") return true

    const prepared = readNumber(item?.system?.prepared, NaN)
    if (prepared > 0) return true
    if (item?.system?.preparation?.prepared === true) return true

    const method = String(item?.system?.method ?? item?.system?.preparation?.mode ?? "").toLowerCase()
    if (["always", "atwill", "innate", "pact"].includes(method)) return true

    return false
}

function getSpellLevel(item) {
    return clampInteger(item?.system?.level, 0, 9, 0)
}

function spellConsumesSlot(item) {
    if (item?.type !== "spell") return false
    if (getSpellLevel(item) <= 0) return false

    const method = String(item?.system?.method ?? item?.system?.preparation?.mode ?? "").toLowerCase()
    if (["atwill", "innate"].includes(method)) return false
    return true
}

function mapRageAction(item, actor, context) {
    if (!isRageItem(item)) return null

    const barbarianLevel = getBarbarianLevel(actor) || context?.level || 1
    const usesData = item?.system?.uses ?? {}
    const fallbackUses = getDefaultRageUses(barbarianLevel)
    const uses = readNumber(usesData.max, fallbackUses)
    const usesRemaining = readNumber(usesData.max, 0) > 0
        ? getUsesRemaining(usesData)
        : uses

    return new CombatActionModel({
        id: item?.uuid || item?.id || "rage",
        name: item?.name || "Rage",
        type: "effect",
        actionSlot: item?.system?.activation?.type ?? "bonus",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "Rage",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        uses,
        usesRemaining,
        atWill: uses <= 0,
        consumesResource: uses > 0,
        resourceLabel: item?.name || "Rage",
        effect: {
            kind: "rage",
            label: item?.name || "Rage",
            durationRounds: 10,
            damageBonus: getRageDamageBonus(barbarianLevel),
            resistances: ["bludgeoning", "piercing", "slashing"],
            tags: ["rage"]
        },
        tags: ["feature", "rage", "effect"]
    })
}

function mapWoundedRageAction(item, actor, context) {
    if (!isWoundedRageItem(item)) return null

    const barbarianLevel = getBarbarianLevel(actor) || context?.level || 1
    const rageItem = collectionContents(actor?.items).find(entry => isRageItem(entry))
    const usesData = rageItem?.system?.uses ?? {}
    const fallbackUses = getDefaultRageUses(barbarianLevel)
    const uses = readNumber(usesData.max, fallbackUses)
    const usesRemaining = readNumber(usesData.max, 0) > 0
        ? getUsesRemaining(usesData)
        : uses

    return new CombatActionModel({
        id: item?.uuid || item?.id || "wounded-rage",
        name: item?.name || "Wounded Rage",
        type: "reaction",
        actionSlot: "reaction",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "Wounded Rage",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        uses,
        usesRemaining,
        atWill: uses <= 0,
        consumesResource: uses > 0,
        resourceLabel: rageItem?.name || "Rage",
        reaction: { kind: "rage-on-damage" },
        effect: {
            kind: "rage",
            label: rageItem?.name || "Rage",
            durationRounds: 10,
            damageBonus: getRageDamageBonus(barbarianLevel),
            resistances: ["bludgeoning", "piercing", "slashing"],
            tags: ["rage"]
        },
        tags: ["feature", "rage", "reaction", "rage-on-damage"]
    })
}

function isRageItem(item) {
    if (item?.type !== "feat") return false
    if (isRageBeyondDeathItem(item) || isWoundedRageItem(item)) return false
    const identifiers = [item?.system?.identifier, item?.identifier]
        .map(value => normalizeText(value).replace(/\s+/g, "-"))
        .filter(Boolean)
    const name = normalizeText(item?.name ?? "")
    return identifiers.includes("rage")
        || identifiers.includes("barbarian-rage")
        || name === "rage"
        || name.startsWith("rage ")
        || name === "\u044f\u0440\u043e\u0441\u0442\u044c"
        || name.startsWith("\u044f\u0440\u043e\u0441\u0442\u044c ")
}

function isRageBeyondDeathItem(item) {
    if (item?.type !== "feat") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    return text.includes("rage-beyond-death")
        || text.includes("rage beyond death")
        || text.includes("\u044f\u0440\u043e\u0441\u0442\u044c \u043f\u0440\u0435\u0432\u044b\u0448\u0435 \u0441\u043c\u0435\u0440\u0442")
}

function isWoundedRageItem(item) {
    if (item?.type !== "feat") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""} ${stripHtml(item?.system?.description?.value ?? "")}`)
    return text.includes("wounded-rage")
        || text.includes("wounded rage")
        || text.includes("\u044f\u0440\u043e\u0441\u0442\u044c \u043e\u0442 \u0440\u0430\u043d\u0435\u043d\u0438")
        || (text.includes("\u043f\u043e\u043b\u0443\u0447\u0430\u0435\u0442\u0435 \u0443\u0440\u043e\u043d") && text.includes("\u0432\u043f\u0430\u0434\u0430\u0435\u0442\u0435 \u0432 \u044f\u0440\u043e\u0441\u0442\u044c"))
        || (text.includes("take damage") && text.includes("enter your rage"))
}

function getRageDamageBonus(level) {
    const barbarianLevel = clampInteger(level, 1, 20, 1)
    if (barbarianLevel >= 16) return 4
    if (barbarianLevel >= 9) return 3
    return 2
}

function getDefaultRageUses(level) {
    const barbarianLevel = clampInteger(level, 1, 20, 1)
    if (barbarianLevel >= 17) return 6
    if (barbarianLevel >= 12) return 5
    if (barbarianLevel >= 6) return 4
    if (barbarianLevel >= 3) return 3
    return 2
}

function mapKnownSpellEffectAction(item, actor, context = {}) {
    if (item?.type !== "spell") return null
    const kind = knownSpellEffectKind(item)
    if (!kind) return null

    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const base = {
        id: item?.uuid || item?.id || kind,
        name: item?.name || kind,
        type: "effect",
        actionSlot: item?.system?.activation?.type ?? (["hunters-mark", "hex", "shield-of-faith"].includes(kind) ? "bonus" : "action"),
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        targetCount: 1,
        targetMode: "self",
        range: readNumber(item?.system?.range?.value, 30),
        atWill: false,
        consumesResource: consumesSpellSlot,
        tags: ["spell", "effect", "concentration", kind]
    }

    if (kind === "bless") return new CombatActionModel({
        ...base,
        targetCount: 3,
        targetMode: "allies",
        range: 30,
        effect: {
            kind,
            label: item?.name || "Bless",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            attackBonusFormula: "1d4",
            saveBonusFormula: "1d4",
            upcastTargets: true,
            tags: ["concentration", "buff", "bless"]
        }
    })

    if (kind === "hunters-mark") return new CombatActionModel({
        ...base,
        targetMode: "enemy",
        range: 90,
        effect: {
            kind,
            label: item?.name || "Hunter's Mark",
            concentration: true,
            durationRounds: 100,
            targetTeam: "enemy",
            applyToCaster: true,
            weaponDamageParts: [{ formula: "1d6", type: "" }],
            tags: ["concentration", "mark", "weapon"]
        }
    })

    if (kind === "hex") return new CombatActionModel({
        ...base,
        targetMode: "enemy",
        range: 90,
        effect: {
            kind,
            label: item?.name || "Hex",
            concentration: true,
            durationRounds: 100,
            targetTeam: "enemy",
            applyToCaster: true,
            attackDamageParts: [{ formula: "1d6", type: "necrotic" }],
            tags: ["concentration", "mark", "necrotic"]
        }
    })

    if (kind === "shield-of-faith") return new CombatActionModel({
        ...base,
        targetMode: "allies",
        range: 60,
        effect: {
            kind,
            label: item?.name || "Shield of Faith",
            concentration: true,
            durationRounds: 100,
            targetTeam: "allies",
            acBonus: 2,
            tags: ["concentration", "ac"]
        }
    })

    if (kind === "haste") return new CombatActionModel({
        ...base,
        spellLevel: Math.max(3, spellLevel),
        targetMode: "allies",
        range: 30,
        effect: {
            kind,
            label: item?.name || "Haste",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            acBonus: 2,
            dexSaveAdvantage: true,
            hastedWeaponAttack: true,
            skipTurnOnEnd: true,
            tags: ["concentration", "haste"]
        }
    })

    if (kind === "greater-invisibility") return new CombatActionModel({
        ...base,
        spellLevel: Math.max(4, spellLevel),
        targetMode: "allies",
        range: 5,
        effect: {
            kind,
            label: item?.name || "Greater Invisibility",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            attackAdvantage: true,
            attackersDisadvantage: true,
            tags: ["concentration", "invisible", "advantage"]
        }
    })

    if (kind === "tensers-transformation") return new CombatActionModel({
        ...base,
        spellLevel: Math.max(6, spellLevel),
        targetMode: "self",
        range: 0,
        effect: {
            kind,
            label: item?.name || "Tenser's Transformation",
            concentration: true,
            durationRounds: 100,
            targetTeam: "self",
            tempHpFormula: "50",
            attackAdvantage: true,
            extraWeaponAttacks: 2,
            weaponDamageParts: [{ formula: "2d12", type: "force" }],
            saveBonusFormula: "",
            saveAbilities: ["str", "con"],
            tags: ["concentration", "weapon", "tenser"]
        }
    })

    if (kind === "misty-step") return new CombatActionModel({
        ...base,
        type: "effect",
        actionSlot: "bonus",
        spellLevel: Math.max(2, spellLevel),
        targetMode: "self",
        range: 30,
        effect: {
            kind,
            label: item?.name || "Misty Step",
            targetTeam: "self",
            tags: ["teleport", "movement"]
        },
        tags: ["spell", "teleport", "misty-step"]
    })

    return null
}

function knownSpellEffectKind(item) {
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    if (text.includes("bless") || text.includes("\u0431\u043b\u0430\u0433\u043e\u0441\u043b\u043e\u0432")) return "bless"
    if (text.includes("hunter-s-mark") || text.includes("hunters-mark") || text.includes("hunter s mark") || text.includes("hunter's mark") || text.includes("\u043c\u0435\u0442\u043a\u0430 \u043e\u0445\u043e\u0442\u043d")) return "hunters-mark"
    if (text === "hex" || text.includes(" hex") || text.includes("hex ") || text.includes("\u0441\u0433\u043b\u0430\u0437")) return "hex"
    if (text.includes("shield-of-faith") || text.includes("shield of faith") || text.includes("\u0449\u0438\u0442 \u0432\u0435\u0440\u044b")) return "shield-of-faith"
    if (text === "haste" || text.includes(" haste") || text.includes("haste ") || text.includes("\u0443\u0441\u043a\u043e\u0440\u0435\u043d")) return "haste"
    if (text.includes("greater-invisibility") || text.includes("greater invisibility") || text.includes("\u0432\u044b\u0441\u0448\u0430\u044f \u043d\u0435\u0432\u0438\u0434")) return "greater-invisibility"
    if (text.includes("tenser") || text.includes("\u0442\u0440\u0430\u043d\u0441\u0444\u043e\u0440\u043c\u0430\u0446\u0438\u044f \u0442\u0435\u043d\u0437")) return "tensers-transformation"
    if (text.includes("misty-step") || text.includes("misty step") || text.includes("\u0442\u0443\u043c\u0430\u043d\u043d\u044b\u0439 \u0448\u0430\u0433")) return "misty-step"
    return ""
}

function mapTwilightSanctuaryAction(item, actor, context = {}) {
    if (!isTwilightSanctuaryItem(item)) return null
    const clericLevel = getClericLevel(actor) || context.level || getActorLevel(actor) || 1
    const usesData = item?.system?.uses ?? {}
    const uses = readNumber(usesData.max, 1)
    return new CombatActionModel({
        id: item?.uuid || item?.id || "twilight-sanctuary",
        name: item?.name || "Twilight Sanctuary",
        type: "effect",
        actionSlot: item?.system?.activation?.type ?? "action",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        uses,
        usesRemaining: getUsesRemaining(usesData) || uses,
        atWill: uses <= 0,
        consumesResource: uses > 0,
        resourceLabel: item?.name || "Channel Divinity",
        targetMode: "self",
        effect: {
            kind: "twilight-sanctuary",
            label: item?.name || "Twilight Sanctuary",
            durationRounds: 10,
            auraRadius: 30,
            endOfTurnTempHpFormula: `1d6 + ${clericLevel}`,
            tags: ["aura", "tempHP", "twilight-sanctuary"]
        },
        tags: ["feature", "channel-divinity", "effect", "twilight-sanctuary"]
    })
}

function isTwilightSanctuaryItem(item) {
    if (item?.type !== "feat") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""} ${stripHtml(item?.system?.description?.value ?? "")}`)
    return text.includes("twilight-sanctuary")
        || text.includes("twilight sanctuary")
        || text.includes("\u0441\u0443\u043c\u0435\u0440\u0435\u0447\u043d\u043e\u0435 \u0441\u0432\u044f\u0442\u0438\u043b\u0438\u0449")
        || text.includes("sumerechnoe-svyatil")
        || text.includes("sumerechnoe svyatil")
        || (text.includes("svyatil") && (text.includes("sumerech") || text.includes("provedenie-energii") || text.includes("provedenie energii")))
}

function mapItemActions(item, actor, context) {
    if (!isPreparedOrAlwaysSpell(item, actor)) return []
    if (isRadiantSoulItem(item) || isRelentlessRageItem(item) || isGreatWeaponMasterItem(item) || isRecklessAttackItem(item) || isRageBeyondDeathItem(item) || isWoundedRageItem(item)) return []
    const knownSpellEffect = mapKnownSpellEffectAction(item, actor, context)
    if (knownSpellEffect) return [knownSpellEffect]
    const twilightSanctuary = mapTwilightSanctuaryAction(item, actor, context)
    if (twilightSanctuary) return [twilightSanctuary]

    const activities = collectionContents(item?.system?.activities)
    const reactionAction = mapReactionSpellAction(activities[0], item, { force: true })
    if (reactionAction) return [reactionAction]

    const activityActions = activities
        .map(activity => mapActivityAction(activity, item, actor, context))
        .filter(Boolean)

    if (activityActions.length) return activityActions

    const legacyAction = mapLegacyItemAction(item, actor, context)
    if (legacyAction) return [legacyAction]

    const utilitySpell = mapUnsupportedPreparedSpellAction(item, activities[0], actor, context)
    return utilitySpell ? [utilitySpell] : []
}

function mapUnsupportedPreparedSpellAction(item, activity, actor, context) {
    if (item?.type !== "spell") return null
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const target = getActivityTarget(activity, item)
    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-utility`,
        name: item?.name ?? activity?.name ?? "Spell",
        type: "utility",
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        targetCount: target.targetCount,
        range: target.range || readNumber(activity?.range?.value ?? item?.system?.range?.value, 0),
        disabled: true,
        tags: ["spell", "utility", "unsupported"]
    })
}

function mapLegacyItemAction(item, actor, context) {
    const damageFormula = resolveFormulaReferences(getDamageFormula(item), actor, context, item)
    const healingFormula = resolveFormulaReferences(getHealingFormula(item), actor, context, item)
    const damageType = getDamageType(item)
    const damageParts = damageFormula ? [{ formula: damageFormula, type: damageType }] : []
    const save = item?.system?.save ?? {}
    const actionType = healingFormula ? "heal" : (save.ability || save.dc ? "save" : "attack")
    const attackTags = actionType === "attack" ? [...new Set([...getLegacyAttackTags(item, actor, context), ...getWeaponPropertyTags(item)])] : []
    const target = normalizeTargetData(item?.system?.target ?? {})
    const sourceArea = isSourceCenteredRadiusActionName(item?.name, actionType)
    const isAoE = target.isAoE
    const saveHalf = actionType === "save" && isSaveHalfItem(item)
    const usesData = item?.system?.uses ?? {}
    const uses = readNumber(usesData.max, 0)
    const rechargeValue = getRechargeValue(usesData, item?.system?.recharge)
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const attackBonus = readFormulaNumber(
        item?.system?.attack?.bonus ?? item?.system?.attackBonus,
        actor,
        context,
        estimateAttackBonus(context),
        item
    )

    if (!damageFormula && !healingFormula) return null

    return new CombatActionModel({
        id: item.uuid || item.id,
        name: item.name ?? "Действие",
        type: actionType,
        actionSlot: item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        legendaryCost: getActivationCost(item?.system?.activation),
        sourceId: item.id ?? item._id ?? "",
        sourceUuid: item.uuid ?? "",
        sourceName: item.name ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        attackBonus,
        saveDC: readFormulaNumber(save.dc, actor, context, getActorSaveDC(actor, context), item),
        saveAbility: save.ability || "dex",
        damageFormula,
        healingFormula,
        damageType,
        damageParts,
        targetCount: sourceArea ? 20 : target.targetCount,
        targetMode: "lowestHP",
        range: target.range || readNumber(item?.system?.range?.value, 5),
        areaSize: sourceArea ? target.range || target.areaSize || 15 : target.areaSize,
        areaWidth: target.areaWidth,
        aoeAngle: target.aoeAngle,
        areaOrigin: sourceArea ? "self" : target.areaOrigin,
        isAoE: isAoE || sourceArea,
        aoeShape: sourceArea ? "radius" : target.aoeShape,
        uses,
        usesRemaining: getUsesRemaining(usesData),
        recharge: rechargeValue,
        atWill: !uses && !rechargeValue,
        consumesResource: uses > 0 || rechargeValue > 0,
        attacks: actionType === "attack"
            ? [{
                name: item.name ?? "Атака",
                attackBonus,
                damageFormula,
                damageType,
                damageParts,
                sourceId: item.id ?? item._id ?? "",
                sourceUuid: item.uuid ?? "",
                sourceName: item.name ?? "",
                img: item?.img ?? "",
                sourceImg: item?.img ?? "",
                tags: attackTags
            }]
            : [],
        tags: [
            item.type === "spell" ? "spell" : "weapon",
            item.type === "weapon" ? "weaponAttack" : "",
            ...attackTags,
            isAoE ? "aoe" : "",
            saveHalf ? "saveHalf" : "",
            uses > 0 ? "limited" : "",
            rechargeValue > 0 ? "recharge" : ""
        ].filter(Boolean)
    })
}

function mapActivityAction(activity, item, actor, context) {
    const type = getActivityType(activity)
    const damageParts = getActivityDamageParts(activity, item, actor, context)
    const sleepAction = mapSleepAction(activity, item, actor, context, damageParts)
    if (sleepAction) return sleepAction

    const bladeCantripAction = mapBladeCantripAction(activity, item, actor, context, damageParts)
    if (bladeCantripAction) return bladeCantripAction

    const damageFormula = joinFormulaParts(damageParts.map(part => part.formula))
    const healingFormula = resolveFormulaReferences(getActivityHealingFormula(activity, item), actor, context, item, activity)
    const hasSave = hasActivitySave(activity)
    const conditionPayload = getActivityConditionPayload(activity, item)
    const actionType = healingFormula ? "heal" : (type === "save" || (type === "damage" && hasSave) ? "save" : (type === "damage" ? "damage" : "attack"))
    const attackTags = actionType === "attack" ? [...new Set([...getActivityAttackTags(activity, item, actor, context), ...getWeaponPropertyTags(item)])] : []
    const reactionAction = mapReactionSpellAction(activity, item)
    if (reactionAction && !damageFormula && !healingFormula) return reactionAction

    if (!damageFormula && !healingFormula && !conditionPayload) return null
    if (!["attack", "save", "heal", "damage"].includes(type) && !damageFormula && !healingFormula) return null

    const target = getActivityTarget(activity, item)
    const isAoE = target.isAoE
    const saveHalf = actionType === "save" && isSaveHalfActivity(activity, item)
    const usesData = hasUsesData(activity?.uses) ? activity.uses : item?.system?.uses ?? {}
    const uses = readNumber(usesData.max, 0)
    const rechargeValue = getRechargeValue(usesData, item?.system?.recharge)
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const attackBonus = getActivityAttackBonus(activity, item, actor, context)
    const saveDC = getActivitySaveDC(activity, actor, context, item)
    const damageType = getActivityDamageType(activity, item, damageParts)
    const attackName = activity?.name && activity.name !== item?.name
        ? `${item.name}: ${activity.name}`
        : item?.name ?? activity?.name ?? "Действие"
    const sourceArea = isSourceCenteredRadiusActionName(attackName, actionType)

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-${activity?._id || activity?.id || type}`,
        name: attackName,
        type: actionType,
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        legendaryCost: getActivationCost(activity?.activation ?? item?.system?.activation),
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        attackBonus,
        saveDC,
        saveAbility: getActivitySaveAbility(activity) || "dex",
        conditionPayload,
        damageFormula,
        healingFormula,
        damageType,
        damageParts,
        targetCount: sourceArea ? 20 : target.targetCount,
        targetMode: "lowestHP",
        range: target.range || readNumber(activity?.range?.value ?? item?.system?.range?.value, 5),
        areaSize: sourceArea ? target.range || target.areaSize || 15 : target.areaSize,
        areaWidth: target.areaWidth,
        aoeAngle: target.aoeAngle,
        areaOrigin: sourceArea ? "self" : target.areaOrigin,
        isAoE: isAoE || sourceArea,
        aoeShape: sourceArea ? "radius" : target.aoeShape,
        uses,
        usesRemaining: getUsesRemaining(usesData),
        recharge: rechargeValue,
        atWill: !uses && !rechargeValue,
        consumesResource: uses > 0 || rechargeValue > 0,
        attacks: actionType === "attack"
            ? [{
                name: item?.name ?? attackName,
                attackBonus,
                damageFormula,
                damageType,
                damageParts,
                sourceId: item?.id ?? item?._id ?? "",
                sourceUuid: item?.uuid ?? "",
                sourceName: item?.name ?? attackName,
                img: activity?.img || item?.img || "",
                sourceImg: item?.img ?? activity?.img ?? "",
                tags: attackTags
            }]
            : [],
        tags: [
            item?.type === "spell" ? "spell" : "weapon",
            item?.type === "weapon" ? "weaponAttack" : "",
            ...attackTags,
            type,
            isAoE ? "aoe" : "",
            saveHalf ? "saveHalf" : "",
            uses > 0 ? "limited" : "",
            rechargeValue > 0 ? "recharge" : ""
        ].filter(Boolean)
    })
}

function mapBladeCantripAction(activity, item, actor, context, preparedDamageParts = null) {
    if (!isBladeCantripItem(item)) return null

    const weaponAction = pickBestAction(collectionContents(actor?.items)
        .filter(entry => entry?.type === "weapon")
        .flatMap(entry => mapItemActions(entry, actor, context))
        .filter(action => action.type === "attack" && action.actionSlot === "action")
        .filter(action => {
            const attack = action.attacks?.[0] ?? action
            const tags = new Set([...(action.tags ?? []), ...(attack.tags ?? [])].map(tag => String(tag).toLowerCase()))
            return tags.has("weaponattack") && (tags.has("melee") || tags.has("mwak"))
        }))
    if (!weaponAction) return null

    const weaponAttack = weaponAction.attacks?.[0] ?? weaponAction
    const cantripParts = Array.isArray(preparedDamageParts)
        ? preparedDamageParts
        : getActivityDamageParts(activity, item, actor, context)
    const weaponParts = Array.isArray(weaponAttack.damageParts) && weaponAttack.damageParts.length
        ? weaponAttack.damageParts.map(part => ({ ...part }))
        : [{ formula: weaponAttack.damageFormula || weaponAction.damageFormula || "1d8", type: weaponAttack.damageType || weaponAction.damageType || "" }]
    const damageParts = [...weaponParts, ...cantripParts.map(part => ({ ...part }))]
    const tags = [...new Set([...(weaponAction.tags ?? []), "spell", "cantrip", "bladeCantrip", "weaponAttack", "noExtraAttack"])]

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-blade-cantrip`,
        name: item?.name ?? "Blade Cantrip",
        type: "attack",
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel: 0,
        requiresSpellSlot: false,
        consumesSpellSlot: false,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || weaponAttack.img || weaponAction.img || "",
        sourceImg: item?.img || activity?.img || weaponAttack.sourceImg || weaponAction.sourceImg || "",
        attackBonus: weaponAttack.attackBonus ?? weaponAction.attackBonus,
        damageFormula: joinFormulaParts(damageParts.map(part => part.formula)),
        damageType: damageTypeLabel(damageParts),
        damageParts,
        targetCount: 1,
        targetMode: "lowestHP",
        range: readNumber(activity?.range?.value ?? item?.system?.range?.value, weaponAction.range || 5),
        atWill: true,
        attacks: [{
            ...weaponAttack,
            name: item?.name ?? weaponAttack.name ?? weaponAction.name,
            attackBonus: weaponAttack.attackBonus ?? weaponAction.attackBonus,
            damageFormula: joinFormulaParts(damageParts.map(part => part.formula)),
            damageType: damageTypeLabel(damageParts),
            damageParts,
            img: activity?.img || item?.img || weaponAttack.img || weaponAction.img || "",
            sourceImg: item?.img || activity?.img || weaponAttack.sourceImg || weaponAction.sourceImg || "",
            sourceId: item?.id ?? item?._id ?? weaponAttack.sourceId ?? "",
            sourceUuid: item?.uuid ?? weaponAttack.sourceUuid ?? "",
            sourceName: item?.name ?? weaponAttack.sourceName ?? "",
            tags
        }],
        tags
    })
}

function isBladeCantripItem(item) {
    if (item?.type !== "spell") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    return text.includes("booming-blade")
        || text.includes("booming blade")
        || text.includes("green-flame-blade")
        || text.includes("green flame blade")
        || text.includes("\u0433\u0440\u043e\u043c\u043e\u0432\u043e\u0439 \u043a\u043b\u0438\u043d\u043e\u043a")
        || text.includes("\u043a\u043b\u0438\u043d\u043e\u043a \u0437\u0435\u043b\u0435\u043d\u043e\u0433\u043e \u043f\u043b\u0430\u043c\u0435\u043d\u0438")
}

function mapSleepAction(activity, item, actor, context, preparedDamageParts = null) {
    if (!isSleepItem(item)) return null

    const damageParts = Array.isArray(preparedDamageParts)
        ? preparedDamageParts
        : getActivityDamageParts(activity, item, actor, context)
    const damageFormula = joinFormulaParts(damageParts.map(part => part.formula)) || "5d8"
    const target = getActivityTarget(activity, item)
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-sleep`,
        name: item?.name ?? "Sleep",
        type: "control",
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "Sleep",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        damageFormula,
        damageParts,
        targetCount: Math.max(20, target.targetCount || 1),
        targetMode: "lowestHP",
        range: target.range || readNumber(activity?.range?.value ?? item?.system?.range?.value, 90),
        areaSize: target.areaSize || 20,
        areaWidth: target.areaWidth,
        aoeAngle: target.aoeAngle,
        isAoE: true,
        aoeShape: target.aoeShape || "sphere",
        atWill: false,
        consumesResource: consumesSpellSlot,
        tags: ["spell", "control", "sleep"]
    })
}

function isSleepItem(item) {
    if (item?.type !== "spell") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    return text === "sleep"
        || text.includes(" sleep")
        || text.includes("sleep ")
        || text.includes("/ sleep")
        || text.includes("\u0441\u043e\u043d")
}

function mapReactionSpellAction(activity, item, { force = false } = {}) {
    if (item?.type !== "spell") return null
    const kind = inferReactionSpellKind(item)
    if (!kind) return null

    const slot = activity?.activation?.type ?? item?.system?.activation?.type ?? "reaction"
    if (!force && slot && slot !== "reaction") return null

    const spellLevel = getSpellLevel(item)
    const reaction = { kind }
    if (kind === "shield") reaction.acBonus = 5
    if (kind === "absorb-elements") reaction.damageTypes = ["acid", "cold", "fire", "lightning", "thunder"]

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-${activity?._id || activity?.id || kind}`,
        name: item?.name ?? reactionLabel(kind),
        type: "reaction",
        actionSlot: "reaction",
        spellLevel,
        requiresSpellSlot: spellConsumesSlot(item),
        consumesSpellSlot: spellConsumesSlot(item),
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        reaction,
        atWill: spellLevel === 0 || !spellConsumesSlot(item),
        consumesResource: spellConsumesSlot(item),
        tags: ["spell", "reaction", kind]
    })
}

function inferReactionSpellKind(item) {
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.name ?? ""}`)
    if ((/(^| )(shield|щит)( |$)/u.test(text) || text === "shield")
        && !text.includes("shield of faith")
        && !text.includes("щит веры")) return "shield"
    if (text.includes("absorb elements") || text.includes("absorb-elements") || text.includes("поглощение стих")) return "absorb-elements"
    if (text.includes("silvery barbs") || text.includes("silvery-barbs") || text.includes("искусная острота") || text.includes("искустная острота") || text.includes("серебрян") || text.includes("серебрянные колкости") || text.includes("серебряные колкости")) return "silvery-barbs"
    return ""
}

function reactionLabel(kind) {
    if (kind === "shield") return "Щит"
    if (kind === "absorb-elements") return "Поглощение стихий"
    if (kind === "silvery-barbs") return "Искусная острота"
    return "Реакция"
}

function getActivityType(activity) {
    return String(activity?.type ?? activity?.metadata?.type ?? activity?.constructor?.metadata?.type ?? activity?._source?.type ?? "").trim()
}

function getDamageFormula(item) {
    const parts = item?.system?.damage?.parts
    if (Array.isArray(parts) && parts.length) {
        return parts
            .map(part => Array.isArray(part) ? part[0] : part?.formula)
            .filter(Boolean)
            .join(" + ")
    }

    const activities = collectionContents(item?.system?.activities)
    for (const activity of activities) {
        const damageParts = activity?.damage?.parts
        if (Array.isArray(damageParts) && damageParts.length) {
            return damageParts
                .map(part => part?.formula ?? (part?.number && part?.denomination ? `${part.number}d${part.denomination}` : ""))
                .filter(Boolean)
                .join(" + ")
        }
    }

    return ""
}

function getActivityDamageFormula(activity, item, actor, context) {
    return joinFormulaParts(getActivityDamageParts(activity, item, actor, context).map(part => part.formula))
}

function getActivityDamageParts(activity, item, actor, context) {
    const prepared = getPreparedDamageParts(activity)
    if (prepared.length) return resolveDamageParts(prepared, actor, context, item, activity)

    const configured = getActivityConfiguredDamageParts(activity, item, actor, context)
    if (configured.length) return configured

    const local = getLocalActivityDamageParts(activity, item, actor, context)
    if (local.length) return resolveDamageParts(local, actor, context, item, activity)

    return []
}

function getLocalActivityDamageParts(activity, item, actor, context) {
    const parts = []
    const type = getActivityType(activity)
    const includeBase = activity?.damage?.includeBase !== false
    const baseFormula = includeBase ? getDamagePartFormula(item?.system?.damage?.base) : ""
    if (baseFormula) {
        parts.push({
            formula: appendWeaponDamageBonuses(baseFormula, activity, item, actor, context),
            type: getDamagePartType(item?.system?.damage?.base)
        })
    }

    const damageParts = activity?.damage?.parts
    if (Array.isArray(damageParts)) {
        for (const part of damageParts) {
            const formula = getDamagePartFormula(part)
            if (formula && formula !== baseFormula) {
                parts.push({
                    formula,
                    type: getDamagePartType(part)
                })
            }
        }
    }

    if (!parts.length && type === "damage") {
        const damage = getDamagePartFormula(activity?.damage)
        if (damage) {
            parts.push({
                formula: damage,
                type: getDamagePartType(activity?.damage)
            })
        }
    }

    return parts
}

function getActivityConfiguredDamageParts(activity, item, actor, context) {
    try {
        if (typeof activity?.getDamageConfig !== "function") return []
        const config = activity.getDamageConfig()
        const typeHints = getLocalActivityDamageParts(activity, item, actor, context).map(part => part.type)
        const rollContext = getActivityFormulaContext(activity, item, actor, { ...context, magicalBonus: getMagicBonus(item) })
        return (config?.rolls ?? [])
            .map((roll, index) => ({
                formula: resolveFormulaReferences(joinFormulaParts(roll?.parts ?? []), actor, rollContext, item, activity),
                type: cleanFormula(roll?.damageType ?? roll?.type ?? roll?.options?.type ?? typeHints[index] ?? "")
            }))
            .filter(part => part.formula)
    } catch (_error) {
        return []
    }
}

function getHealingFormula(item) {
    const healing = item?.system?.healing
    if (typeof healing?.formula === "string") return healing.formula

    const parts = item?.system?.damage?.parts
    if (Array.isArray(parts)) {
        const healingPart = parts.find(part => Array.isArray(part) && String(part[1] ?? "").toLowerCase().includes("healing"))
        if (healingPart) return healingPart[0]
    }

    return ""
}

function getActivityHealingFormula(activity, item) {
    const healing = getDamagePartFormula(activity?.healing)
    if (healing) return healing
    return getHealingFormula(item)
}

function getDamageType(item) {
    const parts = item?.system?.damage?.parts
    if (Array.isArray(parts) && parts.length) {
        const first = parts[0]
        return String(Array.isArray(first) ? first[1] ?? "" : first?.type ?? "").trim()
    }
    return ""
}

function getActivityDamageType(activity, item, damageParts = []) {
    const typedParts = damageParts.map(part => cleanFormula(part?.type)).filter(Boolean)
    if (typedParts.length) return [...new Set(typedParts)].join(", ")

    const prepared = activity?.labels?.damages?.find?.(entry => entry?.damageType)?.damageType
    if (prepared) return String(prepared)

    const baseType = getDamagePartType(item?.system?.damage?.base)
    if (baseType) return baseType

    const activityDamageParts = activity?.damage?.parts
    if (Array.isArray(activityDamageParts) && activityDamageParts.length) return getDamagePartType(activityDamageParts[0])

    return getDamageType(item)
}

function getPreparedDamageFormula(activity) {
    return joinFormulaParts(getPreparedDamageParts(activity).map(part => part.formula))
}

function getPreparedDamageParts(activity) {
    const damages = activity?.labels?.damages
    if (Array.isArray(damages) && damages.length) {
        return damages
            .map(entry => ({
                formula: entry?.formula,
                type: cleanFormula(entry?.damageType ?? entry?.type ?? "")
            }))
            .filter(part => part.formula)
    }

    const damage = activity?.labels?.damage
    if (typeof damage === "string" && /^[\dd+\-*/ ().@]+$/i.test(damage.trim())) {
        return [{ formula: damage.trim(), type: "" }]
    }
    return []
}

function resolveDamageParts(parts, actor, context, item, activity) {
    const rollContext = getActivityFormulaContext(activity, item, actor, context)
    return parts
        .map(part => ({
            formula: resolveFormulaReferences(part?.formula, actor, rollContext, item, activity),
            type: cleanFormula(part?.type ?? "")
        }))
        .filter(part => part.formula)
}

function getDamagePartFormula(part) {
    if (!part) return ""
    if (typeof part === "string") return part
    if (Array.isArray(part)) return cleanFormula(part[0])
    if (typeof part.formula === "string") return cleanFormula(part.formula)
    if (part.custom?.enabled && part.custom?.formula) return cleanFormula(part.custom.formula)

    const number = readNumber(part.number, 0)
    const denomination = readNumber(part.denomination, 0)
    const bonus = cleanFormula(part.bonus || "")
    const dice = number && denomination ? `${number}d${denomination}` : ""
    return joinFormulaParts([dice, bonus])
}

function getDamagePartType(part) {
    if (!part) return ""
    if (Array.isArray(part)) return String(part[1] ?? "").trim()
    const types = part.types
    if (types?.first) return String(types.first() ?? "").trim()
    if (types instanceof Set) return String([...types][0] ?? "").trim()
    if (Array.isArray(types)) return String(types[0] ?? "").trim()
    return String(part.type ?? part.damageType ?? "").trim()
}

function appendWeaponDamageBonuses(formula, activity, item, actor, context) {
    const parts = [formula]
    const type = getActivityType(activity)
    const isWeaponAttack = item?.type === "weapon" && type === "attack"
    const deterministic = !/\d*d\d+/i.test(formula)
    const rollContext = getActivityFormulaContext(activity, item, actor, context)

    if (isWeaponAttack && !deterministic && !/@mod\b/.test(formula) && !hasExplicitDamageBonus(formula)) {
        parts.push(String(getActivityAbilityModifier(activity, item, actor, rollContext)))
    }

    const magic = getMagicBonus(item)
    if (magic) parts.push(String(magic))

    const actionType = getActivityActionType(activity, item)
    const actorDamageBonus = readFormulaNumber(actor?.system?.bonuses?.[actionType]?.damage, actor, rollContext, 0, item, activity)
    if (actorDamageBonus) parts.push(String(actorDamageBonus))

    return joinFormulaParts(parts)
}

function hasExplicitDamageBonus(formula) {
    const text = cleanFormula(formula)
    return /@\w/.test(text) || /(?:^|[^d])\+\s*\d/.test(text) || /-\s*\d/.test(text)
}

function getActivityAttackBonus(activity, item, actor, context) {
    const configured = getActivityConfiguredAttackBonus(activity, item, actor, context)
    if (Number.isFinite(configured)) return configured

    if (activity?.attack?.flat) return getLocalActivityAttackBonus(activity, item, actor, context)

    if (isWeaponActivityAttack(activity, item)) {
        const local = getLocalActivityAttackBonus(activity, item, actor, context)
        if (Number.isFinite(local)) return local
    }

    const prepared = parseSignedNumber(activity?.labels?.modifier ?? activity?.labels?.toHit ?? item?.labels?.modifier)
    if (Number.isFinite(prepared)) return prepared

    return getLocalActivityAttackBonus(activity, item, actor, context)
}

function getActivityConfiguredAttackBonus(activity, item, actor, context) {
    try {
        if (typeof activity?.getAttackData !== "function") return NaN
        const { parts } = activity.getAttackData()
        const rollContext = getActivityFormulaContext(activity, item, actor, { ...context, magicalBonus: getMagicBonus(item) })
        return readFormulaNumber(joinFormulaParts(parts ?? []), actor, rollContext, NaN, item, activity)
    } catch (_error) {
        return NaN
    }
}

function getActivityFormulaContext(activity, item, actor, context = {}) {
    const ability = getFormulaAbilityOverride(activity, item, actor, context)
    if (!ability) return context

    const mod = readNumber(context.abilityMods?.[ability], NaN)
    if (!Number.isFinite(mod)) return context

    return {
        ...context,
        formulaAbility: ability,
        formulaMod: mod,
        attackAbility: ability,
        attackMod: mod
    }
}

function getFormulaAbilityOverride(activity, item, actor, context = {}) {
    const configured = activity?.attack?.ability
    const weaponOverride = getWeaponAttackAbilityOverride(activity, item, actor, context, configured)
    if (weaponOverride) return weaponOverride
    if (configured === "cha") return "cha"

    if (isWeaponActivityAttack(activity, item) && isFinesseWeapon(item) && (!configured || configured === "str" || configured === "dex")) {
        const finesseAbility = getBaselineWeaponAbility(activity, item, context, configured)
        if (finesseAbility && finesseAbility !== configured) return finesseAbility
    }

    return ""
}

function getLocalActivityAttackBonus(activity, item, actor, context) {
    const fallback = estimateAttackBonus(context)
    if (activity?.attack?.flat) return readFormulaNumber(activity.attack.bonus, actor, context, fallback, item, activity)

    const magic = getMagicBonus(item)
    const rollContext = getActivityFormulaContext(activity, item, actor, { ...context, magicalBonus: magic })
    const abilityMod = getActivityAbilityModifier(activity, item, actor, rollContext)
    const proficiency = getItemProficiencyBonus(item, actor, rollContext, activity)
    const attackBonusFormula = activity?.attack?.bonus
    const activityBonus = readFormulaNumber(attackBonusFormula, actor, rollContext, 0, item, activity)
    const itemMagic = formulaReferencesMagic(attackBonusFormula) ? 0 : magic
    const actionType = getActivityActionType(activity, item)
    const actorBonus = readFormulaNumber(actor?.system?.bonuses?.[actionType]?.attack, actor, rollContext, 0, item, activity)
    return Math.round(abilityMod + proficiency + activityBonus + itemMagic + actorBonus)
}

function getActivityAbilityModifier(activity, item, actor, context) {
    const ability = getActivityAbility(activity, item, actor, context)
    return ability ? readNumber(context.abilityMods?.[ability], bestAbilityMod(context)) : bestAbilityMod(context)
}

function getActivityAbility(activity, item, actor, context) {
    const configured = activity?.attack?.ability
    const weaponOverride = getWeaponAttackAbilityOverride(activity, item, actor, context, configured)
    if (weaponOverride) return weaponOverride

    if (isWeaponActivityAttack(activity, item) && isFinesseWeapon(item) && (!configured || configured === "str" || configured === "dex")) {
        return getBaselineWeaponAbility(activity, item, context, configured)
    }

    if (configured && configured !== "none" && configured !== "spellcasting") return configured
    if (configured === "spellcasting" || activity?.attack?.type?.classification === "spell") return getSpellcastingAbility(actor, context)

    const attackType = activity?.attack?.type?.value ?? item?.system?.attackType
    if (attackType === "ranged") return "dex"
    if (attackType === "melee") return "str"

    return bestAbilityKey(context)
}

function getWeaponAttackAbilityOverride(activity, item, actor, context, configured = "") {
    if (!isWeaponActivityAttack(activity, item)) return ""
    if (configured === "cha") return ""
    if (!hasCharismaWeaponFeature(actor)) return ""

    const charismaMod = readNumber(context.abilityMods?.cha, NaN)
    if (!Number.isFinite(charismaMod)) return ""

    const baselineAbility = getBaselineWeaponAbility(activity, item, context, configured)
    const baselineMod = readNumber(context.abilityMods?.[baselineAbility], -Infinity)
    return charismaMod >= baselineMod ? "cha" : ""
}

function isWeaponActivityAttack(activity, item) {
    if (getActivityType(activity) !== "attack") return false
    const classification = activity?.attack?.type?.classification
    const actionType = getActivityActionType(activity, item)
    return item?.type === "weapon"
        || classification === "weapon"
        || actionType === "mwak"
        || actionType === "rwak"
}

function getBaselineWeaponAbility(activity, item, context, configured = "") {
    const attackType = activity?.attack?.type?.value ?? item?.system?.attackType
    if (isFinesseWeapon(item) && (!configured || configured === "str" || configured === "dex")) {
        const str = readNumber(context.abilityMods?.str, 0)
        const dex = readNumber(context.abilityMods?.dex, 0)
        return dex > str ? "dex" : "str"
    }
    if (configured && configured !== "none" && configured !== "spellcasting") return configured
    if (attackType === "ranged") return "dex"
    return "str"
}

function isFinesseWeapon(item) {
    return new Set(getWeaponPropertyTags(item)).has("finesse")
}

function hasCharismaWeaponFeature(actor) {
    if (getWarlockLevel(actor) <= 0) return false
    if (collectionContents(actor?.items).some(isCharismaWeaponFeatureItem)) return true

    return Object.entries(actor?.system?.classes ?? {}).some(([key, value]) => {
        if (!isWarlockClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`)) return false
        return isCharismaWeaponFeatureText(`${value?.subclassIdentifier ?? ""} ${value?.subclass?.identifier ?? ""} ${value?.subclass?.name ?? ""} ${value?.subclassName ?? ""}`)
    })
}

function isCharismaWeaponFeatureItem(item) {
    const text = normalizeText([
        item?.name,
        item?.system?.identifier,
        item?.identifier,
        item?.system?.subclassIdentifier,
        item?.system?.subclass?.identifier,
        item?.system?.subclass?.name,
        stripHtml(item?.system?.description?.value ?? "")
    ].filter(Boolean).join(" "))
    return isCharismaWeaponFeatureText(text)
}

function isCharismaWeaponFeatureText(value) {
    const text = normalizeText(value)
    return text.includes("hexblade")
        || text.includes("hex blade")
        || text.includes("hex warrior")
        || text.includes("pact of the blade")
        || text.includes("pact weapon")
        || text.includes("\u0432\u0435\u0434\u044c\u043c") && text.includes("\u043a\u043b\u0438\u043d\u043e\u043a")
        || text.includes("\u043f\u0430\u043a\u0442") && text.includes("\u043a\u043b\u0438\u043d\u043a")
        || text.includes("\u043e\u0440\u0443\u0436") && text.includes("\u0445\u0430\u0440\u0438\u0437")
        || text.includes("charisma") && text.includes("weapon") && (text.includes("attack") || text.includes("damage"))
}

function getSpellcastingAbility(actor, context) {
    const ability = actor?.system?.attributes?.spellcasting
    if (ability && context.abilityMods?.[ability] !== undefined) return ability
    return ["int", "wis", "cha"].sort((left, right) => readNumber(context.abilityMods?.[right], 0) - readNumber(context.abilityMods?.[left], 0))[0]
}

function getItemProficiencyBonus(item, actor, context, activity) {
    const term = item?.system?.prof?.term
    if (term) return readFormulaNumber(term, actor, context, context.proficiencyBonus, item, activity)
    if (actor?.type === "npc") return context.proficiencyBonus

    const multiplier = readNumber(item?.system?.proficient, 1)
    return multiplier ? context.proficiencyBonus * multiplier : 0
}

function getMagicBonus(item) {
    if (item?.system?.magicAvailable === false) return 0
    return readNumber(item?.system?.magicalBonus ?? item?.system?.bonus, 0)
}

function formulaReferencesMagic(formula) {
    return /@(?:magicalBonus|weaponMagic)\b/i.test(String(formula ?? ""))
}

function getActivityActionType(activity, item) {
    try {
        if (typeof activity?.getActionType === "function") return activity.getActionType()
    } catch (_error) {
        // Fall back to local inference below.
    }

    const attackType = activity?.attack?.type
    if (attackType?.classification === "spell") return attackType.value === "melee" ? "msak" : "rsak"
    if (attackType?.classification === "weapon" || item?.type === "weapon") return attackType?.value === "ranged" ? "rwak" : "mwak"
    return "mwak"
}

function getActivityAttackTags(activity, item, actor, context) {
    return getAttackStyleTags(getActivityActionType(activity, item), getActivityAbility(activity, item, actor, context))
}

function getLegacyAttackTags(item, actor, context) {
    const configured = cleanFormula(item?.system?.actionType ?? item?.system?.attackType ?? "")
    const actionType = configured || inferItemAttackType(item)
    return getAttackStyleTags(actionType, bestAbilityKey(context))
}

function getAttackStyleTags(actionType, ability = "") {
    const type = cleanFormula(actionType).toLowerCase()
    const tags = []
    if (["mwak", "rwak", "msak", "rsak"].includes(type)) tags.push(type)
    if (type === "mwak" || type === "msak" || type.includes("melee")) tags.push("melee")
    if (type === "rwak" || type === "rsak" || type.includes("ranged")) tags.push("ranged")
    if (ability) tags.push(cleanFormula(ability).toLowerCase())
    return [...new Set(tags.filter(Boolean))]
}

function getWeaponPropertyTags(item) {
    if (item?.type !== "weapon") return []
    const rawProperties = [
        ...collectionContents(item?.system?.properties),
        ...collectionContents(item?.system?.type?.properties)
    ].map(value => normalizeText(value).replace(/\s+/g, "-"))
    const tags = []
    if (rawProperties.some(value => ["hvy", "heavy", "\u0442\u044f\u0436\u0435\u043b\u043e\u0435"].includes(value))) tags.push("heavy")
    if (rawProperties.some(value => ["two", "two-handed", "twohanded", "\u0434\u0432\u0443\u0440\u0443\u0447\u043d\u043e\u0435"].includes(value))) tags.push("twoHanded")
    if (rawProperties.some(value => ["rch", "reach", "\u0434\u043b\u0438\u043d\u043d\u043e\u0435"].includes(value))) tags.push("reach")
    if (rawProperties.some(value => ["fin", "finesse", "\u0444\u0435\u0445\u0442\u043e\u0432\u0430\u043b\u044c\u043d\u043e\u0435"].includes(value))) tags.push("finesse")
    return [...new Set(tags)]
}

function inferItemAttackType(item) {
    if (item?.type === "spell") return "rsak"
    const text = normalizeText(`${item?.system?.type?.value ?? ""} ${item?.system?.type?.baseItem ?? ""} ${item?.system?.type?.subtype ?? ""} ${item?.name ?? ""}`)
    if (text.includes("ranged") || text.includes("bow") || text.includes("crossbow") || text.includes("sling") || text.includes("dart")) return "rwak"
    return "mwak"
}

function getActivitySaveDC(activity, actor, context, item) {
    const prepared = readNumber(activity?.save?.dc?.value, NaN)
    if (Number.isFinite(prepared)) return prepared

    const calculation = activity?.save?.dc?.calculation
    if (calculation && calculation !== "initial") {
        const ability = calculation === "spellcasting" ? getSpellcastingAbility(actor, context) : calculation
        const abilityDc = readNumber(actor?.system?.abilities?.[ability]?.dc, NaN)
        if (Number.isFinite(abilityDc)) return abilityDc
        return 8 + context.proficiencyBonus + readNumber(context.abilityMods?.[ability], 0)
    }

    return readFormulaNumber(activity?.save?.dc?.formula, actor, context, getActorSaveDC(actor, context), item, activity)
}

function hasActivitySave(activity) {
    const save = activity?.save
    if (!save) return false
    if (getActivitySaveAbility(activity)) return true
    if (save?.dc?.value !== undefined || save?.dc?.formula || save?.dc?.calculation) return true
    return false
}

function isSaveHalfActivity(activity, item) {
    return [
        activity?.damage?.onSave,
        activity?.save?.onSave,
        activity?.damage?.application,
        activity?.damage?.parts?.some?.(part => isSaveHalfValue(part?.onSave)),
        item?.system?.damage?.onSave
    ].some(isSaveHalfValue)
}

function isSaveHalfItem(item) {
    return [
        item?.system?.damage?.onSave,
        item?.system?.save?.onSave,
        item?.system?.save?.damage
    ].some(isSaveHalfValue)
}

function isSaveHalfValue(value) {
    if (value === true) return true
    if (value === false || value === null || value === undefined) return false
    const text = normalizeText(String(value))
    return text === "half"
        || text.includes("half damage")
        || text.includes("\u043f\u043e\u043b\u043e\u0432")
}

function getActivitySaveAbility(activity) {
    const ability = activity?.save?.ability
    if (typeof ability === "string") return ability
    if (ability?.first) return ability.first()
    if (ability instanceof Set) return [...ability][0]
    if (Array.isArray(ability)) return ability[0]
    return ""
}

function getActivityTarget(activity, item) {
    return normalizeTargetData(activity?.target ?? item?.system?.target ?? {}, activity?.range ?? item?.system?.range ?? {})
}

function normalizeTargetData(target = {}, range = {}) {
    const template = target?.template ?? {}
    const affects = target?.affects ?? {}
    const templateType = String(template.type ?? "").trim()
    const legacyType = String(target.type ?? "").trim()
    const areaTypes = ["circle", "cone", "cube", "cylinder", "line", "radius", "sphere", "square", "wall"]
    const isAoE = areaTypes.includes(templateType) || areaTypes.includes(legacyType)
    const templateSize = firstPositiveNumber(template.size, template.distance, template.value, target.distance, target.size)
    const targetCount = isAoE
        ? Math.max(2, readNumber(affects.count || template.count || target.value, 2))
        : Math.max(1, readNumber(affects.count || target.value, 1))

    return {
        isAoE,
        targetCount,
        aoeShape: isAoE ? templateType || legacyType : "",
        areaSize: templateSize || (isAoE ? readNumber(target.value, 0) : 0),
        areaWidth: readNumber(template.width, 5),
        aoeAngle: readNumber(template.angle, 0),
        areaOrigin: String(template.origin ?? target.origin ?? "").trim(),
        range: firstPositiveNumber(range?.value, templateSize, target.value)
    }
}

function firstPositiveNumber(...values) {
    for (const value of values) {
        const numeric = readNumber(value, 0)
        if (numeric > 0) return numeric
    }
    return 0
}

function hasUsesData(uses) {
    if (!uses) return false
    if (collectionContents(uses.recovery).length) return true
    if (readNumber(uses.max, 0) > 0) return true
    if (readNumber(uses.spent, 0) > 0) return true
    return false
}

function getRechargeValue(uses = {}, legacyRecharge = {}) {
    const recharge = collectionContents(uses?.recovery).find(entry => entry?.period === "recharge")
    const value = readNumber(recharge?.formula, 0)
    if (value > 0) return value
    return readNumber(legacyRecharge?.value, 0)
}

function getUsesRemaining(uses = {}) {
    const max = readNumber(uses?.max, 0)
    if (!max) return 0
    return Math.max(0, max - readNumber(uses?.spent, 0))
}

function getActivationCost(activation = {}) {
    return Math.max(1, readNumber(activation?.value ?? activation?.cost, 1))
}

function resolveFormulaReferences(formula, actor, context = {}, item = null, activity = null) {
    const text = cleanFormula(formula)
    if (!text || !text.includes("@")) return text

    const rollData = getActorRollData(actor)
    const itemRollData = getItemRollData(item)
    const activityRollData = getActivityRollData(activity)
    return text.replace(/@([a-zA-Z0-9_.-]+)/g, (_match, path) => {
        const value = readFormulaReference(path, rollData, itemRollData, activityRollData, actor, item, activity, context)
        return value === null || value === undefined || value === "" ? "0" : String(value)
    })
}

function readFormulaNumber(value, actor, context, fallback = 0, item = null, activity = null) {
    const raw = cleanFormula(value)
    if (!raw) return fallback

    const resolved = resolveFormulaReferences(raw, actor, context, item, activity)
    if (!resolved) return fallback

    const numeric = Number(resolved)
    if (Number.isFinite(numeric)) return numeric

    const evaluated = evaluateNumericExpression(resolved)
    return Number.isFinite(evaluated) ? evaluated : fallback
}

function readFormulaReference(path, rollData, itemRollData, activityRollData, actor, item, activity, context) {
    if (path === "mod" && context?.formulaMod !== undefined) return context.formulaMod

    const candidates = [
        getPropertyValue(activityRollData, path),
        getPropertyValue(itemRollData, path),
        getPropertyValue(rollData, path),
        getPropertyValue(activityRollData?.system, path),
        getPropertyValue(itemRollData?.system, path),
        getPropertyValue(rollData?.system, path),
        getPropertyValue(activity, path),
        getPropertyValue(item?.system, path),
        getPropertyValue(actor?.system, path),
        getContextFormulaValue(path, context)
    ]

    for (const candidate of candidates) {
        const normalized = normalizeFormulaValue(candidate)
        if (normalized !== null && normalized !== undefined && normalized !== "") return normalized
    }

    return null
}

function getActorRollData(actor) {
    try {
        if (typeof actor?.getRollData === "function") return actor.getRollData() ?? {}
    } catch (_error) {
        return {}
    }
    return {}
}

function getActivityRollData(activity) {
    try {
        if (typeof activity?.getRollData === "function") return activity.getRollData() ?? {}
    } catch (_error) {
        return {}
    }
    return {}
}

function getItemRollData(item) {
    try {
        if (typeof item?.getRollData === "function") return item.getRollData() ?? {}
    } catch (_error) {
        return {}
    }
    return {}
}

function getContextFormulaValue(path, context) {
    if (path === "details.level") return context.level
    if (path === "details.cr") return context.cr
    if (path === "prof" || path === "attributes.prof") return context.proficiencyBonus
    if (path === "mod") return bestAbilityMod(context)
    if (path === "spellmod" || path === "spell.mod") return bestSpellcastingMod(context)
    if (path === "magicalBonus" || path === "weaponMagic") return context.magicalBonus ?? 0
    if (path === "ammoBonus" || path === "ammoMagic") return 0

    const abilityMatch = /^abilities\.([a-z]{3})\.(mod|save)$/i.exec(path)
    if (abilityMatch) {
        const ability = abilityMatch[1].toLowerCase()
        return abilityMatch[2] === "save"
            ? context.saveBonuses?.[ability] ?? context.abilityMods?.[ability]
            : context.abilityMods?.[ability]
    }

    return undefined
}

function applyExtraAttack(actions, actor, context) {
    const attackCount = getExtraAttackCount(actor, context)
    if (attackCount <= 1) return actions

    return actions.map(action => {
        if (action.type !== "attack") return action
        if (!action.tags.includes("weaponAttack")) return action
        if (action.tags.includes("noExtraAttack")) return action
        if (action.actionSlot !== "action") return action
        if (action.attackCount > 1) return action

        const attacks = repeatAttackParts(action.attacks, attackCount)
        return new CombatActionModel({
            ...action,
            id: `${action.id}-extra-attack`,
            name: `${action.name} (${attackCount} атаки)`,
            damageFormula: joinFormulaParts(attacks.map(attack => attack.damageFormula)),
            attacks,
            tags: [...new Set([...action.tags, "extraAttack"])]
        })
    })
}

function getExtraAttackCount(actor, context) {
    const feature = collectionContents(actor?.items).find(item => {
        if (item?.type !== "feat") return false
        const name = normalizeText(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
        return name.includes("дополнительная атака") || name.includes("extra attack") || name.includes("extra-attack")
    })
    if (!feature) return 1

    const text = normalizeText(`${feature.name} ${stripHtml(feature?.system?.description?.value ?? "")}`)
    if (hasCountWord(text, ["4", "four", "четыре"])) return 4
    if (hasCountWord(text, ["3", "three", "три"])) return 3

    const fighterLevel = getFighterLevel(actor)
    if (fighterLevel >= 20) return 4
    if (fighterLevel >= 11) return 3

    return context.level >= 5 ? 2 : 1
}

function getFighterLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isFighterClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isFighterClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isFighterClassName(value) {
    const text = normalizeText(value)
    return text.includes("fighter") || text.includes("воин") || text.includes("боец")
}

function getBarbarianLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isBarbarianClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isBarbarianClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isBarbarianClassName(value) {
    const text = normalizeText(value)
    return text.includes("barbarian") || text.includes("\u0432\u0430\u0440\u0432\u0430\u0440")
}

function getClericLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isClericClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isClericClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isClericClassName(value) {
    const text = normalizeText(value)
    return text.includes("cleric") || text.includes("\u0436\u0440\u0435\u0446")
}

function getPaladinLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isPaladinClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isPaladinClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isPaladinClassName(value) {
    const text = normalizeText(value)
    return text.includes("paladin") || text.includes("\u043f\u0430\u043b\u0430\u0434\u0438\u043d")
}

function getWarlockLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isWarlockClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isWarlockClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isWarlockClassName(value) {
    const text = normalizeText(value)
    return text.includes("warlock") || text.includes("\u043a\u043e\u043b\u0434\u0443\u043d")
}

function hasCountWord(text, values) {
    const escaped = values.map(value => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped})(?![\\p{L}\\p{N}])`, "u").test(normalizeText(text))
}

function applyNpcMultiattack(actions, actor, context) {
    const items = collectionContents(actor?.items)
    const itemIndex = buildItemIndex(items)
    const actionIndex = buildActionIndex(actions)
    const linkedUtilityActions = buildLinkedUtilityActions(items, actionIndex, itemIndex)
    const withLinkedActions = mergeActions(actions, linkedUtilityActions)
    const multiattackItems = findMultiattackItems(actor)
    const multiActions = multiattackItems
        .map(item => buildMultiattackAction(item, withLinkedActions, actionIndex, itemIndex, context))
        .filter(Boolean)

    return mergeActions([...multiActions, ...withLinkedActions], [])
}

function buildMultiattackAction(multiattack, actions, actionIndex, itemIndex, context) {
    const rawText = getItemDescription(multiattack)
    const linkedPlan = buildLinkedMultiattackPlan(rawText, actionIndex, itemIndex)
    const fallbackPlan = linkedPlan?.attacks?.length ? linkedPlan : buildTextMultiattackPlan(multiattack, actions)
    if (!fallbackPlan || fallbackPlan.attacks.length <= 1) return null

    const components = fallbackPlan.components?.length ? fallbackPlan.components : attacksToComponents(fallbackPlan.attacks)
    const representative = pickBestAction(components.length ? components : actions.filter(action => action.type === "attack")) ?? buildFallbackAction(context)
    const alternatives = (fallbackPlan.alternatives ?? [])
        .filter(plan => plan.attacks.length > 1)
        .map((plan, index) => new CombatActionModel({
            ...representative,
            id: `${multiattack.uuid || multiattack.id || "multiattack"}-alternative-${index + 1}`,
            name: `${multiattack.name ?? "Мультиатака"}: вариант ${index + 1}`,
            type: "attack",
            actionSlot: "action",
            damageFormula: joinFormulaParts(plan.attacks.map(attack => attack.damageFormula)),
            damageType: damageTypeLabel(flattenAttackDamageParts(plan.attacks)),
            damageParts: flattenAttackDamageParts(plan.attacks),
            attacks: plan.attacks,
            components: plan.components?.length ? plan.components : attacksToComponents(plan.attacks),
            alternatives: [],
            tags: [...new Set([...(representative.tags ?? []), "multiattack", "alternative"])]
        }))

    return new CombatActionModel({
        ...representative,
        id: `${multiattack.uuid || multiattack.id || representative.id}-multiattack`,
        name: multiattack.name ?? "Мультиатака",
        type: "attack",
        actionSlot: "action",
        sourceId: multiattack.id ?? multiattack._id ?? "",
        sourceUuid: multiattack.uuid ?? "",
        sourceName: multiattack.name ?? "Мультиатака",
        damageFormula: joinFormulaParts(fallbackPlan.attacks.map(attack => attack.damageFormula)),
        damageType: damageTypeLabel(flattenAttackDamageParts(fallbackPlan.attacks)),
        damageParts: flattenAttackDamageParts(fallbackPlan.attacks),
        attacks: fallbackPlan.attacks,
        components,
        alternatives,
        tags: [...new Set([...(representative.tags ?? []), "multiattack"])]
    })
}

function buildItemIndex(items) {
    const index = new Map()
    for (const item of items) {
        const keys = [
            item?.id,
            item?._id,
            item?.uuid,
            item?.system?.identifier,
            item?.identifier,
            normalizeText(item?.name)
        ].filter(Boolean)
        for (const key of keys) index.set(String(key).replace(/^\./, ""), item)
    }
    return index
}

function buildActionIndex(actions) {
    const index = new Map()
    for (const action of actions) {
        const keys = [
            action.sourceId,
            action.sourceUuid,
            action.sourceName,
            action.id,
            normalizeText(action.sourceName),
            normalizeText(action.name)
        ].filter(Boolean)
        for (const key of keys) {
            const normalized = String(key).replace(/^\./, "")
            if (!index.has(normalized)) index.set(normalized, [])
            index.get(normalized).push(action)
        }
    }
    return index
}

function buildLinkedUtilityActions(items, actionIndex, itemIndex) {
    const actions = []
    for (const item of items) {
        if (isMultiattackItem(item)) continue
        const activities = collectionContents(item?.system?.activities)
        const utilityActivities = activities.filter(activity => getActivityType(activity) === "utility")
        const rawText = getItemDescription(item)
        if (!rawText || !utilityActivities.length) continue

        for (const activity of utilityActivities) {
            const slot = activity?.activation?.type ?? item?.system?.activation?.type ?? "action"
            if (!["legendary", "mythic", "reaction", "lair", "bonus"].includes(slot)) continue
            const linked = parseItemLinks(rawText)
                .map(link => resolveLinkedAction(link, actionIndex, itemIndex))
                .find(action => action && hasDamagePayload(action))
            if (!linked) continue
            actions.push(cloneLinkedAction(linked, item, activity, slot))
        }
    }
    return actions
}

function buildLinkedMultiattackPlan(rawText, actionIndex, itemIndex) {
    const links = parseItemLinks(rawText)
    if (!links.length) return null

    const components = []
    const replacementEntries = []

    for (const link of links) {
        const action = resolveLinkedAction(link, actionIndex, itemIndex)
        if (!action || !hasDamagePayload(action)) continue
        const entry = {
            link,
            action,
            count: inferLinkedCount(rawText, link)
        }

        if (isReplacementLink(rawText, link)) replacementEntries.push(entry)
        else components.push(entry)
    }

    const attacks = flattenLinkedEntries(components)
    if (attacks.length <= 1) return null

    const alternatives = replacementEntries
        .map(entry => buildReplacementPlan(rawText, entry, components))
        .filter(Boolean)

    return {
        attacks,
        components: components.flatMap(entry => repeatActionComponent(entry.action, entry.count)),
        alternatives
    }
}

function buildTextMultiattackPlan(multiattack, actions) {
    const attackActions = actions.filter(action => action.type === "attack" && action.actionSlot === "action")
    if (!attackActions.length) return null

    const text = normalizeText(`${multiattack.name} ${stripHtml(getItemDescription(multiattack))}`)
    const attacks = []

    for (const action of attackActions) {
        const count = inferMultiattackCountForAction(text, action)
        if (count <= 0) continue
        attacks.push(...repeatAttackParts(action.attacks, count))
    }

    if (!attacks.length && /multiattack|мультиатака|совершает|makes/i.test(text)) {
        const best = pickBestAction(attackActions)
        if (best) attacks.push(...repeatAttackParts(best.attacks, 2))
    }

    return attacks.length > 1
        ? { attacks, components: attacksToComponents(attacks), alternatives: [] }
        : null
}

function parseItemLinks(rawText) {
    const text = String(rawText ?? "")
    const links = []
    const itemRegex = /\[\[\/item\s+([^\]\s]+)(?:[^\]]*)\]\](?:\{([^}]+)\})?/gi
    let match = itemRegex.exec(text)
    while (match) {
        links.push({
            key: String(match[1] ?? "").trim().replace(/^\./, ""),
            label: String(match[2] ?? "").trim(),
            index: match.index,
            end: match.index + match[0].length
        })
        match = itemRegex.exec(text)
    }

    const uuidRegex = /@UUID\[[^\]]*Item\.([^\]]+)\](?:\{([^}]+)\})?/gi
    match = uuidRegex.exec(text)
    while (match) {
        links.push({
            key: String(match[1] ?? "").trim().replace(/^\./, ""),
            label: String(match[2] ?? "").trim(),
            index: match.index,
            end: match.index + match[0].length
        })
        match = uuidRegex.exec(text)
    }

    return links.sort((left, right) => left.index - right.index)
}

function resolveLinkedAction(link, actionIndex, itemIndex) {
    const item = itemIndex.get(link.key) ?? itemIndex.get(normalizeText(link.label))
    const candidates = [
        ...(actionIndex.get(link.key) ?? []),
        ...(item ? actionIndex.get(item.id) ?? [] : []),
        ...(item ? actionIndex.get(item._id) ?? [] : []),
        ...(item ? actionIndex.get(item.uuid) ?? [] : []),
        ...(item ? actionIndex.get(normalizeText(item.name)) ?? [] : []),
        ...(actionIndex.get(normalizeText(link.label)) ?? [])
    ].filter(Boolean)

    return pickBestAction(candidates.filter(action => action.actionSlot === "action" || !action.actionSlot)) ?? pickBestAction(candidates)
}

function inferLinkedCount(rawText, link) {
    const before = normalizeText(rawText.slice(Math.max(0, link.index - 110), link.index))
    const count = findLastCountWord(before)
    return count || 1
}

function isReplacementLink(rawText, link) {
    const window = normalizeText(getSentenceWindow(rawText, link))
    return /instead of|вместо/.test(window)
}

function getSentenceWindow(rawText, link) {
    const text = String(rawText ?? "")
    const before = text.slice(0, link.index)
    const after = text.slice(link.end)
    const start = Math.max(before.lastIndexOf("."), before.lastIndexOf(";"), before.lastIndexOf("!"), before.lastIndexOf("?")) + 1
    const endings = [after.indexOf("."), after.indexOf(";"), after.indexOf("!"), after.indexOf("?")]
        .filter(index => index >= 0)
    const end = link.end + (endings.length ? Math.min(...endings) : after.length)
    return text.slice(start, end)
}

function buildReplacementPlan(rawText, replacement, baseEntries) {
    const after = normalizeText(rawText.slice(replacement.link.end, Math.min(rawText.length, replacement.link.end + 140)))
    let replacedIndex = -1
    for (let index = 0; index < baseEntries.length; index += 1) {
        const entry = baseEntries[index]
        const names = [
            ...buildAttackAliases(entry.action.sourceName || entry.action.name),
            ...buildAttackAliases(entry.action.name),
            ...buildAttackAliases(entry.link?.label),
            ...buildAttackAliases(entry.link?.key)
        ]
        if (names.some(name => after.includes(name))) {
            replacedIndex = index
            break
        }
    }

    if (replacedIndex < 0) return null

    const entries = baseEntries.map(entry => ({ ...entry }))
    entries[replacedIndex] = {
        ...replacement,
        count: Math.max(1, Math.min(replacement.count, baseEntries[replacedIndex].count))
    }

    return {
        attacks: flattenLinkedEntries(entries),
        components: entries.flatMap(entry => repeatActionComponent(entry.action, entry.count))
    }
}

function flattenLinkedEntries(entries) {
    return entries.flatMap(entry => repeatAttackParts(entry.action.attacks, entry.count))
}

function repeatActionComponent(action, count) {
    return Array.from({ length: Math.max(1, count) }, (_entry, index) => new CombatActionModel({
        ...action,
        id: `${action.id}-component-${index + 1}`,
        alternatives: []
    }))
}

function attacksToComponents(attacks) {
    return attacks.map((attack, index) => new CombatActionModel({
        id: `${attack.sourceId || "attack"}-component-${index + 1}`,
        name: attack.name ?? "Атака",
        type: "attack",
        actionSlot: "action",
        attackBonus: attack.attackBonus,
        damageFormula: attack.damageFormula,
        damageType: attack.damageType,
        damageParts: attack.damageParts,
        attacks: [attack],
        img: attack.img ?? attack.sourceImg ?? "",
        sourceImg: attack.sourceImg ?? attack.img ?? "",
        sourceId: attack.sourceId ?? "",
        sourceUuid: attack.sourceUuid ?? "",
        sourceName: attack.sourceName ?? attack.name ?? "",
        tags: [...new Set([...(attack.tags ?? []), "component"])]
    }))
}

function cloneLinkedAction(linked, item, activity, slot) {
    return new CombatActionModel({
        ...linked,
        id: `${item.uuid || item.id || linked.id}-linked-${activity?._id || activity?.id || slot}`,
        name: item.name ?? linked.name,
        actionSlot: slot,
        legendaryCost: getActivationCost(activity?.activation ?? item?.system?.activation),
        sourceId: item.id ?? item._id ?? "",
        sourceUuid: item.uuid ?? "",
        sourceName: item.name ?? linked.sourceName ?? linked.name,
        attacks: linked.attacks.map(attack => ({
            ...attack,
            damageParts: Array.isArray(attack.damageParts) ? attack.damageParts.map(part => ({ ...part })) : [],
            img: attack.img ?? linked.img ?? "",
            sourceImg: attack.sourceImg ?? linked.sourceImg ?? attack.img ?? linked.img ?? "",
            sourceId: linked.sourceId || attack.sourceId,
            sourceUuid: linked.sourceUuid || attack.sourceUuid,
            sourceName: linked.sourceName || attack.sourceName,
            tags: Array.isArray(attack.tags) ? [...attack.tags] : []
        })),
        alternatives: [],
        tags: [...new Set([...(linked.tags ?? []), "linkedAction", `${slot}Action`])]
    })
}

function mergeActions(primary, secondary) {
    const seen = new Set()
    const merged = []
    for (const action of [...primary, ...secondary]) {
        const key = action.id
        if (seen.has(key)) continue
        seen.add(key)
        merged.push(action)
    }
    return merged
}

function pickBestAction(actions) {
    return [...actions].filter(Boolean).sort((left, right) => right.averageDamage - left.averageDamage)[0] ?? null
}

function hasDamagePayload(action) {
    return !!action && (action.type === "attack" || action.type === "save" || action.type === "damage") && (action.damageFormula || action.attacks?.length)
}

function getItemDescription(item) {
    return `${item?.system?.description?.value ?? ""} ${item?.system?.description?.chat ?? ""}`
}

function findMultiattackItem(actor) {
    return findMultiattackItems(actor)[0] ?? null
}

function findMultiattackItems(actor) {
    return collectionContents(actor?.items).filter(isMultiattackItem)
}

function isMultiattackItem(item) {
    const name = normalizeText(item?.name)
    if (name.includes("multiattack") || name.includes("мультиатака")) return true
    const description = normalizeText(stripHtml(item?.system?.description?.value ?? ""))
    return description.includes("multiattack") || description.includes("мультиатака")
}

function inferMultiattackCountForAction(text, action) {
    let best = 0
    for (const alias of buildAttackAliases(action.name)) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        const matcher = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu")
        let match = matcher.exec(text)
        while (match) {
            const before = text.slice(Math.max(0, match.index - 90), match.index)
            best = Math.max(best, findLastCountWord(before))
            match = matcher.exec(text)
        }
    }
    return best
}

function buildAttackAliases(name) {
    const text = normalizeText(name)
    const ignored = new Set(["attack", "attacks", "атака", "атаки", "действие", "action", "midi"])
    const words = text.split(/\s+/).filter(word => word.length >= 3 && !ignored.has(word))
    const aliases = new Set(words)

    const aliasRules = [
        [["bite", "укус", "челюст"], ["bite", "bites", "укус", "укусом", "челюст", "челюстями"]],
        [["claw", "ког"], ["claw", "claws", "коготь", "когти", "когтями", "когот"]],
        [["tail", "хвост"], ["tail", "tails", "хвост", "хвостом"]],
        [["horn", "рог"], ["horn", "horns", "рог", "рога", "рогами"]],
        [["wing", "крыл"], ["wing", "wings", "крыло", "крыльями", "крыл"]],
        [["tentacle", "щуп"], ["tentacle", "tentacles", "щупальце", "щупальцами", "щуп"]],
        [["sword", "меч"], ["sword", "swords", "меч", "мечом"]],
        [["axe", "топор"], ["axe", "axes", "топор", "топором"]],
        [["spear", "коп"], ["spear", "spears", "копье", "копьем", "копь"]]
    ]

    for (const [needles, values] of aliasRules) {
        if (needles.some(needle => text.includes(needle))) values.forEach(value => aliases.add(normalizeText(value)))
    }

    return [...aliases].filter(Boolean).filter(alias => !ignored.has(alias))
}

function isSourceCenteredRadiusActionName(name, actionType = "") {
    if (actionType !== "save") return false
    const text = normalizeText(name)
    return text.includes("wing attack")
        || text.includes("атака крыл")
        || (text.includes("крыл") && text.includes("атака"))
}

function findLastCountWord(text) {
    const counts = {
        "1": 1, "one": 1, "один": 1, "одна": 1, "одно": 1, "одну": 1,
        "2": 2, "two": 2, "два": 2, "две": 2,
        "3": 3, "three": 3, "три": 3,
        "4": 4, "four": 4, "четыре": 4,
        "5": 5, "five": 5, "пять": 5,
        "6": 6, "six": 6, "шесть": 6
    }
    const matches = [...normalizeText(text).matchAll(/(?<![\p{L}\p{N}])(1|2|3|4|5|6|one|two|three|four|five|six|один|одна|одно|одну|два|две|три|четыре|пять|шесть)(?![\p{L}\p{N}])/gu)]
    const last = matches.at(-1)?.[1]
    return counts[last] ?? 0
}

function repeatAttackParts(attacks, count) {
    const rows = attacks?.length ? attacks : []
    return Array.from({ length: count }, (_entry, index) => {
        const attack = rows[index % rows.length] ?? rows[0]
        return {
            name: attack?.name ?? "Атака",
            attackBonus: readNumber(attack?.attackBonus, 3),
            damageFormula: cleanFormula(attack?.damageFormula || "1d6"),
            damageType: cleanFormula(attack?.damageType || ""),
            damageParts: Array.isArray(attack?.damageParts) ? attack.damageParts.map(part => ({ ...part })) : [],
            img: attack?.img ?? "",
            sourceImg: attack?.sourceImg ?? attack?.img ?? "",
            sourceId: attack?.sourceId ?? "",
            sourceUuid: attack?.sourceUuid ?? "",
            sourceName: attack?.sourceName ?? attack?.name ?? "",
            tags: Array.isArray(attack?.tags) ? [...attack.tags] : []
        }
    })
}

function flattenAttackDamageParts(attacks = []) {
    return attacks.flatMap(attack => {
        if (Array.isArray(attack?.damageParts) && attack.damageParts.length) {
            return attack.damageParts.map(part => ({
                formula: cleanFormula(part?.formula),
                type: cleanFormula(part?.type ?? "")
            }))
        }

        return [{
            formula: cleanFormula(attack?.damageFormula || ""),
            type: cleanFormula(attack?.damageType || "")
        }]
    }).filter(part => part.formula)
}

function damageTypeLabel(parts = []) {
    return [...new Set(parts.map(part => cleanFormula(part?.type)).filter(Boolean))].join(", ")
}

function joinFormulaParts(parts) {
    return parts.map(part => cleanFormula(part)).filter(Boolean).join(" + ")
}

function parseSignedNumber(value) {
    const text = cleanFormula(value).replace(/\s+/g, "")
    if (!text) return NaN
    const match = /^[+−-]?(\d+)/.exec(text)
    return match ? Number(text.replace("−", "-")) : NaN
}

function normalizeText(value) {
    return stripHtml(value)
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[^\p{L}\p{N}/ -]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function stripHtml(value) {
    return String(value ?? "").replace(/<[^>]*>/g, " ")
}

function evaluateNumericExpression(value) {
    const expression = cleanFormula(value).replace(/−/g, "-")
    if (!/^[\d+\-*/().\s]+$/.test(expression)) return NaN
    if (!/[+\-*/]/.test(expression)) return NaN

    try {
        const result = Function(`"use strict"; return (${expression})`)()
        return Number.isFinite(result) ? result : NaN
    } catch (_error) {
        return NaN
    }
}

function bestAbilityKey(context) {
    return Object.entries(context.abilityMods ?? {})
        .sort((left, right) => readNumber(right[1], 0) - readNumber(left[1], 0))[0]?.[0] ?? "str"
}

function bestAbilityMod(context) {
    return Math.max(0, ...Object.values(context.abilityMods ?? {}).map(value => Number(value) || 0))
}

function bestSpellcastingMod(context) {
    return Math.max(0, ...["int", "wis", "cha"].map(key => Number(context.abilityMods?.[key]) || 0))
}

function normalizeFormulaValue(value) {
    if (value === null || value === undefined) return null
    if (typeof value === "number" || typeof value === "string") return value
    if (typeof value === "object") {
        if (typeof value.formula === "string") return value.formula
        if (typeof value.value === "number" || typeof value.value === "string") return value.value
        if (typeof value.total === "number" || typeof value.total === "string") return value.total
    }
    return null
}

function getPropertyValue(data, path) {
    if (!data || !path) return undefined

    const getProperty = globalThis.foundry?.utils?.getProperty
    if (typeof getProperty === "function") {
        const value = getProperty(data, path)
        if (value !== undefined) return value
    }

    return path.split(".").reduce((value, key) => value?.[key], data)
}

function buildFallbackAction(context) {
    return new CombatActionModel({
        name: "Базовая атака",
        type: "attack",
        attackBonus: estimateAttackBonus(context),
        damageFormula: estimateDamageFormula(context),
        damageType: "bludgeoning",
        atWill: true
    })
}

function estimateHP({ team, cr, level }) {
    if (team === "party") return Math.max(8, 8 + Math.max(1, level) * 6)
    const value = crToNumber(cr)
    return Math.max(7, Math.round(12 + value * 18))
}

function estimateAC({ team, cr, level }) {
    if (team === "party") return Math.min(20, 12 + Math.floor(Math.max(1, level) / 4))
    return Math.min(24, 12 + Math.floor(crToNumber(cr) / 3))
}

function estimateAttackBonus({ team, cr, level, abilityMods = {}, proficiencyBonus = 2 }) {
    if (team === "party") return Math.max(3, proficiencyBonus + Math.max(abilityMods.str ?? 0, abilityMods.dex ?? 0, 2))
    return Math.max(3, 3 + Math.floor(crToNumber(cr) / 2))
}

function estimateDamageFormula({ team, cr, level }) {
    if (team === "party") return `${Math.max(1, Math.ceil(Math.max(1, level) / 5))}d8 + 3`
    const value = crToNumber(cr)
    if (value < 1) return "1d6 + 1"
    return `${Math.max(1, Math.ceil(value / 2))}d8 + ${Math.max(2, Math.ceil(value * 2))}`
}

function getTokenGridData(document = {}) {
    const gridSize = readNumber(
        document?.parent?.grid?.size
            ?? document?.scene?.grid?.size
            ?? globalThis.canvas?.grid?.size,
        0
    )
    if (gridSize > 0) return { size: gridSize, warning: "" }
    return {
        size: 0,
        warning: "у токена не найдена сетка сцены, позиция импортирована как raw XY. Включите сетку для точной дистанции"
    }
}

function getTokenGridPosition(document = {}, grid = getTokenGridData(document)) {
    const x = readNumber(document?.x, 50)
    const y = readNumber(document?.y, 50)
    if (grid.size > 0) return { x: x / grid.size, y: y / grid.size }
    return { x, y }
}

function getTokenImage(token = {}, document = {}) {
    return document?.texture?.src
        ?? token?.texture?.src
        ?? document?.img
        ?? token?.img
        ?? ""
}

function getTokenSize(document = {}, actor = null) {
    const width = readNumber(document?.width, 0)
    const height = readNumber(document?.height, 0)
    if (width > 0 || height > 0) {
        const fallback = getActorSize(actor)
        return {
            width: width || fallback.width,
            height: height || fallback.height
        }
    }
    return getActorSize(actor)
}

function getActorMovement(actor) {
    const movement = actor?.system?.attributes?.movement ?? {}
    return {
        walk: readNumber(movement.walk, 30),
        fly: readNumber(movement.fly, 0)
    }
}

function getActorSize(actor) {
    const raw = normalizeText(actor?.system?.traits?.size ?? actor?.system?.details?.size ?? "")
    const size = {
        tiny: 1,
        tiny1: 1,
        sm: 1,
        small: 1,
        med: 1,
        medium: 1,
        lg: 2,
        large: 2,
        big: 2,
        huge: 3,
        grg: 4,
        gargantuan: 4,
        "\u043a\u0440\u043e\u0448\u0435\u0447\u043d\u044b\u0439": 1,
        "\u043c\u0430\u043b\u0435\u043d\u044c\u043a\u0438\u0439": 1,
        "\u0441\u0440\u0435\u0434\u043d\u0438\u0439": 1,
        "\u0431\u043e\u043b\u044c\u0448\u043e\u0439": 2,
        "\u043e\u0433\u0440\u043e\u043c\u043d\u044b\u0439": 3,
        "\u0433\u0440\u043e\u043c\u0430\u0434\u043d\u044b\u0439": 4
    }[raw] ?? 1
    return { width: size, height: size }
}

function getActorMaxHP(actor, context) {
    return clampInteger(
        actor?.system?.attributes?.hp?.max ?? actor?.system?.attributes?.hp?.value,
        1,
        9999,
        estimateHP(context)
    )
}

function getActorAC(actor, context) {
    return clampInteger(actor?.system?.attributes?.ac?.value ?? actor?.system?.attributes?.ac?.flat, 1, 60, estimateAC(context))
}

function getActorLevel(actor) {
    const direct = readNumber(actor?.system?.details?.level, 0)
    if (direct > 0) return clampInteger(direct, 1, 20, 1)

    const classLevels = collectionContents(actor?.items)
        .filter(item => item?.type === "class")
        .reduce((total, item) => total + readNumber(item?.system?.levels ?? item?.system?.level, 0), 0)

    return clampInteger(classLevels || 1, 1, 20, 1)
}

function getProficiencyBonus(actor, level, cr) {
    const prof = readNumber(actor?.system?.attributes?.prof, 0)
    if (prof) return prof
    if (actor?.type === "npc") return Math.max(2, Math.ceil((crToNumber(cr) + 3) / 4))
    return Math.max(2, Math.ceil(level / 4) + 1)
}

function getAbilityMods(actor) {
    const abilities = actor?.system?.abilities ?? {}
    return Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(key => [key, readNumber(abilities[key]?.mod, 0)]))
}

function getSaveBonuses(actor) {
    const abilities = actor?.system?.abilities ?? {}
    return Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(key => [key, readNumber(abilities[key]?.save, readNumber(abilities[key]?.mod, 0))]))
}

function getActorSaveDC(actor, context) {
    return readNumber(actor?.system?.attributes?.spelldc, 8 + context.proficiencyBonus + Math.max(context.abilityMods.int ?? 0, context.abilityMods.wis ?? 0, context.abilityMods.cha ?? 0))
}

function getResources(actor) {
    const resources = actor?.system?.resources ?? {}
    return Object.entries(resources)
        .filter(([_key, value]) => readNumber(value?.max, 0) > 0)
        .map(([key, value]) => ({ id: key, value: readNumber(value.value, 0), max: readNumber(value.max, 0) }))
}

function getSpellSlots(actor) {
    const slots = {}
    for (const [key, value] of Object.entries(actor?.system?.spells ?? {})) {
        const level = clampInteger(value?.level ?? String(key).replace(/^spell/i, ""), 1, 9, 0)
        if (!level) continue
        const max = clampInteger(value?.max, 0, 99, 0)
        const current = clampInteger(value?.value, 0, 99, max)
        if (max <= 0 && current <= 0) continue

        slots[level] ??= { value: 0, max: 0 }
        slots[level].value += current
        slots[level].max += Math.max(max, current)
    }
    return slots
}

function getTraitValues(actor, key) {
    const value = actor?.system?.traits?.[key]?.value
    if (Array.isArray(value)) return value.map(entry => String(entry).trim()).filter(Boolean)
    if (value instanceof Set) return [...value]
    return []
}

const CONDITION_IDS = new Set([
    "blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled",
    "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone",
    "restrained", "stunned", "unconscious"
])

function canonicalConditionId(value) {
    const id = cleanFormula(value).toLowerCase().replace(/^.*[.:]/, "").replace(/[\s_]+/g, "-")
    return CONDITION_IDS.has(id) ? id : ""
}

function conditionStatusRow(value) {
    const rawId = cleanFormula(value).toLowerCase().replace(/^.*[.:]/, "").replace(/[\s_]+/g, "-")
    if (!rawId) return null
    const id = canonicalConditionId(rawId)
    return { id: id || rawId, supported: Boolean(id) }
}

function conditionSourceIds(effect) {
    const origin = cleanFormula(effect?.origin)
    return {
        sourceCombatantId: origin.match(/(?:^|\.)Actor\.([^.]+)/i)?.[1] ?? origin,
        sourceActionId: origin.match(/(?:^|\.)Item\.([^.]+)/i)?.[1] ?? cleanFormula(effect?.id ?? effect?._id)
    }
}

function getActorConditions(actor) {
    return collectionContents(actor?.effects).flatMap(effect => {
        const source = conditionSourceIds(effect)
        const statuses = effect?.statuses instanceof Set
            ? [...effect.statuses]
            : Array.isArray(effect?.statuses) ? effect.statuses : [effect?.statusId, effect?.system?.statusId]
        return statuses.map(conditionStatusRow).filter(Boolean).map(status => ({
            id: status.id,
            sourceCombatantId: source.sourceCombatantId,
            sourceActionId: source.sourceActionId,
            durationRounds: clampInteger(effect?.duration?.rounds, 0, 100, 0),
            remainingRounds: clampInteger(effect?.duration?.remaining ?? effect?.duration?.rounds, 0, 100, 0),
            supported: status.supported
        }))
    })
}

function getActivityConditionPayload(activity, item) {
    const candidates = [
        activity?.condition,
        activity?.conditionId,
        activity?.effects?.condition,
        activity?.effects?.conditionId,
        ...(Array.isArray(activity?.effects) ? activity.effects.flatMap(effect => [effect?.condition, effect?.conditionId, effect?.statusId]) : []),
        item?.system?.condition,
        item?.system?.conditionId
    ]
    const status = candidates.map(conditionStatusRow).find(Boolean)
    if (!status) return null
    const rawDuration = activity?.duration?.value ?? activity?.duration?.rounds ?? item?.system?.duration?.value
    const durationIsValid = rawDuration == null || rawDuration === "" || (Number.isFinite(Number(rawDuration)) && Number(rawDuration) >= 0)
    const durationRounds = clampInteger(rawDuration, 0, 100, 0)
    const ability = cleanFormula(activity?.save?.ability ?? activity?.save?.abilityId)
    const dc = readNumber(activity?.save?.dc?.value ?? activity?.save?.dc, 0)
    return {
        id: status.id,
        durationRounds,
        endSave: activity?.effects?.saveAtEnd === true && ability && dc > 0 ? { ability, dc } : null,
        supported: status.supported && durationIsValid && (activity?.effects?.saveAtEnd !== true || Boolean(ability && dc > 0))
    }
}

async function resolveActor(uuid) {
    if (!uuid) return null
    const fromUuidFn = globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid
    if (!fromUuidFn) return null

    try {
        const document = await fromUuidFn(uuid)
        if (document?.documentName === "Actor" || document?.constructor?.documentName === "Actor") return document
        return document?.actor ?? null
    } catch (_error) {
        return null
    }
}

function inferTeam(actor) {
    return actor?.type === "npc" ? "enemy" : "party"
}

function readNumber(value, fallback = 0) {
    const raw = value && typeof value === "object" ? value.value ?? value.max ?? value : value
    const numeric = Number(raw)
    return Number.isFinite(numeric) ? numeric : fallback
}

function crToNumber(cr) {
    const text = normalizeCr(cr, "0")
    if (text.includes("/")) {
        const [left, right] = text.split("/").map(Number)
        return right ? left / right : 0
    }
    return Number(text) || 0
}

function collectionContents(collection) {
    if (!collection) return []
    if (Array.isArray(collection)) return collection
    if (Array.isArray(collection.contents)) return collection.contents
    if (typeof collection.values === "function") return Array.from(collection.values())
    if (typeof collection[Symbol.iterator] === "function") return Array.from(collection)
    if (typeof collection === "object") return Object.values(collection)
    return []
}

export { FoundryActorAdapter }
