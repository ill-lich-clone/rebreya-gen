import {originRule,originRules} from "./rules.mjs"

export function elementFloor(actor,type){
    return originRules(actor,"elemental-adept").find(r=>r.damage===type)?.min || 0
}
export function damageRules(actor,parts,isSpell){
    if(!actor?.srd?.origins)return parts
    const poison=originRule(actor,"poisoner")
    const adept=isSpell && originRule(actor,"elemental-adept")
    if(!poison && !adept)return parts
    return parts.map(p=>{
        if(poison && p.type==="poison")return {...p,ignoreResistance:true,type:actor.level>=poison.convertAt?"acid":"poison"}
        if(adept && elementFloor(actor,p.type))return {...p,ignoreResistance:true,ignoreAbsorption:true}
        return p
    })
}
