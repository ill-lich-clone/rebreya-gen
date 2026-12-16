import {wardsFor} from "./protective-items.mjs"
import {purified} from "../origins/auras.mjs"
import {hasStrengthLoss,removeStrengthLoss} from "./giant-strength.mjs"
import {unbindAxe} from "./cursed-weapons.mjs"
import { detach, effect, healableHP, knows, level } from "./core.mjs"
import { dice } from "./spell-damage.mjs"
export const rescueUrgency=t=>t.currentHP>0 || t.dead || t.lifeState==="stable" ? 0 : 1+(t.deathFailures??0)

export function healingPlan(ctx) {
    const {actor,key,slot,up,action}=ctx
    let expression = key==="eat-berry" ? String(action.srd.berryHeal) : key==="aura-of-vitality" ? "2d6" : dice(ctx)
    if (key === "second-wind") expression = "1d10+" + level(actor, "fighter")
    if (key === "wholeness-of-body") expression = String(3 * level(actor, "monk"))
    if (key === "heal") expression = String(70 + 10 * up)
    if (key === "aid") expression = String(5 * (1 + up))
    if (key === "false-life") expression = "1d4+" + (4 + 5 * up)
    const spellHeal = slot > 0 && (action.tags.includes("spell") || key==="aura-of-vitality") && key !== "aid"
    const bonus = spellHeal && knows(actor, "disciple-of-life") ? slot + 2 : 0
    const preserve = key === "channel-divinity-preserve-life"
    const pool = preserve ? 5 * (action?.srd?.originKey==="channel-divinity"?2:level(actor, "cleric")) : key === "mass-heal" ? 700 : Infinity
    return {expression,spellHeal,bonus,preserve,pool}
}

const treatments = {
    "self-restoration":["charmed","frightened"],
    "lesser-restoration":["paralyzed","disease","blinded","poisoned","deafened"],
    "greater-restoration":["petrified","charmed","mummy-rot","bestow-curse","berserker-axe","befuddlement","harm","strength-drain","clay-wound","monster-drain","exhaustion","ghost-aging"],
    "lay-on-hands":["disease","poisoned"],
    "protection-from-poison":["poisoned"],
    heal:["disease","blinded","deafened","befuddlement"],
    "mass-heal":["disease","blinded","deafened"]
}

export const immuneToDisease=target=>purified(target) || !!wardsFor(target)?.health || target.conditionImmunities.includes("diseased") ||
    target.conditionImmunities.includes("disease") || knows(target,"divine-health") ||
    knows(target,"purity-of-body") || knows(target,"natures-ward")

// Keep the actual source. A spell can incapacitate a charmed victim, change
// its allegiance or keep making saves even after its condition icon is removed.
export function treatmentsFor(target,key,limit=Infinity) {
    const list=[]
    if (limit<1) return list
    for (const id of treatments[key] || []) {
        if (id==="strength-drain") {
            if (hasStrengthLoss(target)) list.push({drain:true})
            if (list.length>=limit) return list
            continue
        }
        if (id==="mummy-rot") {
            if (target.srdMummyRot) list.push({mummyRot:true})
            if (list.length>=limit) return list
            continue
        }
        if (id==="berserker-axe") {
            if (target.srd?.berserkerAxe) list.push({axe:true})
            if (list.length>=limit) return list
            continue
        }
        if (id==="disease" && effect(target,"harm")) {
            list.push({source:effect(target,"harm")})
            if (list.length>=limit) return list
        }
        const source=effect(target,id==="disease" ? "contagion" : id)
        if (source && (!source.condition || id==="disease")) {
            list.push({source})
            if (list.length>=limit) return list
        }
        for(const condition of target.conditions) {
            if ((condition.id==="diseased" ? "disease" : condition.id)!==id) continue
            const link=target.srdEffects?.find(e=>e.actor.id===condition.sourceCombatantId &&
                e.action.id===condition.sourceActionId && e.condition?.split(" ").includes(condition.id))
            if (link?.key==="contagion" && list.some(r=>r.source===link)) continue
            list.push({condition,source:link})
            if (list.length>=limit) return list
        }
    }
    return list
}

export function ageOnly(target) {
    return !!effect(target,"ghost-aging") && treatmentsFor(target,"greater-restoration",1)[0]?.source?.key==="ghost-aging"
}

export function availableCure(ctx,target,key) {
    if (key==="lay-on-hands") {
        const pool=ctx.action.costs[0]
        if (!pool || ctx.actor.pools[pool.key]<5 || target.currentHP<=0) return false
    }
    return treatmentsFor(target,key,1).length>0
}

export function treat(ctx,target,list) {
    for (const {condition,source,axe,mummyRot,drain} of list) {
        if (mummyRot) delete target.srdMummyRot
        else if (axe) unbindAxe(ctx,target)
        else if (drain) removeStrengthLoss(target)
        else if (condition?.id==="exhaustion") {
            if (condition.level>1) condition.level--
            else target.conditions=target.conditions.filter(c=>c!==condition)
            ctx.sim.refreshMaximumHP(target)
        } else if (source?.key==="ghost-aging") {
            detach(ctx,source)
            ctx.sim.emit(ctx.state,"restoreAge",ctx.actor,{targetId:target.id,years:source.years})
            ctx.sim.log(ctx.state,target.name+" — устранено старение на "+source.years+" лет")
        } else if (source && (!source.condition?.includes(" ") || condition?.id==="charmed" || condition?.id===source.endsWith)) {
            detach(ctx,source)
        } else if (condition) {
            if (source) source.condition=source.condition.split(" ").filter(id=>id!==condition.id).join(" ")
            target.conditions=target.conditions.filter(c=>c!==condition)
        }
    }
}

export function priceLayOnHands(ctx,targets) {
    const {actor,action}=ctx
    const target=targets[0], remaining=actor.pools[action.costs[0].key]
    const fallen=targets.filter(t=>t.currentHP===0).length
    if (!fallen && target.currentHP>0 && remaining>=5) {
        const cures=treatmentsFor(target,"lay-on-hands",Math.floor(remaining/5))
        if (cures.length) return {cures,cost:5*cures.length}
    }
    return {cost:Math.min(Math.ceil(remaining/Math.max(1,fallen)),healableHP(target))}
}
