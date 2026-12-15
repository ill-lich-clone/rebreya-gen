export const inStock=item=>Number(item?.system?.quantity??1)>0
export const equipped=item=>item?.system?.equipped!==false && inStock(item)
export const isUnarmed=item=>item.system?.identifier==="unarmed-strike" || item.system?.type?.baseItem==="unarmed"
export const intrinsicWeapon=item=>isUnarmed(item) || item.system?.type?.value==="natural"
export const availableWeapon=item=>intrinsicWeapon(item) || equipped(item)

export function unarmedStrike(stats,count=1) {
    const str=stats.abilityMods.str ?? 0
    return {
        id:"basic-unarmed",name:"Безоружный удар",type:"attack",range:5,attackCount:count,
        tags:["melee","mwak","weaponAttack","unarmed","str","basic-unarmed",...count>1?["extraAttack"]:[]],
        attackBonus:stats.proficiencyBonus+str,damageFormula:String(Math.max(0,1+str)),
        damageType:"bludgeoning",atWill:true
    }
}

const armorGroup={light:"lgt",medium:"med",heavy:"hvy",shield:"shl"}

// Match dnd5e's item override before consulting raw Actor proficiency data.
// An absent list on a partial export is not evidence of no training.
export function untrained(document,item) {
    const s=item.system
    if (document.type!=="character" || document.system?.source?.rules==="2024" || s.source?.rules==="2024") return false
    const group=armorGroup[s.type?.value]
    if (!group) return false
    const explicit=s.proficient ?? s.proficiencyMultiplier
    if (Number.isFinite(explicit) || typeof explicit==="boolean") return !explicit
    const skills=document.system?.traits?.armorProf?.value
    if (!Array.isArray(skills) && !(skills instanceof Set)) return false
    const knows=k=>Array.isArray(skills)?skills.includes(k):skills.has(k)
    return !knows("all") && !knows(group) && !(s.type.baseItem && knows(s.type.baseItem))
}

export const armorPenalty=srd=>!!(srd?.untrainedArmor || srd?.untrainedShield && srd.carriesShield)
export const armorRollPenalty=(srd,ability)=>(ability==="str" || ability==="dex") && armorPenalty(srd)
