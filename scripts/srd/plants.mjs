import {attach,canSee,detach,effect,nearby,srdCanTarget} from "./core.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {sourcePosition} from "./light-sources.mjs"

function groundTarget(ctx,t,mode,exclude) {
    const {actor,state}=ctx
    if (t.team==="neutral" || t.dead || t.currentHP<=0 || !t.engaged || t.flying || t.srdIsolated ||
        effect(t,"fly") || effect(t,"levitate") || ethereal(t) || t!==actor && !canSee(ctx,actor,t)) return false
    return state.world.plantChange(t,mode,exclude)
}

function growth(ctx) {
    const {actor,state,action}=ctx
    const {plantPoint,excludeRegions=[],plantMode}=action.srd
    if (plantMode!=null || !Array.isArray(excludeRegions) || excludeRegions.some(id=>typeof id!=="string" || !id)) return
    const zone={kind:"difficultTerrain",plantMode:"grow",grounded:true,plantsOnly:true,difficulty:4,radius:100,
        excludeRegions:[...new Set(excludeRegions)]}
    if (plantPoint!=null) {
        zone.position=sourcePosition(ctx,plantPoint,action.range)
        return zone.position && state.world.plantArea(zone) ? {zone} : null
    }
    for (const t of state.combatants) {
        if (actor.team===t.team || !(t.speed>0) || !groundTarget(ctx,t,"grow",excludeRegions) || nearby(ctx,actor,t,5)) continue
        zone.position=sourcePosition(ctx,t.position,action.range)
        if (!zone.position) continue
        const clearings=[]
        for (const ally of state.combatants) if (ally.team===actor.team && groundTarget(ctx,ally,"grow"))
            clearings.push({...ally.position,width:ally.size?.width??1,height:ally.size?.height??1})
        if (clearings.length) zone.plantClearings=clearings
        return {zone}
    }
}

function speak(ctx) {
    const {actor,state,action}=ctx
    const {plantMode:mode,targetId,plantPoint,excludeRegions}=action.srd
    if (plantPoint!=null || excludeRegions!=null || targetId!=null && mode!=null && mode!=="release") return
    if (mode==null || mode==="release") {
        for(const ally of state.combatants) {
            if (ally.team!==actor.team || ally.dead || targetId!=null && ally.id!==targetId) continue
            const release=effect(ally,"entangle")
            if (release?.condition==="restrained" && state.world.withinPlants(actor,ally) &&
                srdCanTarget(actor,ally,action) && (actor===ally || canSee(ctx,actor,ally))) return {release}
        }
        if (mode==="release" || targetId!=null) return
    }
    if (!state.world.hasPlants) return
    const plan=plantMode=>({zone:{position:{...actor.position},kind:"difficultTerrain",plantsOnly:true,grounded:true,
        plantMode,radius:30,difficulty:plantMode==="clear"?1:2,excludeRegions:[]}})
    if (mode!=null) {
        if (mode!=="clear" && mode!=="hinder") return
        const choice=plan(mode)
        if (state.world.plantArea(choice.zone)) return choice
        // Against Land's Stride a living hedge can still matter even when
        // ordinary travellers already pay more for the same patch of plants.
        if (mode==="hinder" && state.combatants.some(t=>t.team!==actor.team && t.speed>0 &&
            state.world.withinPlants(actor,t) && groundTarget(ctx,t,mode))) return choice
        return null
    }
    let clear=0,hinder=0
    for (const t of state.combatants) {
        if (!(t.speed>0) || !state.world.withinPlants(actor,t)) continue
        const sign=t.team===actor.team ? 1 : -1
        if (groundTarget(ctx,t,"clear")) clear+=sign
        else if (groundTarget(ctx,t,"hinder")) hinder-=sign
    }
    if (clear>0 || hinder>0) return plan(clear>=hinder ? "clear" : "hinder")
}

export function plantTargets(ctx) {
    const {actor,state,action}=ctx
    if (ethereal(actor)) return []
    ctx.plantPlan=action.srd.key==="plant-growth" ? state.world.hasPlants && growth(ctx) : speak(ctx)
    return ctx.plantPlan ? [actor] : []
}

export function castPlants(ctx,center) {
    if (ctx.plantPlan?.release) {
        const entry=ctx.plantPlan.release
        detach(ctx,entry)
        ctx.sim.emit(ctx.state,"release",ctx.actor,{targetId:entry.target.id,name:ctx.action.name})
        return
    }
    if (ctx.plantPlan?.zone) ctx.state.world.capturePlants(ctx.plantPlan.zone)
    if (ctx.key==="speak-with-plants") {
        const zone=ctx.plantPlan?.zone ?? {position:center.position,kind:"difficultTerrain",plantsOnly:true,
            plantMode:"hinder",grounded:true,radius:30,difficulty:2}
        return attach(ctx,ctx.actor,{zone,remaining:100})
    }
    const zone=ctx.plantPlan?.zone ?? {position:center.position,kind:"difficultTerrain",plantsOnly:true,grounded:true,
        plantMode:"grow",radius:100,difficulty:4}
    attach(ctx,ctx.actor,{zone,permanent:true,remaining:Infinity})
}
