import {intersectsTemplate,pointPosition,templateBody,templateCenter} from "../combat/template-geometry.mjs"
import {attach,detach,dispelOverlappingLights,srdCanTarget,syncZones} from "./core.mjs"

const ordinary={type:1,feet:5}
const inCube=(t,p,grid,ctx,origin)=>t.position && !t.srdIsolated && !t.srdBanished &&
    intersectsTemplate(templateBody(t),p,grid.feet) && srdCanTarget(ctx.actor,t,ctx.action) &&
    ctx.state.world?.lineOfEffect(origin,t)!==false

// A wand fixes the centre before the random spell is known. It must use that
// point even if a different group would have scored higher for the caster.
export function fixedPattern(ctx,target) {
    const grid=ctx.state.world?.grid ?? ordinary
    const p=ctx.areaPlacement={shape:"cube",sizeCells:20/grid.feet,center:templateCenter(target,grid)}
    const origin={position:pointPosition(p.center,grid)}
    return ctx.state.combatants.filter(t=>!t.dead && inCube(t,p,grid,ctx,origin))
}

function publish(ctx) {
    syncZones(ctx.state)
    ctx.sim.emit(ctx.state,"zones",ctx.actor)
}

function endGroup(ctx,entry) {
    const batch={...ctx,holdLights:true}
    for (const e of entry.outlines) detach(batch,e)
    if (!ctx.holdLights) publish(ctx)
}

function forget(_,entry) {
    const {target,outlines}=entry
    outlines.delete(entry)
    if (target.srdOutline!==entry.zone) return
    const other=target.srdEffects?.find(e=>e.outlines)
    if (other) target.srdOutline=other.zone
    else delete target.srdOutline
}

export function outlineGroup(ctx,targets,control) {
    const {state,areaPlacement:p}=ctx
    const affected=[]
    for (const t of targets) if (control(ctx,t)) affected.push(t)
    if (p?.center && state.srdObjects?.length) {
        const grid=state.world?.grid ?? ordinary,origin={position:pointPosition(p.center,grid)}
        for (const obj of state.srdObjects) if (inCube(obj,p,grid,ctx,origin)) affected.push(obj)
    }
    if (!affected.length) return
    const outlines=new Set(), batch={...ctx,holdLights:true}
    for (const t of affected) {
        const zone={kind:"light",position:{...t.position},radius:10,dimOnly:true}
        const e=attach(batch,t,{zone,anchor:t,follows:true,outlines,onDetach:forget,onConcentrationEnd:endGroup,onExpire:endGroup})
        t.srdOutline=zone
        outlines.add(e)
    }
    dispelOverlappingLights(batch)
    publish(ctx)
}
