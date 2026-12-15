import {sanctity} from "./detection.mjs"
// The only scene boundary that reads Foundry Documents. All distances except x/y,
// wall coordinates, shape geometry and token footprints are normalized to feet.
const values = collection => Array.from(collection?.contents ?? collection?.values?.() ?? collection ?? [])
const idOf = item => typeof item === "string" ? item : item?.id ?? item?._id ?? ""
const levelIds = item => values(item.levels).map(idOf)
const annotations = item => item?.flags?.["rebreya-gen"] ?? {}
const number = (value, fallback = 0) => Number.isFinite(+value) && value != null ? +value : fallback
const thresholds = data => ({ min: number(data?.min), max: number(data?.max, 1) })

import { feetPerUnit } from "./units.mjs"

function captureLight(data, factor, meta) {
    if (!data || (!data.bright && !data.dim)) return null
    return {
        bright: Math.abs(number(data.bright)) * factor, dim: Math.abs(number(data.dim)) * factor,
        flame: (meta?.protectedFlame===true || ["torch","flame","flame-dome"].includes(data.animation?.type)) && !data.negative,
        protectedFlame:meta?.protectedFlame===true,
        ...(meta?.sunlight===true && {sunlight:true}),
        negative: !!data.negative || data.luminosity < 0 || data.dim < 0 || data.bright < 0,
        angle: number(data.angle, 360), priority: number(data.priority), darkness: thresholds(data.darkness)
    }
}

function captureToken(t, index, { grid, factor, warnings, defaultLevel, tokenActors, onToken }) {
    const id = idOf(t) || "token-" + index
    let actor
    try {
        actor=t.actor
        tokenActors?.set(id,actor)
        onToken?.(id,t)
    } catch { warnings.add("Не удалось прочитать актора токена «" + (t.name || id) + "».") }
    const source = actor?.system?.attributes?.senses
    const unit = feetPerUnit(source?.units || "ft", warnings)
    const senses = {}
    for (const key of ["darkvision", "truesight", "blindsight", "tremorsense"]) {
        senses[key] = number((source?.ranges ?? source)?.[key]) * unit
    }
    const range = n => n === Infinity || n === null ? Number.MAX_SAFE_INTEGER : number(n) * factor
    const sight = { enabled: t.sight?.enabled !== false, angle: number(t.sight?.angle, 360),
        range: range(t.sight?.range), visionMode: t.sight?.visionMode ?? "basic" }
    if (sight.visionMode === "darkvision" && sight.enabled) senses.darkvision = Math.max(senses.darkvision, sight.range)
    const modes = { seeAll: "truesight", feelTremor: "tremorsense", blindsight: "blindsight" }
    for (const [key, mode] of Object.entries(t.detectionModes ?? {})) {
        if (!mode) continue
        const name = mode.id ?? key
        if (name === "lightPerception") sight.lightRange = mode.enabled === false ? 0 : range(mode.range)
        if (name === "basicSight") sight.range = mode.enabled === false ? 0 : range(mode.range)
        if (mode.enabled === false) continue
        const sense = modes[name]
        if (sense) senses[sense] = Math.max(senses[sense], range(mode.range))
        else if (name === "seeInvisibility") senses.seeInvisibility = range(mode.range)
        else if (name !== "basicSight" && name !== "lightPerception") warnings.add("Неизвестное чувство «" + name + "» у " + (t.name || id) + ".")
    }
    if (!["basic", "darkvision", "blindness"].includes(sight.visionMode)) warnings.add("Особый режим зрения «" + sight.visionMode + "» у " + (t.name || id) + " рассчитан по доступным чувствам.")
    if (source?.special) warnings.add((t.name || id) + " — особые чувства из текста требуют проверки: " + source.special)
    const meta=annotations(t)
    const weight=number(meta.weight ?? annotations(actor).weight)
    const shrine = annotations(actor).refuge
    const refuge = shrine?.sceneId && Number.isFinite(shrine.x) && Number.isFinite(shrine.y) ?
        { sceneId: String(shrine.sceneId), x: shrine.x, y: shrine.y, levelId: idOf(shrine.levelId), elevation: number(shrine.elevation) } : null
    return {
        id, tokenId: id, actorId: t.actorId ?? idOf(actor), name: t.name ?? actor?.name ?? id, refuge,
        position: { x: number(t.x) / grid.size, y: number(t.y) / grid.size, elevation: number(t.elevation) * factor,
            levelId: idOf(t.level) || idOf(t.levelId) || defaultLevel },
        size: { width: number(t.width, 1), height: number(t.height, 1) }, depth: number(t.depth, 1),
        ...(weight>0 && {weight}), ...(meta.anchored===true && {anchored:true}),
        ...(meta.handhold===true && {handhold:true}), ...(meta.flying===true && {flying:true}),
        ignoredTerrain: values(actor?.system?.attributes?.movement?.ignoredDifficultTerrain),
        disposition: number(t.disposition), hidden: !!t.hidden, rotation: number(t.rotation),
        sight, senses, light: captureLight(t.light, factor,meta), conditions: values(actor?.statuses).map(id => ({ id })),
        img: t.texture?.src ?? actor?.img ?? ""
    }
}

function captureRegion(region, { grid, factor, warnings }) {
    const id = idOf(region)
    const name = region.name ?? id
    const warn = reason => warnings.add("Область «" + name + "» — " + reason + ".")
    const shapes = []
    for (const s of values(region.shapes)) {
        if (!["rectangle", "circle", "ellipse", "polygon"].includes(s.type)) {
            warn("не учтена форма " + s.type)
            continue
        }
        const shape = { type: s.type, hole: !!s.hole, rotation: number(s.rotation) }
        for (const key of ["x", "y", "width", "height", "radius", "radiusX", "radiusY"]) {
            if (s[key] != null) shape[key] = number(s[key]) / grid.size
        }
        if (s.points) shape.points = Array.from(s.points, n => n / grid.size)
        shapes.push(shape)
    }
    const behaviors = []
    for (const b of values(region.behaviors)) {
        if (b.disabled) continue
        const { type, system = {} } = b
        switch (type) {
            case "dnd5e.difficultTerrain":
                behaviors.push({ type, magical: !!system.magical, types: values(system.types),
                    ignoredDispositions: values(system.ignoredDispositions) })
                break
            case "adjustDarknessLevel":
                behaviors.push({ type, mode: number(system.mode), modifier: number(system.modifier) })
                break
            case "modifyMovementCost":
                behaviors.push({ type, difficulties: Object.fromEntries(Object.entries(system.difficulties || {})
                    .filter(([, cost]) => cost === null || Number.isFinite(cost))) })
                break
            case "changeLevel":
                behaviors.push({ type, actions: values(system.movementActions) })
                break
            case "teleportToken": {
                const ids = values(system.destinations).map(idOf)
                if (ids.length !== 1 || !["center", "relative"].includes(system.placement)) {
                    warn("случайный или неоднозначный телепорт пропущен")
                    break
                }
                behaviors.push({ type, destination: ids[0], placement: system.placement, choice: !!system.choice })
                break
            }
            case "suppressWeather": behaviors.push({type}); break
            case "displayScrollingText": break
            default: warn("не выполняется правило " + type)
        }
    }
    const { tree, water, gate, hazard, element } = annotations(region)
    return { id, name, levels: levelIds(region), shapes, behaviors, ...elevationSpan(region, factor),
        ...sanctity(annotations(region).sanctity),
        ...(hazard===true && {hazard:true}),
        ...(annotations(region).plants===true && {plants:true}),
        ...(["air","earth","fire","water"].includes(element) && {element}),
        ...(annotations(region).material && {material:String(annotations(region).material)}),
        ...(annotations(region).pit===true && {pit:true}),
        tree: tree?.width > 0 ? { species: String(tree.species ?? ""), width: number(tree.width), known: tree.known === true,
            ...(tree.living===false && {living:false}) } : null,
        water: water?.depth > 0 ? { depth: number(water.depth),
            ...(water.strongCurrent===true && {strongCurrent:true}),
            ...(Number.isFinite(water.surface) && {surface:water.surface}) } : null,
        gate: gate?.destination ? { destination: String(gate.destination) } : null }
}

function elevationSpan(item, factor) {
    const { bottom, top } = item.elevation ?? {}
    return { bottom: bottom == null ? null : bottom * factor, top: top == null ? null : top * factor }
}

export function captureScene(scene,{tokenActors,onToken}={}) {
    const warnings = new Set()
    const g = scene.grid ?? {}
    const size = number(g.size, 100) || 100
    const distance = number(g.distance, 5) || 5
    const units = g.units ?? "ft"
    const factor = feetPerUnit(units, warnings)
    let type = number(g.type, 1)
    if (!Number.isInteger(type) || type < 0 || type > 5) {
        warnings.add("Неизвестная сетка. Использована квадратная сетка.")
        type = 1
    }
    let diagonals = number(g.diagonals)
    if (!Number.isInteger(diagonals) || diagonals < 0 || diagonals > 6) {
        warnings.add("Неизвестная стоимость диагонали. Принята стоимость прямого шага.")
        diagonals = 0
    }
    const grid = { type, size, units, distance, diagonals, feet: distance * factor }
    const d = scene.dimensions ?? {}
    const width = number(d.sceneWidth ?? d.sceneRect?.width ?? scene.width) / size
    const height = number(d.sceneHeight ?? d.sceneRect?.height ?? scene.height) / size
    const padding = number(scene.padding)
    const bounds = {
        x: number(d.sceneX ?? d.sceneRect?.x, Math.ceil(padding * width) * size - number(scene.shiftX)) / size,
        y: number(d.sceneY ?? d.sceneRect?.y, Math.ceil(padding * height) * size - number(scene.shiftY)) / size,
        width, height
    }
    if (width <= 0 || height <= 0) warnings.add("Неизвестны границы сцены. Перемещение недоступно.")
    const levels = values(scene.levels).map(l => ({
        id: idOf(l), name: l.name ?? idOf(l), plane: String(annotations(l).plane ?? ""), ...elevationSpan(l, factor),
        background: l.background?.src ?? "", foreground: l.foreground?.src ?? "",
        visible: values(l.visibility?.levels).map(idOf)
    }))
    if (levels.some(l => l.visible.length)) warnings.add("Обзор соседних этажей ограничен. Бой и обзор разделены по уровням.")
    const defaultLevel = idOf(scene.initialLevel) || levels[0]?.id || ""
    const context = { grid, factor, warnings, defaultLevel, tokenActors, onToken }
    const tokens = values(scene.tokens).map((t, i) => captureToken(t, i, context))
    const walls = []
    for (const w of values(scene.walls)) {
        if (w.c?.length !== 4 || !w.c.every(Number.isFinite)) {
            warnings.add("Пропущена стена без координат «" + idOf(w) + "».")
            continue
        }
        const threshold = {}
        for (const key of ["sight", "light", "sound"]) threshold[key] = number(w.threshold?.[key]) * factor
        if (w.threshold?.attenuation && Object.values(threshold).some(Boolean)) warnings.add("Учтены пороги стен. Плавное затухание за порогом не моделируется.")
        if (w.flags?.["wall-height"] || w.flags?.levels) warnings.add("Вертикальные ограничения стен сторонних модулей не учтены.")
        walls.push({ id: idOf(w) || "wall-" + walls.length, c: Array.from(w.c, n => n / size), levels: levelIds(w),
            ...(number(annotations(w).height)>0 && {height:number(annotations(w).height)}),
            ...(w.door===2 && annotations(w).magicallyHidden===true && {magicallyHidden:true}),
            material: String(annotations(w).material ?? ""), thickness: number(annotations(w).thickness),
            move: number(w.move, 20), light: number(w.light, 20), sight: number(w.sight, 20), sound: number(w.sound, 20),
            dir: number(w.dir), door: number(w.door), ds: number(w.ds), threshold })
    }
    const environment = scene.environment ?? {}
    const darkness = number(environment.darknessLevel ?? scene.darkness)
    const global = environment.globalLight ?? scene.globalLight
    const globalLight = {
        ...(annotations(scene).sunlight===true && {sunlight:true}),
        enabled: typeof global === "boolean" ? global : global?.enabled ?? darkness < 1,
        bright: global?.bright ?? darkness < 0.5,
        darkness: thresholds(global?.darkness ?? { max: scene.globalLightThreshold })
    }
    const lights = []
    for (const source of values(scene.lights)) {
        if (source.hidden) continue
        const light = captureLight(source.config ?? source, factor,annotations(source))
        if (!light) continue
        lights.push({ ...light, id: idOf(source), x: number(source.x) / size, y: number(source.y) / size,
            levels: levelIds(source), elevation: number(source.elevation) * factor,
            rotation: number(source.rotation), walls: source.walls !== false })
    }
    const regions = values(scene.regions).map(region => captureRegion(region, context))
    const id = idOf(scene)
    for (const region of regions) {
        for (const behavior of region.behaviors) {
            if (behavior.type !== "teleportToken") continue
            const parts = behavior.destination.split(".")
            const destination = parts.at(-1)
            if ((parts[0] === "Scene" && parts[1] !== id) || !regions.some(r => r.id === destination && r.shapes.length)) {
                warnings.add("Область «" + region.name + "» — назначение телепорта вне снимка.")
                behavior.destination = null
            } else behavior.destination = destination
        }
    }
    const objects=[]
    const tiles=values(scene.tiles).map(t=>{
        const tile={ id:idOf(t),src:t.texture?.src ?? "",levels:levelIds(t),
            x:number(t.x)/size,y:number(t.y)/size,width:number(t.width)/size,height:number(t.height)/size,
            rotation:number(t.rotation),hidden:!!t.hidden }
        const data=annotations(t).object
        const sacred=sanctity(data?.sanctity ?? annotations(t).sanctity)
        if (sacred.sanctity && !tile.hidden && tile.id && !(number(data?.weight)>0))
            Object.assign(tile,sacred,{elevation:number(t.elevation)*factor})
        if (!tile.hidden && tile.id && number(data?.weight)>0) {
            objects.push({...sacred,id:"tile:"+tile.id,sourceId:tile.id,name:String(data.name ?? tile.id),weight:number(data.weight),
                extentFeet:Math.max(tile.width,tile.height)*grid.feet,
                ...(["tiny","sm","med","lg","huge","grg"].includes(data.size) && {objectSize:data.size}),
                ...(data.bones===true && {bones:true}),
                ...(data.legs===true && {legs:true}),
                ...(data.anchored===true && {anchored:true}),
                ...(data.flammable===true && {flammable:true}),
                ...(data.lightweight===true && {lightweight:true}),
                ...(number(data.hp)>0 && {hp:number(data.hp)}),
                ...(number(data.ac)>0 && {AC:number(data.ac)}),
                ...(data.magical===true && {magical:true}),
                team:["party","enemy"].includes(data.team)?data.team:"neutral",
                position:{x:tile.x+(tile.width-1)/2,y:tile.y+(tile.height-1)/2,levelId:tile.levels[0] ?? defaultLevel,
                    elevation:number(t.elevation)*factor},size:{width:1,height:1}})
        }
        return tile
    })
    return {
        id, name: scene.name ?? "", grid, padding, bounds, levels, defaultLevel, tokens, walls, regions, tiles, objects,
        material:String(annotations(scene).material ?? ""),
        windMph:Math.max(0,number(annotations(scene).wind?.mph)),
        weather:String(scene.weather ?? ""),
        ...(typeof annotations(scene).storm==="boolean" && {storm:annotations(scene).storm}),
        ...(typeof annotations(scene).outdoors==="boolean" && {outdoors:annotations(scene).outdoors}),
        ...(typeof annotations(scene).night==="boolean" && {night:annotations(scene).night && !globalLight.sunlight}),
        plane:String(scene.flags?.["rebreya-gen"]?.plane || "material").trim().toLowerCase() || "material",
        background: levels.find(l => l.id === defaultLevel)?.background || (!levels.length && scene.background?.src) || "",
        darkness, globalLight, lights, warnings: [...warnings]
    }
}
