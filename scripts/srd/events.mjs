import {usePouch} from "../origins/preparation.mjs"
import {endTaming} from "../origins/animals.mjs"
import {protectFriend} from "../origins/persuasion.mjs"
import {bannerRoll} from "../origins/banner.mjs"
import {rallyCommand} from "../origins/leadership.mjs"
import {useShow,hatredDrop,giftAttack} from "../origins/talents.mjs"
import {glueSave,fadingDamage} from "../origins/alchemical-area.mjs"
import {moveHex} from "../origins/hex.mjs"
import {consumeMark,elementalHit} from "../origins/element-master.mjs"
import {brawlBoundary} from "../origins/maneuvers.mjs"
import {flankBoundary} from "../origins/flanking.mjs"
import {clearPosture} from "../origins/stride.mjs"
import {testAdjustment} from "../origins/acrobatics.mjs"
import {demoralize,facesFear,encourage} from "../origins/fear.mjs"
import {checkTaunt,tauntBonus} from "../origins/rally.mjs"
import {cornered,commandLife} from "../origins/support.mjs"
import {axePressure,returnAxes} from "../origins/axes.mjs"
import {bruteTurn} from "../origins/tricks.mjs"
import {masteryMode,bladeOpportunity,releaseChain} from "../origins/mastery.mjs"
import {chooseStance} from "../origins/paired.mjs"
import {poleEntry,poleStart} from "../origins/pole.mjs"
import {holyShield,oathStart,vengeance} from "../origins/oaths.mjs"
import {whiteWard} from "../origins/moons.mjs"
import {commandLive} from "../origins/summoner.mjs"
import {windDice,sweepDefense} from "../origins/momentum.mjs"
import {heatBoundary} from "../origins/heat.mjs"
import {diveHit} from "../origins/dive.mjs"
import {gripTurn} from "../origins/grip.mjs"
import {gruumshBoundary,gruumshMiss} from "../origins/gruumsh.mjs"
import {swiftStart} from "../origins/order.mjs"
import {shieldBonus} from "../origins/shields.mjs"
import {hunterHit,hunterTurn,expertHit} from "../origins/hunt.mjs"
import {rally} from "../origins/aid.mjs"
import {flash,guardWings,intercept,starSign} from "../origins/intervention.mjs"
import {vortexTurn,retaliate} from "../origins/giants.mjs"
import {firePassage} from "../origins/genasi.mjs"
import {anatomicalDamage,expirePrecision} from "../origins/precision.mjs"
import {weaponGifts} from "../origins/weapon-gifts.mjs"
import {fade,heritageTurn,luckOnOne} from "../origins/heritage.mjs"
import {ironWill} from "../origins/resolve.mjs"
import {trainedSneak} from "../origins/training.mjs"
import {crossesWaterWall} from "../origins/water-wall.mjs"
import {clearWind} from "./weather.mjs"
import {puritySave,spellAura,inWardingWind} from "../origins/auras.mjs"
import {enchantHit,sear} from "../origins/enchant.mjs"
import {lavaTurn,desertWind} from "../origins/growth.mjs"
import {defendAsh,senseBoundary} from "../origins/senses.mjs"
import {songTurn,deathSong} from "../origins/songs.mjs"
import {defensiveLayer,hinder,kindle} from "../origins/elements.mjs"
import {formEnd} from "../origins/forms.mjs"
import {normalDistance,hitTraits,counterStrike,repeatPoison,contactTurn} from "../origins/strikes.mjs"
import {originRule,expend} from "../origins/rules.mjs"
import {controlAttackMode,removeFear,breakHidden} from "../origins/influence.mjs"
import {movementBoundary} from "../origins/movement.mjs"
import {beforeRoll,saveAdvantage,improveRoll,surpriseDamage,criticalDice} from "../origins/rolls.mjs"
import {originReduction,witnessDeath} from "../origins/defenses.mjs"
import {repeatMelody} from "./harpy-song.mjs"
import {antimagicAt,effectSuppressed} from "../scene/space-guards.mjs"
import {guardianShield,boundGuardian} from "./monster-support.mjs"
import {packArrives,dismissPack} from "./monster-arrivals.mjs"
import {countercharmSave,canPerform} from "./countercharm.mjs"
import {insideDamage,moveStomach,stomachDrop,stomachEnd,stomachStart} from "./swallow.mjs"
import {outlined} from "../scene/space-guards.mjs"
import {oathMode} from "./marked-weapons.mjs"
import {bleed,closeWounds} from "./wounds.mjs"
import {syncMobility} from "./mobility-gear.mjs"
import {evade} from "./reaction-items.mjs"
import {attackHand,breakHand} from "./hand-attacks.mjs"
import {diseaseHit} from "./contagion.mjs"
import {updateSummons} from "./summon-fields.mjs"
import {feyHarm,feyDrop,seeHags} from "./monster-fey.mjs"
import {escapeWind} from "./djinni-whirlwind.mjs"
import {whelmTurn} from "./elemental-actions.mjs"
import {burnTurn} from "./elemental-body.mjs"
import {monsterDrop} from "./monster-burst.mjs"
import {cutWeb} from "./monster-powers.mjs"
import {wardSave,wardsFor} from "./protective-items.mjs"
import {packAdvantage,legendarySave,parry,tacticDamage} from "./monster-traits.mjs"
import {normalRangeFeet} from "./weapon-skills.mjs"
import {investigateImage,touchImage} from "./illusions.mjs"
import {damageImage} from "./illusory-double.mjs"
import {recognize} from "./detection.mjs"
import {coverLight} from "./light-sources.mjs"
import {prismReach} from "./prismatic.mjs"
import {breath} from "./underwater.mjs"
import {markDropped} from "../combat/hunters-mark.mjs"
import { checkFlight,earthboundDescent } from "./flight.mjs"
import { settleFalls } from "./falling.mjs"
import { offerTemporaryHP } from "../combat/temporary-hp.mjs"
import {attackWall,breach,permanentStone} from "./structures.mjs"
import {aidGlobe,carryGlobe,rollGlobe} from "./resilient-globe.mjs"
import {canExitCage} from "./force-fields.mjs"
import {fireHit} from "./fire.mjs"
import { active, applyCondition, attach, bardDie, canHear, canSee, counter, curseDamage, damage, detach, durationOwner, effect, endConcealment, has, heal, inside, isWeapon,
    breakSanctuary, interruptCountercharm, keyOf, kind, knows, level, mod, sizeRank, nearby, push, spendReaction, save, usePool, extraplanar, warded, takeReaction, canReact } from "./core.mjs"
import { prepareSaves,saveMultiplier } from "./save-choice.mjs"
import { prepareDamage,finishDamage,spellAmount } from "./spell-damage.mjs"
import { checkTimeDistance } from "./time-stop.mjs"
import { dismissible } from "./planes.mjs"
import { adjustDamageForTraits, attackMaterial, immuneToDamage, magicalAttack } from "../combat/damage-traits.mjs"
import { adjacentReaction, foeSlayer, hurl, hurlPool, ownTurn, recordDefense } from "./attack-reactions.mjs"
import { syncControl } from "./guards.mjs"
import { check, cuttingWords, objectContest } from "./checks.mjs"
import { srdRule } from "./rules.mjs"
import { bandContact } from "./wall-effects.mjs"
import { zoneTrigger } from "./actions.mjs"
import {duergarSave,poisonEffect} from "./save-traits.mjs"
import { addsRadiance, drainsLife, equipmentEvent, ringDamage } from "./equipment.mjs"
import { freeFromRestraints, magicalCondition, strideTurn } from "./movement-effects.mjs"
import { blockReactions, confusionTurn, directiveFor, escapeHold, freeAlly, lockReactions } from "./compulsion.mjs"
import { raiseSlain } from "./animation.mjs"
import { checkBonds, mitigate, shareDamage, transferHalf } from "./protection.mjs"
import { openHand, recordAttack } from "./monk.mjs"
import { enchantment, endSacredWeapon, moveLinkedZones, onMeleeHit } from "./enchantments.mjs"

function chance(ctx, actor, key) {
    const entry = effect(actor, key)
    if (!entry) return 0
    detach(ctx, entry)
    return ctx.roller.die(key === "resistance" ? 4 : bardDie(entry.actor))
}

function mode(ctx, phase, { target, action, attackPart, mode, ability, caster, repeatCondition, sight }) {
    const { actor, state } = ctx
    if (knows(actor,"lucky")) mode.rerollOne=true
    if(ctx.roller)luckOnOne(ctx,actor,mode)
    if (state.options.useAdvantage === false) return
    if (phase === "saveMode") {
        if(actor.stoneSave && !mode.autoFail){
            mode.disadvantage=true
            if(ctx.roller)detach(ctx,actor.stoneSave)
        }
        if(state.spellAuras?.size && puritySave(actor,repeatCondition ?? action?.conditionPayload?.id ??
            action?.srd?.control ?? srdRule(keyOf(action))?.condition))mode.advantage=true
        if((actor.gourmet || actor.srd?.origins) && saveAdvantage(actor,ability,action,repeatCondition))mode.advantage=true
        if (actor.srd?.monster?.duergarResilience && duergarSave(action,repeatCondition)) mode.advantage=true
        if (wardSave(actor,action) || keyOf(action)==="entangle" && knows(actor,"lands-stride")) mode.advantage=true
        if ((actor.srd?.monster?.magicResistance || knows(actor,"gnome-cunning") &&
            ["int","wis","cha"].includes(ability)) && magicalCondition(action)) mode.advantage=true
        if (state.auraSources?.length && !mode.advantage && magicalCondition(action) &&
            state.auraSources.some(t=>t.srd?.holyAvengers?.some(id=>!t.srdDropped?.has(id)) &&
                t.team===actor.team && !t.dead && t.currentHP>0 && t.engaged!==false &&
                nearby(ctx,t,actor,t.srd.classes?.paladin>=17?30:10))) mode.advantage=true
        if ((knows(actor,"dwarven-resilience") || effect(actor,"antitoxin")) && poisonEffect(action)) mode.advantage=true
        if (knows(actor,"fey-ancestry") && (action?.srd?.control==="charmed" ||
            action?.conditionPayload?.id==="charmed" || srdRule(keyOf(action))?.condition==="charmed" ||
            ["hypnotic-pattern","modify-memory"].includes(keyOf(action)))) mode.advantage=true
        if (ability==="str" && actor.srdRaging && !actor.srd?.heavyArmor) mode.advantage=true
        if (caster && warded(actor) && extraplanar(caster) &&
            actor.conditions?.some(c=>["frightened","charmed"].includes(c.id) && c.sourceCombatantId===caster.id &&
                (c.sourceActionId ? c.sourceActionId===action?.id : ["frightened","charmed"].includes(srdRule(keyOf(action))?.condition)))) mode.advantage=true
        if (action?.tags?.includes("spell") && effect(actor,"holy-nimbus") && caster && ["fiend","undead"].includes(kind(caster))) mode.advantage=true
        if (effect(actor, "gaseous-form") && ["str", "dex", "con"].includes(ability)) mode.advantage = true
        if (effect(actor, "foresight") || effect(actor, "holy-aura") || (ability==="wis" || ability==="death") && effect(actor, "beacon-of-hope")) mode.advantage = true
        if (ability === "dex" && knows(actor, "danger-sense") && !["blinded", "deafened", "incapacitated"].some(c => has(actor, c))) mode.advantage = true
        if (ability==="dex" && effect(actor,"clay-haste")) mode.advantage=true
        if (ability === "dex" && (effect(actor, "irresistible-dance") || has(actor, "restrained"))) mode.disadvantage = true
        if ((ability==="str" || ability==="con") && effect(actor,"staff-of-withering")) mode.disadvantage=true
        if (ability && effect(actor,"bestow-curse")?.ability===ability) mode.disadvantage=true
        if (ability === "str") {
            if (actor.srdEffects?.some(e=>e.tendril)) mode.disadvantage=true
            const size=effect(actor,"enlarge-reduce")
            if (size) mode[size.reduced ? "disadvantage" : "advantage"]=true
        }
        if ((knows(actor,"brave") || knows(actor,"steel-will")) &&
            (action?.srd?.control==="frightened" || action?.conditionPayload?.id==="frightened" ||
             srdRule(keyOf(action))?.condition==="frightened" ||
             ["fear","intimidating-presence","phantasmal-killer","weird"].includes(keyOf(action)))) mode.advantage=true
        if (!mode.advantage && countercharmSave(ctx,actor,action,repeatCondition)) mode.advantage=true
        if(ctx.roller && actor.srd?.origins)beforeRoll(state,actor,mode)
        return
    }
    if(actor.srdEffects?.length || target?.srdEffects?.length)controlAttackMode(ctx,target,mode)
    if(actor.staggeredByHammer || target?.bladeCut)masteryMode(ctx,target,mode)
    if(actor.bruteReady && action?.srd?.mastery==="brute" && state.turn?.actor===actor)mode.advantage=true
    if(bladeOpportunity(actor,action,attackPart))mode.advantage=true
    if(state.originVortices?.size && effect(target,"origin-vortex") && active(ctx,target))mode.disadvantage=true
    if(actor.originDuel && actor.originDuel.actor!==target)mode.disadvantage=true
    if(action?.oathRetort || actor.oathEnemy && vengeance(actor,state,target))mode.advantage=true
    if(target?.gruumsh?.blessing===2)mode.disadvantage=true
    if(target?.gruumsh?.curse===3 && attackPart?.opportunity)mode.advantage=true
    if((state.spellAuras?.size || state.waterWalls?.size) && (isWeapon(action) || isWeapon(attackPart)) &&
        (attackPart?.tags ?? action?.tags)?.some(t=>t==="rwak" || t==="ranged") &&
        (inWardingWind(actor) || inWardingWind(target) || crossesWaterWall(state,actor,target)))mode.disadvantage=true
    if (actor.originWet || actor.srd?.monster?.fireAversion && effect(actor,"fire-aversion")) mode.disadvantage=true
    if (actor.srd?.monster?.packTactics && packAdvantage(ctx,target)) {
        mode.advantage=true
        mode.reasons?.push("Тактика стаи")
    }
    if (actor.srdAverted?.has(target)) mode.disadvantage=true
    const curse=effect(actor,"bestow-curse")
    if (curse?.vsCaster && curse.actor===target || effect(actor,"eyebite")?.sickened) mode.disadvantage=true
    if (keyOf(action)==="shocking-grasp" && target.srd?.metalArmor) mode.advantage=true
    const normalRange=normalDistance(actor,action,normalRangeFeet(action))
    if (ctx.sworn || actor.srdOath) oathMode(state,actor,action,mode,ctx.sworn)
    if (!ctx.sworn && normalRange && ctx.sim.distance(state,actor,target)>normalRange) {
        mode.disadvantage=true
        mode.reasons?.push("Дальняя дистанция")
    }
    attackEffectMode(ctx,target,mode,{consume:detach,sight})
    if (!mode.disadvantage) {
        const guard = state.combatants.find(a => a !== target && a.team === target.team && a.srd?.shield && knows(a, "protection") &&
            canReact(a) && active(ctx, a) && nearby(ctx, a, target, 5) && canSee(ctx, a, actor))
        if (guard) {
            takeReaction(guard)
            mode.disadvantage = true
        }
    }
}

// A preview only updates the proposed roll. Only resolution gets a consumer
// for effects spent by an attempt (including a miss) or checks for a reaction.
export function attackEffectMode(ctx,target,mode,{consume,sight,repeat=false}={}) {
    const {actor,state}=ctx
    if (!repeat) {
        const opening=effect(target,"hex-opening")
        if(opening){mode.advantage=true;consume?.(ctx,opening)}
        const bolt=effect(target,"guiding-bolt")
        const strike=effect(target,"true-strike")
        if (bolt) {
            mode.advantage=true
            consume?.(ctx,bolt)
        }
        if (strike?.actor===actor && strike.createdTurn!==state.srdTurn) {
            mode.advantage=true
            consume?.(ctx,strike)
        }
    }
    // Previews already used previewSight in getAttackRollMode.
    if (consume && outlined(target) && (sight?.sees ?? canSee(ctx,actor,target))) {
        mode.advantage=true
        mode.reasons?.push("Огонь фей")
    }
    if (effect(target,"irresistible-dance")) mode.advantage=true
    if (effect(actor,"hot-metal")) mode.disadvantage=true
    const mockery=!repeat && effect(actor,"vicious-mockery")
    if (mockery) {
        mode.disadvantage=true
        consume?.(ctx,mockery)
    }
    if (effect(actor,"irresistible-dance") || effect(actor,"chill-touch")?.actor===target && kind(actor)==="undead") mode.disadvantage=true
    if (extraplanar(actor) && warded(target) || dismissible(actor) && effect(target,"dispel-evil-and-good")) mode.disadvantage=true
    if (knows(target,"elusive") && active(ctx,target)) mode.advantage=false
}

const riderReady = (actor,key,turn) => knows(actor,key) && actor.turnRiderUses[key]!=="srd-"+turn

// Called only after the base damage proved harmless. Never roll dice, spend
// a resource or mark a once-per-turn feature while deciding on a reaction.
export function hasSecondaryHitEffect({state,actor,action},target,part) {
    const pool=hurlPool(actor,target)
    if (pool && actor.pools?.[pool]>=1) return true
    if ((drainsLife(actor,action) || curseDamage(actor,target)) && !immuneToDamage(target,"necrotic")) return true
    return (addsRadiance(actor,action,part) ||
        ownTurn(state,actor) && riderReady(actor,"divine-strike",state.srdTurn??0)) && !immuneToDamage(target,"radiant")
}

// A preview may only rely on an ally the attacker has actually seen.
// The hit itself continues to use the real, adjacent combatants.
function supportedTarget(ctx,target,preview) {
    const {state,actor}=ctx
    if (preview && ctx.support?.has(target)) return ctx.support.get(target)
    const supported=state.combatants.some(a=>a!==actor && a.team===actor.team && active(ctx,a) &&
        nearby(ctx,a,target,5) && (!preview || !a.hidden && state.world?.previewSight?.(actor,a)!==false))
    if (preview) (ctx.support??=new Map()).set(target,supported)
    return supported
}

function weaponRiders(ctx,target,tags,ranged,advantage,disadvantage,preview,add) {
    const {state,actor}=ctx,turn=state.srdTurn??0
    if (riderReady(actor,"sneak-attack",turn) && !disadvantage &&
        (ranged && !tags.includes("meleeWeapon") || tags.includes("fin") || tags.includes("finesse")) &&
        (advantage || supportedTarget(ctx,target,preview)))
        add("sneak-attack",trainedSneak(actor,Math.ceil(level(actor,"rogue")/2)),6)
    if (target.currentHP<target.maxHP && riderReady(actor,"colossus-slayer",turn))
        add("colossus-slayer",1,8)
    if (ownTurn(state,actor) && riderReady(actor,"divine-strike",turn))
        add("divine-strike",level(actor,"cleric")>=14 ? 2 : 1,8,"radiant")
}

export function tradeSneak(ctx,t,part,mode){
    const {actor,action}=ctx
    if(!knows(actor,"sneak-attack"))return false
    let eligible=false
    const tags=[...action.tags,...part.tags??[]]
    weaponRiders(ctx,t,tags,tags.includes("rwak") || tags.includes("ranged"),
        mode.advantage && !mode.disadvantage,mode.disadvantage && !mode.advantage,true,(key,dice)=>{
            if(key==="sneak-attack" && dice>=2)eligible=true
        })
    return eligible
}

// Only the first attack may earn this value, even for a multi-attack action.
export function expectedWeaponRiders(ctx,target,action,part,mode) {
    const {actor,state}=ctx
    const features=actor.srd?.features
    if (!features || !(features["sneak-attack"] || features["colossus-slayer"] || features["divine-strike"]) ||
        !isWeapon(action) && !isWeapon(part) || target.hidden || state.world?.previewSight?.(actor,target)===false) return 0
    const tags=[...(action.tags??[]),...(part.tags??[])]
    const ranged=tags.includes("ranged") || tags.includes("rwak")
    let total=0
    weaponRiders(ctx,target,tags,ranged,mode.advantage && !mode.disadvantage,
        mode.disadvantage && !mode.advantage,true,(_,dice,sides,type=part.damageType || action.damageType)=>{
            const mean=dice*(sides+1)/2
            total+=state.options.useResistances===false ? mean : adjustDamageForTraits(mean,type,target,
                !part.suppressedWeapon && (magicalAttack(part) || magicalAttack(action)),attackMaterial(part) || attackMaterial(action))
        })
    return total
}

function hitParts(ctx, details) {
    const { target, action, attackPart = action, advantage, disadvantage, critical }=details
    const { actor, state } = ctx
    const result = []
    const add = (formula, type = attackPart.damageType || action.damageType) => result.push({ formula: String(formula), type })
    const tags = [...(action.tags || []), ...(attackPart.tags || [])]
    const ranged = tags.some(tag => ["ranged", "rwak"].includes(tag))
    if(actor.riding && action.srd?.meleeStyle?.mounted && sizeRank(actor.riding)>sizeRank(target))add(2)
    if(ctx.wind || action.srd?.reverse)windDice(ctx,attackPart,add)
    if(ctx.scatter)add(ctx.scatter)
    if(attackPart.bulkyDice)add(attackPart.bulkyDice)
    if(ctx.vineBonus)add(ctx.vineBonus)
    if(ctx.diving)diveHit(ctx,target,attackPart,add)
    if(actor.bloodGift && target.team!==actor.team){
        detach(ctx,actor.bloodGift)
        add(2*actor.level,"necrotic")
    }
    if(target.fireBrand)add(consumeMark(ctx,target,"fireBrand"),"fire")
    if(!ranged && actor.conditions?.length && isWeapon(action)){
        const brave=facesFear(actor,target)
        if(brave)add(brave)
    }
    if (!ranged && tags.includes("mwak")) {
        const flame=effect(actor,"flame-trail")
        if(flame)add(flame.bonus)
        const rite=effect(actor,"divine-eminence")
        if (rite && !antimagicAt(state,actor) && !antimagicAt(state,target)) add(rite.formula,"radiant")
    }
    if(actor.srdEffects?.length && isWeapon(action)){
        const infused=effect(actor,"chromatic-infusion")?.infusion
        if(infused)add(infused.formula,infused.damage)
    }
    if(actor.originBeat?.damage && isWeapon(action))add(actor.originBeat.damage)
    const turn = state.srdTurn ?? 0
    if(actor.srd?.origins){
        if(actor.srd.origins.rules.demoralize)demoralize(ctx,target)
        if(actor.srd.origins.rules.anatomy)anatomicalDamage(ctx,target,add)
        surpriseDamage(ctx,target,add)
        hitTraits(ctx,details,tags,add)
        if(actor.srd.origins.rules["hunter-mark"])hunterHit(ctx,details,add)
        if(actor.srd.origins.rules["hunter-master"])expertHit(ctx,details,add)
        if(isWeapon(action))weaponGifts(ctx,details,tags,add)
    }
    if (curseDamage(actor,target)) add("1d8","necrotic")
    const slayer=foeSlayer(ctx,target)
    if (slayer) add(slayer)
    hurl(ctx,target)
    if (!isWeapon(action) && !isWeapon(attackPart)) {
        return result
    }
    if (actor.srdAttackTurn!==turn) recordAttack(actor,state,action,attackPart)
    if (actor.srd?.monster?.tactic) tacticDamage(ctx,details,add)
    weaponRiders(ctx,target,tags,ranged,advantage,disadvantage,false,(key,dice,sides,type)=>{
        actor.turnRiderUses[key]="srd-"+turn
        if(key==="sneak-attack" && ctx.tradeSneak)dice-=2
        if(dice>0)add(dice+"d"+sides,type)
    })
    const extraDice=critical && actor.srd?.origins ? criticalDice(actor):0
    if (critical && (extraDice || !ranged && (knows(actor,"brutal-critical") || knows(actor,"savage-attacks")))) {
        const sides = /d(\d+)/i.exec(attackPart.damageParts?.[0]?.formula || attackPart.damageFormula || "")?.[1]
        const brutal=knows(actor,"brutal-critical") ? 1+[13,17].filter(n=>level(actor,"barbarian")>=n).length : 0
        const count=extraDice+(ranged?0:brutal+Number(knows(actor,"savage-attacks")))
        if (sides) {
            // Extra dice granted specifically on a critical are not doubled a second time.
            let rolled = 0
            for (let i = 0; i < count; i++) rolled += ctx.roller.die(Number(sides))
            add(rolled)
        }
    }
    if (effect(actor, "divine-favor")) add("1d4", "radiant")
    const size=effect(actor,"enlarge-reduce")
    if (size && !size.duergar && (!tags.includes("unarmed") || tags.includes("naturalWeapon"))) {
        if (size.reduced) details.reduceWeaponDamage=true
        else add("1d4",attackPart.damageParts?.[0]?.type || attackPart.damageType || action.damageType)
    }
    const magic=enchantment(actor,action,"magic-weapon")
    if(actor.srdEffects?.length)enchantHit(ctx,details,ranged,add)
    if (magic) add(magic.bonus)
    if (magic || enchantment(actor,action,"channel-divinity-sacred-weapon")) details.magical=true
    if (effect(actor, "shining-smite")) {
        const smite = effect(actor, "shining-smite")
        add(smite.level + "d6", "radiant")
        detach(ctx, smite)
        target.conditions = target.conditions.filter(c => c.id !== "invisible")
    }
    const limited=!actor.srdOrder || actor.srdOrder.precise
    if (limited && !ranged && knows(actor, "stunning-strike") && !has(target, "stunned") &&
        !target.conditionImmunities.includes("stunned") && usePool(actor, actor.srd.poolKeys["monks-focus"])) {
        const dc = 8 + actor.proficiencyBonus + mod(actor, "wis")
        if (!save({ ...ctx, action }, target, "con", dc) && applyCondition(ctx, target, "stunned", action)) {
            attach({ ...ctx, action }, target, { key: "stunning-strike", condition: "stunned", remaining: 1, expireEnd: true })
        }
    }
    if (keyOf(action) === "flurry-of-blows" && knows(actor, "open-hand-technique")) openHand(ctx,target,action)
    if (limited && knows(actor, "quivering-palm") && tags.some(t => ["unarmed", "martial-arts", "flurry-of-blows"].includes(t)) &&
        actor.srdPalm?.target!==target && usePool(actor, actor.srd.poolKeys["monks-focus"], 3)) {
        attach({ ...ctx, action }, target, { key: "palm-mark", remaining: level(actor, "monk") * 14400 })
    }
    return result
}

function beforeDamage(ctx, details) {
    if (ctx.state.webCount) fireHit(ctx,details)
    let { target, damage: value, action } = details
    if (!value) return value
    if (!details.parts && (action?.damageType==="thunder" && target.srdSilenced ||
        action?.damageType==="psychic" && effect(target,"mind-blank"))) return 0
    if (!details.mitigated && action?.type==="attack") {
        const {multiplier,reduction}=mitigate(ctx,details)
        value=Math.floor((value-reduction)*multiplier)
    }
    if(value>0 && ctx.state.banners)value=Math.max(0,value-bannerRoll(ctx,target,"defend",value))
    if(value>0 && target.guardDice)value=sweepDefense(ctx,target,value)
    if(target.srd?.origins)value=originReduction(ctx,details,value)
    if(value>0 && action?.type==="attack" && ctx.state.originInterceptors?.size)value=intercept(ctx,target,value)
    if(value>0 && ctx.state.whiteMages?.size)value=whiteWard(ctx,target,value)
    if (target.srdHold?.smother) {
        const grip=target.srdHold
        value=transferHalf(ctx,details,value,grip.target,grip.action.srd.transfer)
    } else if (target.srdGuardians && !action.transferred) {
        const guard=boundGuardian(ctx,target)
        if (guard) value=transferHalf(ctx,details,value,guard,guard.srd.monster.guardianBond)
    }
    const form = target.srdForm
    if (form && target.currentHP + target.tempHP <= value) {
        details.formDamage = target.currentHP
        // Giant Insect ends at zero. Only forms such as Polymorph
        // explicitly transfer excess damage to the original hit points.
        value = form.key==="giant-insect" ? target.tempHP : value-details.formDamage
        detach(ctx, form)
    }
    const ward = effect(target, "death-ward")
    if (ward && target.currentHP > 0 && value >= target.currentHP + target.tempHP) {
        value = target.currentHP + target.tempHP - 1
        detach(ctx, ward)
    }
    return value
}

function afterDamage(ctx, { target, damage: value, action, parts, critical, saveMargin }) {
    if (ctx.actor?.srdSwallowed && !action?.environmental) insideDamage(ctx,target,value)
    if(ctx.state.turn?.actor===target && target.srd?.origins?.rules["combat-hardening"])rally({...ctx,actor:target})
    const { actor, state, roller } = ctx
    if(value>0 && (actor.srd?.origins?.rules["element-master"] || target.radiantBrand))
        elementalHit(ctx,{target,action,parts,critical,saveMargin})
    const environmental=action?.environmental
    if (!environmental && actor!==target && value>0 && actor.srdEffects?.length) {
        // Damage from an existing spell need not include a new attack or cast.
        breakSanctuary(ctx)
    }
    if(value>0 && !environmental && target.originDuel && target.originDuel.actor!==actor &&
        target.originDuel.actor.team===actor.team)detach(ctx,target.originDuel)
    if(value>0 && actor.srdEffects?.length)breakHidden(ctx,actor)
    if(value>0 && target.srd?.origins?.rules.cornered)cornered(ctx,target)
    if(value>0 && target.srd?.origins?.rules["fade-away"])fade(ctx,target)
    if (target.srdFeyCharm) feyHarm(ctx,target,true)
    if(target.packLeader && value>0 && !environmental)endTaming(ctx,target)
    if (value>0 && target.srdLured && (environmental || actor!==target.srdLured.actor)) repeatMelody(ctx,target)
    if (value>0 && wardsFor(target)?.cloak) target.displacementLost=true
    if (value>0 && target.srdDisease?.key==="slimy-doom") diseaseHit(ctx,target)
    if (!environmental && target.srd?.elementalKind && value>0) ringDamage(actor,target)
    if(!environmental && actor.srd?.origins?.rules.hinder && value>0)hinder(ctx,target)
    const bond = effect(target, "warding-bond")
    if (action?.type==="attack") recordDefense(state,target,actor)
    if (bond) shareDamage(ctx,bond,action,value,parts)
    if (!environmental && !target.currentHP && actor.team !== target.team && knows(actor, "dark-ones-blessing")) {
        offerTemporaryHP(actor,mod(actor,"cha")+level(actor,"warlock"))
    }
    for (const entry of target.srdEffects || []) {
        if (entry.wakeOnDamage || entry.key==="eyebite" && entry.condition==="unconscious" ||
            ["sleep", "modify-memory", "hypnotic-pattern", "channel-divinity-turn-undead", "channel-divinity-turn-the-unholy"].includes(entry.key) ||
            !environmental && (entry.key==="charm-person" || entry.key==="autumn-step") && actor.team===entry.actor.team) detach(ctx, entry)
        if(entry.key==="origin-dragon-fear" && save({...ctx,actor:entry.actor,action:entry.action},target,"wis"))detach(ctx,entry)
        if (entry.key === "hideous-laughter" || entry.key.startsWith("dominate-")) {
            if (save({ ...ctx, actor: entry.actor, action: entry.action }, target, "wis", entry.action.saveDC, { advantage: entry.key === "hideous-laughter" })) detach(ctx, entry)
        }
    }
    if (environmental || actor.houndOwner || actor === target || actor.team===target.team || !roller) return
    if(target.srd?.origins && (target.srd.origins.rules["telekinetic-reprisal"] || target.srd.origins.rules["giant-legacy"]))
        retaliate(ctx,target,action)
    if(target.srd?.origins?.rules["vengeful-assault"])
        counterStrike(ctx,target,actor,originRule(target,"vengeful-assault"),"Мстительное нападение")
    if (action.type === "attack") adjacentReaction(ctx,target,action,false)
    if (!target.currentHP) return
    if (knows(target, "hellish-rebuke") && canReact(target) && active(ctx, target) && nearby(ctx, target, actor, 60) && canSee(ctx, target, actor)) {
        const prefer=state.options.useAdvantage!==false && knows(target,"heightened-spell") && actor.currentHP>5 && !has(actor,"restrained") &&
            !has(actor,"paralyzed") && !has(actor,"stunned") && !has(actor,"unconscious") && !has(actor,"petrified")
        const use=spendReaction(ctx,target,"hellish-rebuke",prefer && "heightened-spell")
        if (use) {
            const { action, slot } = use
            const key="hellish-rebuke"
            const next={sim:ctx.sim,state,actor:target,action,key,rule:srdRule(key),slot,roller,event:ctx.event,roundStats:ctx.roundStats}
            if (!counter(next,action,slot)) {
                prepareSaves(next,[actor])
                prepareDamage(next,[actor])
                const multiplier=saveMultiplier(next,actor,save(next,actor,"dex",undefined,{half:true}),"dex")
                if (multiplier) damage(next,actor,spellAmount(next,(slot+1)+"d10","fire",actor),"fire",multiplier)
                finishDamage(next)
            }
        }
    }
    if (knows(target, "retaliation") && canReact(target) && active(ctx, target) && nearby(ctx, target, actor, 5)) {
        const pair=ctx.sim.reactionAttack(state,target,actor,null,true)
        if (pair && ctx.sim.consumeAttackReaction(target,pair.action,"Retaliation: "+pair.action.name)) {
            ctx.sim.resolveAttackDamage(state,target,actor,pair.action,roller,ctx.roundStats,pair.attack)
        }
    }
}


function savingThrow(ctx, phase, details) {
    const {ability,mode,roll,bonus,dc}=details
    const { actor, roller } = ctx
    if (phase === "save") {
        let value = ctx.state.originSongs?.size ? -deathSong(ctx) : 0
        if(actor.showDie)value+=useShow(ctx,actor)
        if(actor.nausea)value-=actor.nausea
        if(actor.shockBrand && roller)value-=consumeMark(ctx,actor,"shockBrand")
        if(actor.originSwipe)value+=testAdjustment(ctx,actor)
        if((actor.originOpen || actor.flankPenalty) && ability==="dex")value-=2
        if(actor.cornered)value+=actor.cornered.bonus
        if(ability==="dex" && actor.srd?.origins)value+=shieldBonus(ctx,actor)
        if (effect(actor, "bane")) value -= roller.die(4)
        if ((actor.awakeAtZero || effect(actor, "slow")) && ability === "dex") value -= 2
        return value
    }
    if (mode?.autoFail) return legendarySave(ctx)
    if(actor.srd?.origins?.rules["overcome-fear"] && removeFear(ctx,details))return true
    const inspiration = effect(actor,"bardic-inspiration")
    const bardMax = inspiration ? bardDie(inspiration.actor) : 0
    const luck = actor.srd?.poolKeys?.["dark-ones-own-luck"]
    const luckMax = knows(actor,"dark-ones-own-luck") && actor.pools[luck]>0 ? 10 : 0
    let missing = ability==="death" && roll===1 ? Infinity : dc-roll-bonus
    // A failed save can still change severity. Keep its margin in sync
    // without repeating any of the rolls or resource checks.
    if (effect(actor,"resistance") && missing<=4+bardMax+luckMax) {
        missing -= chance(ctx,actor,"resistance")
        if (details.result) details.result.total=dc-missing
        if (missing<=0) return true
    }
    if (bardMax && missing<=bardMax+luckMax) {
        missing -= chance(ctx,actor,"bardic-inspiration")
        if (details.result) details.result.total=dc-missing
        if (missing<=0) return true
    }
    if (luckMax && missing<=luckMax && usePool(actor, luck)) {
        missing -= roller.die(10)
        if (details.result) details.result.total=dc-missing
        if (missing<=0) return true
    }
    if(ctx.state.banners){
        missing-=bannerRoll(ctx,actor,"resist",missing)
        if(details.result)details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(ctx.state.fieldCommanders?.size){
        missing-=rallyCommand(ctx,actor,missing)
        if(details.result)details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(ctx.state.encouragers?.size){
        missing-=encourage(ctx,details,missing)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(ctx.state.liveCommanders?.size){
        missing-=commandLife(ctx,actor,missing)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(ctx.state.stargazers?.size){
        missing-=starSign(ctx,actor,missing)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(ctx.state.inventors?.size){
        missing-=flash(ctx,actor,missing)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(actor.summonBond){
        missing-=commandLive(ctx,actor,missing)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(actor.rootPouch){
        missing-=usePouch(ctx,actor,missing)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(actor.srd?.origins || actor.originWrit){
        missing-=improveRoll(ctx,actor,missing,"save",ability)
        if(details.result && Number.isFinite(missing))details.result.total=dc-missing
        if(missing<=0)return true
    }
    if(actor.srd?.origins && ["int","wis","cha"].includes(ability) && expend(actor,originRule(actor,"mage-slayer")))return true
    if (ability==="dex" && actor.srd?.wards?.evasionRing && evade(ctx)) return true
    if (ability!=="death" && 20+bonus<dc) return legendarySave(ctx)
    if (actor.srd?.origins?.rules["fighter-resolve"] &&
        (details.repeatCondition ?? details.action?.conditionPayload?.id ??
            details.action?.srd?.control ?? srdRule(keyOf(details.action))?.condition)==="frightened"){
        const second=roller.d20(mode)
        if(details.result)details.result.total=second+bonus
        if(second+bonus>=dc)return true
    }
    if (knows(actor, "indomitable") && usePool(actor, actor.srd.poolKeys.indomitable) ||
        knows(actor, "disciplined-survivor") && usePool(actor, actor.srd.poolKeys["monks-focus"])) {
        const second=roller.d20(mode)
        if (details.result) details.result.total=second+bonus
        if (ability!=="death") return second+bonus>=dc || legendarySave(ctx)
        details.reroll=second
        return second===20 || second!==1 && second+bonus>=dc
    }
    return legendarySave(ctx)
}



function escape(ctx) {
    const {actor,sim,state}=ctx
    const entry=effect(actor,"maze") ?? actor.srdEffects?.find(e=>e.escape && (!e.condition || has(actor,e.condition)))
    if (!entry) {
        const hold=effect(actor,"grapple") ?? actor.chainTether
        if (directiveFor(actor)) return
        if (!hold) return state.originTethers?.size ? freeAlly(ctx) : undefined
        const fight=actor.actions.some(a=>a.actionSlot==="action" && (a.type==="attack" || a.tags.includes("spell")) &&
            sim.isActionAvailable(a,state.options,actor) && sim.canTarget(state,actor,hold.actor,a))
        if (has(actor,"restrained") || actor.currentHP*4<=actor.maxHP || !fight) {
            if (hold.tendril && cutWeb(ctx,hold) || escapeHold(ctx)) return hold
        }
        return
    }
    if(entry===actor.glued){detach(ctx,entry);return entry}
    if (entry.wind) return escapeWind(ctx,entry)
    if (entry.webHP && cutWeb(ctx,entry)) return entry
    const dc=entry.action.saveDC
    let success
    if (entry.handGrip) success=objectContest(ctx,entry.handGrip.hand,actor,{escape:true})
    else if (entry.escape==="maze") {
        success=["minotaur","goristro"].includes(actor.srd?.identifier ?? kind(actor)) || check(ctx,actor,"int",20,{opponent:entry.actor})>=20
    } else if (entry.escape==="wis-save") {
        success=save({...ctx,actor:entry.actor,action:entry.action,castSaves:entry.castSaves},actor,"wis",dc)
    } else {
        const ability=entry.escape==="physical" && mod(actor,"dex")>mod(actor,"str") ? "dex":"str"
        success=check(ctx,actor,ability,dc,{opponent:entry.actor})>=dc
    }
    actor.actionUses.Escape=(actor.actionUses.Escape || 0)+1
    sim.log(state,actor.name+" — попытка освободиться от "+entry.action.name+(success?" ✓":" ×"))
    sim.emit(state,"escape",actor,{action:entry.action.name,success})
    if (success) detach(ctx,entry)
    return entry
}

function triggerZones(ctx, phase) {
    const { actor, state } = ctx
    if (!state.srdZones?.length) return
    if (phase==="move") moveLinkedZones(ctx)
    if(phase==="move" && state.spellAuras?.size)for(const {entry} of state.spellAuras)
        if(entry.zone?.wardingWind && (entry.actor===actor || actor.light?.flame))clearWind(ctx,entry)
    for (const entry of state.srdZones) {
        if (entry.removed || !entry.rule?.when || !entry.occupants) continue
        const { rule, key, action } = entry
        if (effectSuppressed(actor,entry)) continue
        const present = !actor.srdIsolated && inside(state, entry, actor)
        if (!present && key==="moonbeam") entry.locked?.delete(actor.id)
        if (!present && key==="web") {
            const caught=effect(actor,"web-caught")
            if (caught?.fieldId===entry.id) detach(ctx,caught)
        }
        const contact=entry.zone.band ? bandContact(ctx,entry,phase,present) : present
        const entered = contact && !entry.occupants.has(actor.id)
        if (key==="spike-growth" && (!present || ctx.movedFeet===0)) entry.travel?.delete(actor.id)
        if (present) entry.occupants.add(actor.id)
        else entry.occupants.delete(actor.id)
        if (!contact || actor.dead) continue
        const onEntry = phase === "move" && entered && !["flaming-sphere","dust-devil","stinking-cloud"].includes(key)
        if (onEntry && key==="web" && state.turn && state.turn.actor!==actor) continue
        if (rule.when !== phase && !onEntry) continue
        if(entry.glue){glueSave(ctx,entry);continue}
        if (entry.overlaps && entry.overlaps.find(e=>!e.removed && !e.zone.exempt?.includes(actor.id) &&
            (e===entry || inside(state,e,actor)))!==entry) continue
        if (rule.when!=="move") {
            const stamp=(state.srdTurn ?? 0)*3+(phase==="start"?1:phase==="end"?2:0)
            if (entry.triggered.get(actor.id)===stamp) continue
            entry.triggered.set(actor.id,stamp)
        }
        let triggers=1
        if (key==="spike-growth") {
            entry.travel ??= new Map()
            const feet=(entry.travel.get(actor.id) ?? 0)+(ctx.movedFeet ?? state.world?.grid?.feet ?? 5)
            triggers=Math.floor((feet+1e-7)/5)
            entry.travel.set(actor.id,Math.max(0,feet-triggers*5))
        }
        const next={...ctx,actor:entry.actor,action,key,rule,castDamage:entry.castDamage,castSaves:entry.castSaves,
            slot:entry.level,up:entry.level-action.spellLevel,concentrationId:entry.concentrationId}
        for (let i=0;i<triggers && !actor.dead && !entry.removed;i++) zoneTrigger(next,entry,actor,phase)
    }
}

function repeatSave(ctx, entry) {
    const { target, key, action, actor } = entry
    const next = { ...ctx, actor, action, castSaves:entry.castSaves, castDamage:entry.castDamage }
    const options=action.srd?.terrifyingSight ? {action,disadvantage:!actor.dead && !actor.excluded && canSee(next,target,actor)} : undefined
    const success = save(next, target, entry.repeatSave, action.saveDC, options)
    if (key === "flesh-to-stone") {
        entry.successes = (entry.successes || 0) + Number(success)
        entry.failures = (entry.failures || 0) + Number(!success)
        if (entry.failures === 3) {
            target.conditions = target.conditions.filter(c => c.id !== "restrained" || c.sourceActionId !== action.id)
            applyCondition(next, target, "petrified")
            entry.condition = "petrified"
            entry.repeatSave = null
            if (entry.indigo) {
                entry.condition=""
                detach(ctx,entry)
            }
        }
        if (entry.successes === 3) detach(ctx, entry)
    } else if (success) detach(ctx, entry)
    else if (key === "phantasmal-killer" || key === "weird") {
        const dice=key==="weird" ? 4 : entry.level || 4
        damage(next,target,spellAmount(next,dice+"d10","psychic",target),"psychic")
    }
}

function expireEntry(ctx,entry) {
    if (--entry.remaining>0) return
    if (entry.onExpire) return entry.onExpire(ctx,entry)
    if (entry.key==="wall-of-stone" && entry.zone?.sections) return permanentStone(entry)
    if (entry.key==="flesh-to-stone" && entry.condition==="petrified") entry.condition=""
    detach(ctx,entry)
}

// Preserve the former initiative slot only for existing timers. A traveler
// cannot act, trigger start-of-turn powers, or grant legendary actions.
function expireAbsent(ctx) {
    const pending=ctx.actor.srdDeferredTimers
    for (const entry of pending) {
        if (!entry.removed) expireEntry(ctx,entry)
        if (entry.removed) pending.delete(entry)
    }
    if (!pending.size) delete ctx.actor.srdDeferredTimers
}

function boundary(ctx, phase) {
    const { actor, state, roller } = ctx
    if (phase==="start") {
        state.srdTurn=(state.srdTurn || 0)+1
        if(actor.concentration?.waitingSpell)ctx.sim.endConcentration(state,actor,{reason:"никто не поддержал"})
        if(actor.srd?.infusion?.mode==="boots")actor.infusionTrail=actor.position?[{...actor.position}]:[]
        if(actor.oathCover || actor.originGrowth?.mode==="heroism")oathStart(ctx)
        if(actor.srdAbsorbNext){
            actor.srdAbsorbReady=actor.srdAbsorbNext
            delete actor.srdAbsorbNext
        }
        if(actor.currentHP===0 && !actor.dead && state.spellAuras?.size){
            const caster=spellAura(actor,"aura-of-life")
            if(caster)heal({...ctx,actor:caster},actor,1)
        }
        if(actor.srd?.origins?.rules["iron-will"])ironWill(ctx)
        if(actor.originHunt)hunterTurn(ctx)
        if(actor.srd?.origins?.rules["swift-action"])swiftStart(ctx)
        if(actor.originOneHand)delete actor.originOneHand
        if(actor.originBonuses)actor.originBonuses.clear()
        if(actor.srd?.origins?.rules["dual-wielder"]){
            chooseStance(actor)
            actor.dualStarted=false
        }
        if(actor.srd?.origins?.rules["polearm-master"])poleStart(actor)
        if(actor.srd?.origins?.rules["combat-hardening"])rally(ctx)
        if(actor.originBarbs || actor.srd?.origins?.rules["reptile-regeneration"])heritageTurn(ctx)
        if (actor.srdStomach || actor.srdSwallowed) stomachStart(ctx)
        if (actor.srd?.monster?.tactic) actor.pools[actor.srd.monster.tactic.pool]=1
        if (actor.srdWounds) bleed({...ctx,event:srdEvent})
        if (actor.srdBurn) burnTurn(ctx,phase)
        if (actor.srdHold?.whelm) whelmTurn(ctx)
        if (actor.srdSmother) {
            const grip=actor.srdSmother
            damage({...ctx,actor:grip.actor,action:grip.action},actor,roller.roll(grip.action.srd.crush),"bludgeoning")
        }
        if (actor.srdBrokenTendrils || actor.srdBrokenTendrils==null && actor.srd?.tendrilsSpent)
            actor.srdBrokenTendrils=(actor.srdBrokenTendrils??actor.srd.tendrilsSpent)-1
        if (state.srdHags?.size || actor.srdAverted?.size) seeHags(ctx)
        if (actor.displacementLost) actor.displacementLost=false
        if (wardsFor(actor)?.stabilize && !actor.dead && actor.lifeState==="unstable" && !actor.currentHP) {
            actor.lifeState="stable"
            actor.deathSuccesses=actor.deathFailures=0
            ctx.sim.log(state,actor.name+" — Медальон затягивающихся ран стабилизировал владельца")
        }
    }
    if (state.world?.hasWater || actor.srdWhelm || actor.srdSmother || actor.srdBreath) breath(ctx,phase)
    if(phase==="end" && state.stoppedByGuard?.size){
        for(const t of state.stoppedByGuard)delete t.originGrounded
        state.stoppedByGuard.clear()
    }
    if(phase==="end" && actor.reverseWeapon)delete actor.reverseWeapon
    if(phase==="start" && actor.whirlEscape)delete actor.whirlEscape
    if(phase==="start" && actor.guardDice && actor.guardDice.until<=state.round)delete actor.guardDice
    if(phase==="end" && actor.coveringFire)delete actor.coveringFire
    if(phase==="end" && actor.originSidearm)delete actor.originSidearm
    if(phase==="end" && (actor.originAim || actor.originWeak))expirePrecision(ctx)
    if(phase==="end" && actor.srdAbsorbReady)delete actor.srdAbsorbReady
    if(phase==="end" && actor.luckLent!=null && state.srdTurn!==actor.luckLent)delete actor.luckLent
    if (phase==="end" && actor.srdLured) repeatMelody(ctx,actor)
    if (phase === "end" && actor.srdCasting && actor.srdCasting.lastRound < state.round) detach(ctx, actor.srdCasting)
    if (state.srdEffects?.size) for (const entry of state.srdEffects) entry.onPhase?.(ctx, phase, entry)
    if (phase==="move" && actor.srdStomach) moveStomach(ctx)
    if (phase==="end" && state.srdDigestion) stomachEnd(ctx)
    if (phase==="move" && (state.srdAntimagic?.size || state.srdWaitingSpace?.size)) {
        updateSummons(ctx,actor)
        if (state.srdAntimagic?.size) syncMobility(ctx,actor)
        if (actor.srdSuppressed) return
    }
    if (phase==="start" || phase==="move") recognize(ctx)
    if (phase === "start") {
        if (actor.srdSlain) raiseSlain(ctx)
        if (actor.srdNightCall && !actor.srdNightCall.pack) packArrives(ctx)
        if (effect(actor,"freedom-of-movement") && active(ctx,actor)) freeFromRestraints(ctx,detach)
        const confused=confusionTurn(ctx)
        // Scene turns decide after movement, when line of effect and actual targets are known.
        if (!confused && !actor.srdOrder && !state.world && active(ctx, actor) && knows(actor, "action-surge") && !actor.srdSlowed && !directiveFor(actor) && usePool(actor, actor.srd.poolKeys["action-surge"])) actor.actionSlotsRemaining++
        if (active(ctx, actor) && knows(actor, "survivor") && actor.currentHP <= actor.maxHP / 2) heal(ctx, actor, 5 + mod(actor, "con"))
        if (state.round === 1 && knows(actor, "perfect-focus") && !actor.pools[actor.srd.poolKeys["monks-focus"]]) actor.pools[actor.srd.poolKeys["monks-focus"]] = 4
        if (state.round === 1 && knows(actor, "superior-inspiration") && !actor.pools[actor.srd.poolKeys["bardic-inspiration"]]) actor.pools[actor.srd.poolKeys["bardic-inspiration"]] = 1
    }
    if (phase === "move") {
        if (actor.srdBurn) burnTurn(ctx,phase)
        if (actor.srdTimeStop) checkTimeDistance(ctx)
        if (state.srdZones?.some(e => e.key === "silence")) actor.srdSilenced = state.srdZones.some(e => e.key === "silence" && inside(state, e, actor))
        if (state.srdCountercharms?.has(actor) && !canPerform(ctx,actor)) interruptCountercharm(state,actor)
        if (actor.srdSilenced && actor.srdSong) actor.srdSong.stop()
        if (actor.srdBonds?.size || actor.srdEffects?.length) checkBonds(ctx)
    }
    if (phase !== "move" && state.srdEffects?.size) {
        for (const entry of [...state.srdEffects]) {
            if (entry.removed) continue
            const key = entry.key
            const activeHere=!effectSuppressed(entry.target,entry)
            if (activeHere && entry.target === actor && phase === "end") {
                if (key==="intimidating-presence" && (!nearby(ctx,entry.actor,actor,60) || !canSee(ctx,entry.actor,actor))) {
                    detach(ctx,entry)
                    continue
                }
                if (entry.repeatSave && (!["fear"].includes(key) || !canSee(ctx, actor, entry.actor))) repeatSave(ctx, entry)
                if (entry.delayed) {
                    const next={...ctx,actor:entry.actor,action:entry.action,castDamage:entry.castDamage}
                    damage(next,actor,spellAmount(next,entry.delayed,"acid",actor),"acid")
                    detach(ctx, entry)
                }
            }
            if (activeHere && phase==="start" && entry.actor===actor && key==="earthbind")earthboundDescent(ctx,entry)
            if (activeHere && phase === "start" && entry.target === actor) {
                if (key === "heroism" && entry.actor.srd.mod > actor.tempHP) {
                    offerTemporaryHP(actor,entry.actor.srd.mod,entry)
                }
                if (key === "regenerate") heal({ ...ctx, actor: entry.actor }, actor, 1)
                if (key==="vrock-spores" && has(actor,"poisoned"))
                    damage({...ctx,actor:entry.actor,action:entry.action},actor,roller.roll(entry.action.srd.formula),"poison")
                if (entry.blocksReactions) lockReactions(actor)
            }
            if (phase === "start" && key === "holy-nimbus" && !effectSuppressed(entry.actor,entry,actor) && actor.team !== entry.actor.team && actor.team!=="neutral" &&
                !actor.srdIsolated && !entry.actor.srdIsolated && (state.world?.brightFrom?.(entry.zone,actor) ?? nearby(ctx, entry.actor, actor, 30))) {
                damage({ ...ctx, actor: entry.actor, action: entry.action }, actor, 10, "radiant")
            }
            if (durationOwner(entry) !== actor || entry.removed || entry.createdTurn === state.srdTurn) continue
            if ((entry.expireEnd || entry.expireOnTarget) ? phase !== "end" : phase !== "start") continue
            expireEntry(ctx,entry)
        }
    }
    if(actor.gruumsh)gruumshBoundary(ctx,phase)
    if(phase==="start" && state.originVortices?.size)vortexTurn(ctx)
    triggerZones(ctx, phase)
}

// Shaking an ally uses a normal action, even if several creatures share one spell.
function wakeAlly(ctx) {
    const { actor, state, sim } = ctx
    for (const entry of state.srdWakeable) {
        const target = entry.target
        if (target === actor || actor.team !== target.team || !target.currentHP || target.dead ||
            target.engaged === false || !canSee(ctx, actor, target) || !nearby(ctx, actor, target, 5)) continue
        sim.consumeAction(actor, { name: "Привести в чувство", actionSlot: "action", tags: [] })
        detach(ctx, entry)
        sim.emit(state, "action", actor, { name: "Привести в чувство", targetId: target.id })
        sim.log(state, actor.name + " приводит в чувство " + target.name)
        return true
    }
    return false
}

export function srdEvent(ctx, phase, details = {}) {
    const { actor, state, roller } = ctx
    const { target, action } = details
    if (!actor) return phase === "beforeDamage" ? details.damage : 0
    if (phase==="touchImage") return touchImage(ctx,details.entry)
    if (phase==="investigateImage") return investigateImage(ctx,details.entry)
    if (phase==="damageImage") return damageImage(ctx,details)
    if (phase==="coverLight") return coverLight(ctx,details)
    if (phase==="attackHand") return attackHand(ctx,details)
    if (phase==="breakHand") return breakHand(ctx,details.action)
    if (phase==="attackWall") return attackWall(ctx,details)
    if (phase==="breach") return breach(ctx)
    if (phase==="rollSphere") return rollGlobe(ctx,details.position)
    if (phase==="carrySphere") return carryGlobe(ctx,target)
    if (phase==="aidSphere") return aidGlobe(ctx)
    if (phase==="teleport") return canExitCage({...ctx,event:srdEvent},actor,details.position)
    if (phase==="absent") return expireAbsent({...ctx,event:srdEvent})
    if (phase==="drop") {
        if(actor.hatedBy?.size && !actor.currentHP)hatredDrop({...ctx,event:srdEvent})
        if(actor.chainTether && !actor.currentHP)detach(ctx,actor.chainTether)
        if(actor.chainHold)detach(ctx,actor.chainHold)
        if (state.originSongs?.size && effect(actor,"origin-war-song"))detach(ctx,effect(actor,"origin-war-song"))
        if(actor.dead && actor.originBat)detach(ctx,actor.originBat)
        if(actor.dead)witnessDeath(ctx)
        if (actor.srdSong) actor.srdSong.stop()
        if (actor.dead && actor.srdLured) detach(ctx,actor.srdLured)
        if (state.srdLeaders?.has(actor)) detach(ctx,effect(actor,"leadership"))
        if (actor.dead && actor.srdNightCall) dismissPack(ctx)
        if (actor.srdPossessed && actor.currentHP<=0) detach(ctx,actor.srdPossessed)
        if (actor.srdGhostHost && actor.currentHP<=0) detach(ctx,actor.srdGhostHost)
        if (actor.dead && (actor.srdSwallowed || actor.srdStomach)) stomachDrop(ctx)
        if (actor.dead && actor.srdWounds) closeWounds(state,actor)
        if (actor.dead && state.srdHands?.size) for(const entry of state.srdHands) entry.onPhase?.(ctx,phase)
        if (actor.dead && state.srdWaitingSpace?.size) updateSummons(ctx,actor)
        if (actor.srdCharmed || actor.srdFeyCharm || actor.srd?.monster?.horror) feyDrop(ctx)
        if (actor.srd?.monster?.burst || actor.srdEffects?.length) monsterDrop({...ctx,event:srdEvent})
        if (state.huntersMarks && actor.currentHP<=0){
            markDropped(state,actor)
            const owner=state.turn?.actor
            if(owner?.concentration?.hex?.targetId===actor.id)moveHex(ctx.sim,state,owner)
        }
        if ((actor.flying || actor.srdClimbing) && !actor.dead) checkFlight({...ctx,event:srdEvent,roundStats:ctx.roundStats ?? ctx.sim.createRoundStats(state)},actor)
        if (actor.srdBonds?.size) checkBonds(ctx)
        syncControl(state)
        endSacredWeapon(ctx,actor)
        return equipmentEvent(ctx,phase)
    }
    if (phase === "concentrationEnd") {
        const id = details.concentrationId ?? actor.concentration?.id
        const falls=[]
        ctx={...ctx,falls,event:srdEvent}
        if (id) for (const entry of state.srdEffects ?? []) {
            if (entry.concentrationId !== id) continue
            if (entry.onConcentrationEnd) entry.onConcentrationEnd(ctx, entry)
            else detach(ctx, entry)
        }
        if (falls.length) settleFalls({...ctx,roller:ctx.roller ?? state.roller,roundStats:ctx.roundStats ?? ctx.sim.createRoundStats(state)},falls)
        return
    }
    if (phase === "escape") return escape({...ctx,event:srdEvent})
    if (phase === "wakeAlly") return wakeAlly(ctx)
    if (phase === "counter") return counter(ctx, action, details.slot)
    // A missed Acid Arrow still resolves half damage. Report it only there.
    if ((phase==="miss" && keyOf(action)!=="acid-arrow" || phase==="hitWithoutDamage" || phase==="hostile") &&
        target?.srdFeyCharm && !action?.environmental)
        feyHarm({...ctx,event:srdEvent},target)
    if(phase==="miss" && actor.gruumsh?.curse===5)gruumshMiss(ctx)
    if (phase === "miss") return adjacentReaction(ctx,target,action,true,details.attackPart)
    if (phase === "hitWithoutDamage") {
        recordDefense(state,target,actor)
        return adjacentReaction(ctx,target,action,false,details.attackPart)
    }
    if (phase === "start" || phase === "end" || phase === "move") {
        if(state.hotZones?.size && phase!=="end")heatBoundary({...ctx,event:srdEvent},phase)
        if(phase==="start" && actor.provoked)checkTaunt(ctx)
        if(phase==="start" && actor.brawling && actor.brawling.remaining>1)brawlBoundary(ctx,actor,true)
        if(actor.chainHold)releaseChain(ctx,actor.chainHold)
        if(actor.chainTether)releaseChain(ctx,actor.chainTether)
        if(phase==="start" && actor.chainTether?.vines){
            const hold=actor.chainTether
            damage({...ctx,actor:hold.actor,action:hold.action,event:srdEvent},actor,hold.actor.level,"poison")
        }
        if(phase!=="move" && strideTurn(actor,phase))checkFlight({...ctx,event:srdEvent},actor)
        if(actor.srd?.origins){
            if(phase==="start" && actor.srd.origins.rules["brute-weapon"])bruteTurn(actor)
            clearPosture(actor,phase)
            movementBoundary(ctx,phase)
            if(phase==="move" && actor.disengaged)firePassage({...ctx,event:srdEvent})
            senseBoundary(ctx,phase)
        }
        if(phase==="start" && (actor.srdHold || actor.srdEffects?.length))contactTurn({...ctx,event:srdEvent})
        if(phase==="start" && actor.srd?.origins && (actor.srdHold || actor.seizable || actor.brawled))gripTurn({...ctx,event:srdEvent})
        if(phase==="start" && state.originMagma?.size)lavaTurn({...ctx,event:srdEvent})
        if(phase==="start" && actor.srdEffects?.length)sear({...ctx,event:srdEvent})
        if(phase==="end" && actor.fadingFlame)fadingDamage({...ctx,event:srdEvent})
        if(phase==="end" && actor.returningAxes)returnAxes(actor)
        if(phase==="end" && actor.srd?.origins?.rules["stone-guard"])defensiveLayer(ctx)
        if(phase==="end" && actor.srd?.origins?.rules.revelation)formEnd({...ctx,event:srdEvent})
        if(phase==="end" && actor.srdEffects?.length)repeatPoison({...ctx,event:srdEvent},actor)
        if (phase==="end" && (actor.srdRaging || actor.srdRageActivity)) ctx.sim.finishRageTurn(state,actor)
        syncControl(state)
        equipmentEvent(ctx, phase, details)
        if (phase === "move" && effect(actor, "one-with-shadows")) detach(ctx, effect(actor, "one-with-shadows"))
        boundary({ ...ctx, event: srdEvent }, phase)
        if(state.flanks && phase!=="end")flankBoundary(ctx,phase)
        if(phase==="start" && state.polearms)poleEntry({...ctx,event:srdEvent})
        if(phase!=="move" && (state.originSongs?.size || actor.originBeat))songTurn(ctx,phase)
        return
    }
    if (phase==="prismReach") return prismReach(ctx,details)
    if (phase === "attackMode") {
        if (target && actor.team!==target.team && knows(actor,"rage")) actor.srdRageActivity=true
        if(actor.bruteAttacked===false && state.turn?.actor===actor)actor.bruteAttacked=true
        recordAttack(actor,state,action,details.attackPart)
        if(actor.originGrowth?.mode==="desert" && ctx.roller)desertWind({...ctx,event:srdEvent},target)
        if(actor.srd?.origins?.rules["flame-trail"])kindle({...ctx,action},details.attackPart)
        endConcealment(ctx,true)
        equipmentEvent(ctx, phase, details)
    }
    if(phase==="saveMode" && details.caster?.srdEffects?.length && ctx.roller)breakHidden(ctx,details.caster)
    if (phase === "attackMode" || phase === "saveMode") return mode(ctx, phase, details)
    if (phase === "save" || phase === "saveFailed") return savingThrow(ctx, phase, details)
    if (phase === "attackMitigation") return mitigate(ctx,details)
    if (phase === "beforeDamage") return beforeDamage(ctx, details)
    if (phase === "afterDamage") return afterDamage({ ...ctx, event: srdEvent }, details)
    if (phase === "attack") {
        const next={...ctx,event:srdEvent}
        if (keyOf(action)==="shocking-grasp") blockReactions(attach({...next,action},target,{expireStartTarget:true,remaining:1}))
        if (target.srdEffects?.length) onMeleeHit(next,target,action)
        return [...hitParts(next, details), ...equipmentEvent(next, phase, details)]
    }
    if (phase === "attackBonus") {
        let bonus = effect(actor, "bane") ? -roller.die(4) : 0
        if(actor.provoked)bonus+=tauntBonus(actor,target)
        if(actor.originHatred?.foe===target && !actor.originHatred.rage)bonus+=Math.floor(actor.proficiencyBonus/2)
        if(actor.showDie)bonus+=useShow(ctx,actor)
        if(actor.nausea)bonus-=actor.nausea
        if(actor.psychicBrand)bonus-=consumeMark(ctx,actor,"psychicBrand")
        if(actor.stonePenalty){
            bonus-=actor.stonePenalty.actor.proficiencyBonus
            detach(ctx,actor.stonePenalty)
        }
        if(target?.stoneVulnerable){
            bonus+=target.stoneVulnerable.actor.proficiencyBonus
            detach(ctx,target.stoneVulnerable)
        }
        if(actor.originSwipe)bonus+=testAdjustment(ctx,actor)
        if(actor.cornered)bonus+=actor.cornered.bonus
        if(actor.roseVoice)bonus+=roller.die(4)
        if(actor.gruumsh?.blessing===1)bonus+=2
        if(actor.srd?.origins?.rules["firearm-master"] && action.tags?.includes("firearm") && isWeapon(action)){
            const rounds=actor.preparedShots??=new Map()
            const id=action.sourceId||action.id
            if(!rounds.has(id))rounds.set(id,state.round)
            if(state.round-rounds.get(id)<10)bonus++
        }
        if(actor.srdHold && action.tags?.includes("twoHanded") && !originRule(actor,"trunk") && originRule(actor,"grapple-bonus"))bonus-=2
        if (isWeapon(action)) bonus += (actor.originBeat?.attack||0) + (enchantment(actor,action,"magic-weapon")?.bonus || 0) +
            (enchantment(actor,action,"channel-divinity-sacred-weapon")?.bonus || 0) + (enchantment(actor,action,"elemental-weapon")?.bonus || 0)
        if (target.srdDefense && target.srdDefense.turn===state.srdTurn && target.srdDefense.sources.has(actor.id)) bonus-=4
        if (details.d20===1 || details.d20===20 || details.automatic) return bonus
        if(action.srd?.mastery==="axe")bonus+=axePressure(ctx,target,details.margin+bonus)
        const inspiration = effect(actor,"bardic-inspiration")
        if (details.margin+bonus<0) bonus+=foeSlayer(ctx,target,-details.margin-bonus)
        const margin = details.margin + bonus
        if (inspiration && (details.margin == null || (margin<0 && -margin<=bardDie(inspiration.actor))))
            bonus += chance(ctx,actor,"bardic-inspiration")
        if((actor.srd?.origins || actor.originWrit) && details.margin+bonus<0)bonus+=improveRoll(ctx,actor,-details.margin-bonus,"attack")
        if(actor.bloodGift && details.margin+bonus<0)bonus+=giftAttack(ctx,details.margin+bonus)
        if(state.banners && details.margin+bonus<0)bonus+=bannerRoll(ctx,actor,"inspire",-details.margin-bonus)
        const hitBy = details.margin + bonus
        return bonus - cuttingWords(ctx,target,hitBy)
    }
    if (phase === "preventHit") {
        const image = effect(target, "mirror-image")
        if (image && !actor.ignoresIllusions && canSee(ctx, actor, target) &&
            !(actor.senses?.truesight>0 && ctx.sim.distance(ctx.state,actor,target)<=actor.senses.truesight) &&
            roller.d20() >= [0, 11, 8, 6][image.images]) {
            if ((details.automatic || details.attackTotal >= 10 + mod(target, "dex")) && !--image.images) detach(ctx, image)
            return true
        }
        if(actor.duped && protectFriend(ctx,details))return true
        if (!details.automatic && state.originWings?.size && guardWings(ctx,details))return true
        if (!details.automatic && state.holyGuards && holyShield(ctx,details))return true
        if (!details.automatic && target.srd?.origins?.rules.parry && parry(ctx,details,true)) return true
        if (!details.automatic && target.srd?.monster?.parry && parry(ctx,details)) return true
        if (target.srd?.origins?.rules["ash-shield"] && defendAsh(ctx,details))return true
        if (target.srdGuardians) return guardianShield(ctx,details)
    }
    return false
}
