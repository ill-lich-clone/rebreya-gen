import {applyCondition,attach,canSpeakCommand,detach,effect,usePool} from "./core.mjs"
import {magicSave} from "./instant-death.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"

// Planning is pure. Commit an oath only after the line is clear and the
// attack has a projectile, but before rolling, so a miss still counts.
export function oathTarget(state,actor,action,target) {
    const bow=action.srd?.weaponEffect
    if (bow?.key!=="oathbow" || !actor || !bow.active || !bow.formula || target.dead ||
        !action.tags.includes("ranged") || antimagicAt(state,actor) || antimagicAt(state,target)) return false
    const mark=actor.srdOath
    if (mark) return mark.id===action.sourceId && mark.target===target
    return actor.pools[bow.pool]>0 && canSpeakCommand(actor) && target.team!==actor.team
}

export function swear(ctx,target) {
    const {sim,state,actor,action}=ctx
    if (!actor.srdOath) {
        if (!usePool(actor,action.srd.weaponEffect.pool)) return
        actor.srdOath={id:action.sourceId,target}
        sim.log(state,actor.name+" — заклятый враг "+target.name)
    }
    ctx.sworn=true
}

export function oathMode(state,actor,action,mode,sworn) {
    const mark=actor?.srdOath
    if (sworn) {
        mode.advantage=true
        mode.reasons?.push("Заклятый враг")
    } else if (mark && !mark.target.dead && mark.id!==action.sourceId && action.tags?.includes("weaponAttack") &&
        !antimagicAt(state,actor)) {
        mode.disadvantage=true
        mode.reasons?.push("Клятвенный лук")
    }
}

export const coating=(actor,id)=>effect(actor,"coat-venom:"+id)

export function coatVenom(ctx) {
    const {action,actor}=ctx
    attach(ctx,actor,{key:"coat-venom:"+action.sourceId,remaining:10})
}

export function venomScore(ctx) {
    const {actor,state,sim}=ctx
    let value=0
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || t.dead || !t.currentHP || t.engaged===false ||
            t.srdIsolated || t.immunities?.includes("poison") || t.conditionImmunities?.includes("poisoned")) continue
        const distance=sim.distance(state,actor,t)
        if (distance<=actor.speed*9+60) value=Math.max(value,distance>actor.speed+60 ? 18 : t.currentHP>20 ? 5 : 0)
    }
    return value
}

// The save is caused by the poison, so the poison dice do not double on
// a critical hit. Keep the damage in the same packet as the dagger.
export function spendVenom(ctx,target,weapon) {
    const {actor,action,state}=ctx
    const entry=coating(actor,action.sourceId)
    if (!entry || !weapon.active || antimagicAt(state,actor) || antimagicAt(state,target)) return
    detach(ctx,entry)
    const poison={...action,id:action.id+"-poison",damageType:"poison",srd:{magical:true}}
    if (!magicSave({...ctx,action:poison},target,"con",weapon.dc)) return poison
}

export function poisonTarget(ctx,target,action) {
    if (!applyCondition(ctx,target,"poisoned",action)) return
    attach({...ctx,action},target,{key:action.id,condition:"poisoned",remaining:10})
}
