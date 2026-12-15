import {effect,has,mod} from "./core.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"

export const enhancements=Object.freeze({
    str:"Бычья сила",dex:"Кошачья ловкость",con:"Медвежья выносливость",
    int:"Лисья хитрость",wis:"Совиная мудрость",cha:"Орлиное великолепие"
})
export const validEnhancement=a=>a==null || typeof a==="string" && Object.hasOwn(enhancements,a)

function withinDouble({load,carryingCapacity}) {
    return Number.isFinite(load) && load>=0 && Number.isFinite(carryingCapacity) &&
        carryingCapacity>0 && load<=carryingCapacity*2
}
export function overCapacity(t) {
    return !!t.srd?.overCapacity && !(withinDouble(t.srd) && effect(t,"enhance-ability")?.ability==="str")
}

function suggested(t) {
    if (has(t,"restrained") || has(t,"grappled")) {
        const escape=t.srdEffects?.find(e=>e.escape)?.escape
        if (escape==="str") return "str"
        if (escape==="physical") return mod(t,"dex")>mod(t,"str")?"dex":"str"
        if (has(t,"grappled")) {
            const dex=t.srd?.skills?.acr?.total ?? mod(t,"dex")
            const str=t.srd?.grappleBonus ?? mod(t,"str")
            return dex>str?"dex":"str"
        }
    }
    if (t.srd?.overCapacity && withinDouble(t.srd)) return "str"
    return "con"
}

export function prioritizeEnhancement(targets,ability) {
    let best=0,index=0
    for (let i=0;i<targets.length;i++) {
        const t=targets[i],bestForTarget=suggested(t),choice=ability ?? bestForTarget
        const benefit=choice==="con" ? Math.max(0,7-t.tempHP) : choice===bestForTarget ? 10 : 0
        if (benefit>best) {best=benefit;index=i}
    }
    if (index>0) targets.unshift(...targets.splice(index,1))
}

export function enhancementChoice(action,targets) {
    return action.srd.ability ?? suggested(targets[0])
}

export function enhance(ctx,entry) {
    const {sim,state,roller,enhancement}=ctx
    entry.ability=enhancement
    if (enhancement==="con") offerTemporaryHP(entry.target,roller.roll("2d6"),entry)
    sim.log(state,entry.target.name+" — "+enhancements[enhancement])
}

export function safeFall(ctx,t,height) {
    return height<=20 && effect(t,"enhance-ability")?.ability==="dex" && t.currentHP>0 && !t.dead &&
        !has(t,"incapacitated") && !has(t,"stunned") && !has(t,"paralyzed") && !has(t,"petrified") && !has(t,"unconscious")
}
