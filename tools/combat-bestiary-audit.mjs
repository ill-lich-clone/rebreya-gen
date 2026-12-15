import {createHash} from "node:crypto"

import {route} from "../scripts/combat/monster-coverage.mjs"
export {route}

const kinds=["action","spell","outside","excluded"]
export function indexBestiary(rows) {
    const types={action:0,spell:0,outside:0,excluded:0}
    const ids=rows.map(r=>[r.uuid,r.key,r.cards.map(c=>{
        types[c.type]++
        return [c.id,c.key,c.type]
    }).sort()]).sort()
    return {actors:rows.length,...types,hash:createHash("sha256").update(JSON.stringify(ids)).digest("hex")}
}
export const installedBestiary={
    actors:337,action:960,spell:249,outside:60,excluded:4,
    hash:"b5f1783aeaaa9d09920e9cb10f4ea12ff62f7b8f2457bbe547a12bb950b39936"
}

const ratio=(count,total)=>({count,total,percent:total?Math.round(1000*count/total)/10:null})
const hand="Compendium.dnd5e.spells.Item.a2KJHCIbY5Mi4Dmn"
function handConfirmed({sources=[],spellChecks=[]}) {
    const match=s=>s.uuid===hand && s.key==="arcane-hand"
    return sources.some(s=>match(s) && s.type==="spell" && s.status==="active") &&
        spellChecks.some(s=>match(s) && s.triggered===true && s.issues?.length===0 &&
            s.observed?.some(k=>k==="effect" || k==="damage"))
}
function valid(row,owners) {
    if (!row?.uuid || !row.key || owners.has(row.uuid) || !Array.isArray(row.cards) || !Array.isArray(row.issues) || row.issues.length) return false
    owners.add(row.uuid)
    const seen=new Set(), owner=row.uuid.split(".").at(-1)
    for (const c of row.cards) {
        if (!c?.id || !c.key || !kinds.includes(c.type) || seen.has(c.id) || typeof c.mapped!=="boolean") return false
        seen.add(c.id)
        if (c.via!==undefined && (c.mapped || c.type!=="action" || route(owner,c.id,c.key)!==c.via)) return false
    }
    return true
}

export function bestiaryAudit(report,expected=installedBestiary) {
    const {bestiaryChecks:rows,bestiaryBaseline:base}=report
    const same=b=>b && Object.keys(expected).every(k=>b[k]===expected[k])
    const owners=new Set(), issues=[]
    if (!same(base) || !Array.isArray(rows) || !rows.every(r=>valid(r,owners)) || !same(indexBestiary(rows)))
        issues.push("изменились состав, идентификаторы или результаты проекции")
    const handReady=handConfirmed(report)
    const pendingBestiary=[],pendingNpcSpells=[]
    let direct=0,via=0,spells=0
    if (!issues.length) for (const row of rows) for (const c of row.cards) {
        if (c.type==="action") {
            if (c.mapped) { direct++; continue }
            if (c.via && (c.via!=="arcane-hand" || handReady)) { via++; continue }
        } else if (c.type==="spell") {
            if (c.mapped) { spells++; continue }
        } else continue
        const queue=c.type==="action" ? pendingBestiary : pendingNpcSpells
        queue.push({owner:row.uuid,name:row.name || row.key,uuid:row.uuid+".Item."+c.id,key:c.key})
    }
    return {issues,stats:{
        bestiaryActors:issues.length?0:owners.size,bestiaryDirect:direct,bestiaryIndirect:via,
        bestiaryCards:ratio(direct+via,expected.action),bestiarySpells:ratio(spells,expected.spell),
        bestiaryOutside:expected.outside,bestiaryExcluded:expected.excluded,pendingBestiary,pendingNpcSpells,
        bestiaryKeys:new Set(pendingBestiary.map(t=>t.key)).size,
        bestiaryOwners:new Set(pendingBestiary.map(t=>t.owner)).size
    }}
}
