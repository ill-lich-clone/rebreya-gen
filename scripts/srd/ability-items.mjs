import {statValue} from "../combat/actor-stats.mjs"
import {inStock} from "../combat/equipped.mjs"

const head="a26LjC4QxP1oorXC",amulet="iiQxTvDOhPGW5spF"
const scores=new Map([
    [head,"int"],[amulet,"con"],["0G5LSgbb5NTV4XC7","str"],["Q4Iy6hqREsbk9yG7","dex"],
    ["ig5DOQtQYJPXJId4","con"],["YeLz5OxRNxmvHJId","int"],["9jMQEm99q1ttAV1Q","wis"],["hDF4RSCzMO8iI14x","cha"]
])
const rows=data=>data?.contents ?? (data?.values ? data.values() : Object.values(data ?? {}))
const modifier=n=>Math.floor((n-10)/2)

function grants(item,id,key) {
    const s=item.system
    if (item.type!=="equipment" || s.type?.value!=="trinket" || !s.equipped || !s.attuned ||
        s.identified===false || s.magicAvailable===false || !inStock(item)) return false
    const floor=id===amulet || id===head
    const path="system.abilities."+key+".value"
    for (const e of rows(item.effects)) for (const c of rows(e.system?.changes ?? e.changes)) {
        if (c.key!==path) continue
        if (e.disabled || e.isSuppressed || e.transfer===false) return false
        return floor ? (c.type==="upgrade" || c.mode===4) && Number(c.value)===19 :
            (c.type==="add" || c.mode===2) && Number(c.value)===2
    }
    // The installed headband has no transfer. The amulet and stones do.
    return id===head
}

// Use raw totals only to separate a known transfer from a prepared ability.
// The change to a prepared number (delta) can be zero even when the item's
// contribution has to be removed later by a body change.
export function abilityItems(document,origins,mods) {
    let gear
    for (const [item,id] of origins) {
        const key=scores.get(id)
        if (!key || !grants(item,id,key)) continue
        const entry=(gear ??= {})[key] ??= {}
        if (id===head || id===amulet) entry.floor=19
        else entry.stones=(entry.stones ?? 0)+1
    }
    if (!gear) return
    const system=document.system,raw=document._source?.system ?? system?._source
    for (const [key,entry] of Object.entries(gear)) {
        const current=statValue(system.abilities?.[key]?.value,10+2*mods[key])
        const baseline=statValue(raw?.abilities?.[key]?.value)
        const transferred=baseline!=null && current!==baseline
        const stone=entry.stones
        const knownTransfer=transferred && (stone && (current===baseline+2 || current===baseline+2*stone) ||
            entry.floor && current===19 && baseline<19)
        const initial=knownTransfer ? baseline : current
        const trusted=baseline==null && document.documentName==="Actor" && typeof document.getRollData==="function"
        const boosted=stone && !trusted && (!transferred || knownTransfer) ?
            Math.max(initial,Math.min(20,initial+2)) : initial
        const value=Math.max(entry.floor || 0,boosted)
        gear[key]={value,initial,delta:modifier(value)-modifier(current),
            contribution:modifier(value)-modifier(initial)}
        mods[key]+=gear[key].delta
    }
    return gear
}

export function abilityArmor(items,calc,mods,gear) {
    if (!gear || !calc || calc==="flat" || calc==="custom") return 0
    let delta=calc==="unarmoredMonk" ? gear.wis?.delta ?? 0 :
        calc==="unarmoredBarb" ? gear.con?.delta ?? 0 : 0
    const dex=gear.dex?.delta || 0
    if (!dex && !delta) return 0
    let cap=Infinity
    for (const item of items) {
        const s=item.system
        if (item.type!=="equipment" || !s?.equipped || !inStock(item)) continue
        if (s.type?.value==="heavy") return 0
        if (s.type?.value==="medium") cap=statValue(s.armor?.dex,2)
        if (s.type?.value==="medium" || s.type?.value==="light" ||
            s.type?.value==="shield" && calc==="unarmoredMonk") delta=0
    }
    return delta+Math.min(cap,mods.dex)-Math.min(cap,mods.dex-dex)
}

export const adjusted=(total,difference)=>Number.isFinite(total) ? total+(difference||0) : total

export function retainedSpell(action,gear) {
    const s=action.srd
    const gain=gear?.[s?.castAbility]?.contribution
    if (!gain || !s || s.device) return action
    return Object.assign(Object.create(Object.getPrototypeOf(action)),action,{
        attackBonus:action.attackBonus-(s.fixedItemAttack?0:gain),
        saveDC:action.saveDC-(s.fixedItemDC?0:gain),
        srd:{...s,castMod:s.castMod-gain}
    })
}
