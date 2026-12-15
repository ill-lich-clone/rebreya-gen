import { body, nearest, onLevel, squared } from "./geometry.mjs"

export const environmentalSpells = new Set(["gate", "transport-via-plants", "tree-stride", "word-of-recall",
    "control-water", "passwall", "stone-shape", "meld-into-stone"])

function wallSection({ state, actor }, key, p) {
    const { scene, world } = state
    const feet = world.grid.feet
    const reach = key === "passwall" ? 30 : 5
    const actorWidth = 2 * Math.max(p.w, p.h) * feet
    let best, score = Infinity
    for (const w of scene.walls) {
        if (w.door || !w.move || !onLevel(w, p) || !(w.thickness > 0)) continue
        if (key === "passwall") {
            if (!["wood", "plaster", "stone"].includes(w.material) || w.thickness > 20) continue
        } else if (w.material !== "stone") continue
        if (key === "stone-shape" && w.thickness >= 5) continue
        const [x, y, u, v] = w.c
        const length = Math.hypot(u - x, v - y)
        if (!length) continue
        if (key === "meld-into-stone" && (w.thickness < actorWidth || length * feet < actorWidth ||
            actor.speed - (actor.movementSpent || 0) < 5)) continue
        const q = nearest(p, ...w.c)
        const d = Math.sqrt(squared(q, p)) * feet
        if (d > reach || d >= score) continue
        const position = { ...actor.position, elevation:p.elevation, x: q.x - 0.5, y: q.y - 0.5, levelId: p.levelId }
        if (!world.canSee(actor, { position }) || !world.lineOfEffect(actor, { position })) continue
        const t = Math.hypot(q.x - x, q.y - y) / length
        const width = Math.min(1, 5 / (length * feet))
        const start = Math.min(1 - width, Math.max(0, t - width / 2))
        const end=start+width, height=key==="passwall"?8:5
        if (state.srdZones?.some(({zone:z})=>z.wallId===w.id && z.position.levelId===p.levelId &&
            start<z.end && end>z.start && p.elevation<(z.position.elevation??0)+(z.height??8) &&
            p.elevation+height>(z.position.elevation??0))) continue
        best = { wallId: w.id, start, end, position, height }
        score = d
    }
    return best
}

// A marked trunk is a point on the level. Width is the maximum
// supported creature size, not a wall or a second token.
export function* strideRoutes({state,actor}) {
    const {world,scene}=state
    if (!world || !scene || !actor.position) return
    const p=body(world.grid,actor)
    p.levelId ||= scene.defaultLevel
    const floor=scene.levels.find(l=>l.id===p.levelId)?.bottom ?? 0
    const width=Math.max(actor.size.width,actor.size.height)*world.grid.feet
    const entries=[],trees=[]
    for (const r of world.landmarks) {
        if (!r.tree?.species.trim() || r.tree.living===false || r.tree.width<width || !onLevel(r,p)) continue
        const elevation=r.bottom ?? floor
        if (!r.contains({x:r.x,y:r.y,elevation,levelId:p.levelId})) continue
        const trunk={species:r.tree.species.trim(),position:{x:r.x-.5,y:r.y-.5,levelId:p.levelId,elevation}}
        trees.push(trunk)
        if (world.distance(actor,trunk)<=5 && world.lineOfEffect(actor,trunk,true)) entries.push(trunk)
    }
    for (const entry of entries) for (const exit of trees) {
        if (entry===exit || entry.species!==exit.species) continue
        const distance=world.distance(entry,exit)
        if (distance>0 && distance<=500) yield {position:entry.position,destination:exit.position}
    }
}

export function destinationFor({ state, actor }, key) {
    const { world, scene } = state
    if (!world || !scene || !actor.position) return null
    const grid = world.grid
    const p = body(grid, actor)
    p.levelId ||= scene.defaultLevel
    if (["passwall", "stone-shape", "meld-into-stone"].includes(key)) return wallSection({ state, actor }, key, p)
    if (key === "word-of-recall") {
        const shrine = actor.refuge ?? scene.tokens.find(t => t.tokenId === actor.tokenId)?.refuge
        if (!shrine?.sceneId || shrine.sceneId !== scene.id || !Number.isFinite(shrine.x) || !Number.isFinite(shrine.y)) return null
        if (shrine.levelId && !scene.levels.some(l => l.id === shrine.levelId)) return null
        const { x, y } = shrine, bounds = scene.bounds
        if (x < bounds.x || y < bounds.y || x >= bounds.x + bounds.width || y >= bounds.y + bounds.height) return null
        return { position: { x, y, levelId: shrine.levelId || scene.defaultLevel, elevation: shrine.elevation ?? 0 } }
    }
    const levelFor = id => scene.levels.find(l => l.id === id)
    const locate = (r, levelId = p.levelId) => {
        const elevation = r.bottom ?? levelFor(levelId)?.bottom ?? 0
        if (!r.contains({ x: r.x, y: r.y, elevation, levelId })) return null
        return { x: r.x - 0.5, y: r.y - 0.5, levelId, elevation }
    }
    if (key==="tree-stride") return strideRoutes({state,actor}).next().value ?? null
    const reach = ({ gate: 60, "control-water": 300, "transport-via-plants": 10 })[key]
    const width = 10
    for (const r of world.landmarks) {
        if (!onLevel(r, p)) continue
        const position = locate(r)
        if (!position || world.distance(actor, { position }) > reach || !world.lineOfEffect(actor, { position })) continue
        if (key === "control-water") {
            if (!r.water || r.water.depth < 25) continue
            const half = 25 / grid.feet
            if (![-1, 1].every(dx => [-1, 1].every(dy => r.contains({ ...p, x: r.x + dx * half, y: r.y + dy * half })))) continue
            return { position, water: r }
        }
        if (key === "gate") {
            if (!r.gate || !world.canSee(actor, { position })) continue
            const other = world.landmarks.find(o => o.id === r.gate.destination)
            if (!other || other.levels.length !== 1 || r.levels.length !== 1) continue
            const a = levelFor(p.levelId), b = levelFor(other.levels[0])
            if (!a?.plane || !b?.plane || a.plane === b.plane) continue
            if (!world.canPlace({ size: { width: 1, height: 1 } }, position, state.combatants)) continue
            const destination = locate(other, b.id)
            if (destination) return { position, destination, front: { x: p.x - r.x, y: p.y - r.y } }
            continue
        }
        if (!r.tree || r.tree.width<width) continue
        let best, furthest = 0
        for (const other of world.landmarks) {
            if (r === other || !other.tree || other.tree.width < width || !onLevel(other, p)) continue
            if (!other.tree.known) continue
            const destination = locate(other)
            if (!destination) continue
            const d = world.distance({ position }, { position: destination })
            if (d <= furthest) continue
            best = { position, destination }
            furthest = d
        }
        if (best) return best
    }
    return null
}
