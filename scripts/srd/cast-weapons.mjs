// The SRD weapon documents carry Cast, utility and attack activities side by
// side. Only the declared weapon attack inherits the base quarterstaff dice.
const arcane=["sorcerer","warlock","wizard"]
const elemental=["druid",...arcane]
export const casters=["bard","cleric",...elemental]
export const fishCommand="o4Irx3hHiD3FnPbL"
export const powerStaff="eM5gEe4SEOvA2Y9t"
const devices=new Map([
    ["FeouSUPUlUhfgeRp",["staff-of-charming",casters,"5uagImprd2VO7ueb",["m2ld3DGVjzh1mfvQ","qYGpiqu9mc8BzArx"]]],
    ["WLVQJVpCWiPkCAtZ",["staff-of-healing",["bard","cleric","druid"],"HySVJaepP2wG5nCg"]],
    ["bod1dKzbAkAm21Ho",["staff-of-swarming-insects",casters,"McIzoYjcpMDRnr7n",["330BsWHVJ4uVFg90"]]],
    ["caEn3ixCUFBnHTx6",["staff-of-the-woodlands",["druid"],"dnd5eactivity000",["xxaouOqTNX24LNTz"]]],
    [powerStaff,["staff-of-power",arcane,"dnd5eactivity000"]],
    ["l3V7V8VCXpmAAysQ",["staff-of-the-magi",arcane,"dnd5eactivity000",["dLAesxiW7gTg8qWH"]]],
    ["lsiR1hVfISlC5YoB",["staff-of-fire",elemental,"1cK97YhKuqJwvplD"]],
    ["xEtBeZjJnkDXojQM",["staff-of-frost",elemental,"IRwrNunMhdXwXXne"]],
    [fishCommand,["trident-of-fish-command","any","dnd5eactivity000"]]
])
export const weaponRequirements=new Map([...devices].map(([id,[,requirement]])=>[id,requirement]))
export function castProfile(id,item,actor,activities,linkedCharge,values) {
    const [key,classes,primary,utility]=devices.get(id)
    const s=item.system
    const qualified=classes==="any" || values(actor?.items).some(i=>
        i.type==="class" && i.system?.levels>0 && classes.includes(i.system.identifier) ||
        i.type==="feat" && (i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId)===
            "Compendium.dnd5e.classfeatures.Item.NqWyHE7Rpw9lyKWu")
    const active=!!(qualified && s.attuned && s.equipped && s.identified!==false && s.magicAvailable!==false)
    const effect={key,active,magicBonus:Number(s.magicalBonus) || 0}
    const skip=new Set()
    const profile={effect,primary,skip}
    for (const a of activities) {
        const row=a.id ?? a._id
        if (a.type==="cast" || a.type==="utility" && utility?.includes(row)) skip.add(row)
        if (row!==primary || a.type!=="attack") continue
        // activityCosts also infers an item charge on empty attack costs for
        // charged items. On these staves that pool belongs to their powers.
        if (primary==="dnd5eactivity000" && linkedCharge(a) ||
            !values(a.consumption?.targets).length && !a.uses?.max) effect.linkedCharge=true
        const base=s.damage?.base
        if (id!==fishCommand && !s.type?.baseItem && a.damage?.includeBase && !a.damage?.parts?.length &&
            base && !base.custom?.enabled && !base.number && !base.denomination && !base.formula && !base.bonus)
            profile.staffBase=true
    }
    return profile
}

export function specialWeaponLimit(id) {
    switch (id) {
        case powerStaff: return "Добровольное разрушение посоха с переходом на другой план не моделируется."
        case "l3V7V8VCXpmAAysQ": return "Разрушение и поглощение заклинания посохом не моделируются."
        case "FeouSUPUlUhfgeRp": return "Ответ на чары и отражение заклинания посохом не моделируются."
        case "bod1dKzbAkAm21Ho": return "Создание облака насекомых посохом не моделируется."
        case "caEn3ixCUFBnHTx6": return "Превращение посоха в дерево не моделируется."
    }
}
