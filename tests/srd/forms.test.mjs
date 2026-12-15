import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../../scripts/combat-simulator.mjs"
import { captureScene, createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { applySrdFeatures, resolveSrdAction, srdEvent, srdSources, srdTargets } from "../../scripts/srd/effects.mjs"
import { kind } from "../../scripts/srd/core.mjs"

function encounter(key, { caster, druid, slot, scene, allies = [] } = {}) {
    const source = srdSources.find(s => s.key === key)
    const spellLevel = slot ?? source.level
    const actor = new CombatantModel({
        id: "caster", team: "party", maxHP: 60, level: 17, position: { x: 0, y: 0 },
        abilityMods: { str: 1, dex: 2, con: 0, int: 2, wis: 4, cha: -1 },
        saveBonuses: { con: 4, wis: 8, dex: 2 }, spellSlots: { [spellLevel]: { value: 1, max: 1 } },
        ...caster
    })
    const item = { id: key, name: key, type: source.type, _stats: { compendiumSource: source.uuid },
        system: { source: { rules: "2014" }, prepared: 1, level: source.level } }
    const items = [item]
    if (druid) items.push({ type: "class", system: { identifier: "druid", levels: druid } })
    applySrdFeatures(actor, { type: "character", items, system: {} }, { CombatActionModel })
    const enemy = new CombatantModel({ id: "enemy", team: "enemy", position: { x: 5, y: 0 } })
    const combatants = [actor, enemy, ...allies]
    const sim = new EncounterSimulator({ combatants })
    const state = new SimulationState({ combatants, options: sim.options, rng: () => 0.5 })
    state.round = 1
    if (scene) {
        state.scene = captureScene({ id: "room", width: 600, height: 100,
            grid: { size: 100, distance: 5, units: "ft", type: 1, diagonals: 0 },
            environment: { globalLight: { enabled: true, bright: true } }, ...scene })
        state.world = createSceneRuntime(state.scene)
        for (const token of combatants) attachWorld(state, token)
        state.world.setTokens(combatants)
    }
    // These are regressions for specific stat blocks. Free composition is
    // exercised separately across seeds and all tiers in summoning.test.mjs.
    const fixed={"conjure-animals":["wolf",8],"conjure-woodland-beings":["satyr",4],
        "conjure-minor-elementals":["magmin",4]}
    if (fixed[key]) {
        const [summonProfile,summonCount]=fixed[key]
        Object.assign(actor.actions.find(a=>a.srd?.key===key).srd,{summonProfile,summonCount})
    }
    return { actor, enemy, state, sim, roller: new DiceRoller(() => 0.5),
        action: actor.actions.find(a => a.srd?.key === key), roundStats: sim.createRoundStats(state) }
}

test("polymorph respects zero and fractional CR even if a level is present", () => {
    for (const [cr, hp] of [[0, 3], ["1/8", 5], ["1/4", 11], ["1/2", 19]]) {
        const ctx = encounter("polymorph", { caster: { cr } })
        assert.equal(resolveSrdAction(ctx), true)
        assert.equal(ctx.actor.maxHP, hp, String(cr))
        assert.equal(String(ctx.actor.cr), String(cr))
        if (cr===0) assert.ok(ctx.actor.srd.monster.packTactics)
        if (cr==="1/8") assert.equal(ctx.actor.actions[0].hitSave.dc,11)
        assert.equal(kind(ctx.actor), "beast")
    }
})

test("Wild Shape uses druid levels, retains mental abilities and save training, then restores the original profile", () => {
    for (const [druid, hp, con] of [[2, 11, 1], [4, 19, 2], [8, 34, 3]]) {
        const ctx = encounter("wild-shape", { druid })
        const { actor, state, enemy, sim, roller, roundStats } = ctx
        const { actions, srd, saveBonuses } = actor
        assert.ok(resolveSrdAction(ctx))
        assert.equal(actor.maxHP, hp)
        assert.equal(actor.abilityMods.wis, 4)
        assert.equal(actor.saveBonuses.wis, 8)
        assert.equal(actor.saveBonuses.con, con + 4)
        assert.equal(actor.srdEffects[0].remaining, druid / 2 * 600)
        assert.equal(actor.srdEffects[0].form, true)
        sim.applyDamage(state, enemy, actor, { name: "hit" }, hp, roundStats, { roller })
        assert.equal(actor.currentHP, 60)
        assert.equal(actor.actions, actions)
        assert.equal(actor.srd, srd)
        assert.equal(actor.saveBonuses, saveBonuses)
    }
})

test("a single hit depletes temporary HP and Wild Shape, carries only excess and checks concentration once against the full hit", () => {
    const ctx = encounter("wild-shape", { druid: 8, caster: { tempHP: 4, currentHP: 19, concentration: { id: "other" } } })
    const { actor, state, enemy, sim, roller, roundStats } = ctx
    assert.ok(resolveSrdAction(ctx))
    let rolls = 0
    roller.d20 = () => { rolls++; return 11 }
    sim.applyDamage(state, enemy, actor, { name: "hit" }, 43, roundStats, { roller })
    assert.equal(actor.currentHP, 14)
    assert.equal(actor.tempHP, 0)
    assert.equal(actor.damageTaken, 43)
    assert.equal(enemy.damageDealt, 43)
    assert.equal(roundStats.enemyDamage, 43)
    assert.equal(rolls, 1)
    assert.equal(actor.concentration, null)
})

test("Animal Shapes applies Large or smaller forms to allies and retains each creature's mental abilities", () => {
    const friend = new CombatantModel({ id: "ally", team: "party", level: 9, position: { x: 3, y: 0 }, abilityMods: { wis: 2 } })
    const other = new CombatantModel({ id: "ally2", team: "party", position: { x: 0, y: 3 }, abilityMods: { wis: 1 } })
    const ctx = encounter("animal-shapes", { allies: [friend, other] })
    const spells = ctx.actor.actions
    assert.ok(resolveSrdAction(ctx))
    assert.equal(kind(ctx.actor), "humanoid")
    assert.equal(ctx.actor.actions, spells)
    for (const actor of [friend, other]) {
        assert.ok(actor.size.width <= 2)
        assert.equal(kind(actor), "beast")
        assert.equal(actor.srdEffects[0].remaining, 14400)
    }
    assert.equal(friend.abilityMods.wis, 2)
    assert.equal(ctx.actor.abilityMods.wis, 4)
    ctx.sim.endConcentration(ctx.state, ctx.actor)
    assert.equal(friend.maxHP, 10)
    assert.equal(ctx.actor.maxHP, 60)
})

test("a blocked footprint cannot spend an action or slot or replace concentration", () => {
    for (const key of ["polymorph", "conjure-animals"]) {
        const ctx = encounter(key, { scene: {}, caster: { concentration: { id: "prior" } } })
        ctx.enemy.position.x = 1
        for (let x = 2; x < 6; x++) ctx.state.combatants.push(new CombatantModel({ id: "wall" + x, position: { x, y: 0 }, team: "enemy" }))
        if (key==="polymorph") {
            // The five blockers can legally shrink. Request the original
            // growth test specifically and forbid a free switch to control.
            assert.equal(srdTargets(ctx).filter(t=>t.team==="enemy").length,5)
            ctx.action.srd.formTarget="ally"
        }
        assert.equal(srdTargets(ctx).length, 0, key)
        assert.equal(resolveSrdAction(ctx), false)
        assert.equal(ctx.actor.actionSlotsRemaining, 1)
        assert.equal(ctx.actor.spellSlots[ctx.action.spellLevel].value, 1)
        assert.equal(ctx.actor.concentration.id, "prior")
    }
})

test("loss of concentration clears summon footprints on the scene, even for a partial pack", () => {
    const ctx = encounter("conjure-animals", { scene: {} })
    assert.ok(resolveSrdAction(ctx))
    const { state, sim, actor } = ctx
    const pack = state.combatants.slice(2)
    assert.equal(pack.length, 4)
    assert.deepEqual(pack.map(wolf => wolf.position.x).sort(), [1, 2, 3, 4])
    const cell = pack[0].position
    assert.equal(state.world.canPlace(actor, cell), false)
    sim.endConcentration(state, actor)
    assert.equal(state.world.canPlace(actor, cell), true)
    assert.equal(state.srdEffects.size, 0)
    assert.ok(pack.every(wolf => wolf.dead && !wolf.engaged))
})

test("a summoned spirit disappears at zero HP and the last one releases concentration", () => {
    const ctx = encounter("conjure-animals", { scene: {} })
    assert.ok(resolveSrdAction(ctx))
    const { state, sim, actor, enemy, roller, roundStats } = ctx
    for (const spirit of state.combatants.slice(2)) {
        assert.ok(actor.concentration)
        sim.applyDamage(state, enemy, spirit, { name: "hit" }, spirit.currentHP, roundStats, { roller })
        assert.ok(spirit.dead)
        assert.ok(state.world.canPlace(actor, spirit.position))
    }
    assert.equal(enemy.kills, 4)
    assert.equal(actor.concentration, null)
    assert.equal(state.srdEffects.size, 0)
})

test("summons use the source's creature type, slot scaling, and independent attack profiles", () => {
    for (const [key, slot, count, type] of [
        ["conjure-animals", 5, 16, "beast"], ["conjure-woodland-beings", 6, 8, "fey"],
        ["conjure-minor-elementals", 8, 12, "elemental"], ["animate-objects", 7, 14, "construct"],
        ["conjure-celestial", 7, 1, "celestial"], ["conjure-elemental", 5, 1, "elemental"],
        ["conjure-fey", 6, 1, "fey"]
    ]) {
        const ctx = encounter(key, { slot })
        for (let turn = 0; turn < ctx.action.srd.castTurns; turn++) {
            ctx.actor.actionSlotsRemaining = 1
            ctx.state.round = turn + 1
            assert.ok(resolveSrdAction(ctx), key)
        }
        const summons = ctx.state.combatants.slice(2)
        assert.equal(summons.length, count, key)
        assert.ok(summons.every(t => kind(t) === type), key)
        if (key==="conjure-woodland-beings") assert.ok(summons.every(t=>t.srd.monster.magicResistance))
        assert.equal(new Set(summons.map(t => t.actions[0])).size, count)
        assert.equal(new Set(summons.map(t => t.id)).size, count)
    }
})

test("polymorph replaces mental modifiers and defensive traits, then restores the exact originals", () => {
    const ctx = encounter("polymorph", { caster: { immunities: ["fire"], senses: { darkvision: 60 }, resistances: ["cold"] } })
    const { actor, state, sim } = ctx
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(actor.abilityMods, { str: 6, dex: 2, con: 4, int: -2, wis: 1, cha: -2 })
    assert.deepEqual(actor.immunities, [])
    assert.deepEqual(actor.resistances, [])
    assert.equal(actor.senses.darkvision, 0)
    sim.endConcentration(state, actor)
    assert.deepEqual(actor.immunities, ["fire"])
    assert.deepEqual(actor.resistances, ["cold"])
    assert.equal(actor.senses.darkvision, 60)
    assert.equal(actor.abilityMods.int, 2)
})

test("an uncontrolled elemental or fey turns hostile for its remaining hour and cannot be dismissed again", () => {
    for (const key of ["conjure-fey", "conjure-elemental"]) {
        const ctx = encounter(key)
        const { actor, state, sim } = ctx
        for (let turn = 0; turn < ctx.action.srd.castTurns; turn++) {
            actor.actionSlotsRemaining = 1
            state.round = turn + 1
            assert.ok(resolveSrdAction(ctx))
        }
        const body = state.combatants.at(-1)
        const entry = body.srdEffects[0]
        const originalHP = body.currentHP
        entry.remaining = 417
        assert.equal(sim.endConcentration(state, actor, { reason: "failed save" }), true)
        assert.equal(actor.concentration, null)
        assert.equal(body.team, "enemy")
        assert.equal(body.currentHP, originalHP)
        assert.equal(entry.remaining, 417)
        assert.ok(!entry.concentrationId)
        assert.equal(sim.endConcentration(state, actor), false)
        assert.equal(body.dead, false)
        sim.applyDamage(state, actor, body, { name: "hit" }, originalHP, ctx.roundStats, { roller: ctx.roller })
        assert.equal(body.dead, true)
        assert.equal(state.srdEffects.size, 0)
    }
})

test("a pack occupies distinct cells outside the full footprint of a Huge creature without a scene", () => {
    const ctx = encounter("conjure-animals", { slot: 9 })
    ctx.enemy.size = { width: 3, height: 3 }
    assert.ok(resolveSrdAction(ctx))
    const pack = ctx.state.combatants.slice(2)
    assert.equal(pack.length, 32)
    assert.equal(new Set(pack.map(wolf => [wolf.position.x, wolf.position.y].join(","))).size, 32)
    for (const { position: { x, y } } of pack) assert.ok(x < 5 || x >= 8 || y < 0 || y >= 3)
})

test("an uncontrolled spirit expires on its own turn even if the caster died", () => {
    const ctx = encounter("conjure-elemental")
    const { actor, state, sim } = ctx
    for (let turn = 0; turn < ctx.action.srd.castTurns; turn++) {
        actor.actionSlotsRemaining = 1
        state.round = turn + 1
        assert.ok(resolveSrdAction(ctx))
    }
    const spirit = state.combatants.at(-1)
    spirit.srdEffects[0].remaining = 1
    actor.dead = true
    sim.endConcentration(state, actor, { reason: "incapacitated" })
    state.srdTurn = 2
    srdEvent({ ...ctx, actor: spirit }, "end")
    assert.equal(spirit.dead, true)
    assert.equal(state.srdEffects.size, 0)
})

test("a missing origin cannot produce a legal placement", () => {
    const ctx = encounter("conjure-animals", { caster: { position: null } })
    assert.deepEqual(srdTargets(ctx), [])
})

test("Wild Shape retains class passives and limits spells by Beast Spells and material components", () => {
    for (const [druid, features, spells] of [[8, [], []], [18, ["beast-spells"], ["healing-word"]],
        [20, ["beast-spells", "archdruid"], ["healing-word", "thorn-whip"]]]) {
        const ctx = encounter("wild-shape", { druid, caster: { level: druid } })
        const { actor } = ctx
        for (const key of ["lands-stride", ...features]) actor.srd.features[key] = true
        for (const [key, material] of [["healing-word", false], ["thorn-whip", true]]) {
            actor.actions.push(new CombatActionModel({ id: key, tags: ["spell"], srd: { key, material } }))
        }
        actor.actions.push(new CombatActionModel({id:"unclassified",tags:["spell"],sourceId:"foreign-item"}))
        assert.ok(resolveSrdAction(ctx))
        assert.equal(kind(actor), "beast")
        assert.equal(actor.srd?.features["lands-stride"], true)
        assert.deepEqual(actor.actions.filter(a => a.tags.includes("spell")).map(a => a.id), spells)
    }
})

test("Animal Shapes without other willing targets preserves action, spell slot and prior concentration", () => {
    const ctx = encounter("animal-shapes", { caster: { concentration: { id: "prior" } } })
    assert.equal(resolveSrdAction(ctx), false)
    assert.equal(ctx.actor.actionSlotsRemaining, 1)
    assert.equal(ctx.actor.spellSlots[8].value, 1)
    assert.equal(ctx.actor.concentration.id, "prior")
})

test("wolf forms and summoned wolves use Pack Tactics and the DC 11 bite of the ordinary wolf", () => {
    for (const key of ["wild-shape","polymorph","conjure-animals"]) {
        const ally=new CombatantModel({id:"ally",team:"party",position:{x:2,y:1}})
        const ctx=encounter(key,{druid:2,caster:{cr:"1/4"},allies:[ally]})
        const {sim,state,actor,enemy,roller,roundStats}=ctx
        actor.srd.monster={magicResistance:true}
        actor.srd.archerShield={bonus:2}
        actor.srd.sizeRank=4
        const original=actor.srd
        assert.ok(resolveSrdAction(ctx))
        const wolf=key==="conjure-animals" ? state.combatants[3] : actor
        const bite=wolf.actions[0]
        assert.equal(wolf.srd?.monster?.packTactics,true,key)
        assert.ok(!wolf.srd.monster.magicResistance && !wolf.srd.archerShield && wolf.srd.sizeRank!==4)
        if (wolf!==actor) {
            assert.notEqual(wolf.srd.monster,state.combatants[4].srd.monster)
            assert.notEqual(bite.hitSave,state.combatants[4].actions[0].hitSave)
        }
        wolf.position={x:1,y:0}
        enemy.position={x:2,y:0}
        enemy.currentHP=enemy.maxHP=100
        enemy.AC=10
        const modes=[],rolls=[13,11,13,10]
        roller.d20Result=(mode={})=>{
            modes.push({...mode})
            const value=rolls.shift()
            return {value,rolls:[value],mode:"normal"}
        }
        const strike=()=>sim.resolveAttackDamage(state,wolf,enemy,bite,roller,roundStats)
        strike()
        assert.ok(modes[0].advantage,key)
        assert.equal(enemy.conditions.length,0)
        for (const t of state.combatants) if (t!==wolf && t.team===actor.team) t.position={x:20,y:20}
        strike()
        assert.equal(rolls.length,0)
        assert.ok(!modes[2].advantage)
        assert.ok(enemy.conditions.some(e=>e.id==="prone"))
        if (wolf===actor) {
            sim.applyDamage(state,enemy,wolf,{name:"hit"},wolf.maxHP,roundStats,{roller})
            assert.equal(actor.srd,original)
            assert.equal(actor.srd.monster.magicResistance,true)
            assert.equal(actor.srd.monster.packTactics,undefined)
        }
    }
})

test("the corpse animated as a zombie gains Undead Fortitude and keeps poison immunity",()=>{
    const corpse=new CombatantModel({id:"corpse",team:"enemy",position:{x:1,y:0},srd:{kind:"humanoid"}})
    corpse.dead=true
    corpse.currentHP=0
    const ctx=encounter("animate-dead",{allies:[corpse]})
    const {actor,state,action}=ctx
    for (let turn=0;turn<action.srd.castTurns;turn++) {
        actor.actionSlotsRemaining=1
        state.round=turn+1
        assert.ok(resolveSrdAction(ctx))
    }
    const zombie=state.combatants.at(-1)
    assert.ok(corpse.srdAnimated)
    assert.ok(zombie.srd.monster.undeadFortitude)
    assert.ok(zombie.immunities.includes("poison"))
    assert.ok(zombie.conditionImmunities.includes("poisoned"))
})
