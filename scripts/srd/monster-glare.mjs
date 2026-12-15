import {resistsCondition} from "../origins/fear.mjs"
import {applyCondition,attach,canSee,has,nearby,protectedFromControl,save,srdCanTarget} from "./core.mjs"
import {freedomApplies} from "./movement-effects.mjs"
import {magicInReach} from "./magic-weapons.mjs"

const key="dreadful-glare"

export function glareTargets(ctx) {
    const {actor,action,state,sim}=ctx
    if (actor.hidden || actor.engaged===false || actor.srdIsolated || actor.srdUncontrolled) return []
    let best, close=false
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || t.engaged===false || t.dead || t.excluded || !(t.currentHP>0) ||
            t.hidden || t.srdUncontrolled || t.srdEffects?.some(e=>e.key===key && e.actor===actor)) continue
        const immune=state.srdGlareImmunity?.get(t)
        if (immune?.lord>state.round || !action.srd.lord && immune?.mummy>state.round) continue
        if (!srdCanTarget(actor,t,action) || !nearby(ctx,actor,t,action.range) || !magicInReach(state,actor,t) ||
            !canSee(ctx,actor,t,true) || !canSee(ctx,t,actor,true)) continue
        if ((resistsCondition(actor,t,"frightened") || protectedFromControl(ctx,t,"frightened")) &&
            (t.conditionImmunities.includes("paralyzed") || freedomApplies(t,"paralyzed",action))) continue
        const melee=sim.distance(state,actor,t)<=5
        if (!best || melee && !close || melee===close && t.currentHP<best.currentHP) {
            best=t
            close=melee
        }
    }
    return best ? [best] : []
}

export function glareScore(ctx,targets) {
    const {actor,action,sim,state}=ctx
    if (!targets.length) return 0
    if (action.actionSlot==="action") {
        const sequence=actor.actions.find(a=>a.srd?.glareId===action.id)
        if (sequence && sim.isActionAvailable(sequence,state.options,actor) && sim.canActionAffectAnyTarget(state,actor,sequence)) return 0
    }
    return has(targets[0],"paralyzed") ? 1 : 12
}

export function castGlare(ctx,target) {
    const {state,action}=ctx, result={}
    if (save(ctx,target,"wis",action.saveDC,{action,result})) {
        const all=state.srdGlareImmunity??=new Map()
        const immune=all.get(target) ?? {}
        immune[action.srd.lord?"lord":"mummy"]=state.round+14400
        all.set(target,immune)
        return
    }
    const conditions=[]
    if (applyCondition(ctx,target,"frightened")) conditions.push("frightened")
    if (result.total<=action.saveDC-5 && applyCondition(ctx,target,"paralyzed")) conditions.push("paralyzed")
    if (!conditions.length) return
    attach(ctx,target,{condition:conditions.join(" "),remaining:1,expireEnd:true})
}

export function openingGlare(ctx,sequence,preview=false) {
    const {sim,state,actor}=ctx
    const action=actor.actions.find(a=>a.id===sequence.srd.glareId && a.srd?.key===key)
    if (!action || action.srd.glareFor!==sequence.sourceId || action.costs.length ||
        !sim.isActionAvailable(action,state.options,actor,false,true)) return 0
    const next={...ctx,action,key}
    const [target]=glareTargets(next)
    if (!target) return 0
    if (preview) return 8
    actor.actionUses[action.name]=(actor.actionUses[action.name] ?? 0)+1
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:target.id})
    sim.log(state,actor.name+" — "+action.name)
    castGlare(next,target)
}
