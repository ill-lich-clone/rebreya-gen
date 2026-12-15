import {createRng} from "../combat/random.mjs"

// SRD 2014, table VRqG3F72ebgNHyVR in pack order. Use source IDs, never translated item names.
export const resistanceTypes=Object.freeze("acid cold fire force lightning necrotic poison psychic radiant thunder".split(" "))
const sources=new Map([
    ["698gLyJ4JKVVMF53","padded"],
    ["BQw5lyopqLmf8B6u","chainmail"],
    ["HF32aZSVw4P0MR4K","chainshirt"],
    ["JNkjtTxYmEC7W34O","splint"],
    ["VRT5GEusTFstOZdF","hide"],
    ["W1kDsFekjroIywuz","studded"],
    ["Wo2Dkh191C4VmLmg","ringmail"],
    ["azxwKFHrNmG3HpVy","plate"],
    ["dRtb9Tg34NKX9mGF","leather"],
    ["f0I81P9k29Q1lV4S","scalemail"],
    ["lN1VbnGFo3HNZXNb","halfplate"],
    ["lccm5AjIk91aIHbi","breastplate"]
])

export const dragonScaleSource="tIwoSAGJlcuyiwaQ"
export const dragonResistance=Object.freeze({
    white:"cold",bronze:"lightning",green:"poison",gold:"fire",red:"fire",
    brass:"fire",copper:"acid",silver:"cold",blue:"lightning",black:"acid"
})

function dragonChoice(item,sourceId) {
    const {dragonType:dragon,resistanceType:type}=item.flags?.["rebreya-gen"] ?? {}
    const source={origin:dragonScaleSource,sourceId}
    if (typeof dragon==="string" && Object.hasOwn(dragonResistance,dragon)) return {...source,mode:"fixed",dragon,type:dragonResistance[dragon]}
    if (Object.values(dragonResistance).includes(type)) return {...source,mode:"fixed",type}
    // The installed template has no color and no random table.
    return {...source,mode:"unset"}
}

function validScale(ward) {
    if (ward.rolled!==undefined) return false
    if (ward.mode==="unset") return ward.dragon===undefined && ward.type===undefined
    if (ward.mode==="fixed" && ward.dragon===undefined) return Object.values(dragonResistance).includes(ward.type)
    return (ward.mode==="manual" || ward.mode==="fixed") && typeof ward.dragon==="string" &&
        Object.hasOwn(dragonResistance,ward.dragon) && dragonResistance[ward.dragon]===ward.type
}

function changeDragon(ward,value) {
    if (value==="unset") {
        if (ward.mode==="unset") return false
        ward.mode="unset"
        delete ward.dragon
        delete ward.type
        return true
    }
    if (!Object.hasOwn(dragonResistance,value) || value===ward.dragon) return false
    ward.mode="manual"
    ward.dragon=value
    ward.type=dragonResistance[value]
    return true
}

function rolledType(sourceId,origin) {
    const rng=createRng("armor:"+origin+":"+sourceId)
    return resistanceTypes[Math.floor(rng()*resistanceTypes.length)]
}

export function importResistanceArmor(actor,item,origin,rows) {
    const scale=origin===dragonScaleSource
    if (!scale && !sources.has(origin)) return
    const s=item.system
    if (!s.attuned) return
    if (scale) {
        if (s.source?.rules==="2024" || s.type?.baseItem!=="scalemail" || s.type.value!=="medium") return
        const wards=actor.srd.wards ??= {}
        wards.dragonScale=true
    } else if (s.type?.baseItem!==sources.get(origin) || !["light","medium","heavy"].includes(s.type.value)) return
    if (actor.srd.wards?.resistanceArmor) return
    // Never fill in for an authored effect, even if Foundry has it suppressed.
    if (rows(item.effects).some(e=>e.transfer && rows(e.system?.changes ?? e.changes)
        .some(c=>c.key==="system.traits.dr.value"))) return
    const sourceId=item.id ?? item._id
    if (!sourceId || typeof sourceId!=="string") return
    if (scale) {
        actor.srd.wards.resistanceArmor=dragonChoice(item,sourceId)
        return
    }
    const type=item.flags?.["rebreya-gen"]?.resistanceType
    if (type!==undefined && !resistanceTypes.includes(type)) return
    const wards=actor.srd.wards ??= {}
    if (type) wards.resistanceArmor={origin,sourceId,type,mode:"fixed"}
    else {
        const rolled=rolledType(sourceId,origin)
        wards.resistanceArmor={origin,sourceId,type:rolled,rolled,mode:"automatic"}
    }
}

export function validResistanceArmor(ward) {
    if (ward===undefined) return true
    if (!ward?.sourceId || typeof ward.sourceId!=="string") return false
    if (ward.origin===dragonScaleSource) return validScale(ward)
    if (!sources.has(ward.origin) || !resistanceTypes.includes(ward.type)) return false
    if (ward.mode==="fixed") return ward.rolled===undefined
    return (ward.mode==="manual" || ward.mode==="automatic" && ward.type===ward.rolled) &&
        ward.rolled===rolledType(ward.sourceId,ward.origin)
}

export function changeResistanceArmor(ward,value) {
    if (!ward || ward.mode==="fixed" || typeof value!=="string") return false
    if (ward.origin===dragonScaleSource) return changeDragon(ward,value)
    if (!ward.rolled || value!=="auto" && !resistanceTypes.includes(value)) return false
    const mode=value==="auto"?"automatic":"manual"
    const type=value==="auto"?ward.rolled:value
    if (ward.mode===mode && ward.type===type) return false
    ward.mode=mode
    ward.type=type
    return true
}
