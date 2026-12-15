import { EPS, onLevel, spatialIndex } from "./geometry.mjs"

function prepareShape(s) {
    let x = s.x, y = s.y
    let w = s.radiusX ?? s.radius, h = s.radiusY ?? s.radius
    if (s.type === "rectangle") {
        w = s.width / 2
        h = s.height / 2
        x += w
        y += h
    } else if (s.type === "polygon") {
        let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
        for (let i = 0; i < s.points.length; i += 2) {
            l = Math.min(l, s.points[i])
            t = Math.min(t, s.points[i + 1])
            r = Math.max(r, s.points[i])
            b = Math.max(b, s.points[i + 1])
        }
        x = (l + r) / 2
        y = (t + b) / 2
        w = (r - l) / 2
        h = (b - t) / 2
    }
    const angle = s.rotation * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
    const dx = Math.abs(cos) * w + Math.abs(sin) * h
    const dy = Math.abs(sin) * w + Math.abs(cos) * h
    function contains(p) {
        const u = (p.x - x) * cos + (p.y - y) * sin
        const v = (p.y - y) * cos - (p.x - x) * sin
        if (Math.abs(u) > w || Math.abs(v) > h) return false
        if (s.type === "rectangle") return true
        if (s.type !== "polygon") return (u / w) ** 2 + (v / h) ** 2 <= 1
        const points = s.points
        let inside = false
        for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
            const y0 = points[i + 1], y1 = points[j + 1]
            if ((y0 > y + v) !== (y1 > y + v) &&
                x + u < points[i] + (points[j] - points[i]) * (y + v - y0) / (y1 - y0)) inside = !inside
        }
        return inside
    }
    return { contains, hole: s.hole, x, y, dx, dy }
}

function prepareRegion(region) {
    const shapes = region.shapes.map(prepareShape)
    const l = Math.min(...shapes.map(s => s.x - s.dx)), t = Math.min(...shapes.map(s => s.y - s.dy))
    const r = Math.max(...shapes.map(s => s.x + s.dx)), b = Math.max(...shapes.map(s => s.y + s.dy))
    function contains(p) {
        if (!onLevel(region, p) || (region.bottom != null && p.elevation < region.bottom) ||
            (region.top != null && p.elevation > region.top)) return false
        let inside = false
        for (const s of shapes) if (s.contains(p)) inside = !s.hole
        return inside
    }
    const thicket=region.behaviors.some(b=>b.type==="dnd5e.difficultTerrain" && !b.magical && b.types?.includes("plants"))
    const vegetation=thicket ? 2 : region.plants || region.tree ? 1 : 0
    return { ...region, vegetation, contains, bounds: [l, t, r, b], x: (l + r) / 2, y: (t + b) / 2 }
}

export function prepareRegions(snapshot) {
    const regions = (snapshot.regions ?? []).filter(r => r.shapes.length).map(prepareRegion)
    const pools=regions.filter(r=>r.water?.depth>0 && Number.isFinite(r.water.surface ?? r.top))
    const liquids=regions.filter(r=>r.water?.depth>0 || r.behaviors.some(b=>b.types?.some(type=>["mud","liquid","snow"].includes(type))))
    const liquidIndex=liquids.length ? spatialIndex(liquids,r=>r.bounds) : ()=>[]
    const waterIndex=pools.length && spatialIndex(pools,r=>r.bounds)
    function water(p) {
        if (!waterIndex) return
        let highest
        for (const region of waterIndex(p.x,p.y)) {
            const surface=region.water.surface ?? region.top
            if (p.elevation>=surface-EPS || p.elevation<surface-region.water.depth-EPS ||
                highest && surface<=highest.surface || !region.contains(p)) continue
            highest={surface,full:p.elevation+p.depth<=surface+EPS,...(region.water.strongCurrent && {strongCurrent:true})}
        }
        return highest
    }
    const active = regions.filter(r => r.behaviors.length || r.pit)
    const plants=regions.filter(r=>r.vegetation)
    const plantIndex=plants.length && spatialIndex(plants,r=>r.bounds)
    const byId = new Map(regions.map(r => [r.id, r]))
    const index = spatialIndex(active, region => region.bounds)
    const effects = active.flatMap(r => r.behaviors)
    const portals = effects.some(b => b.type === "teleportToken" || b.type === "changeLevel")
    const minCost = Math.min(1, ...effects.flatMap(b => Object.values(b.difficulties ?? {})).filter(Number.isFinite))

    function terrainType(p,type) {
        for (const r of index(p.x,p.y)) if (r.contains(p) && r.behaviors.some(b =>
            b.type==="dnd5e.difficultTerrain" && b.types?.includes(type)))return true
        return false
    }
    function darkness(p) {
        let level = snapshot.darkness
        for (const region of index(p.x, p.y)) if (region.contains(p)) {
            for (const b of region.behaviors) if (b.type === "adjustDarknessLevel") {
                if (b.mode === 1) level *= 1 - b.modifier
                else if (b.mode === 2) level = 1 - (1 - level) * (1 - b.modifier)
                else level = b.modifier
            }
        }
        return level
    }

    function slippery(p) {
        for (const region of index(p.x,p.y)) if (region.contains(p)) {
            for (const b of region.behaviors) if (b.types?.includes("oil") || b.types?.includes("ice")) return true
        }
        return false
    }

    function difficulty(p, action, profile, clearPlants=false) {
        let cost = null
        let magical = false
        for (const region of index(p.x, p.y)) if (region.contains(p)) {
            if (region.pit && !profile.air) return {factor:Infinity,kind:"pit"}
            for (const b of region.behaviors) {
                if (b.type === "dnd5e.difficultTerrain") {
                    if (profile.air || profile.disposition === -2 || b.ignoredDispositions.includes(profile.disposition) ||
                        profile.ignored.has("all") || profile.ignored.has(b.magical ? "magical" : "nonmagical") ||
                        (b.types.length && b.types.every(type => profile.ignored.has(type) ||
                            type==="liquid" && profile.waterRing && action==="walk" ||
                            (clearPlants || profile.ignored.has("natural-plants")) && !b.magical && type==="plants"))) continue
                    cost = Math.max(cost ?? 0, 2)
                    magical ||= b.magical
                    continue
                }
                if (b.type !== "modifyMovementCost") continue
                const value = b.difficulties[action]
                if (value === null) return Infinity
                if (value != null && !(value > 1 && (profile.ignored.has("all") || profile.ignored.has("nonmagical")))) cost = Math.max(cost ?? 0, value)
            }
        }
        return cost > 1 ? { factor: cost, kind: magical ? "magical" : "ordinary" } : (cost ?? 1)
    }

    function transitions(p, from, action, profile) {
        const choices = []
        for (const region of index(p.x, p.y)) {
            if (!region.contains(p)) continue
            for (const b of region.behaviors) {
                const climbing = action === "walk" && b.actions?.includes("climb") && !b.actions.includes("walk")
                const jumpOnly=action==="walk" && !climbing && b.actions?.includes("jump") && !b.actions.includes("walk")
                if (b.type === "changeLevel" && (climbing || jumpOnly || !b.actions.length || b.actions.includes(action))) {
                    for (const level of snapshot.levels) {
                        if (level.id === p.levelId || (region.levels.length && !region.levels.includes(level.id))) continue
                        const elevation = level.bottom ?? p.elevation
                        choices.push({ x: p.x - p.w, y: p.y - p.h, levelId: level.id, elevation, climbing:climbing || jumpOnly, jumpOnly,
                            cost: Math.abs(elevation - p.elevation) * (climbing && !profile.climber ? 2 : 1) })
                    }
                }
                if (b.type !== "teleportToken" || !b.destination || !from || region.contains(from)) continue
                const destination = byId.get(b.destination)
                if (!destination) continue
                const levelId = onLevel(destination, p) ? p.levelId : destination.levels[0]
                const level = snapshot.levels?.find(l => l.id === levelId)
                const elevation = destination.bottom ?? (levelId === p.levelId ? p.elevation : level?.bottom ?? 0)
                const x = destination.x + (b.placement === "relative" ? p.x - region.x : 0)
                const y = destination.y + (b.placement === "relative" ? p.y - region.y : 0)
                if (!destination.contains({ x, y, levelId, elevation })) continue
                choices.push({ x: x - p.w, y: y - p.h, levelId, elevation, teleport: true, cost: 0, mandatory: !b.choice })
            }
        }
        return choices
    }
    function vegetation(p) {
        if (!plantIndex) return 0
        let cost=0
        for(const r of plantIndex(p.x,p.y)) if(r.vegetation>cost && r.contains(p)) {
            if (r.vegetation===2) return 2
            cost=1
        }
        return cost
    }
    const suppressed=effects.some(b=>b.type==="suppressWeather")
    function shelteredFromWeather(p) {
        if (!suppressed) return false
        for (const r of index(p.x,p.y))
            if (r.behaviors.some(b=>b.type==="suppressWeather") && r.contains(p)) return true
        return false
    }
    const pits=active.some(r=>r.pit)
    const jump=pits || effects.some(b=>b.type==="dnd5e.difficultTerrain" || b.type==="modifyMovementCost" || b.actions?.some(a=>a==="climb" || a==="jump"))
    const runUp=pits || effects.some(b=>b.type==="changeLevel" && b.actions?.includes("jump"))
    return { regions, terrainType, shelteredFromWeather, jump, runUp, water, liquidIndex, hasWater:!!waterIndex, vegetation, plantIndex, byId, portals, darkness, slippery, difficulty, transitions, minCost, active: active.length > 0 }
}
