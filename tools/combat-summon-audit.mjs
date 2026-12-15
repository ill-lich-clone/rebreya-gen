import {profileFor} from "../scripts/srd/summon-catalog.mjs"
import {validAmmunition} from "../scripts/combat/monster-ammunition.mjs"
import {createHash} from "node:crypto"

// Each embedded document belongs to one parent. Embedded IDs alone repeat,
// especially for spells shared by unrelated spellcasters.
export function indexSummons(rows) {
    const cards=rows.flatMap(r=>r.cards)
    const ids=rows.map(r=>[r.uuid,r.key,r.canFight,r.cards.map(c=>[c.id,c.key,c.type]).sort()]).sort()
    return {profiles:rows.length,defence:rows.filter(r=>r.canFight===false).length,
        actions:cards.filter(c=>c.type==="action").length,spells:cards.filter(c=>c.type==="spell").length,
        outside:cards.filter(c=>c.type==="outside").length,
        hash:createHash("sha256").update(JSON.stringify(ids)).digest("hex")}
}

export const installedSummons={
    profiles:117,defence:3,actions:197,spells:34,outside:10,
    hash:"4f530fb1d512bb9a1a28ca9c2dbcbf9076f10cd0d4133fdaf082821764149cac"
}

// Keep unavailable actions in the denominator even when they require
// adjudication, an external destination, or a shape not modelled yet.
const limited=new Map([
    ["W5ceTePXIPlUuiEY","teleport"],["qJHrH8Q3q1JB5xe5","heart-sight"],
    ["8s0lGEYZGFEpwt12","illusory-appearance"],["cvdyEyn0s7hKwIcN","illusory-appearance"],
    ["iw2q07K1D0X01DZO","change-shape"],["XtK73VCT1s8abvjs","ethereal-stride"]
])
const ratio=(count,total)=>({count,total,percent:total?Math.round(1000*count/total)/10:null})

function verifiedBlessing(r) {
    const b=r.blessing
    return b && b.recipient && b.casterId===b.recipient && b.targetId===b.recipient &&
        b.concentrationOwnerId===b.casterId && b.active && b.active===b.concentrationId && b.rounds>0 &&
        b.attackBonusFormula==="1d4" && b.saveBonusFormula==="1d4" && b.cleared===true &&
        r.cards.some(c=>c.id===b.sourceId && c.type==="spell" && c.key==="bless" && c.mapped===true) &&
        r.paid.some(a=>a.source===b.sourceId && a.id===b.sourceId && a.cost===1 && a.slot===0)
}

function observed(r) {
    if (!validAmmunition(r.ammunition,profileFor(r.key)?.ammo)) return false
    const fired=Object.values(r.ammunition??{}).reduce((s,a)=>s+a.fired,0)
    if (r.key==="nightmare" ? r.defended!==true || r.ordered!==false || !(r.damage>0) : r.ordered!==true) return false
    if (r.dismissed!==true || r.costVerified!==true || r.sceneIntact!==true ||
        !Array.isArray(r.paid) || !Array.isArray(r.effects) || !Number.isFinite(r.damage) || r.damage<0 ||
        !r.paid.every(a=>a && Number.isFinite(a.cost) && a.cost>=0 && Number.isInteger(a.slot) && a.slot>=0 && a.slot<=9) ||
        r.paid.reduce((n,a)=>n+a.cost,fired)!==r.resourcesUsed || r.paid.filter(a=>a.slot>0).length!==r.slotsUsed) return false
    if (r.effects.includes("bless") ? !verifiedBlessing(r) : r.blessing) return false
    if (!r.canFight) return r.dodge===true && !r.paid.length && !r.damage && !r.effects.length
    return r.paid.length>0 && !r.dodge && (r.damage>0 || r.effects.some(e=>typeof e==="string" && e.length)) &&
        r.paid.every(a=>a.id && a.source && r.cards.some(c=>c.id===a.source && c.mapped===true && c.type!=="outside"))
}

export function summonAudit({summonChecks:rows=[],summonBaseline:base},total=installedSummons) {
    const issues=[]
    const valid=Array.isArray(rows) && rows.every(r=>r && Array.isArray(r.cards) && r.cards.every(c=>c?.id && c.key))
    const current=indexSummons(valid ? rows : [])
    const complete=base && current.profiles>0 && Object.keys(current).every(k=>base[k]===current[k] && total[k]===current[k]) &&
        new Set(rows.map(r=>r.uuid)).size===rows.length && new Set(rows.map(r=>r.key)).size===rows.length &&
        rows.every(r=>r.key && r.uuid && typeof r.canFight==="boolean" && new Set(r.cards.map(c=>c.id)).size===r.cards.length)
    if (!complete) issues.push("изменился список профилей или исходных карточек")
    const copies=complete ? rows.filter(r=>r.matched===true && r.sourceIntact===true && Array.isArray(r.issues) && !r.issues.length) : []
    const turns=copies.filter(observed)
    if (copies.length!==total.profiles) issues.push("не совпадает профиль")
    if (turns.length!==total.profiles) issues.push("не подтверждены ход, расход или исчезновение")
    const actions=copies.flatMap(r=>r.cards.filter(c=>c.type==="action"))
    if (actions.some(c=>c.mapped!==true && limited.get(c.id)!==c.key)) issues.push("пропущено действие")
    const spells=copies.flatMap(r=>r.cards.filter(c=>c.type==="spell" && c.mapped===true))
    if (spells.length!==total.spells) issues.push("пропущено боевое заклинание")
    const stats={summonCopies:ratio(copies.length,total.profiles),summonTurns:ratio(turns.length,total.profiles),
        summonCards:ratio(actions.filter(c=>c.mapped===true).length,total.actions),
        summonSpells:ratio(spells.length,total.spells),summonOutside:total.outside,
        summonDamage:ratio(turns.filter(r=>r.damage>0).length,total.profiles),
        summonUtility:ratio(turns.filter(r=>r.canFight && !r.damage).length,total.profiles),
        summonDefence:ratio(turns.filter(r=>!r.canFight).length,total.defence)}
    return {stats,issues}
}
