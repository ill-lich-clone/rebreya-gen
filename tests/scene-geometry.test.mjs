import { test } from "node:test"
import assert from "node:assert/strict"
import { captureScene, createSceneRuntime } from "../scripts/scene/scene.mjs"

function scene(options = {}) {
    return { id: "keep", name: "Башня", width: 1000, height: 500,
        grid: { size: 100, distance: 5, units: "ft", type: 1, diagonals: 0 },
        environment: { globalLight: { enabled: true, bright: true } }, ...options }
}
function world(options) {
    return createSceneRuntime(captureScene(scene(options)))
}
function unit(x, y, props = {}) {
    return { id: "unit-" + x + "-" + y, position: { x, y }, size: { width: 1, height: 1 }, ...props }
}
const partition = { id: "wall", c: [300, 0, 300, 500] }
const gate = { ...partition, door: 1, ds: 0 }
const unlit = { globalLight: { enabled: false } }
const lamp = { id: "light", x: 150, y: 250, config: { bright: 10, dim: 25 } }
const totalFeet = path => path.reduce((sum, step) => sum + step.cost, 0)

test("a fallen creature still occupies the passage until it dies, then a cached route crosses the ordinary door",()=>{
    const w=world({height:100,walls:[{...gate,c:[300,0,300,100]}]})
    const a=unit(1,0),body=unit(2,0,{dead:false,currentHP:0}),b=unit(5,0)
    const occupants=[a,body,b]
    w.setTokens(occupants)
    assert.equal(w.canPlace(a,body.position,occupants),false)
    assert.deepEqual(w.path(a,b,5,occupants),[])
    body.dead=true
    assert.equal(w.canPlace(a,body.position,occupants),true)
    const path=w.path(a,b,5,occupants)
    assert.ok(path.some(s=>s.doorId===gate.id))
    assert.equal(totalFeet(path),15)
    body.dead=false
    body.currentHP=1
    assert.deepEqual(w.path(a,b,5,occupants),[])
})

test("snapshot separates synthetic senses, units, level, padding and decorative tiles without retaining Documents", () => {
    const actor = { id: "shared", system: { attributes: { senses: { ranges: { darkvision: 60 } } } }, update() { assert.fail() } }
    const token = { id: "A", actor, actorId: actor.id, x: 250, y: 150, width: 2, height: 1, level: "base", elevation: 2,
        disposition: -1, hidden: true, light: { bright: 2 }, detectionModes: { blindsight: { enabled: true, range: 3 } } }
    const source = scene({
        dimensions: { sceneX: 200, sceneY: 100, sceneWidth: 600, sceneHeight: 400 },
        grid: { type: 1, size: 100, distance: 1.5, units: "m" },
        tokens: { contents: [token, { ...token, id: "B", x: 600 }] },
        levels: new Map([["base", { id: "base", name: "Зал", elevation: { bottom: 0 }, background: { src: "hall.webp" } }]]),
        walls: [{ ...partition, levels: new Set(["base"]) }],
        tiles: [{ x: 400, y: 200, width: 100, height: 100, texture: { src: "rug.webp" } }]
    })
    actor.parent = source
    const shot = captureScene(source)
    assert.deepEqual(structuredClone(shot), shot)
    assert.deepEqual(shot.bounds, { x: 2, y: 1, width: 6, height: 4 })
    assert.deepEqual(shot.tokens.map(t => t.tokenId), ["A", "B"])
    assert.deepEqual(shot.walls[0].c, [3, 0, 3, 5])
    assert.deepEqual(shot.walls[0].levels, ["base"])
    assert.equal(shot.tiles[0].src, "rug.webp")
    assert.equal(shot.levels[0].background, "hall.webp")
    const [a] = shot.tokens
    assert.equal(a.hidden, true)
    assert.equal(a.disposition, -1)
    assert.deepEqual(a.size, { width: 2, height: 1 })
    assert.equal(a.position.levelId, "base")
    assert.equal(a.position.x, 2.5)
    assert.equal(a.senses.darkvision, 60)
    assert.ok(Math.abs(a.position.elevation - 6.56168) < 1e-4)
    assert.ok(Math.abs(a.senses.blindsight - 9.84252) < 1e-4)
    token.x = 700
    actor.system.attributes.senses.ranges.darkvision = 0
    assert.equal(a.position.x, 2.5)
    assert.equal(a.senses.darkvision, 60)
    const runtime = createSceneRuntime(shot)
    assert.equal(runtime.canPlace(a, { x: 4, y: 2 }, []), true)
    assert.equal(runtime.canPlace(a, { x: 1, y: 2 }, []), false)
    assert.equal(runtime.canPlace(a, { x: 7, y: 2 }, []), false)
    assert.equal(runtime.canPlace(a, { x: 2.2, y: 2 }, []), false)
    assert.equal(runtime.canPlace(a, { x: 5, y: 1.5 }, shot.tokens), false)
})

test("a route opens ordinary doors at the crossing only, updating light, sound and effect in that one run", () => {
    const source = scene({ walls: [gate], lights: [lamp], environment: unlit })
    const shot = captureScene(source)
    const before = structuredClone(shot)
    const w = createSceneRuntime(shot)
    const a = unit(0, 2), b = unit(5, 2)
    w.setTokens([a, b])
    assert.equal(w.illumination(b.position), "dark")
    assert.equal(w.canHear(b, a, 30), false)
    assert.equal(w.canSee(a, b), false)
    assert.equal(w.cover(a, b), Infinity)
    assert.deepEqual(w.nearbyDoors(a), [])
    assert.equal(w.door("wall", true, a), false)
    const path = w.path(a, b, 5, [a, b])
    assert.equal(totalFeet(path), 20)
    assert.deepEqual(path.filter(s => s.doorId).map(s => [s.x, s.doorId]), [[3, "wall"]])
    assert.equal(w.doors.get("wall"), false)
    a.position = { x: 2, y: 2 }
    assert.deepEqual(w.nearbyDoors(a), ["wall"])
    assert.equal(w.door("wall", true, a), true)
    assert.equal(w.door("wall", true, a), false)
    assert.equal(w.canSee(a, b), true)
    assert.equal(w.illumination(b.position), "dim")
    assert.equal(w.canHear(b, a, 15), true)
    assert.equal(w.lineOfEffect(a, b), true)
    assert.equal(w.door("wall", false, a, [unit(2.25, 1)]), false)
    assert.equal(w.doors.get("wall"), true)
    assert.equal(w.door("wall", false, a, [a, b]), true)
    assert.equal(w.lineOfEffect(a, b), false)
    assert.equal(w.illumination(b), "dark")
    assert.equal(w.door("wall", true, a), true)
    assert.equal(createSceneRuntime(shot).doors.get("wall"), false)
    assert.deepEqual(shot, before)
    assert.equal(source.walls[0].ds, 0)
})

test("setTokens and door guards do not allow a hidden locked or secret passage to be toggled", () => {
    const a = unit(2, 1), b = unit(3, 1)
    for (const [door, ds, open] of [[1, 2, false], [2, 0, false], [2, 1, true]]) {
        const w = world({ walls: [{ ...gate, door, ds }] })
        assert.equal(w.lineOfEffect(a, b), open)
        assert.equal(w.door("wall", !open, a), false)
        assert.deepEqual(w.nearbyDoors(a), [])
        assert.deepEqual(w.path(a, b, 5, [a, b]), [])
    }
    const w = world({ walls: [gate] })
    const interaction = w.path(a, b, 5, [a, b])
    assert.deepEqual(interaction.map(s => [s.x, s.y, s.cost, s.doorId]), [[2, 1, 0, "wall"]])
})

test("independent wall channels and ray direction distinguish a window, a curtain and limited terrain", () => {
    const a = unit(1, 2), b = unit(5, 2)
    const window = world({ walls: [{ ...partition, sight: 0, light: 0, sound: 0 }], lights: [lamp], environment: unlit })
    assert.equal(window.canSee(a, b), true)
    assert.equal(window.canHear(a, b, 20), true)
    assert.equal(window.lineOfEffect(a, b), false)
    assert.deepEqual(window.path(a, b, 5, [a, b]), [])
    const curtain = world({ walls: [{ ...partition, move: 0, sight: 20, light: 0 }], lights: [lamp], environment: unlit })
    assert.equal(curtain.illumination(b), "dim")
    assert.equal(curtain.canSee(a, b), false)
    assert.equal(curtain.lineOfEffect(a, b), true)
    const oneWay = world({ walls: [{ ...partition, dir: 1 }] })
    assert.notEqual(oneWay.canSee(a, b), oneWay.canSee(b, a))
    assert.notEqual(oneWay.path(a, b, 5, [a, b]).length > 0, oneWay.path(b, a, 5, [a, b]).length > 0)
    const limited = { ...partition, sight: 10, light: 10, sound: 10 }
    assert.equal(world({ walls: [limited] }).canSee(a, b), true)
    const woods = world({ walls: [limited, { ...limited, id: "far", c: [400, 0, 400, 500] }] })
    assert.equal(woods.canSee(a, b), false)
    assert.equal(woods.canHear(a, b, 25), false)
    for (const [sight, allowed] of [[30, true], [40, false]]) {
        const w = world({ walls: [{ ...partition, sight, threshold: { sight: 5 } }] })
        assert.equal(w.canSee(unit(2, 2), b), allowed)
        assert.equal(w.canSee(unit(0, 2), b), !allowed)
    }
})

test("partial and total obstacles provide distinct cover including intervening creatures", () => {
    const a = unit(0, 2), b = unit(4, 2)
    const cover = bottom => world({ walls: [{ ...partition, c: [300, 0, 300, bottom] }] }).cover(a, b)
    assert.equal(cover(50), 0)
    assert.equal(cover(250), 2)
    assert.equal(cover(280), 5)
    assert.equal(cover(350), Infinity)
    const w = world()
    w.setTokens([a, b, unit(2, 2)])
    assert.equal(w.cover(a, b), 2)
    assert.equal(w.lineOfEffect(a, b), true)
})

test("walking accounts for corners, swept token footprint, occupied cells and exact-width gaps", () => {
    const a = unit(0, 1), b = unit(6, 1)
    const w = world({ walls: [{ ...partition, c: [300, 0, 300, 300] }] })
    const path = w.path(a, b, 5, [a, b])
    assert.ok(path.length)
    assert.equal(path.find(s => s.x === 3).y >= 3, true)
    assert.equal(path.findLast(s => s.x === 2).y >= 3, true)
    const small = world({ height: 200, width: 200, walls: [{ id: "corner", c: [100, 0, 100, 100] }] })
    assert.deepEqual(small.path(unit(0, 0), unit(1, 1), 0, [unit(0, 1)]), [])
    const gap = world({ height: 400, walls: [{ ...partition, c: [300, 0, 300, 100] }, { id: "south", c: [300, 200, 300, 400] }] })
    assert.equal(totalFeet(gap.path(a, b, 5, [a, b])), 25)
    assert.deepEqual(gap.path({ ...a, size: { width: 2, height: 2 } }, b, 5, [b]), [])
    assert.deepEqual(gap.path(a, b, 5, [a, unit(3, 1), b]), [])
    const large = unit(1, 0, { size: { width: 2, height: 2 } })
    assert.equal(gap.distance(large, unit(3, 1)), 5)
})

test("grid cost rules include both alternating diagonal orders, gridless fractional targets and both hex orientations", () => {
    const a = unit(0, 0), b = unit(3, 3)
    for (const [diagonals, feet] of [[0, 15], [1, 15 * Math.SQRT2], [2, 22.5], [3, 30], [4, 20], [5, 25], [6, 30]]) {
        const w = world({ grid: { ...scene().grid, diagonals } })
        assert.ok(Math.abs(w.distance(a, b) - feet) < 1e-5)
        const path = w.path(a, b, 0, [])
        assert.ok(Math.abs(totalFeet(path) - feet) < 1e-5)
        if (diagonals === 6) assert.equal(path.length, 6)
    }
    const free = world({ grid: { type: 0, size: 100, distance: 10, units: "ft" } })
    assert.equal(free.distance(unit(0.2, 0.2), unit(3.2, 4.2)), 50)
    assert.ok(Math.abs(totalFeet(free.path(a, unit(1.5, 2), 0, [])) - 25) < 1e-5)
    for (const type of [2, 3, 4, 5]) {
        const w = world({ grid: { ...scene().grid, type } })
        const other = type < 4 ? unit(1, Math.sqrt(3)) : unit(Math.sqrt(3), 1)
        assert.equal(w.distance(a, other), 10)
        assert.equal(totalFeet(w.path(a, other, 0, [])), 10)
        const neighbor = type < 4 ? unit(0.5, Math.sqrt(3) / 2) : unit(Math.sqrt(3) / 2, 0.5)
        assert.equal(w.canPlace(neighbor, neighbor.position, [a]), true)
    }
})

test("global thresholds, wall-aware ambient rays, cones, darkness and moving token lights are refreshed", () => {
    const dim = world({ environment: { darknessLevel: 0.8, globalLight: { enabled: true, bright: false } } })
    assert.equal(dim.illumination(unit(1, 1)), "dim")
    const w = world({
        environment: { darknessLevel: 0.8, globalLight: { enabled: true, bright: true, darkness: { max: 0.6 } } },
        lights: [
            { ...lamp, y: 50, rotation: 0, config: { ...lamp.config, angle: 60 } },
            { ...lamp, id: "off", x: 750, y: 250, config: { dim: 30, darkness: { max: 0.7 } } },
            { ...lamp, id: "hidden", x: 750, hidden: true }
        ]
    })
    assert.equal(w.illumination(unit(1, 1)), "bright")
    assert.equal(w.illumination(unit(1, 3)), "dim")
    assert.equal(w.illumination(unit(2, 0)), "dark")
    const torch = unit(6, 1, { light: { bright: 5, dim: 10 } })
    const b = unit(6, 2)
    w.setTokens([torch, b])
    assert.equal(w.illumination(b), "bright")
    torch.position.x = 8
    assert.equal(w.illumination(b), "dark")
    torch.light.dim = 15
    assert.equal(w.illumination(b), "dim")
    const shadow = world({ lights: [{ ...lamp, config: { dim: 10, negative: true } }] })
    assert.equal(shadow.illumination(unit(1, 2)), "magicalDarkness")
    assert.equal(shadow.illumination(unit(7, 2)), "bright")
})

test("senses respect hidden information, darkness, blindness, invisibility, deafness, silence and fog", () => {
    const w = world({ environment: unlit })
    const a = unit(1, 1), b = unit(4, 1)
    assert.equal(w.canSee(a, b), false)
    a.senses = { darkvision: 15 }
    assert.equal(w.canSee(a, b), true)
    b.conditions = [{ id: "invisible" }]
    assert.equal(w.canSee(a, b), false)
    a.senses.tremorsense = 30
    assert.equal(w.canSense(a, b), true)
    assert.equal(w.canSee(a, b), false)
    a.senses.truesight = 20
    assert.equal(w.canSee(a, b), true)
    a.conditions = [{ id: "blinded" }]
    assert.equal(w.canSee(a, b), false)
    a.senses.blindsight = 20
    assert.equal(w.canSee(a, b), true)
    b.hidden = true
    assert.equal(w.canSee(a, b), false)
    b.hidden = false
    b.conditions = []
    a.senses = { darkvision: 15 }
    a.conditions = [{ id: "deafened" }]
    assert.equal(w.canHear(a, b, 20), false)
    a.conditions = []
    assert.equal(w.canHear(a, b, 14), false)
    assert.equal(w.canHear(a, b, 15), true)
    const zone = { id: "effect", position: { x: 2, y: 1 }, radius: 3 }
    w.setZones([{ ...zone, kind: "silence" }])
    assert.equal(w.canHear(a, b, 30), false)
    w.setZones([{ ...zone, kind: "fog" }])
    assert.equal(w.canSee(a, b), false)
    assert.equal(w.lineOfEffect(a, b), true)
    w.setZones([{ ...zone, kind: "darkness" }])
    assert.equal(w.canSee(a, b), false)
    a.senses.truesight = 30
    assert.equal(w.canSee(a, b), true)
    w.setZones([{ ...zone, kind: "barrier" }])
    assert.equal(w.lineOfEffect(a, b), false)
    assert.equal(w.canPlace(a, zone.position, []), false)
    w.setZones([{ ...zone, kind: "daylight", radius: 10, dimRadius: 20 }])
    assert.equal(w.illumination(b), "bright")
    assert.equal(w.illumination(unit(6, 1)), "dim")
    w.setZones([])
    assert.equal(w.illumination(b), "dark")
})

test("level-scoped walls isolate floors, elevation contributes to range and stairs have a movement cost", () => {
    const floors = {
        levels: [{ id: "hall", elevation: { bottom: 0 } }, { id: "loft", elevation: { bottom: 10 } }],
        walls: [{ ...partition, levels: ["hall"] }]
    }
    const floor = (x, levelId, elevation) => unit(x, 1, { position: { x, y: 1, levelId, elevation } })
    const a = floor(1, "hall", 0), b = floor(5, "loft", 10)
    const w = world(floors)
    assert.equal(w.canSee(a, b), false)
    assert.equal(w.canHear(a, b, 100), false)
    assert.equal(w.lineOfEffect(a, b), false)
    assert.deepEqual(w.path(a, b, 5, [a, b]), [])
    assert.equal(w.canSee(floor(1, "loft", 10), b), true)
    assert.equal(w.canSee(a, floor(5, "hall", 0)), false)
    assert.equal(w.distance(a, floor(1, "hall", 15)), 15)
    const stairs = { id: "stairs", levels: ["hall", "loft"], shapes: [{ type: "rectangle", x: 200, y: 100, width: 100, height: 100 }],
        behaviors: [{ type: "changeLevel", system: { movementActions: ["walk"] } }] }
    const route = world({ ...floors, regions: [stairs] }).path(a, b, 5, [a, b])
    assert.equal(route.at(-1).levelId, "loft")
    assert.equal(route.at(-1).elevation, 10)
    assert.equal(totalFeet(route), 25)
})

test("typed regions respect holes and movement cost, deterministic portals and warning-only script handling", () => {
    const rect = x => ({ type: "rectangle", x, y: 0, width: 100, height: 100 })
    const mud = { id: "mud", shapes: [rect(100), rect(200), { ...rect(200), hole: true }],
        behaviors: [{ type: "modifyMovementCost", system: { difficulties: { walk: 2 } } }] }
    const script = { id: "gm", name: "Опасная зона", shapes: [rect(200)],
        behaviors: [{ type: "executeScript", system: { get source() { assert.fail("Script content was accessed") } } }] }
    const shot = captureScene(scene({ height: 100, regions: [mud, script] }))
    assert.ok(shot.warnings.some(s => s.includes("Опасная зона") && s.includes("executeScript")))
    const a = unit(0, 0), b = unit(4, 0)
    const w = createSceneRuntime(shot)
    assert.deepEqual(w.path(a, b, 5, [a, b]).map(s => s.cost), [10, 5, 5])
    w.setZones([{ id: "terrain", kind: "difficultTerrain", position: { x: 2, y: 0 }, radius: 2 }])
    assert.deepEqual(w.path(a, b, 5, [a, b]).map(s => s.cost), [10, 10, 5])
    const entrance = { id: "in", shapes: [rect(100)], behaviors: [{ type: "teleportToken",
        system: { destinations: new Set(["Scene.keep.Region.out"]), placement: "center" } }] }
    const exit = { id: "out", shapes: [rect(600)] }
    const shortcut = world({ walls: [partition], regions: [entrance, exit] })
    const path = shortcut.path(a, unit(7, 0), 5, [a])
    assert.equal(path.at(-1).x, 6)
    assert.equal(path.at(-1).teleport, true)
    assert.equal(totalFeet(path), 5)
})

test("finite perception, token vision arcs and full-height darkness between lit endpoints affect sight", () => {
    const shot = captureScene(scene({
        tokens: [{ id: "lookout", x: 100, y: 0, rotation: 0, sight: { enabled: true, angle: 90 },
            detectionModes: { lightPerception: { enabled: true, range: 10 } } }]
    }))
    const actor = shot.tokens[0], w = createSceneRuntime(shot)
    assert.equal(w.canSee(actor, unit(1, 2)), true)
    assert.equal(w.canSee(actor, unit(3, 0)), false)
    assert.equal(w.canSee(actor, unit(1, 3)), false)
    const shade = world({ lights: [{ id: "black", x: 350, y: 150, config: { dim: 5, negative: true } }] })
    const a = unit(1, 1), b = unit(5, 1)
    assert.equal(shade.illumination(a), "bright")
    assert.equal(shade.illumination(b), "bright")
    assert.equal(shade.canSee(a, b), false)
    assert.equal(shade.lineOfEffect(a, b), true)
    a.senses = { truesight: 20 }
    assert.equal(shade.canSee(a, b), true)
})

test("a partially exposed target remains visible when a corner hides the center", () => {
    const w = world({ walls: [{ ...partition, c: [300, 0, 300, 280] }] })
    const a = unit(0, 2), b = unit(4, 2)
    assert.equal(w.cover(a, b), 5)
    assert.equal(w.canSee(a, b), true)
})

test("three-axis distance follows Foundry grid costs and disjoint elevations can share a cell", () => {
    const a = unit(0, 0), b = unit(1, 1, { position: { x: 1, y: 1, elevation: 5 } })
    for (const [diagonals, feet] of [[0, 5], [1, Math.sqrt(3) * 5], [2, 8.75], [3, 15], [4, 5], [5, 10], [6, 15]]) {
        const w = world({ grid: { ...scene().grid, diagonals } })
        assert.ok(Math.abs(w.distance(a, b) - feet) < 1e-6)
        assert.equal(w.canPlace(a, { x: 1, y: 1, elevation: 0 }, [b]), true)
        assert.equal(w.canPlace(a, { x: 1, y: 1, elevation: 1 }, [b]), false)
    }
})

test("repeated path calls re-evaluate changed occupants, zones, doors and actor footprint", () => {
    const w = world({ height: 100, walls: [gate] })
    const a = unit(0, 0), b = unit(5, 0), c = unit(3, 0)
    const list = [a, b, c]
    const route = () => w.path(a, b, 5, list)
    assert.deepEqual(route(), [])
    c.position.x = 8
    const path = route()
    path[0].x = 100
    assert.equal(route()[0].x, 1)
    assert.equal(route().some(s => s.doorId === gate.id), true)
    assert.equal(w.door(gate.id, true, unit(2, 0)), true)
    assert.equal(route().some(s => s.doorId), false)
    w.setZones([{ id: "sphere", kind: "barrier", position: { x: 1, y: 0 }, radius: 1 }])
    assert.deepEqual(route(), [])
    w.setZones([])
    a.size.height = 2
    assert.deepEqual(route(), [])
    a.size.height = 1
    assert.equal(route().length, 4)
})

test("effect templates get the captured scene scale through the runtime", () => {
    const w = world({ grid: { type: 1, size: 80, distance: 10, units: "ft" } })
    assert.equal(w.grid.feet, 10)
    assert.equal(w.grid.size, 80)
})

test("unassigned and excluded token lights stay in the scene, without duplicating a moving carrier", () => {
    const shot = captureScene(scene({
        environment: unlit,
        tokens: [{ id: "beacon", x: 100, y: 100, light: { bright: 5 } },
            { id: "bystander", x: 400, y: 100, actorId: "npc", light: { dim: 5 } },
            { id: "torch", x: 700, y: 100, actorId: "pc", light: { bright: 5 } }]
    }))
    const w = createSceneRuntime(shot)
    const bystander = { ...shot.tokens[1], excluded: true }
    const carrier = { ...shot.tokens[2], position: { x: 7, y: 4 } }
    w.setTokens([bystander, carrier])
    assert.equal(w.illumination(unit(1, 1)), "bright")
    assert.equal(w.illumination(unit(4, 1)), "dim")
    assert.equal(w.illumination(unit(7, 1)), "dark")
    assert.equal(w.illumination(unit(7, 4)), "bright")
    w.setTokens([carrier])
    assert.equal(w.illumination(unit(4, 1)), "dim")
    carrier.light = null
    assert.equal(w.illumination(unit(7, 4)), "dark")
})

test("Foundry hidden and burrowing tokens stop emitting light and darkness without losing their light settings", () => {
    const shot = captureScene(scene({ environment: unlit, tokens: [
        { id: "torch", x: 100, y: 100, hidden: true, light: { bright: 10 } },
        { id: "shade", x: 600, y: 100, actor: { statuses: new Set(["burrow"]) }, light: { negative: true, dim: 10 } }
    ] }))
    const w = createSceneRuntime(shot)
    const [torch, shade] = structuredClone(shot.tokens)
    assert.deepEqual([w.illumination(torch), w.illumination(shade)], ["dark", "dark"])
    w.setTokens([torch, shade])
    torch.hidden = false
    shade.conditions = []
    assert.deepEqual([w.illumination(torch), w.illumination(shade)], ["bright", "magicalDarkness"])
    torch.conditions = ["burrow"]
    shade.hidden = true
    assert.deepEqual([w.illumination(torch), w.illumination(shade)], ["dark", "dark"])
    assert.equal(shot.tokens[0].hidden, true)
})

test("two spells meeting exactly on a closed door cannot dispel one another through the door", () => {
    const w = world({ walls: [gate] })
    const dark = { kind: "darkness", position: { x: 1, y: 1 }, radius: 15 }
    const light = { kind: "light", position: { x: 6.5, y: 1 }, radius: 20, dimRadius: 40 }
    const opener = unit(2, 1)
    assert.equal(w.lightsOverlap(dark, light), false)
    assert.equal(w.door(gate.id, true, opener), true)
    assert.equal(w.lightsOverlap(dark, light), true)
    assert.equal(w.door(gate.id, false, opener), true)
    assert.equal(w.lightsOverlap(light, dark), false)
})

test("spell terrain cost includes the door opened by the very same step and all following steps", () => {
    const w = world({ walls: [gate], height: 100 })
    const a = unit(2, 0), b = unit(4, 0)
    w.setZones([{ kind: "difficultTerrain", blockedByWalls: true, position: { x: 2, y: 0 }, radius: 10 }])
    const route = w.path(a, b, 0, [])
    assert.deepEqual(route.map(s => [s.doorId, s.cost]), [[gate.id, 10], [undefined, 10]])
    assert.equal(w.doors.get(gate.id), false)
    assert.equal(w.door(gate.id, true, a), true)
    assert.equal(totalFeet(w.path(a, b, 0, [])), totalFeet(route))
})

test("vertical rays cross floating fog, silence, barriers and magical darkness between clear endpoints", () => {
    const w = world({})
    const a = unit(1, 1), b = unit(1, 1, { id: "above", position: { x: 1, y: 1, elevation: 30 } })
    const zone = { position: { x: 1, y: 1, elevation: 15 }, radius: 4 }
    const seen = []
    for (const kind of ["fog", "darkness", "silence", "barrier"]) {
        w.setZones([{ ...zone, kind }])
        seen.push(kind === "silence" ? w.canHear(a, b, 60) : kind === "barrier" ? w.lineOfEffect(a, b) : w.canSee(a, b))
    }
    assert.deepEqual(seen, [false, false, false, false])
    w.setZones([])
    assert.equal(w.canSee(a, b), true)
    assert.equal(w.canHear(a, b, 60), true)
    assert.equal(w.lineOfEffect(a, b), true)
})

test("ice uses the ray height at the wall, including when the observer and target trade places", () => {
    const w = world({})
    const high = unit(1, 1, { position: { x: 1, y: 1, elevation: 20 } }), low = unit(7, 1)
    const ice = { kind: "iceWall", radius: 10, position: { x: 2.5, y: 1 }, segment: [3, 0, 3, 5] }
    w.setZones([ice])
    assert.equal(w.canSee(low, high), true)
    assert.equal(w.canSee(high, low), true)
    w.setZones([{ ...ice, position: { x: 5.5, y: 1 }, segment: [6, 0, 6, 5] }])
    assert.equal(w.lineOfEffect(high, low), false)
    assert.equal(w.lineOfEffect(low, high), false)
    w.setZones([{ ...ice, position: { ...ice.position, elevation: 30 } }])
    assert.equal(w.canSee(high, low), true)
    assert.equal(w.canPlace(low, { x: 2.5, y: 1 }, []), true)
})

test("silence cannot cut off two listeners on the far side of a closed door", () => {
    const w = world({ walls: [gate] })
    const a = unit(3, 0), b = unit(3, 3)
    w.setZones([{ kind: "silence", position: { x: 2, y: 1 }, radius: 20 }])
    assert.equal(w.canHear(a, b, 20), true)
    assert.equal(w.door(gate.id, true, a), true)
    assert.equal(w.canHear(a, b, 20), false)
})

test("dnd5e blindsight uses sight blockers without window thresholds, independently of movement", () => {
    const a = unit(2, 1, { senses: { blindsight: 20 }, conditions: ["blinded"] }), b = unit(5, 1)
    const bars = world({ walls: [{ ...partition, move: 20, sight: 0 }] })
    assert.equal(bars.canSee(a, b), true)
    assert.equal(bars.lineOfEffect(a, b), false)
    const window = world({ walls: [{ ...partition, sight: 30, threshold: { sight: 5 } }] })
    assert.equal(window.canSee(a, b), false)
    assert.equal(window.canSee(unit(2, 1), b), true)
})

test("the default floor works for newly placed heroes and actor body replacement never blocks itself", () => {
    const w = world({ initialLevel: "first", levels: [{ id: "first" }, { id: "other" }] })
    const a = unit(1, 1, { tokenId: "foundry", id: "fighter-run", position: { x: 1, y: 1, levelId: "first" } })
    const candidate = unit(3, 1, { position: { x: 3, y: 1, levelId: "" } })
    assert.equal(w.canPlace(candidate, candidate.position, [a]), true)
    assert.equal(w.canSee(a, candidate), true)
    const form = unit(1, 1, { id: a.id, size: { width: 2, height: 2 } })
    assert.equal(w.canPlace(form, a.position, [a]), true)
    assert.equal(w.canPlace(form, a.position, [a, unit(2, 2)]), false)
})

test("cached observation never leaks through a newly closed door, a changed level, a moved token or smoke", () => {
    const w = world({ walls: [{ ...gate, ds: 1 }], levels: [{ id: "hall" }, { id: "up" }] })
    const a = unit(2, 1), b = unit(4, 2)
    assert.equal(w.canSee(a, b), true)
    assert.equal(w.door(gate.id, false, a), true)
    assert.equal(w.canSee(a, b), false)
    b.position.x = 1
    assert.equal(w.canSee(a, b), true)
    b.position.levelId = "up"
    assert.equal(w.canSee(a, b), false)
    b.position.levelId = "hall"
    w.setZones([{ id: "mist", position: { x: 1, y: 2 }, radius: 2, kind: "fog" }])
    assert.equal(w.canSee(a, b), false)
    w.setZones([])
    assert.equal(w.canSee(a, b), true)
    b.conditions = ["invisible"]
    assert.equal(w.canSee(a, b), false)
})

test("D&D terrain distinguishes magical areas, innate exceptions and Land's Stride", () => {
    const region = (x, magical) => ({ id: String(x), shapes: [{ type: "rectangle", x, y: 0, width: 100, height: 100 }],
        behaviors: [{ type: "dnd5e.difficultTerrain", system: { magical, types: ["plants"], ignoredDispositions: [1] } }] })
    const w = world({ height: 100, regions: [region(100, false), region(200, true)] })
    const a = unit(0, 0), b = unit(3, 0)
    assert.deepEqual(w.path(a, b, 5).map(s => [s.terrain, s.cost, s.baseCost]), [["ordinary", 10, 5], ["magical", 10, 5]])
    a.srd = { features: { "lands-stride": true } }
    assert.deepEqual(w.path(a, b, 5).map(s => s.cost), [5, 10])
    a.disposition = 1
    assert.deepEqual(w.path(a, b, 5).map(s => s.cost), [5, 5])
})

test("only a climb-only region charges extra vertical movement, waived by Second-Story Work", () => {
    const stairs = { id: "rock", levels: ["base", "top"], shapes: [{ type: "rectangle", x: 0, y: 0, width: 100, height: 100 }],
        behaviors: [{ type: "changeLevel", system: { movementActions: ["climb"] } }] }
    const w = world({ levels: [{ id: "base", elevation: { bottom: 0 } }, { id: "top", elevation: { bottom: 15 } }], regions: [stairs] })
    const a = unit(0, 0), b = unit(1, 0, { position: { x: 1, y: 0, levelId: "top", elevation: 15 } })
    assert.equal(w.path(a, b, 5)[0].cost, 30)
    a.srd = { features: { "second-story-work": true } }
    assert.equal(w.path(a, b, 5)[0].cost, 15)
})

test("devil sight, selective illusions and plant growth use only the affected viewer and vegetation", () => {
    const w = world({ height: 100, regions: [{ id: "vines", shapes: [{ type: "rectangle", x: 100, y: 0, width: 100, height: 100 }],
        behaviors: [{ type: "dnd5e.difficultTerrain", system: { types: ["plants"] } }] }] })
    const a = unit(0, 0), b = unit(3, 0)
    const area = { position: { x: 1, y: 0 }, radius: 15 }
    w.setZones([{ ...area, kind: "darkness" }])
    assert.equal(w.canSee(a, b), false)
    a.srd = { features: { "devils-sight": true } }
    assert.equal(w.canSee(a, b), true)
    w.setZones([{ ...area, kind: "illusion", clearFor: [a.id] }])
    assert.equal(w.canSee(a, b), true)
    assert.equal(w.canSee(b, a), false)
    w.setZones([{ ...area, kind: "difficultTerrain", difficulty: 4, plantsOnly: true }])
    assert.deepEqual(w.path(a, b, 5).map(s => s.cost), [20, 5])
})

test("priority of a light supersedes brightness, ties prefer darkness then bright, regardless of order",()=>{
    const source=(id,config)=>({...lamp,id,config})
    const bright=source("bright",{priority:0,bright:10})
    for (const [other,expected] of [[{priority:1,dim:10},"dim"],[{priority:0,dim:10},"bright"],
        [{priority:0,dim:10,negative:true},"magicalDarkness"],[{priority:-1,dim:10,negative:true},"bright"]]) {
        const lights=[bright,source("other",other)]
        for (const order of [lights,lights.slice().reverse()]) {
            const w=world({environment:unlit,lights:order})
            assert.equal(w.illumination(unit(1,2)),expected)
        }
    }
})

test("allied bodies cost difficult terrain to cross without becoming legal endpoints, independent of cache history",()=>{
    const w=world({height:100})
    const a=unit(0,0,{team:"party"}),ally=unit(1,0,{team:"party"}),other=unit(2,0,{team:"party"}),foe=unit(5,0,{team:"enemy"})
    const all=[a,ally,other,foe]
    w.setTokens(all)
    const cross=()=>w.path(a,foe,5)
    assert.equal(w.canPlace(a,ally.position),false)
    assert.equal(w.forcedMovement(a)(ally.position),false)
    assert.deepEqual(w.path(a,ally,0),[])
    assert.equal(totalFeet(cross()),30)
    assert.equal(cross().at(-1).x,4)
    assert.deepEqual(cross().map(p=>p.cost),[10,10,5,5])
    for (const team of ["enemy","neutral","party"]) {
        ally.team=team
        assert.equal(totalFeet(cross()),team==="party"?30:0)
    }
    a.ignoredTerrain=["all"]
    assert.equal(totalFeet(cross()),20)
    assert.equal(w.canPlace(a,other.position),false)
    assert.deepEqual(w.path(a,unit(3,0),5,[a,ally,other,unit(3,0,{team:"enemy"})]),[])
})
test("walls and forbidden doors still block the corridor, a normal door can be opened on the way through a friend",()=>{
    for(const changes of [{},{door:0},{door:2},{ds:2}]) {
        const w=world({height:100,walls:[{...gate,c:[200,0,200,100],...changes}]})
        const a=unit(0,0,{team:"enemy"}),ally=unit(1,0,{team:"enemy"}),foe=unit(4,0,{team:"party"})
        const route=w.path(a,foe,5,[a,ally,foe])
        const ordinary=!Object.keys(changes).length
        assert.equal(totalFeet(route),ordinary?20:0)
        assert.equal(route.some(s=>s.doorId===gate.id),ordinary)
        assert.ok(!w.doors.get(gate.id))
    }
})

test("unchanged unreachable goals reuse the failed search across targets and invalidate it on motion, a new profile, new terrain or a door",()=>{
    const snapshot=captureScene(scene({walls:[{...partition,sight:0}]}))
    let checks=0
    const w=createSceneRuntime({...snapshot,get bounds(){checks++;return snapshot.bounds}})
    const mover=unit(1,2,{team:"party"})
    const foes=[0,1,2,3].map(y=>unit(7,y,{team:"enemy"}))
    w.setTokens([mover,...foes])
    const run=()=>{checks=0;for (const t of foes) assert.deepEqual(w.path(mover,t,5),[]);return checks}
    const first=run()
    assert.ok(first>0)
    assert.equal(run(),0)
    foes[0].position.y=.25
    assert.ok(run()>0)
    assert.equal(run(),0)
    mover.ignoredTerrain=["all"]
    assert.ok(run()>0)
    mover.srdHold={target:foes[1]}
    assert.ok(run()>0)
    w.setZones([{kind:"difficultTerrain",position:{x:2,y:2},radius:5}])
    assert.ok(run()>0)
    assert.equal(run(),0)
    assert.ok(w.path(mover,unit(2,2),0).length)
    assert.equal(run(),0)
    mover.position.x=4
    assert.ok(w.path(mover,foes[1],5).length)
})
test("a closed door invalidates a prior result even for a target other than the last one",()=>{
    const w=world({walls:[gate]})
    const a=unit(2,2),b=unit(6,2),c=unit(7,3)
    const occupied=[a,b,c]
    for (const t of [b,c,b]) assert.ok(w.path(a,t,5,occupied).some(s=>s.doorId))
    assert.ok(w.door(gate.id,true,a,occupied))
    for (const t of [c,b]) assert.ok(w.path(a,t,5,occupied).every(s=>!s.doorId))
    assert.ok(w.door(gate.id,false,a,occupied))
    assert.ok(w.path(a,c,5,occupied).some(s=>s.doorId))
})

test("a nimble halfling can cross a larger foe as difficult terrain, including after changes of size",()=>{
    const w=world({height:100})
    const actor=unit(0,0,{team:"party",srd:{features:{},sizeRank:1}})
    const guard=unit(1,0,{team:"enemy",srd:{sizeRank:2}})
    const foe=unit(4,0,{team:"enemy"})
    w.setTokens([actor,guard,foe])
    const path=()=>w.path(actor,foe,5)
    assert.deepEqual(path(),[])
    actor.srd.features["halfling-nimbleness"]=true
    assert.deepEqual(path().map(step=>step.cost),[10,5,5])
    assert.equal(w.canPlace(actor,guard.position),false)
    assert.equal(w.forcedMovement(actor)(guard.position),false)
    assert.deepEqual(w.path(actor,guard,0),[])
    delete guard.srd.sizeRank
    assert.equal(totalFeet(path()),20)
    guard.srd.sizeRank=1
    assert.deepEqual(path(),[])
    guard.srd.sizeRank=2
    assert.equal(totalFeet(path()),20)
    actor.srd.sizeRank=2
    assert.deepEqual(path(),[])
})

import {EncounterSimulator} from "../scripts/combat-simulator.mjs"

const little=(x,y)=>unit(x,y,{size:{width:.5,height:.5}})
test("square reach uses occupied cells for Tiny targets, including the fallback with no snapshot",()=>{
    const sim=new EncounterSimulator(),grid=world()
    const checks=[(a,b)=>grid.distance(a,b),(a,b)=>sim.distance({},a,b)]
    for (const reach of checks) for (const dx of [0,.25,.5]) for (const dy of [0,.25,.5]) {
        const owl=little(3+dx,2+dy)
        for(const [other,dist] of [
            [unit(2,2),5],[unit(4,2),5],[unit(3,1),5],[unit(3,3),5],[unit(4,3),5],
            [unit(1,2),10],[unit(5,2),10],[little(3.5,2.5),0],[little(4.5,2),5],
            [unit(1,1,{size:{width:2,height:2}}),5],[unit(4,1,{size:{width:2,height:2}}),5]
        ]) {
            assert.equal(reach(owl,other),dist)
            assert.equal(reach(other,owl),dist)
        }
    }
})
test("measuring reach leaves the actual tiny footprint, wall rays, elevation, diagonals and gridless distances alone",()=>{
    const half=little(1,1), neighbor=little(1.5,1.5)
    const partition={id:"short",c:[150,0,150,500],move:20,sight:20}
    const w=world({walls:[partition]})
    assert.ok(w.canPlace(half,half.position,[neighbor]))
    assert.ok(w.canPlace(neighbor,neighbor.position,[half]))
    assert.ok(!w.lineOfEffect(half,neighbor))
    assert.equal(w.distance(half,neighbor),0)
    assert.equal(w.distance(half,{...neighbor,position:{...neighbor.position,elevation:10}}),10)
    const diagonal=world({grid:{type:1,distance:5,units:"ft",size:100,diagonals:4}})
    assert.equal(diagonal.distance(half,unit(3,3)),15)
    const free=world({grid:{type:0,distance:5,units:"ft",size:100}})
    assert.ok(Math.abs(free.distance(half,unit(2,.75))-6.25)<1e-6)
    assert.equal(half.size.width,.5)
    assert.equal(half.position.x,1)
})
test("Tiny actors stop exactly adjacent for melee, on either side of the destination",()=>{
    const w=world()
    for(const [x,y] of [[1,6],[6,1]]) {
        const a=little(x,2),b=unit(y,2)
        const path=w.path(a,b,5,[a,b])
        assert.equal(path.length,4)
        assert.equal(w.distance({...a,position:path.at(-1)},b),5)
        assert.equal(w.distance({...a,position:path.at(-2)},b),10)
    }
})

test("fallback five-foot grid includes altitude even when the scene is unavailable",()=>{
    const sim=new EncounterSimulator()
    const a=unit(2,1), b=little(1,1)
    b.position.elevation=10
    assert.equal(sim.distance({},a,b),10)
    assert.equal(sim.distance({},b,a),10)
    a.position.elevation=5
    assert.equal(sim.distance({},a,b),5)
    assert.equal(sim.distance({},b,a),5)
    a.position.elevation=10
    assert.equal(sim.distance({},a,b),5)
    assert.equal(sim.distance({},b,a),5)
})

function watchedCorridor({blocked=false,opened=false,second=false}={}) {
    const walls=[{...gate,ds:opened?1:0,c:[300,0,300,100]}]
    if (second) walls.push({...gate,id:"other",c:[500,0,500,100]})
    const sceneData=captureScene(scene({height:100,environment:unlit,walls,lights:[{...lamp,y:50}]}))
    let reads=0
    const observed={...sceneData,walls:sceneData.walls.map(w=>({...w,get move(){reads++;return w.move}}))}
    const w=createSceneRuntime(observed)
    const a=unit(0,0),b=unit(5,0),friend=unit(2,0)
    const blocker=unit(3,0,{team:"enemy",dead:!blocked})
    const people=[a,b,blocker]
    w.setTokens(people)
    function route(world=w,goal=b) {
        reads=0
        const path=world.path(a,goal,5,people)
        return {reads,path}
    }
    function toggle(open) {
        assert.ok(w.door("wall",open,friend))
    }
    return {w,a,b,route,toggle,blocker,observed}
}

test("returning one door to the prior state reuses only an identical route and always refreshes light, sight and sound",()=>{
    for (const opened of [false,true]) {
        const {w,a,b,route,toggle,observed}=watchedCorridor({opened})
        const initial=route(),before=w.sightRevision
        assert.ok(initial.reads>0 && initial.path.length)
        assert.equal(initial.path.some(p=>p.doorId==="wall"),!opened)
        const frozen=structuredClone(initial.path)
        initial.path[0].x=100
        for(const open of [!opened,opened]) {
            toggle(open)
            assert.equal(w.canSee(a,b),open)
            assert.equal(w.canHear(a,b,30),open)
            assert.equal(w.illumination(b.position),open?"dim":"dark")
        }
        assert.equal(w.sightRevision,before+2)
        const cached=route()
        assert.deepEqual(cached.path,frozen)
        assert.equal(cached.reads,0)
        const fresh=route(createSceneRuntime(observed))
        assert.ok(fresh.reads>0)
        assert.deepEqual(fresh.path,frozen)
        toggle(!opened)
        const changed=route()
        assert.equal(changed.path.some(p=>p.doorId==="wall"),opened)
    }
})

test("empty paths survive a reverted door cycle but not a changed occupant, a second door or an area update",()=>{
    for (const event of ["none","body","second","area","position"]) {
        const {w,a,b,route,toggle,blocker}=watchedCorridor({blocked:true,second:event==="second"})
        const first=route()
        assert.deepEqual(first.path,[])
        assert.ok(first.reads>0)
        toggle(true)
        if (event==="body") blocker.dead=true
        if (event==="second") assert.ok(w.door("other",true,b))
        if (event==="area") w.setZones([{id:"sleet",kind:"difficultTerrain",position:{x:1,y:0},radius:5}])
        if (event==="position") a.position.x=1
        toggle(false)
        const next=route()
        assert.equal(next.reads===0,event==="none",event)
        assert.equal(!!next.path.length,event==="body",event)
    }
})

test("open passage inspections belong only to this observer and this opening",()=>{
    const snapshot=captureScene(scene({walls:[{...gate,ds:1}]}))
    const original=structuredClone(snapshot)
    const w=createSceneRuntime(snapshot)
    const a=unit(1,2),b=unit(1,3)
    const passage=(world,actor)=>world.searchDoors(actor).find(row=>row.contact.passageId===gate.id)
    const lead=passage(w,a)
    assert.ok(lead)
    assert.equal(lead.contact.doorId,undefined)
    assert.ok(lead.contact.position.x>=3)
    assert.ok(passage(w,a),"preview is read-only")
    assert.ok(passage(w,b))
    w.inspectDoor(a,gate.id)
    assert.equal(passage(w,a),undefined)
    assert.ok(passage(w,b))
    assert.ok(passage(createSceneRuntime(snapshot),a))
    assert.equal(w.door(gate.id,true,a,[],30),false)
    assert.equal(passage(w,a),undefined)
    assert.ok(w.door(gate.id,false,a,[],30))
    assert.equal(w.searchDoors(a)[0]?.contact.doorId,gate.id)
    assert.ok(w.door(gate.id,true,a,[],30))
    assert.ok(passage(w,a))
    assert.deepEqual(snapshot,original)
})

test("an open door outside perception, beyond search reach or behind a wall is not a lead",()=>{
    const a=unit(0,2)
    for(const options of [
        {walls:[{...gate,ds:1},{id:"block",c:[200,0,200,500],sight:20,move:20}]},
        {walls:[{...gate,ds:1,c:[800,0,800,500]}]},
        {walls:[{...gate,ds:1}],environment:unlit},
        {walls:[{...gate,ds:1,door:2}]}
    ]) assert.deepEqual(world(options).searchDoors(a),[])
    a.senses={darkvision:30}
    assert.ok(world({walls:[{...gate,ds:1}],environment:unlit}).searchDoors(a).length)
})

test("door searches include exactly 30 feet from occupied space while opening still needs actual reach",()=>{
    for(const ds of [0,1]) {
        const wall={...gate,c:[900,0,900,500],ds}
        const w=world({width:1800,walls:[wall]})
        for(const size of [1,2]) {
            for(const right of [true,false]) {
                const origin=right ? 9+6 : 9-6-size
                const actor=unit(origin,1,{size:{width:size,height:size}})
                const doors=w.searchDoors(actor)
                assert.equal(doors.length,1,JSON.stringify({right,size,ds}))
                assert.equal(doors[0].distance,30)
                assert.equal(doors[0].contact[ds?"passageId":"doorId"],wall.id)
                assert.deepEqual(w.nearbyDoors(actor),[])
                assert.ok(!w.door(wall.id,!ds,actor,[actor]))
                actor.position.x+=right ? 1 : -1
                assert.deepEqual(w.searchDoors(actor),[])
            }
        }
        for(const restricted of [{ds:2},{door:2}]) {
            const blocked=world({walls:[{...wall,...restricted}]})
            assert.deepEqual(blocked.searchDoors(unit(2,2)),[])
        }
    }
})

test("diagonal passages use the closest accessible distance under the map's metric",()=>{
    const actor=unit(0,0)
    for (const [type,diagonals,cells] of [[0,0,Math.sqrt(65)],[1,0,6],[1,1,6*Math.SQRT2],
        [1,2,9],[1,3,11],[1,4,8.5],[1,5,9],[1,6,11]]) {
        for (const c of [[600,900,800,500],[800,500,600,900]]) {
            const w=world({height:1200,walls:[{...gate,c}],grid:{...scene().grid,type,diagonals}})
            const [lead]=w.searchDoors(actor,cells*5)
            assert.ok(lead && Math.abs(lead.distance-cells*5)<1e-6,JSON.stringify({type,diagonals,c,lead}))
            assert.equal(w.searchDoors(actor,cells*5-0.01).length,0)
        }
    }
})

test("an ordinary passage on a hex edge does not round up to another cell",()=>{
    for (const type of [2,3,4,5]) {
        const c=type<4?[900,0,900,500]:[0,900,500,900]
        const actor=type<4?unit(2,1):unit(1,2)
        const w=world({height:1200,walls:[{...gate,c}],grid:{...scene().grid,type}})
        assert.equal(w.searchDoors(actor)[0]?.distance,30,"orientation "+type)
        assert.deepEqual(w.searchDoors(actor,29.99),[])
    }
})

test("cover on open ground immediately follows temporary walls, barriers and creatures",()=>{
    const w=world({walls:[]}),a=unit(1,1),b=unit(7,1)
    assert.equal(w.cover(a,b),0)
    w.setZones([{kind:"iceWall",radius:10,position:{x:2.5,y:1},segment:[3,0,3,5]}])
    assert.equal(w.cover(a,b),Infinity)
    w.setZones([{id:"field",kind:"barrier",position:{x:4,y:1},radius:5}])
    assert.equal(w.cover(a,b),Infinity)
    w.setZones([])
    w.setTokens([a,b,unit(3,1)])
    assert.equal(w.cover(a,b),2)
    w.setTokens([a,b])
    assert.equal(w.cover(a,b),0)
    b.position.levelId="upper"
    assert.equal(w.cover(a,b),Infinity)
})

test("a visible former position has a blind corner only while its neighboring door blocks sight",()=>{
    const w=world({walls:[{...gate,c:[300,100,300,300]}]})
    const observer=unit(1,3),last=unit(6,3),helper=unit(2,2)
    w.setTokens([observer,helper])
    assert.ok(w.canSee(observer,last))
    assert.equal(w.screenedArea(observer,last),true)
    assert.ok(w.door("wall",true,helper))
    assert.equal(w.screenedArea(observer,last),false)
    assert.ok(w.door("wall",false,helper))
    assert.equal(w.screenedArea(observer,last),true)
})
