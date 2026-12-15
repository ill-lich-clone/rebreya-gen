import { activityCosts } from "../combat/resources.mjs"

const entries = list => list?.contents ?? (list?.values ? [...list.values()] : Object.values(list || {}))

// One prepared SRD spell is resolved as one cast (several activities can
// describe the same cast). Never debit the supply and a linked item together.
function requiredKit(actor, item, doc, { preview, resolveCost }, required, source) {
    const sys=item.system
    for (const activity of entries(sys.activities)) {
        if (activity.type==="forward") continue
        const targets=entries(activity.consumption?.targets).filter(t=>t.type==="material")
        if (!targets.length) continue
        return activityCosts(item,activity,doc,targets,
            formula=>resolveCost ? resolveCost(formula,item,activity) : formula)
    }
    const kit=sys.materials
    if (!required) return []
    const notice=reason=>{
        source.notice=reason
        actor.warnings.push(item.name+" — "+reason)
    }
    if (kit?.supply==null || kit.supply==="") {
        notice("не указан запас компонентов. Наличие предполагается")
        return []
    }
    const supply=Number(kit.supply)
    const invalid=!Number.isFinite(supply) || supply<0
    const remaining=preview && supply===0 ? 1 : invalid ? 0 : Math.floor(supply)
    if (preview && supply===0) notice("один комплект компонентов только для пробного боя")
    else if (!remaining) notice("нет запаса компонентов")
    return [{key:"materials:"+(item.id || item._id),label:item.name+" (компонент)",
        cost:kit.consumed ? 1 : 0,minimum:1,remaining,error:invalid?"Некорректный запас компонентов":""}]
}

export const spellMethod=item=>String(item.system?.method ?? item.system?.preparation?.mode ?? "").toLowerCase()
export const slotFree=item=>["innate","atwill"].includes(spellMethod(item))

// NPC spell Activities can override the standard one-use price. Price a
// single cast once, even when the same spell also has a damage Activity.
export function npcSpellCosts(item,doc,resolveCost) {
    if (doc?.type!=="npc" || !slotFree(item)) return
    for (const activity of entries(item.system?.activities)) {
        if (activity.type==="forward") continue
        const targets=entries(activity.consumption?.targets).filter(t=>t.type!=="material")
        if (!targets.length && !activity.uses?.max) continue
        return activityCosts(item,activity,doc,targets,
            formula=>resolveCost ? resolveCost(formula,item,activity) : formula)
    }
    if (item.system?.uses?.max) return activityCosts(item,{},doc,[],
        formula=>resolveCost ? resolveCost(formula,item,{}) : formula)
}

export function components(actor,item,doc,options,source,innate) {
    const sys=item.system
    const properties=entries(sys.properties)
    const free=slotFree(item)
    const exemption=free && innate
    // Project Image has a priced replica in the 2014 text, cost=0 in the installed pack.
    const required=!exemption && (source.key==="project-image" || sys.materials?.consumed || sys.materials?.cost>0)
    const costs=requiredKit(actor,item,doc,options,required,source)
    for (const c of costs) actor.pools[c.key] ??= c.remaining
    const sourceClass=sys.classIdentifier || sys.sourceClass || sys.sourceItem?.replace(/^class:/,"")
    const features=actor.srd.features
    const druidSpell=sourceClass ? sourceClass==="druid" : !free &&
        (features.archdruid || features["beast-spells"]) && Object.keys(actor.srd.classes).every(k=>k==="druid")
    const archdruid=!!(features.archdruid && druidSpell)
    const requiredMaterial=!!(costs.length || required)
    return {costs, flags:{
        druidSpell:!!druidSpell, archdruid, requiredMaterial,
        ...(exemption==="none" && !requiredMaterial && {componentless:true}),
        wizardSpell:sourceClass ? sourceClass==="wizard" :
            !free && Object.keys(actor.srd.classes).every(k=>k==="wizard"),
        vocal:!archdruid && exemption!=="none" && (exemption==="voice" || properties.includes("vocal")),
        somatic:!archdruid && exemption!=="none" && exemption!=="voice" && properties.includes("somatic"),
        material:requiredMaterial || (!exemption && !archdruid && properties.includes("material"))
    }}
}
