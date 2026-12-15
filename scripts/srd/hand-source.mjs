export const handSource="Compendium.dnd5e.monsters.Actor.iHj5Tkm6HRgXuaWP"

// Legacy references can have just the verified spell UUID. If a summon
// profile was actually supplied it must identify the original force object.
export function validHandSource(item,entries) {
    if (item.system?.activities==null) return true
    const summons=entries(item.system.activities).filter(a=>a.type==="summon")
    const a=summons[0]
    if (summons.length!==1 || (a.id ?? a._id)!=="dnd5eactivity000" || a.disabled ||
        a.bonuses?.hp!=="@attributes.hp.max") return false
    const profiles=entries(a.profiles)
    return profiles.length===1 && profiles[0].uuid===handSource
}

export const handModes={fist:"Сжатый кулак",push:"Могучая длань",grasp:"Сжимающая длань",guard:"Преграждающая длань"}
export const handDirections={n:[0,-1],ne:[1,-1],e:[1,0],se:[1,1],s:[0,1],sw:[-1,1],w:[-1,0],nw:[-1,-1]}
export function validHandMode({handMode,handDirection,objectId}) {
    return (handMode==null || typeof handMode==="string" && Object.hasOwn(handModes,handMode)) &&
        (handDirection==null || handMode==="push" && typeof handDirection==="string" && Object.hasOwn(handDirections,handDirection)) &&
        (objectId==null || typeof objectId==="string" && !!objectId && (!handMode || handMode==="fist"))
}

export function handProp(o) {
    return typeof o?.id==="string" && o.id && Number.isFinite(o.hp) && o.hp>0 && Number.isFinite(o.AC) && o.AC>0 &&
        !o.carried && !o.worn && !o.hidden && !o.srdBanished
}

export function validHandSelection(srd,objects) {
    return validHandMode(srd) && (srd.handSource==null || srd.handSource===handSource) &&
        (srd.objectId==null || objects?.some(o=>o.id===srd.objectId && handProp(o)))
}
