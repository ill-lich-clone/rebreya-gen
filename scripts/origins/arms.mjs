import {makeAction,changePart} from "../srd/equipment.mjs"
import {originRule,originRules} from "./rules.mjs"
import {groups} from "./grants.mjs"

const weapons=new Map()
for(const [group,list] of Object.entries(groups)){
    for(const id of list.split(" "))weapons.set(id.replace(/[-_]/g,""),group)
}
const techniques={sword:"blade-master",hammer:"hammer-master",chain:"chain-master",axe:"axe-master",polearm:"polearm-master",
    rogue:"rogue-weapon",brute:"brute-weapon"}
export const style=(hero,group,mode)=>originRules(hero,techniques[group]).some(r=>r.mode===mode)
const fencingTags=(tags,dex)=>[...tags.map(t=>dex && t==="str"?"dex":t),"finesse"]
function finesse(hero,a){
    const delta=hero.abilityMods.dex-hero.abilityMods.str
    const dex=a.tags.includes("str") && delta>0
    const hit=dex?changePart(a,[],a.tags.includes("fixedAttack")?0:delta,a.tags.includes("fixedDamage")?0:delta):a
    return {...hit,tags:fencingTags(hit.tags,dex)}
}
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
    if(!versatile && !Object.values(techniques).some(k=>originRule(hero,k)))return
    const override=originRule(hero,"versatile-group")?.group
    if(style(hero,"sword","step"))hero.initiativeBonus+=Math.max(0,hero.abilityMods.dex)
    const inventory=new Map(items.filter(i=>i.type==="weapon" && i.system?.equipped!==false).map(i=>[i.id??i._id,i]))
    const extended=pole.some(r=>r.mode==="reach"),butt=pole.some(r=>r.mode==="butt")
    const extra=[]
    hero.actions=hero.actions.map(a=>{
        if(a.type!=="attack" || !a.attacks.length || !a.tags.includes("weaponAttack"))return a
        const item=inventory.get(a.sourceId)
        if(!item)return a
        const melee=a.tags.includes("mwak") && !a.tags.includes("ranged")
        const ver=property(item,"ver")
        const group=ver && override || weapons.get(baseOf(item))
        const mastery=group && originRule(hero,techniques[group]) && group
        const shaft=melee && mastery==="polearm"
        const longer=shaft && extended && !property(item,"rch")
        const chain=melee && mastery==="chain" && style(hero,"chain","reach") && !property(item,"rch")
        const one=melee && !a.tags.includes("twoHanded")
        const both=one && versatile && ver
        if(!mastery && !both)return a
        const fencing=one && mastery==="sword" && !a.tags.includes("finesse") && style(hero,"sword","finesse")
        const steps=Number(!!both)+Number(!!longer)
        const parts=a.attacks.map(p=>{
            const initial=fencing?finesse(hero,p):p
            const hit=steps?changeDie(initial,steps):initial
            return longer || chain?{...hit,reach:(hit.reach||5)+5}:hit
        })
        const updated=makeAction(Action,a,parts,{reach:parts[0].reach,
            ...fencing && {tags:fencingTags(a.tags,parts[0].tags.includes("dex"))},
            ...mastery && {srd:{...a.srd,mastery,
                ...mastery==="axe" && baseOf(item)==="handaxe" && a.srd?.thrownPool && style(hero,"axe","return") && {boomerang:true},
                ...shaft && {polearm:true,poleReach:longer?5:0}}}})
        if(butt && shaft && a.actionSlot==="action")extra.push(buttAction(Action,updated,false),buttAction(Action,updated,true))
        return updated
    })
    hero.actions.push(...extra)
}
