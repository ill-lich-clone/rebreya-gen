import {naturalStrike} from "./alter-self.mjs"
import { waterAttack } from "../scene/water.mjs"
import { freeHand } from "./objects.mjs"
import { canSee, applyCondition, attach, effect, has, isWeapon, knows, level, martialArtsDie, mod,
    push, save, usePool, takeReaction } from "./core.mjs"
import { blockReactions } from "./compulsion.mjs"

// Only replace the base die of an ordinary weapon. In particular, a custom
// formula, a larger versatile die and an additional damage part survive import.
export function monkWeaponPart(actor,item,part,tags) {
    if (!knows(actor,"martial-arts")) return part
    const unarmed = tags.includes("unarmed")
    if (!unarmed && !tags.includes("monkWeapon")) return part
    const base = item.system.damage?.base
    const stockStrike = item._stats?.compendiumSource?.endsWith(".eGxoNmSMWKNzChCO")
        && base?.custom?.formula === "1@scale.monk.die + @mod"
    if (!stockStrike && (base?.custom?.enabled || base?.number !== 1)) return part
    const usable = actor.srd.martialArts
    if (!usable && !stockStrike) return part
    const str=mod(actor,"str"), dex=mod(actor,"dex")
    const ability=usable ? Math.max(str,dex) : str
    const previous=part.tags.includes("dex") ? dex : str
    const die=martialArtsDie(actor)
    const first=part.damageParts[0]
    if (!first) return part
    let formula=first.formula
    if (!usable) formula=String(Math.max(0,1+str))
    else if (stockStrike || die>base.denomination) {
        formula=formula.replace(/^1d(\d+)\b/, (text, size) => Number(size)<die ? "1d"+die : text)
    }
    if (usable && ability!==previous) formula="("+formula+") + "+(ability-previous)
    const abilityTag=usable && dex>str ? "dex" : "str"
    return { ...part, attackBonus:part.attackBonus+ability-previous,
        tags:part.tags.map(t=>["dex","str"].includes(t) ? abilityTag : t),
        damageParts:[{ ...first,formula }, ...part.damageParts.slice(1)] }
}

export function recordAttack(actor,state,action,part) {
    if (!isWeapon(action) && !isWeapon(part) || part?.opportunity || action.tags?.includes("spell") ||
        action.actionSlot && action.actionSlot!=="action" || state.turn?.actor && state.turn.actor!==actor) return
    actor.srdAttackTurn=state.srdTurn ?? 0
    if (!actor.srd?.martialArts) return
    const tags=action.tags ?? []
    if (tags.includes("nonMonkWeapon")) return
    if (tags.includes("monkWeapon") || tags.includes("unarmed") ||
        !action.sourceId && tags.includes("melee") && !tags.includes("twoHanded")) actor.srdMartialTurn=actor.srdAttackTurn
}

export function monkAttack(ctx) {
    const {actor,action,key}=ctx
    const e=effect(actor,"alter-self")
    if (e?.natural && actor.actions.includes(e.natural)) {
        const strike=naturalStrike(actor,e.mode)
        strike.tags.push(key)
        return {...action,...strike}
    }
    const martial=actor.srd?.martialArts
    const str=mod(actor,"str"), dex=mod(actor,"dex")
    const ability=martial ? Math.max(dex,str) : str
    const tags=["melee","weaponAttack","unarmed",key, martial && dex>str ? "dex" : "str"]
    if (knows(actor,"empowered-strikes")) tags.push("magicWeapon")
    const formula=martial ? "1d"+martialArtsDie(actor)+" + "+ability : String(Math.max(0,1+str))
    return {...action,type:"attack",attackBonus:actor.proficiencyBonus+ability,damageType:"bludgeoning",
        damageFormula:formula,damageParts:[{type:"bludgeoning",formula}],tags}
}

export function openHand(ctx,target,action) {
    const {actor}=ctx
    const dc=8+actor.proficiencyBonus+mod(actor,"wis")
    const next={...ctx,action}
    if (actor.currentHP*4<=actor.maxHP && !has(target,"prone")) {
        if (!save(next,target,"str",dc)) push(next,target,15)
    } else if (!has(target,"prone") && !target.conditionImmunities.includes("prone") && !has(target,"stunned")) {
        if (!save(next,target,"dex",dc,{knockProne:true})) applyCondition(next,target,"prone")
    } else if (!effect(target,"open-hand-technique") || effect(target,"open-hand-technique").createdTurn!==ctx.state.srdTurn) {
        blockReactions(attach(next,target,{key:"open-hand-technique",remaining:1,expireEnd:true}))
    }
}

function returnTarget(ctx,monk,attack) {
    const {actor,sim,state}=ctx
    const wet=waterAttack(monk,attack)?.ranged
    const valid=t=>t.team!==monk.team && t.team!=="neutral" && !t.dead && t.currentHP>0 &&
        sim.canTarget(state,monk,t,attack) && (!wet || sim.distance(state,monk,t)<=20.001) && canSee(ctx,monk,t)
    if (valid(actor)) return actor
    let best,range=Infinity
    for (const t of state.combatants) {
        if (t===actor || t===monk || !valid(t)) continue
        const d=sim.distance(state,monk,t)
        if (d<range) {best=t; range=d}
    }
    return best
}

// The attack belongs to the monk. Only the projectile's base die and physical
// damage type survive the transfer, never the shooter's bonuses or riders.
export function deflect(ctx,monk,action,value) {
    const {sim,state,roller,roundStats}=ctx
    takeReaction(monk)
    const dex=mod(monk,"dex")
    const n=!monk.srd?.classes?.monk && monk.srd?.origins?.rules["deflect-missiles"]?1:level(monk,"monk")
    const left=Math.max(0,value-Math.max(0,roller.die(10)+dex+n))
    const pool=monk.srd.poolKeys?.["monks-focus"]
    if (left || !freeHand(monk) || !action.tags.includes("projectile") || action.tags.includes("oversized") ||
        action.tags.includes("siegeProjectile") || !(monk.pools?.[pool]>0)) return left
    const arts=monk.srd.martialArts
    const ability=arts ? Math.max(dex,mod(monk,"str")) : mod(monk,"str")
    const base=action.damageParts?.find(p=>p.type==="piercing" || p.type==="slashing" || p.type==="bludgeoning")
    const die=Number(/^\s*\(?\s*1d(4|6|8|10|12)\b/i.exec(base?.formula ?? action.damageFormula)?.[1]) || 4
    const formula="1d"+(arts ? Math.max(martialArtsDie(monk),die) : die)+" + "+ability
    const type=base?.type ?? (/^(piercing|slashing|bludgeoning)$/.test(action.damageType) ? action.damageType : "piercing")
    const attack={id:"deflect-attacks",name:"Отражение снарядов",actionSlot:"reaction",type:"attack",
        tags:["weaponAttack","ranged","projectile","returnedMissile","monkWeapon"],
        range:60,srd:{normalRange:20},attackBonus:monk.proficiencyBonus+ability,damageType:type,damageFormula:formula,
        damageParts:[{type,formula}]}
    if (action.tags.includes("thrown") && action.tags.includes("aquaticRanged")) attack.tags.push("thrown","aquaticRanged")
    const target=returnTarget(ctx,monk,attack)
    if (!target || !usePool(monk,pool)) return left
    sim.log(state,monk.name+" — Отражение снарядов, потрачена 1 единица ци")
    const aim=ctx.landedProjectile ? {landedProjectile:ctx.landedProjectile} : null
    sim.resolveAttackDamage(state,monk,target,attack,roller,roundStats,attack,null,aim)
    return left
}
