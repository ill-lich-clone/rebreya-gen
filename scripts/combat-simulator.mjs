import { normalizeCombatBehaviorSettings } from "./combat-behavior-settings.mjs"

class CombatActionModel {
    constructor(data = {}) {
        const hasDeclaredDamage = hasDeclaredDamagePayload(data)
        const seedConditionPayload = normalizeConditionPayload(data.conditionPayload ?? data.condition)
        this.id = data.id ?? createId("action")
        this.name = data.name ?? "Атака"
        this.type = data.type ?? "attack"
        this.actionSlot = data.actionSlot ?? "action"
        this.attackBonus = toNumber(data.attackBonus, 3)
        this.saveDC = toNumber(data.saveDC, 12)
        this.saveAbility = data.saveAbility ?? "dex"
        const offensiveType = ["attack", "save", "damage"].includes(this.type)
        const fallbackDamageFormula = cleanFormula(data.damageFormula || (offensiveType && !seedConditionPayload ? "1d6" : ""))
        const seedDamageParts = normalizeDamageParts(data.damageParts, {
            formula: fallbackDamageFormula,
            type: cleanFormula(data.damageType ?? "")
        })
        this.damageFormula = cleanFormula(data.damageFormula || joinDamagePartFormulas(seedDamageParts) || (offensiveType && !seedConditionPayload ? "1d6" : ""))
        this.healingFormula = cleanFormula(data.healingFormula || "")
        this.damageType = cleanFormula(data.damageType ?? damagePartsTypeLabel(seedDamageParts))
        this.damageParts = seedDamageParts
        this.targetCount = clampInteger(data.targetCount, 1, 20, 1)
        this.targetMode = data.targetMode ?? "lowestHP"
        this.range = toNumber(data.range, 5)
        this.areaSize = toNumber(data.areaSize ?? data.templateSize, 0)
        this.areaWidth = toNumber(data.areaWidth ?? data.templateWidth, 5)
        this.aoeAngle = toNumber(data.aoeAngle ?? data.templateAngle, 0)
        this.areaOrigin = cleanFormula(data.areaOrigin ?? data.templateOrigin ?? "")
        this.isAoE = data.isAoE === true
        this.aoeShape = data.aoeShape ?? ""
        this.uses = clampInteger(data.uses, 0, 99, 0)
        this.usesRemaining = clampInteger(data.usesRemaining ?? data.uses, 0, 99, data.uses ? data.uses : 0)
        this.recharge = clampInteger(data.recharge, 0, 6, 0)
        this.rechargeCharged = data.rechargeCharged !== false
        this.resourceLabel = data.resourceLabel ?? ""
        this.spellLevel = clampInteger(data.spellLevel ?? data.level, 0, 9, 0)
        const spellSlotDefault = this.spellLevel > 0 && data.atWill !== true
        this.requiresSpellSlot = data.requiresSpellSlot === true || data.consumesSpellSlot === true || (spellSlotDefault && data.requiresSpellSlot !== false)
        this.consumesSpellSlot = data.consumesSpellSlot === true || this.requiresSpellSlot
        this.legendaryCost = clampInteger(data.legendaryCost ?? data.actionCost ?? 1, 1, 10, 1)
        this.atWill = data.atWill !== false && !this.uses && !this.recharge && !this.consumesSpellSlot
        this.consumesResource = data.consumesResource === true || this.uses > 0 || this.recharge > 0 || this.consumesSpellSlot
        this.condition = data.condition ?? ""
        this.conditionPayload = seedConditionPayload
        this.reaction = data.reaction && typeof data.reaction === "object" ? { ...data.reaction } : null
        this.effect = data.effect && typeof data.effect === "object" ? normalizeActiveEffect(data.effect) : null
        this.disabled = data.disabled === true
        this.img = data.img ?? data.sourceImg ?? ""
        this.sourceImg = data.sourceImg ?? data.img ?? ""
        this.sourceId = data.sourceId ?? ""
        this.sourceUuid = data.sourceUuid ?? ""
        this.sourceName = data.sourceName ?? ""
        this.tags = Array.isArray(data.tags) ? [...data.tags] : []
        this.reach = toNumber(data.reach, inferReachFromTags(this.tags, this.range, this.type))
        const hasExplicitAttacks = Array.isArray(data.attacks) && data.attacks.length > 0
        this.attacks = this.type === "attack" || hasExplicitAttacks
            ? normalizeAttackParts(data.attacks, {
                name: this.name,
                attackBonus: this.attackBonus,
                damageFormula: this.damageFormula,
                damageType: this.damageType,
                damageParts: this.damageParts,
                img: this.img,
                sourceImg: this.sourceImg,
                count: data.attackCount,
                tags: this.tags,
                reach: this.reach,
                range: this.range
            })
            : []
        this.attackCount = this.attacks.length
        this.components = Array.isArray(data.components)
            ? data.components.map(action => action instanceof CombatActionModel ? action : new CombatActionModel(action))
            : []
        this.alternatives = Array.isArray(data.alternatives)
            ? data.alternatives.map(action => action instanceof CombatActionModel ? action : new CombatActionModel(action))
            : []
        const supportStatus = deriveActionSupportStatus(this, { hasDeclaredDamage })
        this.disabled = this.disabled || supportStatus === "unsupported"
        Object.defineProperties(this, {
            supportStatus: {
                value: supportStatus,
                enumerable: true,
                writable: false,
                configurable: false
            },
            executable: {
                value: supportStatus !== "unsupported",
                enumerable: true,
                writable: false,
                configurable: false
            }
        })
        const baseAverageDamage = this.components.length
            ? sum(this.components.map(action => action.averageDamage))
            : this.type === "attack"
                ? sum(this.attacks.map(attackDamageAverage))
                : averageDamageParts(this.damageParts)
        this.averageDamage = Math.max(baseAverageDamage, ...this.alternatives.map(action => action.averageDamage))
        this.averageHealing = averageFormula(this.healingFormula)
    }

    clone() {
        return new CombatActionModel({
            ...this,
            attacks: this.attacks.map(attack => ({ ...attack })),
            damageParts: this.damageParts.map(part => ({ ...part })),
            components: this.components.map(action => action.clone()),
            alternatives: this.alternatives.map(action => action.clone()),
            effect: this.effect ? cloneActiveEffect(this.effect) : null,
            conditionPayload: this.conditionPayload ? cloneConditionPayload(this.conditionPayload) : null,
            tags: [...this.tags]
        })
    }
}

class CombatantModel {
    constructor(data = {}) {
        this.id = data.id ?? createId("combatant")
        this.baseId = data.baseId ?? this.id
        this.name = data.name ?? "Участник"
        this.team = data.team === "enemy" ? "enemy" : "party"
        this.actorId = data.actorId ?? ""
        this.tokenId = data.tokenId ?? ""
        this.img = data.img ?? "icons/svg/mystery-man.svg"
        this.maxHP = clampInteger(data.maxHP, 1, 9999, 10)
        this.currentHP = clampInteger(data.currentHP ?? data.maxHP, 0, 9999, this.maxHP)
        this.tempHP = clampInteger(data.tempHP, 0, 9999, 0)
        this.AC = clampInteger(data.AC ?? data.ac, 1, 60, 12)
        this.initiativeBonus = toNumber(data.initiativeBonus, 0)
        this.proficiencyBonus = toNumber(data.proficiencyBonus, 2)
        this.saveBonuses = data.saveBonuses && typeof data.saveBonuses === "object" ? { ...data.saveBonuses } : {}
        this.abilityMods = data.abilityMods && typeof data.abilityMods === "object" ? { ...data.abilityMods } : {}
        this.movement = normalizeMovement(data.movement, data.speed)
        this.speed = Math.max(this.movement.walk, this.movement.fly)
        this.position = normalizePosition(data.position)
        this.size = normalizeSize(data.size)
        this.cr = data.cr ?? ""
        this.level = clampInteger(data.level, 0, 20, 0)
        this.quantity = clampInteger(data.quantity ?? data.count, 1, 99, 1)
        this.actions = normalizeActions(data.actions)
        this.actionSlotsPerTurn = inferActionSlotsPerTurn(data, this.actions, this.team)
        this.actionSlotsRemaining = clampInteger(data.actionSlotsRemaining ?? data.remainingActions, 0, 10, this.actionSlotsPerTurn)
        this.turnActionSpent = data.turnActionSpent === true
        this.riders = normalizeRiders(data.riders)
        this.resources = Array.isArray(data.resources) ? [...data.resources] : []
        this.spellSlots = normalizeSpellSlots(data.spellSlots)
        this.resistances = normalizeStrings(data.resistances)
        this.vulnerabilities = normalizeStrings(data.vulnerabilities)
        this.immunities = normalizeStrings(data.immunities)
        this.conditions = normalizeConditions(data.conditions)
        this.baseMaxHP = clampInteger(data.baseMaxHP ?? this.maxHP, 1, 9999, this.maxHP)
        if (getExhaustionLevel(this) >= 4) {
            this.maxHP = Math.max(1, Math.floor(this.baseMaxHP / 2))
            this.currentHP = Math.min(this.currentHP, this.maxHP)
        }
        this.conditionImmunities = normalizeStrings(data.conditionImmunities)
        this.passiveEffects = normalizePassiveEffects(data.passiveEffects)
        this.activeEffects = normalizeActiveEffects(data.activeEffects)
        this.abilityGroups = buildAbilityGroups(this)
        this.manual = data.manual === true
        this.excluded = data.excluded === true
        this.warnings = uniqueStrings([
            ...(Array.isArray(data.warnings) ? data.warnings : []),
            ...this.conditions.filter(condition => condition.supported === false).map(condition => `unsupported condition: ${condition.id}`)
        ])
        this.initiative = toNumber(data.initiative, 0)
        this.turns = clampInteger(data.turns, 0, 1000, 0)
        this.damageDealt = toNumber(data.damageDealt, 0)
        this.damageTaken = toNumber(data.damageTaken, 0)
        this.roundsWithoutDamage = clampInteger(data.roundsWithoutDamage, 0, 1000, 0)
        this.dealtDamageThisRound = data.dealtDamageThisRound === true
        this.healingDone = toNumber(data.healingDone, 0)
        this.resourcesUsed = toNumber(data.resourcesUsed, 0)
        this.resourceUses = data.resourceUses && typeof data.resourceUses === "object" ? { ...data.resourceUses } : {}
        this.reactionAvailable = data.reactionAvailable !== false
        this.tempACBonus = clampInteger(data.tempACBonus, 0, 20, 0)
        this.temporaryResistances = normalizeStrings(data.temporaryResistances)
        this.fellToZero = data.fellToZero === true
        this.firstDropRound = clampInteger(data.firstDropRound, 0, 1000, 0)
        this.dead = data.dead === true || data.lifeState === "dead" || getExhaustionLevel(this) >= 6
        this.lifeState = normalizeLifeState(data.lifeState, this.currentHP, this.dead)
        this.deathSuccesses = clampInteger(data.deathSuccesses, 0, 3, 0)
        this.deathFailures = clampInteger(data.deathFailures, 0, 3, 0)
        this.roundsAlive = clampInteger(data.roundsAlive, 0, 1000, 0)
        this.kills = clampInteger(data.kills, 0, 999, 0)
        this.actionUses = data.actionUses && typeof data.actionUses === "object" ? { ...data.actionUses } : {}
        this.turnRiderUses = data.turnRiderUses && typeof data.turnRiderUses === "object" ? { ...data.turnRiderUses } : {}
        this.concentration = data.concentration && typeof data.concentration === "object" ? { ...data.concentration } : null
        this.relentlessRageDC = clampInteger(data.relentlessRageDC ?? getRelentlessRageInitialDC(this), 10, 100, getRelentlessRageInitialDC(this))
        this.legendaryActionsMax = data.legendaryActionsMax ?? getLegendaryActionBudget(this)
        this.legendaryActionsRemaining = data.legendaryActionsRemaining ?? this.legendaryActionsMax
    }

    cloneForRun(index = 0) {
        const suffix = this.quantity > 1 ? ` #${index + 1}` : ""
        const clone = new CombatantModel({
            ...this,
            id: `${this.id}-${index}`,
            baseId: this.baseId,
            name: `${this.name}${suffix}`,
            quantity: 1,
            actions: this.actions.map(action => action.clone()),
            riders: cloneRiders(this.riders),
            resources: [...this.resources],
            spellSlots: cloneSpellSlots(this.spellSlots),
            movement: { ...this.movement },
            position: this.position ? { ...this.position } : null,
            size: { ...this.size },
            resistances: [...this.resistances],
            vulnerabilities: [...this.vulnerabilities],
            immunities: [...this.immunities],
            conditions: this.conditions.map(cloneCondition),
            conditionImmunities: [...this.conditionImmunities],
            passiveEffects: this.passiveEffects.map(effect => ({ ...effect, tags: [...(effect.tags ?? [])] })),
            activeEffects: this.activeEffects.map(cloneActiveEffect),
            warnings: [...this.warnings]
        })

        clone.currentHP = this.currentHP
        clone.tempHP = this.tempHP
        clone.initiative = 0
        clone.turns = 0
        clone.damageDealt = 0
        clone.damageTaken = 0
        clone.roundsWithoutDamage = 0
        clone.dealtDamageThisRound = false
        clone.healingDone = 0
        clone.resourcesUsed = 0
        clone.resourceUses = {}
        clone.reactionAvailable = true
        clone.tempACBonus = 0
        clone.temporaryResistances = []
        clone.activeEffects = this.activeEffects.map(cloneActiveEffect)
        clone.fellToZero = this.fellToZero || this.currentHP <= 0
        clone.firstDropRound = this.firstDropRound
        clone.dead = this.dead
        clone.lifeState = this.lifeState
        clone.deathSuccesses = this.deathSuccesses
        clone.deathFailures = this.deathFailures
        clone.roundsAlive = 0
        clone.kills = 0
        clone.actionUses = {}
        clone.turnRiderUses = {}
        clone.concentration = null
        clone.actionSlotsRemaining = getActionSlotsPerTurn(clone)
        clone.turnActionSpent = false
        clone.relentlessRageDC = getRelentlessRageInitialDC(clone)
        clone.legendaryActionsMax = getLegendaryActionBudget(clone)
        clone.legendaryActionsRemaining = clone.legendaryActionsMax
        return clone
    }
}

class SimulationOptions {
    constructor(data = {}) {
        const behavior = normalizeCombatBehaviorSettings(data)
        this.iterations = clampInteger(data.iterations, 1, 100000, 100)
        this.maxRounds = clampInteger(data.maxRounds, 1, 100, 10)
        this.useInitiative = data.useInitiative !== false
        this.useCriticalHits = data.useCriticalHits !== false
        this.useAdvantage = data.useAdvantage !== false
        this.useResistances = data.useResistances !== false
        this.useRecharge = data.useRecharge !== false
        this.useDeathSaves = data.useDeathSaves === true
        this.warnings = uniqueStrings([
            ...(Array.isArray(data.warnings) ? data.warnings : []),
            ...(Object.hasOwn(data, "deathMode") ? ["deathMode is ignored; useDeathSaves controls death-save simulation"] : [])
        ])
        this.useTacticalVariance = data.useTacticalVariance !== false
        this.decisionVariance = normalizeVariance(data.decisionVariance ?? 0.1, 0.1)
        this.targetVariance = normalizeVariance(data.targetVariance ?? 0.12, 0.12)
        this.showDebugRun = data.showDebugRun === true
        this.showDecisionReasons = data.showDecisionReasons === true
        this.seed = String(data.seed ?? "").trim()
        this.chunkSize = clampInteger(data.chunkSize, 1, 1000, 20)
        Object.assign(this, behavior)
    }
}

class SimulationState {
    constructor({ combatants = [], options = {}, rng = Math.random, tacticalRng = null } = {}) {
        this.combatants = combatants
        this.options = new SimulationOptions(options)
        this.rng = rng
        this.tacticalRng = typeof tacticalRng === "function" ? tacticalRng : rng
        this.round = 0
        this.log = []
        this.warnings = []
        this.rounds = []
        this.firstPartyDropRound = 0
    }
}

class SimulationRunResult {
    constructor(data = {}) {
        this.winner = data.winner ?? "timeout"
        this.winnerReason = data.winnerReason ?? "timeout"
        this.tpk = data.tpk === true
        this.rounds = data.rounds ?? 0
        this.timeout = data.timeout === true
        this.party = data.party ?? []
        this.enemies = data.enemies ?? []
        this.roundStats = data.roundStats ?? []
        this.warnings = data.warnings ?? []
        this.debugLog = data.debugLog ?? []
    }
}

class SimulationSummaryResult {
    constructor(data = {}) {
        Object.assign(this, data)
    }
}

class DiceRoller {
    constructor(rng = Math.random) {
        this.rng = rng
    }

    d20({ advantage = false, disadvantage = false } = {}) {
        return this.d20Result({ advantage, disadvantage }).value
    }

    d20Result({ advantage = false, disadvantage = false } = {}) {
        const first = this.die(20)
        if (advantage === disadvantage) return { value: first, rolls: [first], mode: "normal" }

        const second = this.die(20)
        return {
            value: advantage ? Math.max(first, second) : Math.min(first, second),
            rolls: [first, second],
            mode: advantage ? "advantage" : "disadvantage"
        }
    }

    die(sides) {
        return Math.floor(this.rng() * sides) + 1
    }

    roll(formula, { critical = false } = {}) {
        const text = cleanFormula(formula)
        if (!text) return 0

        const normalized = text
            .replace(/\[[^\]]+\]/g, "")
            .replace(/−/g, "-")
            .replace(/\s+/g, "")

        const parts = normalized.match(/[+-]?[^+-]+/g) ?? []
        let total = 0

        for (const part of parts) {
            const sign = part.startsWith("-") ? -1 : 1
            const unsigned = part.replace(/^[+-]/, "")
            const diceMatch = /^(\d*)d(\d+)$/i.exec(unsigned)

            if (diceMatch) {
                const count = clampInteger(diceMatch[1] || 1, 1, 200, 1)
                const sides = clampInteger(diceMatch[2], 1, 1000, 6)
                const diceCount = critical ? count * 2 : count
                for (let index = 0; index < diceCount; index += 1) {
                    total += sign * this.die(sides)
                }
                continue
            }

            const numeric = Number(unsigned)
            if (Number.isFinite(numeric)) total += sign * numeric
        }

        return Math.max(0, Math.floor(total))
    }
}

class EncounterSimulator {
    constructor({ combatants = [], options = {} } = {}) {
        this.combatants = combatants.map(entry => entry instanceof CombatantModel ? entry : new CombatantModel(entry))
        this.options = new SimulationOptions(options)
    }

    runOnce(runIndex = 0) {
        const rng = createRng(this.options.seed, runIndex)
        const tacticalRng = createRng(this.options.seed ? `${this.options.seed}:tactical` : "", runIndex)
        const roller = new DiceRoller(rng)
        const state = new SimulationState({
            combatants: this.expandCombatants(),
            options: this.options,
            rng,
            tacticalRng
        })

        this.collectSetupWarnings(state)
        this.ensureCombatantPositions(state)
        this.rollInitiative(state, roller)

        let winner = this.getWinner(state)
        while (!winner && state.round < state.options.maxRounds) {
            state.round += 1
            const roundStats = this.createRoundStats(state)
            state.rounds.push(roundStats)

            for (const combatant of this.getTurnOrder(state)) {
                if (this.getWinner(state)) break
                const completedTurn = this.runTurn(state, combatant, roller, roundStats)
                if (this.getWinner(state)) break
                if (!completedTurn) continue
                this.resolveLegendaryActions(state, combatant, roller, roundStats)
            }

            this.updateCombatantDamageStreaks(state)
            winner = this.getWinner(state)
        }

        const timeout = !winner
        const winnerReason = this.getWinnerReason(state, winner)
        const party = state.combatants.filter(entry => entry.team === "party")
        return new SimulationRunResult({
            winner: winner ?? "timeout",
            winnerReason,
            tpk: party.length > 0 && party.every(entry => entry.dead || entry.lifeState === "dead"),
            rounds: state.round,
            timeout,
            party: state.combatants.filter(entry => entry.team === "party").map(mapCombatantResult),
            enemies: state.combatants.filter(entry => entry.team === "enemy").map(mapCombatantResult),
            roundStats: state.rounds,
            warnings: uniqueStrings(state.warnings),
            debugLog: state.options.showDebugRun ? state.log.slice(0, 800) : []
        })
    }

    runMany({ iterations = this.options.iterations, onProgress = null } = {}) {
        const results = []
        for (let index = 0; index < iterations; index += 1) {
            results.push(this.runOnce(index))
            if (onProgress) onProgress(index + 1, iterations)
        }
        return this.aggregateResults(results, iterations)
    }

    aggregateResults(results, requestedIterations = results.length) {
        const completed = results.length
        const partyWins = results.filter(result => result.winner === "party").length
        const enemyWins = results.filter(result => result.winner === "enemy").length
        const timeouts = results.filter(result => result.timeout).length
        const rounds = results.map(result => result.rounds)
        const partyRows = results.flatMap(result => result.party)
        const enemyRows = results.flatMap(result => result.enemies)
        const partyByBase = groupByBaseId(partyRows)
        const enemyByBase = groupByBaseId(enemyRows)
        const anyPartySurvived = results.filter(result => result.party.some(entry => entry.survived)).length
        const noDeaths = results.filter(result => result.party.every(entry => !entry.dead)).length
        const noDrops = results.filter(result => result.party.every(entry => !entry.fellToZero)).length
        const tpk = results.filter(result => result.tpk === true).length
        const partyStats = summarizeCombatants(partyByBase, completed)
        const enemyStats = summarizeCombatants(enemyByBase, completed)
        const roundStats = summarizeRounds(results)
        const deathCounts = countByName(partyRows.filter(entry => entry.dead))
        const dropCounts = countByName(partyRows.filter(entry => entry.fellToZero))
        const danger = rateDanger({
            partyWinRate: percentage(partyWins, completed),
            tpkRate: percentage(tpk, completed),
            deathRate: percentage(completed - noDeaths, completed),
            dropRate: percentage(completed - noDrops, completed),
            averageRemainingHpRatio: averageRemainingHpRatio(results),
            durationSpread: spread(rounds),
            timeoutRate: percentage(timeouts, completed)
        })

        return new SimulationSummaryResult({
            requestedIterations,
            completed,
            partyWins,
            enemyWins,
            timeouts,
            partyWinRate: percentage(partyWins, completed),
            enemyWinRate: percentage(enemyWins, completed),
            timeoutRate: percentage(timeouts, completed),
            anyPartySurvived,
            anyPartySurvivedRate: percentage(anyPartySurvived, completed),
            noDeaths,
            noDeathsRate: percentage(noDeaths, completed),
            noDrops,
            noDropsRate: percentage(noDrops, completed),
            tpk,
            tpkRate: percentage(tpk, completed),
            averageRounds: average(rounds),
            medianRounds: median(rounds),
            minRounds: rounds.length ? Math.min(...rounds) : 0,
            maxRounds: rounds.length ? Math.max(...rounds) : 0,
            mostCommonEndRound: mostCommonNumber(rounds),
            averagePartySurvivors: average(results.map(result => result.party.filter(entry => entry.survived).length)),
            averagePartyDrops: average(results.map(result => result.party.filter(entry => entry.fellToZero).length)),
            averagePartyDeaths: average(results.map(result => result.party.filter(entry => entry.dead).length)),
            mostFrequentDeath: topCount(deathCounts),
            mostFrequentDrop: topCount(dropCounts),
            partyStats,
            enemyStats,
            resourceStats: summarizeResources(results),
            roundStats,
            warnings: summarizeWarnings(results, completed),
            danger
        })
    }

    expandCombatants() {
        return this.combatants
            .filter(combatant => combatant.excluded !== true)
            .flatMap(combatant => Array.from({ length: combatant.quantity }, (_entry, index) => combatant.cloneForRun(index)))
    }

    collectSetupWarnings(state) {
        for (const warning of state.options.warnings ?? []) state.warnings.push(warning)
        for (const combatant of state.combatants) {
            for (const warning of combatant.warnings) state.warnings.push(`${combatant.name}: ${warning}`)
            for (const action of combatant.actions.filter(entry => entry.executable !== true)) {
                state.warnings.push(`${action.name}: unsupported`)
            }
            if (!combatant.actions.length) state.warnings.push(`${combatant.name}: no declared actions`)
            if (combatant.actions.some(action => !action.damageFormula && action.type !== "heal")) {
                state.warnings.push(`${combatant.name}: есть действие без формулы урона`)
            }
            if (!combatant.AC || !combatant.maxHP) state.warnings.push(`${combatant.name}: слишком мало данных участника`)
        }
    }

    ensureCombatantPositions(state) {
        state.combatants.forEach((combatant, index) => {
            if (combatant.position) return
            combatant.position = createSpawnPosition(combatant, index, state.tacticalRng, state.options)
            this.logSetup(state, `[spawn] ${combatant.name}: (${formatCoord(combatant.position.x)}, ${formatCoord(combatant.position.y)})`)
        })
    }

    rollInitiative(state, roller) {
        for (const combatant of state.combatants) {
            const bonus = toNumber(combatant.initiativeBonus, 0)
            if (state.options.useInitiative) {
                const d20 = roller.d20()
                combatant.initiative = d20 + bonus
                this.logSetup(state, `[initiative] ${combatant.name}: d20 ${d20} + ${bonus} = ${combatant.initiative}`)
            } else {
                combatant.initiative = 10 + bonus
                this.logSetup(state, `[initiative] ${combatant.name}: fixed 10 + ${bonus} = ${combatant.initiative}`)
            }
        }
    }

    getTurnOrder(state) {
        return [...state.combatants].sort((left, right) => right.initiative - left.initiative)
    }

    createRoundStats(state) {
        return {
            round: state.round,
            partyDamage: 0,
            enemyDamage: 0,
            partyHealing: 0,
            enemyHealing: 0,
            aliveParty: this.aliveTeam(state, "party").length,
            aliveEnemies: this.aliveTeam(state, "enemy").length,
            firstPartyDrop: false
        }
    }

    updateCombatantDamageStreaks(state) {
        for (const combatant of state.combatants) {
            if (combatant.currentHP > 0 && !combatant.dead) {
                combatant.roundsWithoutDamage = combatant.dealtDamageThisRound
                    ? 0
                    : combatant.roundsWithoutDamage + 1
            }
            combatant.dealtDamageThisRound = false
        }
    }

    runTurn(state, combatant, roller, roundStats) {
        if (!this.canAct(combatant)) {
            if (state.options.useDeathSaves && combatant.team === "party" && combatant.lifeState === "unstable" && !combatant.dead) {
                this.rollDeathSave(state, combatant, roller)
            }
            if (combatant.currentHP > 0 && !combatant.dead && combatant.lifeState === "active") {
                combatant.turns += 1
                combatant.roundsAlive += 1
                this.expireActiveEffects(combatant, state, roller)
                return true
            }
            return false
        }

        combatant.turns += 1
        combatant.roundsAlive += 1
        this.refreshStartOfTurnDefenses(combatant)
        if (this.consumeSkipTurnEffect(state, combatant)) {
            this.grantEndOfTurnEffects(state, combatant, roller)
            this.expireActiveEffects(combatant, state, roller)
            return true
        }
        combatant.legendaryActionsRemaining = combatant.legendaryActionsMax ?? getLegendaryActionBudget(combatant)
        this.rollRecharges(combatant, roller, state.options, state)
        combatant.turnSpellCast = { actionLeveled: false, bonusLeveled: false }
        resetTurnActions(combatant)

        let bonusActionUsed = this.tryMistyStepEscape(state, combatant)
        const preBonusAction = this.chooseAction(state, combatant, { slot: "bonus", phase: "preAction" })
        if (!bonusActionUsed && preBonusAction) {
            this.resolveTurnAction(state, combatant, preBonusAction, roller, roundStats)
            bonusActionUsed = true
            if (this.getWinner(state)) {
                this.grantEndOfTurnEffects(state, combatant, roller)
                this.expireActiveEffects(combatant, state, roller)
                return true
            }
        }

        const action = this.chooseAction(state, combatant, { slot: "action" })
        if (!action || !hasActionAvailable(combatant)) {
            this.tryDodge(state, combatant)
            this.grantEndOfTurnEffects(state, combatant, roller)
            this.expireActiveEffects(combatant, state, roller)
            combatant.turnSpellCast = null
            combatant.turnActionSpent = false
            return true
        }

        if (!bonusActionUsed && this.tryMistyStepGapClose(state, combatant, action)) {
            bonusActionUsed = true
        }

        this.prepareMovementForAction(state, combatant, action, roller, roundStats)
        if (!hasActionAvailable(combatant)) {
            this.grantEndOfTurnEffects(state, combatant, roller)
            this.expireActiveEffects(combatant, state, roller)
            combatant.turnSpellCast = null
            combatant.turnActionSpent = false
            return true
        }

        if (!this.canActionAffectAnyTarget(state, combatant, action)) {
            this.tryDodge(state, combatant)
            this.grantEndOfTurnEffects(state, combatant, roller)
            this.expireActiveEffects(combatant, state, roller)
            combatant.turnSpellCast = null
            combatant.turnActionSpent = false
            return true
        }
        this.resolveTurnAction(state, combatant, action, roller, roundStats)

        if (this.getWinner(state)) {
            this.grantEndOfTurnEffects(state, combatant, roller)
            this.expireActiveEffects(combatant, state, roller)
            combatant.turnSpellCast = null
            combatant.turnActionSpent = false
            return true
        }

        if (!bonusActionUsed) {
            const bonusAction = this.chooseAction(state, combatant, { slot: "bonus", phase: "postAction", afterAction: action })
            if (bonusAction) this.resolveTurnAction(state, combatant, bonusAction, roller, roundStats)
        }

        this.grantEndOfTurnEffects(state, combatant, roller)
        this.expireActiveEffects(combatant, state, roller)
        combatant.turnSpellCast = null
        combatant.turnActionSpent = false

        return true
    }

    consumeSkipTurnEffect(state, combatant) {
        const effects = normalizeActiveEffects(combatant.activeEffects)
        const skip = effects.find(effect => effect.kind === "skip-turn")
        if (!skip) return false

        combatant.activeEffects = effects.filter(effect => effect.kind !== "skip-turn")
        refreshAbilityGroups(combatant)
        this.log(state, `${combatant.name} loses the turn (${skip.label || skip.sourceName || "slowed"})`)
        return true
    }

    grantEndOfTurnEffects(state, combatant, roller) {
        if (!combatant || combatant.currentHP <= 0 || combatant.dead) return
        const providers = state.combatants
            .filter(actor => actor.team === combatant.team && actor.currentHP > 0 && !actor.dead)
            .flatMap(actor => normalizeActiveEffects(actor.activeEffects)
                .filter(effect => effect.endOfTurnTempHpFormula)
                .map(effect => ({ actor, effect })))

        for (const { actor, effect } of providers) {
            if (!isCombatantInEffectArea(actor, combatant, effect)) continue
            const amount = Math.max(0, Math.floor(roller.roll(effect.endOfTurnTempHpFormula)))
            if (amount <= 0 || amount <= combatant.tempHP) continue
            combatant.tempHP = amount
            this.log(state, `${actor.name} grants ${combatant.name} ${amount} temp HP (${effect.label || effect.sourceName || effect.kind})`)
        }
    }

    tryMistyStepEscape(state, actor) {
        if (!actor?.position) return false
        if (!this.isRangedOrCaster(actor, state.options)) return false
        if (!this.getReachThreats(state, actor).length) return false

        const action = actor.actions
            .filter(entry => entry.disabled !== true && entry.actionSlot === "bonus")
            .filter(entry => isMistyStepAction(entry))
            .filter(entry => this.isActionAvailable(entry, state.options, actor))
            .filter(entry => canUseActionWithTurnSpellRule(actor, entry))
            .sort((left, right) => (left.spellLevel || 0) - (right.spellLevel || 0))[0]
        if (!action) return false

        const plannedAction = this.peekMainActionForMistyStep(state, actor)
        if (!plannedAction || !this.shouldKeepDistance(actor, plannedAction, state.options)) {
            this.logReasoning(state, `${actor.name} skips ${action.name}: planned action ${plannedAction?.name ?? "none"} does not need ranged escape`)
            return false
        }

        const oldPosition = clonePosition(actor.position)
        const distanceCells = Math.max(1, toNumber(action.range, 30) / 5)
        actor.position = moveAwayFromEnemies(actor, this.aliveTeam(state, opposingTeam(actor.team)), distanceCells)
        this.consumeAction(actor, action)
        this.log(state, `[teleport] ${actor.name} uses ${action.name}: (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)})`)
        return true
    }

    peekMainActionForMistyStep(state, actor) {
        if (!hasActionAvailable(actor)) return null

        const downedAlly = state.combatants
            .filter(ally => ally.team === actor.team && !ally.dead && ally.currentHP <= 0)
            .sort((left, right) => left.currentHP - right.currentHP)[0]
        if (downedAlly) {
            const heal = actor.actions
                .filter(action => action.disabled !== true && action.type === "heal" && !isTemporaryHpAction(action) && isActionForSlot(action, "action") && canUseActionInTurnSlot(action, "action", { phase: "main" }) && canUseActionWithTurnSpellRule(actor, action) && this.isActionAvailable(action, state.options, actor))
                .sort((left, right) => scoreHealingAction(right) - scoreHealingAction(left))[0]
            if (heal) return heal
        }

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const allies = this.aliveTeam(state, actor.team)
        const effect = actor.actions
            .filter(action => action.disabled !== true && action.type === "effect" && isActionForSlot(action, "action") && canUseActionInTurnSlot(action, "action", { phase: "main" }) && canUseActionWithTurnSpellRule(actor, action) && this.isActionAvailable(action, state.options, actor))
            .filter(action => shouldUseEffectAction(actor, action, enemies, allies))
            .map(action => ({
                action,
                score: evaluateEffectAction(action, actor, allies, enemies, state.options).score
            }))
            .filter(entry => entry.score >= state.options.effectActionScoreThreshold)
            .sort((left, right) => right.score - left.score)[0]?.action
        if (effect) return effect

        return actor.actions
            .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect" && isActionForSlot(action, "action") && canUseActionInTurnSlot(action, "action", { phase: "main" }) && canUseActionWithTurnSpellRule(actor, action) && this.isActionAvailable(action, state.options, actor))
            .map(action => ({
                action,
                score: scoreAction(action, state.round, enemies, state.options)
            }))
            .sort((left, right) => right.score - left.score)[0]?.action ?? null
    }

    tryMistyStepGapClose(state, actor, plannedAction) {
        if (!actor?.position || !plannedAction || plannedAction.actionSlot !== "action") return false
        if (!["attack", "save", "damage"].includes(plannedAction.type)) return false

        const action = actor.actions
            .filter(entry => entry.disabled !== true && entry.actionSlot === "bonus")
            .filter(entry => isMistyStepAction(entry))
            .filter(entry => this.isActionAvailable(entry, state.options, actor))
            .filter(entry => canUseActionWithTurnSpellRule(actor, entry))
            .sort((left, right) => (left.spellLevel || 0) - (right.spellLevel || 0))[0]
        if (!action) return false
        if (isLeveledSpellAction(action) && isLeveledSpellAction(plannedAction)) return false

        const target = this.chooseMovementTarget(state, actor, plannedAction)
        if (!target) return false

        const rangeFeet = getActionRangeFeet(plannedAction)
        const movementCells = getMovementCells(actor)
        const walkingPosition = moveTowardRange(actor, target, rangeFeet / 5, movementCells)
        if (isWithinFeet({ ...actor, position: walkingPosition }, target, rangeFeet)) return false

        const teleportCells = Math.max(1, toNumber(action.range, 30) / 5)
        const oldPosition = clonePosition(actor.position)
        const teleportPosition = moveTowardRange(actor, target, rangeFeet / 5, teleportCells)
        if (!positionsDiffer(oldPosition, teleportPosition)) return false

        const afterTeleportWalk = moveTowardRange({ ...actor, position: teleportPosition }, target, rangeFeet / 5, movementCells)
        if (!isWithinFeet({ ...actor, position: afterTeleportWalk }, target, rangeFeet)) return false

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const plannedScore = scoreAction(plannedAction, state.round, enemies, state.options)
        const reachableScore = this.bestReachableActionScoreAfterMovement(state, actor, plannedAction)
        const slotCost = estimateMistyStepSlotCost(action)
        const net = plannedScore - reachableScore - slotCost
        this.logReasoning(state, `${actor.name} ${action.name} gap-close for ${plannedAction.name}: score ${formatScore(plannedScore)}, reachable ${formatScore(reachableScore)}, slot cost ${formatScore(slotCost)}, net ${formatScore(net)}`)
        if (net <= 0) return false

        actor.position = teleportPosition
        this.consumeAction(actor, action)
        this.log(state, `[teleport] ${actor.name} uses ${action.name} to close: (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)}) toward ${target.name}`)
        return true
    }

    bestReachableActionScoreAfterMovement(state, actor, excludedAction = null) {
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const movementCells = getMovementCells(actor)
        return Math.max(0, ...actor.actions
            .filter(action => action !== excludedAction)
            .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect" && action.actionSlot === "action")
            .filter(action => canUseActionWithTurnSpellRule(actor, action) && this.isActionAvailable(action, state.options, actor))
            .filter(action => {
                const target = this.chooseMovementTarget(state, actor, action)
                if (!target) return false
                const moved = moveTowardRange(actor, target, getActionRangeFeet(action) / 5, movementCells)
                return isWithinFeet({ ...actor, position: moved }, target, getActionRangeFeet(action))
            })
            .map(action => scoreAction(action, state.round, enemies, state.options)))
    }

    prepareMovementForAction(state, actor, action, roller, roundStats) {
        if (!actor?.position || !action) return false

        let moved = false
        if (this.shouldKeepDistance(actor, action, state.options)) {
            moved = this.moveAwayFromThreatEnvelope(state, actor, roller, roundStats) || moved
        }

        const target = this.chooseMovementTarget(state, actor, action)
        if (!target) return moved

        const rangeFeet = getActionRangeFeet(action)
        if (!isWithinFeet(actor, target, rangeFeet)) {
            moved = this.moveTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action) || moved
        }
        while (!isWithinFeet(actor, target, rangeFeet) && hasActionAvailable(actor)) {
            const dashed = this.dashTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action)
            if (!dashed) break
            moved = true
        }

        return moved
    }

    canActionAffectAnyTarget(state, actor, action) {
        if (!action || action.type === "heal" || action.type === "effect") return true
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        return enemies.some(enemy => isWithinFeet(actor, enemy, getActionRangeFeet(action)))
    }

    chooseMovementTarget(state, actor, action) {
        if (action?.type === "heal") return this.chooseHealingMovementTarget(state, actor)

        if (action?.type === "effect") {
            const effect = normalizeActiveEffect(action.effect ?? {})
            const mode = getEffectTargetMode(action, effect)
            if (mode === "self") return actor

            const enemies = this.aliveTeam(state, opposingTeam(actor.team))
            if (mode === "enemy" || mode === "enemies") {
                return this.chooseTargets(state, actor, action, { ignoreRange: true, suppressReasoning: true })[0] ?? closestCombatant(actor, enemies)
            }

            const allies = this.aliveTeam(state, actor.team)
            return getEffectTargetCandidates(action, actor, allies, enemies)
                .map(ally => ({
                    ally,
                    evaluation: evaluateEffectOnTarget(action, actor, ally, enemies, state.options)
                }))
                .sort((left, right) => right.evaluation.score - left.evaluation.score)
                .map(entry => entry.ally)[0] ?? actor
        }

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        return this.chooseTargets(state, actor, action, { ignoreRange: true, suppressReasoning: true })[0] ?? closestCombatant(actor, enemies)
    }

    chooseHealingMovementTarget(state, actor) {
        return chooseHealingTargets(state, actor, { healingFormula: "1" })[0] ?? null
    }

    shouldKeepDistance(actor, action, options = {}) {
        if (usesPrimitiveTactics(options, actor)) return false
        if (!isRangedMovementAction(action, options)) return false
        if (isMeleeAction(action)) return false
        const tags = getActionTagSet(action, action?.attacks?.[0] ?? action)
        return tags.has("ranged") || tags.has("rwak") || tags.has("rsak") || getActionRangeFeet(action) > toNumber(options.rangedDistanceThresholdFeet, 30)
    }

    isRangedOrCaster(actor, options = {}) {
        const actions = actor?.actions ?? []
        const attackActions = actions.filter(action => action.disabled !== true && ["attack", "save", "damage"].includes(action.type))
        if (!attackActions.length) return false
        return attackActions.some(action => isRangedMovementAction(action, options) && !isMeleeAction(action))
    }

    moveAwayFromThreatEnvelope(state, actor, roller, roundStats) {
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const threats = enemies.filter(enemy => distanceBetweenCombatantsFeet(actor, enemy) <= getThreatEnvelopeFeet(enemy, state.options))
        if (!threats.length) return false

        const reachThreats = this.getReachThreats(state, actor)
        const shouldDisengage = reachThreats.length && this.shouldDisengage(state, actor, reachThreats)
        const movementCells = getMovementCells(actor)
        if (movementCells <= 0) return false

        const oldPosition = clonePosition(actor.position)
        actor.position = moveAwayFromEnemies(actor, threats, movementCells)
        if (!positionsDiffer(oldPosition, actor.position)) return false

        if (shouldDisengage) {
            spendTurnAction(actor)
            this.log(state, `[movement] ${actor.name} disengages and moves (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)})`)
        }
        else {
            this.log(state, `[movement] ${actor.name} moves away (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)})`)
            this.resolveOpportunityAttacks(state, actor, oldPosition, actor.position, roller, roundStats)
        }

        return true
    }

    dashTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action = null) {
        const movementCells = getMovementCells(actor)
        if (movementCells <= 0 || !hasActionAvailable(actor)) return false

        const oldPosition = clonePosition(actor.position)
        actor.position = this.chooseMovementPosition(state, actor, target, rangeFeet, movementCells, action)
        if (!positionsDiffer(oldPosition, actor.position)) return false

        spendTurnAction(actor)
        actor.actionUses.Dash = (actor.actionUses.Dash ?? 0) + 1
        this.log(state, `[dash] ${actor.name} uses Dash: (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)}) toward ${target.name}`)
        this.resolveOpportunityAttacks(state, actor, oldPosition, actor.position, roller, roundStats)
        return true
    }

    moveTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action = null) {
        const movementCells = getMovementCells(actor)
        if (movementCells <= 0) return false

        const oldPosition = clonePosition(actor.position)
        actor.position = this.chooseMovementPosition(state, actor, target, rangeFeet, movementCells, action)
        if (!positionsDiffer(oldPosition, actor.position)) return false

        this.log(state, `[movement] ${actor.name} moves (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)}) toward ${target.name}`)
        this.resolveOpportunityAttacks(state, actor, oldPosition, actor.position, roller, roundStats)
        return true
    }

    chooseMovementPosition(state, actor, target, rangeFeet, movementCells, action = null) {
        const directPosition = moveTowardRange(actor, target, rangeFeet / 5, movementCells)
        if (!canMoveCloserUnderConditions(actor, target, directPosition)) {
            this.logReasoning(state, `${actor.name} cannot approach ${target.name} while frightened`)
            return clonePosition(actor.position)
        }
        const choice = chooseTacticalMovementPosition(state, actor, target, rangeFeet, movementCells, action, directPosition)
        if (state?.options?.showDecisionReasons && choice.changed) {
            const aggression = getCombatantAggressionProfile(actor)
            const aggressionLabel = aggression.streak >= 3
                ? `; aggression ${aggression.streak}r approach x${formatScore(aggression.approachMultiplier)} risk x${formatScore(aggression.riskMultiplier)}`
                : ""
            this.logReasoning(state, `${actor.name} positioning toward ${target.name}: chosen (${formatCoord(choice.position.x)}, ${formatCoord(choice.position.y)}) score ${formatScore(choice.score)} aura ${formatScore(choice.auraScore)} danger ${formatScore(choice.incomingDamage)}; direct (${formatCoord(directPosition.x)}, ${formatCoord(directPosition.y)}) score ${formatScore(choice.directScore)}${aggressionLabel}`)
        }
        return choice.position
    }

    tryDodge(state, actor) {
        if (!actor || !hasActionAvailable(actor)) return false
        spendTurnAction(actor)
        actor.actionUses.Dodge = (actor.actionUses.Dodge ?? 0) + 1
        actor.activeEffects ??= []
        actor.activeEffects = [
            ...actor.activeEffects.filter(effect => effect.kind !== "dodge"),
            {
                kind: "dodge",
                label: "Dodge",
                sourceName: "Dodge",
                attackersDisadvantage: true,
                dexSaveAdvantage: true,
                tags: ["dodge", "defense"]
            }
        ]
        refreshAbilityGroups(actor)
        this.log(state, `[dodge] ${actor.name} uses Dodge`)
        return true
    }

    shouldDisengage(state, actor, threats) {
        const rows = threats.map(enemy => ({
            enemy,
            risk: estimateOpportunityDropChance(enemy, actor)
        }))
        const risk = Math.max(0, ...rows.map(row => row.risk))
        const threshold = state.options.opportunityDisengageDropChance
        const tolerance = state.options.opportunityRiskTolerance
        if (risk < threshold) {
            this.logReasoning(state, `${actor.name} opportunity risk ${formatPercentValue(risk)} vs threshold ${formatPercentValue(threshold)}; no Disengage`)
            return false
        }
        const roll = getDecisionRng(state)()
        const disengage = roll >= tolerance
        const threatLabel = rows
            .sort((left, right) => right.risk - left.risk)
            .slice(0, 3)
            .map(row => `${row.enemy.name} ${formatPercentValue(row.risk)}`)
            .join(", ")
        this.logReasoning(state, `${actor.name} opportunity risk ${formatPercentValue(risk)} (${threatLabel}) vs threshold ${formatPercentValue(threshold)}; risk tolerance ${formatPercentValue(tolerance)}; roll ${formatPercentValue(roll)} => ${disengage ? "Disengage" : "risk OA"}`)
        return disengage
    }

    getReachThreats(state, actor) {
        return this.aliveTeam(state, opposingTeam(actor.team))
            .filter(enemy => distanceBetweenCombatantsFeet(actor, enemy) <= getOpportunityThreatReachFeet(enemy))
    }

    resolveOpportunityAttacks(state, movingActor, oldPosition, newPosition, roller, roundStats) {
        const enemies = this.aliveTeam(state, opposingTeam(movingActor.team))
        for (const enemy of enemies) {
            if (!enemy.reactionAvailable) continue
            const attack = getBestOpportunityAttack(enemy)
            if (!attack) continue

            const previousDistance = distanceBetweenAreasFeet({ ...movingActor, position: oldPosition }, enemy)
            const nextDistance = distanceBetweenAreasFeet({ ...movingActor, position: newPosition }, enemy)
            const reach = getAttackReachFeet(attack.action, attack.attack)
            if (previousDistance > reach || nextDistance <= reach) continue

            enemy.reactionAvailable = false
            enemy.actionUses[`Opportunity: ${attack.action.name}`] = (enemy.actionUses[`Opportunity: ${attack.action.name}`] ?? 0) + 1
            this.log(state, `[opportunity] ${enemy.name} attacks ${movingActor.name} (${attack.action.name})`)
            this.resolveAttackDamage(state, enemy, movingActor, attack.action, roller, roundStats, attack.attack)
            if (this.getWinner(state)) return
        }
    }

    canAct(combatant) {
        return combatant.currentHP > 0 && combatant.lifeState === "active" && combatant.dead !== true && !hasCondition(combatant, "incapacitated") && !hasCondition(combatant, "stunned") && !hasCondition(combatant, "paralyzed") && !hasCondition(combatant, "petrified") && !hasCondition(combatant, "unconscious")
    }

    refreshStartOfTurnDefenses(combatant) {
        combatant.reactionAvailable = true
        combatant.tempACBonus = 0
        combatant.temporaryResistances = []
        combatant.turnRiderUses = {}
        if (Array.isArray(combatant.activeEffects) && combatant.activeEffects.some(effect => effect.kind === "reckless-attack" || effect.kind === "dodge")) {
            combatant.activeEffects = combatant.activeEffects.filter(effect => effect.kind !== "reckless-attack" && effect.kind !== "dodge")
            refreshAbilityGroups(combatant)
        }
    }

    chooseAction(state, combatant, { slot = "action", phase = "main", afterAction = null } = {}) {
        if (slot === "action" && !hasActionAvailable(combatant)) return null
        if (slot === "action" && usesPrimitiveTactics(state.options, combatant)) {
            const basicAction = chooseBasicAttackAction(combatant, state, { slot, phase, afterAction }, this)
            if (basicAction) {
                this.logReasoning(state, `${combatant.name} tactical intelligence ${getTacticalIntelligence(state.options, combatant)}/10 => basic attack ${basicAction.name}`)
                return basicAction
            }
        }

        const downedAlly = state.combatants
            .filter(ally => ally.team === combatant.team && !ally.dead && ally.currentHP <= 0)
            .sort((left, right) => left.currentHP - right.currentHP)[0]

        if (downedAlly) {
            const healCandidates = combatant.actions
                .filter(action => action.disabled !== true && action.type === "heal" && !isTemporaryHpAction(action) && isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { afterAction, phase }) && canUseActionWithTurnSpellRule(combatant, action) && this.isActionAvailable(action, state.options, combatant))
            const healEvaluations = new Map(healCandidates.map(action => [action, evaluateHealingAction(action, combatant, state, { slot })]))
            this.logActionReasoning(state, combatant, `${slot} healing`, healCandidates, action => healEvaluations.get(action)?.score ?? 0, {
                describeFn: action => describeHealingEvaluation(action, healEvaluations.get(action))
            })
            const healChoice = chooseWeightedCandidate(
                healCandidates,
                action => healEvaluations.get(action)?.score ?? 0,
                {
                    rng: getDecisionRng(state),
                    options: state.options,
                    variance: getDecisionVarianceFor(state.options, combatant)
                }
            )
            const heal = healChoice?.candidate
            if (healChoice?.changed) {
                this.log(state, `[decision] ${combatant.name} chooses ${heal.name}: base ${formatScore(healChoice.baseScore)}, weighted ${formatScore(healChoice.adjustedScore)} over ${healChoice.bestBaseName}`)
            }
            if (heal && (healChoice.adjustedScore ?? 0) > 0) return heal
        }

        const enemies = this.aliveTeam(state, opposingTeam(combatant.team))
        const allies = this.aliveTeam(state, combatant.team)
        if (slot === "bonus" && phase === "preAction") {
            const effectCandidates = combatant.actions
                .filter(action => action.disabled !== true && action.type === "effect" && isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { phase }) && canUseActionWithTurnSpellRule(combatant, action) && this.isActionAvailable(action, state.options, combatant))
                .filter(action => shouldUseEffectAction(combatant, action, enemies, allies))
            const effectEvaluations = new Map(effectCandidates.map(action => [action, evaluateEffectAction(action, combatant, allies, enemies, state.options)]))
            this.logActionReasoning(state, combatant, "bonus effect", effectCandidates, action => effectEvaluations.get(action)?.score ?? 0, {
                describeFn: action => describeEffectEvaluation(action, effectEvaluations.get(action))
            })
            const effectChoice = chooseWeightedCandidate(
                effectCandidates,
                action => effectEvaluations.get(action)?.score ?? 0,
                {
                    rng: getDecisionRng(state),
                    options: state.options,
                    variance: getDecisionVarianceFor(state.options, combatant)
                }
            )
            const effectAction = effectChoice?.candidate
            if (effectChoice?.changed) {
                this.log(state, `[decision] ${combatant.name} chooses ${effectAction.name}: base ${formatScore(effectChoice.baseScore)}, weighted ${formatScore(effectChoice.adjustedScore)} over ${effectChoice.bestBaseName}`)
            }
            if (effectAction && (effectChoice.adjustedScore ?? 0) > 0) return effectAction
        }

        if (slot === "action") {
            const effectCandidates = combatant.actions
                .filter(action => action.disabled !== true && action.type === "effect" && isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { phase }) && canUseActionWithTurnSpellRule(combatant, action) && this.isActionAvailable(action, state.options, combatant))
                .filter(action => shouldUseEffectAction(combatant, action, enemies, allies))
            const effectEvaluations = new Map(effectCandidates.map(action => [action, evaluateEffectAction(action, combatant, allies, enemies, state.options)]))
            this.logActionReasoning(state, combatant, "action effect", effectCandidates, action => effectEvaluations.get(action)?.score ?? 0, {
                suffix: `threshold ${formatScore(state.options.effectActionScoreThreshold)}, lookahead ${state.options.futureLookaheadRounds}r, intelligence ${getTacticalIntelligence(state.options, combatant)}/10`,
                describeFn: action => describeEffectEvaluation(action, effectEvaluations.get(action))
            })
            const effectChoice = chooseWeightedCandidate(
                effectCandidates,
                action => effectEvaluations.get(action)?.score ?? 0,
                {
                    rng: getDecisionRng(state),
                    options: state.options,
                    variance: getDecisionVarianceFor(state.options, combatant)
                }
            )
            if ((effectChoice?.adjustedScore ?? -Infinity) >= state.options.effectActionScoreThreshold) {
                const effectAction = effectChoice.candidate
                if (effectChoice.changed) {
                    this.log(state, `[decision] ${combatant.name} chooses ${effectAction.name}: base ${formatScore(effectChoice.baseScore)}, weighted ${formatScore(effectChoice.adjustedScore)} over ${effectChoice.bestBaseName}`)
                }
                return effectAction
            }
        }

        const available = combatant.actions
            .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect" && isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { afterAction, phase }) && canUseActionWithTurnSpellRule(combatant, action) && this.isActionAvailable(action, state.options, combatant))

        this.logActionReasoning(state, combatant, `${slot} candidates`, available, action => scoreActionForCombatant(action, combatant, state.round, enemies, state.options))
        const choice = chooseWeightedCandidate(available, action => scoreActionForCombatant(action, combatant, state.round, enemies, state.options), {
            rng: getDecisionRng(state),
            options: state.options,
            variance: getDecisionVarianceFor(state.options, combatant)
        })
        if (choice?.candidate && choice.changed) {
            this.log(state, `[decision] ${combatant.name} chooses ${choice.candidate.name}: base ${formatScore(choice.baseScore)}, weighted ${formatScore(choice.adjustedScore)} over ${choice.bestBaseName}`)
        }

        const selected = selectActionVariant(choice?.candidate, state.round, enemies, state.options, state)
        if (selected) return selected
        return null
    }

    chooseLegendaryAction(state, combatant) {
        const budget = combatant.legendaryActionsRemaining ?? getLegendaryActionBudget(combatant)
        if (budget <= 0) return null

        const enemies = this.aliveTeam(state, opposingTeam(combatant.team))
        const available = combatant.actions
            .filter(action => action.actionSlot === "legendary")
            .filter(action => action.disabled !== true)
            .filter(action => action.legendaryCost <= budget)
            .filter(action => action.type !== "heal" || state.combatants.some(ally => ally.team === combatant.team && !ally.dead && ally.currentHP <= 0))
            .filter(action => this.isActionAvailable(action, state.options, combatant))

        const choice = chooseWeightedCandidate(available, action => scoreAction(action, state.round, enemies, state.options), {
            rng: getDecisionRng(state),
            options: state.options,
            variance: getDecisionVarianceFor(state.options, combatant)
        })
        if (choice?.candidate && choice.changed) {
            this.log(state, `[decision] ${combatant.name} chooses ${choice.candidate.name}: base ${formatScore(choice.baseScore)}, weighted ${formatScore(choice.adjustedScore)} over ${choice.bestBaseName}`)
        }

        return selectActionVariant(choice?.candidate, state.round, enemies, state.options, state)
    }

    logActionReasoning(state, combatant, label, candidates = [], scoreFn = () => 0, { suffix = "", describeFn = null } = {}) {
        if (!state?.options?.showDecisionReasons) return
        const rows = (candidates ?? [])
            .map(action => ({
                name: action?.name ?? "action",
                score: scoreFn(action),
                label: typeof describeFn === "function" ? describeFn(action) : ""
            }))
            .sort((left, right) => right.score - left.score)
            .slice(0, 5)

        const body = rows.length
            ? rows.map(row => row.label || `${row.name} ${formatScore(row.score)}`).join(" | ")
            : "none"
        this.logReasoning(state, `${combatant.name} ${label}: ${body}${suffix ? `; ${suffix}` : ""}`)
    }

    isActionAvailable(action, options, actor = null) {
        if (action?.executable !== true) return false
        if (action.disabled === true) return false
        if (action.uses > 0 && !isRechargeAction(action) && action.usesRemaining <= 0) return false
        if (options.useRecharge && action.recharge > 0 && action.rechargeCharged === false) return false
        if (action.consumesSpellSlot && actor && !hasAvailableSpellSlotForAction(actor, action)) return false
        return true
    }

    resolveTurnAction(state, actor, action, roller, roundStats) {
        if (!action || action.executable !== true) {
            if (action) state?.warnings?.push(`${action.name}: unsupported`)
            return false
        }
        if (action.type === "heal") this.resolveHealing(state, actor, action, roller, roundStats)
        else if (action.type === "effect") this.resolveEffectAction(state, actor, action, roller)
        else this.resolveOffense(state, actor, action, roller, roundStats)
        return true
    }

    resolveHealing(state, actor, action, roller, roundStats) {
        if (isTemporaryHpAction(action)) return

        const targets = chooseHealingTargets(state, actor, action)
            .slice(0, action.isAoE ? action.targetCount : 1)

        if (!targets.length) return

        this.consumeAction(actor, action)
        for (const target of targets) {
            const healing = roller.roll(action.healingFormula || "1d6")
            const applied = Math.max(0, Math.min(healing, target.maxHP - target.currentHP))
            target.currentHP += applied
            if (target.currentHP > 0) {
                activateCombatant(target)
                target.conditions = target.conditions.filter(condition => condition.id !== "unconscious")
            }
            actor.healingDone += applied
            roundStats[actor.team === "party" ? "partyHealing" : "enemyHealing"] += applied
            this.log(state, `${actor.name} лечит ${target.name} на ${applied}`)
        }
    }

    resolveEffectAction(state, actor, action, roller) {
        const consumedSpellSlot = this.consumeAction(actor, action)
        const concentrationId = action.effect?.concentration
            ? `${actor.id}:${action.id}:${state.round}:${actor.turns}`
            : ""
        if (concentrationId) this.endConcentration(state, actor, { reason: "new concentration" })

        const baseEffect = normalizeActiveEffect({
            ...(action.effect ?? {}),
            label: effectLabelOrActionName(action),
            sourceName: action.sourceName || action.name,
            sourceId: action.sourceId,
            sourceUuid: action.sourceUuid,
            casterId: actor.id,
            concentrationId,
            concentrationOwnerId: concentrationId ? actor.id : ""
        })
        if (!baseEffect.kind) return

        const targets = this.chooseEffectTargets(state, actor, action, baseEffect, consumedSpellSlot)
        this.logEffectTargetReasoning(state, actor, action, baseEffect, targets)
        for (const target of targets) {
            const effectHost = baseEffect.applyToCaster ? actor : target
            const effect = normalizeActiveEffect({
                ...baseEffect,
                targetId: target.id
            })
            effectHost.activeEffects ??= []
            const stackable = effect.stackable === true
            effectHost.activeEffects = stackable
                ? [...effectHost.activeEffects, effect]
                : [...effectHost.activeEffects.filter(entry => !(entry.kind === effect.kind && (!entry.casterId || entry.casterId === actor.id))), effect]
            if (effect.tempHpFormula) this.grantTemporaryHitPoints(state, actor, effectHost, effect.tempHpFormula, action.name, roller)
            refreshAbilityGroups(effectHost)
        }

        if (concentrationId) {
            actor.concentration = {
                id: concentrationId,
                actionName: action.name,
                label: baseEffect.label || action.name
            }
        }
        this.log(state, `${actor.name} uses ${action.name}${targets.length ? ` on ${targets.map(target => target.name).join(", ")}` : ""}`)
    }

    chooseEffectTargets(state, actor, action, effect, consumedSpellSlot = 0) {
        const mode = getEffectTargetMode(action, effect)
        if (mode === "self") return [actor]

        const baseCount = Math.max(1, action.targetCount || 1)
        const slotBonus = effect.upcastTargets && consumedSpellSlot > action.spellLevel
            ? consumedSpellSlot - action.spellLevel
            : 0
        const count = Math.max(1, baseCount + slotBonus)

        if (mode === "enemy" || mode === "enemies") {
            return this.chooseTargets(state, actor, action).slice(0, count)
        }

        const allies = this.aliveTeam(state, actor.team)
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        return allies
            .filter(ally => !hasActiveEffect(ally, effect.kind))
            .map(ally => ({
                ally,
                evaluation: evaluateEffectOnTarget(action, actor, ally, enemies, state.options)
            }))
            .sort((left, right) => right.evaluation.score - left.evaluation.score)
            .map(entry => entry.ally)
            .slice(0, Math.min(count, allies.length))
    }

    logEffectTargetReasoning(state, actor, action, effect, targets = []) {
        if (!state?.options?.showDecisionReasons) return
        const mode = getEffectTargetMode(action, effect)
        if (mode === "self" || !targets.length) return
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const rows = targets
            .map(target => evaluateEffectOnTarget(action, actor, target, enemies, state.options))
            .map(row => `${row.target.name}: gain ${formatScore(row.futureGain)}, risk ${formatScore(row.riskPenalty)}, score ${formatScore(row.score)}`)
            .join(" | ")
        this.logReasoning(state, `${actor.name} ${action.name} targets ${rows}`)
    }

    grantTemporaryHitPoints(state, actor, target, formula, sourceName = "", roller = new DiceRoller(state.rng)) {
        const amount = Math.max(0, Math.floor(roller.roll(formula)))
        if (amount <= 0 || amount <= target.tempHP) return 0
        target.tempHP = amount
        this.log(state, `${actor.name} grants ${target.name} ${amount} temp HP (${sourceName})`)
        return amount
    }

    resolveOffense(state, actor, action, roller, roundStats) {
        this.consumeAction(actor, action)
        this.resolveOffenseEffects(state, actor, action, roller, roundStats)
    }

    resolveOffenseEffects(state, actor, action, roller, roundStats) {
        if (action.components?.length) {
            for (const component of action.components) {
                if (!this.aliveTeam(state, opposingTeam(actor.team)).length) break
                const selected = selectActionVariant(component, state.round, this.aliveTeam(state, opposingTeam(actor.team)), state.options, state)
                this.resolveOffenseEffects(state, actor, selected ?? component, roller, roundStats)
            }
            return
        }

        if (action.type === "attack") {
            const attacks = getEffectiveAttacks(actor, action)
            let targets = this.chooseTargets(state, actor, action)
            for (let index = 0; index < attacks.length; index += 1) {
                const attack = attacks[index]
                let target = targets[index % Math.max(1, targets.length)]
                if (!target || target.dead || target.currentHP <= 0) {
                    targets = this.chooseTargets(state, actor, action)
                    target = targets[index % Math.max(1, targets.length)]
                }
                if (!target) break
                this.resolveAttackDamage(state, actor, target, action, roller, roundStats, attack)
            }
            return
        }

        if (isSleepAction(action)) {
            this.resolveSleepControl(state, actor, action, roller)
            return
        }

        const targets = this.chooseTargets(state, actor, action)
        if (!targets.length) return

        if (action.type === "save") {
            const rolledParts = this.rollDamageParts(roller, action, action)
            this.logDamageRoll(state, actor, action, rolledParts, targets)
            for (const target of targets) this.resolveSaveDamage(state, actor, target, action, roller, roundStats, rolledParts)
            return
        }

        for (const target of targets) {
            if (action.type === "damage") {
                const damageResult = this.finalizeRolledTypedDamage(state, target, this.rollDamageParts(roller, action, action))
                const riderResult = damageResult.total > 0
                    ? this.rollOnHitRiderDamage(state, actor, target, action, roller)
                    : { total: 0 }
                this.applyDamage(state, actor, target, action, damageResult.total + riderResult.total, roundStats, { adjusted: true, roller })
            } else {
                this.resolveAttackDamage(state, actor, target, action, roller, roundStats)
            }
        }
    }

    resolveSleepControl(state, actor, action, roller) {
        const targets = this.chooseTargets(state, actor, action)
        if (!targets.length) return

        let remainingHP = Math.max(0, roller.roll(action.damageFormula || "5d8"))
        let affected = 0
        for (const target of targets.sort((left, right) => left.currentHP - right.currentHP)) {
            if (target.currentHP <= 0 || target.dead) continue
            if (target.currentHP > remainingHP) continue

            remainingHP -= target.currentHP
            target.currentHP = 0
            target.dead = true
            target.conditions = uniqueStrings([...(target.conditions ?? []), "sleep"])
            affected += 1
        }

        this.log(state, `${actor.name} uses ${action.name}: ${affected} target(s) asleep`)
    }

    resolveLegendaryActions(state, finishedCombatant, roller, roundStats) {
        if (!this.canTriggerLegendaryActions(finishedCombatant)) return

        for (const actor of this.getTurnOrder(state)) {
            if (actor === finishedCombatant) continue
            if (actor.team === finishedCombatant.team) continue
            if (!this.canAct(actor)) continue
            if ((actor.legendaryActionsRemaining ?? getLegendaryActionBudget(actor)) <= 0) continue
            if (!this.aliveTeam(state, opposingTeam(actor.team)).length) continue

            const action = this.chooseLegendaryAction(state, actor)
            if (!action) continue

            const beforeBudget = actor.legendaryActionsRemaining ?? getLegendaryActionBudget(actor)
            actor.legendaryActionsRemaining = Math.max(0, beforeBudget - action.legendaryCost)
            this.log(state, `[legendary] ${actor.name} uses ${action.name} after ${finishedCombatant.name}; cost ${action.legendaryCost}, remaining ${actor.legendaryActionsRemaining}/${actor.legendaryActionsMax ?? getLegendaryActionBudget(actor)}`)
            if (action.type === "heal") this.resolveHealing(state, actor, action, roller, roundStats)
            else this.resolveOffense(state, actor, action, roller, roundStats)
            if (this.getWinner(state)) return
        }
    }

    canTriggerLegendaryActions(combatant) {
        return this.canAct(combatant)
    }

    resolveAttackDamage(state, actor, target, action, roller, roundStats, attackPart = action) {
        this.activateRecklessAttack(state, actor, action, attackPart)
        const rollMode = getAttackRollMode(actor, target, action, attackPart, state.options)
        const effectParts = this.collectActiveDamageParts(actor, action, attackPart, target)
        const powerAttack = chooseGreatWeaponMaster(actor, target, action, attackPart, {
            ...rollMode,
            options: state.options,
            extraParts: effectParts
        })
        const baseAttackBonus = toNumber(attackPart.attackBonus, action.attackBonus)
        const powerAttackPenalty = toNumber(powerAttack?.attackPenalty, 0)
        const attackBonus = baseAttackBonus + powerAttackPenalty
        if (powerAttack) {
            actor.actionUses[powerAttack.name] = (actor.actionUses[powerAttack.name] ?? 0) + 1
            this.log(state, `[power-attack] ${actor.name} uses ${powerAttack.name}: ${powerAttack.attackPenalty} attack, +${powerAttack.damageBonus} damage`)
        }

        const attackRoll = roller.d20Result(rollMode)
        let d20 = attackRoll.value
        let d20Label = describeD20Result(attackRoll)
        let critical = state.options.useCriticalHits && (d20 === 20 || rollMode.criticalOnHit === true)
        if (critical) {
            const reaction = this.trySilveryBarbs(state, actor, target, roller)
            if (reaction.used) {
                d20 = Math.min(d20, reaction.reroll)
                d20Label = `${d20Label}; reroll ${reaction.reroll} keep ${d20}`
                critical = state.options.useCriticalHits && (d20 === 20 || rollMode.criticalOnHit === true)
            }
        }

        const activeAttackBonus = this.rollActiveAttackBonus(state, actor, roller)
        const attackTotal = d20 + attackBonus + activeAttackBonus.total
        let hit = critical || (d20 !== 1 && attackTotal >= getArmorClass(target))
        if (hit && !critical && this.tryShieldReaction(state, target, attackTotal)) hit = attackTotal >= getArmorClass(target)
        const rollModeLabel = rollMode.reasons?.length
            ? `; ${describeRollModeLabel(rollMode)}: ${rollMode.reasons.join(", ")}`
            : ""
        const attackBonusLabel = describeAttackBonus(baseAttackBonus, powerAttackPenalty, activeAttackBonus.label)
        this.log(state, `[attack] ${actor.name} -> ${target.name} (${attackPart.name ?? action.name}): d20 ${d20Label} ${attackBonusLabel} = ${attackTotal} vs AC ${getArmorClass(target)} => ${critical ? "crit" : hit ? "hit" : "miss"}${rollModeLabel}`)

        if (!hit) {
            this.log(state, `${actor.name} промахивается по ${target.name} (${attackPart.name ?? action.name})`)
            return
        }

        const riderParts = this.collectOnHitRiders(state, actor, target, action, attackPart, { critical })
        const powerAttackParts = powerAttack ? [{ formula: String(powerAttack.damageBonus), type: powerAttack.damageType }] : []
        const extraParts = [...riderParts, ...effectParts, ...powerAttackParts]
        const damageSource = extraParts.length
            ? mergeDamageSourceWithRiders(attackPart, action, extraParts)
            : attackPart
        const rolledParts = this.rollDamageParts(roller, damageSource, action, { critical })
        this.logDamageRoll(state, actor, { ...action, name: attackPart.name || action.name }, rolledParts, [target], { critical })
        const damage = this.finalizeRolledTypedDamage(state, target, rolledParts).total
        this.applyDamage(state, actor, target, {
            ...action,
            name: attackPart.name || action.name,
            damageType: damageSource.damageType ?? attackPart.damageType ?? action.damageType
        }, damage, roundStats, { adjusted: true, roller })
        this.applyCondition(state, actor, target, action)
    }

    applyCondition(state, actor, target, action) {
        const payload = action?.conditionPayload
        if (!payload?.supported) return false
        if (target.conditionImmunities.includes(payload.id)) {
            this.log(state, `[condition] ${target.name} is immune to ${payload.id}`)
            return false
        }
        const condition = {
            ...cloneConditionPayload(payload),
            sourceCombatantId: actor.id,
            sourceActionId: action.id
        }
        target.conditions = [
            ...target.conditions.filter(entry => !(entry.id === condition.id && entry.sourceCombatantId === condition.sourceCombatantId)),
            condition
        ]
        syncExhaustionState(target)
        this.log(state, `[condition] ${actor.name} applies ${condition.id} to ${target.name}`)
        return true
    }

    collectOnHitRiders(state, actor, target, action, attackPart, { critical = false } = {}) {
        if (!Array.isArray(actor.riders) || !actor.riders.length) return []

        const parts = []
        for (const rider of actor.riders) {
            if (!canUseRiderThisTurn(actor, rider)) continue
            if (rider.trigger === "damage-hit" || rider.kind === "radiant-soul") {
                if (!isDamageDealingAction(action)) continue
                markRiderUsed(actor, rider)
                actor.actionUses[rider.name] = (actor.actionUses[rider.name] ?? 0) + 1
                parts.push({ formula: rider.damageFormula || "1", type: rider.damageType || "radiant" })
                this.log(state, `${actor.name} uses ${rider.name} as a hit effect`)
                continue
            }
            if (rider.trigger !== "weapon-hit") continue
            if (rider.kind !== "divine-smite") continue
            if (!shouldUseDivineSmite(actor, target, attackPart, { critical })) continue
            if (!isWeaponAttackAction(action, attackPart)) continue

            const slotLevel = consumeSpellSlot(actor, rider.spellLevel)
            if (!slotLevel) continue

            markRiderUsed(actor, rider)
            actor.actionUses[rider.name] = (actor.actionUses[rider.name] ?? 0) + 1
            recordResourceUse(actor, `Ячейка ${slotLevel} ур.`)
            parts.push({
                formula: divineSmiteDamageFormula(slotLevel, rider),
                type: rider.damageType || "radiant"
            })
            this.log(state, `${actor.name} усиливает попадание: ${rider.name} (ячейка ${slotLevel} ур.)`)
        }

        return parts
    }

    rollOnHitRiderDamage(state, actor, target, action, roller, { critical = false } = {}) {
        const riderParts = this.collectOnHitRiders(state, actor, target, action, action, { critical })
        if (!riderParts.length) return { total: 0, adjustedParts: [] }

        const source = {
            name: `${action.name}: hit effects`,
            damageFormula: joinDamagePartFormulas(riderParts),
            damageType: damagePartsTypeLabel(riderParts),
            damageParts: riderParts
        }
        const rolledParts = this.rollDamageParts(roller, source, action, { critical })
        this.logDamageRoll(state, actor, source, rolledParts, [target], { critical })
        return this.finalizeRolledTypedDamage(state, target, rolledParts)
    }

    collectActiveDamageParts(actor, action, attackPart, target = null) {
        const parts = []
        for (const effect of normalizeActiveEffects(actor.activeEffects)) {
            if (effect.kind === "rage" && isRageEligibleAttack(action, attackPart)) {
                const formula = effect.damageParts?.length
                    ? ""
                    : String(toNumber(effect.damageBonus, 0))
                if (formula && formula !== "0") {
                    parts.push({ formula, type: rageDamageType(action, attackPart) })
                }
                for (const part of effect.damageParts ?? []) parts.push({ ...part })
            }
            if (effect.weaponDamageParts?.length && isWeaponAttackAction(action, attackPart) && isEffectTargetMatched(effect, target)) {
                for (const part of effect.weaponDamageParts) parts.push({ ...part })
            }
            if (effect.attackDamageParts?.length && isEffectTargetMatched(effect, target)) {
                for (const part of effect.attackDamageParts) parts.push({ ...part })
            }
        }
        return parts
    }

    activateRecklessAttack(state, actor, action, attackPart) {
        if (state.options.useAdvantage === false) return false
        const passive = normalizePassiveEffects(actor.passiveEffects).find(effect => effect.kind === "reckless-attack")
        if (!passive) return false
        if (hasActiveEffect(actor, "reckless-attack")) return true
        if (!isRecklessEligibleAttack(action, attackPart)) return false

        const label = passive.name || passive.label || "Reckless Attack"
        actor.activeEffects ??= []
        actor.activeEffects.push({
            kind: "reckless-attack",
            label,
            sourceName: passive.sourceName || label,
            tags: ["advantage", "reckless-attack"]
        })
        actor.actionUses[label] = (actor.actionUses[label] ?? 0) + 1
        refreshAbilityGroups(actor)
        this.log(state, `[advantage] ${actor.name} uses ${label}`)
        return true
    }

    resolveSaveDamage(state, actor, target, action, roller, roundStats, rolledParts = null) {
        const saveBonus = toNumber(target.saveBonuses[action.saveAbility], toNumber(target.abilityMods[action.saveAbility], 0))
        const saveMode = getSaveRollMode(target, action.saveAbility, state.options)
        const d20 = roller.d20(saveMode)
        const activeBonus = this.rollActiveSaveBonus(state, target, action.saveAbility, roller)
        const saveRoll = d20 + saveBonus + activeBonus.total
        const failed = saveMode.autoFail === true || saveRoll < action.saveDC
        const multiplier = failed ? 1 : 0.5
        const damageResult = failed || action.tags.includes("saveHalf")
            ? this.finalizeRolledTypedDamage(state, target, rolledParts ?? this.rollDamageParts(roller, action, action), { multiplier })
            : { total: 0, adjustedParts: [] }
        const riderResult = damageResult.total > 0
            ? this.rollOnHitRiderDamage(state, actor, target, action, roller)
            : { total: 0 }
        const damage = damageResult.total + riderResult.total
        this.log(state, `[save] ${target.name} vs ${action.name}: ${action.saveAbility} d20 ${d20} + ${saveBonus}${activeBonus.label} = ${saveRoll} vs DC ${action.saveDC} => ${failed ? "fail" : "success"}${damage > 0 ? `; x${multiplier}; damage ${describeAdjustedDamage(damageResult.adjustedParts)} = ${damage}` : ""}`)
        const conditionApplied = failed ? this.applyCondition(state, actor, target, action) : false

        if (damage <= 0 && conditionApplied) {
            this.log(state, `${target.name} suffers ${action.conditionPayload.id} from ${action.name}`)
            return
        }

        if (damage <= 0) {
            this.log(state, `${target.name} избегает эффекта ${action.name}`)
            return
        }

        this.applyDamage(state, actor, target, action, damage, roundStats, { adjusted: true, roller })
    }

    rollTypedDamage(state, roller, source, fallback, target, { critical = false, multiplier = 1 } = {}) {
        return this.finalizeRolledTypedDamage(state, target, this.rollDamageParts(roller, source, fallback, { critical }), { multiplier }).total
    }

    rollDamageParts(roller, source, fallback, { critical = false } = {}) {
        const conditionOnly = Boolean(source?.conditionPayload || fallback?.conditionPayload)
        const parts = normalizeDamageParts(source?.damageParts, {
            formula: source?.damageFormula || fallback?.damageFormula || (conditionOnly ? "" : "1d6"),
            type: source?.damageType ?? fallback?.damageType ?? ""
        })

        return parts.map(part => ({
            type: part.type,
            formula: part.formula,
            amount: Math.floor(roller.roll(part.formula, { critical }))
        }))
    }

    finalizeRolledTypedDamage(state, target, rolledParts, { multiplier = 1 } = {}) {
        const scaledParts = (rolledParts ?? []).map(part => ({
            ...part,
            amount: Math.floor(toNumber(part.amount, 0) * multiplier)
        }))

        this.tryAbsorbElements(state, target, scaledParts)

        const adjustedParts = scaledParts.map(part => ({
            ...part,
            adjusted: state.options.useResistances === false ? part.amount : adjustDamageForTraits(part.amount, part.type, target)
        }))
        return {
            total: sum(adjustedParts.map(part => part.adjusted)),
            adjustedParts
        }
    }

    logDamageRoll(state, actor, action, rolledParts, targets = [], { critical = false } = {}) {
        this.log(state, `[damage-roll] ${actor.name} ${action.name}: ${describeRolledDamage(rolledParts)}${critical ? " (crit)" : ""}${targets.length ? `; targets ${targets.map(target => target.name).join(", ")}` : ""}`)
    }

    tryShieldReaction(state, target, attackTotal) {
        if (attackTotal >= getArmorClass(target) + 5) return false
        const reaction = this.findReactionAction([target], "shield")
        if (!reaction) return false
        const { action } = reaction

        target.tempACBonus = Math.max(target.tempACBonus ?? 0, action.reaction?.acBonus ?? 5)
        this.consumeReaction(target, action)
        this.log(state, `${target.name} использует ${action.name} (+${action.reaction?.acBonus ?? 5} AC)`)
        return true
    }

    trySilveryBarbs(state, attacker, target, roller) {
        const defenders = this.aliveTeam(state, target.team)
        const userAction = this.findReactionAction(defenders, "silvery-barbs")
        if (!userAction) return { used: false, reroll: 20 }

        this.consumeReaction(userAction.actor, userAction.action)
        const reroll = roller.d20()
        this.log(state, `${userAction.actor.name} использует ${userAction.action.name}: ${attacker.name} перебрасывает крит (${reroll})`)
        return { used: true, reroll }
    }

    tryAbsorbElements(state, target, rolledParts) {
        const reaction = this.findReactionAction([target], "absorb-elements")
        if (!reaction) return false
        const { action } = reaction

        const allowed = normalizeStrings(action.reaction?.damageTypes ?? ["acid", "cold", "fire", "lightning", "thunder"])
        const candidate = rolledParts
            .filter(part => part.amount > 0 && allowed.includes(part.type))
            .filter(part => !hasTrait(target.immunities, part.type) && !hasTrait(target.resistances, part.type) && !hasTrait(target.temporaryResistances, part.type) && !hasTrait(activeEffectResistances(target), part.type))
            .sort((left, right) => right.amount - left.amount)[0]
        if (!candidate) return false

        target.temporaryResistances = uniqueStrings([...(target.temporaryResistances ?? []), candidate.type])
        this.consumeReaction(target, action)
        this.log(state, `${target.name} использует ${action.name}: сопротивление ${candidate.type}`)
        return true
    }

    findReactionAction(actors, kind) {
        for (const actor of actors) {
            if (!actor?.reactionAvailable) continue
            const action = actor.actions
                .filter(entry => entry.actionSlot === "reaction" && entry.reaction?.kind === kind)
                .filter(entry => this.isActionAvailable(entry, { ...this.options, useRecharge: this.options.useRecharge }, actor))
                .sort((left, right) => (left.spellLevel || 0) - (right.spellLevel || 0))[0]
            if (action) return { actor, action }
        }

        return null
    }

    consumeReaction(actor, action) {
        actor.reactionAvailable = false
        this.consumeAction(actor, action)
    }

    applyDamage(state, actor, target, action, damage, roundStats, { adjusted = false, roller = null } = {}) {
        const adjustedDamage = !adjusted && state.options.useResistances
            ? adjustDamageForTraits(damage, action.damageType, target)
            : damage
        const applied = Math.max(0, adjustedDamage)
        const hpBeforeDamage = target.currentHP
        const wasAtZero = hpBeforeDamage <= 0 && !target.dead
        const tempBeforeDamage = target.tempHP
        const tempAbsorbed = Math.min(target.tempHP, applied)
        target.tempHP = Math.max(0, target.tempHP - tempAbsorbed)
        const hpDamage = Math.max(0, applied - tempAbsorbed)

        target.currentHP -= hpDamage
        if (wasAtZero) target.currentHP = 0
        target.damageTaken += applied
        actor.damageDealt += applied
        if (applied > 0) actor.dealtDamageThisRound = true
        roundStats[actor.team === "party" ? "partyDamage" : "enemyDamage"] += applied

        this.log(state, `${actor.name} наносит ${target.name} ${applied} урона (${action.name}); ${formatHpState(target)}`)

        if (tempAbsorbed > 0) this.log(state, `[temp-hp] ${target.name}: ${tempAbsorbed} absorbed; temp HP ${tempBeforeDamage} -> ${target.tempHP}`)

        if (applied > 0) this.tryRageOnDamageReaction(state, target)
        if (applied > 0) this.rollConcentration(state, target, applied, roller)

        if (wasAtZero && applied > 0 && state.options.useDeathSaves && target.team === "party") {
            target.lifeState = "unstable"
            target.deathFailures = Math.min(3, target.deathFailures + 1)
            if (target.deathFailures >= 3) {
                target.dead = true
                target.lifeState = "dead"
                clearTransientConditionsOnDeath(target)
                actor.kills += 1
            }
            this.log(state, `[death-save] ${target.name}: damage at 0 HP; failures ${target.deathFailures}/3${target.dead ? "; dead" : ""}`)
            return
        }

        if (target.currentHP <= 0 && !target.dead) {
            target.conditions = [
                ...target.conditions.filter(condition => condition.id !== "unconscious"),
                { id: "unconscious", level: 1, sourceCombatantId: "", sourceActionId: "", remainingRounds: 0, endSave: null, supported: true }
            ]
        }

        if (target.currentHP <= 0 && this.tryRelentlessRage(state, target, applied, hpBeforeDamage, roller)) {
            return
        }

        if (target.currentHP <= 0 && !target.fellToZero) {
            target.fellToZero = true
            target.firstDropRound = state.round
            if (target.concentration) this.endConcentration(state, target, { reason: "incapacitated" })
            removeActiveEffectsOnIncapacitated(target)
            target.lifeState = target.team === "enemy" ? "dead" : "unstable"
            if (target.team === "party") target.currentHP = 0
            if (target.team === "party" && !state.firstPartyDropRound) {
                state.firstPartyDropRound = state.round
                roundStats.firstPartyDrop = true
            }
        }

        if (target.currentHP <= 0 && target.team === "enemy") {
            target.dead = true
            target.lifeState = "dead"
            clearTransientConditionsOnDeath(target)
            actor.kills += 1
        }
    }

    tryRageOnDamageReaction(state, target) {
        if (!target || target.dead || hasActiveEffect(target, "rage")) return false
        const reaction = this.findReactionAction([target], "rage-on-damage")
        if (!reaction) return false

        const { action } = reaction
        const effect = normalizeActiveEffect({
            ...(action.effect ?? {}),
            label: action.effect?.label || action.name,
            sourceName: action.sourceName || action.name
        })
        if (effect.kind !== "rage") return false

        target.activeEffects ??= []
        target.activeEffects = [
            ...target.activeEffects.filter(entry => entry.kind !== "rage"),
            effect
        ]
        this.consumeReaction(target, action)
        refreshAbilityGroups(target)
        this.log(state, `[rage-reaction] ${target.name} uses ${action.name}`)
        return true
    }

    rollConcentration(state, target, damage, roller) {
        if (!roller || !target?.concentration?.id || target.dead) return false
        const dc = Math.max(10, Math.floor(damage / 2))
        const saveAbility = "con"
        const baseBonus = toNumber(target.saveBonuses?.[saveAbility], toNumber(target.abilityMods?.[saveAbility], 0))
        const d20 = roller.d20(getSaveRollMode(target, saveAbility, state.options))
        const activeBonus = this.rollActiveSaveBonus(state, target, saveAbility, roller)
        const total = d20 + baseBonus + activeBonus.total
        const success = total >= dc
        this.log(state, `[concentration] ${target.name}: con d20 ${d20} + ${baseBonus}${activeBonus.label} = ${total} vs DC ${dc} => ${success ? "success" : "fail"}`)
        if (!success) this.endConcentration(state, target, { reason: "failed save" })
        return success
    }

    rollActiveAttackBonus(state, actor, roller) {
        return rollActiveFormulaBonus(
            normalizeActiveEffects(actor.activeEffects)
                .map(effect => effect.attackBonusFormula)
                .filter(Boolean),
            roller
        )
    }

    rollActiveSaveBonus(state, actor, ability, roller) {
        const activeBonus = rollActiveFormulaBonus(
            normalizeActiveEffects(actor.activeEffects)
                .filter(effect => !effect.saveAbilities.length || effect.saveAbilities.includes(ability))
                .map(effect => effect.saveBonusFormula)
                .filter(Boolean),
            roller
        )
        const auraBonus = this.rollPassiveSaveAuraBonus(state, actor, ability, roller)
        return {
            total: activeBonus.total + auraBonus.total,
            label: `${activeBonus.label}${auraBonus.label}`
        }
    }

    rollPassiveSaveAuraBonus(state, actor, ability, roller) {
        const bonuses = []
        for (const provider of state?.combatants ?? []) {
            if (provider.team !== actor.team) continue
            if (provider.dead || provider.currentHP <= 0) continue
            for (const effect of normalizePassiveEffects(provider.passiveEffects)) {
                if (!effect.saveBonusFormula) continue
                if (effect.saveAbilities.length && !effect.saveAbilities.includes(ability)) continue
                if (!isCombatantInEffectArea(provider, actor, effect)) continue
                bonuses.push({
                    kind: effect.kind,
                    formula: effect.saveBonusFormula,
                    source: effect.label || effect.name || effect.kind,
                    amount: Math.floor(roller.roll(effect.saveBonusFormula))
                })
            }
        }

        const auraOfProtection = bonuses
            .filter(entry => entry.kind === "aura-of-protection")
            .sort((left, right) => right.amount - left.amount)[0]
        const selected = [
            ...bonuses.filter(entry => entry.kind !== "aura-of-protection"),
            auraOfProtection
        ].filter(Boolean)

        return {
            total: sum(selected.map(entry => entry.amount)),
            label: selected.length
                ? ` + ${selected.map(entry => `${entry.amount} [${entry.formula}]`).join(" + ")}`
                : ""
        }
    }

    endConcentration(state, caster, { reason = "" } = {}) {
        const concentrationId = caster?.concentration?.id
        if (!concentrationId) return false
        let removed = false

        for (const combatant of state.combatants) {
            const effects = normalizeActiveEffects(combatant.activeEffects)
            const remaining = []
            for (const effect of effects) {
                if (effect.concentrationId !== concentrationId) {
                    remaining.push(effect)
                    continue
                }
                removed = true
                if (effect.skipTurnOnEnd && combatant.currentHP > 0 && !combatant.dead) {
                    remaining.push(normalizeActiveEffect({
                        kind: "skip-turn",
                        label: `${effect.label || effect.sourceName || "Haste"} ended`,
                        remainingRounds: 1,
                        durationRounds: 1
                    }))
                }
            }
            combatant.activeEffects = remaining
            refreshAbilityGroups(combatant)
        }

        if (removed) this.log(state, `[concentration] ${caster.name} loses ${caster.concentration.actionName || caster.concentration.label || "concentration"}${reason ? ` (${reason})` : ""}`)
        caster.concentration = null
        return removed
    }

    tryRelentlessRage(state, target, appliedDamage, hpBeforeDamage, roller) {
        if (!roller || target.team !== "party") return false
        if (!hasActiveEffect(target, "rage")) return false
        const passive = normalizePassiveEffects(target.passiveEffects).find(effect => effect.kind === "relentless-rage")
        if (!passive) return false
        if (appliedDamage >= hpBeforeDamage + target.maxHP) return false

        const dc = clampInteger(target.relentlessRageDC ?? passive.dc ?? 10, 10, 100, 10)
        const saveAbility = passive.saveAbility || "con"
        const saveBonus = toNumber(target.saveBonuses?.[saveAbility], toNumber(target.abilityMods?.[saveAbility], 0))
        const d20 = roller.d20()
        const total = d20 + saveBonus
        const success = total >= dc
        const label = passive.name || passive.label || "Relentless Rage"
        target.relentlessRageDC = dc + 5
        target.actionUses[label] = (target.actionUses[label] ?? 0) + 1
        this.log(state, `[relentless-rage] ${target.name}: ${saveAbility} d20 ${d20} + ${saveBonus} = ${total} vs DC ${dc} => ${success ? "success" : "fail"}`)

        if (!success) return false

        const barbarianLevel = passive.barbarianLevel || target.level || 1
        target.currentHP = Math.min(target.maxHP, Math.max(1, barbarianLevel * 2))
        activateCombatant(target)
        target.conditions = target.conditions.filter(condition => condition.id !== "unconscious")
        refreshAbilityGroups(target)
        return true
    }

    consumeAction(actor, action) {
        actor.actionUses[action.name] = (actor.actionUses[action.name] ?? 0) + 1
        if ((action?.actionSlot || "action") === "action") spendTurnAction(actor)
        let consumedSpellSlot = 0
        if (action.consumesSpellSlot) consumedSpellSlot = consumeSpellSlotForAction(actor, action)
        if (consumedSpellSlot) recordResourceUse(actor, `Ячейка ${consumedSpellSlot} ур.`)
        else if (action.consumesResource) recordResourceUse(actor, action.resourceLabel || action.sourceName || action.name || "Ресурс")
        recordTurnSpellCast(actor, action)
        if (action.uses > 0 && !isRechargeAction(action)) action.usesRemaining = Math.max(0, action.usesRemaining - 1)
        if (action.recharge > 0) action.rechargeCharged = false
        return consumedSpellSlot
    }

    expireActiveEffects(combatant, state = null, roller = null) {
        if (Array.isArray(combatant.conditions)) {
            const retained = []
            for (const condition of combatant.conditions) {
                let remove = false
                if (condition.endSave && roller) {
                    const bonus = toNumber(combatant.saveBonuses?.[condition.endSave.ability], toNumber(combatant.abilityMods?.[condition.endSave.ability], 0))
                    const roll = roller.d20(getSaveRollMode(combatant, condition.endSave.ability, state?.options ?? {}))
                    remove = roll + bonus >= condition.endSave.dc
                    this.log(state, `[condition-save] ${combatant.name} ${condition.id}: ${roll} + ${bonus} vs DC ${condition.endSave.dc} => ${remove ? "removed" : "remains"}`)
                }
                const next = condition.durationRounds > 0
                    ? { ...condition, remainingRounds: Math.max(0, condition.remainingRounds - 1) }
                    : condition
                if (next.durationRounds > 0 && next.remainingRounds <= 0) remove = true
                if (!remove) retained.push(next)
                else this.log(state, `[condition] ${combatant.name} loses ${condition.id}`)
            }
            combatant.conditions = retained
            syncExhaustionState(combatant)
        }
        if (!Array.isArray(combatant.activeEffects) || !combatant.activeEffects.length) return
        const decremented = combatant.activeEffects
            .map(effect => {
                if (!effect.remainingRounds) return effect
                return { ...effect, remainingRounds: Math.max(0, effect.remainingRounds - 1) }
            })
        const expiredConcentrations = [...new Set(decremented
            .filter(effect => effect.durationRounds && effect.remainingRounds <= 0 && effect.concentrationId)
            .map(effect => effect.concentrationId))]

        combatant.activeEffects = decremented
        if (state && expiredConcentrations.length) {
            for (const concentrationId of expiredConcentrations) {
                const caster = state.combatants.find(entry => entry.concentration?.id === concentrationId || entry.id === decremented.find(effect => effect.concentrationId === concentrationId)?.concentrationOwnerId)
                if (caster?.concentration?.id === concentrationId) this.endConcentration(state, caster, { reason: "expired" })
            }
        }

        combatant.activeEffects = normalizeActiveEffects(combatant.activeEffects)
            .filter(effect => !effect.durationRounds || effect.remainingRounds > 0)
        refreshAbilityGroups(combatant)
    }

    rollRecharges(combatant, roller, options, state = null) {
        if (!options.useRecharge) return

        for (const action of combatant.actions) {
            if (action.recharge > 0 && action.rechargeCharged === false) {
                const roll = roller.die(6)
                const ready = roll >= action.recharge
                this.log(state, `[recharge] ${combatant.name} ${action.name}: d6 ${roll} vs ${action.recharge} => ${ready ? "ready" : "not ready"}`)
                if (ready) action.rechargeCharged = true
            }
        }
    }

    rollDeathSave(state, combatant, roller) {
        if (combatant.lifeState !== "unstable" || combatant.dead) return
        const roll = roller.d20()
        if (roll === 20) {
            combatant.currentHP = 1
            activateCombatant(combatant)
            combatant.conditions = combatant.conditions.filter(condition => condition.id !== "unconscious")
            this.log(state, `[death-save] ${combatant.name}: d20 20 => nat20, returns to 1 HP`)
            return
        }

        if (roll === 1) combatant.deathFailures += 2
        else if (roll >= 10) combatant.deathSuccesses += 1
        else combatant.deathFailures += 1

        if (combatant.deathFailures >= 3) {
            combatant.deathFailures = 3
            combatant.dead = true
            combatant.lifeState = "dead"
            clearTransientConditionsOnDeath(combatant)
        } else if (combatant.deathSuccesses >= 3) {
            combatant.lifeState = "stable"
            combatant.deathSuccesses = 0
            combatant.deathFailures = 0
        }
        this.log(state, `[death-save] ${combatant.name}: d20 ${roll} => ${roll >= 10 ? "success" : "failure"}; successes ${combatant.deathSuccesses}/3; failures ${combatant.deathFailures}/3${combatant.lifeState === "stable" ? "; stable" : combatant.dead ? "; dead" : ""}`)
    }

    chooseTargets(state, actor, action, { ignoreRange = false, suppressReasoning = false } = {}) {
        state.conditionDecisionReasons = new Map()
        const enemies = action.isAoE
            ? state.combatants.filter(combatant => combatant.team === opposingTeam(actor.team) && !combatant.dead && (combatant.currentHP > 0 || ["unstable", "stable"].includes(combatant.lifeState)))
            : this.aliveTeam(state, opposingTeam(actor.team))
        if (!enemies.length) return []

        if (isSleepAction(action)) {
            const sleepTargets = [...(ignoreRange ? enemies : enemies.filter(enemy => isWithinFeet(actor, enemy, getActionRangeFeet(action))))]
                .sort((left, right) => left.currentHP - right.currentHP)
                .slice(0, Math.min(action.targetCount || 20, enemies.length))
            if (!suppressReasoning) this.logTargetCandidateReasoning(state, actor, action, sleepTargets.map((candidate, index) => ({
                candidate,
                baseScore: candidate.currentHP,
                adjustedScore: candidate.currentHP,
                index
            })))
            return sleepTargets
        }

        const targetCount = Math.min(action.targetCount, enemies.length)

        const legalEnemies = enemies.filter(enemy => canTargetUnderConditions(actor, enemy))
        const candidates = ignoreRange ? legalEnemies : legalEnemies.filter(enemy => isWithinFeet(actor, enemy, getActionRangeFeet(action)))
        if (!candidates.length) return []

        if (action.isAoE && hasAreaTemplate(action) && actor?.position) {
            const areaMembers = state.combatants.filter(combatant => !combatant.dead && combatant.position)
            const placement = isSourceAreaTemplate(action)
                ? chooseSourceAreaTemplatePlacement(actor, action, candidates, state, areaMembers)
                : chooseAreaTemplatePlacement(actor, action, candidates, state, areaMembers)
            if (placement?.targets?.length) {
                this.logTemplatePlacement(state, actor, action, placement)
                return placement.targets.filter(target => canTargetUnderConditions(actor, target))
            }
        }

        if (usesPrimitiveTactics(state.options, actor) && targetCount === 1) {
            const target = choosePrimitiveTarget(candidates)
            this.logReasoning(state, `${actor.name} tactical target: ${target.name} (tank/basic priority)`)
            return [target]
        }

        const ranked = rankWeightedCandidates(candidates, target => scoreTargetChoice(action, state.round, target, state.options, actor, state), {
            rng: getDecisionRng(state),
            options: state.options,
            variance: getTargetVarianceFor(state.options, actor)
        })
        if (!suppressReasoning) this.logTargetCandidateReasoning(state, actor, action, ranked)
        if (ranked[0]?.changed) {
            this.log(state, `[target-choice] ${actor.name} targets ${ranked[0].candidate.name}: base ${formatScore(ranked[0].baseScore)}, weighted ${formatScore(ranked[0].adjustedScore)} over ${ranked[0].bestBaseName}`)
        }
        const conditionReason = state.conditionDecisionReasons?.get(ranked[0]?.candidate?.id)
        if (conditionReason) this.logReasoning(state, `${actor.name} prioritizes ${ranked[0].candidate.name}: ${conditionReason}`)

        return ranked.map(entry => entry.candidate).slice(0, targetCount)
    }

    logTargetCandidateReasoning(state, actor, action, ranked = []) {
        if (!state?.options?.showDecisionReasons) return
        const rows = ranked
            .slice(0, 5)
            .map(entry => {
                const weighted = Math.abs(toNumber(entry.adjustedScore, 0) - toNumber(entry.baseScore, 0)) > 0.001
                    ? ` weighted ${formatScore(entry.adjustedScore)}`
                    : ""
                return `${entry.candidate.name} score ${formatScore(entry.baseScore)}${weighted}`
            })
        this.logReasoning(state, `${actor.name} target candidates for ${action?.name ?? "action"}: ${rows.length ? rows.join(" | ") : "none"}`)
    }

    logTemplatePlacement(state, actor, action, placement) {
        if (!state?.options?.showDebugRun) return
        const shape = getAreaShape(action)
        const size = getActionAreaSizeFeet(action)
        const origin = placement.origin ?? placement.center
        const originLabel = origin ? ` from (${formatCoord(origin.x)}, ${formatCoord(origin.y)})` : ""
        const centerLabel = placement.center && !placement.origin ? ` at (${formatCoord(placement.center.x)}, ${formatCoord(placement.center.y)})` : ""
        const friendlyTargets = placement.targets.filter(target => target.team === actor.team)
        const friendlyLabel = friendlyTargets.length ? `; friendly fire: ${friendlyTargets.map(target => target.name).join(", ")}` : ""
        this.log(state, `[template] ${actor.name} places ${action.name} (${shape} ${formatCoord(size)} ft)${originLabel}${centerLabel}; covering ${placement.targets.map(target => target.name).join(", ")}${friendlyLabel}`)
    }

    aliveTeam(state, team) {
        return state.combatants.filter(combatant => combatant.team === team && combatant.currentHP > 0 && !combatant.dead)
    }

    getWinner(state) {
        const partyAlive = this.aliveTeam(state, "party").length
        const enemiesAlive = this.aliveTeam(state, "enemy").length
        const partyUnstable = state.combatants.some(combatant => combatant.team === "party" && !combatant.dead && combatant.lifeState === "unstable")

        if (partyAlive && !enemiesAlive) return "party"
        if (!enemiesAlive && state.combatants.some(combatant => combatant.team === "party" && !combatant.dead)) return "party"
        if (!partyAlive && enemiesAlive && state.options.useDeathSaves && partyUnstable) return null
        if (!partyAlive && enemiesAlive) return "enemy"
        if (!partyAlive && !enemiesAlive) return "timeout"
        return null
    }

    getWinnerReason(state, winner = this.getWinner(state)) {
        if (winner === "party") return "enemiesEliminated"
        if (winner === "enemy") {
            const party = state.combatants.filter(combatant => combatant.team === "party")
            return party.length > 0 && party.every(combatant => combatant.dead || combatant.lifeState === "dead")
                ? "partyEliminated"
                : "partyIncapacitated"
        }
        return "timeout"
    }

    log(state, text) {
        if (state?.options?.showDebugRun) state.log.push(`Раунд ${state.round}: ${text}`)
    }

    logReasoning(state, text) {
        if (state?.options?.showDebugRun && state?.options?.showDecisionReasons) this.log(state, `[reasoning] ${text}`)
    }

    logSetup(state, text) {
        if (state?.options?.showDebugRun) state.log.push(text)
    }
}

class SimulationProgressController {
    constructor({ simulator, iterations = 100, chunkSize = 20, onProgress = null, onComplete = null } = {}) {
        this.simulator = simulator
        this.iterations = clampInteger(iterations, 1, 100000, 100)
        this.chunkSize = clampInteger(chunkSize, 1, 1000, 20)
        this.onProgress = onProgress
        this.onComplete = onComplete
        this.cancelled = false
        this.results = []
    }

    cancel() {
        this.cancelled = true
    }

    async start() {
        while (this.results.length < this.iterations && !this.cancelled) {
            const chunkEnd = Math.min(this.iterations, this.results.length + this.chunkSize)
            for (let index = this.results.length; index < chunkEnd; index += 1) {
                this.results.push(this.simulator.runOnce(index))
            }

            const summary = this.simulator.aggregateResults(this.results, this.iterations)
            if (this.onProgress) this.onProgress({
                completed: this.results.length,
                total: this.iterations,
                percent: percentage(this.results.length, this.iterations),
                cancelled: this.cancelled,
                summary
            })

            await waitForNextTick()
        }

        const summary = this.simulator.aggregateResults(this.results, this.iterations)
        if (this.onComplete) this.onComplete({
            completed: this.results.length,
            total: this.iterations,
            percent: percentage(this.results.length, this.iterations),
            cancelled: this.cancelled,
            summary
        })
        return summary
    }
}

function normalizeActions(actions) {
    const rows = Array.isArray(actions) ? actions : []
    return rows.map(action => action instanceof CombatActionModel ? action : new CombatActionModel(action))
}

function normalizeLifeState(value, currentHP = 0, dead = false) {
    if (dead || value === "dead") return "dead"
    if (currentHP > 0) return "active"
    if (value === "stable") return "stable"
    return "unstable"
}

function activateCombatant(combatant) {
    if (!combatant) return
    combatant.dead = false
    combatant.lifeState = "active"
    combatant.deathSuccesses = 0
    combatant.deathFailures = 0
}

function hasDeclaredDamagePayload(data = {}) {
    if (cleanFormula(data?.damageFormula ?? "")) return true
    if (Array.isArray(data?.damageParts) && data.damageParts.some(part => cleanFormula(part?.formula ?? part?.damageFormula ?? part))) return true
    if (Array.isArray(data?.attacks) && data.attacks.some(attack => hasDeclaredDamagePayload(attack))) return true
    if (Array.isArray(data?.components) && data.components.some(component => hasDeclaredDamagePayload(component))) return true
    return false
}

function deriveActionSupportStatus(action, { hasDeclaredDamage = false } = {}) {
    const type = String(action?.type ?? "").toLowerCase()
    const tags = new Set((action?.tags ?? []).map(tag => String(tag).toLowerCase()))
    if (tags.has("unsupported") || type === "utility" || type === "control") return "unsupported"
    if (action?.conditionPayload?.supported === false) return "unsupported"
    if (action?.condition && !action?.conditionPayload && !hasDeclaredDamage && !action?.effect?.kind) return "unsupported"
    if (action?.components?.some(component => component.executable !== true)) return "unsupported"

    if (type === "attack") return hasDeclaredDamage && action?.attacks?.length ? "supported" : "unsupported"
    if (type === "save" || type === "damage") return hasDeclaredDamage || action?.conditionPayload?.supported === true ? "supported" : "unsupported"
    if (type === "heal") return action?.healingFormula ? "supported" : "unsupported"
    if (type === "effect") {
        if (!action?.effect?.kind) return "unsupported"
        return action.effect.kind === "haste" ? "approximated" : "supported"
    }
    if (type === "reaction") {
        const kind = String(action?.reaction?.kind ?? "").toLowerCase()
        return ["shield", "absorb-elements", "silvery-barbs", "rage-on-damage"].includes(kind)
            ? "approximated"
            : "unsupported"
    }
    return "unsupported"
}

function inferActionSlotsPerTurn(data = {}, actions = [], team = "party") {
    const explicit = data.actionSlotsPerTurn ?? data.actionSlots ?? data.actionsPerTurn
    if (explicit !== undefined && explicit !== null && explicit !== "") return clampInteger(explicit, 1, 10, 1)
    return 1
}

function getActionSlotsPerTurn(actor) {
    return clampInteger(actor?.actionSlotsPerTurn, 1, 10, 1)
}

function resetTurnActions(actor) {
    if (!actor) return
    actor.actionSlotsRemaining = getActionSlotsPerTurn(actor)
    actor.turnActionSpent = false
}

function hasActionAvailable(actor) {
    if (!actor) return false
    if (Number.isFinite(actor.actionSlotsRemaining)) return actor.actionSlotsRemaining > 0
    return actor.turnActionSpent !== true
}

function spendTurnAction(actor) {
    if (!hasActionAvailable(actor)) return false
    const remaining = Number.isFinite(actor.actionSlotsRemaining)
        ? actor.actionSlotsRemaining
        : (actor.turnActionSpent ? 0 : getActionSlotsPerTurn(actor))
    actor.actionSlotsRemaining = Math.max(0, remaining - 1)
    actor.turnActionSpent = actor.actionSlotsRemaining <= 0
    return true
}

function normalizeRiders(riders) {
    const rows = Array.isArray(riders) ? riders : []
    return rows
        .map((rider, index) => ({
            id: rider?.id ?? createId("rider"),
            name: cleanFormula(rider?.name) || `Эффект ${index + 1}`,
            kind: cleanFormula(rider?.kind ?? rider?.type ?? ""),
            trigger: rider?.trigger ?? "weapon-hit",
            spellLevel: clampInteger(rider?.spellLevel ?? rider?.level, 1, 9, 1),
            damageFormula: cleanFormula(rider?.damageFormula ?? ""),
            damageType: cleanFormula(rider?.damageType ?? "radiant"),
            baseDice: cleanFormula(rider?.baseDice ?? ""),
            maxDice: clampInteger(rider?.maxDice, 1, 20, 5),
            oncePerTurn: rider?.oncePerTurn === true,
            consumesSpellSlot: rider?.consumesSpellSlot !== false,
            img: rider?.img ?? rider?.sourceImg ?? "",
            sourceImg: rider?.sourceImg ?? rider?.img ?? "",
            sourceId: rider?.sourceId ?? "",
            sourceUuid: rider?.sourceUuid ?? "",
            sourceName: rider?.sourceName ?? "",
            tags: Array.isArray(rider?.tags) ? [...rider.tags] : []
        }))
        .filter(rider => rider.kind || rider.damageFormula)
}

function cloneRiders(riders = []) {
    return riders.map(rider => ({
        ...rider,
        tags: Array.isArray(rider.tags) ? [...rider.tags] : []
    }))
}

function normalizeMovement(movement = {}, fallbackSpeed = 30) {
    const walk = Math.max(0, toNumber(movement?.walk ?? movement?.ground ?? fallbackSpeed, 30))
    const fly = Math.max(0, toNumber(movement?.fly, 0))
    return { walk, fly }
}

function normalizePosition(position = null) {
    if (!position || typeof position !== "object") return null
    const x = toNumber(position.x, NaN)
    const y = toNumber(position.y, NaN)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return quantizePosition({ x, y })
}

function normalizeSize(size = {}) {
    const width = Math.max(1, toNumber(size?.width ?? size?.value ?? size, 1))
    const height = Math.max(1, toNumber(size?.height ?? size?.value ?? size, width))
    return { width, height }
}

function clonePosition(position = null) {
    return position ? { x: position.x, y: position.y } : null
}

function quantizePosition(position = null) {
    if (!position) return null
    return {
        x: Math.round(toNumber(position.x, 0)),
        y: Math.round(toNumber(position.y, 0))
    }
}

function normalizeSpellSlots(slots = {}) {
    const normalized = {}
    if (!slots || typeof slots !== "object") return normalized

    for (const [key, value] of Object.entries(slots)) {
        const level = clampInteger(String(key).replace(/^spell/i, ""), 1, 9, 0)
        if (!level) continue
        const max = clampInteger(value?.max ?? value?.override, 0, 99, 0)
        const current = clampInteger(value?.value ?? max, 0, 99, max)
        if (max > 0 || current > 0) normalized[level] = { value: current, max: Math.max(max, current) }
    }

    return normalized
}

function cloneSpellSlots(slots = {}) {
    return Object.fromEntries(Object.entries(slots).map(([level, slot]) => [level, { ...slot }]))
}

function normalizeActiveEffects(effects = []) {
    const rows = Array.isArray(effects) ? effects : []
    return rows
        .map(effect => normalizeActiveEffect(effect))
        .filter(effect => effect.kind)
}

function normalizeActiveEffect(effect = {}) {
    const kind = cleanFormula(effect?.kind ?? effect?.type ?? "")
    const remainingRounds = clampInteger(effect?.remainingRounds ?? effect?.durationRounds, 0, 100, 0)
    const damageParts = normalizeDamageParts(effect?.damageParts, { formula: "", type: "" }).filter(part => part.formula)
    const weaponDamageParts = normalizeDamageParts(effect?.weaponDamageParts, { formula: "", type: "" }).filter(part => part.formula)
    const attackDamageParts = normalizeDamageParts(effect?.attackDamageParts, { formula: "", type: "" }).filter(part => part.formula)
    return {
        kind,
        label: cleanFormula(effect?.label ?? effect?.name ?? kind),
        sourceName: cleanFormula(effect?.sourceName ?? ""),
        sourceId: cleanFormula(effect?.sourceId ?? ""),
        sourceUuid: cleanFormula(effect?.sourceUuid ?? ""),
        casterId: cleanFormula(effect?.casterId ?? ""),
        concentrationId: cleanFormula(effect?.concentrationId ?? ""),
        concentrationOwnerId: cleanFormula(effect?.concentrationOwnerId ?? ""),
        targetId: cleanFormula(effect?.targetId ?? ""),
        targetTeam: cleanFormula(effect?.targetTeam ?? ""),
        targetMode: cleanFormula(effect?.targetMode ?? ""),
        applyToCaster: effect?.applyToCaster === true,
        concentration: effect?.concentration === true,
        durationRounds: clampInteger(effect?.durationRounds ?? remainingRounds, 0, 100, remainingRounds),
        remainingRounds,
        acBonus: toNumber(effect?.acBonus, 0),
        attackBonusFormula: cleanFormula(effect?.attackBonusFormula ?? ""),
        saveBonusFormula: cleanFormula(effect?.saveBonusFormula ?? ""),
        saveAbilities: Array.isArray(effect?.saveAbilities) ? [...effect.saveAbilities] : [],
        attackAdvantage: effect?.attackAdvantage === true,
        attackersDisadvantage: effect?.attackersDisadvantage === true,
        dexSaveAdvantage: effect?.dexSaveAdvantage === true,
        extraWeaponAttacks: clampInteger(effect?.extraWeaponAttacks, 0, 10, 0),
        hastedWeaponAttack: effect?.hastedWeaponAttack === true,
        skipTurnOnEnd: effect?.skipTurnOnEnd === true,
        upcastTargets: effect?.upcastTargets === true,
        tempHpFormula: cleanFormula(effect?.tempHpFormula ?? ""),
        endOfTurnTempHpFormula: cleanFormula(effect?.endOfTurnTempHpFormula ?? ""),
        auraRadius: toNumber(effect?.auraRadius ?? effect?.auraRadiusFeet, 0),
        areaShape: cleanFormula(effect?.areaShape ?? effect?.aoeShape ?? ""),
        areaSize: toNumber(effect?.areaSize ?? effect?.templateSize, 0),
        damageBonus: toNumber(effect?.damageBonus, 0),
        damageParts,
        weaponDamageParts,
        attackDamageParts,
        resistances: normalizeStrings(effect?.resistances),
        vulnerabilities: normalizeStrings(effect?.vulnerabilities),
        immunities: normalizeStrings(effect?.immunities),
        stackable: effect?.stackable === true,
        tags: Array.isArray(effect?.tags) ? [...effect.tags] : []
    }
}

function cloneActiveEffect(effect = {}) {
    return {
        ...effect,
        saveAbilities: [...(effect.saveAbilities ?? [])],
        damageParts: (effect.damageParts ?? []).map(part => ({ ...part })),
        weaponDamageParts: (effect.weaponDamageParts ?? []).map(part => ({ ...part })),
        attackDamageParts: (effect.attackDamageParts ?? []).map(part => ({ ...part })),
        resistances: [...(effect.resistances ?? [])],
        vulnerabilities: [...(effect.vulnerabilities ?? [])],
        immunities: [...(effect.immunities ?? [])],
        tags: [...(effect.tags ?? [])]
    }
}

function normalizePassiveEffects(effects = []) {
    const rows = Array.isArray(effects) ? effects : []
    return rows
        .map((effect, index) => ({
            id: effect?.id ?? createId("passive"),
            kind: cleanFormula(effect?.kind ?? effect?.type ?? ""),
            name: cleanFormula(effect?.name ?? effect?.label ?? effect?.sourceName ?? `Passive ${index + 1}`),
            label: cleanFormula(effect?.label ?? effect?.name ?? effect?.sourceName ?? ""),
            sourceName: cleanFormula(effect?.sourceName ?? effect?.name ?? ""),
            sourceId: effect?.sourceId ?? "",
            sourceUuid: effect?.sourceUuid ?? "",
            img: effect?.img ?? effect?.sourceImg ?? "",
            sourceImg: effect?.sourceImg ?? effect?.img ?? "",
            saveAbility: cleanFormula(effect?.saveAbility ?? ""),
            dc: clampInteger(effect?.dc, 0, 100, 0),
            auraRadius: toNumber(effect?.auraRadius ?? effect?.auraRadiusFeet, 0),
            saveBonusFormula: cleanFormula(effect?.saveBonusFormula ?? ""),
            saveAbilities: Array.isArray(effect?.saveAbilities) ? [...effect.saveAbilities] : [],
            barbarianLevel: clampInteger(effect?.barbarianLevel ?? effect?.level, 0, 20, 0),
            restoreFormula: cleanFormula(effect?.restoreFormula ?? ""),
            attackPenalty: toNumber(effect?.attackPenalty, 0),
            damageBonus: toNumber(effect?.damageBonus, 0),
            damageType: cleanFormula(effect?.damageType ?? ""),
            requiresHeavy: effect?.requiresHeavy === true,
            grantsAdvantage: effect?.grantsAdvantage === true,
            grantsAttackersAdvantage: effect?.grantsAttackersAdvantage === true,
            tags: Array.isArray(effect?.tags) ? [...effect.tags] : []
        }))
        .filter(effect => effect.kind || effect.name)
}

function buildAbilityGroups(combatant) {
    const actions = Array.isArray(combatant?.actions) ? combatant.actions : []
    return {
        actions: actions.filter(action => (action.actionSlot || "action") === "action"),
        bonusActions: actions.filter(action => action.actionSlot === "bonus"),
        reactions: actions.filter(action => action.actionSlot === "reaction"),
        passiveEffects: normalizePassiveEffects(combatant?.passiveEffects),
        activeEffects: normalizeActiveEffects(combatant?.activeEffects),
        hitEffects: normalizeRiders(combatant?.riders)
    }
}

function refreshAbilityGroups(combatant) {
    if (!combatant) return
    combatant.abilityGroups = buildAbilityGroups(combatant)
}

function getRelentlessRageInitialDC(combatant) {
    const effect = normalizePassiveEffects(combatant?.passiveEffects).find(entry => entry.kind === "relentless-rage")
    return effect?.dc || 10
}

function normalizeDamageParts(parts, fallback = {}) {
    const rows = Array.isArray(parts) && parts.length
        ? parts
        : [{ formula: fallback.formula ?? "1d6", type: fallback.type ?? "" }]

    return rows
        .map(part => ({
            formula: cleanFormula(part?.formula ?? part?.damageFormula ?? part),
            type: cleanFormula(part?.type ?? part?.damageType ?? "")
        }))
        .filter(part => part.formula)
}

function joinDamagePartFormulas(parts = []) {
    return parts.map(part => cleanFormula(part?.formula)).filter(Boolean).join(" + ")
}

function damagePartsTypeLabel(parts = []) {
    return uniqueStrings(parts.map(part => cleanFormula(part?.type))).join(", ")
}

function averageDamageParts(parts = []) {
    return sum(normalizeDamageParts(parts, { formula: "" }).map(part => averageFormula(part.formula)))
}

function attackDamageAverage(attack) {
    return averageDamageParts(attack?.damageParts?.length ? attack.damageParts : [{ formula: attack?.damageFormula, type: attack?.damageType }])
}

function getEffectiveAttacks(actor, action) {
    const base = action?.attacks?.length ? action.attacks : [action]
    if (!base.length) return []

    let attacks = [...base]
    const effects = normalizeActiveEffects(actor?.activeEffects)
    const weaponTemplate = base.find(attack => isWeaponAttackAction(action, attack))
    if (!weaponTemplate) return attacks

    const requiredWeaponAttacks = Math.max(0, ...effects.map(effect => effect.extraWeaponAttacks || 0))
    while (attacks.length < requiredWeaponAttacks) attacks.push({ ...weaponTemplate })

    const hastedAttacks = sum(effects.map(effect => effect.hastedWeaponAttack ? 1 : 0))
    for (let index = 0; index < hastedAttacks; index += 1) {
        attacks.push({ ...weaponTemplate, name: `${weaponTemplate.name || action.name} (Haste)` })
    }

    return attacks
}

function mergeDamageSourceWithRiders(source, fallback, riderParts) {
    const baseParts = normalizeDamageParts(source?.damageParts, {
        formula: source?.damageFormula || fallback?.damageFormula || "1d6",
        type: source?.damageType ?? fallback?.damageType ?? ""
    })
    const damageParts = [...baseParts, ...normalizeDamageParts(riderParts, { formula: "", type: "" })]
    return {
        ...source,
        damageParts,
        damageFormula: joinDamagePartFormulas(damageParts),
        damageType: damagePartsTypeLabel(damageParts)
    }
}

function isWeaponAttackAction(action, attackPart) {
    const tags = new Set([
        ...(Array.isArray(action?.tags) ? action.tags : []),
        ...(Array.isArray(attackPart?.tags) ? attackPart.tags : [])
    ])
    return tags.has("weaponAttack")
}

function isRageEligibleAttack(action, attackPart) {
    if (!isWeaponAttackAction(action, attackPart)) return false
    const tags = new Set([
        ...(Array.isArray(action?.tags) ? action.tags : []),
        ...(Array.isArray(attackPart?.tags) ? attackPart.tags : [])
    ].map(tag => String(tag).toLowerCase()))
    if (tags.has("spell")) return false
    if (tags.has("ranged") || tags.has("rwak")) return false
    const abilityTags = ["str", "dex", "con", "int", "wis", "cha"].filter(tag => tags.has(tag))
    if (abilityTags.length && !tags.has("str")) return false
    return true
}

function isRecklessEligibleAttack(action, attackPart) {
    if (!isWeaponAttackAction(action, attackPart)) return false
    const tags = getAttackTagSet(action, attackPart)
    if (!(tags.has("melee") || tags.has("mwak"))) return false
    if (tags.has("ranged") || tags.has("rwak")) return false
    const abilityTags = ["str", "dex", "con", "int", "wis", "cha"].filter(tag => tags.has(tag))
    return !abilityTags.length || tags.has("str")
}

function isGreatWeaponMasterEligibleAttack(action, attackPart, effect = {}) {
    if (!isRecklessEligibleAttack(action, attackPart)) return false
    const tags = getAttackTagSet(action, attackPart)
    if (effect.requiresHeavy === true && !tags.has("heavy")) return false
    return true
}

function getAttackTagSet(action, attackPart) {
    return new Set([
        ...(Array.isArray(action?.tags) ? action.tags : []),
        ...(Array.isArray(attackPart?.tags) ? attackPart.tags : [])
    ].map(tag => String(tag).toLowerCase()))
}

function getActionTagSet(action, attackPart = action) {
    return getAttackTagSet(action, attackPart)
}

function getAttackRollMode(actor, target, action, attackPart, options = {}) {
    const criticalOnHit = isMeleeAction(action) && isWithinFeet(actor, target, 5) && (hasCondition(target, "paralyzed") || hasCondition(target, "unconscious"))
    if (options?.useAdvantage === false) return { advantage: false, disadvantage: false, reasons: [], criticalOnHit }

    const reasons = []
    let advantage = actor?.advantage === true
    let disadvantage = actor?.disadvantage === true
    if (advantage) reasons.push("actor")

    if (hasActiveEffect(actor, "reckless-attack") && isRecklessEligibleAttack(action, attackPart)) {
        advantage = true
        reasons.push("Reckless Attack")
    }

    if (hasActiveEffect(target, "reckless-attack")) {
        advantage = true
        reasons.push(`${target.name} reckless`)
    }

    if (normalizeActiveEffects(actor?.activeEffects).some(effect => effect.attackAdvantage)) {
        advantage = true
        reasons.push("active effect")
    }

    if (normalizeActiveEffects(target?.activeEffects).some(effect => effect.attackersDisadvantage)) {
        disadvantage = true
        reasons.push(`${target.name} protected`)
    }

    if (hasCondition(actor, "blinded") || hasCondition(actor, "poisoned") || hasCondition(actor, "prone") || hasCondition(actor, "restrained") || hasCondition(actor, "frightened") || getExhaustionLevel(actor) >= 3) {
        disadvantage = true
        reasons.push("condition")
    }
    if (hasCondition(actor, "invisible")) {
        advantage = true
        reasons.push("invisible")
    }
    if (hasCondition(target, "blinded") || hasCondition(target, "restrained") || hasCondition(target, "stunned") || hasCondition(target, "paralyzed") || hasCondition(target, "unconscious") || hasCondition(target, "petrified")) {
        advantage = true
        reasons.push(`${target.name} condition`)
    }
    if (hasCondition(target, "invisible")) {
        disadvantage = true
        reasons.push(`${target.name} invisible`)
    }

    return {
        advantage,
        disadvantage,
        reasons,
        criticalOnHit
    }
}

function describeRollModeLabel(rollMode = {}) {
    if (rollMode.advantage && rollMode.disadvantage) return "advantage/disadvantage"
    if (rollMode.disadvantage) return "disadvantage"
    return "advantage"
}

function getSaveRollMode(actor, ability, options = {}) {
    const autoFail = ["str", "dex"].includes(ability) && (hasCondition(actor, "paralyzed") || hasCondition(actor, "petrified") || hasCondition(actor, "stunned") || hasCondition(actor, "unconscious"))
    if (options?.useAdvantage === false) return { advantage: false, disadvantage: false, autoFail }
    const effects = normalizeActiveEffects(actor?.activeEffects)
    return {
        advantage: ability === "dex" && effects.some(effect => effect.dexSaveAdvantage),
        disadvantage: (ability === "dex" && hasCondition(actor, "restrained")) || getExhaustionLevel(actor) >= 3,
        autoFail
    }
}

function chooseGreatWeaponMaster(actor, target, action, attackPart, { advantage = false, disadvantage = false, options = {}, extraParts = [] } = {}) {
    const passive = normalizePassiveEffects(actor?.passiveEffects).find(effect => effect.kind === "great-weapon-master")
    if (!passive) return null
    if (!isGreatWeaponMasterEligibleAttack(action, attackPart, passive)) return null

    const attackPenalty = passive.attackPenalty || -Math.max(1, toNumber(actor?.proficiencyBonus, 0))
    const damageBonus = passive.damageBonus || Math.max(1, toNumber(actor?.proficiencyBonus, 0)) * 2
    if (!attackPenalty || !damageBonus) return null

    const baseAttackBonus = toNumber(attackPart?.attackBonus, action?.attackBonus)
    const damageType = passive.damageType || rageDamageType(action, attackPart)
    const baseSource = extraParts.length
        ? mergeDamageSourceWithRiders(attackPart, action, extraParts)
        : attackPart
    const boostedSource = mergeDamageSourceWithRiders(baseSource, action, [{ formula: String(damageBonus), type: damageType }])
    const baseExpected = averageDamageAgainstTargets(baseSource, [target], options, 1) * attackHitChance(baseAttackBonus, target, { advantage, disadvantage })
    const boostedExpected = averageDamageAgainstTargets(boostedSource, [target], options, 1) * attackHitChance(baseAttackBonus + attackPenalty, target, { advantage, disadvantage })
    if (boostedExpected <= baseExpected + 0.001) return null

    return {
        name: passive.name || passive.label || "Great Weapon Master",
        attackPenalty,
        damageBonus,
        damageType
    }
}

function rageDamageType(action, attackPart) {
    const typedPart = normalizeDamageParts(attackPart?.damageParts, {
        formula: attackPart?.damageFormula || action?.damageFormula || "",
        type: attackPart?.damageType ?? action?.damageType ?? ""
    }).find(part => part.type)
    return typedPart?.type || cleanFormula(attackPart?.damageType ?? action?.damageType ?? "") || "slashing"
}

function shouldUseDivineSmite(_actor, target, attackPart, { critical = false } = {}) {
    if (!target || target.currentHP <= 0) return false
    if (critical) return true
    return target.currentHP > Math.ceil(attackDamageAverage(attackPart))
}

function canUseRiderThisTurn(actor, rider) {
    if (!rider?.oncePerTurn) return true
    const key = rider.id || rider.name || rider.kind
    return (actor?.turnRiderUses?.[key] ?? 0) <= 0
}

function markRiderUsed(actor, rider) {
    if (!rider?.oncePerTurn) return
    const key = rider.id || rider.name || rider.kind
    actor.turnRiderUses ??= {}
    actor.turnRiderUses[key] = (actor.turnRiderUses[key] ?? 0) + 1
}

function isDamageDealingAction(action) {
    if (!action) return false
    if (["attack", "save", "damage"].includes(action.type)) return true
    return normalizeDamageParts(action.damageParts, { formula: action.damageFormula || "", type: action.damageType ?? "" }).length > 0
}

function divineSmiteDamageFormula(slotLevel, rider) {
    if (rider?.damageFormula) return rider.damageFormula
    const baseDice = 2
    const dice = Math.min(clampInteger(rider?.maxDice, 1, 20, 5), baseDice + Math.max(0, slotLevel - 1))
    return `${dice}d8`
}

function normalizeAttackParts(attacks, fallback = {}) {
    const count = clampInteger(fallback.count, 1, 20, 1)
    const rows = Array.isArray(attacks) && attacks.length
        ? attacks
        : Array.from({ length: count }, () => fallback)

    return rows.map((attack, index) => {
        const damageFormula = cleanFormula(attack?.damageFormula || fallback.damageFormula || "1d6")
        const damageParts = normalizeDamageParts(attack?.damageParts, {
            formula: damageFormula,
            type: cleanFormula(attack?.damageType ?? fallback.damageType ?? "")
        })

        const tags = uniqueStrings([
            ...(Array.isArray(fallback.tags) ? fallback.tags : []),
            ...(Array.isArray(attack?.tags) ? attack.tags : [])
        ])

        return {
            name: cleanFormula(attack?.name) || (rows.length > 1 ? `${fallback.name ?? "Атака"} ${index + 1}` : fallback.name ?? "Атака"),
            attackBonus: toNumber(attack?.attackBonus, fallback.attackBonus ?? 3),
            damageFormula: damageFormula || joinDamagePartFormulas(damageParts) || "1d6",
            damageType: cleanFormula(attack?.damageType ?? damagePartsTypeLabel(damageParts) ?? fallback.damageType ?? ""),
            damageParts,
            reach: toNumber(attack?.reach, inferReachFromTags(tags, fallback.reach ?? fallback.range ?? 5, "attack")),
            img: attack?.img ?? fallback.img ?? "",
            sourceImg: attack?.sourceImg ?? fallback.sourceImg ?? attack?.img ?? fallback.img ?? "",
            sourceId: attack?.sourceId ?? fallback.sourceId ?? "",
            sourceUuid: attack?.sourceUuid ?? fallback.sourceUuid ?? "",
            sourceName: attack?.sourceName ?? fallback.sourceName ?? "",
            tags
        }
    })
}

function inferReachFromTags(tags = [], range = 5, type = "attack") {
    const tagSet = new Set((Array.isArray(tags) ? tags : []).map(tag => String(tag).toLowerCase()))
    const rangeFeet = Math.max(5, toNumber(range, 5))
    if (tagSet.has("reach")) return Math.max(10, rangeFeet)
    if (tagSet.has("melee") || tagSet.has("mwak") || tagSet.has("msak")) return rangeFeet
    if (tagSet.has("ranged") || tagSet.has("rwak") || tagSet.has("rsak")) return 5
    return type === "attack" ? Math.min(Math.max(5, toNumber(range, 5)), 5) : 0
}

function chooseBasicAttackAction(combatant, state, { slot = "action", phase = "main", afterAction = null } = {}, simulator = null) {
    const available = (combatant?.actions ?? [])
        .filter(action => action.disabled !== true && action.type === "attack")
        .filter(action => isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { afterAction, phase }) && canUseActionWithTurnSpellRule(combatant, action))
        .filter(action => !simulator || simulator.isActionAvailable(action, state.options, combatant))
    if (!available.length) return null

    const aggression = getCombatantAggressionProfile(combatant)
    if (aggression.streak >= 3 && simulator) {
        const usableNow = available.filter(action => simulator.canActionAffectAnyTarget(state, combatant, action))
        if (usableNow.length) {
            return [...usableNow].sort((left, right) =>
                scoreActionForCombatant(right, combatant, state.round, simulator.aliveTeam(state, opposingTeam(combatant.team)), state.options)
                - scoreActionForCombatant(left, combatant, state.round, simulator.aliveTeam(state, opposingTeam(combatant.team)), state.options)
            )[0]
        }
    }

    return [...available].sort((left, right) => {
        const leftMelee = isMeleeAction(left) ? 1 : 0
        const rightMelee = isMeleeAction(right) ? 1 : 0
        const leftWeapon = isWeaponAttackAction(left, left.attacks?.[0] ?? left) ? 1 : 0
        const rightWeapon = isWeaponAttackAction(right, right.attacks?.[0] ?? right) ? 1 : 0
        return rightMelee - leftMelee || rightWeapon - leftWeapon || left.name.localeCompare(right.name)
    })[0]
}

function isMeleeAction(action) {
    const tags = getActionTagSet(action, action?.attacks?.[0] ?? action)
    return tags.has("melee") || tags.has("mwak") || tags.has("msak") || getActionRangeFeet(action) <= getAttackReachFeet(action, action?.attacks?.[0] ?? action)
}

function isRangedMovementAction(action, options = {}) {
    if (!["attack", "save", "damage", "control"].includes(action?.type)) return false
    const tags = getActionTagSet(action, action?.attacks?.[0] ?? action)
    return tags.has("ranged")
        || tags.has("rwak")
        || tags.has("rsak")
        || getActionRangeFeet(action) > toNumber(options.rangedDistanceThresholdFeet, 30)
}

function scoreAction(action, round, targets = [], options = {}) {
    if (!action) return -Infinity
    const ownScore = scoreActionBase(action, round, targets, options)
    const alternativeScore = Math.max(-Infinity, ...action.alternatives.map(option => scoreActionBase(option, round, targets, options)))
    return Math.max(ownScore, alternativeScore)
}

function scoreActionForCombatant(action, combatant, round, targets = [], options = {}) {
    const score = scoreAction(action, round, targets, options)
    if (!isDamagingAction(action)) return score
    return score * getCombatantAggressionProfile(combatant).damageScoreMultiplier
}

function isDamagingAction(action) {
    if (!action) return false
    if (["attack", "save", "damage"].includes(action.type)) return true
    return (action.components ?? []).some(isDamagingAction)
}

function scoreActionBase(action, round, targets = [], options = {}) {
    const targetList = Array.isArray(targets) ? targets : []
    const targetCount = action.isAoE && targetList.length >= 2
        ? Math.min(action.targetCount, targetList.length)
        : 1
    if (isSleepAction(action)) return averageSleepImpact(action, targetList)
    let score = action.components?.length
        ? sum(action.components.map(component => scoreActionBase(component, round, targetList, options)))
        : expectedDamageAgainstTargets(action, targetList, options, targetCount)
    if (action.conditionPayload?.supported === true) {
        const eligible = targetList.filter(target => !target.conditionImmunities?.includes(action.conditionPayload.id))
        const impact = conditionTacticalValue(action.conditionPayload.id, action.conditionPayload.level)
        if (eligible.length) {
            const chance = action.type === "save"
                ? average(eligible.map(target => 1 - saveSuccessChance(action, target, options)))
                : 1
            score += impact * chance * (action.isAoE ? Math.min(action.targetCount, eligible.length) : 1)
        }
    }
    if (action.uses > 0 && round <= 3) score *= 1.2
    if (action.recharge > 0 && action.rechargeCharged) score *= 1.15
    return score
}

function conditionTacticalValue(id, level = 1) {
    const values = {
        blinded: 14, charmed: 10, deafened: 1, exhaustion: 8 * level, frightened: 12,
        grappled: 8, incapacitated: 32, invisible: 18, paralyzed: 42, petrified: 45,
        poisoned: 10, prone: 10, restrained: 18, stunned: 36, unconscious: 50
    }
    return values[id] ?? 0
}

function isSleepAction(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    if (tags.includes("sleep")) return true
    const name = String(action?.sourceName || action?.name || "").toLowerCase()
    return action?.type === "control" && (name === "sleep" || name.includes("sleep /") || name.includes("/ sleep"))
}

function averageSleepImpact(action, targets = []) {
    let remainingHP = averageDamageParts(action?.damageParts?.length ? action.damageParts : [{ formula: action?.damageFormula || "5d8", type: "" }])
    let score = 0
    const rows = Array.isArray(targets) ? targets.filter(target => target?.currentHP > 0 && !target.dead) : []
    for (const target of rows.sort((left, right) => left.currentHP - right.currentHP)) {
        if (target.currentHP > remainingHP) continue
        remainingHP -= target.currentHP
        score += target.currentHP
    }
    return score * 1.25
}

function selectActionVariant(action, round, targets = [], options = {}, state = null) {
    if (!action) return null
    const candidates = [action, ...action.alternatives].filter(entry => entry && isVariantAvailable(entry, options))
    return chooseWeightedCandidate(candidates, entry => scoreActionBase(entry, round, targets, options), {
        rng: getDecisionRng(state),
        options,
        variance: options.decisionVariance
    })?.candidate ?? action
}

function scoreTargetChoice(action, round, target, options = {}, actor = null, state = null) {
    const base = scoreActionBase(action, round, [target], options)
    const maxHP = Math.max(1, toNumber(target?.maxHP, 1))
    const currentHP = Math.max(1, toNumber(target?.currentHP, maxHP) + toNumber(target?.tempHP, 0))
    const hpRatio = Math.max(0, Math.min(1, currentHP / maxHP))
    const killPressure = Math.min(0.5, (base / currentHP) * 4)
    let score = base * (1 + (1 - hpRatio) * 0.15 + killPressure)
    const attackPart = action?.attacks?.[0] ?? action
    const rollMode = actor ? getAttackRollMode(actor, target, action, attackPart, options) : null
    if (rollMode) {
        const normalChance = attackHitChance(attackPart?.attackBonus ?? action?.attackBonus, target)
        const conditionChance = attackHitChance(attackPart?.attackBonus ?? action?.attackBonus, target, rollMode)
        if (normalChance > 0) score *= conditionChance / normalChance
        if (rollMode.criticalOnHit) {
            const weaponBonus = criticalDiceAverage(attackPart)
            const smite = availableDivineSmiteAverage(actor)
            score += (weaponBonus + smite) * conditionChance
            if (state?.options?.showDecisionReasons) {
                state.conditionDecisionReasons ??= new Map()
                state.conditionDecisionReasons.set(target.id, `paralyzed/unconscious melee critical${smite > 0 ? ` + Divine Smite ${formatScore(smite)}` : ""}`)
            }
        }
    }
    return score
}

function criticalDiceAverage(source) {
    const parts = normalizeDamageParts(source?.damageParts, { formula: source?.damageFormula || "", type: source?.damageType || "" })
    return sum(parts.map(part => {
        const dice = cleanFormula(part.formula).match(/\d*d\d+/gi) ?? []
        return sum(dice.map(averageFormula))
    }))
}

function availableDivineSmiteAverage(actor) {
    const rider = normalizeRiders(actor?.riders).find(entry => entry.kind === "divine-smite" && entry.trigger === "weapon-hit")
    if (!rider) return 0
    const slotLevel = findAvailableSpellSlotLevel(actor, rider.spellLevel)
    return slotLevel ? averageFormula(divineSmiteDamageFormula(slotLevel, rider)) : 0
}

function chooseWeightedCandidate(candidates = [], scoreFn = () => 0, { rng = null, options = {}, variance = 0 } = {}) {
    return rankWeightedCandidates(candidates, scoreFn, { rng, options, variance })[0] ?? null
}

function rankWeightedCandidates(candidates = [], scoreFn = () => 0, { rng = null, options = {}, variance = 0 } = {}) {
    const rows = candidates
        .filter(Boolean)
        .map((candidate, index) => ({
            candidate,
            index,
            baseScore: Math.max(0, toNumber(scoreFn(candidate), 0))
        }))
    if (!rows.length) return []

    const sortedByBase = [...rows].sort((left, right) => right.baseScore - left.baseScore || left.index - right.index)
    const bestBase = sortedByBase[0]
    const random = typeof rng === "function" ? rng : () => 0.5
    const activeVariance = options?.useTacticalVariance === false ? 0 : Math.max(0, toNumber(variance, 0))

    return rows
        .map(row => {
            const factor = activeVariance > 0 ? jitterScore(1, random, activeVariance) : 1
            return {
                ...row,
                jitterFactor: factor,
                adjustedScore: row.baseScore * factor,
                bestBaseName: bestBase?.candidate?.name ?? "",
                changed: bestBase && row.candidate !== bestBase.candidate
            }
        })
        .sort((left, right) => right.adjustedScore - left.adjustedScore || right.baseScore - left.baseScore || left.index - right.index)
        .map((row, _index, ranked) => ({
            ...row,
            changed: row.candidate !== bestBase?.candidate && row === ranked[0]
        }))
}

function jitterScore(score, rng = null, variance = 0) {
    const random = typeof rng === "function" ? rng : () => 0.5
    const roll = Math.max(0, Math.min(1, toNumber(random(), 0.5)))
    const range = Math.max(0, toNumber(variance, 0))
    return score * (1 + ((roll * 2) - 1) * range)
}

function getDecisionRng(state) {
    if (typeof state?.tacticalRng === "function") return state.tacticalRng
    return typeof state?.rng === "function" ? state.rng : () => 0.5
}

function getTacticalIntelligence(options = {}, actorOrTeam = "enemy") {
    const team = typeof actorOrTeam === "string" ? actorOrTeam : actorOrTeam?.team
    const raw = team === "party"
        ? options.partyTacticalIntelligence
        : options.enemyTacticalIntelligence
    return clampInteger(raw ?? options.tacticalIntelligence, 0, 10, 6)
}

function getTacticalIntelligenceScale(options = {}, actorOrTeam = "enemy") {
    const intelligence = getTacticalIntelligence(options, actorOrTeam)
    if (intelligence <= 1) return 0
    const normalized = (intelligence - 1) / 9
    return Math.min(1, Math.max(0, Math.pow(normalized, 1.65)))
}

function usesPrimitiveTactics(options = {}, actorOrTeam = "enemy") {
    return getTacticalIntelligence(options, actorOrTeam) <= 1
}

function getDecisionVarianceFor(options = {}, actorOrTeam = "enemy") {
    const scale = getTacticalIntelligenceScale(options, actorOrTeam)
    return (normalizeVariance(options.decisionVariance ?? 0.1, 0.1) + 0.12) * (1 - scale)
}

function getTargetVarianceFor(options = {}, actorOrTeam = "enemy") {
    const scale = getTacticalIntelligenceScale(options, actorOrTeam)
    return (normalizeVariance(options.targetVariance ?? 0.12, 0.12) + 0.18) * (1 - scale)
}

function normalizeVariance(value, fallback = 0.1) {
    const numeric = toNumber(value, fallback)
    const ratio = numeric > 1 ? numeric / 100 : numeric
    return Math.min(0.35, Math.max(0, ratio))
}

function formatScore(value) {
    return Number.isFinite(value) ? Number(value).toFixed(2).replace(/\.00$/, "") : "0"
}

function formatPercentValue(value) {
    return `${Math.round(Math.max(0, Math.min(1, toNumber(value, 0))) * 100)}%`
}

function formatHpState(combatant = {}) {
    const current = Math.max(0, Math.floor(toNumber(combatant.currentHP, 0)))
    const max = Math.max(0, Math.floor(toNumber(combatant.maxHP, 0)))
    const temp = Math.max(0, Math.floor(toNumber(combatant.tempHP, 0)))
    return `HP ${current}/${max}${temp ? `, temp ${temp}` : ""}`
}

function describeD20Result(result = {}) {
    const rolls = Array.isArray(result.rolls) ? result.rolls : []
    if (rolls.length >= 2) return `${rolls[0]}/${rolls[1]} keep ${result.value}`
    return String(result.value ?? rolls[0] ?? 0)
}

function describeAttackBonus(baseAttackBonus = 0, powerAttackPenalty = 0, activeBonusLabel = "") {
    return [
        formatSignedTerm(baseAttackBonus),
        powerAttackPenalty ? formatSignedTerm(powerAttackPenalty) : "",
        activeBonusLabel || ""
    ].filter(Boolean).join(" ")
}

function formatSignedTerm(value) {
    const numeric = toNumber(value, 0)
    return numeric >= 0 ? `+ ${numeric}` : `- ${Math.abs(numeric)}`
}

function averageDamageAgainstTargets(source, targets = [], options = {}, targetCount = 1) {
    const sourceType = source?.type ?? ""
    const defaultFormula = ["reaction", "effect", "heal", "control"].includes(sourceType) ? "" : "1d6"
    const parts = normalizeDamageParts(source?.damageParts, {
        formula: source?.damageFormula || defaultFormula,
        type: source?.damageType ?? ""
    })
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (!targetList.length || options?.useResistances === false) return averageDamageParts(parts) * Math.max(1, targetCount)

    const scores = targetList
        .map(target => sum(parts.map(part => adjustDamageForTraits(averageFormula(part.formula), part.type, target))))
        .sort((left, right) => right - left)

    return sum(scores.slice(0, Math.max(1, targetCount)))
}

function expectedDamageAgainstTargets(action, targets = [], options = {}, targetCount = 1) {
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (action?.type === "attack") {
        const attacks = action.attacks?.length ? action.attacks : [action]
        return sum(attacks.map(attack => expectedAttackDamageAgainstTargets(action, attack, targetList, options)))
    }

    if (action?.type === "save") return expectedSaveDamageAgainstTargets(action, targetList, options, targetCount)
    return averageDamageAgainstTargets(action, targetList, options, targetCount)
}

function expectedAttackDamageAgainstTargets(action, attack, targets = [], options = {}) {
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (!targetList.length) return averageDamageAgainstTargets(attack, [], options, 1)

    const scores = targetList
        .map(target => averageDamageAgainstTargets(attack, [target], options, 1) * attackHitChance(attack?.attackBonus ?? action?.attackBonus, target))
        .sort((left, right) => right - left)

    return scores[0] ?? 0
}

function expectedSaveDamageAgainstTargets(action, targets = [], options = {}, targetCount = 1) {
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (!targetList.length) return averageDamageAgainstTargets(action, [], options, targetCount)

    const saveHalf = Array.isArray(action?.tags) && action.tags.includes("saveHalf")
    const scores = targetList
        .map(target => {
            const baseDamage = averageDamageAgainstTargets(action, [target], options, 1)
            const successChance = saveSuccessChance(action, target, options)
            const failChance = 1 - successChance
            return baseDamage * (failChance + (saveHalf ? successChance * 0.5 : 0))
        })
        .sort((left, right) => right - left)

    return sum(scores.slice(0, Math.max(1, targetCount)))
}

function attackHitChance(attackBonus, target, { advantage = false, disadvantage = false } = {}) {
    const bonus = toNumber(attackBonus, 0)
    const armorClass = getArmorClass(target)
    let hits = 0
    let total = 0

    if (advantage === disadvantage) {
        for (let roll = 1; roll <= 20; roll += 1) {
            total += 1
            if (isAttackRollHit(roll, bonus, armorClass)) hits += 1
        }
        return hits / total
    }

    for (let first = 1; first <= 20; first += 1) {
        for (let second = 1; second <= 20; second += 1) {
            const roll = advantage ? Math.max(first, second) : Math.min(first, second)
            total += 1
            if (isAttackRollHit(roll, bonus, armorClass)) hits += 1
        }
    }

    return hits / total
}

function isAttackRollHit(roll, bonus, armorClass) {
    if (roll === 1) return false
    return roll === 20 || roll + bonus >= armorClass
}

function saveSuccessChance(action, target, options = {}) {
    const ability = action?.saveAbility || "dex"
    const bonus = toNumber(target?.saveBonuses?.[ability], toNumber(target?.abilityMods?.[ability], 0))
    const dc = toNumber(action?.saveDC, 12)
    const rollMode = getSaveRollMode(target, ability, options)
    if (rollMode.autoFail) return 0
    let successes = 0
    let total = 0
    if (rollMode.advantage === rollMode.disadvantage) {
        for (let roll = 1; roll <= 20; roll += 1) {
            total += 1
            if (roll + bonus >= dc) successes += 1
        }
    } else {
        for (let first = 1; first <= 20; first += 1) {
            for (let second = 1; second <= 20; second += 1) {
                const roll = rollMode.advantage ? Math.max(first, second) : Math.min(first, second)
                total += 1
                if (roll + bonus >= dc) successes += 1
            }
        }
    }
    return successes / total
}

function isVariantAvailable(action, options) {
    if (action?.executable !== true) return false
    if (action.disabled === true) return false
    if (action.uses > 0 && !isRechargeAction(action) && action.usesRemaining <= 0) return false
    if (options?.useRecharge !== false && action.recharge > 0 && action.rechargeCharged === false) return false
    return true
}

function isRechargeAction(action) {
    return (action?.recharge ?? 0) > 0
}

function isTurnAction(action) {
    return !["legendary", "mythic", "reaction", "lair"].includes(action?.actionSlot)
}

function isActionForSlot(action, slot = "action") {
    const actionSlot = action?.actionSlot || "action"
    if (slot === "action") return actionSlot === "action"
    if (slot === "bonus") return actionSlot === "bonus"
    return isTurnAction(action)
}

function canUseActionInTurnSlot(action, slot = "action", { afterAction = null, phase = "main" } = {}) {
    if (slot !== "bonus") return true
    if (action?.type === "heal") return !isTemporaryHpAction(action)
    if (action?.type === "effect") return phase === "preAction"
    if (action?.type !== "attack") return false
    if (phase !== "postAction") return false
    if (!afterAction) return false
    return isImmediateBonusAttack(action, afterAction)
}

function canUseActionWithTurnSpellRule(actor, action) {
    const state = actor?.turnSpellCast
    if (!state) return true
    if (!isLeveledSpellAction(action)) return true
    const slot = action?.actionSlot || "action"
    if (slot === "action" && state.bonusLeveled) return false
    if (slot === "bonus" && state.actionLeveled) return false
    return true
}

function recordTurnSpellCast(actor, action) {
    if (!actor?.turnSpellCast || !isLeveledSpellAction(action)) return
    const slot = action?.actionSlot || "action"
    if (slot === "bonus") actor.turnSpellCast.bonusLeveled = true
    else if (slot === "action") actor.turnSpellCast.actionLeveled = true
}

function isLeveledSpellAction(action) {
    if (!action) return false
    const tags = Array.isArray(action.tags) ? action.tags.map(tag => String(tag).toLowerCase()) : []
    const isSpell = tags.includes("spell") || action.consumesSpellSlot === true
    return isSpell && clampInteger(action.spellLevel, 0, 9, 0) > 0
}

function isMistyStepAction(action) {
    if (!action) return false
    const tags = Array.isArray(action.tags) ? action.tags.map(tag => String(tag).toLowerCase()) : []
    const kind = String(action.effect?.kind ?? "").toLowerCase()
    const name = String(action.name ?? action.sourceName ?? "").toLowerCase()
    return kind === "misty-step" || tags.includes("misty-step") || name.includes("misty step") || name.includes("туманный шаг")
}

function isImmediateBonusAttack(action, afterAction = null) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    const name = String(action?.sourceName || action?.name || "").toLowerCase()
    if (name.includes("spiritual weapon") || name.includes("духовное оружие")) return true

    if (tags.includes("weapon") || tags.includes("weaponAttack")) {
        const afterAttack = (afterAction?.attacks ?? [afterAction]).find(Boolean)
        return isWeaponAttackAction(afterAction, afterAttack)
    }

    if (tags.includes("spell") && action?.consumesSpellSlot) return false

    return !tags.includes("spell")
}

function rollTypedDamage(roller, source, fallback, target, options, { critical = false, multiplier = 1 } = {}) {
    const parts = normalizeDamageParts(source?.damageParts, {
        formula: source?.damageFormula || fallback?.damageFormula || "1d6",
        type: source?.damageType ?? fallback?.damageType ?? ""
    })

    return sum(parts.map(part => {
        const rolled = Math.floor(roller.roll(part.formula, { critical }) * multiplier)
        return options?.useResistances === false ? rolled : adjustDamageForTraits(rolled, part.type, target)
    }))
}

function describeRolledDamage(parts = []) {
    return (parts ?? [])
        .map(part => `${part.amount} ${part.type || "damage"}${part.formula ? ` (${part.formula})` : ""}`)
        .join(" + ") || "0 damage"
}

function describeAdjustedDamage(parts = []) {
    return (parts ?? [])
        .map(part => {
            const label = `${part.adjusted} ${part.type || "damage"}`
            return part.adjusted === part.amount ? label : `${label} (from ${part.amount})`
        })
        .join(" + ") || "0 damage"
}

function getArmorClass(combatant) {
    return combatant.AC
        + clampInteger(combatant.tempACBonus, 0, 20, 0)
        + sum(normalizeActiveEffects(combatant?.activeEffects).map(effect => effect.acBonus))
}

function hasAvailableSpellSlot(actor, minimumLevel = 1) {
    return findAvailableSpellSlotLevel(actor, minimumLevel) > 0
}

function actionSupportsUpcast(action) {
    return action?.effect?.upcastTargets === true
}

function findAvailableSpellSlotForAction(actor, action) {
    const level = clampInteger(action?.spellLevel, 1, 9, 1)
    if (clampInteger(actor?.spellSlots?.[level]?.value, 0, 99, 0) > 0) return level
    return actionSupportsUpcast(action) ? findAvailableSpellSlotLevel(actor, level) : 0
}

function hasAvailableSpellSlotForAction(actor, action) {
    return findAvailableSpellSlotForAction(actor, action) > 0
}

function consumeSpellSlotForAction(actor, action) {
    const level = findAvailableSpellSlotForAction(actor, action)
    if (!level) return 0
    actor.spellSlots[level].value = Math.max(0, actor.spellSlots[level].value - 1)
    return level
}

function findAvailableSpellSlotLevel(actor, minimumLevel = 1) {
    const level = clampInteger(minimumLevel, 1, 9, 1)
    for (let current = level; current <= 9; current += 1) {
        if (clampInteger(actor?.spellSlots?.[current]?.value, 0, 99, 0) > 0) return current
    }
    return 0
}

function consumeSpellSlot(actor, minimumLevel = 1) {
    const level = findAvailableSpellSlotLevel(actor, minimumLevel)
    if (!level) return 0
    actor.spellSlots[level].value = Math.max(0, actor.spellSlots[level].value - 1)
    return level
}

function estimateMistyStepSlotCost(action) {
    const level = clampInteger(action?.spellLevel, 1, 9, 2)
    return 10 + (level * 10)
}

function recordResourceUse(actor, label) {
    actor.resourcesUsed += 1
    actor.resourceUses ??= {}
    actor.resourceUses[label] = (actor.resourceUses[label] ?? 0) + 1
}

function getLegendaryActionBudget(combatant) {
    const resource = (combatant.resources ?? []).find(entry => entry.id === "legact" || entry.id === "legendary")
    const max = clampInteger(resource?.max ?? resource?.value, 0, 20, 0)
    if (max > 0) return max
    return combatant.actions?.some(action => action.actionSlot === "legendary") ? 3 : 0
}

function scoreHealingAction(action) {
    let score = action.averageHealing
    if (action.actionSlot === "bonus") score += 1000
    return score
}

function chooseHealingTargets(state, actor, action) {
    return getHealingTargetCandidates(state, actor, action)
        .map(target => ({
            target,
            evaluation: evaluateHealingTarget(action, actor, target, state)
        }))
        .sort((left, right) =>
            right.evaluation.score - left.evaluation.score
            || distanceBetweenCombatantsFeet(actor, left.target) - distanceBetweenCombatantsFeet(actor, right.target)
        )
        .map(entry => entry.target)
}

function getHealingTargetCandidates(state, actor, action) {
    return (state?.combatants ?? [])
        .filter(target => target.team === actor.team && !target.dead && target.currentHP <= 0)
        .filter(target => action?.range === undefined || action.range <= 0 || isWithinFeet(actor, target, getActionRangeFeet(action)))
}

function evaluateHealingAction(action, actor, state, { slot = action?.actionSlot ?? "action" } = {}) {
    const rows = getHealingTargetCandidates(state, actor, action)
        .map(target => ({
            target,
            ...evaluateHealingTarget(action, actor, target, state)
        }))
        .sort((left, right) => right.score - left.score)
    const best = rows[0] ?? null
    const slotCost = slot === "bonus"
        ? bestBonusActionOpportunityCost(actor, state, action)
        : bestImmediateActionExpectedDamage(actor, aliveOpponentsFor(state, actor), state?.options ?? {})
    const score = Math.max(0, (best?.score ?? 0) - slotCost)
    return {
        score,
        target: best?.target ?? null,
        appliedHealing: best?.appliedHealing ?? 0,
        turnValue: best?.turnValue ?? 0,
        canActBeforeEnemy: best?.canActBeforeEnemy === true,
        slotCost,
        rows
    }
}

function evaluateHealingTarget(action, actor, target, state) {
    const averageHealing = averageFormula(action?.healingFormula || "1d6")
    const appliedHealing = Math.max(0, Math.min(averageHealing, target.maxHP - target.currentHP))
    const canActBeforeEnemy = target.currentHP <= 0 && canActBeforeNextEnemy(state, actor, target)
    const turnValue = canActBeforeEnemy
        ? bestImmediateActionExpectedDamage(target, aliveOpponentsFor(state, actor), state?.options ?? {})
        : 0
    const resourcePenalty = action?.consumesResource ? Math.min(50, appliedHealing * 0.25) : 0
    const downedMultiplier = target.currentHP <= 0 ? 2 : 0.5
    const score = Math.max(0, (appliedHealing * downedMultiplier) + (turnValue * 4) - resourcePenalty)
    return {
        score,
        appliedHealing,
        turnValue,
        canActBeforeEnemy,
        resourcePenalty
    }
}

function bestBonusActionOpportunityCost(actor, state, healingAction) {
    const enemies = aliveOpponentsFor(state, actor)
    return Math.max(0, ...actor.actions
        .filter(action => action !== healingAction)
        .filter(action => action.disabled !== true && action.actionSlot === "bonus" && action.type !== "heal")
        .filter(action => !action.consumesSpellSlot || hasAvailableSpellSlotForAction(actor, action))
        .map(action => action.type === "effect"
            ? evaluateEffectAction(action, actor, aliveAlliesFor(state, actor), enemies, state?.options ?? {}).score
            : scoreAction(action, state?.round ?? 1, enemies, state?.options ?? {})))
}

function canActBeforeNextEnemy(state, actor, target) {
    const order = [...(state?.combatants ?? [])]
        .filter(entry => !entry.dead && (entry.currentHP > 0 || entry === target))
        .sort((left, right) => right.initiative - left.initiative)
    const actorIndex = order.indexOf(actor)
    const targetIndex = order.indexOf(target)
    if (actorIndex < 0 || targetIndex < 0) return false

    for (let step = 1; step <= order.length; step += 1) {
        const entry = order[(actorIndex + step) % order.length]
        if (entry === target) return true
        if (entry.team !== actor.team && entry.currentHP > 0 && !entry.dead) return false
    }
    return false
}

function aliveOpponentsFor(state, actor) {
    return (state?.combatants ?? []).filter(entry => entry.team !== actor.team && entry.currentHP > 0 && !entry.dead)
}

function aliveAlliesFor(state, actor) {
    return (state?.combatants ?? []).filter(entry => entry.team === actor.team && entry.currentHP > 0 && !entry.dead)
}

function describeHealingEvaluation(action, evaluation = null) {
    if (!evaluation) return `${action?.name ?? "heal"} 0`
    const target = evaluation.target?.name ?? "no target"
    return `${action?.name ?? "heal"} ${formatScore(evaluation.score)} -> ${target}; heal ${formatScore(evaluation.appliedHealing)}, turn ${formatScore(evaluation.turnValue)}, cost ${formatScore(evaluation.slotCost)}${evaluation.canActBeforeEnemy ? "" : ", enemy before turn"}`
}

function rollActiveFormulaBonus(formulas = [], roller) {
    const parts = formulas
        .map(formula => cleanFormula(formula))
        .filter(Boolean)
        .map(formula => ({
            formula,
            amount: Math.floor(roller.roll(formula))
        }))
    const total = sum(parts.map(part => part.amount))
    return {
        total,
        label: parts.length ? ` + ${parts.map(part => `${part.amount} [${part.formula}]`).join(" + ")}` : ""
    }
}

function getEffectTargetMode(action, effect = action?.effect ?? {}) {
    const explicitEffectMode = cleanFormula(effect?.targetTeam || effect?.targetMode || "")
    if (explicitEffectMode) return explicitEffectMode

    const actionMode = cleanFormula(action?.targetMode ?? "")
    if (action?.type === "effect") {
        const kind = cleanFormula(effect?.kind ?? "")
        if (kind === "rage" || kind === "misty-step") return "self"
        if (!actionMode || actionMode === "lowestHP") return "self"
    }

    return actionMode || "self"
}

function effectLabelOrActionName(action) {
    const label = cleanFormula(action?.effect?.label ?? "")
    const kind = cleanFormula(action?.effect?.kind ?? "")
    return label && label !== kind ? label : (action?.name ?? kind)
}

function hasSustainedCasterEffect(combatant, effect = {}, combatants = []) {
    const normalized = normalizeActiveEffect(effect)
    if (!normalized.kind || normalized.stackable) return false

    const active = normalizeActiveEffects(combatant?.activeEffects)
        .find(entry => entry.kind === normalized.kind && (!entry.casterId || entry.casterId === combatant?.id))
    if (!active) return false
    if (!active.targetId) return true

    const target = combatants.find(entry => entry?.id === active.targetId)
    return Boolean(target && target.currentHP > 0 && !target.dead)
}

function shouldUseEffectAction(combatant, action, enemies = [], allies = [combatant]) {
    const effect = action?.effect
    if (!effect?.kind) return false
    if (effect.kind === "misty-step" || isMistyStepAction(action)) return false
    if (hasSustainedCasterEffect(combatant, effect, [...allies, ...enemies])) return false
    const mode = getEffectTargetMode(action, effect)
    if (mode === "self" && hasActiveEffect(combatant, effect.kind)) return false
    if ((mode === "ally" || mode === "allies") && !allies.some(ally => !hasActiveEffect(ally, effect.kind))) return false
    if (effect.kind === "rage") {
        if (!enemies.length) return false
        return hasRageEligibleAttack(combatant)
    }
    return true
}

function scoreEffectAction(action, combatant, enemies = [], options = {}) {
    return evaluateEffectAction(action, combatant, [combatant], enemies, options).score
}

function evaluateEffectAction(action, combatant, allies = [combatant], enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    const targets = getEffectTargetCandidates(action, combatant, allies, enemies)
    if (!targets.length) return { score: 0, target: null, futureGain: 0, riskPenalty: 0, targetDropRisk: 0, concentrationBreakRisk: 0, rows: [] }

    if (isRecurringTempHpAuraEffect(effect)) {
        return evaluateRecurringTempHpAuraAction(action, combatant, allies, enemies, options)
    }

    if (effect.kind === "rage") {
        const attackCount = countRageEligibleAttacks(combatant)
        const resistanceScore = enemies.length ? 20 : 0
        const score = 1000 + (toNumber(effect.damageBonus, 0) * Math.max(1, attackCount) * 10) + resistanceScore
        return { score, target: combatant, futureGain: score - 1000, riskPenalty: 0, targetDropRisk: 0, concentrationBreakRisk: 0, rows: [] }
    }

    const count = getEffectTargetCount(action, effect)
    const rows = targets
        .map(target => evaluateEffectOnTarget(action, combatant, target, enemies, options))
        .sort((left, right) => right.score - left.score)
    const selected = rows.slice(0, Math.min(count, rows.length))
    const concentrationSwitchPenalty = estimateConcentrationSwitchPenalty(action, combatant, allies, enemies, options)
    const rawScore = selected.length > 1
        ? sum(selected.map(row => row.score))
        : selected[0]?.score ?? 0
    const score = Math.max(0, rawScore - concentrationSwitchPenalty)

    return {
        score,
        target: selected[0]?.target ?? null,
        futureGain: sum(selected.map(row => row.futureGain)),
        riskPenalty: sum(selected.map(row => row.riskPenalty)) + concentrationSwitchPenalty,
        targetDropRisk: Math.max(0, ...selected.map(row => row.targetDropRisk)),
        concentrationBreakRisk: Math.max(0, ...selected.map(row => row.concentrationBreakRisk)),
        concentrationSwitchPenalty,
        rows
    }
}

function evaluateEffectOnTarget(action, caster, target, enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    const baseScore = effectBaseScore(action, caster, target, enemies)
    const benefitTarget = effect.applyToCaster ? caster : target
    const futureGain = estimateFutureEffectDamageGain(action, benefitTarget, enemies, options, caster)
    const concentrationBreakRisk = effect.concentration ? estimateConcentrationBreakRisk(caster, enemies, options) : 0
    const targetDropRisk = estimateOneTurnDropRisk(target, enemies, options)
    const riskPenalty = estimateEffectRiskPenalty(action, caster, target, enemies, options, { futureGain, concentrationBreakRisk, targetDropRisk })
    const score = Math.max(0, baseScore + futureGain - riskPenalty)

    return {
        target,
        score,
        baseScore,
        futureGain,
        riskPenalty,
        concentrationBreakRisk,
        targetDropRisk
    }
}

function effectBaseScore(action, caster, target, enemies = []) {
    const effect = action?.effect ?? {}
    if (effect.kind === "bless") return 900 + scoreEffectTarget(target, effect)
    if (effect.kind === "haste") return 500
    if (effect.kind === "greater-invisibility") return 480
    if (effect.kind === "tensers-transformation") return 450 + (effect.tempHpFormula ? 80 : 0)
    if (effect.kind === "twilight-sanctuary") return 1000
    if (effect.kind === "hunters-mark" || effect.kind === "hex") return 650 + countWeaponOrAttackActions(caster) * 60
    if (effect.kind === "shield-of-faith") {
        const bestAc = Math.max(0, ...[target, ...enemies].filter(Boolean).map(entry => getArmorClass(entry)))
        return bestAc >= 18 ? 580 : 80
    }
    return 100 + scoreEffectTarget(target, effect) * 0.1
}

function isRecurringTempHpAuraEffect(effect = {}) {
    return Boolean(effect.endOfTurnTempHpFormula && toNumber(effect.auraRadius ?? effect.auraRadiusFeet, 0) > 0)
}

function evaluateRecurringTempHpAuraAction(action, caster, allies = [caster], enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    const recipients = uniqueCombatants([caster, ...allies])
        .filter(ally => ally?.currentHP > 0 && !ally.dead)
        .filter(ally => isCombatantInEffectArea(caster, ally, effect))
    if (!recipients.length) return { score: 0, target: caster, futureGain: 0, riskPenalty: 0, targetDropRisk: 0, concentrationBreakRisk: 0, rows: [] }

    const averageTempHp = averageFormula(effect.endOfTurnTempHpFormula)
    const perRound = sum(recipients.map(ally => Math.max(0, averageTempHp - Math.min(toNumber(ally.tempHP, 0), averageTempHp))))
    const horizon = getRecurringTempHpAuraHorizon(effect, options, caster)
    const futureGain = perRound * horizon
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    const immediateCost = bestImmediateActionExpectedDamage(caster, enemies, options) * 0.2 * intelligenceScale
    const casterDropRisk = estimateOneTurnDropRisk(caster, enemies, options)
    const riskPenalty = immediateCost + (futureGain * casterDropRisk * 0.25 * intelligenceScale)
    const score = Math.max(0, 450 + (futureGain * 2) - riskPenalty)

    return {
        score,
        target: caster,
        futureGain,
        riskPenalty,
        targetDropRisk: casterDropRisk,
        concentrationBreakRisk: 0,
        details: `${recipients.length} recipients, ${formatScore(perRound)}/round, ${formatScore(horizon)}r`,
        rows: recipients.map(target => ({
            target,
            score: Math.max(0, averageTempHp * horizon),
            baseScore: 0,
            futureGain: averageTempHp * horizon,
            riskPenalty: 0,
            concentrationBreakRisk: 0,
            targetDropRisk: 0
        }))
    }
}

function getRecurringTempHpAuraHorizon(effect = {}, options = {}, caster = null) {
    const horizonLimit = clampInteger(options.futureLookaheadRounds, 1, 10, 3)
    const minimum = 5
    const duration = Math.max(1, toNumber(effect.durationRounds, Math.max(minimum, horizonLimit)))
    const horizonBase = Math.min(duration, Math.max(minimum, horizonLimit))
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    return Math.max(1, 1 + ((horizonBase - 1) * intelligenceScale))
}

function getEffectTargetCandidates(action, caster, allies = [caster], enemies = []) {
    const effect = action?.effect ?? {}
    const mode = getEffectTargetMode(action, effect)
    if (mode === "self") return [caster].filter(Boolean)
    if (mode === "enemy" || mode === "enemies") return enemies.filter(enemy => !hasActiveEffect(enemy, effect.kind))
    return allies.filter(ally => !hasActiveEffect(ally, effect.kind))
}

function getEffectTargetCount(action, effect = action?.effect ?? {}) {
    const mode = getEffectTargetMode(action, effect)
    if (mode === "self") return 1
    return Math.max(1, action?.targetCount || 1)
}

function describeEffectEvaluation(action, evaluation = null) {
    if (!evaluation) return `${action?.name ?? "effect"} 0`
    const targetLabel = evaluation.target ? ` target ${evaluation.target.name}` : ""
    const gainLabel = evaluation.futureGain > 0 ? ` gain ${formatScore(evaluation.futureGain)}` : ""
    const detailsLabel = evaluation.details ? `, ${evaluation.details}` : ""
    const switchLabel = evaluation.concentrationSwitchPenalty > 0 ? ` switch ${formatScore(evaluation.concentrationSwitchPenalty)}` : ""
    const riskLabel = evaluation.riskPenalty > 0
        ? ` risk ${formatScore(evaluation.riskPenalty)} (${formatPercentValue(evaluation.concentrationBreakRisk)} conc, ${formatPercentValue(evaluation.targetDropRisk)} drop${switchLabel})`
        : ""
    return `${action?.name ?? "effect"} ${formatScore(evaluation.score)}${targetLabel}${gainLabel}${detailsLabel}${riskLabel}`
}

function estimateConcentrationSwitchPenalty(action, caster, allies = [caster], enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    if (!effect.concentration || !caster?.concentration?.id) return 0

    const active = getActiveConcentrationEffects(caster, allies, enemies)
        .filter(entry => entry.effect.kind !== effect.kind)
    if (!active.length) return 0

    return Math.max(0, ...active.map(entry => estimateActiveConcentrationValue(entry.effect, caster, entry.host, allies, enemies, options)))
}

function getActiveConcentrationEffects(caster, allies = [caster], enemies = []) {
    const concentrationId = caster?.concentration?.id ?? ""
    const ownerId = caster?.id ?? ""
    if (!concentrationId && !ownerId) return []

    const hosts = uniqueCombatants([caster, ...allies, ...enemies])
    return hosts.flatMap(host => normalizeActiveEffects(host?.activeEffects)
        .filter(effect => effect.concentration && (effect.concentrationId === concentrationId || effect.concentrationOwnerId === ownerId))
        .map(effect => ({ host, effect })))
}

function estimateActiveConcentrationValue(effect, caster, host, allies = [caster], enemies = [], options = {}) {
    const targets = uniqueCombatants([caster, host, ...allies, ...enemies])
    const target = targets.find(entry => entry?.id === effect.targetId) ?? host ?? caster
    const benefitTarget = effect.applyToCaster ? caster : target
    const action = { effect }
    const baseScore = effectBaseScore(action, caster, benefitTarget, enemies)
    const futureGain = estimateFutureEffectDamageGain(action, benefitTarget, enemies, options, caster)
    const concentrationBreakRisk = estimateConcentrationBreakRisk(caster, enemies, options)
    const targetDropRisk = effect.applyToCaster ? 0 : estimateOneTurnDropRisk(benefitTarget, enemies, options)
    const riskPenalty = estimateEffectRiskPenalty(action, caster, benefitTarget, enemies, options, { futureGain, concentrationBreakRisk, targetDropRisk })
    return Math.max(0, baseScore + futureGain - riskPenalty)
}

function uniqueCombatants(combatants = []) {
    const seen = new Set()
    return (combatants ?? []).filter(entry => {
        if (!entry) return false
        const key = entry.id ?? entry.name
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

function estimateFutureEffectDamageGain(action, combatant, enemies = [], options = {}, caster = combatant) {
    const effect = action?.effect ?? {}
    const horizonLimit = clampInteger(options.futureLookaheadRounds, 1, 10, 3)
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    const horizonBase = Math.min(horizonLimit, Math.max(1, effect.durationRounds || horizonLimit))
    const horizon = Math.max(1, 1 + ((horizonBase - 1) * intelligenceScale))
    const baseline = averageActionDamage(combatant)
    let boosted = baseline

    if (effect.extraWeaponAttacks || effect.hastedWeaponAttack) {
        const bestWeapon = Math.max(0, ...getMeleeAttackPairs(combatant).map(({ attack }) => attackDamageAverage(attack)))
        boosted += bestWeapon * Math.max(0, effect.extraWeaponAttacks || 0)
        boosted += bestWeapon * (effect.hastedWeaponAttack ? 1 : 0)
    }

    if (Array.isArray(effect.weaponDamageParts) && effect.weaponDamageParts.length) {
        const extra = averageDamageParts(effect.weaponDamageParts)
        const weaponAttackCount = Math.max(1, countWeaponOrAttackActions(combatant))
        boosted += extra * weaponAttackCount
    }

    if (effect.attackAdvantage) boosted *= 1.18
    if (effect.attackBonusFormula) boosted += averageFormula(effect.attackBonusFormula) * 2

    return Math.max(0, boosted - baseline) * horizon
}

function estimateEffectRiskPenalty(action, caster, target, enemies = [], options = {}, { futureGain = 0, concentrationBreakRisk = 0, targetDropRisk = 0 } = {}) {
    const effect = action?.effect ?? {}
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    if (intelligenceScale <= 0) return 0

    let penalty = futureGain * targetDropRisk * 0.75
    if (effect.concentration) {
        penalty += futureGain * concentrationBreakRisk
        if (effect.skipTurnOnEnd) {
            penalty += averageActionDamage(target) * concentrationBreakRisk
        }
    }

    const immediateCost = bestImmediateActionExpectedDamage(caster, enemies, options)
    penalty += immediateCost * 0.2 * intelligenceScale
    return penalty * intelligenceScale
}

function bestImmediateActionExpectedDamage(actor, enemies = [], options = {}) {
    const actions = (actor?.actions ?? [])
        .filter(action => action.disabled !== true && action.type !== "effect" && action.type !== "heal" && isTurnAction(action))
    if (!actions.length || !enemies.length) return 0
    return Math.max(0, ...actions.map(action => scoreAction(action, 1, enemies, options)))
}

function estimateOneTurnDropRisk(target, enemies = [], options = {}) {
    if (!target || target.currentHP <= 0 || target.dead) return 1
    const incoming = estimateIncomingDamageOneTurn(target, enemies, options)
    if (incoming <= 0) return 0
    const effectiveHp = Math.max(1, target.currentHP + toNumber(target.tempHP, 0))
    return Math.max(0, Math.min(0.95, incoming / (effectiveHp * 1.25)))
}

function estimateConcentrationBreakRisk(caster, enemies = [], options = {}) {
    if (!caster || caster.currentHP <= 0 || caster.dead) return 1
    const incoming = estimateIncomingDamageOneTurn(caster, enemies, options)
    if (incoming <= 0) return 0
    const damageChance = Math.max(0, Math.min(0.95, incoming / Math.max(1, caster.currentHP + toNumber(caster.tempHP, 0))))
    const dc = Math.max(10, Math.floor(incoming / 2))
    const conBonus = toNumber(caster.saveBonuses?.con, toNumber(caster.abilityMods?.con, 0))
    const failChance = 1 - saveBonusSuccessChance(conBonus, dc)
    return Math.max(0, Math.min(0.95, damageChance * failChance))
}

function estimateIncomingDamageOneTurn(target, enemies = [], options = {}) {
    return sum((enemies ?? [])
        .filter(enemy => enemy?.currentHP > 0 && !enemy.dead)
        .map(enemy => {
            const actions = (enemy.actions ?? [])
                .filter(action => action.disabled !== true && action.type !== "effect" && action.type !== "heal")
            if (!actions.length) return 0
            return Math.max(0, ...actions.map(action => expectedDamageAgainstTargets(action, [target], options, action.isAoE ? Math.max(1, action.targetCount) : 1)))
        }))
}

function saveBonusSuccessChance(bonus, dc) {
    let successes = 0
    for (let roll = 1; roll <= 20; roll += 1) {
        if (roll + bonus >= dc) successes += 1
    }
    return successes / 20
}

function scoreEffectTarget(combatant, effect = {}) {
    const kind = effect.kind
    if (kind === "shield-of-faith") return getArmorClass(combatant) * 20 + Math.max(0, combatant.maxHP - combatant.currentHP)
    if (kind === "bless") return countWeaponOrAttackActions(combatant) * 80 + toNumber(combatant.proficiencyBonus, 0) * 10
    if (kind === "haste" || kind === "greater-invisibility" || kind === "tensers-transformation") return countWeaponOrAttackActions(combatant) * 100 + averageActionDamage(combatant)
    return averageActionDamage(combatant) + getArmorClass(combatant)
}

function countWeaponOrAttackActions(combatant) {
    return (combatant?.actions ?? [])
        .filter(action => action.disabled !== true && action.type === "attack")
        .flatMap(action => action.attacks?.length ? action.attacks.map(attack => ({ action, attack })) : [{ action, attack: action }])
        .filter(({ action, attack }) => isWeaponAttackAction(action, attack) || action.type === "attack")
        .length
}

function averageActionDamage(combatant) {
    return Math.max(0, ...(combatant?.actions ?? []).filter(action => action.disabled !== true).map(action => action.averageDamage || 0))
}

function hasActiveEffect(combatant, kind) {
    return normalizeActiveEffects(combatant?.activeEffects).some(effect => effect.kind === kind)
}

function isEffectTargetMatched(effect, target) {
    return !effect?.targetId || !target || effect.targetId === target.id
}

function hasRageEligibleAttack(combatant) {
    return countRageEligibleAttacks(combatant) > 0
}

function countRageEligibleAttacks(combatant) {
    return (combatant?.actions ?? [])
        .filter(action => action.type === "attack" && action.actionSlot === "action")
        .flatMap(action => action.attacks?.length ? action.attacks.map(attack => ({ action, attack })) : [{ action, attack: action }])
        .filter(({ action, attack }) => isRageEligibleAttack(action, attack))
        .length
}

function isTemporaryHpAction(action) {
    const parts = normalizeDamageParts(action?.damageParts, {
        formula: action?.healingFormula || action?.damageFormula || "",
        type: action?.damageType ?? ""
    })
    return parts.some(part => ["temphp", "temporary", "temporary-hp"].includes(cleanFormula(part.type).toLowerCase()))
}

function adjustDamageForTraits(damage, type, target) {
    if (hasCondition(target, "petrified")) {
        if (["poison", "disease"].includes(cleanFormula(type).toLowerCase())) return 0
        return Math.floor(damage / 2)
    }
    if (!type) return damage
    if (hasTrait(target.immunities, type) || hasTrait(activeEffectImmunities(target), type)) return 0
    if (hasTrait(target.vulnerabilities, type) || hasTrait(activeEffectVulnerabilities(target), type)) return damage * 2
    if (hasTrait(target.resistances, type) || hasTrait(target.temporaryResistances, type) || hasTrait(activeEffectResistances(target), type)) return Math.floor(damage / 2)
    return damage
}

function activeEffectResistances(target) {
    return normalizeActiveEffects(target?.activeEffects).flatMap(effect => effect.resistances ?? [])
}

function activeEffectVulnerabilities(target) {
    return normalizeActiveEffects(target?.activeEffects).flatMap(effect => effect.vulnerabilities ?? [])
}

function activeEffectImmunities(target) {
    return normalizeActiveEffects(target?.activeEffects).flatMap(effect => effect.immunities ?? [])
}

function removeActiveEffectsOnIncapacitated(combatant) {
    if (!Array.isArray(combatant?.activeEffects)) return
    combatant.activeEffects = combatant.activeEffects.filter(effect => !["rage"].includes(effect.kind))
    refreshAbilityGroups(combatant)
}

function hasTrait(values = [], type = "") {
    const normalized = cleanFormula(type).toLowerCase()
    if (!normalized) return false
    return normalizeStrings(values).map(value => value.toLowerCase()).includes(normalized)
}

function mapCombatantResult(combatant) {
    return {
        id: combatant.id,
        baseId: combatant.baseId,
        name: combatant.name.replace(/\s#\d+$/, ""),
        team: combatant.team,
        maxHP: combatant.maxHP,
        currentHP: Math.max(0, combatant.currentHP),
        minHP: combatant.currentHP,
        survived: !combatant.dead && ["active", "stable"].includes(combatant.lifeState),
        fellToZero: combatant.fellToZero,
        dead: combatant.dead,
        lifeState: combatant.lifeState,
        deathSuccesses: combatant.deathSuccesses,
        deathFailures: combatant.deathFailures,
        damageDealt: combatant.damageDealt,
        damageTaken: combatant.damageTaken,
        roundsWithoutDamage: combatant.roundsWithoutDamage,
        healingDone: combatant.healingDone,
        resourcesUsed: combatant.resourcesUsed,
        resourceUses: { ...(combatant.resourceUses ?? {}) },
        turns: combatant.turns,
        roundsAlive: combatant.roundsAlive,
        kills: combatant.kills,
        firstDropRound: combatant.firstDropRound,
        actionUses: { ...combatant.actionUses },
        position: clonePosition(combatant.position),
        size: { ...combatant.size },
        movement: { ...combatant.movement },
        conditions: normalizeConditions(combatant.conditions).map(cloneCondition),
        conditionImmunities: [...(combatant.conditionImmunities ?? [])]
    }
}

function summarizeCombatants(grouped, completed) {
    return Object.values(grouped).map(rows => {
        const first = rows[0]
        return {
            id: first.baseId,
            name: first.name,
            averageRemainingHP: average(rows.map(row => row.currentHP)),
            averageHpLost: average(rows.map(row => Math.max(0, row.maxHP - row.currentHP))),
            minFinalHP: rows.length ? Math.min(...rows.map(row => row.currentHP)) : 0,
            maxFinalHP: rows.length ? Math.max(...rows.map(row => row.currentHP)) : 0,
            survivalRate: percentage(rows.filter(row => row.survived).length, rows.length),
            dropRate: percentage(rows.filter(row => row.fellToZero).length, rows.length),
            deathRate: percentage(rows.filter(row => row.dead).length, rows.length),
            survivedCount: rows.filter(row => row.survived).length,
            survivedNoDropCount: rows.filter(row => row.survived && !row.fellToZero).length,
            averageDamageDealt: average(rows.map(row => row.damageDealt)),
            averageDamageTaken: average(rows.map(row => row.damageTaken)),
            averageHealingDone: average(rows.map(row => row.healingDone)),
            averageResourcesUsed: average(rows.map(row => row.resourcesUsed)),
            averageTurns: average(rows.map(row => row.turns)),
            samples: completed
        }
    }).sort((left, right) => right.averageDamageDealt - left.averageDamageDealt)
}

function summarizeResources(results) {
    const partyResources = results.map(result => sum(result.party.map(entry => entry.resourcesUsed)))
    const partyWinResources = results
        .filter(result => result.winner === "party")
        .map(result => sum(result.party.map(entry => entry.resourcesUsed)))
    const enemyResources = results.map(result => sum(result.enemies.map(entry => entry.resourcesUsed)))
    const actionCounts = {}
    const resourceCounts = {}

    for (const result of results) {
        for (const entry of [...result.party, ...result.enemies]) {
            for (const [name, count] of Object.entries(entry.actionUses ?? {})) {
                actionCounts[name] = (actionCounts[name] ?? 0) + count
            }
            for (const [name, count] of Object.entries(entry.resourceUses ?? {})) {
                resourceCounts[name] = (resourceCounts[name] ?? 0) + count
            }
        }
    }

    return {
        averagePartyResources: average(partyResources),
        averagePartyWinResources: average(partyWinResources),
        averageEnemyResources: average(enemyResources),
        mostUsedActions: Object.entries(actionCounts)
            .sort((left, right) => right[1] - left[1])
            .slice(0, 8)
            .map(([name, count]) => ({ name, count })),
        mostUsedResources: Object.entries(resourceCounts)
            .sort((left, right) => right[1] - left[1])
            .slice(0, 8)
            .map(([name, count]) => ({ name, count }))
    }
}

function summarizeRounds(results) {
    const maxRound = Math.max(0, ...results.map(result => result.roundStats.length))
    const rows = []

    for (let round = 1; round <= maxRound; round += 1) {
        const entries = results.map(result => result.roundStats[round - 1]).filter(Boolean)
        rows.push({
            round,
            averagePartyDamage: average(entries.map(entry => entry.partyDamage)),
            averageEnemyDamage: average(entries.map(entry => entry.enemyDamage)),
            averagePartyAlive: average(entries.map(entry => entry.aliveParty)),
            averageEnemiesAlive: average(entries.map(entry => entry.aliveEnemies)),
            firstDropRate: percentage(entries.filter(entry => entry.firstPartyDrop).length, results.length)
        })
    }

    return rows
}

function summarizeWarnings(results, completed) {
    const warnings = {}
    for (const result of results) {
        for (const warning of result.warnings) warnings[warning] = (warnings[warning] ?? 0) + 1
    }

    if (completed > 0 && completed < 100) warnings["Слишком мало прогонов для стабильной статистики"] = 1

    return Object.entries(warnings)
        .sort((left, right) => right[1] - left[1])
        .slice(0, 12)
        .map(([text, count]) => ({ text, count }))
}

function selectBestPartyDebugResult(results = []) {
    const rows = Array.isArray(results) ? results.filter(Boolean) : []
    return [...rows].sort((left, right) => partySuccessScore(right) - partySuccessScore(left))[0] ?? null
}

function partySuccessScore(result = {}) {
    const party = Array.isArray(result.party) ? result.party : []
    const enemies = Array.isArray(result.enemies) ? result.enemies : []
    const partyMaxHp = sum(party.map(entry => Math.max(0, toNumber(entry.maxHP, 0))))
    const partyCurrentHp = sum(party.map(entry => Math.max(0, toNumber(entry.currentHP, 0))))
    const enemyMaxHp = sum(enemies.map(entry => Math.max(0, toNumber(entry.maxHP, 0))))
    const enemyCurrentHp = sum(enemies.map(entry => Math.max(0, toNumber(entry.currentHP, 0))))
    const survivors = party.filter(entry => entry.survived || (toNumber(entry.currentHP, 0) > 0 && entry.dead !== true)).length
    const drops = party.filter(entry => entry.fellToZero).length
    const deaths = party.filter(entry => entry.dead).length
    const partyDamage = sum(party.map(entry => toNumber(entry.damageDealt, 0)))
    const partyResources = sum(party.map(entry => toNumber(entry.resourcesUsed, 0)))
    const enemyDamageTaken = Math.max(0, enemyMaxHp - enemyCurrentHp)
    const hpRatio = partyMaxHp > 0 ? partyCurrentHp / partyMaxHp : 0

    return (result.winner === "party" ? 1_000_000 : result.timeout ? 100_000 : 0)
        + survivors * 25_000
        + hpRatio * 10_000
        + partyCurrentHp * 100
        + enemyDamageTaken * 25
        + partyDamage * 5
        - drops * 4_000
        - deaths * 8_000
        - partyResources * 100
        - toNumber(result.rounds, 0)
}

function rateDanger({ partyWinRate, tpkRate, deathRate, dropRate, averageRemainingHpRatio, durationSpread, timeoutRate }) {
    let label = "Умеренно"
    let score = 35

    score += tpkRate * 0.45
    score += deathRate * 0.25
    score += dropRate * 0.16
    score += (100 - partyWinRate) * 0.32
    score += Math.min(20, durationSpread * 1.5)
    score += timeoutRate * 0.1
    score += Math.max(0, 45 - averageRemainingHpRatio * 100) * 0.25

    const instability = Math.min(100, Math.abs(50 - partyWinRate) < 20 ? 65 + durationSpread : 25 + durationSpread)

    if (partyWinRate >= 90 && dropRate < 15 && tpkRate < 3) label = "Безопасно"
    else if (partyWinRate >= 70 && tpkRate < 10) label = "Умеренно"
    else if (partyWinRate >= 55 && (dropRate >= 35 || deathRate >= 15)) label = "Опасно"
    else if (tpkRate >= 25 || deathRate >= 35) label = "Смертельно"
    else if (partyWinRate < 45 && tpkRate >= 20) label = "Раздавит"
    if (instability >= 70 && partyWinRate > 35 && partyWinRate < 75) label = "Нестабильно"

    return {
        label,
        score: clampInteger(score, 0, 100, 50),
        instability: clampInteger(instability, 0, 100, 0),
        notes: [
            `Победа группы: ${formatPercent(partyWinRate)}`,
            `TPK: ${formatPercent(tpkRate)}`,
            `Падения: ${formatPercent(dropRate)}`
        ]
    }
}

function averageRemainingHpRatio(results) {
    const ratios = []
    for (const result of results) {
        const maxHp = sum(result.party.map(entry => entry.maxHP))
        const hp = sum(result.party.map(entry => Math.max(0, entry.currentHP)))
        ratios.push(maxHp > 0 ? hp / maxHp : 0)
    }
    return average(ratios)
}

function groupByBaseId(rows) {
    const grouped = {}
    for (const row of rows) {
        grouped[row.baseId] ??= []
        grouped[row.baseId].push(row)
    }
    return grouped
}

function countByName(rows) {
    const counts = {}
    for (const row of rows) counts[row.name] = (counts[row.name] ?? 0) + 1
    return counts
}

function topCount(counts) {
    const [name, count] = Object.entries(counts).sort((left, right) => right[1] - left[1])[0] ?? ["", 0]
    return { name, count }
}

function mostCommonNumber(values) {
    const counts = {}
    for (const value of values) counts[value] = (counts[value] ?? 0) + 1
    const [value] = Object.entries(counts).sort((left, right) => right[1] - left[1])[0] ?? [0]
    return Number(value)
}

function average(values) {
    const safeValues = values.filter(value => Number.isFinite(value))
    return safeValues.length ? sum(safeValues) / safeValues.length : 0
}

function median(values) {
    const sorted = values.filter(value => Number.isFinite(value)).sort((left, right) => left - right)
    if (!sorted.length) return 0
    const middle = Math.floor(sorted.length / 2)
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function spread(values) {
    if (!values.length) return 0
    return Math.max(...values) - Math.min(...values)
}

function sum(values) {
    return values.reduce((total, value) => total + (Number(value) || 0), 0)
}

function percentage(value, total) {
    return total > 0 ? (value / total) * 100 : 0
}

function formatPercent(value) {
    return `${Math.round(value)}%`
}

function toNumber(value, fallback = 0) {
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : fallback
}

function clampInteger(value, min, max, fallback = min) {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return fallback
    return Math.min(max, Math.max(min, Math.floor(numeric)))
}

function cleanFormula(value) {
    return String(value ?? "").trim()
}

function averageFormula(formula) {
    const text = cleanFormula(formula)
    if (!text) return 0

    const normalized = text
        .replace(/\[[^\]]+\]/g, "")
        .replace(/−/g, "-")
        .replace(/\s+/g, "")
    const parts = normalized.match(/[+-]?[^+-]+/g) ?? []
    let total = 0

    for (const part of parts) {
        const sign = part.startsWith("-") ? -1 : 1
        const unsigned = part.replace(/^[+-]/, "")
        const diceMatch = /^(\d*)d(\d+)$/i.exec(unsigned)
        if (diceMatch) {
            const count = clampInteger(diceMatch[1] || 1, 1, 200, 1)
            const sides = clampInteger(diceMatch[2], 1, 1000, 6)
            total += sign * count * ((sides + 1) / 2)
            continue
        }

        const numeric = Number(unsigned)
        if (Number.isFinite(numeric)) total += sign * numeric
    }

    return Math.max(0, total)
}

function normalizeStrings(values) {
    if (!Array.isArray(values)) return []
    return values.map(value => String(value ?? "").trim()).filter(Boolean)
}

const CONDITION_IDS = new Set([
    "blinded", "charmed", "deafened", "exhaustion", "frightened",
    "grappled", "incapacitated", "invisible", "paralyzed", "petrified",
    "poisoned", "prone", "restrained", "stunned", "unconscious"
])

function normalizeConditionId(value) {
    const id = cleanFormula(value).toLowerCase().replace(/[\s_]+/g, "-")
    return CONDITION_IDS.has(id) ? id : ""
}

function normalizeConditionEndSave(value) {
    if (!value || typeof value !== "object") return null
    const ability = cleanFormula(value.ability).toLowerCase()
    const dc = toNumber(value.dc, 0)
    return ability && dc > 0 ? { ability, dc } : null
}

function normalizeConditionPayload(value) {
    const row = value && typeof value === "object" ? value : { id: value }
    const rawId = cleanFormula(row.id ?? row.condition).toLowerCase().replace(/[\s_]+/g, "-")
    const id = normalizeConditionId(rawId)
    if (!rawId) return null
    const durationRounds = clampInteger(row.remainingRounds ?? row.durationRounds, 0, 100, 0)
    return {
        id: id || rawId,
        level: id === "exhaustion" ? clampInteger(row.level, 1, 6, 1) : 1,
        durationRounds,
        remainingRounds: durationRounds,
        endSave: normalizeConditionEndSave(row.endSave),
        supported: row.supported !== false && Boolean(id)
    }
}

function cloneConditionPayload(payload) {
    return { ...payload, endSave: payload.endSave ? { ...payload.endSave } : null }
}

function normalizeConditions(values) {
    const rows = Array.isArray(values) ? values : []
    return rows.map(value => {
        const row = value && typeof value === "object" ? value : { id: value }
        const rawId = cleanFormula(row.id ?? row.condition).toLowerCase().replace(/[\s_]+/g, "-")
        const id = normalizeConditionId(rawId)
        if (!rawId) return null
        return {
            id: id || rawId,
            level: id === "exhaustion" ? clampInteger(row.level, 1, 6, 1) : 1,
            sourceCombatantId: cleanFormula(row.sourceCombatantId),
            sourceActionId: cleanFormula(row.sourceActionId),
            durationRounds: clampInteger(row.durationRounds ?? row.remainingRounds, 0, 100, 0),
            remainingRounds: clampInteger(row.remainingRounds ?? row.durationRounds, 0, 100, 0),
            endSave: normalizeConditionEndSave(row.endSave),
            supported: row.supported !== false && Boolean(id)
        }
    }).filter(Boolean)
}

function hasCondition(combatant, id) {
    return normalizeConditions(combatant?.conditions).some(condition => condition.id === id)
}

function conditionSources(combatant, id) {
    return normalizeConditions(combatant?.conditions)
        .filter(condition => condition.id === id)
        .map(condition => condition.sourceCombatantId)
        .filter(Boolean)
}

function canTargetUnderConditions(actor, target) {
    return !conditionSources(actor, "charmed").some(sourceId => sourceId === target?.id || sourceId === target?.baseId)
}

function canMoveCloserUnderConditions(actor, target, nextPosition) {
    if (!actor?.position || !target?.position || !nextPosition) return true
    const sources = conditionSources(actor, "frightened")
    if (!sources.some(sourceId => sourceId === target.id || sourceId === target.baseId)) return true
    const before = distanceBetweenCombatantsFeet(actor, target)
    const after = distanceBetweenCombatantsFeet({ ...actor, position: nextPosition }, target)
    return after >= before - 0.001
}

function getExhaustionLevel(combatant) {
    return normalizeConditions(combatant?.conditions).find(condition => condition.id === "exhaustion")?.level ?? 0
}

function syncExhaustionState(combatant) {
    if (!combatant) return
    const baseMaxHP = clampInteger(combatant.baseMaxHP ?? combatant.maxHP, 1, 9999, combatant.maxHP || 1)
    combatant.baseMaxHP = baseMaxHP
    combatant.maxHP = getExhaustionLevel(combatant) >= 4 ? Math.max(1, Math.floor(baseMaxHP / 2)) : baseMaxHP
    combatant.currentHP = Math.min(combatant.currentHP, combatant.maxHP)
    if (getExhaustionLevel(combatant) >= 6) {
        combatant.dead = true
        combatant.lifeState = "dead"
    }
}

function clearTransientConditionsOnDeath(combatant) {
    combatant.conditions = normalizeConditions(combatant?.conditions).filter(condition => (
        condition.id === "petrified" || (condition.id !== "unconscious" && condition.durationRounds <= 0)
    ))
}

function cloneCondition(condition) {
    return {
        ...condition,
        endSave: condition.endSave ? { ...condition.endSave } : null
    }
}

function uniqueStrings(values) {
    return [...new Set(values.filter(Boolean))]
}

function createSpawnPosition(combatant, index = 0, rng = Math.random, options = {}) {
    const spawnCenterX = toNumber(options.spawnCenterX, 50)
    const spawnCenterY = toNumber(options.spawnCenterY, 50)
    const spawnRadius = Math.max(0, toNumber(options.spawnRadiusCells, 30))
    const angle = (rng() * Math.PI * 2) + (index * 2.399963229728653)
    const radius = rng() * spawnRadius
    const center = {
        x: spawnCenterX + Math.cos(angle) * radius,
        y: spawnCenterY + Math.sin(angle) * radius
    }
    return quantizePosition({
        x: center.x - (combatant.size?.width ?? 1) / 2,
        y: center.y - (combatant.size?.height ?? 1) / 2
    })
}

function getMovementCells(actor) {
    const exhaustion = getExhaustionLevel(actor)
    if (exhaustion >= 5 || hasCondition(actor, "grappled") || hasCondition(actor, "restrained") || hasCondition(actor, "stunned") || hasCondition(actor, "paralyzed") || hasCondition(actor, "petrified") || hasCondition(actor, "unconscious")) return 0
    let base = Math.max(0, toNumber(actor?.speed, 0) / 5)
    if (exhaustion >= 2) base = Math.floor(base / 2)
    return hasCondition(actor, "prone") ? Math.floor(base / 2) : base
}

function positionsDiffer(left, right) {
    return Math.abs((left?.x ?? 0) - (right?.x ?? 0)) > 0.001
        || Math.abs((left?.y ?? 0) - (right?.y ?? 0)) > 0.001
}

function combatantCenter(combatant) {
    return {
        x: (combatant?.position?.x ?? 0) + (combatant?.size?.width ?? 1) / 2,
        y: (combatant?.position?.y ?? 0) + (combatant?.size?.height ?? 1) / 2
    }
}

function distanceBetweenCombatantsFeet(left, right) {
    return distanceBetweenAreasFeet(left, right)
}

function distanceBetweenAreasFeet(left, right) {
    if (!left?.position || !right?.position) return 0
    const leftRight = left.position.x + (left.size?.width ?? 1) - 1
    const rightRight = right.position.x + (right.size?.width ?? 1) - 1
    const leftBottom = left.position.y + (left.size?.height ?? 1) - 1
    const rightBottom = right.position.y + (right.size?.height ?? 1) - 1
    const dx = Math.max(0, right.position.x - leftRight, left.position.x - rightRight)
    const dy = Math.max(0, right.position.y - leftBottom, left.position.y - rightBottom)
    return Math.max(dx, dy) * 5
}

function isWithinFeet(actor, target, rangeFeet) {
    return distanceBetweenCombatantsFeet(actor, target) <= Math.max(0, rangeFeet) + 0.001
}

function isCombatantInEffectArea(source, target, effect = {}) {
    const radius = toNumber(effect.auraRadius ?? effect.auraRadiusFeet, 0)
    if (radius <= 0) return true
    return distanceBetweenCombatantsFeet(source, target) <= radius + 0.001
}

function hasAreaTemplate(action) {
    return Boolean(getAreaShape(action)) && getActionAreaSizeFeet(action) > 0
}

function isSourceAreaTemplate(action) {
    const origin = cleanFormula(action?.areaOrigin ?? action?.templateOrigin ?? "").toLowerCase()
    return origin === "self" || origin === "source"
}

function getAreaShape(action) {
    const shape = cleanFormula(action?.aoeShape ?? "").toLowerCase()
    if (shape === "circle" || shape === "radius") return "sphere"
    if (shape === "square") return "cube"
    return ["sphere", "cylinder", "cube", "cone", "line"].includes(shape) ? shape : ""
}

function getActionAreaSizeFeet(action) {
    return Math.max(0, toNumber(action?.areaSize, 0) || (action?.isAoE ? toNumber(action?.range, 0) : 0))
}

function chooseAreaTemplatePlacement(actor, action, candidates = [], state = null, areaMembers = candidates) {
    const shape = getAreaShape(action)
    if (!shape || !actor?.position) return null
    const targets = candidates.filter(target => target?.position)
    const members = areaMembers.filter(target => target?.position)
    if (!targets.length || !members.length) return null

    const placements = shape === "cone" || shape === "line"
        ? buildDirectionalTemplatePlacements(actor, action, targets)
        : buildCenteredTemplatePlacements(actor, action, targets)

    const ranked = placements
        .map(placement => ({
            ...placement,
            targets: members
                .filter(target => combatantIntersectsTemplate(target, placement)),
        }))
        .filter(placement => placement.targets.some(target => target.team !== actor.team))
        .map(placement => ({
            ...placement,
            score: sum(placement.targets.map(target => scoreAreaPlacementTarget(actor, action, target, state)))
        }))
        .sort((left, right) => right.score - left.score || right.targets.length - left.targets.length)

    return ranked[0] ?? null
}

function chooseSourceAreaTemplatePlacement(actor, action, candidates = [], state = null, areaMembers = candidates) {
    const shape = getAreaShape(action)
    if (!shape || !actor?.position) return null
    const targets = areaMembers
        .filter(target => target?.position && combatantIntersectsSourceArea(actor, target, action))
        .sort((left, right) => scoreAreaPlacementTarget(actor, action, right, state) - scoreAreaPlacementTarget(actor, action, left, state))
    if (!targets.some(target => target.team !== actor.team)) return null
    return {
        shape,
        sizeCells: getActionAreaSizeFeet(action) / 5,
        source: true,
        origin: combatantCenter(actor),
        targets
    }
}

function scoreAreaPlacementTarget(actor, action, target, state = null) {
    const score = Math.max(1, scoreTargetChoice(action, state?.round ?? 1, target, state?.options ?? {}))
    return target.team === actor.team ? -score : score
}

function buildCenteredTemplatePlacements(actor, action, targets = []) {
    const shape = getAreaShape(action)
    const sizeCells = getActionAreaSizeFeet(action) / 5
    return targets
        .filter(target => isWithinFeet(actor, target, getActionRangeFeet(action)))
        .map(target => ({
            shape,
            sizeCells,
            center: combatantCenter(target)
        }))
}

function buildDirectionalTemplatePlacements(actor, action, targets = []) {
    const shape = getAreaShape(action)
    const sizeCells = getActionAreaSizeFeet(action) / 5
    const widthCells = Math.max(1, toNumber(action?.areaWidth, 5) / 5)
    const origins = combatantGridIntersections(actor)
    const placements = []
    for (const origin of origins) {
        for (const target of targets) {
            const targetCenter = combatantCenter(target)
            const vector = normalizeVector({ x: targetCenter.x - origin.x, y: targetCenter.y - origin.y })
            placements.push({
                shape,
                sizeCells,
                widthCells,
                angleRadians: getConeAngleRadians(action),
                origin,
                direction: vector
            })
        }
    }
    return placements
}

function combatantIntersectsTemplate(target, template) {
    for (const cell of combatantCells(target)) {
        if (estimateCellTemplateCoverage(cell, template) > 0.5) return true
    }
    return false
}

function combatantIntersectsSourceArea(source, target, action) {
    return distanceBetweenCombatantsFeet(source, target) <= getActionAreaSizeFeet(action) + 0.001
}

function estimateCellTemplateCoverage(cell, template) {
    const samples = 10
    let hits = 0
    for (let y = 0; y < samples; y += 1) {
        for (let x = 0; x < samples; x += 1) {
            const point = {
                x: cell.x + (x + 0.5) / samples,
                y: cell.y + (y + 0.5) / samples
            }
            if (templateContainsPoint(template, point)) hits += 1
        }
    }
    return hits / (samples * samples)
}

function templateContainsPoint(template, point) {
    if (template.shape === "sphere" || template.shape === "cylinder") {
        return Math.hypot(point.x - template.center.x, point.y - template.center.y) <= template.sizeCells + 0.001
    }
    if (template.shape === "cube") {
        const half = template.sizeCells / 2
        return Math.abs(point.x - template.center.x) <= half + 0.001
            && Math.abs(point.y - template.center.y) <= half + 0.001
    }
    if (template.shape === "cone") {
        const dx = point.x - template.origin.x
        const dy = point.y - template.origin.y
        const distance = Math.hypot(dx, dy)
        if (distance <= 0.001) return true
        if (distance > template.sizeCells + 0.001) return false
        const dot = ((dx / distance) * template.direction.x) + ((dy / distance) * template.direction.y)
        return Math.acos(Math.max(-1, Math.min(1, dot))) <= (template.angleRadians / 2) + 0.001
    }
    if (template.shape === "line") {
        const dx = point.x - template.origin.x
        const dy = point.y - template.origin.y
        const projection = dx * template.direction.x + dy * template.direction.y
        if (projection < -0.001 || projection > template.sizeCells + 0.001) return false
        const perpendicular = Math.abs(dx * template.direction.y - dy * template.direction.x)
        return perpendicular <= (template.widthCells / 2) + 0.001
    }
    return false
}

function getConeAngleRadians(action) {
    const explicit = toNumber(action?.aoeAngle, 0)
    if (explicit > 0) return explicit * Math.PI / 180
    return 2 * Math.atan(0.5)
}

function combatantCells(combatant) {
    if (!combatant?.position) return []
    const width = Math.max(1, Math.round(toNumber(combatant.size?.width, 1)))
    const height = Math.max(1, Math.round(toNumber(combatant.size?.height, 1)))
    const cells = []
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            cells.push({ x: combatant.position.x + x, y: combatant.position.y + y })
        }
    }
    return cells
}

function combatantGridIntersections(combatant) {
    if (!combatant?.position) return []
    const position = quantizePosition(combatant.position)
    const width = Math.max(1, Math.round(toNumber(combatant.size?.width, 1)))
    const height = Math.max(1, Math.round(toNumber(combatant.size?.height, 1)))
    const points = []
    for (let y = 0; y <= height; y += 1) {
        for (let x = 0; x <= width; x += 1) {
            points.push({ x: position.x + x, y: position.y + y })
        }
    }
    return points
}

function chooseTacticalMovementPosition(state, actor, target, rangeFeet, movementCells, action = null, directPosition = null) {
    const startPosition = quantizePosition(actor?.position)
    const direct = quantizePosition(directPosition ?? moveTowardRange(actor, target, rangeFeet / 5, movementCells))
    const rows = buildMovementCandidatePositions(startPosition, movementCells, direct)
        .map(position => scoreMovementPosition(state, actor, target, rangeFeet, action, position, direct))
        .sort((left, right) => right.score - left.score || (sameGridPosition(right.position, direct) ? 1 : 0) - (sameGridPosition(left.position, direct) ? 1 : 0))
    const best = rows[0] ?? scoreMovementPosition(state, actor, target, rangeFeet, action, direct, direct)
    const directRow = rows.find(row => sameGridPosition(row.position, direct)) ?? scoreMovementPosition(state, actor, target, rangeFeet, action, direct, direct)
    return {
        ...best,
        directScore: directRow.score,
        changed: !sameGridPosition(best.position, direct)
    }
}

function buildMovementCandidatePositions(startPosition, movementCells, directPosition) {
    const steps = Math.floor(Math.max(0, movementCells))
    const positions = new Map()
    const add = position => {
        const normalized = quantizePosition(position)
        positions.set(`${normalized.x}:${normalized.y}`, normalized)
    }
    add(startPosition)
    add(directPosition)
    for (let x = startPosition.x - steps; x <= startPosition.x + steps; x += 1) {
        for (let y = startPosition.y - steps; y <= startPosition.y + steps; y += 1) {
            if (Math.max(Math.abs(x - startPosition.x), Math.abs(y - startPosition.y)) > steps) continue
            add({ x, y })
        }
    }
    return [...positions.values()]
}

function scoreMovementPosition(state, actor, target, rangeFeet, action, position, directPosition) {
    const probe = { ...actor, position: quantizePosition(position) }
    if (doesMovementPositionOverlapCombatant(state, actor, probe)) {
        return {
            position: probe.position,
            score: -Infinity,
            targetScore: -Infinity,
            auraScore: 0,
            incomingDamage: 0
        }
    }
    const startDistance = distanceBetweenCombatantsFeet(actor, target)
    const targetDistance = distanceBetweenCombatantsFeet(probe, target)
    const canAffect = targetDistance <= Math.max(0, rangeFeet) + 0.001
    const approachGain = Math.max(0, startDistance - targetDistance)
    const aggression = getCombatantAggressionProfile(actor)
    const holdBonus = !canAffect && sameGridPosition(probe.position, actor.position)
        ? 40 * aggression.holdBonusMultiplier
        : 0
    const forcedApproachBonus = aggression.forceApproach && !canAffect && approachGain > 0 ? 1_000_000 + approachGain : 0
    const targetScore = canAffect
        ? (aggression.forceApproach ? 2_000_000 : 100000) - targetDistance
        : (approachGain * 2 * aggression.approachMultiplier) + forcedApproachBonus
    const intelligenceScale = getTacticalIntelligenceScale(state?.options ?? {}, actor)
    const auraScore = scoreAuraBenefitsAtPosition(state, actor, probe) * (0.2 + (intelligenceScale * 0.8))
    const incomingDamage = estimateIncomingDamageAtPosition(state, actor, probe, action)
    const riskScale = (0.45 + (intelligenceScale * 1.75)) * aggression.riskMultiplier
    const directBias = sameGridPosition(probe.position, directPosition) ? 2 : -gridDistanceCells(probe.position, directPosition) * 0.25

    return {
        position: probe.position,
        score: targetScore + auraScore + holdBonus - (incomingDamage * riskScale) + directBias,
        targetScore,
        auraScore,
        incomingDamage
    }
}

function getCombatantAggressionProfile(combatant) {
    const streak = Math.max(0, Math.floor(toNumber(combatant?.roundsWithoutDamage, 0)))
    if (streak >= 5) {
        return {
            streak,
            approachMultiplier: 10,
            holdBonusMultiplier: 0,
            riskMultiplier: 0.02,
            damageScoreMultiplier: 4,
            forceApproach: true
        }
    }
    if (streak >= 4) {
        return {
            streak,
            approachMultiplier: 5,
            holdBonusMultiplier: 0.1,
            riskMultiplier: 0.25,
            damageScoreMultiplier: 2.5,
            forceApproach: false
        }
    }
    if (streak >= 3) {
        return {
            streak,
            approachMultiplier: 2.5,
            holdBonusMultiplier: 0.5,
            riskMultiplier: 1,
            damageScoreMultiplier: 1.5,
            forceApproach: false
        }
    }
    return {
        streak,
        approachMultiplier: 1,
        holdBonusMultiplier: 1,
        riskMultiplier: 1,
        damageScoreMultiplier: 1,
        forceApproach: false
    }
}

function doesMovementPositionOverlapCombatant(state, actor, probe) {
    return (state?.combatants ?? [])
        .filter(entry => entry !== actor && !entry.dead && entry.currentHP > 0)
        .some(entry => combatantAreasOverlap(probe, entry))
}

function combatantAreasOverlap(left, right) {
    if (!left?.position || !right?.position) return false
    const leftRight = left.position.x + (left.size?.width ?? 1)
    const rightRight = right.position.x + (right.size?.width ?? 1)
    const leftBottom = left.position.y + (left.size?.height ?? 1)
    const rightBottom = right.position.y + (right.size?.height ?? 1)
    return left.position.x < rightRight
        && leftRight > right.position.x
        && left.position.y < rightBottom
        && leftBottom > right.position.y
}

function scoreAuraBenefitsAtPosition(state, actor, probe) {
    const saveThreat = hasEnemySaveDamageThreat(state, actor)
    let score = 0
    for (const provider of state?.combatants ?? []) {
        if (provider.team !== actor.team) continue
        if (provider.dead || provider.currentHP <= 0) continue
        const providerProbe = provider === actor ? { ...provider, position: probe.position } : provider

        for (const effect of normalizePassiveEffects(provider.passiveEffects)) {
            if (!isCombatantInEffectArea(providerProbe, probe, effect)) continue
            if (effect.saveBonusFormula) score += averageFormula(effect.saveBonusFormula) * (saveThreat ? 60 : 15)
        }

        for (const effect of normalizeActiveEffects(provider.activeEffects)) {
            if (!isCombatantInEffectArea(providerProbe, probe, effect)) continue
            if (effect.endOfTurnTempHpFormula) {
                score += Math.max(0, averageFormula(effect.endOfTurnTempHpFormula) - toNumber(actor.tempHP, 0)) * 8
            }
            if (effect.saveBonusFormula) score += averageFormula(effect.saveBonusFormula) * (saveThreat ? 45 : 12)
        }
    }
    return score
}

function hasEnemySaveDamageThreat(state, actor) {
    return aliveOpponentsFor(state, actor).some(enemy => enemy.actions
        .some(action => action.disabled !== true && action.type === "save" && action.averageDamage > 0))
}

function estimateIncomingDamageAtPosition(state, actor, probe, plannedAction = null) {
    return sum(aliveOpponentsFor(state, actor).map(enemy => Math.max(0, ...enemy.actions
        .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect")
        .filter(action => action !== plannedAction)
        .filter(action => canEnemyActionThreatenPosition(enemy, action, probe))
        .map(action => expectedDamageAtPosition(state, actor, probe, action)))))
}

function canEnemyActionThreatenPosition(enemy, action, probe) {
    const movementFeet = getMovementCells(enemy) * 5
    const distance = distanceBetweenCombatantsFeet(enemy, probe)
    const actionRange = getActionRangeFeet(action)
    if (hasAreaTemplate(action)) {
        const shape = getAreaShape(action)
        const areaSize = getActionAreaSizeFeet(action)
        if (shape === "cone" || shape === "line") {
            return distance <= movementFeet + Math.max(actionRange, areaSize) + 0.001
        }
        const reach = isSourceAreaTemplate(action)
            ? areaSize
            : actionRange + areaSize
        return distance <= movementFeet + reach + 0.001
    }
    return distance <= movementFeet + actionRange + 0.001
}

function expectedDamageAtPosition(state, actor, probe, action) {
    if (action.type !== "save") return expectedDamageAgainstTargets(action, [probe], state?.options ?? {})
    const ability = action.saveAbility || "dex"
    const auraBonus = estimatePassiveSaveAuraBonusAtPosition(state, actor, probe, ability)
    const baseBonus = toNumber(probe.saveBonuses?.[ability], toNumber(probe.abilityMods?.[ability], 0))
    const adjustedProbe = {
        ...probe,
        saveBonuses: {
            ...(probe.saveBonuses ?? {}),
            [ability]: baseBonus + auraBonus
        }
    }
    return expectedDamageAgainstTargets(action, [adjustedProbe], state?.options ?? {})
}

function estimatePassiveSaveAuraBonusAtPosition(state, actor, probe, ability) {
    const bonuses = []
    for (const provider of state?.combatants ?? []) {
        if (provider.team !== actor.team) continue
        if (provider.dead || provider.currentHP <= 0) continue
        const providerProbe = provider === actor ? { ...provider, position: probe.position } : provider
        for (const effect of normalizePassiveEffects(provider.passiveEffects)) {
            if (!effect.saveBonusFormula) continue
            if (effect.saveAbilities.length && !effect.saveAbilities.includes(ability)) continue
            if (!isCombatantInEffectArea(providerProbe, probe, effect)) continue
            bonuses.push({ kind: effect.kind, amount: averageFormula(effect.saveBonusFormula) })
        }
    }
    const auraOfProtection = Math.max(0, ...bonuses.filter(entry => entry.kind === "aura-of-protection").map(entry => entry.amount))
    return auraOfProtection + sum(bonuses.filter(entry => entry.kind !== "aura-of-protection").map(entry => entry.amount))
}

function sameGridPosition(left, right) {
    return Math.abs((left?.x ?? 0) - (right?.x ?? 0)) < 0.001
        && Math.abs((left?.y ?? 0) - (right?.y ?? 0)) < 0.001
}

function gridDistanceCells(left, right) {
    return Math.max(Math.abs((left?.x ?? 0) - (right?.x ?? 0)), Math.abs((left?.y ?? 0) - (right?.y ?? 0)))
}

function moveTowardRange(actor, target, desiredDistanceCells, movementCells) {
    let position = quantizePosition(actor.position)
    const steps = Math.floor(Math.max(0, movementCells))
    const desiredFeet = Math.max(0, desiredDistanceCells) * 5
    for (let step = 0; step < steps; step += 1) {
        const probe = { ...actor, position }
        if (distanceBetweenCombatantsFeet(probe, target) <= desiredFeet + 0.001) break
        const delta = gridDeltaFromVector(vectorTowardCombatantArea(probe, target))
        if (!delta.x && !delta.y) break
        const nextPosition = {
            x: position.x + delta.x,
            y: position.y + delta.y
        }
        if (distanceBetweenCombatantsFeet({ ...actor, position: nextPosition }, target) > distanceBetweenCombatantsFeet(probe, target) + 0.001) break
        position = nextPosition
    }
    return position
}

function vectorTowardCombatantArea(actor, target) {
    const from = combatantCenter(actor)
    const targetLeft = target?.position?.x ?? from.x
    const targetTop = target?.position?.y ?? from.y
    const targetRight = targetLeft + (target?.size?.width ?? 1)
    const targetBottom = targetTop + (target?.size?.height ?? 1)
    const closest = {
        x: Math.min(Math.max(from.x, targetLeft), targetRight),
        y: Math.min(Math.max(from.y, targetTop), targetBottom)
    }
    return normalizeVector({ x: closest.x - from.x, y: closest.y - from.y })
}

function moveAwayFromEnemies(actor, enemies = [], movementCells = 0) {
    if (!actor?.position || movementCells <= 0) return clonePosition(actor?.position)
    let position = quantizePosition(actor.position)
    const steps = Math.floor(Math.max(0, movementCells))
    for (let step = 0; step < steps; step += 1) {
        const direction = gridDeltaAwayFromEnemies({ ...actor, position }, enemies)
        if (!direction.x && !direction.y) break
        position = {
            x: position.x + direction.x,
            y: position.y + direction.y
        }
    }
    return position
}

function gridDeltaAwayFromEnemies(actor, enemies = []) {
    const actorCenter = combatantCenter(actor)
    const vector = enemies.reduce((total, enemy) => {
        const enemyCenter = combatantCenter(enemy)
        return {
            x: total.x + (actorCenter.x - enemyCenter.x),
            y: total.y + (actorCenter.y - enemyCenter.y)
        }
    }, { x: 0, y: 0 })
    return gridDeltaFromVector(vector.x || vector.y ? vector : { x: actor.team === "party" ? -1 : 1, y: 0 })
}

function gridDeltaFromVector(vector = {}) {
    return {
        x: Math.sign(toNumber(vector.x, 0)),
        y: Math.sign(toNumber(vector.y, 0))
    }
}

function normalizeVector(vector) {
    const length = Math.hypot(vector.x, vector.y)
    if (!length) return { x: 1, y: 0 }
    return { x: vector.x / length, y: vector.y / length }
}

function closestCombatant(actor, targets = []) {
    return [...targets].sort((left, right) => distanceBetweenCombatantsFeet(actor, left) - distanceBetweenCombatantsFeet(actor, right))[0] ?? null
}

function choosePrimitiveTarget(targets = []) {
    return [...targets]
        .sort((left, right) => primitiveTankScore(right) - primitiveTankScore(left) || String(left.name ?? "").localeCompare(String(right.name ?? "")))[0] ?? null
}

function primitiveTankScore(target) {
    return (toNumber(target?.maxHP, 0) * 2)
        + toNumber(target?.currentHP, 0)
        + (getArmorClass(target) * 5)
}

function getActionRangeFeet(action) {
    if (!action) return 5
    const attack = action.attacks?.[0] ?? action
    const tags = getActionTagSet(action, attack)
    if (tags.has("melee") || tags.has("mwak") || tags.has("msak")) return getAttackReachFeet(action, attack)
    return Math.max(0, toNumber(action.range, 5))
}

function getAttackReachFeet(action, attackPart = action) {
    return Math.max(5, toNumber(attackPart?.reach ?? action?.reach, inferReachFromTags([...(action?.tags ?? []), ...(attackPart?.tags ?? [])], 5, "attack")))
}

function getMeleeThreatReachFeet(actor) {
    return Math.max(0, ...getMeleeAttackPairs(actor).map(({ action, attack }) => getAttackReachFeet(action, attack)))
}

function getOpportunityThreatReachFeet(actor) {
    return Math.max(0, ...getOpportunityAttackPairs(actor).map(({ action, attack }) => getAttackReachFeet(action, attack)))
}

function getThreatEnvelopeFeet(actor, options = {}) {
    return getMeleeThreatReachFeet(actor) + (Math.max(0, toNumber(actor?.speed, 0)) * Math.max(0, toNumber(options.threatMovementMultiplier, 1)))
}

function getMeleeAttackPairs(actor) {
    return (actor?.actions ?? [])
        .filter(action => action.disabled !== true && action.type === "attack")
        .flatMap(action => (action.attacks?.length ? action.attacks : [action]).map(attack => ({ action, attack })))
        .filter(({ action, attack }) => {
            const tags = getActionTagSet(action, attack)
            return tags.has("melee") || tags.has("mwak") || tags.has("msak") || (!tags.has("ranged") && !tags.has("rwak") && !tags.has("rsak"))
        })
}

function getBestOpportunityAttack(actor) {
    return getOpportunityAttackPairs(actor)
        .sort((left, right) => attackDamageAverage(right.attack) - attackDamageAverage(left.attack))[0] ?? null
}

function getOpportunityAttackPairs(actor) {
    return getMeleeAttackPairs(actor)
        .filter(({ action, attack }) => isOpportunityAttackEligible(action, attack))
}

function isOpportunityAttackEligible(action, attack) {
    if (action?.type !== "attack") return false
    const tags = getActionTagSet(action, attack)
    if (tags.has("spell") || tags.has("cantrip") || tags.has("msak") || tags.has("rsak")) return false
    return true
}

function estimateOpportunityDropChance(attacker, target) {
    const pair = getBestOpportunityAttack(attacker)
    if (!pair) return 0
    const hitChance = attackHitChance(pair.attack.attackBonus ?? pair.action.attackBonus, target)
    const damageChance = damageAtLeastChance(pair.attack.damageFormula || pair.action.damageFormula || "1d6", Math.max(1, target.currentHP + target.tempHP))
    return hitChance * damageChance
}

function damageAtLeastChance(formula, threshold) {
    const exact = damageFormulaAtLeastProbability(formula, threshold)
    if (Number.isFinite(exact)) return exact

    const average = averageFormula(formula)
    if (average <= 0) return 0
    if (average >= threshold) return 1
    return Math.max(0, Math.min(1, average / threshold))
}

function damageFormulaAtLeastProbability(formula, threshold) {
    const parsed = parseDamageProbabilityFormula(formula)
    if (!parsed) return NaN

    let distribution = new Map([[parsed.constant, 1]])
    for (const die of parsed.dice) {
        for (let index = 0; index < die.count; index += 1) {
            if (distribution.size * die.sides > 100000) return NaN
            const next = new Map()
            for (const [sumValue, probability] of distribution.entries()) {
                for (let face = 1; face <= die.sides; face += 1) {
                    const nextValue = sumValue + die.sign * face
                    next.set(nextValue, (next.get(nextValue) ?? 0) + probability / die.sides)
                }
            }
            distribution = next
        }
    }

    let chance = 0
    for (const [sumValue, probability] of distribution.entries()) {
        if (Math.floor(Math.max(0, sumValue)) >= threshold) chance += probability
    }
    return Math.max(0, Math.min(1, chance))
}

function parseDamageProbabilityFormula(formula) {
    const text = cleanFormula(formula)
    if (!text) return null
    const normalized = text
        .replace(/\[[^\]]+\]/g, "")
        .replace(/−/g, "-")
        .replace(/\s+/g, "")
    const parts = normalized.match(/[+-]?[^+-]+/g) ?? []
    if (!parts.length) return null

    const dice = []
    let constant = 0
    for (const part of parts) {
        const sign = part.startsWith("-") ? -1 : 1
        const unsigned = part.replace(/^[+-]/, "")
        const diceMatch = /^(\d*)d(\d+)$/i.exec(unsigned)
        if (diceMatch) {
            const rawCount = Number(diceMatch[1] || 1)
            const rawSides = Number(diceMatch[2])
            if (!Number.isFinite(rawCount) || !Number.isFinite(rawSides) || rawCount < 1 || rawSides < 1) return null
            if (rawCount > 80 || rawSides > 200) return null
            const count = clampInteger(rawCount, 1, 80, 1)
            const sides = clampInteger(rawSides, 1, 200, 6)
            dice.push({ count, sides, sign })
            continue
        }

        const numeric = Number(unsigned)
        if (!Number.isFinite(numeric)) return null
        constant += sign * numeric
    }

    return { constant, dice }
}

function formatCoord(value) {
    return Number.isFinite(Number(value)) ? Number(value).toFixed(1).replace(/\.0$/, "") : "0"
}

function createId(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

function opposingTeam(team) {
    return team === "party" ? "enemy" : "party"
}

function createRng(seed, runIndex = 0) {
    if (!seed) return Math.random
    let state = hashString(`${seed}:${runIndex}`)
    return () => {
        state += 0x6d2b79f5
        let value = state
        value = Math.imul(value ^ (value >>> 15), value | 1)
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296
    }
}

function hashString(value) {
    let hash = 1779033703 ^ value.length
    for (let index = 0; index < value.length; index += 1) {
        hash = Math.imul(hash ^ value.charCodeAt(index), 3432918353)
        hash = (hash << 13) | (hash >>> 19)
    }
    return hash >>> 0
}

function waitForNextTick() {
    return new Promise(resolve => setTimeout(resolve, 0))
}

export {
    CombatActionModel,
    CombatantModel,
    DiceRoller,
    EncounterSimulator,
    SimulationOptions,
    SimulationProgressController,
    SimulationRunResult,
    SimulationState,
    SimulationSummaryResult,
    averageFormula,
    clampInteger,
    cleanFormula,
    selectBestPartyDebugResult
}
