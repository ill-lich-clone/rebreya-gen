import {body} from "../scene/geometry.mjs"
import {burnWebCell,webCell,webCubes} from "../scene/web.mjs"
import {intersectsTemplate,pointPosition,templateBody} from "../combat/template-geometry.mjs"
import {aroundCorners} from "../combat/area-spells.mjs"
import {damage,detach,effect,inside,syncZones} from "./core.mjs"

const ordinary={type:1,feet:5}
function igniteCube(ctx,entry,id) {
    if (id===-1 || entry.burning?.has(id)) return
    const {state,actor}=ctx
    const source=state.turn?.actor ?? actor
    ;(entry.burning ??= new Map()).set(id,{source,round:state.round,turn:state.srdTurn,actor})
    ctx.sim.emit(state,"webFire",actor,{fieldId:entry.id,cell:id})
}

export function fireHit(ctx,hit) {
    const {state}=ctx
    if (!state.webCount || hit.action?.webFire || !hit.target.position) return
    if (hit.action?.damageType!=="fire" && !hit.parts?.some(p=>p.type==="fire" && (p.amount || p.adjusted))) return
    for (const entry of state.srdZones) if (entry.zone.web && inside(state,entry,hit.target))
        igniteCube(ctx,entry,webCell(entry.zone.web,body(state.world?.grid ?? ordinary,hit.target)))
}

function ignite(ctx,contains,objects=true) {
    const {state}=ctx
    if (objects) for (const item of state.srdObjects ?? []) {
        if (!item.flammable || item.burning || item.srdBanished || item.carried || !contains(item)) continue
        item.burning=true
        ctx.sim.emit(state,"ignite",ctx.actor,{objectId:item.id})
    }
    if (state.webCount) for (const field of state.srdZones) {
        if (!field.zone.web) continue
        for (const cube of webCubes(field.zone.web)) {
            if (!field.burning?.has(cube.id) && contains(cube) && inside(state,field,cube)) igniteCube(ctx,field,cube.id)
        }
    }
}

export function igniteField(ctx,entry) {
    if (ctx.state.webCount) ignite(ctx,t=>inside(ctx.state,entry,t),false)
}

export function igniteSphere(ctx,position,radius) {
    const {state}=ctx, grid=state.world?.grid ?? ordinary
    const p=body(grid,position)
    ignite(ctx,t=>{
        const q=body(grid,t)
        return q.levelId===p.levelId && Math.hypot((p.x-q.x)*grid.feet,(p.y-q.y)*grid.feet,p.elevation-q.elevation)<=radius &&
            state.world?.lineOfEffect?.({position},t)!==false
    })
}

export function igniteArea(ctx) {
    const {state,actor,areaPlacement:area,key}=ctx
    if (!area || !state.webCount && !state.srdObjects?.length) return
    const grid=state.world?.grid ?? ordinary
    const spread=key==="fireball" || key==="meteor-swarm"
    for (const center of area.centers ?? [area.center]) {
        const shape=center===area.center ? area : {...area,center}
        const origin=center ? {position:pointPosition(center,grid),srdEffects:actor.srdEffects} : actor
        let reachable
        ignite(ctx,t=>{
            if (!intersectsTemplate(templateBody(t),shape,grid.feet)) return false
            if (!state.world || state.world.lineOfEffect(origin,t)) return true
            if (!spread) return false
            reachable ??= aroundCorners(state,origin,area.sizeCells)
            return reachable(t)
        },key!=="flame-strike")
    }
}

function burnTurn(ctx,entry) {
    const {state,actor}=ctx, {web}=entry.zone
    const id=webCell(web,body(state.world?.grid ?? ordinary,actor))
    const fire=entry.burning.get(id)
    if (fire && !actor.dead && inside(state,entry,actor))
        damage({...ctx,actor:fire.actor,action:{...entry.action,webFire:true,environmental:true}},
            actor,ctx.roller.roll("2d4"),"fire")
    let changed=false
    for(const [cell,source] of entry.burning) {
        if (source.turn===state.srdTurn && source.round===state.round ||
            source.source!==actor && !(source.source.dead && state.round>source.round)) continue
        burnWebCell(web,cell)
        entry.burning.delete(cell)
        changed=true
    }
    if (!changed || entry.removed) return
    for (const t of state.combatants) {
        const caught=effect(t,"web-caught")
        if (caught?.fieldId===entry.id && !inside(state,entry,t)) detach(ctx,caught)
    }
    if (webCubes(web).next().done) return detach(ctx,entry)
    syncZones(state)
    ctx.sim.emit(state,"zones",entry.actor)
}

export function startWeb(ctx,entry) {
    const {state}=ctx
    state.webCount=(state.webCount || 0)+1
    entry.onDetach=()=>state.webCount--
    entry.onPhase=(c,phase)=>{
        if (phase!=="start") return
        if (entry.zone.web.unsupported && entry.actor===c.actor) return detach(c,entry)
        if (entry.burning?.size) burnTurn(c,entry)
    }
    for (const other of state.srdZones) {
        if (other.key==="flaming-sphere") igniteSphere(ctx,other.zone.position,2.5)
        else if (other.rule?.damage==="fire") igniteField(ctx,other)
    }
}
