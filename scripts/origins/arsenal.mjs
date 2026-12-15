import {flameModes} from "./heat.mjs"

const validDice=/^(?:[1-9]|[1-9]\d)d(?:4|6|8|10|12)(?:\s*[+-]\s*\d{1,2})?$/i
const main=i=>i?.flags?.["rebreya-main"]
const launchers=new Set(["ruchnitsa","ruchnoy-granatomyot"])
export const takesPayload=item=>launchers.has(item.system?.type?.baseItem) && main(item)?.sourceType==="gear"
export const isVolley=a=>["firearm-semi-automatic-fire","firearm-automatic-fire"].includes(main(a)?.automation) ||
    ["lchSemiFire00001","lchAutoFire00001"].includes(a?.id??a?._id)

export function payloadParts(item){
    const profile=main(item)?.ammunition
    if(profile?.kind!=="handCannon" || !Array.isArray(profile.damageModifiers))return []
    return profile.damageModifiers.filter(p=>validDice.test(p.formula) &&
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

const families=[["стальн","GaussBolt"],["антиматер","Antimatter"],["теплов","ThermalBattery"],["топлив","FuelTank"],
    ["ракет","Rocket"],["мушкет","Musket"],["винтов","Rifle"],["картеч","Shotgun"],["пистолет","Pistol"],
    ["батар","EnergyBattery"],["ядр","Cannonball"]]
function ammoFamily(i,values){
    if(takesPayload(i))return "payload"
    const name=String(values.ammunition??"").toLowerCase()
    const family=families.find(([stem])=>name.includes(stem))?.[1]
    return family?"rebreya"+family:i.system.ammunition?.type
}
function inventory(fighter,items){
    const byKind=new Map()
    for(const i of items){
        if(i.type!=="consumable" || i.system?.type?.value!=="ammo" || !i.system.quantity || !(i.id??i._id))continue
        const key="quantity:"+(i.id??i._id)
        const payload=payloadParts(i)
        const kind=payload.length?"payload":i.system.type.subtype
        if(!kind || main(i)?.ammunition?.kind==="special")continue
        if(!byKind.has(kind))byKind.set(kind,[])
        fighter.pools[key]??=Math.max(0,Math.floor(Number(i.system.quantity)||0))
        byKind.get(kind).push({key,...payload.length && {payload}})
    }
    return byKind
}
const prop=(i,k)=>i.system.properties?.has?.(k)??i.system.properties?.includes?.(k)
function magazine(i,stock){
    const flags=main(i),values=flags.lichWeaponPropertyValues,stored=flags.firearmAmmoState
    const reload=String(values.reload).toLowerCase()
    const capacity=Number(/(\d+)\s*$/.exec(reload)?.[1])
    if(!Number.isSafeInteger(capacity) || capacity<1 || capacity>1000)return
    const cost=Math.min(capacity,prop(i,"lchFirearmAutomatic")?6:prop(i,"lchFirearmSemiAutomatic")?3:1)
    const backup=stock.get(ammoFamily(i,values))??[]
    const change=reload.includes("смена")
    const kind=change?(reload.includes("долг")?"full":"swap"):
        reload.includes("долг")?"slow":reload.includes("безмага")?"loose":"regular"
    const id=i.id??i._id
    return {id,key:"magazine:"+id,capacity,cost,kind,backup,
        current:Math.max(0,Math.min(capacity,Math.floor(Number(stored?.current)||0))),
        jammed:!!flags.firearmJammed,misfire:Math.min(10,Math.max(0,Number(flags.firearmMisfire??values.misfire)||0)),
        bolt:!!prop(i,"lchFirearmBoltAction"),bulky:!!prop(i,"lchFirearmBulky"),sidearm:!prop(i,"two"),
        overheat:Number(values.overheat)||0,heat:0,scatter:prop(i,"lchFirearmScatter") && /^\d{1,2}d(?:4|6|8|10|12)$/i.test(values.scatterDamage)?values.scatterDamage:""}
}

export function bindMagazines(fighter,items,Action){
    let stock
    for(const i of items){
        if(i.type!=="weapon" || i.system?.equipped===false || main(i)?.sourceType!=="gear" ||
            !main(i)?.lichWeaponPropertyValues?.reload || !prop(i,"lchFirearmAmmunition"))continue
        const id=i.id??i._id
        const actions=fighter.actions.filter(a=>a.sourceId===id && (a.srd?.volley || a.tags.includes("firearm")))
        if(!actions.length)continue
        const g=magazine(i,stock??=inventory(fighter,items))
        if(!g)continue
        const index=((fighter.srd??={}).magazines??=[]).push(g)-1
        fighter.pools[g.key]=g.current
        if(takesPayload(i)){
            const {sources,rounds}=main(i).firearmAmmoState??{}
            g.payload=Array.from({length:g.current},(_,index)=>{
                const parts=payloadParts(sources?.[rounds?.[index]])
                return parts.length?parts:null
            })
            if(g.payload.some(x=>!x))fighter.warnings.push(i.name+" · есть боеприпасы без числовой формулы")
        }
        if(g.current<g.cost && !g.backup.length)fighter.warnings.push(i.name+" · нет подходящего боезапаса для атаки")
        if(main(i).gearId==="ognemyot" && g.overheat>0){
            const shot=actions.find(a=>a.type==="attack")
            if(shot){
                fighter.actions.splice(fighter.actions.indexOf(shot),1,...flameModes(shot,fighter,g,index,Action))
                continue
            }
        }
        for(const a of actions){
            a.srd={...a.srd,magazine:index}
            if(a.type==="attack")a.srd.ammunition=[{key:g.key,remaining:g.current,cost:g.cost,label:i.name}]
            a.costs=a.costs.filter(c=>!g.backup.some(x=>x.key===c.key))
            if(g.sidearm && fighter.srd.origins?.rules.sidearm && a.type==="attack" && a.actionSlot==="action"){
                const p=a.attacks[0]
                fighter.actions.push(new Action({...a,id:a.id+"-sidearm",name:a.sourceName+" · Надменный стрелок",
                    actionSlot:"bonus",attacks:[p],attackCount:1,tags:a.tags.filter(t=>t!=="extraAttack"),
                    damageFormula:p.damageFormula,damageParts:p.damageParts,srd:{...a.srd,sidearm:true}}))
            }
        }
    }
}

const bounded=(value,max)=>Number.isSafeInteger(value) && value>=0 && value<=max
const safeParts=parts=>Array.isArray(parts) && parts.length>0 && parts.length<12 &&
    parts.every(p=>typeof p?.type==="string" && p.type && validDice.test(p.formula))

export function validMagazines(fighter){
    const list=fighter.srd?.magazines
    if(list!=null){
        if(!Array.isArray(list))return false
        for(const g of list){
            if(!g || g.key!=="magazine:"+g.id || !bounded(g.capacity,1000) || !g.capacity ||
                !bounded(g.cost,g.capacity) || !g.cost || !bounded(fighter.pools?.[g.key],g.capacity) ||
                !bounded(g.current,g.capacity) || !bounded(g.misfire,10) || !bounded(g.overheat,1000) ||
                !bounded(g.heat,g.overheat) || g.scatter && !/^[1-9]\d?d(?:4|6|8|10|12)$/i.test(g.scatter))return false
            if(g.payload && (!Array.isArray(g.payload) || g.payload.length!==fighter.pools[g.key] ||
                !g.payload.every(p=>p===null || safeParts(p))))return false
            if(!Array.isArray(g.backup) || g.backup.some(row=>typeof row?.key!=="string" ||
                !row.key.startsWith("quantity:") || row.payload && !safeParts(row.payload)))return false
        }
    }
    return !Array.isArray(fighter.actions) || fighter.actions.every(a=>{
        const s=a?.srd
        if(s?.magazine==null)return !s?.stream && !s?.sidearm
        const i=s.magazine,g=list?.[i]
        if(!Number.isSafeInteger(i) || !g || g.id!==a.sourceId)return false
        if(s.sidearm && (!g.sidearm || !fighter.srd.origins?.rules?.sidearm || a.actionSlot!=="bonus"))return false
        if(a.type==="save")return !!s.volley || !!s.stream && g.overheat>0
        return a.type==="attack" && s.ammunition?.length===1 && s.ammunition[0].key===g.key && s.ammunition[0].cost===g.cost
    })
}
