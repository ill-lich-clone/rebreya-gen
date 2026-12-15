import {spendInk} from "./ink.mjs"
import {share} from "./rounding.mjs"
import {writBonus} from "./law.mjs"
import {foeMode} from "./lineage.mjs"
import {steelHeart} from "./resolve.mjs"
import {active,canReact,canSee,has,nearby,takeReaction} from "../srd/core.mjs"
import {magicalCondition} from "../srd/movement-effects.mjs"
import {srdRule} from "../srd/rules.mjs"
import {charged,expend,originRule,originRules,originAmount} from "./rules.mjs"

const controls={fear:"frightened","hypnotic-pattern":"charmed","modify-memory":"charmed",
    "phantasmal-killer":"frightened",weird:"frightened","intimidating-presence":"frightened",sleep:"sleep"}

export function saveAdvantage(actor,ability,action,repeat){
    if(actor.gourmet && ability==="con")return true
    if(!actor.srd?.origins)return false
    const key=action?.srd?.key || action?.srd?.origin
    const spell=action?.tags?.includes("spell") || action?.srd?.spellEffect
    const condition=repeat || action?.conditionPayload?.id || action?.srd?.control || controls[key] || (key && srdRule(key)?.condition)
    return !!(["natural","constructed"].includes(action?.srd?.trap) && originRule(actor,"dungeon") ||
        ability==="con" && key==="origin-blood" && originRule(actor,"blood-limit")?.max===20 ||
        ability==="death" && originRule(actor,"death-advantage") ||
        originRules(actor,"save-advantage").some(r=>r.abilities.includes(ability)) ||
        originRules(actor,"mental-discipline").some(r=>r.conditions.includes(condition)) ||
        originRules(actor,"magic-resistance").some(r=>r.spellsOnly?spell:magicalCondition(action)) ||
        spell && originRule(actor,"gnome-cunning") && ["int","wis","cha"].includes(ability) ||
        originRule(actor,"illusion-save") && (action?.srd?.school==="ill" || action?.tags?.includes("illusion")))
}

function skillApplies(actor,rule,skill){
    return rule.skills?.includes(skill) || rule.proficient && actor.srd?.skills?.[skill]?.proficient ||
        rule.selected && actor.srd.origins.expertise?.includes(skill)
}

const modeOf=(actor,key,mode)=>originRules(actor,key).some(r=>r.mode===mode)
const criminal=(actor,mode)=>modeOf(actor,"criminal-benefits",mode)
function socialAdvantage(a,ability,{activity,skill}){
    switch(activity){
        case "known-plane":return ability==="wis" && skill==="sur" && originRule(a,"planar-guide")
        case "known-law":return ability==="cha" && skill==="dec" && originRule(a,"lawyer")
        case "food":return ability==="wis" && skill==="sur" && originRule(a,"fishing")
        case "trade":return (ability==="cha" || ability==="wis" && skill==="ins") && originRule(a,"merchant")
        case "cosmos":return ability==="int" && ["his","nat"].includes(skill) && originRule(a,"astronomy")
        case "domain-history":return skill==="rel" && originRule(a,"domain-spells")
        case "cartography":return originRule(a,"adventurous")
        case "precedent":return ability==="int" && skill==="his" && modeOf(a,"politician","history")
        case "subordinate":return ability==="cha" && ["itm","per"].includes(skill) && originRule(a,"crime-leader")
        case "crime-plan":return ["wis","int"].includes(ability) && originRule(a,"crime-leader")
        case "crime":return ability==="cha" && ["dec","per"].includes(skill) && criminal(a,"contacts") ||
            (ability==="cha" && skill==="itm" || ability==="wis" && skill==="ins") && criminal(a,"coercion")
        case "crowd":return ability==="dex" && skill==="ste" && criminal(a,"crowd")
        case "tunnels":return ability==="wis" && skill==="prc" && criminal(a,"tunnels")
        case "negotiation":return ability==="cha" && skill==="per" && modeOf(a,"command","negotiation")
        case "orders":return ability==="cha" && modeOf(a,"command","orders")
        default:return false
    }
}
export function lawFloor(actor){return criminal(actor,"law")?8:1}

export function checkAdvantage(actor,ability,opts) {
    return !!(socialAdvantage(actor,ability,opts) ||
        (ability==="wis" || ability==="cha") && originRule(actor,"brewer") ||
        opts.tool==="cartographer" && originRule(actor,"adventurous") || opts.activity==="secret-door" && (opts.skill==="prc" && ability==="wis" || opts.skill==="inv" && ability==="int") && originRule(actor,"dungeon") ||
        opts.activity==="etiquette" && originRule(actor,"etiquette") ||
        opts.activity==="puzzle" && ["int","wis"].includes(ability) && originRule(actor,"calm-mind") ||
        opts.activity==="faith" && originRule(actor,"religious-social") &&
            (ability==="cha" && ["itm","per"].includes(opts.skill) || ability==="wis" && opts.skill==="ins") ||
        actor.originHunt && actor.originHunt.foe===opts.subject && actor.originHunt.ability===ability ||
        actor.activeGem?.gem==="topaz" && opts.skill==="prc" && ability==="wis" ||
        ability==="str" && originRule(actor,"strength-advantage") ||
        opts.skill==="sur" && opts.activity==="track" && originRule(actor,"tracker") ||
        opts.skill==="itm" && originRule(actor,"fighter-resolve") ||
        opts.activity==="escape" && originRule(actor,"amorphous") ||
        opts.skill==="ste" && opts.activity==="hide" && actor.originCamouflage ||
        opts.activity==="smell" && ["sur","prc","inv"].includes(opts.skill) && originRule(actor,"keen-smell") ||
        opts.skill==="ste" && opts.terrain==="stone" && originRule(actor,"stone-camouflage") ||
        ["itm","per"].includes(opts.skill) && Number.isFinite(opts.targetRank) &&
            opts.rank>=opts.targetRank && originRule(actor,"rank-checks") ||
        originRules(actor,"skill-advantage").some(r=>!r.uses && (!r.circumstance || r.circumstance===opts.activity) && skillApplies(actor,r,opts.skill)))
}

export function takeBiteBonus(actor){
    const bonus=actor.biteBonus||0
    if(bonus)actor.biteBonus=0
    return bonus
}

export function checkExtra(ctx,actor,ability,opts,mode) {
    let bonus=takeBiteBonus(actor)
    const data=actor.srd.skills?.[opts.skill],trained=opts.trained || data?.proficient
    const pb=actor.proficiencyBonus
    if(opts.archiveMinutes>=10 && ["wis","int"].includes(ability) && originRule(actor,"archive-spell"))bonus+=2
    if(opts.activity==="speech" && (ability==="cha" || ability==="wis") && modeOf(actor,"politician","speech"))bonus+=2
    if(opts.activity==="conversation" && Number.isFinite(opts.rank) && Number.isFinite(opts.targetRank) &&
        opts.rank>=opts.targetRank && modeOf(actor,"politician","network"))bonus+=ctx.roller.die(4)
    if(opts.activity==="strategy" && ability==="int" && modeOf(actor,"command","strategy"))bonus+=2
    if(opts.activity==="officer" && ["cha","wis"].includes(ability) && modeOf(actor,"command","officer") ||
        opts.activity==="morale" && modeOf(actor,"command","morale"))bonus+=ctx.roller.die(4)
    if(opts.activity==="spy" && (ability==="wis" && ["prc","ins"].includes(opts.skill) ||
        ability==="dex" && opts.skill==="ste") && criminal(actor,"spy"))bonus+=2
    if(ability==="int" && opts.activity==="text")bonus+=originRule(actor,"book-check")?.bonus??0
    if(ability==="int" && opts.skill==="his"){
        if(originRule(actor,"social-history"))bonus+=2
        if(opts.activity==="stonework" && !data?.expert && !opts.expert){
            const sources=originRules(actor,"stone-history")
            if(sources.length)bonus+=!trained && sources.some(r=>r.expert)?pb*2:pb
        }
    }
    if(ability==="cha" && opts.opponent?.srd?.kind==="beast" && originRule(actor,"tame"))bonus+=actor.abilityMods.wis||0
    if(opts.activity==="chemistry" && originRule(actor,"chemistry"))bonus+=trained?share(actor,pb):pb
    else if(opts.tool && !trained && !actor.srd.features?.["jack-of-all-trades"] && originRule(actor,"tool-dabbler"))
        bonus+=share(actor,pb)
    if(!actor.srd?.skills?.[opts.skill]?.proficient)bonus+=originRule(actor,"untrained-check")?.bonus??0
    const {skill}=opts
    for(const rule of originRules(actor,"ability-check"))
        if(rule.ability===ability)bonus+=originAmount(actor,rule.bonus,rule)
    if(skill){
        for(const rule of originRules(actor,"flat-skill"))
            if((!rule.owner || data?.includedFlat!==rule.owner) && skillApplies(actor,rule,skill))bonus+=originAmount(actor,rule.bonus,rule)
        for(const rule of originRules(actor,"expertise-die"))
            if(skillApplies(actor,rule,skill))bonus+=ctx.roller.die(rule.die)
        if(ctx.state.options.useAdvantage!==false && !mode.advantage){
            const rule=originRules(actor,"skill-advantage").find(r=>r.uses && skillApplies(actor,r,skill) && charged(actor,r))
            const force=originRule(actor,"forceful-presence")
            if(expend(actor,rule) || force?.skills.includes(skill) && expend(actor,force))mode.advantage=true
        }
    }
    return bonus
}

// Roll-changing resources are shared across attack rolls, saves and checks.
// Never pay for a roll when the best possible bonus still misses.
export function improveRoll(ctx,actor,missing,kind,ability,skill){
    if(!(missing>0) || !Number.isFinite(missing))return 0
    if(actor.originWrit){
        const extra=writBonus(ctx,actor,missing)
        if(extra)return extra+improveRoll(ctx,actor,missing-extra,kind,ability,skill)
    }
    if(!actor.srd?.origins)return 0
    if(ability==="str" && (kind==="check" || kind==="save") && actor.srd.infusion?.mode==="strength" &&
        actor.abilityMods?.int>=missing && expend(actor,originRule(actor,"infusions")))return actor.abilityMods.int
    let added=kind==="save"?steelHeart(ctx,actor,ability,missing):0
    if(added>=missing)return added
    const face=originRule(actor,"saving-face")
    if(charged(actor,face) && missing<=face.cap){
        let nearbyAllies=0
        for(const ally of ctx.state.combatants){
            if(ally!==actor && actor.team===ally.team && ally.engaged!==false && !ally.dead &&
                nearby(ctx,actor,ally,30) && canSee(ctx,actor,ally))nearbyAllies++
            if(nearbyAllies>=face.cap)break
        }
        if(nearbyAllies>=missing && expend(actor,face))return nearbyAllies
    }
    const foot=originRule(actor,"lucky-footwork")
    if(kind==="save" && ability==="dex" && foot && missing<=foot.die && actor.speed>0 &&
        !has(actor,"grappled") && !has(actor,"restrained") && active(ctx,actor) && canReact(actor) && takeReaction(actor))
        added+=ctx.roller.die(foot.die)
    const life=kind==="check" && skill && originRule(actor,"past-life")
    if(added<missing && charged(actor,life) && missing-added<=life.die && expend(actor,life))added+=ctx.roller.die(life.die)
    if(added<missing && kind==="check" && skill==="arc" && missing-added<=4 && expend(actor,originRule(actor,"strong-magic")))
        added+=ctx.roller.die(4)
    const precise=originRule(actor,"precision-die")
    if(added<missing && charged(actor,precise) && missing-added<=precise.die && expend(actor,precise))
        added+=ctx.roller.die(precise.die)
    return added
}

export function criticalDice(actor) {
    let dice=0
    for(const rule of originRules(actor,"critical-dice"))
        dice+=rule.count+(rule.stages?.filter(n=>n<=actor.level).length??0)
    return dice
}

export function surpriseDamage({actor,state},target,add){
    const rule=originRule(actor,"surprise-attack")
    if(!rule || target.turns>0 || target.team===actor.team)return
    if(rule.mode==="surprised"){
        if(actor.originSurpriseUsed || !has(target,"surprised"))return
        actor.originSurpriseUsed=true
    }
    if(rule.mode==="once-per-target"){
        if(target.originSurpriseUntil>state.round)return
        target.originSurpriseUntil=state.round+10
    }
    add(rule.dice)
}

// Called just before the dice are rolled. The AI's many forecasts are pure.
export function beforeRoll(state,actor,mode,target,action,part){
    if(state.options.useAdvantage===false || mode.autoFail)return mode
    if(actor.srdTimeStop?.sculpted)mode.advantage=true
    const r=actor.srd?.origins?.rules
    if(target && (r?.grudge || r?.renounce || part?.opportunity))foeMode(state,actor,target,part,mode)
    if(action?.srd?.originKey==="natural-attack" && r?.["natural-attack"]?.[action.srd.originIndex]?.vampire &&
        actor.currentHP<=actor.maxHP/2)mode.advantage=true
    if(action && target && r?.ink && !mode.advantage && spendInk(state,actor,"атака"))mode.advantage=true
    if(action && target && r?.["strong-frame"] && !mode.advantage && !mode.disadvantage &&
        expend(actor,r["strong-frame"][0]))mode.advantage=true
    if(r && !mode.advantage && (r["human-determination"] || r["luck-points"]) &&
        (expend(actor,r["human-determination"]?.[0]) || expend(actor,r["luck-points"]?.[0])))mode.advantage=true
    if(!target)return mode
    if(!mode.disadvantage && actor.team!==target.team && expend(target,originRule(target,"luck-points")))mode.disadvantage=true
    const precision=r?.["elven-accuracy"]?.[0]
    if(precision && mode.advantage && !mode.disadvantage){
        const ability=part?.tags?.find(isAbility) ?? action.tags?.find(isAbility) ?? action.srd?.castAbility
        if(precision.abilities.includes(ability))mode.heroic=true
    }
    return mode
}
const isAbility=t=>t==="str"||t==="dex"||t==="int"||t==="wis"||t==="cha"||t==="con"

export function mobileAttack(state,actor,target,ranged){
    const mobile=originRule(actor,"mobile")
    if(!mobile || ranged && !mobile.allAttacks)return
    const turn=state.srdTurn??0
    if(!actor.mobileTargets || actor.mobileTurn!==turn){
        actor.mobileTurn=turn
        actor.mobileTargets=new Map()
    }
    actor.mobileTargets.set(target,actor.id)
}
