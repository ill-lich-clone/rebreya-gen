import {npcPoison,projectileKind} from "./monster-ammunition.mjs"
import {formulaValue} from "./formula.mjs"

const id = doc => doc?.id ?? doc?._id ?? doc?.uuid ?? doc?.name
const read = (obj, path) => path.split(".").reduce((current, key) => current?.[key], obj)

export function activityCosts(item, activity, actor, targets, resolve) {
    const costs = new Map()
    const numeric = raw => formulaValue(resolve(String(raw)))
    const remainingUses = uses => uses?.value ?? numeric(uses?.max ?? 0) - (uses?.spent ?? 0)
    if (!targets.length) {
        if (activity.uses?.max) targets = [{type:"activityUses"}]
        else if (item.system?.uses?.max) targets = [{type:"itemUses"}]
    }
    for (const {type,target,value} of targets) {
        if (npcPoison(actor,item) && (!target || target===id(item) || target===id(activity))
            && ["activityUses","itemUses","material","quantity"].includes(type)) continue
        let key, remaining, label
        if (type === "spellSlots") continue // tracked by the spell slot ledger
        const cost = numeric(value ?? 1)
        if (cost === 0) continue
        if (type === "activityUses") {
            const source = !target ? activity : item.system.activities?.get?.(target) ?? Array.from(item.system.activities ?? []).find(row => id(row) === target)
            key = "activity:" + id(item) + ":" + (id(source) ?? target)
            remaining = remainingUses(source?.uses)
            label = source?.name
        } else if (type === "attribute") {
            key = "attribute:" + target
            remaining = read(actor.system, String(target).replace(/^system\./,""))
            label = target
        } else if (["itemUses","quantity","ammo","material"].includes(type)) {
            const source = !target ? item : actor.items?.get?.(target) ?? Array.from(actor.items ?? []).find(row => id(row) === target)
            if (npcPoison(actor,source)) continue
            if (actor?.type==="npc" && projectileKind(item) && (type==="ammo" ||
                (type==="quantity" || type==="material") && (source===item || source?.system?.type?.value==="ammo"))) continue
            key = (type === "itemUses" ? "uses:" : "quantity:") + (id(source) ?? target)
            remaining = type === "itemUses" ? remainingUses(source?.system?.uses) : source?.system?.quantity
            label = source?.name
        } else {
            key = "unknown:" + type
        }
        const error = !Number.isFinite(+remaining) || !Number.isFinite(cost) || cost < 0 || key.startsWith("unknown:")
        costs.set(key,{key, label:label || item.name, cost:cost + (costs.get(key)?.cost ?? 0),
            remaining:Math.max(0,+remaining || 0), error:error ? String(type) + " " + (target || "") + " × " + (value ?? 1) : ""})
    }
    return Array.from(costs.values())
}

// Metamagic can mix class and feat points. The latter must remain
// unavailable to every other feature consuming Font of Magic.
function metamagicShare(actor,action) {
    const feat=actor?.srd?.origins?.rules.metamagic?.find(r=>r.resource)?.resource
    const base=actor?.srd?.poolKeys?.["font-of-magic"]
    if(!feat || !base || feat===base)return
    const last=action.costs.at(-1)
    if(last.key===base || last.key===feat)return {base,feat,last}
}

export function canPay(actor, action) {
    if(!action.costs?.length)return true
    const shared=action.srd?.metamagic && metamagicShare(actor,action)
    return action.costs.every(c=>!c.error && ((actor?.pools?.[c.key]??c.remaining)+
        (shared && c===shared.last?actor.pools[c.key===shared.base?shared.feat:shared.base]??0:0))>=(c.minimum??c.cost))
}
export function payCosts(actor, action, record) {
    const shared=action.srd?.metamagic && action.costs?.length && metamagicShare(actor,action)
    for (const c of action.costs ?? []) {
        const {key,label,remaining,cost}=c
        if (cost===0) continue
        if(shared && c===shared.last){
            const use=Math.min(cost,actor.pools[shared.feat]??0)
            actor.pools[shared.feat]-=use
            if(cost>use)actor.pools[shared.base]=(actor.pools[shared.base]??remaining)-(cost-use)
        }else actor.pools[key] = (actor.pools[key] ?? remaining) - cost
        // Display names cannot disambiguate two embedded copies of a device.
        if (action.srd?.activeItem) {
            const spent=actor.srdItemCosts??=Object.create(null)
            spent[key]=(spent[key] ?? 0)+cost
        }
        if (action.srd?.summonItem || action.srd?.device && action.srd.summonProfile) {
            const spent=actor.srdSummonCosts??=Object.create(null)
            spent[key]=(spent[key] ?? 0)+cost
        }
        record(actor, label, cost)
    }
}
