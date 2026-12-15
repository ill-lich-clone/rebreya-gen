import {originRule} from "./rules.mjs"
import {proficiencyGroups} from "./grants.mjs"

const itemId=i=>i.id??i._id
function usable(i,doc){
    if(i.type!=="weapon" || i.system?.equipped===false || !(Number(i.system?.quantity??1)>0))return false
    if(i.system.proficient!=null && i.system.proficient!=="")return Number(i.system.proficient)>0
    const values=doc.system?.traits?.weaponProf?.value
    if(!values)return false
    const base=(i.system.type?.baseItem??i.system.identifier)?.replaceAll("-","")
    return proficiencyGroups({weaponProf:{value:values}},{}).weapons.includes(base)
}

export function chooseFishing({actor,pick,origin}){
    const pool=actor.items.filter(i=>usable(i,actor))
    if(pool.length)pick("fishingWeapon","Рыболов · оружие для подводного боя",pool.map(i=>({id:itemId(i),label:i.name})))
    else origin.notes.add("Рыболов · нет подходящего оружия с владением")
}

export function fishingWeapon(doc,actor,items){
    const source=originRule(actor,"fishing")
    if(!source)return
    const main=items.find(i=>itemId(i)===source.owner)?.flags?.["rebreya-main"]
    const id=(main?main.choices:doc.flags?.["rebreya-gen"]?.hero?.choices)?.fishingWeapon
    if(id && items.some(i=>itemId(i)===id && usable(i,doc)) &&
        actor.actions.some(a=>a.type==="attack" && a.sourceId===id))actor.srd.origins.fishingWeapon=id
}
