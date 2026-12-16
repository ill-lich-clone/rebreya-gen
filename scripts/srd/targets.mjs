import {wardsFor} from "./protective-items.mjs"
import {share} from "../origins/rounding.mjs"
import {willingToReplace} from "../origins/casters.mjs"
import {resistsCondition} from "../origins/fear.mjs"
import {gripSize} from "../origins/grip.mjs"
import {hasHitDie} from "../origins/hit-dice.mjs"
import {crownVictim} from "../origins/compulsion.mjs"
import {withinAura} from "../origins/auras.mjs"
import {isWeapon} from "./core.mjs"
import {originScore,originTargets} from "../origins/actions.mjs"
import {monsterFieldTargets,fieldScore} from "./monster-fields.mjs"
import {supportScore,supportTargets} from "./monster-support.mjs"
import {gripTargets} from "./monster-grips.mjs"
import {canCallPack,spiritTargets} from "./monster-arrivals.mjs"
import {canPossess,inTurningRange} from "./ghost-possession.mjs"
import {controlTarget} from "./monster-control.mjs"
import {canPerform,worthPerforming} from "./countercharm.mjs"
import {lampScore} from "./lantern.mjs"
import {visionScore} from "./vision-items.mjs"
import {pulseTargets,pulseScore} from "./monster-pulses.mjs"
import {planMonsterTransfer} from "./monster-teleport.mjs"
import {itemTargets,pearlScore} from "./active-items.mjs"
import {swallowScore,swallowTargets} from "./swallow.mjs"
import {concealmentScore,wispRadius} from "./monster-concealment.mjs"
import {areaControl,canAffectControl,controlPlacement} from "./area-control.mjs"
import {breathScore,breathTargets} from "./dragon-breath.mjs"
import {glareTargets,glareScore} from "./monster-glare.mjs"
import {presenceTargets,presenceScore} from "./monster-presence.mjs"
import {coating,venomScore} from "./marked-weapons.mjs"
import {toggledGear,validMobility,mobilityScore} from "./mobility-gear.mjs"
import {handTargets} from "./arcane-hand.mjs"
import {validHood,hoodScore} from "./stealth-items.mjs"
import {susceptible,validDisease} from "./contagion.mjs"
import {allowAlteration,alterationScore} from "./alter-self.mjs"
import {sizeObject,sizeTargets,validSizeChoice} from "./size-change.mjs"
import {quakeTargets} from "./earthquake.mjs"
import {plantTargets} from "./plants.mjs"
import {sensoryCantrip,sensoryChoice,cancelChoice,rallyChoice} from "../combat/sensory-cantrips.mjs"
import {fetchOrder} from "../combat/helper-orders.mjs"
import {insectTargets,dismissInsect} from "./giant-insect.mjs"
import {changedShapes} from "./form-groups.mjs"
import {polymorphGroup,preferThreats,reserveBodies} from "./beast-forms.mjs"
import {linkedHound,planHound} from "./faithful-hound.mjs"
import {prioritizeEnhancement,validEnhancement} from "./enhance-ability.mjs"
import {gazeTarget,freeCharm} from "./monster-fey.mjs"
import {whirlwindTargets} from "./djinni-whirlwind.mjs"
import {bodyScore,bodyTargets} from "./elemental-actions.mjs"
import {planBlink,duergarScore} from "./monster-powers.mjs"
import {underwater} from "../scene/water.mjs"
import {dimensionPlan} from "./dimension-door.mjs"
import {canStopRegeneration} from "./monster-traits.mjs"
import {canDrink,drinkScore} from "./potions.mjs"
import {controlsFire,doorChoice,fireChoice} from "../combat/scene-interactions.mjs"
import {canEat,hasBerries,needBerries} from "./goodberry.mjs"
import {doubleTargets,directDouble,isDouble} from "./illusory-double.mjs"
import {imageTargets,visualSpell} from "./illusions.mjs"
import {prioritizeShapechanger} from "./detection.mjs"
import {danceTargets} from "./dancing-lights.mjs"
import {bladeLight} from "./magic-weapons.mjs"
import {sourceTargets,lightBenefit,screenUseful} from "./light-sources.mjs"
import {layerTarget} from "./prism-layers.mjs"
import {validPrism} from "./prismatic.mjs"
import {bandWall,validBand,supportedBand} from "./wall-effects.mjs"
import {stoneDeck} from "./stone-deck.mjs"
import {wallPath} from "./wall-layout.mjs"
import {stoneSupport} from "./structures.mjs"
import {globeTargets} from "./resilient-globe.mjs"
import {forceTarget} from "./force-fields.mjs"
import {chooseDispel,dispellable} from "./dispelling.mjs"
import {blockedByMoon,fieldTargets} from "./moving-fields.mjs"
import {dispersionDelay} from "./weather.mjs"
import {drowning} from "../scene/water.mjs"
import { hitPointPool } from "./hit-point-pool.mjs"
import { formulaValue } from "../combat/formula.mjs"
import { dice } from "./spell-damage.mjs"
import {master} from "../combat/master-tactics.mjs"
import { controlValue,rankSpellTargets,targetedRule,damageValue, directValue, handValue, healingValue, missileValue, prioritizeSpellAttacks, resourceWeight } from "./tactical-value.mjs"
import { pointPosition } from "../combat/template-geometry.mjs"
import { getArmorClass,mageArmorClass } from "./armor.mjs"
import { phaseLink, phaseScore } from "./ethereal.mjs"
import { adjustPlan, levitateObject } from "./levitation.mjs"
import { ceiling, elevationOf } from "./flight.mjs"
import { freedomApplies } from "./movement-effects.mjs"
import {knownToCaster,saveSubjects} from "./save-subjects.mjs"
import { prepareSaves,savesAtCreation } from "./save-choice.mjs"
import { srdRule } from "./rules.mjs"
import { skillWeapon, volleyTargets } from "./weapon-skills.mjs"
import { compareReach, placement, projected } from "./projections.mjs"
import { directLink, worthDirecting } from "./domination.mjs"
import { objectPlan, kineticTarget } from "./telekinesis.mjs"
import { heatFollow, heatTarget } from "./objects.mjs"
import { poisonEffect } from "./equipment.mjs"
import { enchantable } from "./enchantments.mjs"
import { ageOnly, availableCure, rescueUrgency } from "./restoration.mjs"
import { canUseGaze, presenceEligible } from "./mind.mjs"
import { isTurning } from "./compulsion.mjs"
import { spaceTargets,wallPlacement } from "./space.mjs"
import { canTransform,wildBody } from "./forms.mjs"
import { isCalling, planCall } from "./summoning.mjs"
import { destination,dispelTargets,usefulExile,retreat,wordTarget } from "./planes.mjs"
import { familiarAttack } from "./possession.mjs"
import { canHear, canRegainHP, healableHP, canSee, effect, has, keyOf, kind, knows, level, martialArtsDie, nearby, protectedFromControl, sizeRank, srdAllowed, srdCanTarget, warded } from "./core.mjs"

const additionalTargets = new Set(["tashas-mind-whip","cause-fear","enhance-ability","animal-friendship","bane", "command", "charm-person", "fly", "longstrider", "hold-person", "hold-monster",
    "heroism", "invisibility", "banishment", "blindness-deafness"])

// The same spell may stop qualifying for Twin when upcast.
export function priceTwinnedSpell(action, slot) {
    if (slot <= action.spellLevel) return action
    if (additionalTargets.has(keyOf(action))) return null
    const costs = action.costs.slice()
    const index = costs.length - 1
    costs[index] = { ...costs[index], cost: slot }
    return { ...action, costs }
}


const simpleBeast = target => kind(target)==="beast" &&
    (target.srd?.intelligence ?? 10+2*(target.abilityMods?.int??0))<=3

const intactBody=(state,t)=>!t.srd?.monster?.swarm && !t.disintegrated && !t.srdAbsorbed && !t.srdAnimated &&
    !t.srdFamiliarOf && !t.srdBoundUndeadOf && !t.summonedById &&
    t.deathRound>0 && state.round-t.deathRound<=10

// A curse can be lifted from a body, but do not plan a second cast with
// a slot which Remove Curse itself is about to spend.
function revivalPossible({sim,state,actor,action},target) {
    for (const ally of state.combatants) {
        if (ally.team!==actor.team || ally.engaged===false || ally.excluded || !sim.canAct(ally)) continue
        const own=ally===actor
        if (own && (state.round>=state.options.maxRounds || state.round-target.deathRound>=10)) continue
        let budget
        for (const a of ally.actions) {
            if (a.srd?.key!=="revivify" || a.disabled || !srdCanTarget(ally,target,a)) continue
            if (!budget) {
                budget=Object.assign(Object.create(ally),{turnSpellCast:null,bonusSpent:false})
                if (own) {
                    const slot=action.consumesSpellSlot && sim.effectiveSlot(actor,action)
                    const value=actor.spellSlots?.[slot]
                    budget.actions=[]
                    budget.pools=Object.create(actor.pools)
                    budget.resourceUses={}
                    if (value) budget.spellSlots={...actor.spellSlots,[slot]:{...value,pact:value.pact && {...value.pact}}}
                    sim.payActionResources(budget,Object.create(action))
                    budget.turnSpellCast=null
                }
            }
            if (sim.isActionAvailable(a,state.options,budget)) return true
        }
    }
    return false
}

function legalTarget(ctx, rule, key, target) {
    const { actor } = ctx
    if (key==="magic-missile" && wardsFor(target)?.brooch) return false
    if (key==="shimmering-shield" && (target.currentHP<=0 || (target!==actor && !canSee(ctx,actor,target)))) return false
    if (key==="monster-web" && (target.srd?.webWalker || ctx.action.srd.largeOnly && sizeRank(target)>3)) return false
    if (target.team === "neutral" || target.engaged === false) return false
    if (target.dead !== (key === "revivify") && !(target.dead && key==="remove-curse" &&
        target.srdMummyRot && intactBody(ctx.state,target))) return false
    if (rule.family==="dispel") return dispellable(ctx,target,key==="restoring-touch")
    if ((key==="crown-of-madness" || key==="compelled-duel") && !canSee(ctx,actor,target))return false
    if (key==="crown-of-madness" && kind(target)!=="humanoid")return false
    if(key==="word-of-radiance" && (!canSee(ctx,actor,target) || actor.team===target.team))return false
    if (key==="earthbind" && (!(target.flying || target.movement?.fly) || !canSee(ctx,actor,target)))return false
    if (key==="maximilians-earthen-grasp" && (target.flying || !canSee(ctx,actor,target)))return false
    if (key==="gust" && sizeRank(target)>2 || key==="cause-fear" && ["construct","undead"].includes(kind(target)))return false
    if (key==="polymorph" && (target.srd?.shapechanger || target.currentHP<=0 || !canSee(ctx,actor,target))) return false
    if (key!=="enlarge-reduce" && key!=="polymorph" && !isTurning(key) && key!=="levitate" && (actor.team === target.team) !== Boolean(rule.self || rule.ally)) return false
    if (key==="wand-of-paralysis" && !canSee(ctx,actor,target)) return false
    if (key==="consume-life") return !target.excluded && target.currentHP===0 && canSee(ctx,actor,target)
    if (key==="quasit-scare" && (protectedFromControl(ctx,target,"frightened") || target.excluded)) return false
    if (ctx.action.srd.mutualSight && (kind(target)!=="humanoid" || !canSee(ctx,actor,target) || !canSee(ctx,target,actor))) return false
    const type = kind(target)
    if (ctx.action.srd.control && !controlTarget(ctx,target)) return false
    if (key==="ghost-possession" && !canPossess(ctx,target)) return false
    if (key==="frightening-gaze" && (!canSee(ctx,actor,target) || protectedFromControl(ctx,target,"frightened") ||
        ctx.state.srdPresenceImmunity?.get(actor)?.get(target)>ctx.state.round)) return false
    if (key==="blinding-gaze" && (!canSee(ctx,actor,target) || !canSee(ctx,target,actor))) return false
    if (ctx.action.srd.mutualGaze && !gazeTarget(ctx,target)) return false
    if (key==="modify-memory" && (target.conditionImmunities.includes("charmed") || protectedFromControl(ctx,target,"charmed"))) return false
    if (key==="draconic-presence" && !presenceEligible(ctx,target)) return false
    if (key==="eyebite" && !canUseGaze(ctx,target)) return false
    if (key==="compulsion" && (!canSee(ctx,actor,target) || !canHear(ctx,target,actor,ctx.action.range) ||
        target.conditionImmunities.includes("charmed") || protectedFromControl(ctx,target,"charmed"))) return false
    if (key==="vicious-mockery" && !canHear(ctx,target,actor,ctx.action.range)) return false
    if (key==="command") {
        if (effect(target,"befuddlement") || effect(actor,"befuddlement")) return false
        if (!canHear(ctx,target,actor,ctx.action.range) || !canSee(ctx,actor,target)) return false
        const spoken=actor.srd?.languages, understood=target.srd?.languages
        if (understood && !understood.length && !target.srd.otherLanguages) return false
        if (spoken && !spoken.length && !actor.srd.otherLanguages) return false
        if (spoken && understood && !actor.srd.otherLanguages && !target.srd.otherLanguages &&
            !spoken.some(lang=>understood.includes(lang) || lang==="all") && !understood.includes("all")) return false
    }
    if (ctx.action.srd.element && key==="dominate-monster" && target.srd?.elementalKind!==ctx.action.srd.element) return false
    if (ctx.action.srd.swimmingBeast && !(target.srd?.swim>0)) return false
    if ((ctx.action.srd.simpleBeasts || key==="animal-friendship") && !simpleBeast(target)) return false
    if (ctx.action.srd.origin === "chains-of-carceri" &&
        (!["celestial", "fiend", "elemental"].includes(type) || actor.srdChains?.has(target.id))) return false
    if (key === "revivify") return healableHP(target)>0 && intactBody(ctx.state,target)
    if (key==="telekinesis") return kineticTarget(ctx,target)
    if (key==="wall-of-stone" && !stoneSupport(ctx.state,target)) return false
    if ((key==="wall-of-fire" || key==="wall-of-thorns") && !supportedBand(ctx,target)) return false
    if (key==="alter-self" && blockedByMoon(ctx.state,target)) return false
    if (key==="heat-metal") return !!heatTarget(target) && canSee(ctx,actor,target)
    if (key === "goodberry") return needBerries(ctx)
    if (key === "eat-berry") return canEat(ctx)
    if (key==="shillelagh" && actor.srdDropped?.has(actor.srd.shillelagh)) return false
    if (key==="pact-of-the-blade" && (actor.srd.pactWeapon || actor.srd.handsFull || actor.srdHold)) return false
    if (key === "shillelagh" && !actor.srd.shillelagh) return false
    if ((key==="magic-weapon" || key==="elemental-weapon" || key==="channel-divinity-sacred-weapon") && !enchantable(target,key)) return false
    if (key==="armor-of-agathys" && target.tempHP>=5*(ctx.sim.effectiveSlot(actor,ctx.action)??ctx.action.spellLevel))return false
    if ((key==="searing-smite" || key==="branding-smite") && !actor.actions.some(a=>isWeapon(a) &&
        (key==="branding-smite" || a.tags.includes("mwak"))))return false
    if (key === "grappler") {
        if (actor.srdPin || has(target,"restrained") || target.conditionImmunities.includes("grappled")) return false
        const held = target.conditions.some(c=>c.id==="grappled" && c.sourceCombatantId===actor.id)
        if (held) return !target.conditionImmunities.includes("restrained")
        if (actor.srdHold || actor.srd?.handsFull && !actor.srd?.origins?.rules.trunk || has(target,"grappled")) return false
        if (!gripSize(actor,target)) return false
    }
    if (key === "one-with-shadows" && !["dark","dim","magicalDarkness"].includes(ctx.state.world?.illumination?.(actor))) return false
    if (key==="enthrall" && (!canHear(ctx,target,actor,Infinity) || !canSee(ctx,actor,target) ||
        target.conditionImmunities.includes("charmed") || protectedFromControl(ctx,target,"charmed"))) return false
    if (target.srdMummyRot && (key==="remove-curse" || key==="greater-restoration")) return true
    if (key === "remove-curse" && !target.hexes?.some(e=>!e.master) && !target.srd?.berserkerAxe && !effect(target, "bestow-curse")) return false
    if (key==="contagion" && !susceptible(target)) return false
    if (key === "calm-emotions" && !has(target, "charmed") && !has(target, "frightened")) return false
    if (drowning(target) && (rule.family==="heal" || key==="healers-kit" || key==="spare-the-dying")) return false
    if (key==="healers-kit") return !target.awakeAtZero && target.lifeState==="unstable" && target.currentHP===0
    if (key==="antitoxin") return !["construct","undead"].includes(type) && !effect(actor,key)
    const machine=type==="construct" && !!target.srd?.origins?.rules?.["healing-machine"]?.length
    if (key === "spare-the-dying") return !target.awakeAtZero && target.lifeState === "unstable" && (machine || !["construct","undead"].includes(type))
    if (rule.family === "heal") {
        if (key==="mending")return machine && hasHitDie(target) && canRegainHP(target) && healableHP(target)>0
        if (["construct", "undead"].includes(type) && !["aid","false-life"].includes(key) &&
            !(machine && ["cure-wounds","healing-word","mass-cure-wounds","mass-healing-word"].includes(key)))return false
        if (key === "aid") return !effect(target, key)
        if (key === "false-life") return !target.tempHP && !target.srd?.monster?.swarm
        if (key === "channel-divinity-preserve-life") return canRegainHP(target) && target.currentHP < share(actor,target.maxHP)
        if (["lay-on-hands","heal","mass-heal"].includes(key) && availableCure(ctx,target,key)) return true
        return target.currentHP < target.maxHP && canRegainHP(target)
    }
    if (target.currentHP <= 0 && !target.awakeAtZero && !canStopRegeneration(target,rule.damage,ctx.state.options,key)) return false
    if (key === "pact-of-the-chain") return Boolean(familiarAttack(ctx, target))
    if (key === "occupy") return type === "humanoid" && !actor.srdSoul?.immune.has(target.id) &&
        !warded(target)
    if (rule.family === "cure") return availableCure(ctx,target,key)
    if (key==="divine-word" && !wordTarget(ctx,target)) return false
    if (rule.threshold && key!=="divine-word" && target.currentHP > rule.threshold) return false
    if (key==="intimidating-presence") {
        const prior=effect(target,key)
        if (prior?.actor===actor) return prior.createdTurn!==ctx.state.srdTurn && has(target,"frightened")
        if (actor.srdResistedPresence?.has(target.id) || !canSee(ctx,actor,target) ||
            !canSee(ctx,target,actor) && !canHear(ctx,target,actor,30)) return false
    }
    if (areaControl(key) && !canAffectControl(ctx,key,target)) return false
    if (freedomApplies(target,rule.condition,ctx.action) && key!=="entangle") return false
    if (rule.condition && key!=="banishment" && (key!=="modify-memory" && has(target, rule.condition) || resistsCondition(actor,target,rule.condition))) {
        if (key!=="blindness-deafness" || has(target,"deafened") || target.conditionImmunities.includes("deafened")) return false
    }
    const prior=effect(target,key)
    if (prior && key!=="ray-of-frost" && key!=="arcane-hand" && key!=="befuddlement" && !ctx.action.srd.follow && !(key==="warding-bond" && prior.actor!==actor)) return false
    if (["hold-person", "dominate-person", "charm-person"].includes(key) && type !== "humanoid") return false
    if (["animal-friendship", "dominate-beast"].includes(key) && type !== "beast") return false
    if (["hold-monster", "command"].includes(key) && type === "undead") return false
    if (key==="irresistible-dance" && target.conditionImmunities.includes("charmed")) return false
    if (key==="entangle" && (target.flying || effect(target,"fly"))) return false
    if (key === "channel-divinity-turn-undead" && type !== "undead") return false
    if (key === "channel-divinity-turn-the-unholy" && !["undead", "fiend"].includes(type)) return false
    if (key === "blight" && ["construct", "undead"].includes(type)) return false
    if (["warding-bond", "bardic-inspiration"].includes(key) && target === actor) return false
    if (key==="animal-shapes" && (target.srd?.willing===false || target.currentHP<=0 ||
        (target===actor ? ctx.action.srd.formSelf!==true : !canSee(ctx,actor,target)))) return false
    if (key==="bardic-inspiration" && !canHear(ctx,target,actor,60)) return false
    if (key === "barkskin" && getArmorClass(target,0,0) >= 16) return false
    if (["mage-armor", "armor-of-shadows"].includes(key) && (target.srd?.armored || target.AC >= mageArmorClass(target))) return false
    if (rule.family === "form") return canTransform(ctx, target)
    if (rule.family === "strike") {
        if (key === "frenzy") return !!actor.srdFrenzy && actor.srdFrenzy.turn!==(ctx.state.srdTurn ?? 0) &&
            actor.activeEffects.some(e=>e.kind==="rage")
        if (key === "martial-arts" && (!actor.srd.martialArts || actor.srdMartialTurn!==ctx.state.srdTurn)) return false
        if (rule.slot === "bonus" && (actor.srdAttackTurn == null || actor.srdAttackTurn !== ctx.state.srdTurn)) return false
    }
    return true
}

export function srdTargets(ctx, { ignoreRange = false, deciding = false } = {}) {
    if(ctx.action.srd?.key==="origin")return originTargets(ctx,ignoreRange)
    const { sim, state, actor, action } = ctx
    const key = keyOf(action)
    const rule = srdRule(key)
    if (!rule?.family || !srdAllowed(actor, action) || action.srd.noSun && state.world?.sunlight?.(actor)) return []
    if (action.srd.support) return supportTargets(ctx)
    if (action.srd.monsterField) return monsterFieldTargets(ctx)
    if (action.srd.gripStrike || action.srd.reel || action.srd.roper || action.srd.poisonGrip || action.srd.spittle) return gripTargets(ctx,ignoreRange)
    if (key==="create-specter") return spiritTargets(ctx,ignoreRange)
    if (key==="children-of-the-night") return canCallPack(ctx) ? [actor] : []
    if (key==="dismiss-night") return actor.srdNightCall?.follow===action ? [actor] : []
    if (key==="countercharm") return canPerform(ctx,actor) ? [actor] : []
    if (action.srd.pulse) return pulseTargets(ctx,key,rule)
    if (key==="swallow") return swallowTargets(ctx)
    if (key==="monster-teleport") {
        ctx.jumpPlan=planMonsterTransfer(ctx)
        return ctx.jumpPlan ? [actor] : []
    }
    if (action.srd.activeItem && key!=="wand-of-paralysis") return itemTargets(ctx)
    if (key==="variable-illumination" && !(ctx.radius=wispRadius(ctx))) return []
    if (key==="contagion" && !validDisease(action.srd.disease)) return []
    if (key==="alter-self" && !allowAlteration(ctx)) return []
    if (key==="duergar-enlarge" && effect(actor,"enlarge-reduce") ||
        key==="duergar-invisibility" && (has(actor,"invisible") || actor.invisible)) return []
    if (key==="enlarge-reduce") {
        if (!validSizeChoice(action.srd)) return []
        if (action.srd.objectId!=null) {
            ctx.sizeObject=sizeObject(ctx)
            return ctx.sizeObject?[actor]:[]
        }
    }
    if (key==="earthquake") return quakeTargets(ctx)
    if (key==="enhance-ability" && !validEnhancement(action.srd.ability)) return []
    if (key==="fey-charm-release") return freeCharm(ctx)?[actor]:[]
    if (key==="djinni-whirlwind") return whirlwindTargets(ctx)
    if (key==="frightful-presence") return presenceTargets(ctx)
    if (action.srd.dragonBreath) return breathTargets(ctx,ignoreRange)
    if (key==="dreadful-glare") return glareTargets(ctx)
    if (action.srd.inBody) return bodyTargets(ctx)
    if (key==="blink-dog-teleport" && !(ctx.blinkPlan=planBlink(ctx))) return []
    if (key==="ink-cloud" && !underwater(actor)) return []
    if (key==="ignited-illumination" && effect(actor,key)) return [actor]
    if (key==="revert-wild-shape") return wildBody(ctx) ? [actor] : []
    if (key==="change-animal-shapes") return changedShapes(ctx)
    if (key==="giant-insect") return insectTargets(ctx,ignoreRange,canTransform)
    if (key==="dismiss-giant-insect") {
        const entry=dismissInsect(ctx)
        return entry ? [entry.target] : []
    }
    if (key==="dismiss-hound") return linkedHound(ctx) ? [actor] : []
    if (key==="faithful-hound" || rule.family==="summon" && isCalling(key)) {
        const cached=!ignoreRange && ctx.planning?.declarations?.get(action)
        if (cached) {
            Object.assign(ctx,cached)
            return cached.summonPlan ? [cached.anchor] : []
        }
        // The spell requires a space, not a target. A visible enemy only
        // supplies a direction for the AI, even outside the casting range.
        const slow=rule.family==="summon" && action.srd.castTurns>1
        let anchor=actor,best=Infinity,threat=0,exposed=false
        for(const other of state.combatants) {
            if (!other.position || other.engaged===false || other.dead || other.team===actor.team ||
                other.team==="neutral" || other.hidden || other.excluded) continue
            const distance=sim.distance(state,actor,other)
            if (!canSee(ctx,actor,other)) continue
            threat+=Math.max(0,other.currentHP)
            if (slow && !exposed && distance<=2*Math.max(other.speed||0,other.movement?.fly||0,5) &&
                sim.canAct(other) && state.world?.lineOfEffect(actor,other)!==false) exposed=true
            if (distance>=best) continue
            best=distance
            anchor=other
        }
        if (ignoreRange) return ctx.summonRejected ? [] : [anchor]
        if (key==="faithful-hound") {
            ctx.summonPlan=planHound(ctx,anchor)
            anchor=actor
        } else ctx.summonPlan=planCall(ctx,anchor)
        ctx.summonRejected=!ctx.summonPlan
        ctx.threat=threat
        ctx.summonExposed=exposed
        if (ctx.planning) (ctx.planning.declarations??=new Map()).set(action,{anchor,threat,summonExposed:exposed,
            summonPlan:ctx.summonPlan,summonRejected:ctx.summonRejected})
        return ctx.summonPlan ? [anchor] : []
    }
    if (key==="call-lightning") {
        if (action.srd.follow) {
            if (effect(actor,key)?.follow!==action) return []
            ctx.storm=action.srd.storm
        } else if (state.world?.stormCloud) {
            const cloud=state.world.stormCloud(actor)
            if (!cloud) return []
            ctx.storm=cloud.storm
        } else if (has(actor,"blinded")) return []
    }
    if (key==="dimension-door") {
        ctx.transferPlan=ctx.declaredTransfer ?? dimensionPlan(ctx,deciding)
        return ctx.transferPlan ? [actor] : []
    }
    if (key==="coat-venom") return coating(actor,action.sourceId) ? [] : [actor]
    if (key==="adjust-hood") return validHood(actor,action) ? [actor] : []
    if (toggledGear(key)) return validMobility(actor,action) && !actor.srdMobilityBlocked ? [actor] : []
    if (key==="drink-potion") return canDrink(actor,action) ? [actor] : []
    if (key==="flame-tongue") {
        const dismiss=bladeLight(actor,action.sourceId)
        ctx.lightPlan=dismiss ? {dismiss} : {anchor:actor,heldId:action.sourceId}
        return [actor]
    }
    if (visualSpell(key)) return imageTargets(ctx,key,rule)
    if (isDouble(key)) return doubleTargets(ctx,key)
    if (key==="wall-of-stone" && ["bridge","ramp"].includes(action.srd.wallShape)) {
        ctx.deck=stoneDeck(ctx)
        return ctx.deck ? [actor] : []
    }
    if (key==="prismatic-wall" && !validPrism(ctx)) return []
    if (bandWall(key) && !validBand(ctx,key)) return []
    if (action.srd.wallPath!=null && (bandWall(key) || ["wall-of-ice","wall-of-stone","wind-wall","prismatic-wall"].includes(key))) {
        ctx.wallSegments=wallPath(ctx,key)
        if (!ctx.wallSegments) return []
    }
    if (state.srdZones?.length) {
        ctx.prismTarget=layerTarget(ctx,key)
        if (ctx.prismTarget) return [actor]
        if (action.srd.effectId && state.srdZones.some(e=>e.id===action.srd.effectId && e.zone.prism)) return []
    }
    if (key==="resilient-sphere") return globeTargets(ctx,ignoreRange)
    if (key==="disintegrate") {
        ctx.forceTarget=forceTarget(ctx)
        if (ctx.forceTarget) return [actor]
        if (action.srd.effectId) return []
    }
    if (key==="dispel-magic") {
        ctx.dispelPlan=chooseDispel(ctx)
        if (ctx.dispelPlan) return [actor]
        if (action.srd.effectId || action.srd.objectId) return []
    }
    if (key==="dragon-wings" && actor.srd.armored && !actor.srd.wingOpenings) return []
    if (key==="levitate" && action.srd.objectId) {
        ctx.levitatedObject=levitateObject(ctx,true)
        return ctx.levitatedObject ? [actor] : []
    }
    if (key==="adjust-levitation") {
        ctx.levitatePlan=adjustPlan(ctx)
        return ctx.levitatePlan ? [ctx.levitatePlan.entry.object ? actor : ctx.levitatePlan.entry.target] : []
    }
    if (key==="dismiss-phase") return phaseLink(ctx) ? [actor] : []
    if (key==="fold-wings") return effect(actor,"dragon-wings") ? [actor] : []
    if (key==="precise-control") return directLink(ctx) ? [actor] : []
    if (key==="amulet-of-the-planes") return destination(ctx) ? [actor] : []
    if (key==="plane-shift" && destination(ctx) && retreat(ctx)) return [actor]
    if (key==="quivering-palm") {
        const victim=actor.srdPalm?.target
        return victim && victim.team!==actor.team && victim.engaged!==false && !victim.srdIsolated && !victim.dead && victim.currentHP>0 ? [victim] : []
    }
    if (key==="dispel-evil-and-good" && action.srd.follow) return dispelTargets(ctx,ignoreRange)
    if (action.srd.dimOnly && (!["dim","dark"].includes(state.world?.illumination(actor)) || effect(actor,key))) return []
    if (key==="dancing-lights") return danceTargets(ctx)
    if (["light","continual-flame","daylight","darkness"].includes(key)) {
        const sources=sourceTargets(ctx,key)
        if (sources) return sources
    }
    if (action.srd.wearerOnly) return effect(actor,key) ? [] : spaceTargets(ctx,[actor])
    if ((key==="plant-growth" || key==="speak-with-plants") && state.world) return plantTargets(ctx)
    if (["plant-growth", "speak-with-plants"].includes(key) && !state.scene?.regions?.some(r =>
        r.behaviors?.some(b => b.type === "dnd5e.difficultTerrain" && b.types?.includes("plants")))) return []
    if (["ascendant-step", "otherworldly-leap"].includes(action.srd.origin)) return effect(actor, key) ? [] :
        key==="levitate" ? spaceTargets(ctx,[actor]) : [actor]
    if (rule.family==="scene") {
        if (key==="thaumaturgy" && action.srd.follow) {
            ctx.scenePlan=cancelChoice(ctx)
            return ctx.scenePlan ? [actor] : []
        }
        const choice=sensoryCantrip(key) ? sensoryChoice(ctx) : undefined
        if (choice===null) return []
        if (choice) ctx.scenePlan=choice
        else if (controlsFire(key)) {
            ctx.flamePlan=fireChoice(state,actor,action)
            if (!ctx.flamePlan) return []
        } else {
            ctx.scenePlan=(action.srd.objectId==null && doorChoice(state,actor,action)) || fetchOrder(ctx)
            if (!ctx.scenePlan && key==="thaumaturgy") ctx.scenePlan=rallyChoice(ctx)
            if (!ctx.scenePlan) return []
        }
    }
    const armed=rule.family==="strike" && key!=="martial-arts" && key!=="flurry-of-blows"
    const weapon=armed && skillWeapon(ctx,key)
    if (armed && !weapon) return []
    const ongoing=action.srd.follow && effect(actor,key)
    if (action.srd.follow && ongoing?.follow!==action) return []
    if (key==="maximilians-earthen-grasp" && ongoing?.held && !ongoing.held.removed &&
        !ongoing.held.target.dead && ongoing.held.target.currentHP>0 && ongoing.held.target.team!==actor.team)
        return [ongoing.held.target]
    if (key==="aura-of-vitality" && ongoing) return vitalityTargets(ctx,ignoreRange)
    if (key==="telekinetic-ring") {
        ctx.objectPlan=objectPlan(ctx)
        return ctx.objectPlan ? [actor] : []
    }
    if (key==="heat-metal" && ongoing) return heatFollow(ctx,ongoing)
    if (key==="compulsion" && ongoing) return [...(ongoing.bound ?? [])].filter(e=>!e.removed && !e.target.dead).map(e=>e.target)
    if (rule.self) {
        const targets = legalTarget(ctx, rule, key, actor) && srdCanTarget(actor,actor,action) ? [actor] : []
        return rule.family === "space" ? spaceTargets(ctx, targets,deciding) : targets
    }
    if (isTurning(key)) return state.combatants.filter(target=>target!==actor &&
        legalTarget(ctx,rule,key,target) && inTurningRange(ctx,target,ignoreRange))
    if (key==="flaming-sphere" || key==="dust-devil" || key==="moonbeam" && ongoing) {
        const available=state.combatants.filter(t=>legalTarget(ctx,rule,key,t) && srdCanTarget(actor,t,action) &&
            (ongoing || ignoreRange || sim.canTarget(state,actor,t,{...action,range:action.range+5})))
        if (key==="moonbeam") prioritizeShapechanger(ctx,available)
        return ignoreRange && !ongoing ? available : fieldTargets(ctx,ongoing,available)
    }
    if (key==="arcane-hand") {
        const candidates=state.combatants.filter(t=>t.currentHP>0 && legalTarget(ctx,rule,key,t) &&
            srdCanTarget(actor,t,action) && !t.hidden && canSee(ctx,actor,t))
        return handTargets(ctx,preferThreats(state,candidates))
    }
    const remote=projected(key)
    const reach=key==="volley" ? weapon : remote ? {...action,range:ongoing ? Infinity : action.range+5} : action
    const targets = state.combatants.filter(target => legalTarget(ctx, rule, key, target) && srdCanTarget(actor, target, action) &&
        (ignoreRange || (remote && ongoing ? !target.hidden && canSee(ctx,actor,target) :
            sim.canTarget(state,actor,target,reach) && (!remote || placement(ctx,target))) || key==="intimidating-presence" &&
            effect(target,key)?.actor===actor && nearby(ctx,actor,target,60)))
    if (key==="greater-restoration") {
        // The years can be restored for 24 hours. Spend a combat turn only for an urgent condition.
        if (deciding || ignoreRange) return targets.filter(t=>!ageOnly(t))
        if (targets.length>1) targets.sort((a,b)=>Number(ageOnly(a))-Number(ageOnly(b)))
    }
    if (key==="remove-curse" && targets.length>1) targets.sort((a,b)=>Number(a.dead)-Number(b.dead))
    if (key==="enlarge-reduce") return sizeTargets(ctx,targets)
    if (key==="polymorph") return polymorphGroup(ctx,targets)
    if (remote && ongoing) return targets.sort((a,b)=>compareReach(ctx,ongoing,key,a,b))
    if (key==="telekinesis" && !targets.length) {
        ctx.objectPlan=objectPlan(ctx)
        if (ctx.objectPlan) return [actor]
    }
    if (key==="produce-flame" && !ongoing && !targets.length && !effect(actor,key) &&
        ["dark","dim"].includes(state.world?.illumination?.(actor))) return [actor]
    if (rule.family === "heal" || rule.family === "form" || key==="shimmering-shield")
        targets.sort((a,b)=>(rule.family==="heal" && rescueUrgency(b)-rescueUrgency(a)) || a.currentHP/a.maxHP-b.currentHP/b.maxHP)
    else if (key==="enhance-ability") prioritizeEnhancement(targets,action.srd.ability)
    else if (key==="freedom-of-movement") {
        const benefit=t=>Number(has(t,"paralyzed"))*4+Number(has(t,"restrained"))*3+Number(has(t,"grappled"))*2+
            Number(t.srdSlowed || !!effect(t,"ray-of-frost"))
        targets.sort((a,b)=>benefit(b)-benefit(a))
    }
    else if (key==="power-word-kill" || key==="power-word-stun") targets.sort((a,b)=>b.currentHP-a.currentHP)
    else if (targets.length>1 && master(state,actor) && targetedRule(rule) &&
        targets.every(t=>t.team!==actor.team && canSee(ctx,actor,t)))
        rankSpellTargets(ctx,targets,key,rule)
    else if (targets.length>1 && rule.family==="attack" && rule.damage && !rule.ally && !rule.size && !rule.areaSave)
        prioritizeSpellAttacks(ctx,targets,rule,key)
    else if (!rule.ally) targets.sort((a, b) => a.currentHP - b.currentHP)
    if (key==="animal-shapes") return reserveBodies(ctx,targets)
    if (key==="moonbeam") prioritizeShapechanger(ctx,targets)
    if (key==="volley" && !ignoreRange) return volleyTargets(ctx,targets,weapon)
    const final=rule.family==="space" ? spaceTargets(ctx,targets) :
        !rule.ally && !rule.size && !rule.areaSave ? preferThreats(state,targets) : targets
    if (key==="levitate" && (!final.length || final[0].team===actor.team)) {
        ctx.levitatedObject=levitateObject(ctx)
        if (ctx.levitatedObject) return [actor]
    }
    return action.srd.metamagic==="twinned-spell" && final.length<2 ? [] : final
}

// Establish the strike before casting noise can engage a new target.
export function declareBolt(ctx) {
    const candidates=srdTargets(ctx)
    if (!candidates.length) return false
    const hits=selectTargets(ctx,candidates)
    if (!hits.length) return false
    ctx.declaredBolt={candidates,hits}
    return true
}

export function selectTargets(ctx, candidates) {
    if (ctx.declaredBolt) return ctx.declaredBolt.hits
    if (ctx.action.srd?.dragonBreath || ctx.action.srd?.spittle) return candidates
    const { actor, action, sim, state, up } = ctx
    const key = keyOf(action)
    const rule = srdRule(key)
    let count = rule.count || 1
    if (action.srd.metamagic === "twinned-spell") count++
    if (rule.size) {
        const area=key==="confusion" && up>0 ? {...action,areaSize:action.areaSize+5*up} : action
        const control=areaControl(key)?controlPlacement(ctx,key,rule):undefined
        let targets = sim.chooseTargets(state,actor,area,{suppressReasoning:ctx.preview,...control,
            areaLimit:key==="slow"?rule.count:0,onPlacement:p=>{
            if(!ctx.preview) ctx.areaPlacement=p
            if(p.center) ctx.areaCenter=pointPosition(p.center,state.world?.grid ?? {type:1,feet:5})
        }})
        if (action.srd.simpleBeasts) targets=targets.filter(simpleBeast)
        return targets
    }
    if (additionalTargets.has(key)) count += up
    if ((key==="command" || key==="cause-fear") && count>1) {
        const close=[]
        for (const t of candidates) {
            if (close.every(c=>nearby(ctx,c,t,30))) close.push(t)
            if (close.length===count) break
        }
        return close
    }
    if (key === "acid-splash") count = 2
    if (key === "chain-lightning") count = 4 + up
    const range = ({ "acid-splash": 5, "chain-lightning": 30, "mass-cure-wounds": 30, "hold-person": 30, "hold-monster": 30 })[key]
    if (range && action.srd.metamagic !== "twinned-spell") candidates = candidates.filter(t => nearby(ctx, candidates[0], t, range))
    return candidates.slice(0, count)
}

export function saveSelection(ctx,targets) {
    if (!targets.length || ctx.deck) return []
    if (ctx.key==="wall-of-stone") return wallPlacement(ctx,targets[0]).enclosure.targets
    if (ctx.key==="wall-of-ice" || ctx.key==="wind-wall") return wallPlacement(ctx,targets[0]).struck
    return saveSubjects(ctx,selectTargets(ctx,targets))
}
// Pre-casting a ward on the attacker would lose it to their first roll.
// Let the ordinary post-action choice recheck the bonus, slot and targets.
function postponeSanctuary({actor,action,sim,state},targets) {
    if (targets[0]!==actor && !(action.srd.metamagic==="twinned-spell" && targets[1]===actor)) return false
    return actor.actions.some(a=>{
        if (a.actionSlot!=="action" || a.disabled || !a.executable) return false
        if (a.type==="srd") {
            const rule=srdRule(keyOf(a))
            if (!rule || rule.ally || rule.self || rule.family==="heal") return false
        } else if (a.type!=="attack" && a.type!=="damage" && a.type!=="save") return false
        return sim.isActionAvailable(a,state.options,actor)
    })
}

// A local creature returns after a minute. Removing the last threats
// together buys nothing unless there is a concrete use for that time.
function usefulBanishment(ctx,targets) {
    const {sim,state,actor,action}=ctx
    const visible=targets.filter(t=>!t.excluded && canSee(ctx,actor,t))
    if (!visible.length) return false
    const slot=sim.effectiveSlot(actor,action) ?? action.spellLevel
    const up=Math.max(0,slot-(action.srd.baseLevel ?? action.spellLevel))
    const chosen=selectTargets({...ctx,up},visible)
    return usefulExile(ctx,chosen)
}

function revertForAid(ctx) {
    const {actor,state,sim}=ctx, entry=wildBody(ctx)
    if (!entry || entry.createdTurn===state.srdTurn || actor.flying || !(actor.actionSlotsRemaining>0) ||
        !state.combatants.some(t=>t.team===actor.team && !t.currentHP && !t.dead && !t.excluded)) return 0
    const restored=Object.assign(Object.create(actor),entry.original)
    for (const a of restored.actions) {
        if (a.type!=="srd" || a.actionSlot!=="action" || srdRule(a.srd?.key)?.family!=="heal" ||
            actor.actions.includes(a) || !sim.isActionAvailable(a,state.options,restored)) continue
        if (srdActionScore({state,sim,actor:restored,action:a},{rescueOnly:true})>0) return 100
    }
    return 0
}

export function directSrdDamage(action) {
    const rule=srdRule(action.srd?.key)
    return rule?.family==="missiles" || rule?.family==="strike" ||
        !!rule?.damage && (rule.family==="attack" || rule.family==="save")
}

function immediateDamage(action) {
    if (action.srd?.castTurns>1) return false
    if (action.type==="srd") return directSrdDamage(action)
    return (action.type==="save" || action.type==="damage") && action.averageDamage>0
}

function emergencyFormReady(ctx) {
    const {actor}=ctx
    return actor.currentHP*3<=actor.maxHP && actor.actionSlotsRemaining>0 &&
        actor.actions.some(a=>a.srd?.key==="wild-shape" && ctx.sim.isActionAvailable(a,ctx.state.options,actor) &&
            srdActionScore({...ctx,action:a})>0)
}

export function srdActionScore(ctx, { rescueOnly=false } = {}) {
    if(ctx.action.srd?.key==="origin")return originScore(ctx,rescueOnly)
    const { actor, action } = ctx
    const key = keyOf(action)
    const rule = srdRule(key)
    if ((key==="stoneskin" || key==="protection-from-energy") && ctx.state.options.useResistances===false) return 0
    if ((key==="fog-cloud" || key==="cloudkill") && !dispersionDelay(key,ctx.state.scene?.windMph)) return 0
    if (key==="dragon-wings" && (actor.movement?.fly>=actor.speed || ceiling(ctx.state,actor)<=elevationOf(actor))) return 0
    if (action.srd?.hornDice && !action.srd.trained) return 0
    if (key==="fey-charm-release" || key==="fiend-charm" && actor.srdCharmed?.size) return 0
    if ((key==="light" || key==="minor-illusion") && action.srd.follow) return 0
    if (visualSpell(key) && !action.srd.follow && effect(actor,key)) return 0
    if (key==="precise-control" && !worthDirecting(ctx)) return 0
    if (key==="amulet-of-the-planes" && !retreat(ctx)) return 0
    if (key==="aura-of-vitality") {
        if(!srdTargets(ctx).length || rescueOnly && !action.srd.follow)return 0
        const first=vitalityTargets(ctx)[0]
        if(!first || rescueOnly && first.currentHP>0)return 0
        if(rescueOnly)ctx.rescueTarget=first
        return first.currentHP===0?36:Math.min(healableHP(first),action.srd.follow?7:14)
    }
    if (rescueOnly && (rule?.family!=="heal" || rule.self || action.srd.castTurns>1)) return 0
    if (key==="dismiss-night") return 0
    if (key==="revert-wild-shape") return srdAllowed(actor,action) ? revertForAid(ctx) : 0
    if (key==="dismiss-giant-insect") {
        const entry=dismissInsect(ctx)
        // An enemy cannot stay under a temporary command forever. Once
        // the last other threat falls, end a hostile link to finish combat.
        return entry && entry.team!==actor.team && entry.team!=="neutral" && srdAllowed(actor,action) &&
            !ctx.state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
                t.currentHP>0 && !t.dead) ? 100 : 0
    }
    if (key==="shillelagh" && emergencyFormReady(ctx)) return 0
    if (key==="dismiss-phase") return srdAllowed(actor,action) ? phaseScore(ctx) : 0
    if (!rule?.score || !srdAllowed(actor, action)) return 0
    if (action.srd.inBody) return bodyScore(ctx)
    if (action.srd.dragonBreath) return rescueOnly?0:breathScore(ctx)
    if (action.srd.recall) {
        if (key!=="staff-of-the-python") return 0
        const snake=planCall(ctx,actor)?.recall.target
        return snake && snake.currentHP<=snake.maxHP/4 ? rule.score : 0
    }
    // Ascendant Step sets walking speed to zero. Do not leave the ground
    // while the party still needs to find a route to the encounter.
    if ((action.srd.origin==="ascendant-step" || (key==="levitate" && action.srd.wearerOnly)) && ctx.state.world &&
        !ctx.state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged &&
            !t.dead && t.currentHP>0 && !t.hidden && canSee(ctx,actor,t) && ctx.state.world.lineOfEffect(actor,t))) return 0
    if (key==="goodberry" && hasBerries(ctx)) return 0
    if (key==="flame-tongue" && bladeLight(actor,action.sourceId)) return 0
    if (actor.srdCasting?.action.id === action.id) return srdTargets(ctx).length ? 200 : 0
    if (action.srd.castTurns > 1 && ctx.state.options.maxRounds - ctx.state.round + 1 < action.srd.castTurns) return 0
    if (rule.concentration && !action.srd.noConcentration && actor.concentration && !action.srd.follow &&
        !(key==="bestow-curse" && ctx.sim.effectiveSlot(actor,action)>=5) &&
        !(key==="major-image" && ctx.sim.effectiveSlot(actor,action)>=6) && !willingToReplace(actor,action,rule)) return 0
    if (rule.family === "zone" && !action.srd.follow && ctx.state.srdZones?.some(e => e.actor === actor && key === e.key)) return 0
    if ((rule.repeat || rule.family==="scene") && !action.srd.follow && effect(actor,key)) return 0
    if (key==="produce-flame" && !action.srd.follow && effect(actor,key)) return 0
    if (key==="tree-stride" || key==="arcane-hand") {
        const saved=ctx.planning?.declarations?.get(action)
        if (saved) return saved.score
    }
    const targets = key==="dimension-door" || key==="tree-stride" || key==="greater-restoration"
        ? srdTargets(ctx,{deciding:true}) : srdTargets(ctx)
    if (key==="mending")return targets.length && !ctx.threat?1:0
    if (key==="crown-of-madness")return targets.some(t=>crownVictim(ctx.sim,ctx.state,t))?rule.score:0
    if (action.srd?.support) return supportScore(ctx,targets,rule)
    if (action.srd?.monsterField) {
        const score=targets.length ? fieldScore(ctx,rule) : 0
        if (ctx.planning && score>0) (ctx.planning.declarations??=new Map()).set(action,{declaredScene:targets,score})
        return score
    }
    if (action.srd?.pulse) {
        if (!targets.length) return 0
        const score=pulseScore(ctx,key,rule)
        if (ctx.planning && score>0) (ctx.planning.declarations??=new Map()).set(action,{pulsePlan:ctx.pulsePlan,declaredScene:targets,score})
        return score
    }
    if (key==="sanctuary" && ctx.beforeMain && postponeSanctuary(ctx,targets)) {
        if (ctx.planning) ctx.planning.deferredWard??=action
        return 0
    }
    if (key==="countercharm") return targets.length && worthPerforming(ctx,srdTargets) ? rule.score : 0
    if (key==="swallow") return !rescueOnly && targets.length ? swallowScore(ctx) : 0
    if (key==="monster-teleport") {
        if (!targets.length) return 0
        if (ctx.planning) (ctx.planning.declarations??=new Map()).set(action,{jumpPlan:ctx.jumpPlan,declaredScene:targets})
        return ctx.jumpPlan.score
    }
    if (action.srd?.lantern) return targets.length ? lampScore(ctx,rule.score) : 0
    if (action.srd?.visionItem) return targets.length ? visionScore(ctx,rule.score) : 0
    if (key==="pearl-of-power") return targets.length ? pearlScore(ctx) : 0
    if (key==="end-ring-invisibility") return 0
    if (key==="frightful-presence") return rescueOnly ? 0 : presenceScore(ctx,targets)
    if (key==="dreadful-glare") return rescueOnly ? 0 : glareScore(ctx,targets)
    if (key==="arcane-hand") {
        const score=targets.length ? handValue(ctx,rule) : 0
        if (ctx.planning) (ctx.planning.declarations??=new Map()).set(action,{declaredScene:targets,handPlan:ctx.handPlan,score})
        return score
    }
    if (key==="tree-stride") {
        const score=!targets.length ? 0 : ctx.treePlan.reconnect && actor.currentHP*3>actor.maxHP ? 24 : rule.score
        if (ctx.planning) (ctx.planning.declarations??=new Map()).set(action,{declaredScene:targets,treePlan:ctx.treePlan,score})
        return score
    }
    if (key==="alter-self") return targets.length ? alterationScore(ctx) : 0
    if (key==="enlarge-reduce" && !action.srd.sizeMode && ctx.sizeBlows===0) return 0
    if (key==="enlarge-reduce" && targets.length && ctx.planning) {
        (ctx.planning.declarations??=new Map()).set(action,{declaredScene:targets,sizeObject:ctx.sizeObject})
    } else if (key==="earthquake" && ctx.planning) {
        (ctx.planning.declarations??=new Map()).set(action,{declaredScene:targets})
    } else if ((key==="plant-growth" || key==="speak-with-plants") && ctx.planning && targets.length && ctx.plantPlan) {
        const declarations=ctx.planning.declarations??=new Map()
        declarations.set(action,{declaredScene:targets,plantPlan:ctx.plantPlan})
    } else if (rule.family==="form" && ctx.planning && targets.length && ctx.formPlans) {
        const declarations=ctx.planning.declarations??=new Map()
        declarations.set(action,{declaredForms:targets,formPlans:ctx.formPlans})
    } else if (rule.family==="scene" && ctx.planning && targets.length && (ctx.scenePlan?.object || ctx.scenePlan?.rally)) {
        const declarations=ctx.planning.declarations??=new Map()
        declarations.set(action,{declaredScene:targets,scenePlan:ctx.scenePlan})
    }
    if (key==="plant-growth" || key==="speak-with-plants") return targets.length ? ctx.plantPlan?.release ? 55 : rule.score : 0
    if (key==="change-animal-shapes") return targets.length ? rule.score : 0
    if (key==="giant-insect") return targets.length &&
        ctx.state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && !t.dead && t.currentHP>0 &&
            t.engaged!==false && !targets.includes(t)) ? rule.score+targets.length-1 : 0
    if (key==="wild-shape") {
        const profile=ctx.formPlans?.get(actor)?.form
        if (!targets.length || !profile) return 0
        if (actor.currentHP*3<=actor.maxHP) return Math.max(rule.score,profile.hp)
        return rule.score
    }
    if (key==="faithful-hound") return targets.length && ctx.summonPlan?.canBite && !effect(actor,key) ? rule.score : 0
    if (rule.family==="summon" && ctx.summonPlan && !ctx.summonPlan.renew) {
        // Do not spend the whole encounter maintaining a fresh cast under
        // pressure. This also prevents reserving the action against a bonus
        // spell. An ongoing cast, an explicit order and a quick call stay legal.
        const risky=action.srd.castTurns>1 && (ctx.summonExposed ||
            ctx.state.options.maxRounds-ctx.state.round+1<=action.srd.castTurns)
        if ((risky || ctx.threat<=Math.max(10,(actor.level || 1)*2)) &&
            actor.actions.some(a=>!a.disabled && a.executable && a.actionSlot==="action" &&
                (a.type==="attack" || risky && immediateDamage(a)) &&
                ctx.sim.isActionAvailable(a,ctx.state.options,actor))) return 0
    }
    if (key==="coat-venom") return targets.length ? venomScore(ctx) : 0
    if (key==="adjust-hood") return targets.length ? hoodScore(ctx) : 0
    if (toggledGear(key)) return targets.length ? mobilityScore(ctx) : 0
    if (key==="drink-potion") return targets.length ? drinkScore(ctx) : 0
    if (rule.family==="scene" && ctx.scenePlan?.voice) return targets.length && ctx.scenePlan.rally ? rule.score*2 : 0
    if (rule.family==="scene" && (ctx.scenePlan?.sound || ctx.scenePlan?.dismiss || ctx.scenePlan?.flame)) return 0
    if (controlsFire(key)) return targets.length && ctx.flamePlan?.value>0 ? rule.score : 0
    if (ctx.prismTarget || key==="disintegrate" && ctx.forceTarget) return rule.score
    if (key==="ignited-illumination") return targets.length && !effect(actor,key) ? lightBenefit(ctx,rule) : 0
    if (key==="ink-cloud" && (actor.currentHP>actor.maxHP/2 || actor.srdHold ||
        !ctx.state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged &&
            t.currentHP>0 && canSee(ctx,t,actor) && canSee(ctx,actor,t)))) return 0
    if (key==="monster-invisibility" || key==="ring-of-invisibility") return targets.length ? concealmentScore(ctx,rule.score) : 0
    if (key==="duergar-enlarge" || key==="duergar-invisibility") {
        return targets.length ? duergarScore(ctx,key==="duergar-invisibility",rule.score) : 0
    }
    if ((key==="sprite-invisibility" || key==="invisible-passage") &&
        (actor.srdLastVanish>=ctx.state.round-2 || ctx.state.combatants.some(t=>
            t.team!==actor.team && t.team!=="neutral" && t.engaged && t.currentHP>0 && nearby(ctx,actor,t,5)))) return 0
    if (isDouble(key)) return directDouble(ctx,rule)
    if (!action.srd.follow && ["light","daylight","continual-flame","dancing-lights"].includes(key) &&
        action.srd.metamagic!=="heightened-spell") return targets.length ? lightBenefit(ctx,rule) : 0
    if ((key==="water-walk" || key==="water-breathing") &&
        !targets.some(t=>ctx.state.world?.nearLiquid?.(t,key==="water-breathing"))) return 0
    if ((key==="warding-bond" || key==="befuddlement") && targets.every(t=>effect(t,key))) return 0
    if (isTurning(key)) return rule.score * Math.max(0,targets.reduce((sum,t)=>sum+(t.team===actor.team?-1:1),0))
    if (rescueOnly && targets[0]?.currentHP!==0) return 0
    if (rescueOnly) ctx.rescueTarget=targets[0]
    if (key==="banishment" && targets.length && !usefulBanishment(ctx,targets)) return 0
    if (!targets.length) {
        if (ctx.summonRejected || key==="earthquake") return 0
        if (action.actionSlot !== "action" || rule.self || ["careful-spell","heightened-spell"].includes(action.srd.metamagic)) return 0
        const distant=srdTargets(ctx,{ignoreRange:true})
        if (key==="banishment") return usefulBanishment(ctx,distant) ? rule.score * 0.5 : 0
        const outOfRange = distant.find(t => !ctx.state.world || ctx.state.world.canSee(actor, t))
        if (rule.family==="heal" && ctx.planning?.unreachable?.has(outOfRange)) return 0
        if (key==="remove-curse" && outOfRange?.dead && !revivalPossible(ctx,outOfRange)) return 0
        return outOfRange ? rule.score * 0.5 : 0
    }
    if (action.srd.metamagic==="distant-spell" && action.srd.baseRange &&
        targets.every(t=>nearby(ctx,actor,t,action.srd.baseRange))) return 0
    const twin = action.srd.metamagic === "twinned-spell"
    if (key==="volley" || key==="whirlwind-attack") return targets.length<2 || actor.srdSlowed ? 0 : rule.score*targets.length
    const target = targets[0]
    if (key==="remove-curse" && target.dead && !revivalPossible(ctx,target)) return 0
    if ((key==="darkness" || key==="fog-cloud") && !screenUseful(ctx,rule,target,key)) return 0
    if (key==="etherealness" && (actor.srdPhaseUsed || actor.currentHP>actor.maxHP/3)) return 0
    if (key==="adjust-levitation" && action.srd.direction>0 && !ctx.state.world?.hasHandhold(target) &&
        !ctx.state.combatants.some(t=>t.team===actor.team && !t.dead && nearby(ctx,t,target,10))) return 0
    if (key==="antitoxin" && (actor.immunities.includes("poison") ||
        !ctx.state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
            !t.hidden && !t.dead && canSee(ctx,actor,t) && t.actions.some(poisonEffect)))) return 0
    if (key==="grappler" && actor.srdHold?.target===target) {
        // A pin also restrains its owner. Let allies exploit it, or keep the
        // one-sided advantage and strike instead when nobody can follow up.
        const follow=ctx.state.combatants.some(ally=>ally!==actor && ally.team===actor.team &&
            ally.engaged!==false && ctx.sim.canAct(ally) && ally.actions.some(a=>a.type==="attack" &&
                ctx.sim.isActionAvailable(a,ctx.state.options,ally) && ctx.sim.canTarget(ctx.state,ally,target,a)))
        if (!follow) return 0
    }
    // Keep the bonus action for a follow-up strike while healthy.
    if (key === "patient-defense") {
        if (actor.currentHP > actor.maxHP/3) return 0
        return ctx.state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" &&
            t.engaged!==false && !t.dead && t.currentHP>0 && !t.hidden && canSee(ctx,actor,t)) ? 16 : 0
    }
    if (key === "flurry-of-blows") {
        const average = (martialArtsDie(actor)+1)/2 +
            Math.max(actor.abilityMods.str??0,actor.abilityMods.dex??0)
        if (target.currentHP <= average && actor.actions.some(a=>keyOf(a)==="martial-arts" &&
            ctx.sim.isActionAvailable(a,ctx.state.options,actor) && ctx.sim.canTarget(ctx.state,actor,target,a))) return 0
        return rule.score*2
    }
    if (rule.family === "heal" && !["aid", "false-life"].includes(key)) {
        if (key==="second-wind" && healableHP(actor) < (5.5+level(actor,"fighter"))/2 &&
            actor.currentHP>actor.maxHP/2) return 0
        const slot=ctx.sim.effectiveSlot(actor,action) ?? action.spellLevel
        const preview={...ctx,key,rule,slot,preview:true,up:Math.max(0,slot-(action.srd.baseLevel ?? action.spellLevel))}
        const recipients=key==="lay-on-hands" ? targets : selectTargets(preview,targets)
        // Record only the actual first recipient in range. A fallback score
        // for a distant target must never reserve a spell in the current turn.
        const first=recipients[0]
        if (ctx.decision?.urgentHealing && (key==="heal" || key==="mass-heal") &&
            action.consumesSpellSlot && action.actionSlot==="action" && action.tags.includes("spell") &&
            !action.tags.includes("magicItem") && !action.srd.metamagic && !action.srd.follow &&
            first?.currentHP>0 && first.currentHP<=first.maxHP/4 && canRegainHP(first) && healableHP(first)>=35 &&
            (first!==actor || !emergencyFormReady(ctx)))
            ctx.decision.urgentHealing.add(action)
        return healingValue(preview,recipients,rescueOnly)
    }
    if (rule.family === "form" && !rule.self && target.team===actor.team && target.currentHP > target.maxHP / 2) return 0
    if (key==="dimension-door" && ctx.transferPlan.ally) return 18
    // One extra die-equivalent of tactical value breaks ties with the unmodified cast.
    // The actual choice of dice and payment still happen only after the damage roll.
    const empower = action.srd.metamagic === "empowered-spell"
    let score = rule.score + (empower ? 1 : 0) + (action.srd.figurines===2 ? 8 : 0)
    const meta=action.srd.metamagic
    const careful=meta==="careful-spell" && !action.srd.follow
    const heightened=meta==="heightened-spell" && !action.srd.follow
    let savedPreview
    if (rule.size || rule.areaSave || careful || heightened || savesAtCreation(key) || rule.delayedArea) {
        const slot=ctx.sim.effectiveSlot(actor,action) ?? action.spellLevel
        const preview={...ctx,key,rule,slot,preview:true,up:Math.max(0,slot-(action.srd.baseLevel ?? action.spellLevel))}
        const hits=saveSelection(preview,targets)
        const area=key==="earthquake" && targets[0]?.known===hits ? hits : knownToCaster(preview,hits)
        if (rule.family==="pool") {
            const {benefit}=hitPointPool(preview,area,formulaValue(dice(preview)))
            return Math.max(0,benefit)*score*resourceWeight(action,slot)
        }
        prepareSaves(preview,area)
        const choices=preview.castSaves
        if (careful && !choices?.careful?.size || heightened && !choices?.heightened) return 0
        savedPreview=preview
        if (heightened) score+=Math.max(2,score*.25)
        if (rule.size || rule.areaSave || rule.delayedArea || savesAtCreation(key)) {
            let benefit=0
            for (const t of area) {
                const value=rule.family==="save" ? damageValue(preview,t) :
                    preview.controlOdds ? score*(preview.controlOdds.get(t) ?? 0) : score
                if (t.team!==actor.team && t.team!=="neutral") benefit+=value
                else if (!choices?.sculpt?.has(t.id)) {
                    if (rule.family==="save" || !choices?.careful?.has(t.id)) benefit-=1.5*value
                    else if ((rule.dice || key==="wall-of-ice" || key==="wind-wall") && action.spellLevel && !(rule.ability==="dex" && t.srd?.evasion)) benefit-=.75*value
                }
            }
            return Math.max(0,benefit)*resourceWeight(action,slot,rule.family==="save" ? ctx : null)
        }
    }
    if (rule.family==="attack" || rule.family==="save" || rule.family==="missiles" || key==="power-word-kill" || key==="power-word-stun") {
        const slot=ctx.sim.effectiveSlot(actor,action) ?? action.spellLevel
        const preview=savedPreview ?? {...ctx,key,rule,slot,preview:true,up:Math.max(0,slot-(action.srd.baseLevel ?? action.spellLevel))}
        if (rule.family==="missiles") return missileValue(preview,target)
        const chosen=selectTargets(preview,targets)
        if (key==="power-word-stun")
            return chosen.reduce((sum,t)=>sum+Math.min(t.currentHP,score),0)*resourceWeight(action,slot,ctx)
        if (key==="power-word-kill")
            return chosen.reduce((sum,t)=>sum+t.currentHP*1.04,0)*resourceWeight(action,slot,ctx)
        return directValue(preview,chosen)
    }
    if (rule.family==="condition" && targetedRule(rule) && target && master(ctx.state,actor)) {
        const slot=savedPreview?.slot ?? ctx.sim.effectiveSlot(actor,action) ?? action.spellLevel
        const preview=savedPreview ?? {...ctx,key,rule,slot,preview:true,up:Math.max(0,slot-(action.srd.baseLevel ?? action.spellLevel))}
        return score*selectTargets(preview,targets).reduce((sum,t)=>sum+controlValue(preview,t),0)
    }
    return score * (twin ? 2 : 1)
}

function vitalityTargets({actor,state,sim,action},ignoreRange=false){
    return state.combatants.filter(t=>t.team===actor.team && t.currentHP<t.maxHP && canRegainHP(t) &&
        !t.excluded && t.engaged!==false && srdCanTarget(actor,t,action) &&
        (ignoreRange || withinAura(state,sim,actor,t)))
        .sort((a,b)=>a.currentHP/a.maxHP-b.currentHP/b.maxHP)
}
