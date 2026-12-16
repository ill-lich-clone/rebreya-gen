import {temporaryArmor} from "./armor.mjs"
import {wardsFor} from "./protective-items.mjs"
import {getSaveBonus} from "../combat/actor-stats.mjs"
import {share} from "../origins/rounding.mjs"
import {master,readOpponent} from "../combat/master-tactics.mjs"
import {coverBetween} from "../scene/interposition.mjs"
import {getTacticalIntelligenceScale,resourceConcern} from "../combat/tactics.mjs"
import {suppressionValue} from "./monster-traits.mjs"
import {d20Chance} from "../combat/roll-chance.mjs"
import {isRangedSpellAttack,saveParts,strikeFormula,hitCount} from "./spell-damage.mjs"
import {saveMultiplier} from "./save-choice.mjs"
import {spellSaveDisadvantage} from "./structures.mjs"
import { adjustDamageForTraits, immuneToDamage } from "../combat/damage-traits.mjs"
import { formulaValue } from "../combat/formula.mjs"
import { canSee, effect, healableHP, knows, maxed } from "./core.mjs"
import { availableCure, healingPlan, priceLayOnHands } from "./restoration.mjs"

// Compare useful damage or healing. Slots become scarcer towards the top
// of the progression. A free follow-up never pays for the original spell.
export function resourceWeight(action,slot,ctx) {
    let cost=0
    if (action.consumesSpellSlot) cost=slot*(slot>5?.04:.03)
    else if (action.tags.includes("magicItem") && action.costs.length) cost=Math.min(.25,.02*action.costs[0].cost)
    if (!cost) return 1
    // Offensive choices can trade a small immediate gain for a slot on a later turn.
    const weight=ctx ? resourceConcern(ctx.state.options,ctx.actor) : 1
    return 1/(1+weight*cost)
}

// Preserve the low-HP tie break. Direct spell attacks can instead threaten
// a visible concentration spell, provided a hit could actually hurt.
export function prioritizeSpellAttacks(ctx,targets,rule,key) {
    const skill=getTacticalIntelligenceScale(ctx.state.options,ctx.actor)
    const rank=new Map()
    for (const t of targets) {
        const immune=ctx.state.options.useResistances!==false && immuneToDamage(t,rule.damage,true)
        const focus=skill && !immune && t.concentration && canSee(ctx,ctx.actor,t)
        const benefit=immune && suppressionValue(t,rule.damage,0,key)
        rank.set(t,immune && !benefit ? Infinity : (t.currentHP+t.tempHP)/(1+(focus ? .5*skill : 0)))
    }
    targets.sort((a,b)=>rank.get(a)-rank.get(b) || a.currentHP-b.currentHP)
}

export function healingValue(ctx,targets,rescueOnly) {
    const {key,actor,rule,slot,action}=ctx
    const lay=key==="lay-on-hands" ? priceLayOnHands(ctx,targets) : null
    const plan=lay ? {pool:lay.cures?0:lay.cost,bonus:0} : healingPlan(ctx)
    let pool=plan.pool, benefit=0, aided=0
    const average=pool===Infinity ? formulaValue(plan.expression) : 0
    for (const t of targets) {
        if (lay && t!==targets[0]) break
        const cap=plan.preserve ? share(actor,t.maxHP) : t.maxHP
        const missing=Math.min(healableHP(t),cap-t.currentHP)
        const amount=Math.min(missing,pool,pool!==Infinity ? Infinity :
            effect(t,"beacon-of-hope") || (plan.spellHeal && knows(actor,"supreme-healing")) ?
                formulaValue(maxed(plan.expression)) : average)
        const gain=amount>0 ? Math.min(missing,amount+plan.bonus) : 0
        if (gain>0) {
            aided++
            pool-=amount
            if (t.currentHP===0) benefit+=150
            else if (!rescueOnly) benefit+=gain*(t.currentHP<=t.maxHP/4?1.25:t.currentHP>t.maxHP/2?.55:1)
        }
        if (!rescueOnly && ["lay-on-hands","heal","mass-heal"].includes(key) && availableCure(ctx,t,key))
            benefit+=rule.score
    }
    if (action.consumesSpellSlot && action.actionSlot==="bonus" &&
        targets[0].currentHP>targets[0].maxHP/2 && benefit<4) return 0
    if (aided===1 && ["mass-heal","mass-healing-word","mass-cure-wounds"].includes(key)) benefit*=.65
    return benefit*resourceWeight(action,slot)
}
const remaining=t=>t.currentHP+t.tempHP
function adjusted(ctx,target,amount,type=ctx.rule.damage) {
    if (ctx.state.options.useResistances===false) return amount
    return adjustDamageForTraits(amount,type,target,true)
}
export function missileValue(ctx,target) {
    if (temporaryArmor(target)>=5 || wardsFor(target)?.brooch) return 0
    if (master(ctx.state,ctx.actor) && readOpponent(ctx,target).shield) return 0
    const n=hitCount(ctx),hp=remaining(target)
    const weight=resourceWeight(ctx.action,ctx.slot,ctx)
    if (n*adjusted(ctx,target,2)>=hp) return (hp+12)*weight
    const base=Math.min(hp,n*adjusted(ctx,target,3.5))
    const skill=getTacticalIntelligenceScale(ctx.state.options,ctx.actor)
    if (!skill || ctx.key!=="magic-missile" || n*adjusted(ctx,target,5)<hp) return base*weight
    const {actor,action}=ctx
    const wizard=action.srd?.wizardSpell && !action.srd.device && !action.tags.includes("magicItem")
    if (wizard && (knows(actor,"empowered-evocation") || knows(actor,"overchannel")) ||
        action.srd?.metamagic==="empowered-spell" || ctx.castDamage) return base*weight
    // The resolver rolls 1d4+1 once and applies defenses separately per dart.
    // Interpolate from the basic estimate to the four possible outcomes.
    let sum=0
    for (let value=2;value<=5;value++) {
        const damage=n*adjusted(ctx,target,value)
        sum+=Math.min(hp,damage)+(damage>=hp ? 12 : 0)
    }
    return (base+skill*(sum/4-base))*weight
}
// A prepared action normally keeps its formula for the whole battle. Keep
// no actor or target references here. Re-evaluate defenses for every choice.
const estimates=new WeakMap()
function estimate(ctx) {
    const {action,actor,key,rule,up}=ctx
    const prev=estimates.get(action)
    const modifier=action.srd.castMod ?? actor.srd.mod
    const blast=key==="eldritch-blast" && knows(actor,"agonizing-blast") ? actor.abilityMods.cha : 0
    if (prev && prev.rule===rule && prev.up===up && prev.level===actor.level && prev.modifier===modifier &&
        prev.blast===blast && prev.slowed===actor.srdSlowed && prev.meta===action.srd.metamagic) return prev.value
    const value=computeEstimate(ctx)
    estimates.set(action,{rule,up,level:actor.level,modifier,blast,slowed:actor.srdSlowed,meta:action.srd.metamagic,value})
    return value
}
function computeEstimate(ctx) {
    const extra=ctx.action.srd.metamagic==="empowered-spell" ? 1 : 0
    if (ctx.rule.family==="attack") return {
        amount:formulaValue(strikeFormula(ctx))+extra, hits:ctx.actor.srdSlowed ? 1 : hitCount(ctx)
    }
    return saveParts(ctx).map(({type,formula},i)=>({type,formula,amount:formulaValue(formula)+(i?0:extra)}))
}

function chanceToSave(ctx,target,disadvantage) {
    const {rule,action,actor,state,sim,key,castSaves}=ctx
    if (castSaves?.sculpt?.has(target.id) || castSaves?.careful?.has(target.id)) return 1
    const ability=rule.ability
    const mode=sim.saveRollMode(target,ability,state,{action,disadvantage:disadvantage || castSaves?.heightened===target.id})
    if (mode.autoFail) return 0
    const bonus=getSaveBonus(target,ability)
    const origin=ctx.areaCenter ? {position:ctx.areaCenter} : actor
    const cover=ability==="dex" && key!=="sacred-flame" && key!=="fireball" && key!=="meteor-swarm" ?
        coverBetween(state,origin,target) : 0
    return d20Chance(action.saveDC-bonus-cover,mode)
}

// Only read the combat state. Comparing two actions must never roll dice,
// expend a reaction, or consume a temporary benefit belonging to a later save.
export function damageValue(ctx,target,ranking=false) {
    const plan=ctx.damageEstimate ??= estimate(ctx)
    const {actor,rule,action,key,sim,state}=ctx
    const hp=remaining(target)
    if (rule.family==="attack") {
        if (target===actor && key==="produce-flame") return rule.score
        const perHit=adjusted(ctx,target,plan.amount)
        const suppression=suppressionValue(target,rule.damage,perHit,key)
        if (!perHit && !suppression) return 0
        const shield=master(state,actor) ? Math.max(0,readOpponent(ctx,target).shield-temporaryArmor(target)) : 0
        const chance=sim.estimatedAttackChance(state,actor,target,action,isRangedSpellAttack(ctx),ctx.pressure,ctx.decision,shield)
        const miss=key==="acid-arrow" ? perHit*.5 : 0
        const value=Math.min(hp,plan.hits*(chance*Math.min(hp,perHit)+(1-chance)*Math.min(hp,miss)))
        return value+(miss>=1 ? 1 : chance)*suppression
    }
    const disadvantage=spellSaveDisadvantage(key,target)
    let value=0
    for (const part of plan) {
        const amount=key==="blight" && disadvantage ? formulaValue(maxed(part.formula)) : part.amount
        value+=adjusted(ctx,target,amount,part.type)
    }
    if (!value || key==="befuddlement") return Math.min(hp,value)
    const natural=chanceToSave(ctx,target,disadvantage)
    const legendary=master(state,actor) && targetedRule(rule) && readOpponent(ctx,target).legendary
    const p=legendary ? 1 : natural
    const half=action.spellLevel && key!=="disintegrate"
    const failed=half ? saveMultiplier(ctx,target,false,rule.ability) : 1
    const saved=half ? saveMultiplier(ctx,target,true,rule.ability) : !action.spellLevel && knows(actor,"potent-cantrip") ? .5 : 0
    const cap=key==="harm" ? Math.max(0,hp-1) : hp
    // A spent resistance has value even if the spell deals zero damage.
    // Keep this independent of slot level and never rank it as a kill
    // against a target with few hit points.
    const pressure=legendary && failed>saved ? (1-natural)*(ranking ? .1 : 8) : 0
    return pressure+(1-p)*Math.min(cap,value*failed)+p*Math.min(cap,value*saved) +
        (saved*value>=1 ? 1 : 1-p)*suppressionValue(target,rule.damage,value*failed)
}

export function handValue(ctx,rule) {
    const {actor,action,sim,state,handPlan}=ctx
    if (!handPlan) return 0
    const {mode,target,object,route}=handPlan
    const entry=action.srd.follow && effect(actor,"arcane-hand")
    const slot=entry ? entry.level : sim.effectiveSlot(actor,action) ?? action.spellLevel
    const up=Math.max(0,slot-5), weight=resourceWeight(action,slot)
    if (mode==="guard") return entry?.guard===target && entry.screen ? 0 : rule.score*weight
    if (!route.arrived) return entry && route.spent>0 ? 5 : 0
    if (mode==="push") return weight*(target.srdHold?.target.team===actor.team ? 20 : 8)
    if (mode==="grasp") {
        if (entry?.grip?.target!==target) return weight*rule.score
        const amount=7*(1+up)+(action.srd.castMod ?? actor.srd?.mod ?? 0)
        return adjusted({...ctx,rule},target,amount,"bludgeoning")
    }
    const preview={...ctx,key:"arcane-hand",rule,preview:true,slot,up}
    if (object) {
        const bonus=action.attackBonus ?? 0
        const cover=state.world?.cover({...handPlan.hand,position:route.position},object) ?? 0
        if (!Number.isFinite(cover)) return 0
        return Math.min(object.hp,formulaValue(strikeFormula(preview)))*d20Chance(object.AC+cover-bonus,{},true)*weight
    }
    const hit=damageValue(preview,target)
    // An ongoing hand can use its next bonus without paying for a second cast.
    return weight*Math.min(remaining(target),hit*(entry ? 1 : 2))
}

// Weigh the actual target before selecting the spell. No area, healing,
// special HP threshold or follow-up placement is reordered here.
export function targetedRule(rule) {
    return !rule.ally && !rule.size && !rule.areaSave && !rule.delayedArea &&
        (rule.family==="missiles" || rule.family==="condition" && rule.ability && !rule.deferredSave ||
        (rule.family==="attack" || rule.family==="save") && rule.damage)
}

export function controlValue(ctx,target) {
    const info=readOpponent(ctx,target)
    const odds=1-chanceToSave(ctx,target,ctx.action.srd?.metamagic==="heightened-spell")
    // A forced legendary save still burns a resource, but usually leaves
    // the creature free to act this turn.
    return odds*(info.legendary ? .2 : 1)*(1+info.threat+(target.concentration ? .5 : 0))
}

export function rankSpellTargets(ctx,targets,key,rule) {
    const {actor,action,sim}=ctx
    const slot=ctx.slot ?? sim.effectiveSlot(actor,action) ?? action.spellLevel
    const preview={...ctx,rule,key,slot,preview:true,up:Math.max(0,slot-(action.srd.baseLevel??action.spellLevel))}
    const scores=new Map()
    for (const target of targets) {
        if (rule.family==="condition") {
            scores.set(target,controlValue(preview,target))
            continue
        }
        const value=rule.family==="missiles" ? missileValue(preview,target) : damageValue(preview,target,true)
        const hp=Math.max(1,remaining(target))
        const info=readOpponent(preview,target)
        const focus=target.concentration ? 1.5 : 1
        // Compare damage per remaining hit point without letting overkill
        // overwhelm a more probable finishing hit against a wounded target.
        scores.set(target,value*focus*(1+info.threat)/hp)
    }
    targets.sort((a,b)=>scores.get(b)-scores.get(a) || a.currentHP-b.currentHP)
}

export function directValue(ctx,targets) {
    let score=0
    for (const target of targets) score+=damageValue(ctx,target)
    // Keep a slot if a free cantrip is already close to a finishing blow.
    const {action}=ctx
    if (targets.length===1 && !action.spellLevel && !action.consumesSpellSlot && !action.costs.length &&
        !action.uses && !action.srd.metamagic && score*3>=remaining(targets[0])*2) return score*1.15
    return score*resourceWeight(action,ctx.slot,ctx)
}
