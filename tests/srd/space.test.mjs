import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, CombatantModel, EncounterSimulator, SimulationState, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { captureScene, createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { applySrdFeatures, srdSources, resolveSrdAction, srdEvent, describeSrdItem } from "../../scripts/srd/effects.mjs"
import { attach, detach } from "../../scripts/srd/core.mjs"
import { spaceAllowed, spaceCanTarget } from "../../scripts/scene/space-guards.mjs"
import { spaceRules } from "../../scripts/srd/space.mjs"

function item(key) {
    const { type, uuid, level } = srdSources.find(s => s.key === key)
    return { id: key, name: key, type, _stats: { compendiumSource: uuid }, system: { source: { rules: "2014" }, level, prepared: 1 } }
}
function setup(key, x = 6, options = {}) {
    const actor = new CombatantModel({ id: "A", position: { x: 2, y: 5 }, maxHP: 120, team: "party", level: 18,
        abilityMods: { int: 5 }, spellSlots: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, { value: 2, max: 2 }])) })
    applySrdFeatures(actor, { type: "character", items: [item(key)], system: { attributes: { spellcasting: "int", spelldc: 19 } } }, { CombatActionModel })
    const b = new CombatantModel({ id: "B", position: { x, y: 5 }, team: "enemy", maxHP: 120 })
    const combatants = [actor, b]
    const sim = new EncounterSimulator({ combatants })
    const state = new SimulationState({ combatants, options: sim.options })
    state.scene = captureScene({ width: 2200, height: 1400, grid: { type: 1, size: 100, distance: 5, units: "ft" }, ...options })
    state.world = createSceneRuntime(state.scene)
    state.world.setTokens(combatants)
    const ctx = { state, actor, sim, roller: new DiceRoller(() => 0.2), roundStats: sim.createRoundStats(state),
        action: actor.actions.find(a => a.srd?.key === key) }
    return { ...ctx, b, cast() { assert.equal(resolveSrdAction(ctx), true, key) },
        end() { for (const entry of [...state.srdEffects]) if (entry.actor === actor) detach({ ...ctx, event: srdEvent }, entry) } }
}

test("all spatial spell keys map to 2014 source documents, explicit omissions are explained", () => {
    for (const key of "antilife-shell antimagic-field control-water control-weather create-or-destroy-water demiplane earthquake etherealness expeditious-retreat feather-fall gaseous-form gate globe-of-invulnerability gust-of-wind jump levitate meld-into-stone passwall reverse-gravity rope-trick spider-climb stone-shape teleport transport-via-plants tree-stride wall-of-ice water-walk wind-wall word-of-recall".split(" ")) {
        assert.ok(spaceRules[key], key)
        const row = describeSrdItem(item(key))
        assert.equal(row.key, key)
        assert.ok(row.reason, key)
        if (!spaceRules[key].gap) assert.notEqual(row.status, "gap", key)
    }
})

test("immobile globe checks the original spell level and remains at its origin", () => {
    const t = setup("globe-of-invulnerability")
    t.cast()
    const spell = { tags: ["spell"], spellLevel: 5 }
    assert.equal(spaceCanTarget(t.b, t.actor, spell), false)
    assert.equal(spaceCanTarget(t.b, t.actor, { ...spell, spellLevel: 6 }), true)
    t.actor.position.x = 5
    assert.equal(spaceCanTarget(t.b, t.actor, spell), true)
    t.actor.position.x = 2
    t.end()
    assert.equal(spaceCanTarget(t.b, t.actor, spell), true)
})

test("mobile antimagic prohibits spells and expires without removing the combatants", () => {
    const t = setup("antimagic-field")
    t.cast()
    assert.equal(spaceAllowed(t.actor, t.action), false)
    assert.equal(spaceAllowed(t.b, t.action), true)
    assert.equal(spaceCanTarget(t.b, t.actor, t.action), false)
    t.actor.position.x = 5
    assert.equal(spaceAllowed(t.b, t.action), false)
    t.end()
    assert.equal(spaceAllowed(t.actor, t.action), true)
})

test("antilife shell blocks living approach but does not impede undead or spells", () => {
    const t = setup("antilife-shell")
    t.cast()
    const w = t.state.world
    assert.equal(w.canPlace(t.b, { x: 3, y: 5 }), false)
    assert.equal(spaceCanTarget(t.b, t.actor, t.action), true)
    t.b.creatureType = "undead"
    assert.equal(w.canPlace(t.b, { x: 3, y: 5 }), true)
    t.end()
    t.b.creatureType = ""
    assert.equal(w.canPlace(t.b, { x: 3, y: 5 }), true)
})

test("levitation and reversed gravity change elevation then land differently on release", () => {
    for (const key of ["levitate", "reverse-gravity"]) {
        const t = setup(key)
        t.cast()
        assert.equal(t.b.position.elevation, key === "levitate" ? 20 : 100)
        assert.ok(t.state.world.distance(t.actor, t.b) >= 20)
        t.end()
        assert.equal(t.b.position.elevation, 0)
        assert.equal(t.b.currentHP, key === "levitate" ? 120 : 100)
    }
})

test("feather fall consumes a reaction and a slot and prevents landing damage", () => {
    const t = setup("reverse-gravity")
    applySrdFeatures(t.b, { type: "character", items: [item("feather-fall")], system: {} }, { CombatActionModel })
    t.b.spellSlots = { 1: { value: 1, max: 1 } }
    t.b.reactionAvailable = true
    t.cast()
    t.end()
    assert.equal(t.b.currentHP, 120)
    assert.equal(t.b.reactionAvailable, false)
    assert.equal(t.b.spellSlots[1].value, 0)
})

test("wind and ice walls resolve initial damage and differ for projectiles, movement and spells", () => {
    for (const key of ["wind-wall", "wall-of-ice"]) {
        const t = setup(key)
        t.cast()
        assert.equal(t.b.currentHP, key === "wind-wall" ? 114 : 100)
        t.b.position.x = 10
        if (key === "wind-wall") {
            assert.equal(spaceCanTarget(t.actor, t.b, { type: "attack", tags: ["weaponAttack"], range: 60, damageType: "piercing" }), false)
            assert.equal(spaceCanTarget(t.actor, t.b, t.action), true)
        } else {
            assert.equal(t.state.world.lineOfEffect(t.actor, t.b), false)
            t.end()
            assert.equal(t.state.world.lineOfEffect(t.actor, t.b), true)
        }
    }
})

test("earthquake knocks grounded creatures prone and leaves an area of difficult terrain until concentration ends", () => {
    const t = setup("earthquake")
    t.cast()
    assert.ok(t.b.conditions.some(c => c.id === "prone"))
    assert.equal(t.state.world.path(t.actor, t.b, 5)[0].cost, 10)
    t.end()
    assert.equal(t.state.world.path(t.actor, t.b, 5)[0].cost, 5)
})

test("gust uses the beginning of the affected turn and the direction of movement", () => {
    const t = setup("gust-of-wind")
    t.cast()
    assert.equal(t.b.position.x, 6)
    assert.equal(t.state.world.path(t.b, t.actor, 5)[0].cost, 10)
    srdEvent({ ...t, actor: t.b }, "start")
    assert.equal(t.b.position.x, 9)
})

test("retreat grants a dash and spider climb provides climbing speed, without changing the base walking speed", () => {
    const t = setup("expeditious-retreat")
    t.cast()
    assert.equal(t.actor.movementBonusFeet, t.actor.speed)
    const spider = setup("spider-climb")
    spider.cast()
    assert.equal(spider.actor.movement.climb, spider.actor.movement.walk)
    spider.end()
    assert.ok(!spider.actor.movement.climb)
})

test("water walk ignores explicitly tagged liquid and gaseous form restricts attacks, casting and flight", () => {
    const t = setup("water-walk", 6, { height: 600, regions: [{ id: "pool", shapes: [{ type: "rectangle", x: 300, y: 0,
        width: 100, height: 600 }], behaviors: [{ type: "dnd5e.difficultTerrain", system: { types: ["liquid"] } }] }] })
    assert.equal(t.state.world.path(t.actor, t.b, 5)[0].cost, 10)
    t.cast()
    assert.equal(t.state.world.path(t.actor, t.b, 5)[0].cost, 5)
    const gas = setup("gaseous-form")
    gas.actor.currentHP = 20
    gas.cast()
    assert.equal(gas.actor.movement.fly, 10)
    assert.equal(spaceAllowed(gas.actor, gas.action), false)
    assert.equal(spaceAllowed(gas.actor, { type: "attack", tags: ["weaponAttack"] }), false)
    gas.end()
    assert.equal(spaceAllowed(gas.actor, gas.action), true)
})

test("destroy water removes fog in the chosen cube without removing distant fog", () => {
    const t = setup("create-or-destroy-water")
    for (const x of [3, 15]) attach({ ...t, key: "fog-cloud" }, t.actor, { key: "fog-cloud", zone: { position: { x, y: 5 }, radius: 5, kind: "fog" } })
    t.cast()
    assert.equal(t.state.srdZones.length, 1)
    assert.equal(t.state.srdZones[0].zone.position.x, 15)
})

test("wind extinguishes only unprotected flame sources in the beam on that run", () => {
    const light = (id, x, y, type) => ({ id, x, y, config: { bright: 5, animation: { type } } })
    const t = setup("gust-of-wind", 6, { environment: { globalLight: { enabled: false } }, lights: [
        light("torch", 450, 550, "torch"), light("hidden", 450, 900, "flame"), light("crystal", 850, 550, "pulse")
    ] })
    // The target is visible to the caster without changing scene illumination.
    t.actor.senses.darkvision = 60
    t.cast()
    assert.deepEqual([...t.state.world.extinguished], ["torch"])
    assert.equal(t.state.world.illumination({ x: 4, y: 5 }), "dark")
    assert.equal(createSceneRuntime(t.state.scene).illumination({ x: 4, y: 5 }), "bright")
})

test("destroy water clears the central cube of a larger cloud, retaining the outer obscuration", () => {
    const t = setup("create-or-destroy-water")
    attach(t, t.actor, { key: "fog-cloud", zone: { position: { x: 5, y: 5 }, radius: 20, kind: "fog" } })
    assert.equal(t.state.world.canSee(t.actor, t.b), false)
    t.cast()
    assert.equal(t.state.world.canSee(t.actor, t.b), true)
    t.b.position.x = 9
    assert.equal(t.state.world.canSee(t.actor, t.b), false)
})

test("ethereal travel bypasses solid walls, blocks planar attacks and displaces a returning creature", () => {
    const t = setup("etherealness", 6, { walls: [{ id: "slab", c: [400, 0, 400, 1400] }] })
    t.actor.currentHP = 25
    t.cast()
    assert.equal(t.state.world.canPlace(t.actor, { x: 3.5, y: 5 }), true)
    assert.equal(spaceCanTarget(t.actor, t.b, t.action), false)
    t.actor.position.x = 6
    assert.equal(t.state.world.canHear(t.b, t.actor, 60), false)
    t.end()
    assert.notEqual(t.actor.position.x, 6)
    assert.equal(t.actor.currentHP, 15)
})

test("a rope refuge hides the caster until descent, and demiplane needs a visible surface", () => {
    for (const key of ["rope-trick", "demiplane"]) {
        const t = setup(key, 6, { walls: [{ id: "west", c: [200, 0, 200, 1400] }] })
        t.actor.currentHP = 20
        t.cast()
        assert.equal(t.state.world.canSee(t.b, t.actor), false)
        assert.equal(spaceCanTarget(t.actor, t.b, t.action), false)
        srdEvent(t, "start")
        assert.equal(t.state.world.canSee(t.b, t.actor), true)
    }
    const t = setup("demiplane")
    t.actor.currentHP = 20
    assert.equal(resolveSrdAction(t), false)
})

test("teleport takes nearby willing allies to separate legal points and leaves distant ones", () => {
    const t = setup("teleport")
    t.actor.currentHP = 20
    const ally = new CombatantModel({ id: "friend", team: "party", position: { x: 1, y: 5 } })
    const distant = new CombatantModel({ id: "distant", team: "party", position: { x: 20, y: 8 } })
    t.state.combatants.push(ally, distant)
    t.cast()
    assert.notEqual(t.actor.position.x, 2)
    assert.notEqual(ally.position.x, 1)
    assert.notDeepEqual(t.actor.position, ally.position)
    assert.equal(distant.position.x, 20)
    assert.equal(t.state.world.canPlace(t.actor, t.actor.position, t.state.combatants), true)
})

test("a standing jump crosses a short patch of brush at ordinary cost for the duration", () => {
    const t = setup("jump", 5, { regions: [{ id: "brush", shapes: [{ type: "rectangle", x: 300, y: 0, width: 100, height: 1400 }],
        behaviors: [{ type: "dnd5e.difficultTerrain", system: { types: ["plants"] } }] }] })
    const cost = () => t.state.world.path(t.actor, t.b, 5).reduce((sum, step) => sum + step.cost, 0)
    assert.equal(cost(), 15)
    t.cast()
    assert.equal(cost(), 10)
    t.end()
    assert.equal(cost(), 15)
})

const flags = values => ({ "rebreya-gen": values })
const region = (id, x, data, levels = []) => ({ id, levels, flags: flags(data), shapes: [{ type: "rectangle", x: x * 100, y: 500, width: 100, height: 100 }] })

test("spatial spells without required environmental data leave slots and walls alone", () => {
    for (const key of ["control-water", "gate", "passwall", "stone-shape", "meld-into-stone", "tree-stride", "transport-via-plants", "word-of-recall"]) {
        const t = setup(key, 6, { walls: [{ id: "blank", c: [300, 0, 300, 1400] }] })
        const before = structuredClone(t.actor.spellSlots)
        assert.ok(t.action, key)
        assert.equal(resolveSrdAction(t), false, key)
        assert.deepEqual(t.actor.spellSlots, before)
    }
})

test("passwall carves only five feet of a marked surface, ejects occupants and leaves the snapshot untouched", () => {
    const t = setup("passwall", 6, { walls: [{ id: "wall", c: [400, 0, 400, 1400], flags: flags({ material: "wood", thickness: 10 }) }] })
    const { world, scene } = t.state
    const original = structuredClone(scene)
    assert.equal(world.lineOfEffect(t.actor, t.b), false)
    t.cast()
    assert.equal(world.lineOfEffect(t.actor, t.b), true)
    assert.equal(world.lineOfEffect({ x: 2, y: 3 }, { x: 6, y: 3 }), false)
    assert.ok(world.path(t.actor, t.b, 5).length)
    t.actor.position.x = 3.5
    t.end()
    assert.equal(world.lineOfEffect({ x: 2, y: 5 }, t.b), false)
    assert.notEqual(t.actor.position.x, 3.5)
    assert.deepEqual(scene, original)
})

test("stone shape and meld into stone distinguish thin sections from a solid hiding place", () => {
    const setupStone = (key, thickness) => setup(key, 6, { walls: [{ id: "stone", c: [300, 0, 300, 1400], flags: flags({ material: "stone", thickness }) }] })
    const thin = setupStone("stone-shape", 3)
    thin.cast()
    assert.equal(thin.state.world.lineOfEffect(thin.actor, thin.b), true)
    const stone = setupStone("meld-into-stone", 10)
    stone.cast()
    assert.equal(spaceCanTarget(stone.actor, stone.b, stone.action), false)
    assert.equal(stone.state.world.canSee(stone.b, stone.actor), false)
    assert.equal(resolveSrdAction(setupStone("stone-shape", 10)), false)
})

test("same-species tree stride spends ten feet, transport via plants creates a five-foot crossing", () => {
    const options = { regions: [region("local", 2, { tree: { species: "oak", width: 10 } }),
        region("remote", 12, { tree: { species: "oak", width: 10, known: true } })],
        walls: [{ id: "divide", c: [800, 0, 800, 1400] }] }
    const t = setup("tree-stride", 15, options)
    t.cast()
    assert.ok(t.actor.position.x >= 11)
    assert.equal(t.actor.movementSpent, 10)
    const u = setup("transport-via-plants", 15, options)
    u.cast()
    const path = u.state.world.path(u.actor, u.b, 5)
    assert.equal(path[0].teleport, true)
    assert.equal(path[0].cost, 5)
    u.end()
    assert.deepEqual(u.state.world.path(u.actor, u.b, 5), [])
})

test("gate needs explicit different planes, not just two floors", () => {
    const create = plane => setup("gate", 15, {
        levels: [{ id: "a", flags: flags({ plane: "material" }) }, { id: "b", flags: flags({ plane }) }],
        regions: [region("in", 3, { gate: { destination: "out" } }, ["a"]), region("out", 12, {}, ["b"])]
    })
    const same = create("material")
    assert.equal(resolveSrdAction(same), false)
    const t = create("astral")
    t.b.position.levelId = "b"
    t.cast()
    const path = t.state.world.path(t.actor, t.b, 5)
    assert.ok(path.some(s => s.teleport && s.levelId === "b" && s.x === 12))
    t.end()
    assert.deepEqual(t.state.world.path(t.actor, t.b, 5), [])
})

test("recall moves only consenting nearby companions inside the configured scene", () => {
    const t = setup("word-of-recall", 6, { id: "sanctuary" })
    t.actor.refuge = { sceneId: "sanctuary", x: 15, y: 8 }
    t.cast()
    assert.equal(t.actor.position.x, 15)
    assert.equal(t.b.position.x, 6)
})

test("a deep water region has a damaging whirlpool, a shallow one does not", () => {
    const create = depth => setup("control-water", 10, { regions: [{ id: "lake", flags: flags({ water: { depth } }),
        shapes: [{ type: "rectangle", x: 400, y: 0, width: 1100, height: 1100 }] }] })
    assert.equal(resolveSrdAction(create(15)), false)
    const t = create(30)
    t.cast()
    srdEvent({ ...t, actor: t.b }, "start")
    assert.ok(t.b.currentHP < 120)
    t.end()
    assert.equal(t.b.speed, 30)
})

test("passwall on a wall shared by two floors does not open the other floor", () => {
    const t = setup("passwall", 6, { levels: [{ id: "base" }, { id: "loft" }],
        walls: [{ id: "stone", c: [400, 0, 400, 1400], flags: flags({ material: "stone", thickness: 3 }) }] })
    t.cast()
    assert.equal(t.state.world.lineOfEffect(t.actor, t.b), true)
    assert.equal(t.state.world.lineOfEffect({ x: 2, y: 5, levelId: "loft" }, { x: 6, y: 5, levelId: "loft" }), false)
})

test("breaking concentration through the simulator removes the ice crossing and every private zone", () => {
    const t = setup("wall-of-ice")
    t.cast()
    assert.equal(t.state.world.lineOfEffect(t.actor, t.b), false)
    t.sim.endConcentration(t.state, t.actor, { reason: "hit" })
    assert.equal(t.state.world.lineOfEffect(t.actor, t.b), true)
    assert.equal(t.actor.concentration, null)
    assert.equal(t.state.srdZones.length, 0)
})

test("a gust pushes a fixed fifteen feet independent of grid scale", () => {
    const t = setup("gust-of-wind", 6, { grid: { type: 1, size: 100, units: "ft", distance: 2.5 } })
    t.cast()
    srdEvent({ ...t, actor: t.b }, "start")
    assert.equal(t.b.position.x, 12)
})

test("a globe blocks an upcast fifth-level spell but not a sixth-level spell from outside", () => {
    const t = setup("globe-of-invulnerability")
    t.cast()
    assert.equal(t.sim.canTarget(t.state, t.b, t.actor,
        { type: "attack", tags: ["spell"], range: 50, spellLevel: 5, srd: { level: 9 } }), false)
    assert.equal(t.sim.canTarget(t.state, t.b, t.actor,
        { type: "attack", tags: ["spell"], range: 50, spellLevel: 6, srd: { level: 9 } }), true)
})

test("Distant Feather Fall extends the recipients but requires a falling creature within the original 60 feet",()=>{
    for(const near of [false,true]){
        const t=setup("reverse-gravity",13,{width:3400})
        const caster=new CombatantModel({id:"caster",team:"enemy",level:10,position:{x:0,y:5,elevation:100},maxHP:140,
            spellSlots:{1:{value:1,max:1}}})
        applySrdFeatures(caster,{type:"character",items:["feather-fall","distant-spell","font-of-magic"].map(item),
            system:{}},{CombatActionModel})
        const distant=new CombatantModel({id:"far",position:{x:18,y:5},team:"enemy",maxHP:50})
        if(near) t.b.position.x=11
        t.actor.position.x=7
        t.actor.anchored=true
        t.state.combatants.push(caster,distant)
        t.state.world.setTokens(t.state.combatants)
        t.cast()
        assert.equal(distant.position.elevation,100)
        t.end()
        assert.equal(caster.reactionAvailable,!near)
        assert.equal(caster.spellSlots[1].value,near?0:1)
        assert.equal(caster.pools["uses:font-of-magic"],near?9:10)
        assert.equal(distant.currentHP,near?50:30)
    }
})
