import {attackCover} from "./aim-items.mjs"
import {airborne} from "./falling.mjs"
import {getArmorClass} from "./armor.mjs"
import {active,canReact,takeReaction,usePool,effect,nearby} from "./core.mjs"
import {antimagicAt,ethereal} from "../scene/space-guards.mjs"
import {underwater} from "../scene/water.mjs"
import {forcedSteps} from "../scene/path.mjs"

const evasion="2wxqnjpnPmkpPCC5",plate="OwqRt1pVLhdMQa0d",shield="uWUD93jwuO2Jxkti"
function reaction(item,rows,cost) {
    return rows(item.system.activities).some(a=>{
        if ((a.id ?? a._id)!=="dnd5eactivity000" || a.type!=="utility" || a.disabled ||
            a.activation?.type!=="reaction" || Number(a.activation.value)!==1 || a.uses?.max) return false
        const targets=rows(a.consumption?.targets)
        if (!cost) return !targets.length
        const [t]=targets
        return targets.length===1 && t.type==="itemUses" && !t.target && Number(t.value)===cost && !a.consumption.scaling?.allowed
    })
}

export function reactionGear(actor,item,id,rows) {
    const s=item.system
    if (id===shield) {
        if (s.type?.value==="shield" && s.type.baseItem==="shield" && s.attuned) {
            const wards=actor.srd.wards??={}
            wards.catchingShield=true
            if (reaction(item,rows,0)) wards.catchAttack=true
        }
        return
    }
    if (id===plate) {
        if (s.type?.value==="heavy" && s.type.baseItem==="plate" && reaction(item,rows,0))
            (actor.srd.wards??={}).dwarvenPlate=true
        return
    }
    if (id!==evasion || s.type?.value!=="ring" || !s.attuned || Number(s.uses?.max)!==3 || !reaction(item,rows,1)) return
    const n=Number(s.uses.value ?? 3-Number(s.uses.spent ?? 0))
    if (!Number.isInteger(n) || n<0 || n>3) return
    const wards=actor.srd.wards??={}
    if (wards.evasionRing) return
    const key=wards.evasionRing="uses:"+(item.id ?? item._id)
    actor.pools[key]??=n
}

function ready(ctx,t) {
    return canReact(t) && active(ctx,t) && !t.srdIsolated && !t.srdSuppressed && !antimagicAt(ctx.state,t)
}
function record(ctx,t,name,detail) {
    ctx.sim.emit(ctx.state,"itemReaction",t,{name,reason:detail})
    ctx.sim.log(ctx.state,t.name+" — "+name+" · "+detail)
}

export function evade(ctx) {
    const {actor}=ctx,key=actor.srd?.wards?.evasionRing
    if (!key || !ready(ctx,actor) || !usePool(actor,key)) return false
    takeReaction(actor)
    record(ctx,actor,"Кольцо уклонения","Спасбросок Ловкости успешен · осталось "+actor.pools[key])
    return true
}

// Plan on a separate position. Only the part left after the reaction can
// enter a hazard, move the pushing hand or wake an observer.
export function plateDistance(ctx,t,grid,feet,vector,avoid,follow) {
    if (!t.srd.armored || t.srdClimbing || airborne(t) || ethereal(t) || underwater(t) || !ready(ctx,t)) return feet
    const {world,combatants}=ctx.state
    const probe=Object.create(t)
    const travel=world?.forcedMovement?.(probe,combatants)
    const after=follow?.preview?.(probe)
    const costs=[]
    let reachable=0
    for (const {position,cost} of forcedSteps(grid,t.position,vector,feet)) {
        if (travel && !travel(position) || avoid && avoid(position) ||
            !travel && world?.canPlace?.(probe,position,combatants)===false || after && !after(position)) break
        probe.position=position
        reachable+=cost
        costs.push(cost)
    }
    let saved=0
    if (!grid.type) saved=Math.min(10,reachable)
    else for (let i=costs.length-1;i>=0 && saved+costs[i]<=10.001;i--) saved+=costs[i]
    if (!saved || !takeReaction(t)) return feet
    record(ctx,t,"Латы дварфов","Перемещение короче на "+Number(saved.toFixed(2))+" фт.")
    return reachable-saved
}

export function rangedArmor(state,t) {
    return t.srd?.wards?.catchingShield && t.srd.carriesShield && !t.srdSuppressed && !antimagicAt(state,t) ? 2 : 0
}

// Choose before the attack roll. A transferred hit, its cover, riders and
// any follow-up damage all belong to the same new target.
export function intercept(ctx,target,exclude,aim) {
    const {state,actor,sim,action}=ctx
    if (!state.catchingShields || target.team===actor.team || target.team==="neutral") return target
    let best,advantage=-Infinity,protectedAC
    for(const t of state.catchingShields) {
        if (t===target || t.team!==target.team || t.hidden || !t.srd?.wards?.catchAttack || !t.srd.carriesShield ||
            t.currentHP*3<=t.maxHP || exclude?.has(t) || !ready(ctx,t) || !nearby(ctx,t,target,5) ||
            !sim.canTarget(state,actor,t,action) || effect(t,"sanctuary")) continue
        const cover=attackCover(state.world?.cover(actor,t) ?? 0,aim)
        if (!Number.isFinite(cover)) continue
        protectedAC??=getArmorClass(target,attackCover(state.world?.cover(actor,target) ?? 0,aim)+rangedArmor(state,target))
        if (!Number.isFinite(protectedAC)) return target
        const defense=getArmorClass(t,cover+2)-protectedAC
        if (target.currentHP*2>target.maxHP && defense<3) continue
        const score=defense+t.currentHP/t.maxHP*5
        if (score>advantage) {advantage=score;best=t}
    }
    if (!best || !takeReaction(best)) return target
    record(ctx,best,"Ловящий стрелы щит","Защищает "+target.name)
    return best
}
