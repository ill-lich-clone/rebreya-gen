import {source} from "../combat/item-origin.mjs"
import {hammerGear} from "./giant-strength.mjs"

export const specialWeapons=new Map([
    ["LEC1wkaAUnWzDPDD","javelin-of-lightning"],
    ["b46t42bMruQf9v3O","mace-of-terror"],
    ["wGDDt17DpBcXPuUD","hammer-of-thunderbolts"]
])
const primary="dnd5eactivity000",secondary="dnd5eactivity100"
const idOf=a=>a.id ?? a._id

export function specialWeaponProfile(id,item,actor,activities,{dice,linkedCharge,values,saveDC}) {
    const key=specialWeapons.get(id),s=item.system
    const giant=key==="hammer-of-thunderbolts"
    const active=!!(s.equipped && s.identified!==false && s.magicAvailable!==false &&
        (giant || s.attunement!=="required" || s.attuned))
    const effect={key,active,magicBonus:Number(s.magicalBonus) || 0}
    const skip=new Set()
    function link(rowId,type,paid=false) {
        const a=activities.find(x=>idOf(x)===rowId && x.type===type)
        if (!a) return
        skip.add(rowId)
        if (!a.disabled && (paid ? !linkedCharge(a) : values(a.consumption?.targets).length || a.uses?.max)) {
            effect.mismatch=true
            return
        }
        if (active && !a.disabled) return a
    }
    const attack=activities.find(a=>idOf(a)===primary && a.type==="attack")
    if (attack && (giant ? !values(attack.consumption?.targets).length && !attack.uses?.max : linkedCharge(attack)))
        effect.linkedCharge=true
    const save=link(secondary,"save",!giant)
    if (giant) {
        const hurl=link("HUaufCvw2ISsEtbL","attack",true)
        const clap=link("raoOPd1C5wdDhOed","save")
        if (active && s.attuned) {
            let gloves=false,belt=false
            for (const i of values(actor?.items)) {
                if (i.type!=="equipment" || !i.system?.equipped || i.system.quantity===0) continue
                const role=hammerGear(source(i))
                if (role==="gloves") gloves=true
                if (role==="belt") belt=true
            }
            if (gloves && belt) {
                effect.giant=true
                effect.deathDC=saveDC(save,"con")
                effect.dc=saveDC(clap,"con")
                if (hurl && effect.dc) effect.throwId=idOf(hurl)
            }
        }
    } else if (key==="mace-of-terror") {
        effect.dc=saveDC(save,"wis")
        if (effect.dc) effect.waveId=secondary
    } else if (attack) {
        const part=attack.damage?.parts?.find(p=>!p.base && values(p.types).includes("lightning"))
        effect.impact=dice(key,part)
        effect.line=dice(key,save?.damage?.parts?.find(p=>!p.base))
        effect.dc=saveDC(save,"dex")
        if (effect.impact && effect.line && effect.dc && effect.linkedCharge) effect.throwId=secondary
    }
    return {effect,skip,primary}
}

// This 2014 activity describes the magic throw, including its template. The
// base item is still a melee javelin with its own ordinary thrown option.
export function ordinaryWeaponActivity(effect,activity) {
    if (effect.key!=="javelin-of-lightning" || activity.type!=="attack") return activity
    const a=activity.toObject?.() ?? activity
    const parts=(a.damage?.parts ?? []).filter(p=>p.base || !Array.from(p.types ?? []).includes("lightning"))
    return {...a,_id:idOf(activity),attack:{...a.attack,type:{value:"melee",classification:"weapon"}},
        damage:{...a.damage,parts},target:{affects:{type:"creature",count:"1"}},range:{value:5,units:"ft",override:true}}
}

export function normalizeWeapon(action,effect) {
    if (!["mace-of-terror","hammer-of-thunderbolts","javelin-of-lightning"].includes(effect.key)) return
    action.range=action.reach=5
    action.isAoE=false
    action.targetCount=1
    action.tags=action.tags.filter(tag=>tag!=="aoe")
    if (effect.key==="javelin-of-lightning")
        action.srd={...action.srd,throwRange:{normal:30,limit:120}}
}
