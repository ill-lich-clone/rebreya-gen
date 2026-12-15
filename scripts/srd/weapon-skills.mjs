import {ammoEffect} from "../origins/supplies.mjs"
import {physicalIndex} from "./aim-items.mjs"
import { canSee, has, isWeapon } from "./core.mjs"

export function ammunitionFor(actor,items,weapon,action) {
    const type=weapon.system.ammunition?.type || (action.srd?.weaponEffect?.key==="oathbow" ? "arrow" : null)
    if (!type) return null
    const stacks=[]
    for (const item of items) {
        if (item.type!=="consumable" || item.system.type?.value!=="ammo" || item.system.type.subtype!==type) continue
        const id=item.id ?? item._id
        if (!id) continue
        const key="quantity:"+id
        const declared=action.costs?.find(c=>c.key===key)
        const remaining=Math.max(0,Number(item.system.quantity)||0)
        actor.pools[key] ??= remaining
        const payment=declared || {key,label:item.name,remaining,cost:1}
        const s=item.system
        const magic=s.magicAvailable!==false && (s.attunement!=="required" || s.attuned)
        const bonus=magic ? Number(s.magicalBonus) : 0
        const row=magic && (bonus || s.properties?.has?.("mgc") || s.properties?.includes?.("mgc")) ?
            {...payment,magic:true,bonus:Number.isFinite(bonus)?bonus:0} : payment
        const prepared=ammoEffect(item,row)
        if (declared) return [prepared]
        stacks.push(prepared)
    }
    return stacks
}

export function normalRangeFeet(action) {
    return action.srd?.normalRange ?? (action.tags?.includes("returnedMissile") ? 20 : 0)
}

export function shotsLeft(actor,action) {
    const sources=action.srd?.ammunition
    if (!sources) return Infinity
    if (action.srd.projectileObject && actor?.srdDropped?.has(action.sourceId)) return 0
    let shots=0
    for(const row of sources) if (!row.error && row.cost>0) shots+=Math.floor((actor?.pools?.[row.key] ?? row.remaining)/row.cost)
    return shots
}

function roundFrom(row,remaining){
    const sharp=row.sharpened && remaining>row.remaining-row.sharpened
    const artisan=row.artisanEdge && remaining>row.remaining-row.artisanEdge
    return sharp || artisan ?
        {...row,bonus:(row.bonus??0)+(sharp?1:0),sharp:true,edge:artisan?1:0}:row
}

export function payShot(actor,action,record) {
    if (action.srd.projectileObject && actor.srdDropped?.has(action.sourceId)) return false
    for(const row of action.srd.ammunition) {
        const remaining=actor.pools[row.key] ?? row.remaining
        if (row.error || !(row.cost>0) || remaining<row.cost) continue
        actor.pools[row.key]=remaining-row.cost
        if (row.counter) actor.pools[row.counter]=(actor.pools[row.counter] ?? 0)+row.cost
        record(actor,row.label,row.cost)
        return roundFrom(row,remaining)
    }
    return false
}

// Only the shot that consumed this stack gets its bonus. Do not mutate
// the attack model shared by extra attacks, reactions or future rounds.
export function shotPart(part,shot) {
    const flat=shot?.payload==="flat"
    if (!shot?.magic && !shot?.sharp && !flat) return part
    const parts=part.damageParts?.length ? part.damageParts : [{formula:part.damageFormula,type:part.damageType}]
    const index=Math.max(0,physicalIndex(parts))
    const base=parts[index]
    if (!base.formula) return part
    const damage=(shot.bonus??0)+(shot.edge??0)
    const formula=damage ? "("+base.formula+") + "+damage : base.formula
    const tags=!shot.magic || part.tags?.includes("magicWeapon") ? part.tags : [...(part.tags ?? []),"magicWeapon"]
    const damageParts=parts.slice()
    const type=flat && base.type==="piercing"?"bludgeoning":base.type
    damageParts[index]={...base,formula,type,...shot.magic && {magical:true}}
    return {...part,tags,damageType:index===0?type:part.damageType,ammoBonus:shot.bonus??0,attackBonus:(part.attackBonus || 0)+(shot.bonus??0),damageParts,
        damageFormula:parts.length===1 ? formula : damageParts.map(p=>p.formula).join(" + ")}
}

// One prediction per action in this decision, without touching the actual pools.
export function previewShots(decision,action) {
    const cache=decision.shots ??= new Map()
    if (cache.has(action)) return cache.get(action)
    const parts=action.attacks?.length ? action.attacks : [action]
    const result=[]
    for (const source of action.srd.ammunition) {
        if (source.error || !(source.cost>0)) continue
        let stock=decision.actor.pools[source.key] ?? source.remaining
        while (stock>=source.cost && result.length<parts.length) {
            result.push(shotPart(parts[result.length],roundFrom(source,stock)))
            stock-=source.cost
        }
        if (result.length===parts.length) break
    }
    cache.set(action,result)
    return result
}

// Extra Attack, bonus attacks and reaction attacks are never themselves
// additional uses of a special action. Select one primary strike per target.
export function skillWeapon(ctx,key) {
    const ranged=key==="volley"
    return ctx.actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action" && isWeapon(a)
        && !a.tags.includes("spell") && a.tags.some(t=>ranged ? t==="ranged" || t==="rwak" : t==="melee" || t==="mwak")
        && (!ranged || a.srd?.ammunition?.length && !a.tags.includes("loading")) && ctx.sim.isActionAvailable(a,ctx.state.options,ctx.actor))
}

// Consider visible grid positions, not just the nearest enemy. The centre of
// the best volley may be an empty cell. Each candidate is visited at most once
// per nearby cell, independent of the size of the rest of the scene.
export function volleyTargets(ctx,candidates,weapon) {
    const {sim,state,actor}=ctx
    if (!candidates.length || has(actor,"blinded")) return []
    const limit=Math.min(candidates.length,shotsLeft(actor,weapon))
    const bound=Math.ceil(10/(state.world?.grid?.feet || 5))
    const positions=new Map()
    let best=[]
    for(const target of candidates) {
        const p=target.position || actor.position
        if (!p) continue
        for(let dx=-bound;dx<=bound;dx++) for(let dy=-bound;dy<=bound;dy++) {
            const x=p.x+dx, y=p.y+dy
            const id=[p.levelId,p.elevation,x,y].join("/")
            let area=positions.get(id)
            if (!area) {
                area={point:{position:{...p,x,y}},targets:[]}
                positions.set(id,area)
            }
            if (area.visible===false || sim.distance(state,area.point,target)>10.001) continue
            area.targets.push(target)
            if (area.targets===best && best.length>=limit) return best
            if (area.targets.length<=best.length) continue
            area.visible ??= sim.distance(state,actor,area.point)<=weapon.range+0.001 && canSee(ctx,actor,area.point)
            if (!area.visible) continue
            best=area.targets
            if (best.length>=limit) return best
        }
    }
    return best
}
