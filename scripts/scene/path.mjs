import {leap,running} from "./jump.mjs"
import { diagonalCost, distance, EPS, HEX_SPACING, hitsBody, shift, squared } from "./geometry.mjs"

const cardinal = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const square = [...cardinal, [1, 1], [1, -1], [-1, 1], [-1, -1]]
const free = square.map(([x, y]) => [x / 2, y / 2])
const rowHex = [[1, 0], [-1, 0], [0.5, HEX_SPACING], [-0.5, HEX_SPACING], [0.5, -HEX_SPACING], [-0.5, -HEX_SPACING]]
const colHex = rowHex.map(([x, y]) => [y, x])

function withDoors(opened, doors) {
    if (!doors.length) return opened
    const changed = new Set(opened)
    for (const door of doors) changed.add(door)
    return changed
}

function precedes(a, b) {
    return a.f < b.f || (a.f === b.f && (a.tie < b.tie || (a.tie === b.tie && a.serial < b.serial)))
}

function push(heap, item) {
    let i = heap.length
    while (i) {
        const parent = (i - 1) >> 1
        if (!precedes(item, heap[parent])) break
        heap[i] = heap[parent]
        i = parent
    }
    heap[i] = item
}

function pop(heap) {
    const item = heap[0], last = heap.pop()
    if (heap.length) {
        let i = 0
        while (2 * i + 1 < heap.length) {
            let child = 2 * i + 1
            if (child + 1 < heap.length && precedes(heap[child + 1], heap[child])) child++
            if (!precedes(heap[child], last)) break
            heap[i] = heap[child]
            i = child
        }
        heap[i] = last
    }
    return item
}

function steps(node, interactions) {
    const route = []
    let exitCost=0
    for (let n = node; n.parent; n = n.parent) {
        const { x, y, w, h, levelId, elevation } = n.p
        const step = { x: x - w, y: y - h, levelId, elevation, cost: n.cost }
        if (n.terrain?.kind) {
            step.terrain = n.terrain.kind
            step.baseCost = n.cost / n.terrain.factor
        }
        // The path is read backwards here. Reserve the whole cost to
        // the next legal stop before entering the first occupied cell.
        if (n.terrain?.transit) {
            exitCost+=n.cost
            step.passageCost=exitCost
        } else exitCost=n.cost
        if (n.terrain?.climb) step.climb=true
        if (n.terrain?.ladder) step.ladder=true
        if (n.terrain?.jump) {
            step.jump=true
            if(n.terrain.wallJump)step.wallJump=true
            if (n.terrain.diagonals) step.diagonals=n.terrain.diagonals
        }
        if (n.teleport) step.teleport = true
        if (n.doors?.length) step.doorId = n.doors.at(-1)
        route.push(step)
        if (n.doors?.length > 1) {
            const prev = n.parent.p
            for (let i = n.doors.length - 2; i >= 0; i--) route.push({ x: prev.x - w, y: prev.y - h,
                levelId: prev.levelId, elevation: prev.elevation, cost: 0, doorId: n.doors[i] })
        }
    }
    route.reverse()
    const { x, y, w, h, levelId, elevation } = node.p
    for (const doorId of interactions) route.push({ x: x - w, y: y - h, levelId, elevation, cost: 0, doorId })
    return route
}

// A* labels include diagonal parity. A route can propose interactions but never
// mutates the runtime; the combat engine revalidates and pays for each step.
export function gridDirections(grid) {
    return !grid.type ? free : grid.type>=4 ? colHex : grid.type>=2 ? rowHex : grid.diagonals===6 ? cardinal : square
}

// A compelled creature cannot route around a wall or take a shortcut through a portal.
function straightPath(grid,start,travel,terrain,parity,vector,budget) {
    const [dx,dy]=vector
    if (!(budget>0) || !Number.isFinite(budget) || !(dx || dy)) return []
    const diagonal=grid.type===1 && dx && dy
    let node={p:start,opened:null}
    while (budget>EPS) {
        const p={...node.p,x:node.p.x+dx,y:node.p.y+dy}
        const doors=travel(node.p,p,node.opened,true)
        if (!doors) break
        const opened=withDoors(node.opened,doors)
        const surface=terrain(p,node.p,opened)
        const unit=!grid.type ? Math.hypot(dx,dy) : diagonal ? diagonalCost(0,1,grid.diagonals,parity) : 1
        const cost=grid.feet*unit*(surface.factor ?? surface)
        if (!(cost>0) || cost>budget+EPS) break
        node={p,doors,opened,terrain:surface,parent:node,cost}
        if (diagonal) parity=1-parity
        budget-=cost
    }
    while (node.terrain?.transit) node=node.parent
    return steps(node,[])
}

export function findPath({ grid, start, target, range, regions, action, travel, finish, terrain, profile, parity = 0, retreatFeet = null, direction }) {
    if (direction) return straightPath(grid,start,travel,terrain,parity,direction.vector,direction.budget)
    const vertical=profile?.spider && start.levelId===target.levelId &&
        (Math.abs(target.elevation-start.elevation)>range || start.elevation>profile.floor)
    const retreat = retreatFeet !== null
    if (retreat && (!(retreatFeet > 0) || !Number.isFinite(retreatFeet))) return []
    if (start.levelId !== target.levelId && !regions.portals) return []
    const offsets = gridDirections(grid)
    const alternating = grid.type === 1 && [4, 5].includes(grid.diagonals)
    const open = [], best = new Map()
    let farthest
    const initial = retreat ? distance(grid, start, target) : 0
    // Reaching a creature's space can happen below its center or on the
    // edge of its footprint. Touching another floor is never overlap.
    const overlap=profile.swarm && range===0 && !retreat
    if (retreat && !Number.isFinite(initial)) return []
    const track=regions.runUp && !!profile.jump
    let serial = 0
    const label = (p, d) => [Math.round(p.x * 1e6), Math.round(p.y * 1e6), p.levelId, p.elevation, d].join("/")
    function offer(p, parent, cost, d, doors, teleport = false, surface, opened = parent?.opened, key = label(p, d)) {
        let runUp=0
        const wallUsed=parent?.wallUsed || surface?.wallJump
        if(wallUsed && !profile.jump.air)key+="/wall"
        if (track) {
            if (!parent) runUp=profile.jump.runUp
            else if (!teleport && !surface?.jump && !surface?.swim && parent.p.levelId===p.levelId && parent.p.elevation===p.elevation)
                runUp=Math.min(10,parent.runUp+cost/(surface?.factor || 1))
            key+="/"+Math.round(runUp*1000)
        }
        const g = cost + (parent?.g ?? 0)
        if (!Number.isFinite(g) || (retreat && g > retreatFeet + EPS)) return
        if ((best.get(key) ?? Infinity) <= g + EPS) return
        const remaining = overlap && hitsBody(p,p,target) ? 0 : distance(grid, p, target)
        if (retreat && parent && remaining + EPS < parent.remaining) return
        // A portal can bypass the whole planar distance. In that case use Dijkstra.
        const h = regions.portals ? 0 : retreat ? -remaining * regions.minCost :
            Math.max(0, remaining - range - (alternating ? grid.feet : 0)) * regions.minCost
        best.set(key, g)
        push(open, { p, key, g, runUp, wallUsed, f: g + h, d, remaining, tie: squared(p, target), serial: serial++,
            parent, cost, opened, doors, teleport, terrain: surface })
    }
    offer(start, null, 0, parity)
    while (open.length) {
        const node = pop(open)
        if (node.g > best.get(node.key)) continue
        const { p, d, opened } = node
        let mandatory = false
        if (regions.portals) {
            for (const transition of regions.transitions(p, node.parent?.p, action, profile)) {
                if (transition.mandatory) mandatory = true
                const dest = shift(p, transition)
                if (transition.blocked || transition.ramp && !travel(p,dest,opened,false) ||
                    !travel(dest,dest,opened,false)) continue
                const rise=dest.elevation-p.elevation
                const jump=transition.climbing && rise>0 && profile.jump
                const limit=jump && (running(node,profile) ? jump.high : jump.vertical)
                const second=jump && rise>limit+EPS && rise<=limit+jump.vertical+EPS
                const wallJump=second && !jump.air && jump.wall && !node.wallUsed &&
                    jump.contact({...p,elevation:p.elevation+limit},opened)
                if (jump && (rise<=limit+EPS || second && jump.air || wallJump))
                    offer(dest,node,rise,d,null,false,{jump:true,wallJump})
                else if (!transition.jumpOnly) offer(dest,node,transition.cost,d,null,transition.teleport,
                    transition.climbing ? {ladder:true} : undefined)
            }
        }
        if (mandatory) continue
        if (retreat) {
            if (!node.terrain?.transit && node.remaining > (farthest?.remaining ?? initial) + EPS) farthest = node
            // No route can beat a straight retreat at the fastest terrain rate.
            if (!node.terrain?.transit && !regions.portals && !alternating && (node.remaining-initial)*regions.minCost >= retreatFeet-EPS)
                return steps(node, [])
            if (node.g >= retreatFeet-EPS) continue
        } else if (node.remaining <= range + EPS) {
            const interactions = finish(p, opened)
            if (interactions) return steps(node, interactions)
        }
        if (vertical && p.levelId===start.levelId) {
            for (const elevation of [Math.min(p.elevation+grid.feet,profile.ceiling),Math.max(p.elevation-grid.feet,profile.floor)]) {
                const cost=Math.abs(elevation-p.elevation)
                if (cost<=EPS || elevation<profile.floor || elevation>profile.ceiling) continue
                const dest={...p,elevation}, key=label(dest,d)
                if ((best.get(key) ?? Infinity)<=node.g+cost+EPS) continue
                const doors=travel(p,dest,opened,true)
                if (doors && !doors.length && travel(dest,dest,opened,false)) offer(dest,node,cost,d,null,false,{climb:true},opened,key)
            }
        }
        if (!retreat && grid.type === 0 && p.levelId === target.levelId) {
            // Exact fractional endpoint along an unobstructed segment, split
            // into steps no longer than one grid unit for reactions and terrain.
            const dx = target.x - p.x, dy = target.y - p.y
            const length = Math.hypot(dx, dy)
            if (length > EPS) {
                let prev = node
                let t = 0
                while (t < length - EPS) {
                    const delta = Math.min(1, length - t, Math.max(EPS, (prev.remaining - range) / grid.feet))
                    if (delta <= EPS) break
                    t += delta
                    const dest = { ...p, x: p.x + dx * t / length, y: p.y + dy * t / length }
                    const doors = travel(prev.p, dest, prev.opened, true)
                    if (!doors) break
                    const changed = withDoors(prev.opened, doors)
                    const surface = terrain(dest, prev.p, changed)
                    const cost = grid.feet * delta * (surface.factor ?? surface)
                    if (!Number.isFinite(cost)) break
                    const remaining = overlap && hitsBody(dest,dest,target) ? 0 : distance(grid, dest, target)
                    prev = { parent: prev, p: dest, cost, doors, remaining, opened: changed, g: prev.g + cost, terrain: surface }
                    if (remaining <= range + EPS) {
                        if (finish(dest, changed)) offer(dest, prev.parent, cost, d, doors, false, surface, changed)
                        break
                    }
                    if (prev.g + remaining - range > (open[0]?.f ?? Infinity) + EPS) break
                }
            }
        }
        for (const [dx, dy] of offsets) {
            const diagonal = grid.type === 1 && dx && dy
            const nextD = alternating && diagonal ? 1 - d : d
            const next = { ...p, x: p.x + dx, y: p.y + dy }
            const unit = !grid.type ? Math.hypot(dx, dy) : diagonal ? diagonalCost(0, 1, grid.diagonals, d) : 1
            const base = grid.feet * unit
            const key = label(next, nextD)
            if (node.g + base * regions.minCost >= (best.get(key) ?? Infinity) - EPS) continue
            const doors = travel(p, next, opened, true)
            if (!doors) continue
            // Doors open before entering a cell, so spells can already reach
            // the destination through an opening made on this step.
            const changed = withDoors(opened, doors)
            const surface = terrain(next, p, changed)
            offer(next, node, base * (surface.factor ?? surface), nextD, doors, false, surface, changed, key)
            if (profile.jump && surface.kind && !surface.noJump && !doors.length && !regions.water(p))
                leap(grid,node,dx,dy,base,profile,terrain,travel,offer)
        }
    }
    return farthest ? steps(farthest, []) : []
}

// A push cannot change direction, pay for terrain, spend a creature's
// diagonal count or operate a door. Free movement follows the exact vector.
export function* forcedSteps(grid,position,vector,feet) {
    const norm=Math.hypot(vector.x,vector.y)
    if (!norm || !(grid.feet>0) || !Number.isFinite(feet)) return
    let dx=vector.x/norm,dy=vector.y/norm
    if (grid.type) {
        let best=-Infinity
        for (const [x,y] of gridDirections(grid)) {
            const dot=(vector.x*x+vector.y*y)/Math.hypot(x,y)
            if (dot>best) {best=dot;dx=x;dy=y}
        }
    }
    const diagonal=grid.type===1 && dx && dy
    let x=position.x,y=position.y,parity=0
    while (feet>EPS) {
        const cost=!grid.type ? Math.min(feet,grid.feet,5) :
            grid.feet*(diagonal ? diagonalCost(0,1,grid.diagonals,parity) : 1)
        if (cost<=0 || cost>feet+EPS) return
        const step=grid.type ? 1 : cost/grid.feet
        x+=dx*step
        y+=dy*step
        yield {position:{...position,x,y},cost}
        feet-=cost
        parity=1-parity
    }
}
