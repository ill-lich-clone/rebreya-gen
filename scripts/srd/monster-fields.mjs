import {body} from "../scene/geometry.mjs"
import {applyCondition,attach,canSee,damage,detach,effect,has,inside,save} from "./core.mjs"
import {blockReactions} from "./compulsion.mjs"
import {dispersionDelay,startWeather} from "./weather.mjs"
import {known} from "./monster-pulses.mjs"

export function monsterFieldTargets({actor,action,state}) {
    if (!state.world || !actor.position || actor.srdIsolated) return []
    if (action.srd.key==="kraken-ink" && !state.world.waterAt(actor)?.full) return []
    return [actor]
}

function area({state,actor,action}) {
    const {key,radius}=action.srd
    const grid=state.world.grid, center=body(grid,actor), unit=body(grid,actor.position)
    const position={...actor.position,x:actor.position.x+center.w-unit.w,y:actor.position.y+center.h-unit.h}
    if (key==="darkness-aura") return {position,radius,spreads:true,kind:"darkness",feature:true}
    if (key==="kraken-ink") return {position,radius,spreads:true,kind:"fog",clearFor:[actor.id]}
    return {position,radius,spreads:true,kind:"gas",lightlyObscured:true}
}

export function fieldScore(ctx,rule) {
    const {actor,state,action}=ctx, {key}=action.srd
    if (effect(actor,key) || !dispersionDelay(key,state.scene.windMph) ||
        key==="kraken-ink" && state.world.waterAt(actor)?.strongCurrent) return 0
    const field={zone:area(ctx),actor}
    let value=0
    for (const t of state.combatants) {
        if (t===actor || !t.currentHP || t.dead || t.excluded || !known(ctx,t)) continue
        const friend=t.team===actor.team
        if (key==="darkness-aura") {
            if (friend || !canSee(ctx,t,actor) || t.senses?.truesight>0 || t.senses?.blindsight>0) continue
            return rule.score
        }
        if (key==="fetid-cloud" && (has(t,"poisoned") || t.conditionImmunities.includes("poisoned"))) continue
        if (inside(state,field,t)) value+=friend ? -1 : 1
    }
    return rule.score*Math.max(0,value)
}

function cloudPhase(c,phase,entry) {
    const {actor,action,key}=entry, target=c.actor
    const ink=key==="kraken-ink"
    if (phase!==(ink?"end":"start") || target.dead || target.excluded || ink && target===actor ||
        !inside(c.state,entry,target)) return
    const ctx={...c,actor,action,key}
    if (ink) {
        const half=save(ctx,target,"con")
        damage(ctx,target,c.roller.roll(action.srd.formula),"poison",half ? .5 : 1)
        return
    }
    // Renew only after expiring the previous turn's exposure, even if the
    // same source and action produced both. Multiple clouds never stack.
    const previous=effect(target,"fetid-poison")
    if (previous && previous.createdTurn!==c.state.srdTurn) detach(ctx,previous)
    if (target.srdFetid || target.conditionImmunities.includes("poisoned") || save(ctx,target,"con") ||
        !applyCondition(ctx,target,"poisoned")) return
    const poison=attach(ctx,target,{key:"fetid-poison",condition:"poisoned",remaining:1,expireStartTarget:true})
    target.srdFetid=true
    blockReactions(poison)
}

export function castField(ctx) {
    const {actor,state,key}=ctx, zone=area(ctx)
    if (key==="darkness-aura") {
        attach(ctx,actor,{zone,follows:true,anchor:actor})
        return true
    }
    if (key==="kraken-ink" && state.world.waterAt(actor)?.strongCurrent) return true
    const field=attach(ctx,actor,{zone,expireEnd:key==="kraken-ink",onPhase:cloudPhase})
    if (key==="fetid-cloud") startWeather(ctx,field)
    return true
}
