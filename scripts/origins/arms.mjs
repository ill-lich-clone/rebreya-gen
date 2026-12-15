import {makeAction} from "../srd/equipment.mjs"
import {originRule,originRules} from "./rules.mjs"
import {groups} from "./grants.mjs"

const polearms=new Set(groups.polearm.split(" "))
const dice=[4,6,8,10,12]
const shift=(s,n)=>dice[Math.min(4,Math.max(0,dice.indexOf(s)+n))]??s
export const baseOf=i=>(i.system?.type?.baseItem||i.system?.identifier||"").toLowerCase().replace(/[-_]/g,"")
export const property=(i,p)=>i?.system?.properties?.has?.(p) ?? i?.system?.properties?.includes?.(p) ?? !!i?.system?.properties?.[p]
function changeDie(part,steps=0,butt=false){
    const first=part.damageParts[0]
    if(!first)return part
    const changed=first.formula.replace(/(\d*)d(4|6|8|10|12)\b/i,(_,n,d)=>butt?"1d4":(n||"1")+"d"+shift(+d,steps))
    const type=butt?"bludgeoning":first.type
    const damageParts=[{...first,formula:changed,type},...part.damageParts.slice(1)]
    return {...part,damageParts,damageFormula:damageParts.map(p=>p.formula).join(" + "),damageType:type}
}
function buttAction(Action,a,bonus){
    const filter=tags=>tags.filter(t=>t!=="extraAttack")
    const first=changeDie(a.attacks[0],0,true)
    const hits=bonus?[first]:a.attacks.map(p=>changeDie(p,0,true))
    return makeAction(Action,a,bonus?[{...first,tags:filter(first.tags)}]:hits,{
        id:a.id+(bonus?"-haft-bonus":"-haft"),actionSlot:bonus?"bonus":"action",
        name:a.name+(bonus?" · Древко (бонус)":" · Древко"),damageType:"bludgeoning",
        tags:bonus?filter(a.tags):a.tags,srd:{...a.srd,haft:true,haftBonus:bonus}})
}
export function armaments(hero,items,Action){
    const pole=originRules(hero,"polearm-master")
    const versatile=originRule(hero,"versatile") || originRule(hero,"universal-shield")
    if(!pole.length && !versatile)return
    const inventory=new Map(items.filter(i=>i.type==="weapon" && i.system?.equipped!==false).map(i=>[i.id??i._id,i]))
    const extended=pole.some(r=>r.mode==="reach"),butt=pole.some(r=>r.mode==="butt")
    const extra=[]
    hero.actions=hero.actions.map(a=>{
        if(a.type!=="attack" || !a.attacks.length || !a.tags.includes("mwak") || !a.tags.includes("weaponAttack"))return a
        const item=inventory.get(a.sourceId)
        if(!item)return a
        const shaft=pole.length && polearms.has(baseOf(item))
        const longer=shaft && extended && !property(item,"rch")
        const both=versatile && property(item,"ver") && !a.tags.includes("twoHanded")
        if(!shaft && !both)return a
        const steps=Number(!!both)+Number(!!longer)
        const parts=a.attacks.map(p=>{
            const hit=steps?changeDie(p,steps):p
            return longer?{...hit,reach:(hit.reach||5)+5}:hit
        })
        const updated=makeAction(Action,a,parts,{reach:parts[0].reach,...shaft && {srd:{...a.srd,polearm:true,poleReach:longer?5:0}}})
        if(butt && shaft && a.actionSlot==="action")extra.push(buttAction(Action,updated,false),buttAction(Action,updated,true))
        return updated
    })
    hero.actions.push(...extra)
}
