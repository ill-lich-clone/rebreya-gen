import {changePart,makeAction} from "../srd/equipment.mjs"
import {originRule} from "./rules.mjs"

const blades=new Set(["dagger","handaxe","sickle","battleaxe","glaive","greataxe","greatsword","halberd",
    "longsword","rapier","scimitar","shortsword"])
const shaft=i=>i.type==="consumable" && i.system.type?.value==="ammo" && i.system.type.subtype==="arrow"
const blade=i=>i.type==="weapon" && i.system.equipped!==false && Number(i.system.quantity??1)===1 &&
    blades.has((i.system.type?.baseItem??i.system.identifier)?.replaceAll("-",""))
const inc=s=>s?s+" + 1":"1"
const id=i=>i.id??i._id

// Only mutate the new raw draft. An imported Actor's preparation lives entirely
// on the run model. Retain the real +N enchantment and its bypass semantics.
export function chooseSharpening({actor,pick,origin}){
    const pool=actor.items.filter(i=>(i.system.quantity??1)>0 && (blade(i) || shaft(i)))
    if(!pool.length){
        origin.notes.add("Мастер кустарник · в снаряжении нет отдельного клинка или стрел")
        return
    }
    const value=pick("sharpened","Мастер кустарник · заточка на 24 часа",[
        {id:"none",label:"Без подготовки"},...pool.map(i=>({id:id(i),label:i.name+(shaft(i)?" · до 20 шт.":"")}))])
    const selected=pool.find(i=>id(i)===value)
    if(!selected)return
    const {system:s}=selected
    if(blade(selected)){
        for(const a of Object.values(s.activities??{}))if(a.type==="attack" && a.attack)a.attack.bonus=inc(a.attack.bonus)
        for(const p of [s.damage?.base,s.damage?.versatile])if(p?.number)p.bonus=inc(p.bonus)
    }
    origin.notes.add("Мастер кустарник · "+selected.name+" · +1 к атаке и урону на первые 24 часа")
}

export function applySharpening(doc,a,items,Action){
    const source=originRule(a,"improvise").owner
    const main=items.find(i=>id(i)===source)?.flags?.["rebreya-main"]
    const key=main?main.choices?.sharpened:doc.flags?.["rebreya-gen"]?.hero?.choices?.sharpened
    if(!key || key==="none")return
    const item=items.find(i=>id(i)===key)
    if(!item || !(item.system.quantity??1))return
    if(main && blade(item)){
        a.actions=a.actions.map(w=>w.type!=="attack" || w.sourceId!==key || !w.attacks?.length?w:
            makeAction(Action,w,w.attacks.map(p=>changePart(p,[],1,1))))
    }else if(shaft(item)){
        const stock="quantity:"+key
        for(const w of a.actions)if(w.srd?.ammunition?.some(q=>q.key===stock)){
            w.srd={...w.srd,preparedAmmo:true,ammunition:w.srd.ammunition.map(q=>q.key!==stock?q:
                {...q,sharpened:Math.min(20,q.remaining)})}
        }
    }
}
