const ammoNames={
    burst:"Взрывной",guard:"Защитный",vampire:"Вампирский",frost:"Ледяной",smoke:"Дымовой",
    blind:"Слепящий",ricochet:"Рикошетящий",disarm:"Обезоруживающий",wild:"Дикого волшебства",
    shock:"Электрический",flat:"Плоский",plus1:"Боеприпас +1",plus2:"Боеприпас +2",plus3:"Боеприпас +3"
}
const spells=new Set(["vampire","ricochet","wild","plus1","plus2","plus3"])
export function chooseAmmo({actor,origin,pick}){
    const kinds=new Set(actor.items.filter(i=>i.type==="weapon" && i.system.equipped && i.system.ammunition?.type)
        .map(i=>i.system.ammunition.type))
    const pool=actor.items.filter(i=>i.type==="consumable" && i.system.type?.value==="ammo" &&
        i.system.quantity>0 && kinds.has(i.system.type.subtype))
    if(!pool.length){
        origin.notes.add("Особые боеприпасы · нужен запас для имеющегося оружия")
        return
    }
    const selected=pick("preparedQuiver","Готовая партия особых боеприпасов",[{id:"none",label:"Без подготовки"},
        ...pool.map(i=>({id:i._id,label:i.name+" × "+i.system.quantity}))])
    const item=pool.find(i=>i._id===selected)
    if(!item)return
    const payload=pick("specialAmmo","Эффект готовой партии",Object.entries(ammoNames).map(([id,label])=>({id,label})))
    ;((item.flags??={})["rebreya-gen"]??={}).originAmmo=payload
    item.name+=" · "+ammoNames[payload]
    if(payload==="wild")origin.notes.add("Дикое волшебство · исход волны определяет мастер")
}

export function ammoEffect(item,row){
    const payload=item.flags?.["rebreya-gen"]?.originAmmo
    if(typeof payload!=="string" || !Object.hasOwn(ammoNames,payload))return row
    const bonus=payload.startsWith("plus")?Number(payload.slice(4)):0
    return {...row,payload,...spells.has(payload) && {magic:true,bonus:Math.max(bonus,row.bonus??0)}}
}

export function validAmmo(action,actor){
    const rules=actor?.srd?.origins?.rules
    const stack=action.srd?.ammunition
    if(stack==null)return true
    return Array.isArray(stack) && stack.every(r=>r && typeof r==="object" &&
        (r.payload===undefined || typeof r.payload==="string" && Object.hasOwn(ammoNames,r.payload)) &&
        (r.sharpened===undefined || rules?.improvise && action.srd.preparedAmmo===true && Number.isInteger(r.sharpened) && r.sharpened>=0 && r.sharpened<=20 && r.sharpened<=r.remaining) &&
        (r.artisanEdge===undefined || rules?.["artisan-edge"] && action.srd.preparedAmmo===true && Number.isInteger(r.artisanEdge) && r.artisanEdge>=0 && r.artisanEdge<=20 && r.artisanEdge<=r.remaining))
}
