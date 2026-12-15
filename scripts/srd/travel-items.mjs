import {feetPerUnit} from "../scene/units.mjs"
import {updateSkillBonuses} from "./checks.mjs"

const striding="hSY1b8yi8JWw2blf",gloves="PRhtLbRLb9LjHZG7"

// These are movement benefits, not a swim speed, extra training in every
// Athletics contest, or permission to cling to a wall without handholds.
export function travelGear(actor,item,id,rows) {
    if (id==="i2puCDRaTxkuFfB4") {
        if (item.system.attuned && item.system.type?.value==="ring") (actor.srd.wards ??= {}).freeAction=true
        return
    }
    if (id!==striding && id!==gloves || !item.system.attuned || item.system.type?.value!=="clothing") return
    const effects=rows(item.effects)
    if (effects.length && !effects.some(e=>e.transfer && !e.disabled && !e.isSuppressed)) return
    const wards=actor.srd.wards ??= {}
    if (id===striding) wards.striding=true
    else wards.climbingGloves=true
}

const rawSpeed=(raw,m,key)=>Number(raw?.attributes?.movement?.speeds?.[key] ||
    m?.fromSpecies?.[key] || 0)*feetPerUnit(m?.units || "ft")

function bootSpeed(actor,document,raw,m) {
    const {movement}=actor
    const status=id=>document.statuses?.has?.(id)
    if (status("exceedingCarryingCapacity")) return
    const required=document.system?.attributes?.ac?.equippedArmor?.system?.strength ?? 0
    const armorPenalty=!document.flags?.dnd5e?.ignoreArmorSpeedReduction &&
        required>(document.system?.abilities?.str?.value ?? Infinity)
    const loaded=status("encumbered") || status("heavilyEncumbered") || armorPenalty
    const base=loaded ? rawSpeed(raw,m,"walk") : 0
    if (!(movement.walk>0 || base>0)) return
    movement.walk=Math.max(30,movement.walk,base || 0)
    actor.speed=Math.max(movement.walk,movement.fly || 0)
}

function athleticBonus(data) {
    return data?.skills?.ath?.roll?.bonus ?? data?.skills?.ath?.bonuses?.check
}

// Only count an independent +5 at the top level. An unrelated +15,
// 5 * 2 or a parenthesized expression must not change the grapple bonus.
function additions(value) {
    const text=String(value).replace(/\s/g,"")
    let depth=0,start=0,count=0
    for (let i=0;i<=text.length;i++) {
        if (text[i]==="(") depth++
        else if (text[i]===")") depth--
        else if (!depth && (i===text.length || text[i]==="+" || text[i]==="-")) {
            if (/^(?:5|\(5\))$/.test(text.slice(start,i))) count++
            start=text[i]==="+" ? i+1 : i
        }
    }
    return count
}

function gloveSpeeds(actor,document,raw,m) {
    // ActiveEffect upgrade in the installed SRD pack may already have
    // assigned @attributes.movement.walk to climb/swim on a prepared Actor.
    const overrides=document.overrides?.system
    if (!overrides || !raw) return
    const speeds=overrides.attributes?.movement
    for (const mode of ["climb","swim"]) {
        const override=speeds?.speeds?.[mode] ?? speeds?.[mode]
        if (!/^@attributes\.movement\.(?:speeds\.)?walk$/.test(override) || actor.movement[mode]!==actor.movement.walk) continue
        const natural=rawSpeed(raw,m,mode)
        if (Number.isFinite(natural)) actor.movement[mode]=Math.max(mode==="swim" && actor.srd.wards.swim ? 40 : 0,natural)
    }
    actor.srd.swim=actor.movement.swim || 0
    const total=document.system?.skills?.ath?.total
    const applied=athleticBonus(overrides)
    if (applied==null || !Number.isFinite(total)) return
    const initial=athleticBonus(raw) || 0
    if (Number(applied)-Number(initial)===5 || additions(applied)>additions(initial)) {
        actor.srd.skills.ath.total-=5
        updateSkillBonuses(actor.srd)
    }
}

// Resolve after all equipped items so ordering cannot replace a better
// movement mode or leak another item's bonus into a prepared transfer.
export function applyTravel(actor,document) {
    const wards=actor.srd.wards
    if (!wards?.striding && !wards?.climbingGloves) return
    const raw=document._source?.system ?? document.system?._source
    const movement=document.system?.attributes?.movement
    if (wards.climbingGloves) gloveSpeeds(actor,document,raw,movement)
    if (wards.striding) bootSpeed(actor,document,raw,movement)
}
