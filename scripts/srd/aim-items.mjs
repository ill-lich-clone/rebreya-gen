import {legacyRollKey,rollBonus} from "../combat/actor-stats.mjs"
import {applicable} from "../combat/foundry-effects.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
const archeryId="ZYEqOSY9BLZs2GPx"

function activeItem(i,rows) {
    const s=i.system
    return i.type==="equipment" && s.equipped && s.attuned && s.identified!==false && s.magicAvailable!==false &&
        !rows(i.effects).some(e=>e.transfer && !applicable(e) &&
            rows(e.system?.changes ?? e.changes).some(c=>c.key==="system.traits.weaponProf.value" ||
                /^system\.bonuses\.[rm]sak\.attack$/.test(legacyRollKey(c.key))))
}

// Only equipped, in-stock equipment reaches this pass. A label, translated
// identifier or an unrelated +2 on the actor is not evidence of this item.
export function archeryBracers(armor,origins,transfer,rows,document) {
    const pair=armor.find(i=>origins.get(i)===archeryId && i.system.type?.value==="clothing" && activeItem(i,rows))
    if (!pair) return
    const raw=document._source?.system ?? document.system?._source
    const innate=raw?.traits?.weaponProf?.value
    return {bonus:transfer(pair,"system.bonuses.rwak.damage") ? 0 : 2,
        innate:innate && new Set(rows(innate)),current:document.system?.traits?.weaponProf?.value}
}

export function bowBenefit(info,item,actor) {
    if (!info.bracers || item.type!=="weapon") return
    const base=item.system.type?.baseItem
    if (base!=="shortbow" && base!=="longbow") return
    const prof=info.proficiency?.(item) ?? (item.system.proficient===0 ? 0 : actor.proficiencyBonus)
    const training=Math.max(0,actor.proficiencyBonus-Math.max(0,prof))
    const {innate,current,bonus}=info.bracers
    const group=base==="longbow" ? "mar" : "sim"
    const known=k=>current?.has?.(k) || current?.includes?.(k)
    const derived=innate && !innate.has(base) && !innate.has(group) && !innate.has("all") &&
        known(base) && !known(group) && !known("all") && !item.system.proficient
    return {training,bonus,contribution:derived ? actor.proficiencyBonus : training}
}

export function physicalIndex(parts) {
    return parts.findIndex(p=>p.type==="piercing" || p.type==="slashing" || p.type==="bludgeoning")
}

const grades=new Map([["OPbdSlrhkUDNpgcS",1],["k3T7tpcdzDyVKlF4",2],["IuVaBrq17AqxpXc4",3]])
export function addWarWand(actor,item,origin,transfer,document,rows) {
    const bonus=grades.get(origin)
    if (!bonus || !activeItem(item,rows)) return
    const s=actor.srd
    const list=s.warWands ??= []
    const id=item.id ?? item._id
    if (!id || list.some(w=>w.id===id)) return
    list.push({id,bonus})
    if (list.length>1) list.sort((a,b)=>b.bonus-a.bonus)
    for (const kind of ["rsak","msak"]) {
        const total=rollBonus(document.system,kind,"attack")
        const raw=document._source?.system ?? document.system?._source
        if (!total || total==="0" || raw && rollBonus(raw,kind,"attack")===total ||
            !transfer(item,"system.bonuses."+kind+".attack")) continue
        const applied=s.wandInAttack ??= {}
        applied[kind]=(applied[kind] || 0)+bonus
    }
}

// A fresh check only examines the wand ids, never the inventory. Prepared
// actor totals can still include a wand which was dropped during this combat.
export function spellAim(state,actor,action,part=action,ranged) {
    const wands=actor.srd?.warWands
    if (!wands) return
    const tags=part?.tags?.length ? part.tags : action.tags
    if (!tags || tags.includes("weaponAttack") || tags.includes("rwak") || tags.includes("mwak") ||
        !(tags.includes("spell") || tags.includes("spellAttack") || tags.includes("msak") || tags.includes("rsak"))) return
    let wand
    const allowed=!antimagicAt(state,actor)
    if (allowed) {
        const dropped=actor.srdDropped
        wand=dropped?.size ? wands.find(w=>!dropped.has(w.id)) : wands[0]
    }
    const prepared=actor.srd.wandInAttack
    const far=ranged ?? (tags.includes("ranged") || tags.includes("rsak"))
    const kind=far?"rsak":"msak"
    const gear=actor.srd.powerGear
    const power=allowed && gear?.active ? gear[kind] : 0
    const included=!prepared || action.srd?.device || action.srd?.key && !action.srd?.preparedAttack ?
        0 : prepared[kind] ?? 0
    return included || power ? {id:wand?.id,bonus:(wand?.bonus || 0)+power-included} : wand
}

export const attackCover=(cover,aim)=>cover===2 && aim?.id ? 0 : cover

// Correct this hit only. Bracers check the wearer. Standard magic weapons
// and the actual arrow used for this shot also check the target's position.
export function fieldStrike(state,actor,action,part,target) {
    const bow=action.srd?.archeryBracers, bonus=action.srd?.weaponBonus
    const item=bonus || part.ammoBonus!=null
    if (!bow && !item) return part
    const inside=antimagicAt(state,actor)
    if (!inside && !(item && target?.position && antimagicAt(state,target))) return part
    const raw=part.tags?.includes("legacyWeaponRoll")
    const fixed=raw || part.tags?.includes("fixedAttack")
    const bracers=inside && bow
    const training=bracers && !fixed ? bow.contribution : 0
    const toHit=(fixed ? 0 : bonus||0)+(part.ammoBonus||0)
    const damageParts=part.damageParts.slice()
    const mundane=item && !action.tags.includes("pact-weapon") && !actor?.srd?.monster?.magicWeapons
    // The weapon modifies its base part. Ammunition and bracers are applied
    // separately and can land on a different damage type on edited cards.
    const physical=physicalIndex(damageParts)
    const shot=Math.max(0,physical)
    const hasBase=!raw && !part.tags?.includes("noWeaponBase")
    const base=hasBase ? bonus||0 : 0
    // A transferred bonus was included in the actor's base damage formula.
    const bracerIndex=!bracers ? -1 : bow.bonus===0 ? (hasBase ? 0 : -1) : physical
    for (let i=0;i<damageParts.length;i++) {
        const loss=(i===0 ? base : 0)+(i===shot ? part.ammoBonus||0 : 0)+(i===bracerIndex ? 2 : 0)
        const suppress=mundane && (i===0 || i===shot && part.ammoBonus!=null)
        if (!loss && !suppress) continue
        const p=damageParts[i]
        damageParts[i]={...p,formula:loss ? "("+p.formula+") - "+loss : p.formula,...(suppress && {magical:false})}
    }
    return {...part,attackBonus:part.attackBonus-training-toHit,damageParts,
        ...(mundane && {suppressedWeapon:true}),damageFormula:damageParts.map(p=>p.formula).join(" + ")}
}

export {fieldStrike as bowShot}
