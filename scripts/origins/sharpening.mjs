import {changePart,makeAction} from "../srd/equipment.mjs"
import {originRule} from "./rules.mjs"

const blades=new Set(["dagger","handaxe","sickle","battleaxe","glaive","greataxe","greatsword","halberd",
    "longsword","rapier","scimitar","shortsword"])
const shaft=i=>i.type==="consumable" && i.system.type?.value==="ammo" && i.system.type.subtype==="arrow"
const blade=i=>i.type==="weapon" && i.system.equipped!==false && Number(i.system.quantity??1)===1 &&
    blades.has((i.system.type?.baseItem??i.system.identifier)?.replaceAll("-",""))
const inc=s=>s?s+" + 1":"1"
const id=i=>i.id??i._id

const melee=i=>i.type==="weapon" && i.system.equipped!==false && Number(i.system.quantity??1)===1 &&
    ["simpleM","martialM"].includes(i.system.type?.value)
const ammo=i=>i.type==="consumable" && i.system.type?.value==="ammo"
const keys={
    improvise:{choice:"sharpened",label:"Мастер кустарник",duration:"на 24 часа",weapon:blade,stock:shaft,attack:1},
    "artisan-edge":{choice:"artisanEdge",label:"Начинающий ремесленник",duration:"до долгого отдыха",weapon:melee,stock:ammo,attack:0}
}

// Only mutate the new raw draft. An imported Actor's preparation lives entirely
// on the run model. Retain the real +N enchantment and its bypass semantics.
export function chooseSharpening({actor,pick,origin},rule){
    const {choice,label,duration,weapon,stock,attack}=keys[rule]
    const pool=actor.items.filter(i=>(i.system.quantity??1)>0 && (weapon(i) || stock(i)))
    if(!pool.length){
        origin.notes.add(label+" · нет подходящего оружия или боеприпасов")
        return
    }
    const value=pick(choice,label+" · заточка "+duration,[
        {id:"none",label:"Без подготовки"},...pool.map(i=>({id:id(i),label:i.name+(stock(i)?" · до 20 шт.":"")}))])
    const selected=pool.find(i=>id(i)===value)
    if(!selected)return
    const {system:s}=selected
    if(weapon(selected)){
        if(attack)for(const a of Object.values(s.activities??{}))if(a.type==="attack" && a.attack)a.attack.bonus=inc(a.attack.bonus)
        for(const p of [s.damage?.base,s.damage?.versatile])if(p?.number)p.bonus=inc(p.bonus)
    }
    origin.notes.add(label+" · "+selected.name+" · +1 к "+(attack?"атаке и ":"")+"урону "+duration)
}

export function applySharpening(doc,a,items,Action,rule){
    const {choice,stock,weapon,attack}=keys[rule]
    const source=originRule(a,rule).owner
    const main=items.find(i=>id(i)===source)?.flags?.["rebreya-main"]
    const key=main?main.choices?.[choice]:doc.flags?.["rebreya-gen"]?.hero?.choices?.[choice]
    if(!key || key==="none")return
    const item=items.find(i=>id(i)===key)
    if(!item || !(item.system.quantity??1))return
    if(main && weapon(item)){
        a.actions=a.actions.map(w=>w.type!=="attack" || w.sourceId!==key || !w.attacks?.length?w:
            makeAction(Action,w,w.attacks.map(p=>changePart(p,[],attack,1))))
    }else if(stock(item)){
        const keyPool="quantity:"+key
        for(const w of a.actions)if(w.srd?.ammunition?.some(q=>q.key===keyPool)){
            w.srd={...w.srd,preparedAmmo:true,ammunition:w.srd.ammunition.map(q=>q.key!==keyPool?q:
                {...q,[choice]:Math.min(20,q.remaining)})}
        }
    }
}
