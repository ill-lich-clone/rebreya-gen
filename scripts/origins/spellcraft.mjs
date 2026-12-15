import {srdRule} from "../srd/rules.mjs"
import {charged,expend,originRule,originRules} from "./rules.mjs"

// Use the school of the backing Item, not the displayed/translated name.
export function spellModifiers(hero,item,action,Action){
    const school=item.system?.school
    const dc=originRules(hero,"school-dc").reduce((sum,e)=>sum+(e.school===school?e.bonus:0),0)
    const atk=originRule(hero,"spell-attack")?.bonus||0
    const priced=!action.srd?.tattoo && (dc || atk)?new Action({...action,saveDC:action.saveDC+dc,attackBonus:action.attackBonus+atk,
        attacks:action.attacks.map(p=>({...p,attackBonus:p.attackBonus+atk}))}):action
    if(action.actionSlot!=="bonus" || !originRule(hero,"bonus-spell-limit") || action.srd?.follow || action.srd?.metamagic)return [priced]
    return [priced,new Action({...priced,actionSlot:"action",id:priced.id+"-full-action",name:priced.name+" · Действие",
        srd:{...priced.srd,fullCast:true}})]
}

// Only raise a slot if the resolver actually gains something. Either preview
// or pay here, keeping the real slot and costs in the standard resource ledger.
const scaling=new Set(["magic-missile","scorching-ray","chain-lightning","hold-person","hold-monster","blindness-deafness",
    "sleep","color-spray","aid","armor-of-agathys","false-life","invisibility","etherealness","banishment","command",
    "charm-person","charm-monster","heroism","longstrider","fog-cloud","confusion","globe-of-invulnerability","wall-of-ice",
    "arcane-hand","bestow-curse","dispel-magic","counterspell","animate-objects","mass-suggestion"])
const fixed=new Set(["regenerate","revivify","guardian-of-faith","arcane-sword","harm","finger-of-death","sunbeam",
    "sunburst","fire-storm","blade-barrier","black-tentacles","spike-growth","incendiary-cloud","heal","mass-heal"])
const tiers={
    "magic-weapon":[4,6],"elemental-weapon":[5,7],"spiritual-weapon":[4,6,8],"flame-blade":[4,6,8],
    "conjure-animals":[5,7,9],"conjure-woodland-beings":[6,8],"conjure-minor-elementals":[6,8],
    "conjure-celestial":[9],"bestow-curse":[4,5,7,9],"mass-suggestion":[7,8,9]
}
export function strongSlot(a,action,level,pay=false){
    if(level<1 || level>=9 || !action.consumesSpellSlot)return level
    const r=originRule(a,"strong-magic")
    if(!charged(a,r))return level
    const key=action.srd?.key
    if(fixed.has(key))return level
    const threshold=Object.hasOwn(tiers,key)?tiers[key]:null
    if(threshold?!threshold.includes(level+1):!action.effect?.upcastTargets &&
        !scaling.has(key) && !/^\d+d/.test(srdRule(key)?.dice??""))return level
    return !pay || expend(a,r)?level+1:level
}

export function extendMagic(a,action,spend=false){
    if(!a.srd?.origins?.rules["bonus-spell-limit"] || action.actionSlot==="bonus" && a.turnSpellCast?.bonusSpell)return false
    const r=originRule(a,"bonus-spell-limit")
    return spend?expend(a,r):charged(a,r)
}
