import {canSee,effect,martialArtsDie,mod,nearby} from "./core.mjs"
import {refreshMovement} from "./movement-effects.mjs"

const key="alter-self"
export const alterations=Object.freeze({
    slashing:"Естественное оружие · рубящий урон",
    piercing:"Естественное оружие · колющий урон",
    bludgeoning:"Естественное оружие · дробящий урон",
    aquatic:"Адаптация к воде",
    appearance:"Изменение внешности"
})
export const validAlteration=mode=>mode==null || typeof mode==="string" && Object.hasOwn(alterations,mode)

function desired({state,actor,action},entry) {
    const mode=action.srd.alterMode
    if (mode) return mode
    if (actor.srdWhelm || state.world?.waterAt?.(actor)) return "aquatic"
    return entry?.weaponType ?? "slashing"
}

export function allowAlteration(ctx) {
    const {action,actor}=ctx
    if (!validAlteration(action.srd.alterMode)) return false
    if (!action.srd.follow) return true
    const entry=effect(actor,key)
    return entry?.follow===action && actor.actions.includes(action) &&
        actor.concentration?.id===entry.concentrationId &&
        (entry.mode!==desired(ctx,entry) || action.srd.alterMode==="appearance")
}

export function alterationScore(ctx) {
    const {actor,action,state}=ctx
    if (action.srd.alterMode==="appearance") return 0
    if (!action.srd.follow) return desired(ctx)==="aquatic" ? 20 : 5
    const e=effect(actor,key)
    if (desired(ctx,e)==="aquatic") return 40
    // Do not leave water adaptation merely because the character briefly
    // stepped on a bank. A switch back is useful with a nearby opponent.
    return state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
        !t.dead && t.currentHP>0 && !t.hidden && nearby(ctx,actor,t,actor.speed+5) && canSee(ctx,actor,t)) ? 9 : 0
}

export function naturalStrike(actor,type) {
    const martial=actor.srd?.martialArts
    const ability=martial && mod(actor,"dex")>mod(actor,"str")?"dex":"str"
    const bonus=mod(actor,ability)+1
    const sides=martial?Math.max(6,martialArtsDie(actor)):6
    const formula="1d"+sides+(bonus<0?"":"+")+bonus
    return {type:"attack",range:5,attackBonus:actor.proficiencyBonus+bonus,
        damageFormula:formula,damageType:type,damageParts:[{type,formula}],
        tags:["melee","weaponAttack","unarmed","magicWeapon","naturalWeapon",ability]}
}

export function alter(ctx,entry) {
    const {actor,action,sim,state}=ctx
    if (!entry.follow) {
        entry.follow=new action.constructor({
            id:entry.id+"-change",name:"Смена обличья · Сменить вариант",actionSlot:"action",type:"srd",
            tags:["repeat",key],srd:{key,follow:true,link:entry.id}
        })
        actor.actions.push(entry.follow)
    }
    if (entry.natural) {
        actor.actions=actor.actions.filter(a=>a!==entry.natural)
        delete entry.natural
    }
    entry.mode=desired(ctx,entry)
    entry.aquatic=entry.mode==="aquatic"
    if (entry.aquatic) delete actor.srdBreath
    else if (entry.mode!=="appearance") {
        entry.weaponType=entry.mode
        const count=actor.srd?.unarmedAttacks ?? actor.actions.find(a=>a.type==="attack" && a.tags.includes("extraAttack"))?.attackCount ?? 1
        const strike=naturalStrike(actor,entry.mode)
        if (count>1) strike.tags.push("extraAttack")
        entry.natural=new action.constructor({...strike,attackCount:count,srd:{alterWeapon:entry.id},id:entry.action.id+"-natural",
            name:"Смена обличья · Естественное оружие"})
        actor.actions.push(entry.natural)
    }
    refreshMovement(actor)
    sim.log(state,actor.name+" — "+alterations[entry.mode])
}
