import {choice,feature} from "./fields.mjs"

const models=[
    ["defense","Улучшенная защита"],["weapon","Улучшенное оружие"],["strength","Доспех магической силы",6],
    ["returning","Возвращающееся оружие"],["repeating","Повторный выстрел"],
    ["focus","Улучшенная магическая фокусировка"],["mind","Усилитель разума",4],
    ["servant","Слуга-гомункул"],
    ["resistance","Доспех сопротивления",0,6],["radiant","Излучающее свет оружие",4,6],
    ["ring","Кольцо восстановления заклинаний",1,6],["repulsion","Отталкивающий щит",4,6],
    ["boots","Сапоги извилистого пути",0,6]
]
export const knownInvention={choices:[choice("infusion","Инфузия",models.map(([mode,label,n,after])=>
    feature(mode,label,{after,effects:[{key:"infusions",mode,...n&&{uses:n,recovery:"dawn"}}]})))]}
const attuned=["strength","repeating","focus","resistance","radiant","ring","repulsion","boots"]
const enchants=["weapon","returning","repeating","radiant"]
const protection=["defense","repulsion"]
const types={acid:"Кислота",cold:"Холод",fire:"Огонь",force:"Силовое поле",lightning:"Электричество",
    necrotic:"Некротическая энергия",poison:"Яд",psychic:"Психическая энергия",radiant:"Излучение",thunder:"Звук"}
const has=(s,k)=>s.properties?.has?.(k) || s.properties?.includes?.(k)
function suits(i,mode){
    const s=i.system,type=s?.type?.value
    const armor=i.type==="equipment" && ["heavy","light","medium"].includes(type)
    const shield=i.type==="equipment" && type==="shield"
    if(mode==="defense")return armor || shield
    if(mode==="repulsion")return shield
    if(mode==="strength" || mode==="resistance")return armor
    if(mode==="mind")return armor || s.identifier==="robes"
    if(mode==="boots")return s.identifier==="boots" || s.type?.baseItem==="boots"
    if(mode==="ring")return type==="ring" || s.identifier==="ring"
    if(mode==="servant")return ["gemstone","gem"].includes(type) &&
        s.price?.denomination==="gp" && s.price.value>=100
    if(mode==="focus")return ["rod","staff","wand"].includes(type) ||
        ["wand","staff","rod","quarterstaff"].includes(s.type?.baseItem||s.identifier)
    return enchants.includes(mode) && i.type==="weapon" && ["simpleM","martialM","simpleR","martialR"].includes(type) &&
        s.identifier!=="unarmed-strike" && (mode!=="returning" || has(s,"thr")) && (mode!=="repeating" || has(s,"amm"))
}

const flag=i=>i.flags?.["rebreya-gen"]?.infusion
// Explicit starting supplies are part of this new character only. Don't
// invent an item during import, or charge the world actor on a trial.
const supplies={
    boots:["Сапоги","clothing"],
    ring:["Кольцо","ring"],
    focus:["Волшебная палочка","wand"],
    servant:["Драгоценный камень · 100 зм","gem"]
}
export function prepareInvention(ctx,entry,feat,newId){
    const {actor,selected,origin,pick}=ctx
    const mode=entry.decisions.infusion
    const model=models.find(([id])=>id===mode)
    if(!model)return
    const [,name,charges]=model,k=entry.key+"-"
    if(charges)feat.system.uses.recovery=[charges===1?{period:"dawn",type:"recoverAll"}:
        {period:"dawn",type:"formula",formula:"1d"+charges}]
    const slots=actor.system.attributes.attunement?.max??3
    const required=attuned.includes(mode)
    const pool=actor.items.filter(i=>{
        const s=i.system
        return s && !flag(i) && !s.magicalBonus && !s.armor?.magicalBonus && !has(s,"mgc") &&
            !(i.type==="weapon" && selected.weaponKit==="level") && suits(i,mode)
    })
    const supply=supplies[mode]
    if(!pool.length && supply && pick(k+"supply",name+" · снаряжение",[
        {id:"none",label:"Только изучить"},{id:"ready",label:"Уже подготовлено · "+supply[0]}])==="ready"){
        const [label,type]=supply
        const item={_id:newId(k+"supplied",ctx.ids),name:label,type:mode==="servant"?"loot":"equipment",
            system:{identifier:mode==="focus"?"wand":mode,quantity:1,type:{value:type},properties:[],
                ...mode==="servant" && {price:{value:100,denomination:"gp"}}}}
        actor.items.push(item)
        pool.push(item)
    }
    if(!pool.length || required && actor.items.filter(i=>i.system?.attuned).length>=slots){
        origin.notes.add(name+" · изучено, нет подходящего свободного предмета или настройки")
        return
    }
    const id=pick(k+"host",name+" · предмет",[...pool.map(i=>({id:i._id,label:i.name})),{id:"none",label:"Только изучить"}])
    const item=pool.find(i=>i._id===id)
    if(!item)return
    const s=item.system,infusion={mode,owner:feat._id}
    if(mode==="resistance")infusion.element=pick(k+"element",name+" · тип урона",
        Object.entries(types).map(([id,label])=>({id,label})))
    if(required)Object.assign(s,{attunement:"required",attuned:true})
    if(mode!=="servant")s.equipped=true
    if(enchants.includes(mode))s.magicalBonus=1
    if(protection.includes(mode))s.armor.magicalBonus=1
    if(mode!=="servant")(s.properties??=[]).push("mgc")
    if(mode==="returning")s.properties.push("ret")
    if(mode==="repeating")s.properties=s.properties.filter(k=>k!=="lod")
    ;((item.flags??={})["rebreya-gen"]??={}).infusion=infusion
    item.name+=" · "+name
}

export function linkInvention(doc,hero,items,rule){
    const {mode,owner}=rule
    const item=items.find(i=>flag(i)?.owner===owner && flag(i).mode===mode && suits(i,mode))
    if(!item || mode!=="servant" && !item.system.equipped || attuned.includes(mode) && !item.system.attuned ||
        item.system.magicAvailable===false)return
    const field=hero.srd.infusion={mode,id:item.id??item._id}
    if(protection.includes(mode) && !doc._source && !doc.system?._source &&
        doc.system.attributes?.ac?.value!=null && item.system.magicAvailable==null)hero.AC++
    if(mode==="resistance"){
        const k=flag(item).element
        if(Object.hasOwn(types,k) && !hero.resistances.includes(k))hero.resistances.push(k)
    }
    if(mode==="focus"){
        for(const a of hero.actions)if(a.tags.includes("spell") && !a.srd?.device){
            a.attackBonus++
            for(const p of a.attacks)p.attackBonus++
        }
    }
    return field
}
