import {effectSuppressed} from "../scene/space-guards.mjs"
import {spendInk} from "../origins/ink.mjs"
import {adviceBonus,vocabulary} from "../origins/preparation.mjs"
import {share} from "../origins/rounding.mjs"
import {charmCheck} from "../origins/persuasion.mjs"
import {intimidateBonus} from "../origins/banner.mjs"
import {rallyCommand} from "../origins/leadership.mjs"
import {useShow} from "../origins/talents.mjs"
import {hexFailure} from "../origins/hex.mjs"
import {testAdjustment} from "../origins/acrobatics.mjs"
import {flash,starSign} from "../origins/intervention.mjs"
import {guidanceRoll} from "../origins/sorcery.mjs"
import {balance} from "../origins/moons.mjs"
import {dimPenalty} from "../origins/shade.mjs"
import {fearPenalty} from "../origins/lineage.mjs"
import {luckOnOne} from "../origins/heritage.mjs"
import {lawFloor,beforeRoll,checkAdvantage,checkExtra,improveRoll} from "../origins/rolls.mjs"
import {armorRollPenalty} from "../combat/equipped.mjs"
import {stealthBenefit} from "./stealth-items.mjs"
import { adjustDamageForTraits } from "../combat/damage-traits.mjs"
import { active, sizeRank, bardDie, canHear, canSee, detach, effect, has, knows, mod, usePool, takeReaction, canReact } from "./core.mjs"

const physical = new Set(["str","dex","con"])
function untrainedBonus(actor,ability) {
    if (physical.has(ability) && knows(actor,"remarkable-athlete")) return Math.ceil(actor.proficiencyBonus/2)
    return knows(actor,"jack-of-all-trades") ? share(actor,actor.proficiencyBonus) : 0
}

// Read only skills used by the combat model. A prepared total can legitimately
// be zero. With raw documents reconstruct proficiency, including expertise.
export function importChecks(actor,system,originSkills=false) {
    const srd=actor.srd
    srd.skills={}
    for (const [key,defaultAbility] of Object.entries({ath:"str",acr:"dex",inv:"int",prc:"wis",ste:"dex",med:"wis",ins:"wis",dec:"cha",...originSkills && {
        itm:"cha",per:"cha",arc:"int",nat:"int",his:"int",prf:"cha",ani:"wis",sur:"wis",rel:"int",slt:"dex"}})) {
        const data=system.skills?.[key]
        const ability=data?.ability || defaultAbility
        const value=Number(data?.value) || 0
        const prof=value ? value===.5?share(actor,actor.proficiencyBonus):Math.floor(value*actor.proficiencyBonus) : untrainedBonus(actor,ability)
        const total=Number.isFinite(data?.total) ? data.total+(srd.itemScores?.[ability]?.delta || 0) : mod(actor,ability)+prof
        srd.skills[key]={ability,total,proficient:value>=1,...value>=2&&{expert:true},min:Number(data?.roll?.min)||0,mode:Number(data?.roll?.mode)||0}
    }
    srd.constitution=srd.itemScores?.con?.value || Number(system.abilities?.con?.value) || 10+2*mod(actor,"con")
    srd.strength=srd.itemScores?.str?.value || Number(system.abilities?.str?.value) || 10+2*mod(actor,"str")
    updateSkillBonuses(srd)
}
export function updateSkillBonuses(srd) {
    srd.investigation=srd.skills.inv.total
    srd.grappleBonus=srd.skills.ath.total
    srd.escapeBonus=Math.max(srd.grappleBonus,srd.skills.acr.total)
}

// Keep the modifier separate from training. Foundry totals can include
// expertise and authored bonuses which should survive a change of body.
export function formChecks(actor,original,bodyMods,retainsFeatures) {
    const srd=actor.srd
    for (const [key,skill] of Object.entries(srd.skills)) {
        const previous=retainsFeatures && original.srd?.skills?.[key]
        const adjusted=skill.total-bodyMods[skill.ability]+mod(actor,skill.ability)
        if (!previous) {
            skill.total=adjusted
            continue
        }
        const before=previous.total-(original.abilityMods[previous.ability] ?? 0)+mod(actor,previous.ability)
        if (!skill.proficient || before>=adjusted)
            srd.skills[key]={...previous,total:before,proficient:skill.proficient || previous.proficient}
        else skill.total=adjusted
    }
    updateSkillBonuses(srd)
    const oldPerception=original.srd?.skills?.prc?.total ?? original.abilityMods.wis ?? 0
    const passive=retainsFeatures && Number.isFinite(original.passivePerception) ? original.passivePerception-oldPerception : 10
    actor.passivePerception=passive+srd.skills.prc.total
    actor.stealth=srd.skills.ste.total
}
// Called only when an unsuppressed fear is present. Unknown sources
// retain the original penalty until visibility can be determined.
export function visibleFearSource(state,sim,actor) {
    if (!state || !sim) return true
    return actor.conditions.some(c=>{
        if (c.calmId || c.fearValue || (c.id ?? c.condition ?? c)!=="frightened") return false
        const source=state.combatants.find(t=>t.id===c.sourceCombatantId)
        return !source || canSee({state,sim},actor,source)
    })
}

export function readGem(ctx){
    const {actor,action,sim,state}=ctx
    const {ability,check:dc}=action.srd.gem
    if(!dc || check(ctx,actor,ability,dc,{activity:"gem"})>=dc)return true
    sim.emit(state,"origin",actor,{name:"Не удалось прочитать "+action.name})
    return false
}

export function checkMode(ctx,actor,ability,opts={}) {
    const rerollOne=knows(actor,"lucky") && actor.luckLent==null
    if (ctx.state.options.useAdvantage===false) return rerollOne ? {rerollOne} : {}
    const size=ability==="str" && effect(actor,"enlarge-reduce")
    const enhance=effect(actor,"enhance-ability")
    const mode=actor.srd?.skills?.[opts.skill]?.mode
    const visual=opts.skill==="prc" && ability==="wis" && opts.activity==="sight"
    const sunlight=visual && actor.srd?.monster?.sunlight && ctx.state.world?.sunlight?.(actor)
    const sight=visual &&
        (actor.srd?.wards?.eagleEyes || opts.subject?.srd?.wards?.elvenUp) && (opts.subject ? canSee(ctx,actor,opts.subject,true) : !has(actor,"blinded") && actor.sight?.visionMode!=="blindness")
    const fear=has(actor,"frightened") && visibleFearSource(ctx.state,ctx.sim,actor)
    return {
        ...(rerollOne && {rerollOne}),
        advantage:!!(opts.advantage || actor.readThoughts?.has(opts.opponent) || ability==="wis" && effect(actor,"origin-shifting")?.mode==="wild" || actor.srd?.origins && checkAdvantage(actor,ability,opts) || opts.skill==="ste" && ability==="dex" && stealthBenefit(actor,opts) ||
            opts.activity==="climb" && opts.skill==="ath" && ability==="str" && !actor.srdMobilityBlocked && effect(actor,"climbing") ||
            sight && actor.srd?.wards?.eagleEyes || mode===1 || (size && !size.reduced) || effect(actor,"foresight") ||
            enhance && ability===(enhance.ability ?? "con") || ability==="str" && !(actor.srdRaging && actor.srd?.heavyArmor) && actor.activeEffects?.some(e=>e.kind==="rage" && !effectSuppressed(actor,e))),
        disadvantage:!!(opts.disadvantage || actor.hexes?.some(e=>e.stat===ability) || visual && dimPenalty(ctx.state.world,actor,opts.subject) || actor.originWet || armorRollPenalty(actor.srd,ability) || ability==="str" && (actor.srdWeakened || actor.srdEffects?.some(e=>e.tendril)) || sunlight || sight && opts.subject?.srd?.wards?.elvenUp || (opts.skill==="ste" && actor.srd?.noisyArmor) || effect(actor,"hot-metal") || actor.srd?.monster?.fireAversion && effect(actor,"fire-aversion") || effect(actor,"eyebite")?.sickened || mode===-1 || size?.reduced || has(actor,"poisoned") || has(actor,"exhaustion") ||
            fear || (ability==="str" || ability==="con") && !!effect(actor,"staff-of-withering") ||
            ability && (actor.srdDisease?.ability===ability || effect(actor,"bestow-curse")?.ability===ability))
    }
}

function rollCheck(ctx,actor,ability,opts,dc) {
    const skill=actor.srd?.skills?.[opts.skill]
    let bonus=opts.total ?? skill?.total ?? ((opts.mod ?? mod(actor,ability))+untrainedBonus(actor,ability))
    if(ctx.state.banners && opts.skill==="itm" && ability==="cha")bonus+=intimidateBonus(ctx,actor,true)
    if(opts.skill==="itm" && actor.srd?.origins?.rules["strength-intimidation"]){
        const delta=mod(actor,"str")-mod(actor,skill?.ability??ability)
        if(delta>0){ability="str";bonus+=delta}
    }
    if (opts.skill==="ath" && ability==="str" && actor.srd?.wards?.climbingGloves &&
        (opts.activity==="swim" || opts.activity==="climb")) bonus+=5
    if(actor.gruumsh?.blessing===4 && (opts.activity==="grapple" || opts.activity==="shove"))
        bonus+=1+share(actor,actor.proficiencyBonus)
    if(opts.activity==="steal" && opts.guarded && !actor.srd?.origins?.rules.steal)bonus-=5
    const mode=checkMode(ctx,actor,ability,opts)
    if(opts.skill==="ath" && actor.srd?.origins?.rules["steady-athlete"]){
        const fixed=10+actor.proficiencyBonus
        const estimate=10.5+bonus+(Number(!!mode.advantage)-Number(!!mode.disadvantage))*3.325
        if(fixed>=(dc??estimate))
            return {actor,ability,skill:opts.skill,die:10,bonus:actor.proficiencyBonus,total:fixed,fixed:true}
    }
    if(actor.srd?.origins){
        bonus+=checkExtra(ctx,actor,ability,opts,mode)
        if(actor.srd.origins.rules.ink && (dc==null || bonus+1<dc) && spendInk(ctx.state,actor,"проверка"))bonus+=ctx.roller.die(4)
        beforeRoll(ctx.state,actor,mode)
    }
    if(actor.historyAdvice)bonus+=adviceBonus(ctx,actor)
    if(ability==="cha" && actor.srd?.origins?.rules.vocabulary)bonus+=vocabulary(actor,opts)
    if(actor.showDie)bonus+=useShow(ctx,actor)
    if(actor.roseVoice)bonus+=ctx.roller.die(4)
    if(actor.originSwipe || actor.originTwist)bonus+=testAdjustment(ctx,actor,true)
    bonus-=fearPenalty(actor)
    let die=ctx.roller.d20(luckOnOne(ctx,actor,mode))
    if (ability==="cha" && opts.activity==="law" && opts.skill==="dec")die=Math.max(die,lawFloor(actor))
    if (skill?.min) die=Math.max(die,skill.min)
    if (skill?.proficient && knows(actor,"reliable-talent")) die=Math.max(die,10)
    if (ability==="cha" && effect(actor,"glibness")) die=Math.max(15,die)
    const floor=ability==="str" && knows(actor,"indomitable-might") ? (actor.srd.strength ?? 10+2*mod(actor,"str")) : -Infinity
    return {actor,ability,die,bonus,floor,...opts.skill&&{skill:opts.skill},total:Math.max(floor,die+bonus)}
}

function improve(ctx,result,dc) {
    const {actor}=result
    if (result.fixed || !(result.total<dc)) return
    if(actor.srd?.origins?.rules["red-moon"] && balance(actor,result.die,dc-result.bonus)){
        result.die=10
        result.total=10+result.bonus
        return
    }
    const guide=effect(actor,"guidance")
    const inspiration=effect(actor,"bardic-inspiration")
    const bard=actor.srd?.poolKeys?.["bardic-inspiration"]
    const luck=actor.srd?.poolKeys?.["dark-ones-own-luck"]
    const dice=[
        [guide,guide?4:0],
        [inspiration,inspiration?bardDie(inspiration.actor):0],
        [bard,knows(actor,"peerless-skill") && actor.pools[bard]>0 ? bardDie(actor):0],
        [luck,knows(actor,"dark-ones-own-luck") && actor.pools[luck]>0 ? 10:0]
    ]
    let remaining=dice.reduce((sum,[,sides])=>sum+sides,0)
    for (const [source,sides] of dice) {
        if (result.total>=dc || result.total+remaining<dc) break
        if (!sides) continue
        remaining-=sides
        if (typeof source==="string") {
            if (!usePool(actor,source)) continue
        } else detach(ctx,source)
        result.total+=ctx.roller.die(sides)
    }
    if(result.total<dc && (actor.srd?.origins || actor.originWrit))result.total+=improveRoll(ctx,actor,dc-result.total,"check",result.ability,result.skill)
    if(result.total<dc && result.ability==="cha" && ctx.state.aristocrats?.size)
        result.total+=charmCheck(ctx,actor,dc-result.total)
    if(result.total<dc && ctx.state.fieldCommanders?.size)result.total+=rallyCommand(ctx,actor,dc-result.total)
    if(result.total<dc && ctx.state.stargazers?.size)result.total+=starSign(ctx,actor,dc-result.total)
    if(result.total<dc && ctx.state.inventors?.size)result.total+=flash(ctx,actor,dc-result.total)
    if(result.total<dc && actor.srd?.origins?.rules["magical-guidance"])guidanceRoll(ctx,result,dc)
}

// Team, range, hearing and reaction availability can all change between checks.
// Only the roster, not eligibility, is shared between rolls within this run.
function cuttingBards(state) {
    if (state.bardRosterSize!==state.combatants.length) {
        state.bardRosterSize=state.combatants.length
        state.cuttingBards=state.combatants.filter(c=>knows(c,"cutting-words"))
    }
    return state.cuttingBards
}

export function cuttingWords(ctx,target,margin,reason="атака") {
    const {actor,state,roller,sim}=ctx
    if (margin<0 || margin>=12 || actor.team===target.team || actor.conditionImmunities?.includes("charmed") ||
        effect(actor,"mind-blank")) return 0
    for (const bard of cuttingBards(state)) {
        if (bard.team!==target.team || !canReact(bard) || margin>=bardDie(bard) ||
            !active(ctx,bard) || !canSee(ctx,bard,actor) || !canHear(ctx,actor,bard,60) ||
            !usePool(bard,bard.srd.poolKeys?.["bardic-inspiration"])) continue
        takeReaction(bard)
        const penalty=roller.die(bardDie(bard))
        sim.log(state,"[reaction] "+bard.name+" — Острое словцо, "+reason+" −"+penalty)
        return penalty
    }
    return 0
}
// Only modify a fresh roll, once, before it is shared with other targets or
// individual saves and resistances are applied. Source formulas stay intact.
export function reduceDamageRoll(ctx,targets,parts) {
    if (!cuttingBards(ctx.state).length || !parts.some(p=>p.amount>0 && /d\d+/i.test(p.formula))) return parts
    for (const target of Array.isArray(targets)?targets:[targets]) {
        if (target.team===ctx.actor.team || target.dead || ctx.castSaves?.sculpt?.has(target.id) ||
            ctx.state.options.useResistances!==false && !parts.some(p=>p.amount>0 &&
                adjustDamageForTraits(p.amount,p.type,target,p.magical,p.material)>0)) continue
        let penalty=cuttingWords(ctx,target,0,"урон")
        if (!penalty) continue
        for (const part of parts) {
            const applied=Math.min(penalty,Math.max(0,part.amount))
            part.amount-=applied
            penalty-=applied
            if (!penalty) break
        }
        break
    }
    return parts
}

export function reduceSpellRoll(ctx,targets,formula,type,amount) {
    if (!targets || !cuttingBards(ctx.state).length || ctx.castDamage?.maximum) return amount
    return reduceDamageRoll(ctx,targets,[{amount,type,formula,magical:true}])[0].amount
}

function hinder(ctx,result,opponent,dc) {
    if (result.fixed || !opponent || result.actor.controlledObject || result.floor>=dc || result.total<dc) return
    result.total-=cuttingWords({...ctx,actor:result.actor},opponent,result.total-dc,"проверка")
}
function strokeOfLuck(result,dc) {
    const {actor,die,total}=result
    if (result.fixed || total>=dc || total-die+20<dc || !knows(actor,"stroke-of-luck")) return
    if (!usePool(actor,actor.srd.poolKeys?.["stroke-of-luck"])) return
    result.total+=20-die
    result.die=20
}
function record(ctx,result,dc) {
    if(result.actor.hexes && result.total<dc)hexFailure(ctx,result.actor)
    if (ctx.state.options.showDebugRun) ctx.sim.emit(ctx.state,"check",result.actor,{
        ability:result.ability,roll:result.die,bonus:result.bonus,total:result.total,dc,success:result.total>=dc
    })
    return result.total
}
// Raising the DC by 3 is equivalent to subtracting 3 from the new result.
function sweetLie(ctx,r,dc,opts){
    const a=r.actor
    if(r.total>=dc || r.ability!=="cha" || r.skill!=="dec" || r.fixed ||
        !a.srd?.origins?.rules["sweet-lie"] || !active(ctx,a) || !takeReaction(a))return
    const retry=rollCheck(ctx,a,"cha",opts,dc+3)
    ctx.sim.emit(ctx.state,"origin",a,{name:"Сладкий обман",dc:dc+3,amount:retry.total})
    Object.assign(r,retry,{bonus:retry.bonus-3,total:retry.total-3})
}
export function check(ctx,actor,ability,dc,opts={}) {
    const roll=rollCheck(ctx,actor,ability,opts,dc)
    improve(ctx,roll,dc)
    hinder(ctx,roll,opts.opponent,dc)
    strokeOfLuck(roll,dc)
    if(roll.skill==="dec")sweetLie(ctx,roll,dc,opts)
    return record(ctx,roll,dc)
}
export function spellCheck(ctx,actor,action,dc,opponent) {
    return check(ctx,actor,action.srd?.castAbility || actor.srd?.ability || "int",dc,
        {mod:action.srd?.castMod ?? actor.srd?.mod,opponent})
}
function grip(actor,escape) {
    const srd=actor.srd
    const dex=srd?.skills?.acr?.total ?? mod(actor,"dex")
    const str=srd?.grappleBonus ?? mod(actor,"str")
    const skill=escape && dex>str ? "acr" : "ath"
    return {actor,skill,activity:escape?"escape":"grapple",total:escape ? srd?.escapeBonus ?? Math.max(dex,str) : str,
        ability:srd?.skills?.[skill]?.ability || (skill==="acr"?"dex":"str")}
}
export function objectContest(ctx,obj,target,{escape=false,shove=false}={}) {
    const hand={actor:obj,ability:"str",total:mod(obj,"str"),advantage:sizeRank(target)<=2}
    const other=grip(target,!shove)
    return escape ? contest(ctx,other,hand) : contest(ctx,hand,other)
}
export function contest(ctx,left,right,result) {
    if(left.actor.readThoughts || left.ability==="cha" && left.actor.srd?.origins?.rules.vocabulary)left={...left,opponent:right.actor}
    if(right.actor.readThoughts || right.ability==="cha" && right.actor.srd?.origins?.rules.vocabulary)right={...right,opponent:left.actor}
    const a=rollCheck(ctx,left.actor,left.ability,left)
    const b=rollCheck(ctx,right.actor,right.ability,right)
    // A tie maintains the status quo. Each side can improve only once.
    if (a.total<=b.total) {
        improve(ctx,a,b.total+1)
        hinder(ctx,b,a.actor,a.total)
    }
    if (a.total>b.total) {
        improve(ctx,b,a.total)
        hinder(ctx,a,b.actor,b.total+1)
    }
    if (a.total<=b.total) strokeOfLuck(a,b.total+1)
    if (a.total>b.total) strokeOfLuck(b,a.total)
    // Pay only for a contest we can reverse, without stacking exhaustion.
    if(!a.fixed && a.total<=b.total && a.total+10>b.total && (left.activity==="shove" || left.activity==="grapple") &&
        a.actor.srd?.origins?.rules.choke && !has(a.actor,"exhaustion") &&
        ctx.sim.exhaust(ctx.state,a.actor,"choke","Удушающая хватка"))a.total+=10
    if(a.skill==="dec")sweetLie(ctx,a,b.total+1,left)
    if(b.skill==="dec")sweetLie(ctx,b,a.total,right)
    record(ctx,a,b.total+1)
    record(ctx,b,a.total)
    if(result)result.margin=a.total-b.total
    return a.total>b.total
}
export function shoveMargin(ctx,actor,target,bonus=0){
    const source=grip(actor,false),answer=grip(target,true),result={}
    source.total+=bonus
    source.activity="shove"
    answer.activity="avoid-shove"
    contest(ctx,source,answer,result)
    return result.margin
}
export function escapeDC(ctx,actor,dc,opponent) {
    const choice=grip(actor,true)
    return check(ctx,actor,choice.ability,dc,{...choice,opponent})>=dc
}

export const grappleContest=(ctx,actor,target,escape=false)=>contest(ctx,grip(actor,escape),grip(target,!escape))
