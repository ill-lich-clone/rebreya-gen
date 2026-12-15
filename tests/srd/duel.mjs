import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../../scripts/combat-simulator.mjs"
import { applySrdFeatures, srdSources } from "../../scripts/srd/effects.mjs"

const byKey = new Map(srdSources.map(row => [row.key, row]))
function item(key, overrides = {}) {
    const { type, uuid, level } = byKey.get(key)
    return {
        id: key, type, name: "Локализация " + key, _stats: { compendiumSource: uuid },
        system: { source: { rules: "2014" }, identifier: "translated", prepared: 1, level, ...overrides }
    }
}

function fighter(id, team, keys = [], props = {}) {
    const actor = new CombatantModel({
        id, name: id, team, maxHP: 120, level: 11, AC: 13, proficiencyBonus: 4,
        position: { x: team === "party" ? 1 : 2, y: 1 },
        spellSlots: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, { value: 2, max: 2 }])),
        abilityMods: { int: 5, wis: 4, cha: 3, dex: 2, str: 1, con: 2 }, ...props
    })
    return applySrdFeatures(actor, {
        type: "character", items: keys.map(k => typeof k === "string" ? item(k) : k),
        system: { attributes: { spellcasting: "int", spelldc: 17 } }
    }, { CombatActionModel })
}

function setup(keys, enemies = [], extra = []) {
    const actor = fighter("caster", "party", keys)
    const target = fighter("enemy", "enemy", enemies)
    const combatants = [actor, target, ...extra]
    const sim = new EncounterSimulator({ combatants })
    const state = new SimulationState({ combatants, options: sim.options, rng: () => 0.2 })
    state.round = 1
    const ctx = { state, actor, sim, roller: new DiceRoller(() => 0.2), roundStats: sim.createRoundStats(state) }
    return { ...ctx, target, action: actor.actions.find(a => a.srd?.key === keys[0] || a.srd?.origin === keys[0]) }
}

export { item, fighter, setup }
