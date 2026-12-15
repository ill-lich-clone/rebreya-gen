const main=i=>i?.flags?.["rebreya-main"]
const launchers=new Set(["ruchnitsa","ruchnoy-granatomyot"])
export const takesPayload=item=>launchers.has(item.system?.type?.baseItem) && main(item)?.sourceType==="gear"
export const isVolley=a=>["firearm-semi-automatic-fire","firearm-automatic-fire"].includes(main(a)?.automation) ||
    ["lchSemiFire00001","lchAutoFire00001"].includes(a?.id??a?._id)

export function payloadParts(item){
    const profile=main(item)?.ammunition
    if(profile?.kind!=="handCannon" || !Array.isArray(profile.damageModifiers))return []
    return profile.damageModifiers.filter(p=>/^(?:[1-9]|[1-9]\d)d(?:4|6|8|10|12)(?:\s*[+-]\s*\d{1,2})?$/i.test(p.formula) &&
        typeof p.type==="string" && !!p.type).map(({formula,type})=>({formula,type}))
}
export function payloadFor(item,items){
    const state=main(item)?.firearmAmmoState
    if(state?.current>0){
        const source=state.sources?.[state.rounds?.[0]]
        return payloadParts(source)
    }
    for(const i of items??[]){
        if(i.type!=="consumable" || !(i.system?.quantity>0))continue
        const rule=payloadParts(i)
        if(rule.length)return rule
    }
    return []
}
