import {magicFlags} from "./combat/magic.mjs"
import {distributePouches} from "./origins/preparation.mjs"
import {jointPlan,cooperate,supportSpell,endJoint} from "./origins/cooperation.mjs"
import {placeServant} from "./origins/servant.mjs"
import {deviceReaction,deviceHit} from "./origins/infusion-powers.mjs"
import {readGem} from "./srd/checks.mjs"
import {startRide,leaveRide,mountMoved,mountedMode,shieldPassenger,ownHealth,rideArea,deferArea,previousLoss} from "./origins/mount.mjs"
import {livingShield,collateral} from "./origins/gladiator.mjs"
import {share} from "./origins/rounding.mjs"
import {tamedBy,endTaming} from "./origins/animals.mjs"
import {deceivedBy,falseWeakness} from "./origins/persuasion.mjs"
import {attackConstruction} from "./origins/construction.mjs"
import {spendBurn} from "./origins/burn.mjs"
import {serveMeal} from "./origins/chef.mjs"
import {giveTreats} from "./origins/actions.mjs"
import {payloadHit,wildRound} from "./origins/payload.mjs"
import {bannerBurden,intimidateBonus} from "./origins/banner.mjs"
import {scare} from "./origins/fear.mjs"
import {leadAtStart,analyzeOpponent} from "./origins/leadership.mjs"
import {giftSave,hatredTurn} from "./origins/talents.mjs"
import {rareHit} from "./origins/doses.mjs"
import {areaEffect,glueField,recoverFromMixture,weakness} from "./origins/alchemical-area.mjs"
import {maySwallow} from "./origins/alchemy.mjs"
import {counterPair,quietAttack,withoutReactions} from "./origins/tempo.mjs"
import {empoweredHex,hexDuration,hexEffect,hexPerception,moveHex,moveHexChoice,releaseHex,startHex} from "./origins/hex.mjs"
import {usesStrength} from "./srd/protection.mjs"
import {acidStrike,consumeMark} from "./origins/element-master.mjs"
import {tradeSneak} from "./srd/events.mjs"
import {inkReady,tattooEscape,tattooMove} from "./origins/ink.mjs"
import {topplingHit} from "./origins/grip.mjs"
import {brawlBoundary,canCut,tendonHit,treatWound,wildStrike} from "./origins/maneuvers.mjs"
import {beginRoll,finishRoll,poisedReach,prepareReach,attackPosture,stepAfterAttack} from "./origins/stride.mjs"
import {recoverBalance} from "./origins/acrobatics.mjs"
import {markFear,resistsCondition,numericFear,facesFear} from "./origins/fear.mjs"
import {tauntBonus} from "./origins/rally.mjs"
import {fighting,canStayAwake,stayAwake,leaveDying,redirectHealing} from "./origins/dying.mjs"
import {wideHit} from "./origins/axes.mjs"
import {ambush,keepCover,useTrick} from "./origins/tricks.mjs"
import {startThrust,rollThrust,thrustDamage} from "./origins/thrust.mjs"
import {masteryBonus,masteryMiss,masteryHit,riposte} from "./origins/mastery.mjs"
import {anotherBonus,markBonus,repeatedBonus} from "./origins/bonus.mjs"
import {pairRoll} from "./origins/paired.mjs"
import {poleEntry,poleStrike} from "./origins/pole.mjs"
import {bindLaw} from "./origins/law.mjs"
import {finishSmite,smiteOption} from "./origins/oath-smite.mjs"
import {challenge,exposeCover,oath,sacredWeapon,weavePayment} from "./origins/oaths.mjs"
import {balance} from "./origins/moons.mjs"
import {returnSummon} from "./origins/summoner.mjs"
import {extendMagic,strongSlot} from "./origins/spellcraft.mjs"
import {extendedHit,readyChain} from "./origins/reach.mjs"
import {swingTarget,whirlOthers,whirlSpeed} from "./origins/sweep.mjs"
import {windup,windResult} from "./origins/momentum.mjs"
import {flameRoll,afterFlame} from "./origins/heat.mjs"
import {arrows,bulkyStrike,scatter,volley} from "./origins/salvo.mjs"
import {canRepeat,gunReady,magazineTurn,shotFired} from "./origins/reload.mjs"
import {diveRoll} from "./origins/dive.mjs"
import {attemptedGrip,vineReach,vineStrike} from "./origins/grip.mjs"
import {gruumshTurn} from "./origins/gruumsh.mjs"
import {applyOrder,initialSwap,swiftBlow} from "./origins/order.mjs"
import {dimPenalty} from "./origins/shade.mjs"
import {guardOthers,halt} from "./origins/sentinel.mjs"
import {raiseShield} from "./origins/shields.mjs"
import {beforeCast,concentrationMode,battleSpell} from "./origins/casters.mjs"
import {bastion} from "./origins/giants.mjs"
import {burnUnarmed} from "./origins/genasi.mjs"
import {fearPenalty} from "./origins/lineage.mjs"
import {criticalRange,lethal,weaponMinimum,improveWeaponDice,maximumCritical,individualReroll} from "./origins/precision.mjs"
import {orcReprisal,earnedStrike} from "./origins/weapon-gifts.mjs"
import {ninthLife,secondChance,luckOnOne} from "./origins/heritage.mjs"
import {spendReckless} from "./origins/training.mjs"
import {prepareStrike} from "./origins/doses.mjs"
import {waterDamage} from "./origins/water-wall.mjs"
import {duelMove,crownTurn} from "./origins/compulsion.mjs"
import {frostArmor,frostReturn} from "./origins/enchant.mjs"
import {spendHitDice} from "./origins/hit-dice.mjs"
import {demonicDamage,demonDrop} from "./origins/growth.mjs"
import {emerge,openShell} from "./origins/shell.mjs"
import {rememberDefenders,takeHit,solidarity,flankBoundary} from "./origins/intervention.mjs"
import {revealAtInitiative,revealedDamage,wildHunt} from "./origins/forms.mjs"
import {normalDistance,effectiveCover,closeDefense,powerAttack as originPowerAttack,fixedSpellRoll,coatStrike,contactStrike} from "./origins/strikes.mjs"
import {elementFloor,damageRules} from "./origins/damage.mjs"
import {useControlAttack,finishSpite} from "./origins/influence.mjs"
import {adrenaline,canBurst,feline,canTransfer,isOriginTransfer,transferEffect,pursuit,terrainSpeed} from "./origins/movement.mjs"
import {goringRush,rushOnHit,startCharge,spendCharge} from "./origins/rush.mjs"
import {naturalHit} from "./origins/physical.mjs"
import {beforeRoll,saveAdvantage,mobileAttack,takeBiteBonus} from "./origins/rolls.mjs"
import {cancelCritical,endure} from "./origins/defenses.mjs"
import {originRule,furyBonus} from "./origins/rules.mjs"
import {emitNimbus} from "./srd/monster-pulses.mjs"
import {leadership,eminenceSlot,absorbHit,scareWithFire} from "./srd/monster-support.mjs"
import {followGrip} from "./srd/monster-grips.mjs"
import {splitOoze} from "./srd/monster-arrivals.mjs"
import {planStride,stride,planLegendSpell,legendaryOrigin} from "./srd/legendary-options.mjs"
import {keepHost,leaveHost} from "./srd/ghost-possession.mjs"
import {drainLife} from "./srd/monster-control.mjs"
import {replaceBite} from "./srd/swallow.mjs"
import {effectSuppressed,fieldStopsTargeting,inAntimagic,outlined,registerFields} from "./scene/space-guards.mjs"
import {openingGlare} from "./srd/monster-glare.mjs"
import {recordHide,searchLead,resolveDetect} from "./srd/monster-detection.mjs"
import {beforeMultiattack} from "./srd/monster-presence.mjs"
import {toggledGear,gearPrice,validMobility} from "./srd/mobility-gear.mjs"
import {rangedArmor,intercept} from "./srd/reaction-items.mjs"
import {coverBetween,guardedMove} from "./scene/interposition.mjs"
import {duergarSave} from "./srd/save-traits.mjs"
import {quietSteps,prepareHoods} from "./srd/stealth-items.mjs"
import {monkAttack} from "./srd/monk.mjs"
import {createRng} from "./combat/random.mjs"
import {approachThrow,firingLane,lineUpShot,safeApproach,skirmisher,takeCover,walkApproach} from "./combat/archer-cover.mjs"
import {lightWalkUseful} from "./srd/light-sources.mjs"
import {blessingRows,tacticalBless} from "./combat/bless.mjs"
import {master,readOpponent,explainOpponent} from "./combat/master-tactics.mjs"
import {choiceLabel, getDecisionVarianceFor, getTargetVarianceFor, getTacticalIntelligence,
    getTacticalIntelligenceScale, normalizeVariance, usesDirectTactics, focusChance} from "./combat/tactics.mjs"
import {body,squareGap} from "./scene/geometry.mjs"
import {reconsiderExile} from "./srd/planes.mjs"
import {canFollowSong,continueSong,repeatMelody} from "./srd/harpy-song.mjs"
import {sensoryCantrip} from "./combat/sensory-cantrips.mjs"
import {sceneHelper} from "./combat/helper-orders.mjs"
import {beastForm,expandBody,preferThreats,individualInsect} from "./srd/beast-forms.mjs"
import {checkWhirlwinds,helpWind} from "./srd/djinni-whirlwind.mjs"
import {pullAlly} from "./srd/elemental-actions.mjs"
import {igniteCreature,douse,enterBodyPath,overlaps} from "./srd/elemental-body.mjs"
import {heatedBody} from "./srd/monster-burst.mjs"
import {chargeStep,chargeHit,finishCharge,tracksCharge} from "./combat/monster-charge.mjs"
import {freeWebbedAlly} from "./srd/monster-powers.mjs"
import {availableThisRound,initializeArrivals} from "./combat/summon-turns.mjs"
import {rollNpcStocks,remainingAmmo} from "./combat/monster-ammunition.mjs"
import {packAdvantage,monsterDamage,regenerate,suppressionValue,canStopRegeneration} from "./srd/monster-traits.mjs"
import {monsterStrike,monsterAttack} from "./combat/monster-dice.mjs"
import {onMonsterHit, monsterSaveApplies, applyMonsterCondition, constrain, centipedeBite} from "./combat/monster-hit.mjs"
import {controlsFire,doorChoice,fireChoice} from "./combat/scene-interactions.mjs"
import {swimForAction} from "./srd/underwater.mjs"
import {drowning,waterAttack,waterSpeed} from "./scene/water.mjs"
import { distinctParticipants, copyCount, copyId } from "./combat/identity.mjs"
import {markTarget,clearMark,clearExpert,moveMark,moveMarkChoice} from "./combat/hunters-mark.mjs"
import { sceneFrame } from "./combat/replay-snapshot.mjs"
import {getArmorClass,grantShield,temporaryArmor} from "./srd/armor.mjs"
import {getSaveBonus} from "./combat/actor-stats.mjs"
import {availableTempHP,offerTemporaryHP} from "./combat/temporary-hp.mjs"
import { prepareTimeTurn,releaseTime,selfAction } from "./srd/time-stop.mjs"
import { hitPointPool, sleepEligible } from "./srd/hit-point-pool.mjs"
import { absorbOne, adjustDamageForTraits, applyDamageTraits, attackMaterial, magicalAttack, resistsDamage, immuneToDamage } from "./combat/damage-traits.mjs"
import { floatForAction } from "./srd/levitation.mjs"
import { checkFlight, flyForAction, wingLift } from "./srd/flight.mjs"
import { freedomApplies, magicalCondition } from "./srd/movement-effects.mjs"
import {wardSave,wardsFor} from "./srd/protective-items.mjs"
import { orderedTurn } from "./srd/domination.mjs"
import { effect, lostAlterWeapon, canSee, canReact, canRegainHP, healableHP, detach, interruptCountercharm, releaseGrips, inside, knows, nearby, originalTeam, protectedFromControl, rememberAuras, sizeRank, spellParts, spendReaction, suppressed, takeReaction, usePool } from "./srd/core.mjs"
import { linkFamiliars } from "./srd/possession.mjs"
import {orderFollowers,companionTurns,naturalDefense} from "./srd/summon-control.mjs"
import {updateSummons} from "./srd/summon-fields.mjs"
import {isCalling} from "./srd/summoning.mjs"
import { weaponRider, naturalBlade, deathBlade, weaponStrike, magicInReach } from "./srd/magic-weapons.mjs"
import { hammerHit, lightningLine, throwArea } from "./srd/weapon-actions.mjs"
import {axeDamage,axeMode,checkFrenzy,frenzyTurn,vorpalFate,vorpalHit} from "./srd/cursed-weapons.mjs"
import {wither} from "./srd/charged-staves.mjs"
import {oathTarget,oathMode,swear,coating,spendVenom,poisonTarget} from "./srd/marked-weapons.mjs"
import {woundHit,woundLoss,tendWounds} from "./srd/wounds.mjs"
import { drainStrength } from "./srd/shadow-drain.mjs"
import { takeLife, maceOutcome } from "./srd/instant-death.mjs"
import { attackCover, fieldStrike, spellAim } from "./srd/aim-items.mjs"
import { dropBlindScreen, objectMoved } from "./srd/light-sources.mjs"
import { interruptMemory } from "./srd/mind.mjs"
import { guardSpell, guardTarget, prepareGuards } from "./srd/guards.mjs"
import { feetPerUnit } from "./scene/units.mjs"
import { gridDirections } from "./scene/path.mjs"
import { check, checkMode, visibleFearSource, reduceDamageRoll } from "./srd/checks.mjs"
import { armorPenalty, armorRollPenalty } from "./combat/equipped.mjs"
import { dropObject, refreshHands } from "./srd/objects.mjs"
import { normalRangeFeet, payShot, previewShots, shotPart, shotsLeft, skillWeapon } from "./srd/weapon-skills.mjs"
import { endSacredWeapon } from "./srd/enchantments.mjs"
import {approachFallen,fallenAlly,helpAvailable} from "./combat/rescue.mjs"
import {rescueUrgency} from "./srd/restoration.mjs"
import { SeriesStats } from "./combat/statistics.mjs"
import { adjacentCubes, directionTo, intersectsTemplate, pointPosition, strikePlacements, templateBody, templateCenter } from "./combat/template-geometry.mjs"
import { aroundCorners, fireStorm, meteorSwarm } from "./combat/area-spells.mjs"
import { equipmentDamageRoll, fastHands } from "./srd/equipment.mjs"
import { attackEffectMode, expectedWeaponRiders, hasSecondaryHitEffect } from "./srd/events.mjs"
import { attachWorld, changeDoor, closeForCover, freePosition, incomingShot, join, legal, located, observe, startEncounter, takeTurnSight, travel, travelStep, visible, voiceRange, witnessImpact, worldFor } from "./combat/scene-combat.mjs"
import { avoidDanger as dangerousPath, completeDirection, delaySpell, directiveFor, escapeHold, obeyCommand, takeDirection } from "./srd/compulsion.mjs"
import { declareBolt, directSrdDamage } from "./srd/targets.mjs"
import { dismissSummon, srdAllowed, srdCanTarget, priceTwinnedSpell, resolveSrdAction, srdActionScore, srdEvent, srdTargets } from "./srd/effects.mjs"
import {srdRule} from "./srd/rules.mjs"
import { d20Chance } from "./combat/roll-chance.mjs"
import { formulaValue, unsupportedFormula } from "./combat/formula.mjs"
import { canPay, payCosts } from "./combat/resources.mjs"
import { normalizeCombatBehaviorSettings } from "./combat-behavior-settings.mjs"

class CombatActionModel {
    constructor(data = {}) {
        const hasDeclaredDamage = hasDeclaredDamagePayload(data)
        const seedConditionPayload = normalizeConditionPayload(data.conditionPayload ?? data.condition, data)
        this.srd = data.srd ? structuredClone(data.srd) : null
        if (data.hitSave) this.hitSave=structuredClone(data.hitSave)
        this.id = data.id ?? createId("action")
        this.name = data.name ?? "Атака"
        this.type = data.type ?? "attack"
        this.actionSlot = data.actionSlot ?? "action"
        this.attackBonus = toNumber(data.attackBonus, 3)
        this.saveDC = toNumber(data.saveDC, 12)
        this.saveAbility = data.saveAbility ?? "dex"
        const offensiveType = ["attack", "save", "damage"].includes(this.type)
        const fallbackDamageFormula = cleanFormula(data.damageFormula || (offensiveType && !seedConditionPayload ? "1d6" : ""))
        const seedDamageParts = normalizeDamageParts(data.damageParts, {
            formula: fallbackDamageFormula,
            type: cleanFormula(data.damageType ?? "")
        })
        this.damageFormula = cleanFormula(data.damageFormula || joinDamagePartFormulas(seedDamageParts) || (offensiveType && !seedConditionPayload ? "1d6" : ""))
        this.healingFormula = cleanFormula(data.healingFormula || "")
        this.damageType = cleanFormula(data.damageType ?? damagePartsTypeLabel(seedDamageParts))
        this.damageParts = seedDamageParts
        this.targetCount = clampInteger(data.targetCount, 1, 20, 1)
        this.targetMode = data.targetMode ?? "lowestHP"
        this.range = toNumber(data.range, 5)
        this.areaSize = toNumber(data.areaSize ?? data.templateSize, 0)
        this.areaWidth = toNumber(data.areaWidth ?? data.templateWidth, 5)
        this.areaHeight = toNumber(data.areaHeight ?? data.templateHeight, 0)
        this.aoeAngle = toNumber(data.aoeAngle ?? data.templateAngle, 0)
        this.areaOrigin = cleanFormula(data.areaOrigin ?? data.templateOrigin ?? "")
        this.isAoE = data.isAoE === true
        this.aoeShape = data.aoeShape ?? ""
        this.costs = data.costs?.map(cost => ({ ...cost })) ?? []
        this.uses = clampInteger(data.uses, 0, 99, 0)
        this.usesRemaining = clampInteger(data.usesRemaining ?? data.uses, 0, 99, data.uses ? data.uses : 0)
        this.recharge = clampInteger(data.recharge, 0, 6, 0)
        this.rechargeKey = data.rechargeKey
        this.rechargeCharged = data.rechargeCharged !== false
        this.resourceLabel = data.resourceLabel ?? ""
        this.spellLevel = clampInteger(data.spellLevel ?? data.level, 0, 9, 0)
        const spellSlotDefault = this.spellLevel > 0 && data.atWill !== true
        this.requiresSpellSlot = data.requiresSpellSlot === true || data.consumesSpellSlot === true || (spellSlotDefault && data.requiresSpellSlot !== false)
        this.consumesSpellSlot = data.consumesSpellSlot === true || this.requiresSpellSlot
        this.legendaryCost = clampInteger(data.legendaryCost ?? data.actionCost ?? 1, 1, 10, 1)
        this.atWill = !this.costs.length && data.atWill !== false && !this.uses && !this.recharge && !this.consumesSpellSlot
        this.consumesResource = this.costs.length > 0 || data.consumesResource === true || this.uses > 0 || this.recharge > 0 || this.consumesSpellSlot
        this.condition = data.condition ?? ""
        this.conditionPayload = seedConditionPayload
        this.reaction = data.reaction && typeof data.reaction === "object" ? { ...data.reaction } : null
        if (data.magical===true || data.system?.magical===true) this.magical=true
        if (data.antimagicImmune===true) this.antimagicImmune=true
        this.effect = data.effect && typeof data.effect === "object" ? normalizeActiveEffect(data.effect,data) : null
        this.disabled = data.disabled === true
        this.img = data.img ?? data.sourceImg ?? ""
        this.sourceImg = data.sourceImg ?? data.img ?? ""
        this.sourceId = data.sourceId ?? ""
        this.sourceUuid = data.sourceUuid ?? ""
        this.sourceName = data.sourceName ?? ""
        this.tags = Array.isArray(data.tags) ? [...data.tags] : []
        this.reach = toNumber(data.reach, inferReachFromTags(this.tags, this.range, this.type))
        const hasExplicitAttacks = Array.isArray(data.attacks) && data.attacks.length > 0
        this.attacks = this.type === "attack" || hasExplicitAttacks
            ? normalizeAttackParts(data.attacks, {
                name: this.name,
                attackBonus: this.attackBonus,
                damageFormula: this.damageFormula,
                damageType: this.damageType,
                damageParts: this.damageParts,
                img: this.img,
                sourceImg: this.sourceImg,
                count: data.attackCount,
                tags: this.tags,
                reach: this.reach,
                range: this.range
            })
            : []
        this.attackCount = this.attacks.length
        if (data.componentActionId) this.componentActionId=data.componentActionId
        this.components = Array.isArray(data.components)
            ? data.components.map(action => action instanceof CombatActionModel ? action : new CombatActionModel(action))
            : []
        this.alternatives = Array.isArray(data.alternatives)
            ? data.alternatives.map(action => action instanceof CombatActionModel ? action : new CombatActionModel(action))
            : []
        this.unsupportedFormula = data.unsupportedFormula || unsupportedFormula(this)
        this.costError = this.costs.find(cost => cost.error)?.error
        const supportStatus = this.unsupportedFormula || this.costError || data.executable === false ? "unsupported" : deriveActionSupportStatus(this, { hasDeclaredDamage })
        this.disabled = this.disabled || supportStatus === "unsupported"
        Object.defineProperties(this, {
            supportStatus: {
                value: supportStatus,
                enumerable: true,
                writable: false,
                configurable: false
            },
            executable: {
                value: supportStatus !== "unsupported",
                enumerable: true,
                writable: false,
                configurable: false
            }
        })
        const baseAverageDamage = this.components.length
            ? sum(this.components.map(action => action.averageDamage))
            : this.type === "attack"
                ? sum(this.attacks.map(attackDamageAverage))
                : averageDamageParts(this.damageParts)
        this.averageDamage = Math.max(baseAverageDamage, ...this.alternatives.map(action => action.averageDamage))
        this.averageHealing = averageFormula(this.healingFormula)
    }

    clone() {
        return new CombatActionModel({
            ...this,
            attacks: this.attacks.map(attack => ({ ...attack })),
            damageParts: this.damageParts.map(part => ({ ...part })),
            components: this.components.map(action => action.clone()),
            alternatives: this.alternatives.map(action => action.clone()),
            effect: this.effect ? cloneActiveEffect(this.effect) : null,
            conditionPayload: this.conditionPayload ? cloneConditionPayload(this.conditionPayload) : null,
            tags: [...this.tags]
        })
    }
}

class CombatantModel {
    constructor(data = {}) {
        this.srd = data.srd ? structuredClone(data.srd) : null
        this.id = data.id ?? createId("combatant")
        this.baseId = data.baseId ?? this.id
        this.name = data.name ?? "Участник"
        this.team = ["enemy","neutral"].includes(data.team) ? data.team : "party"
        this.start = data.start === true
        this.hidden = data.hidden === true
        this.rotation = data.rotation ?? 0
        const senses=data.senses?.ranges ?? data.senses
        const unit=data.senses?.units ? feetPerUnit(data.senses.units) : 1
        this.senses = Object.fromEntries(["darkvision","blindsight","truesight","tremorsense","seeInvisibility"].map(k => [k,(Number(senses?.[k])||0)*unit]))
        if (senses?.blindsense>0) this.senses.blindsense=Number(senses.blindsense)*unit
        this.sight = data.sight && { ...data.sight }
        this.light = data.light && structuredClone(data.light)
        this.refuge = data.refuge && Number.isFinite(+data.refuge.x) && Number.isFinite(+data.refuge.y) ?
            {sceneId:String(data.refuge.sceneId),x:+data.refuge.x,y:+data.refuge.y,levelId:String(data.refuge.levelId??""),elevation:Number(data.refuge.elevation)||0} : null
        this.depth = data.depth ?? 1
        this.flying = data.flying === true
        if (data.weight>0) this.weight=Number(data.weight)
        if (data.anchored) this.anchored=true
        if (data.handhold) this.handhold=true
        this.stealth = data.stealth
        this.passivePerception = data.passivePerception
        this.hero = data.hero === true
        this.actorId = data.actorId ?? ""
        this.tokenId = data.tokenId ?? ""
        this.img = data.img ?? "icons/svg/mystery-man.svg"
        this.maxHP = clampInteger(data.maxHP, 1, 9999, 10)
        this.currentHP = clampInteger(data.currentHP ?? data.maxHP, 0, this.maxHP, this.maxHP)
        this.tempHP = clampInteger(data.tempHP, 0, 9999, 0)
        this.AC = clampInteger(data.AC ?? data.ac, 1, 60, 12)
        this.initiativeBonus = toNumber(data.initiativeBonus, 0)
        this.proficiencyBonus = toNumber(data.proficiencyBonus, 2)
        this.saveBonuses = data.saveBonuses && typeof data.saveBonuses === "object" ? { ...data.saveBonuses } : {}
        if (Number.isFinite(data.strength)) this.strength=data.strength
        this.abilityMods = data.abilityMods && typeof data.abilityMods === "object" ? { ...data.abilityMods } : {}
        this.movement = normalizeMovement(data.movement, data.speed)
        this.speed = Math.max(this.movement.walk, this.movement.fly)
        this.position = normalizePosition(data.position)
        this.size = normalizeSize(data.size)
        this.cr = data.cr ?? ""
        this.level = clampInteger(data.level, 0, 20, 0)
        this.quantity = clampInteger(data.quantity ?? data.count, 1, 99, 1)
        this.actions = normalizeActions(data.actions)
        this.pools = { ...data.pools }
        for (const action of this.actions) for (const c of action.costs) this.pools[c.key] ??= c.remaining
        this.actionSlotsPerTurn = inferActionSlotsPerTurn(data, this.actions, this.team)
        this.actionSlotsRemaining = clampInteger(data.actionSlotsRemaining ?? data.remainingActions, 0, 10, this.actionSlotsPerTurn)
        this.turnActionSpent = data.turnActionSpent === true
        this.riders = normalizeRiders(data.riders)
        this.resources = Array.isArray(data.resources) ? [...data.resources] : []
        this.spellSlots = normalizeSpellSlots(data.spellSlots)
        this.resistances = normalizeStrings(data.resistances)
        this.vulnerabilities = normalizeStrings(data.vulnerabilities)
        this.immunities = normalizeStrings(data.immunities)
        this.conditions = normalizeConditions(data.conditions)
        this.hpAdjustment=toNumber(data.hpAdjustment,0)
        this.baseMaxHP = clampInteger(data.baseMaxHP ?? this.maxHP, 1, 9999, this.maxHP)
        if (getExhaustionLevel(this) >= 4) {
            this.maxHP = Math.max(1, exhaustedMaximum(this))
            this.currentHP = Math.min(this.currentHP, this.maxHP)
        }
        this.conditionImmunities = normalizeStrings(data.conditionImmunities)
        this.passiveEffects = normalizePassiveEffects(data.passiveEffects)
        this.activeEffects = normalizeActiveEffects(data.activeEffects)
        this.abilityGroups = buildAbilityGroups(this)
        this.manual = data.manual === true
        this.excluded = data.excluded === true
        this.warnings = uniqueStrings([
            ...(Array.isArray(data.warnings) ? data.warnings : []),
            ...this.conditions.filter(condition => condition.supported === false).map(condition => `unsupported condition: ${condition.id}`)
        ])
        this.initiative = toNumber(data.initiative, 0)
        this.turns = clampInteger(data.turns, 0, 1000, 0)
        this.damageDealt = toNumber(data.damageDealt, 0)
        this.damageTaken = toNumber(data.damageTaken, 0)
        this.roundsWithoutDamage = clampInteger(data.roundsWithoutDamage, 0, 1000, 0)
        this.dealtDamageThisRound = data.dealtDamageThisRound === true
        this.healingDone = toNumber(data.healingDone, 0)
        this.resourcesUsed = toNumber(data.resourcesUsed, 0)
        this.resourceUses = data.resourceUses && typeof data.resourceUses === "object" ? { ...data.resourceUses } : {}
        this.reactionAvailable = data.reactionAvailable !== false
        this.tempACBonus = clampInteger(data.tempACBonus, 0, 20, 0)
        this.temporaryResistances = normalizeStrings(data.temporaryResistances)
        this.fellToZero = data.fellToZero === true
        this.firstDropRound = clampInteger(data.firstDropRound, 0, 1000, 0)
        this.dead = data.dead === true || data.lifeState === "dead" || getExhaustionLevel(this) >= 6
        this.lifeState = normalizeLifeState(data.lifeState, this.currentHP, this.dead)
        this.deathSuccesses = clampInteger(data.deathSuccesses, 0, 3, 0)
        this.deathFailures = clampInteger(data.deathFailures, 0, 3, 0)
        this.roundsAlive = clampInteger(data.roundsAlive, 0, 1000, 0)
        this.kills = clampInteger(data.kills, 0, 999, 0)
        this.actionUses = data.actionUses && typeof data.actionUses === "object" ? { ...data.actionUses } : {}
        this.turnRiderUses = data.turnRiderUses && typeof data.turnRiderUses === "object" ? { ...data.turnRiderUses } : {}
        this.concentration = data.concentration && typeof data.concentration === "object" ? { ...data.concentration } : null
        this.relentlessRageDC = clampInteger(data.relentlessRageDC ?? getRelentlessRageInitialDC(this), 10, 100, getRelentlessRageInitialDC(this))
        this.legendaryActionsMax = data.legendaryActionsMax ?? getLegendaryActionBudget(this)
        this.legendaryActionsRemaining = data.legendaryActionsRemaining ?? this.legendaryActionsMax
    }

    cloneForRun(index = 0) {
        const suffix = this.quantity > 1 ? ` #${index + 1}` : ""
        const clone = new CombatantModel({
            ...this,
            // Import diagnostics stay on the input. They do not participate in turns.
            srd: this.srd ? {...this.srd,coverage:undefined} : null,
            id: copyId(this,index),
            baseId: this.baseId,
            name: `${this.name}${suffix}`,
            quantity: 1,
            actions: this.actions.map(action => action.clone()),
            riders: cloneRiders(this.riders),
            resources: [...this.resources],
            spellSlots: cloneSpellSlots(this.spellSlots),
            movement: { ...this.movement },
            position: this.position ? { ...this.position } : null,
            size: { ...this.size },
            resistances: [...this.resistances],
            vulnerabilities: [...this.vulnerabilities],
            immunities: [...this.immunities],
            conditions: this.conditions.map(cloneCondition),
            conditionImmunities: [...this.conditionImmunities],
            passiveEffects: this.passiveEffects.map(effect => ({ ...effect, tags: [...(effect.tags ?? [])] })),
            activeEffects: this.activeEffects.map(cloneActiveEffect),
            warnings: [...this.warnings]
        })

        clone.initialHP = clone.currentHP = Math.min(this.currentHP, clone.maxHP)
        clone.tempHP = this.tempHP
        clone.initiative = 0
        clone.turns = 0
        clone.damageDealt = 0
        clone.damageTaken = 0
        clone.roundsWithoutDamage = 0
        clone.dealtDamageThisRound = false
        clone.healingDone = 0
        clone.resourcesUsed = 0
        clone.resourceUses = {}
        clone.reactionAvailable = true
        clone.tempACBonus = 0
        clone.temporaryResistances = []
        clone.activeEffects = this.activeEffects.map(cloneActiveEffect)
        clone.fellToZero = this.fellToZero || this.currentHP <= 0
        clone.firstDropRound = this.firstDropRound
        clone.dead = this.dead
        clone.lifeState = this.lifeState
        clone.deathSuccesses = this.deathSuccesses
        clone.deathFailures = this.deathFailures
        clone.roundsAlive = 0
        clone.kills = 0
        clone.actionUses = {}
        clone.turnRiderUses = {}
        clone.concentration = null
        clone.actionSlotsRemaining = getActionSlotsPerTurn(clone)
        clone.turnActionSpent = false
        clone.relentlessRageDC = getRelentlessRageInitialDC(clone)
        prepareHoods(clone)
        clone.legendaryActionsMax = getLegendaryActionBudget(clone)
        clone.legendaryActionsRemaining = clone.legendaryActionsMax
        return clone
    }
}

class SimulationOptions {
    constructor(data = {}) {
        const behavior = normalizeCombatBehaviorSettings(data)
        this.iterations = clampInteger(data.iterations, 1, 100000, 100)
        this.maxRounds = clampInteger(data.maxRounds, 1, 100, 10)
        this.useInitiative = data.useInitiative !== false
        this.useCriticalHits = data.useCriticalHits !== false
        this.useAdvantage = data.useAdvantage !== false
        this.useResistances = data.useResistances !== false
        this.useRecharge = data.useRecharge !== false
        this.useDeathSaves = data.useDeathSaves === true
        this.warnings = uniqueStrings([
            ...(Array.isArray(data.warnings) ? data.warnings : []),
            ...(Object.hasOwn(data, "deathMode") ? ["deathMode is ignored; useDeathSaves controls death-save simulation"] : [])
        ])
        this.useTacticalVariance = data.useTacticalVariance !== false
        this.decisionVariance = normalizeVariance(data.decisionVariance ?? 0.1, 0.1)
        this.targetVariance = normalizeVariance(data.targetVariance ?? 0.12, 0.12)
        this.showDebugRun = data.showDebugRun === true
        this.showDecisionReasons = data.showDecisionReasons === true
        this.seed = String(data.seed ?? "").trim()
        this.chunkSize = clampInteger(data.chunkSize, 1, 1000, 20)
        Object.assign(this, behavior)
    }
}

class SimulationState {
    constructor({ combatants = [], options = {}, rng = Math.random, tacticalRng = null, ammoRng, summonRng, runIndex=0 } = {}) {
        this.combatants = combatants
        this.options = new SimulationOptions(options)
        this.rng = rng
        this.tacticalRng = typeof tacticalRng === "function" ? tacticalRng : rng
        this.summonRng=summonRng ?? (this.options.seed ? createRng(this.options.seed+":summons",runIndex) : rng)
        this.round = 0
        this.log = []
        this.warnings = []
        this.rounds = []
        this.firstPartyDropRound = 0
        this.ammoRng=ammoRng ?? createRng(this.options.seed ? this.options.seed+":ammo" : "",runIndex)
        if (combatants.some(c=>c.srd?.ammoKinds?.length)) rollNpcStocks(this,this.ammoRng)
        this.familiarCount=linkFamiliars(combatants)
        prepareGuards(this,distanceBetweenAreasFeet)
    }
}

class SimulationRunResult {
    constructor(data = {}) {
        this.winner = data.winner ?? "timeout"
        this.winnerReason = data.winnerReason ?? "timeout"
        this.tpk = data.tpk === true
        this.rounds = data.rounds ?? 0
        this.timeout = data.timeout === true
        this.party = data.party ?? []
        this.enemies = data.enemies ?? []
        if (data.summons?.length) this.summons=data.summons
        if (data.familiars?.length) this.familiars=data.familiars
        if (data.boundUndead?.length) this.boundUndead=data.boundUndead
        this.roundStats = data.roundStats ?? []
        this.warnings = data.warnings ?? []
        this.events = data.events ?? []
        this.debugLog = data.debugLog ?? []
    }
}

class SimulationSummaryResult {
    constructor(data = {}) {
        Object.assign(this, data)
    }
}

class DiceRoller {
    constructor(rng = Math.random) {
        this.rng = rng
    }

    d20(mode) {
        return this.d20Result(mode).value
    }

    d20Result({advantage=false,disadvantage=false,rerollOne=false,heroic=false,lendLuck}={}) {
        let first=this.die(20)
        if (advantage===disadvantage) {
            if (first===1 && (rerollOne || lendLuck?.())) first=this.die(20)
            return {value:first,rolls:[first],mode:"normal"}
        }
        let second=this.die(20)
        let third=heroic && advantage?this.die(20):0
        // Only one die may be rerolled, even with heroic advantage.
        if (rerollOne || (first===1 || second===1 || third===1) && lendLuck?.()) {
            if (first===1) first=this.die(20)
            else if (second===1) second=this.die(20)
            else if (third===1) third=this.die(20)
        }
        return {
            value: advantage ? Math.max(first, second, third) : Math.min(first, second),
            rolls: third?[first,second,third]:[first, second],
            mode: advantage ? "advantage" : "disadvantage"
        }
    }

    die(sides) {
        return Math.floor(this.rng() * sides) + 1
    }

    roll(formula, { critical = false, minimum = 0 } = {}) {
        const total = formulaValue(formula, { critical, die: sides => Math.max(minimum,this.die(sides)) })
        if (!Number.isFinite(total)) throw new Error(`Не поддерживается формула ${formula}`)
        return Math.max(0, Math.floor(total))
    }
}

class EncounterSimulator {
    constructor({ combatants = [], options = {}, scene = null } = {}) {
        this.scene = scene
        this.combatants = distinctParticipants(combatants.map(entry => entry instanceof CombatantModel ? entry : new CombatantModel(entry)))
        this.options = new SimulationOptions(options)
    }

    runOnce(runIndex = 0) {
        return this.steps(runIndex,false).next().value
    }

    *steps(runIndex=0,cooperative=true) {
        const rng = createRng(this.options.seed, runIndex)
        const tacticalRng = createRng(this.options.seed ? `${this.options.seed}:tactical` : "", runIndex)
        const roller = new DiceRoller(rng)
        const state = new SimulationState({
            combatants: this.expandCombatants(),
            runIndex,
            options: this.options,
            rng,
            tacticalRng
        })

        // A forced move by one team must not shift the other team's next choice.
        // Keep placement, combat dice, ammunition and summons on their own streams.
        if (this.options.seed) state.teamRng={runIndex,actors:this.options.useTacticalVariance ? new Map() : null}
        state.roller = roller
        this.collectSetupWarnings(state)
        this.ensureCombatantPositions(state)
        if (this.scene) startEncounter(this,state,this.scene)
        else if(state.options.showDebugRun) this.emit(state,"start",null)
        this.rollInitiative(state, roller)

        let winner = this.getWinner(state)
        while (!winner && state.round < state.options.maxRounds) {
            state.round += 1
            if(state.round===1)for(const owner of state.combatants)
                if(owner.srd?.infusion?.mode==="servant")placeServant(this,state,owner,roller)
            const roundStats = this.createRoundStats(state)
            state.rounds.push(roundStats)

            const queue=state.turnQueue={index:0}
            queue.order=this.getTurnOrder(state,true,!!state.world,queue)
            for (;queue.index<queue.order.length;queue.index++) {
                const combatant=queue.order[queue.index]
                // Keep the initiative slot, but only take it after joining.
                if (combatant.engaged===false && !combatant.srdDeferredTimers?.size) continue
                if (this.getWinner(state)) break
                if(cooperative) yield
                const completedTurn = this.runTurn(state, combatant, roller, roundStats)
                if (this.getWinner(state)) break
                if (!completedTurn) continue
                this.resolveLegendaryActions(state, combatant, roller, roundStats)
            }

            state.turnQueue=null
            this.updateCombatantDamageStreaks(state)
            winner = this.getWinner(state)
        }

        const timeout = !winner || winner === "timeout"
        const winnerReason = this.getWinnerReason(state, winner)
        this.emit(state,"finish",null,{winner:winner ?? "timeout",winnerReason})
        const party = state.combatants.filter(entry => originalTeam(entry) === "party" && !entry.summonedById && !entry.srdFamiliarOf && !entry.srdBoundUndeadOf)
        return new SimulationRunResult({
            winner: winner ?? "timeout",
            winnerReason,
            tpk: party.length > 0 && party.every(entry => entry.dead || entry.lifeState === "dead") &&
                !state.summonedCreatures?.some(t=>t.summonSource==="ooze-split" && t.team==="party" && !t.dead),
            rounds: state.round,
            timeout,
            party: party.map(mapCombatantResult),
            summons:state.summonedCreatures?.filter(t=>originalTeam(t)==="party").map(mapCombatantResult),
            familiars:state.familiarCount ? state.combatants.filter(t=>t.srdFamiliarOf && (!state.world || t.participated || t.engaged!==false)).map(mapCombatantResult) : undefined,
            boundUndead:state.boundUndead?.map(mapCombatantResult),
            enemies: state.combatants.filter(entry => !entry.srdFamiliarOf && !entry.srdBoundUndeadOf && originalTeam(entry) === "enemy" && (!state.world || entry.participated || entry.engaged !== false)).map(mapCombatantResult),
            roundStats: state.rounds,
            warnings: uniqueStrings(state.warnings),
            events: state.events,
            debugLog: state.options.showDebugRun ? state.log.slice(0, 800) : []
        })
    }

    runMany({ iterations = this.options.iterations, onProgress = null } = {}) {
        const stats = this.createStats(iterations)
        for (let index = 0; index < iterations; index += 1) {
            stats.add(this.runOnce(index),index)
            if (onProgress) onProgress(index + 1, iterations)
        }
        return stats.summary()
    }

    createStats(iterations) {
        return new SeriesStats(iterations,this.options,{score:partySuccessScore,danger:rateDanger,Summary:SimulationSummaryResult})
    }

    aggregateResults(results, requestedIterations = results.length) {
        const stats=this.createStats(requestedIterations)
        results.forEach((row,index)=>stats.add(row,index))
        return stats.summary()
    }

    expandCombatants() {
        const fighters=this.combatants
            .filter(combatant => combatant.excluded !== true)
            .flatMap(combatant => Array.from({length:copyCount(combatant,this.scene)},(_,index)=>{
                const copy=combatant.cloneForRun(index)
                if(this.scene && index>0) copy.deploy=true
                return copy
            }))
        // Resolve a token-specific UUID before the shared world Actor ID. Only
        // imported effects need rebinding, and only cloned conditions are edited.
        let sources
        for (const c of fighters) for (const effect of c.conditions) if (effect.sourceKind) {
            if (!sources) {
                sources=new Map()
                for (const fighter of fighters) {
                    if (fighter.tokenId) sources.set("token:"+fighter.tokenId,fighter.id)
                    if (fighter.actorId) {
                        const key="actor:"+fighter.actorId
                        sources.set(key,sources.has(key) ? null : fighter.id)
                    }
                }
            }
            const match=sources.get(effect.sourceKind+":"+effect.sourceCombatantId)
            if (match) effect.sourceCombatantId=match
        }
        return fighters
    }

    collectSetupWarnings(state) {
        for (const warning of state.options.warnings ?? []) state.warnings.push(warning)
        for (const combatant of state.combatants) {
            for (const warning of combatant.warnings) state.warnings.push(`${combatant.name}: ${warning}`)
            for (const action of combatant.actions.filter(entry => entry.executable !== true)) {
                state.warnings.push(`${action.name}: unsupported${action.unsupportedFormula ? " — " + action.unsupportedFormula : action.costError ? " — " + action.costError : ""}`)
            }
            if (!combatant.actions.length) state.warnings.push(`${combatant.name}: no declared actions`)
            if (combatant.actions.some(action => !action.damageFormula && ["attack","damage"].includes(action.type))) {
                state.warnings.push(`${combatant.name}: есть действие без формулы урона`)
            }
            if (!combatant.AC || !combatant.maxHP) state.warnings.push(`${combatant.name}: слишком мало данных участника`)
        }
    }

    ensureCombatantPositions(state) {
        state.combatants.forEach((combatant, index) => {
            state.teamRng?.actors?.set(combatant,{index})
            if (combatant.position) return
            if (this.scene) throw new Error(`Задайте позицию на сцене для ${combatant.name}.`)
            combatant.position = createSpawnPosition(combatant, index, state.tacticalRng, state.options)
            this.logSetup(state, `[spawn] ${combatant.name}: (${formatCoord(combatant.position.x)}, ${formatCoord(combatant.position.y)})`)
        })
    }

    rollInitiative(state, roller) {
        state.initiativeOrder=null
        let awakening,swappers,leaders
        for (const combatant of state.combatants) {
            if(combatant.srd?.ride)startRide({state,sim:this},combatant)
            const bonus = toNumber(combatant.initiativeBonus, 0)
            if (state.options.useInitiative) {
                const chance=originRule(combatant,"second-chance")
                if(chance?.resource)combatant.pools[chance.resource]=1
                const mode=luckOnOne({sim:this,state},combatant,checkMode({state},combatant,"dex",{advantage:knows(combatant,"feral-instinct")}))
                const d20=roller.d20(combatant.srd?.origins?beforeRoll(state,combatant,mode):mode)
                combatant.initiative = d20 + bonus
                this.logSetup(state, `[initiative] ${combatant.name}: d20 ${d20} + ${bonus} = ${combatant.initiative}`)
            } else {
                combatant.initiative = 10 + bonus
                this.logSetup(state, `[initiative] ${combatant.name}: fixed 10 + ${bonus} = ${combatant.initiative}`)
            }
            const powers=combatant.srd?.origins?.rules
            if(powers?.gourmet)serveMeal({sim:this,state,actor:combatant})
            if(powers?.["root-magic"])distributePouches({sim:this,state,actor:combatant,roller})
            if(powers && (powers.commander || powers["field-command"] || powers["inspire-prep"] || powers.chef))(leaders??=[]).push(combatant)
            if(combatant.srd?.origins?.rules["initiative-swap"] && state.options.useInitiative)(swappers??=[]).push(combatant)
            if(combatant.srd?.origins?.rules.revelation && state.options.useInitiative)(awakening??=[]).push(combatant)
        }
        if(leaders){
            for(const actor of leaders)leadAtStart({sim:this,state,actor,roller})
            for(const actor of leaders)if(actor.srd.origins.rules.chef && !actor.hidden && actor.engaged!==false &&
                !actor.srdIsolated && this.canAct(actor))giveTreats({sim:this,state,actor,roller},CombatActionModel)
        }
        if(swappers)initialSwap(this,state,swappers)
        if(awakening)for(const actor of awakening)revealAtInitiative({sim:this,state,actor,roller,event:srdEvent})
    }

    initiativeOrder(state) {
        if(state.orderChanges?.size)applyOrder(state)
        // A group joins the remaining queue directly. Refresh the stable
        // roster once after the change, not once per additional participant.
        if (state.initiativeOrder?.length!==state.combatants.length) {
            state.initiativeOrder=[...state.combatants].sort((a,b)=>b.initiative-a.initiative)
            state.legendaryOrder=state.initiativeOrder.filter(c=>c.legendaryActionsMax>0 || c.legendaryActionsRemaining>0)
        }
        return state.initiativeOrder
    }

    getTurnOrder(state,withExtraTurns=false,includeReserves=false,queue=null) {
        const roster=this.initiativeOrder(state)
        const participants=roster.filter(c=>(includeReserves || c.engaged!==false || withExtraTurns && (c.srdDeferredTimers?.size || c.srdSuppressed))
            && availableThisRound(c,state.round))
        if (withExtraTurns && state.round===1 && participants.some(c=>knows(c,"thiefs-reflexes"))) {
            const order=participants.map(actor=>({actor,initiative:actor.initiative}))
            for(const actor of participants) if(knows(actor,"thiefs-reflexes") && !hasCondition(actor,"surprised")) {
                order.push({actor,initiative:actor.initiative-10})
            }
            order.sort((a,b)=>b.initiative-a.initiative)
            if(queue) queue.scores=order.map(slot=>slot.initiative)
            return order.map(slot=>slot.actor)
        }
        return participants
    }

    createRoundStats(state) {
        return {
            round: state.round,
            partyDamage: 0,
            enemyDamage: 0,
            partyHealing: 0,
            enemyHealing: 0,
            aliveParty: this.aliveTeam(state, "party",originalTeam).filter(t=>!t.summonedById && !t.srdFamiliarOf && !t.srdBoundUndeadOf).length,
            aliveEnemies: this.aliveTeam(state, "enemy",originalTeam).filter(t=>!t.srdFamiliarOf).length,
            firstPartyDrop: false
        }
    }

    updateCombatantDamageStreaks(state) {
        for (const combatant of state.combatants) {
            if (combatant.currentHP > 0 && !combatant.dead) {
                combatant.roundsWithoutDamage = combatant.dealtDamageThisRound
                    ? 0
                    : combatant.roundsWithoutDamage + 1
            }
            combatant.dealtDamageThisRound = false
        }
    }

    addCombatant(state,actor,source) {
        actor.participated = actor.engaged = true
        actor.summonedRound = state.round
        actor.summonedById = source.id
        actor.createdById = source.createdById ?? source.id
        actor.initiative = source.initiative
        state.combatants.push(actor)
        if(state.laws?.size)bindLaw(state,actor)
        rememberAuras(state,actor)
        if(actor.srd?.origins)rememberDefenders(state,actor,distanceBetweenAreasFeet)
        if (state.world) attachWorld(state,actor)
        initializeArrivals(state,[actor])
        this.emit(state,"summon",actor,{sourceId:source.id})
        return actor
    }

    distance(state,actor,target) {
        return state.world ? state.world.distance(actor,target) : distanceBetweenAreasFeet(actor,target)
    }

    canTarget(state,actor,target,action) {
        if (actor===target) return srdCanTarget(actor,target,action)
        return target.engaged !== false && (action?.srd?.bloodiedDice ? overlaps(state,actor,target) :
            this.distance(state,actor,target) <= getActionRangeFeet(action,actor) + .001)
            && (target.team === actor.team || canTargetUnderConditions(actor,target))
            && srdCanTarget(actor,target,action) && legal(state,actor,target,action)
    }

    reveal(state,actor) {
        if ((!actor.hidden && !actor.sneaking) || !state.world) return
        if (actor.srd?.monster?.horror) actor.srdSuddenReveal=true
        actor.hidden=false
        actor.sneaking=false
        actor.sneakingFrom=undefined
        if (state.srdHiders?.size) recordHide(state,actor)
        state.visibilityDirty=true
        this.emit(state,"reveal",actor)
    }

    observeSpell(state,actor,action) {
        if (action.srd?.componentless) return
        if (action.type!=="attack" && (action.srd?.metamagic!=="subtle-spell" || action.srd.material)) this.reveal(state,actor)
        observe(this,state,actor,action.srd?.vocal===false ? 0 : action.srd?.vocal ? voiceRange(state,actor) : 60)
    }

    spellSound(state,actor,action,origin=null,range) {
        if (!state.world) return
        const source=origin ? {position:origin,size:{width:1,height:1},team:actor.team,srdEffects:actor.srdEffects,hidden:true} : actor
        const feet=range ?? (["thunderwave","knock"].includes(action.srd?.key) ? 300 : 60)
        observe(this,state,source,feet)
    }

    emit(state,type,actor,data={}) {
        if (!state.options.showDebugRun) return
        state.events ??= []
        const event = {type,round:state.round,actorId:actor?.houndOwner ?? actor?.id,position:clonePosition(actor?.position),...data}
        sceneFrame(state,event,actor)
        state.events.push(event)
        return event
    }

    perception(listener,source,options) {
        let distracted=false,enhanced=false
        const world=worldFor(listener)
        const base=(listener.passivePerception ?? 10+(listener.srd?.skills?.prc?.total ?? listener.abilityMods.wis ?? 0))-
            (listener.hexes?hexPerception(listener):0)
        if (options?.useAdvantage===false) return base
        if (listener.srdEffects) for (const e of listener.srdEffects) {
            if (e.removed) continue
            if (e.key==="enthrall" && (e.actorId??e.actor?.id)!==source.id) distracted=true
            if (e.key==="enhance-ability" && e.ability==="wis") enhanced=true
            if (distracted && enhanced) break
        }
        const keen=listener.srd?.monster?.keen
        const heard=keen?.hearing && !quietSteps(source) && !listener.srdSilenced && !source.srdSilenced && !hasCondition(listener,"deafened") &&
            world?.canHear(listener,source,Infinity)!==false
        const smell=keen?.smell && world?.lineOfEffect(listener,source)!==false
        const keenSight=listener.srd?.wards?.eagleEyes || keen?.sight
        const camouflage=source.srd?.wards?.elvenUp
        const sunlight=listener.srd?.monster?.sunlight && world?.sunlight?.(listener)
        const visible=(keenSight || camouflage || sunlight) && canSee({sim:this,state:{world}},listener,source,true)
        const seen=keenSight && visible
        const penalty=distracted || (!heard && !smell && ((camouflage || sunlight) && visible || dimPenalty(world,listener,source)))
        return base+(seen||heard||smell||enhanced||listener.activeGem?.gem==="topaz" ? 5 : 0)-(penalty?5:0)
    }

    hideCheck(state,actor,roller,dc,penalty=0){
        const ctx={sim:this,state,actor,roller}
        const shadows=actor.srdEffects?.find(e=>e.key==="pass-without-trace")
        const veil=shadows && nearby(ctx,shadows.actor,actor,30)?10:0
        return check(ctx,actor,"dex",dc,{skill:"ste",activity:"hide",
            advantage:knows(actor,"supreme-sneak") && (actor.movementSpent||0)<=actor.speed/2,
            total:(actor.stealth??actor.srd?.skills?.ste?.total??actor.abilityMods.dex??0)+veil-penalty})
    }

    continueHiding(state,actor,roller,observers){
        const remaining=observers.filter(t=>actor.sneakingFrom?.has(t.id))
        if(!remaining.length)return
        const quick=hasHasteAction(actor)
        const bonus=!quick && !actor.bonusSpent && (knows(actor,"cunning-action") || actor.srd?.monster?.nimbleEscape)
        if(quick)actor.hasteSpent=true
        else if(bonus)actor.bonusSpent=true
        const paid=quick || bonus || spendTurnAction(actor)
        if((quick || bonus) && limitedActions(actor))spendTurnAction(actor)
        const checks=remaining.map(t=>this.perception(t,actor,state.options))
        const stealth=paid?this.hideCheck(state,actor,roller,Math.max(...checks),5):-Infinity
        for(const [i,t] of remaining.entries())if(stealth<checks[i])actor.sneakingFrom.delete(t.id)
        if(!actor.sneakingFrom.size)this.reveal(state,actor)
        else if(paid){
            recordHide(state,actor,stealth)
            this.emit(state,"hide",actor,{stealth,name:"Скрытное перемещение"})
        }
    }

    tryHide(state,actor,roller,allowAction=false,against=null) {
        if (!this.canAct(actor)) return false
        const quick=hasHasteAction(actor)
        const bonus=!quick && !actor.bonusSpent && (knows(actor,"cunning-action") || actor.srd?.monster?.nimbleEscape ||
            knows(actor,"natures-veil") || originRule(actor,"respite") || actor.srd?.monster?.shadowStealth &&
                ["dim","dark","magicalDarkness"].includes(state.world?.illumination(actor)))
        const natural=(knows(actor,"naturally-stealthy") || originRule(actor,"mask-of-wild") || originRule(actor,"skulker") || actor.originCamouflage) && state.world?.canHideFrom
        if (!against && !quick && !bonus && !(allowAction && natural && hasActionAvailable(actor))) return false
        const opponents=against?[against]:this.aliveTeam(state,opposingTeam(actor.team))
        const canHide=()=>opponents.every(t=>natural ? state.world.canHideFrom(t,actor) : !visible(state,t,actor))
        if (!opponents.length || !canHide()) return false
        const dc=Math.max(...opponents.map(t=>this.perception(t,actor,state.options)))
        actor.endShadows?.()
        if (!against && quick) actor.hasteSpent=true
        else if (!against && bonus) actor.bonusSpent=true
        if (!against && ((!quick && !bonus) || limitedActions(actor))) spendTurnAction(actor)
        const stealth=this.hideCheck(state,actor,roller,dc)
        actor.sneaking=stealth>=dc && canHide()
        actor.sneakingFrom=actor.sneaking && state.world ? new Set(opponents.map(t=>t.id)) : undefined
        recordHide(state,actor,stealth)
        if (actor.sneaking) this.emit(state,"hide",actor,{stealth})
        return actor.sneaking
    }

    sceneDoorForSpell(state,actor,action) {
        if(!state.world) return null
        const key=action.srd?.key
        if (controlsFire(key)) return fireChoice(state,actor,action)?.id ?? null
        return doorChoice(state,actor,action)?.id ?? null
    }

    resolveSceneSpell({state,actor,action,objectPlan,flamePlan,scenePlan}) {
        if (scenePlan?.sound) {
            const {position,feet}=scenePlan
            this.emit(state,"sound",actor,{position:{...position},feet})
            observe(this,state,{position,team:actor.team,etherealPlane:scenePlan.etherealPlane,hidden:true},feet)
            return true
        }
        if (controlsFire(action.srd.key)) {
            const change=flamePlan ?? fireChoice(state,actor,action)
            if (!change || !state.world.setFlame(change.id,change.ignite)) return false
            this.emit(state,"light",actor,{lightId:change.id,open:change.ignite})
            observe(this,state)
            return true
        }
        const plan=scenePlan ?? (objectPlan?.door ? {id:objectPlan.door,open:true} : doorChoice(state,actor,action))
        if (!plan || !changeDoor(this,state,actor,plan.id,plan.open,action.range)) return false
        if (plan.existing) plan.existing.position=plan.position
        return true
    }

    checkClimbers(state) {
        for (const actor of state.srdClimbers) checkFlight({sim:this,state,actor,event:srdEvent,
            roller:state.turn?.roller ?? state.roller ?? new DiceRoller(state.rng),
            roundStats:state.turn?.roundStats ?? this.createRoundStats(state)},actor)
    }

    moved(state,actor,roller,roundStats,movedFeet,jump=false,quiet=false,previous=null) {
        if(actor.infusionTrail && state.turn?.actor===actor && actor.position)actor.infusionTrail.push({...actor.position})
        if(actor.passenger || actor.riding)mountMoved({state,sim:this,roller,roundStats},actor)
        if (actor.srdLocatedBy) actor.srdLocatedBy=undefined
        if(actor.originWhip && state.turn?.actor===actor && actor.movementSpent>0)commitWhipMovement(actor)
        if (actor.srdTight) expandBody(state,actor)
        if (actor.srdClimbing) {
            const point=actor.position
            checkFlight({sim:this,state,actor,event:srdEvent,roller,roundStats},actor)
            if (actor.position!==point) return
        }
        srdEvent({sim:this,state,actor,roller,roundStats,movedFeet,jump},"move")
        if (actor.srdSuppressed) return
        if (quiet || actor.srdQuietStep) actor.srdQuietStep=quiet
        observe(this,state,actor,quiet?0:10)
        this.emit(state,"move",actor)
        if(previous && state.polearms)poleEntry({sim:this,state,actor,roller,roundStats,event:srdEvent},previous)
    }

    returnToScene(state,actor,ctx={}) {
        if (!actor.position) return
        const guard=state.srdAntimagic?.size && actor.summonSource && {...ctx,sim:this,state,actor}
        if (guard) updateSummons(guard,actor)
        if (!state.world || actor.srdSuppressed) return
        const point=freePosition(state.world,actor,actor.position,state.combatants)
        const shifted=point.x!==actor.position.x || point.y!==actor.position.y
        actor.position=point
        if (guard && shifted) {
            updateSummons(guard,actor)
            if (actor.srdSuppressed) return
        }
        this.emit(state,"move",actor,{teleport:true})
        if(actor.flying || actor.srdFlightFloor!=null) {
            checkFlight({sim:this,state,actor,event:srdEvent,roller:ctx.roller ?? state.turn?.roller ?? state.roller ?? new DiceRoller(state.rng),
                roundStats:ctx.roundStats ?? state.turn?.roundStats ?? this.createRoundStats(state)},actor)
        }
        observe(this,state)
    }

    runTurn(state, combatant, roller, roundStats) {
        if (combatant.srdPossessed) return false
        if (combatant.srdGhostHost && keepHost(state,combatant)) {
            this.rollRecharges(combatant,roller,state.options,state)
            return this.playTurn(state,combatant.srdGhostHost.target,roller,roundStats)
        }
        const shared=combatant.srdCommand?.shared
        if (shared && combatant.srdCommand.actor.engaged!==false || combatant.srdSharedRound===state.round) return false
        if (shared || individualInsect(combatant)) combatant.srdSharedRound=state.round
        try {
            const played=this.playTurn(state,combatant,roller,roundStats)
            while (combatant.srdTimeStop?.remaining>0 && this.canAct(combatant) && !this.getWinner(state)) {
                const clock=combatant.srdTimeStop
                clock.extra=true
                clock.remaining--
                this.playTurn(state,combatant,roller,roundStats)
            }
            if (combatant.srdCompanions?.size) companionTurns(this,state,combatant,roller,roundStats)
            return played
        } finally {
            if (combatant.srdTimeStop) releaseTime(state)
        }
    }

    playTurn(state, combatant, roller, roundStats) {
        const command=combatant.srdCommand
        if (command?.natural && command.ordered && (command.actor.engaged===false || command.actor.dead ||
            command.actor.currentHP<=0 || command.actor.srdIsolated)) command.ordered=false
        if (combatant.srdTight) expandBody(state,combatant)
        if (combatant.srdDeferredTimers?.size && (combatant.dead || combatant.srdBanished || combatant.srdSuppressed))
            srdEvent({sim:this,state,actor:combatant,roller,roundStats},"absent")
        if (combatant.engaged === false || combatant.dead) return false
        const ctx = {sim:this,state,actor:combatant,roller,roundStats}
        if (combatant.srd?.monster?.regeneration) {
            regenerate(ctx)
            if (combatant.dead) return false
        }
        if (combatant.srdDelayedSpell) {
            ctx.delayed=combatant.srdDelayedSpell
            delete combatant.srdDelayedSpell
        }
        state.turn = ctx
        this.emit(state,"turn",combatant)
        resetTurnActions(combatant)
        combatant.movementSpent = 0
        combatant.srdRunUp=null
        combatant.srdWindStep=false
        if (combatant.srdQuietStep) combatant.srdQuietStep=false
        combatant.diagonalSteps = 0
        combatant.movementBonusFeet = 0
        combatant.bonusSpent = false
        combatant.disengaged = false
        if (combatant.srdGhostHost) leaveHost(ctx)
        combatant.turnSpellCast = { actionLeveled: false, bonusSpell: false, reactionSpell: false }
        this.refreshStartOfTurnDefenses(combatant)
        takeTurnSight(this,state,combatant)
        try {
            if (combatant.srdEffects?.length) takeDirection(ctx)
            if (combatant.srdBerserk || combatant.srd?.monster?.berserk) checkFrenzy(ctx)
            srdEvent(ctx,"start")
            if (this.getWinner(state)) return false
            if (combatant.concentration?.banishment) reconsiderExile(ctx)
            if (combatant.srdSong) continueSong(ctx)
            if (combatant.srdLured) this.followSong(ctx)
            return this.takeTurn(state,combatant,roller,roundStats)
        } finally {
            if (ctx.direction && !this.getWinner(state)) completeDirection({...ctx,event:srdEvent})
            if (ctx.direction) ctx.compelled=true
            srdEvent(ctx,"end")
            if (!ctx.compelled && !this.getWinner(state)) closeForCover(this,state,combatant)
            if (combatant.conditions?.length && hasCondition(combatant,"surprised"))
                combatant.conditions=combatant.conditions.filter(e=>conditionId(e)!=="surprised")
            combatant.turnSpellCast = null
            state.turn = null
        }
    }

    takeTurn(state, combatant, roller, roundStats) {
        if (state.options.useDeathSaves && originalTeam(combatant)==="party" && combatant.lifeState==="unstable" && !combatant.dead)
            this.rollDeathSave(state,combatant,roller)
        // A lost action is still a turn. Recover the shared resources once,
        // even when a condition is about to prevent a choice of action.
        if (fighting(combatant) && !combatant.dead && (combatant.lifeState==="active" || combatant.awakeAtZero) && combatant.engaged!==false) {
            combatant.legendaryActionsRemaining = combatant.legendaryActionsMax ?? getLegendaryActionBudget(combatant)
            this.rollRecharges(combatant, roller, state.options, state)
        }
        if (!this.canAct(combatant)) {
            if (combatant.activeEffects?.some(e=>e.kind==="skip-turn")) {
                this.consumeSkipTurnEffect(state,combatant)
                if (combatant.currentHP>0 && !combatant.dead) this.grantEndOfTurnEffects(state,combatant,roller)
            }
            if (combatant.currentHP > 0 && !combatant.dead && combatant.lifeState === "active") {
                combatant.turns += 1
                combatant.roundsAlive += 1
                this.expireActiveEffects(combatant, state, roller)
                return true
            }
            if (!combatant.dead && combatant.currentHP<=0) this.expireActiveEffects(combatant,state,roller)
            return false
        }

        combatant.turns += 1
        combatant.roundsAlive += 1
        if(combatant.originShell)emerge({sim:this,state,actor:combatant,roller,roundStats})
        const reckless=combatant.srd?.monster?.reckless
        if (reckless && state.options.useAdvantage && !state.turn?.confusion &&
            state.combatants.some(e=>e.team===opposingTeam(combatant.team) && e.engaged!==false && !e.dead &&
                e.currentHP>0 && this.distance(state,combatant,e)<=combatant.speed+5 && canSee({sim:this,state},combatant,e))) {
            combatant.activeEffects.push({kind:"reckless-attack",label:reckless,sourceName:reckless,tags:["advantage","reckless-attack"]})
            combatant.actionUses[reckless]=(combatant.actionUses[reckless]??0)+1
            refreshAbilityGroups(combatant)
        }
        if (state.turn?.confusion) {
            this.confusedAction(state,combatant,roller,roundStats)
            this.grantEndOfTurnEffects(state,combatant,roller)
            this.expireActiveEffects(combatant,state,roller)
            return true
        }
        if((combatant.originCrowned || combatant.originCrown) && hasActionAvailable(combatant))
            crownTurn({sim:this,state,actor:combatant,roller,roundStats},spendTurnAction)
        if(combatant.concentration?.hex?.afterTurn!=null)moveHex(this,state,combatant)
        const directive=directiveFor(combatant)
        if(combatant.srd?.magazines && !directive && hasActionAvailable(combatant))
            magazineTurn({sim:this,state,actor:combatant,roller,roundStats})
        if(state.tendonWounds?.size && hasActionAvailable(combatant) && !directive &&
            treatWound({sim:this,state,actor:combatant,roller,roundStats}))spendTurnAction(combatant)
        if ((combatant.srdEffects?.length || state.originTethers?.size) && hasActionAvailable(combatant) &&
            (!directive || directive.directive==="retreat") && (!state.turn?.delayed || combatant.srdIsolated)) {
            const escaped=srdEvent({sim:this,state,actor:combatant,roller,roundStats},"escape")
            if (escaped) spendTurnAction(combatant)
            if (!directive && escaped?.removed && escaped.fieldId) {
                const field=state.srdZones?.find(e=>e.id===escaped.fieldId)
                if (field && inside(state,field,combatant)) this.leaveField(state,combatant,roller,roundStats,field)
                if (!this.canAct(combatant) || this.getWinner(state)) return true
            }
            if (combatant.srdIsolated && !combatant.srdSwallowed) {
                this.expireActiveEffects(combatant,state,roller)
                return true
            }
        }
        if (directive && this.obeyDirective(state,combatant,roller,roundStats,directive) ||
            combatant.originHatred?.rage && hasActionAvailable(combatant) &&
            hatredTurn({sim:this,state,actor:combatant,roller,roundStats,event:srdEvent}) ||
            combatant.gruumsh?.curse===1 && hasActionAvailable(combatant) &&
            gruumshTurn({sim:this,state,actor:combatant,roller,roundStats,event:srdEvent}) ||
            combatant.srdBerserk && hasActionAvailable(combatant) && frenzyTurn({sim:this,state,actor:combatant,roller,roundStats})) {
            if (state.turn) state.turn.compelled=true
            combatant.actionSlotsRemaining=0
            combatant.turnActionSpent=true
            this.grantEndOfTurnEffects(state,combatant,roller)
            this.expireActiveEffects(combatant,state,roller)
            return true
        }

        if(combatant.nausea || combatant.fadingFlame)recoverFromMixture({sim:this,state,actor:combatant,roller,roundStats})
        const delayed=state.turn?.delayed
        if (delayed && hasActionAvailable(combatant)) {
            this.completeDelayedSpell(state,combatant,delayed,roller,roundStats)
            if (!this.canAct(combatant) || this.getWinner(state)) return true
        }
        if (combatant.srdTimeStop?.extra && !combatant.srdTimeStop.sculpted && combatant.srdTimeStop.remaining>0) {
            prepareTimeTurn({sim:this,state,actor:combatant,roller,roundStats})
            this.grantEndOfTurnEffects(state,combatant,roller)
            this.expireActiveEffects(combatant,state,roller)
            combatant.turnActionSpent=false
            return true
        }
        if (combatant.srdOrder && hasActionAvailable(combatant) &&
            orderedTurn({sim:this,state,actor:combatant,roller,roundStats})) {
            this.grantEndOfTurnEffects(state,combatant,roller)
            this.expireActiveEffects(combatant,state,roller)
            return true
        }
        if (combatant.srdCommand && !combatant.srdCommand.ordered && !state.turn?.direction) {
            this.standUp(state,combatant)
            if (!(combatant.srdCommand?.natural || combatant.srdCommand?.defensive) || !naturalDefense(this,state,combatant,roller,roundStats))
                this.tryDodge(state,combatant)
            if (state.turn) state.turn.compelled=true
            this.grantEndOfTurnEffects(state,combatant,roller)
            this.expireActiveEffects(combatant,state,roller)
            return true
        }
        if (combatant.srdFollowers?.size && !state.turn?.direction)
            orderFollowers({sim:this,state,actor:combatant},{deferCompanions:true})
        // Keep previews local to this unchanged decision. Preserve the bonus
        // action for a reachable rescue before choosing a discretionary escape.
        const planning={}
        const helping=!state.turn?.direction && hasActionAvailable(combatant) &&
            !usesPrimitiveTactics(state.options,combatant) &&
            approachFallen(this,state,combatant,roller,roundStats,planning,
                p=>getMovementCells(combatant,true,p)*5,
                (p,from)=>allowedFearStep(state,combatant,p,from),isTemporaryHpAction,evaluateHealingAction)
        let bonusActionUsed=combatant.bonusSpent || !helping && this.tryMistyStepEscape(state,combatant)
        if (!this.canAct(combatant) || this.getWinner(state)) return true
        if (!planning.stood) this.standUp(state,combatant)
        if (bonusActionUsed) delete planning.unreachable
        let preBonusAction = !bonusActionUsed && this.chooseAction(state, combatant, { slot: "bonus", phase: "preAction", planning })
        if (preBonusAction && reserveForMainSpell(this,state,combatant,preBonusAction,planning)) preBonusAction=null
        // This bonus only improves a melee hit on this turn. Wait until the
        // main action and its target are still legal after movement.
        if (preBonusAction?.srd?.eminence) {
            planning.rite=preBonusAction
            preBonusAction=null
        }
        if (!bonusActionUsed && preBonusAction) {
            delete planning.declarations
            delete planning.unreachable
            this.resolveTurnAction(state, combatant, preBonusAction, roller, roundStats)
            bonusActionUsed = true
            if (this.getWinner(state)) {
                this.grantEndOfTurnEffects(state, combatant, roller)
                this.expireActiveEffects(combatant, state, roller)
                return true
            }
        }

        if (!this.canAct(combatant)) return true
        if (state.srdWhirlwinds?.size && !state.turn?.direction && hasActionAvailable(combatant) &&
            helpWind({sim:this,state,actor:combatant,roller,roundStats})) delete planning.declarations
        if (state.srdWhelmed?.size && !state.turn?.direction && hasActionAvailable(combatant) &&
            pullAlly({sim:this,state,actor:combatant,roller,roundStats})) delete planning.declarations
        if (state.srdBurning?.size && !state.turn?.direction && hasActionAvailable(combatant) &&
            douse({sim:this,state,actor:combatant,roller,roundStats})) delete planning.declarations
        if (state.srdWakeable?.size && hasActionAvailable(combatant)) {
            if (srdEvent({ sim: this, state, actor: combatant }, "wakeAlly")) delete planning.declarations
        }
        if (state.srdZones?.length && state.world && !state.turn?.direction) {
            const current=state.turn?.actor===combatant ? state.turn : {sim:this,state,actor:combatant,roller,roundStats}
            if (combatant.concentration?.id && dropBlindScreen(current)) delete planning.declarations
            if (srdEvent(current,combatant.srdGlobe?"rollSphere":"aidSphere")) delete planning.declarations
        }
        if (combatant.srd?.archerShield && !combatant.srd.archerShield.fallbackOnly &&
            !state.turn?.direction && hasActionAvailable(combatant)) {
            if (this.archerShield(state,combatant)) delete planning.declarations
        }
        let action = hasActionAvailable(combatant) && (state.turn?.direction ?
            this.immediateAction(state,combatant) : this.chooseAction(state, combatant, { slot: "action",planning }))
        if (state.srdHands?.size && !state.turn?.direction && hasActionAvailable(combatant) &&
            (!action || action.type==="attack") &&
            srdEvent({sim:this,state,actor:combatant,roller,roundStats},"breakHand",{action})) action=null
        if (state.srdWounded?.size && !state.turn?.direction && hasActionAvailable(combatant) &&
            (!action || action.type==="attack") &&
            tendWounds({sim:this,state,actor:combatant,roller,roundStats,event:srdEvent})) {
            spendTurnAction(combatant)
            action=null
        }
        if (state.srdWebs?.size && !state.turn?.direction && hasActionAvailable(combatant) &&
            (!action || action.type==="attack") &&
            freeWebbedAlly({sim:this,state,actor:combatant,roller,roundStats})) {
            spendTurnAction(combatant)
            action=null
        }
        let declared=planning.declarations?.get(action)
        delete planning.declarations
        if (declared?.lightWalk) {
            const plan=declared.lightWalk,ctx={sim:this,state,actor:combatant}
            if (lightWalkUseful(ctx,plan,plan.steps.at(-1)))
                walkApproach(this,state,combatant,plan.steps,roller,roundStats,this.lightMovement(state,combatant))
            if (!this.canAct(combatant) || this.getWinner(state)) return true
            if (!lightWalkUseful(ctx,plan,combatant.position) || !this.isActionAvailable(action,state.options,combatant)) {
                declared=null
                action=this.immediateAction(state,combatant,action)
            } else this.logReasoning(state,combatant.name+" · подходит, чтобы осветить "+plan.target.name+" для союзников")
        }
        if (!action && state.world && hasActionAvailable(combatant) &&
            combatant.actions.some(a=>a.type==="srd" && isActionForSlot(a,"action") && this.isActionAvailable(a,state.options,combatant))) {
            // A caster without a weapon may have no legal action until a door opens.
            // Investigate using the same movement budget, then decide from the new view.
            combatant.bonusSpent=bonusActionUsed
            const changed=this.prepareMovementForAction(state,combatant,null,roller,roundStats)
            if (!this.canAct(combatant) || this.getWinner(state)) return true
            bonusActionUsed=combatant.bonusSpent
            if (!hasActionAvailable(combatant)) this.tryActionSurge(state,combatant,roller,roundStats)
            if (changed && hasActionAvailable(combatant)) action=this.chooseAction(state,combatant)
        }
        if (!action || !hasActionAvailable(combatant)) {
            if(combatant.bonusSpent && combatant.srd?.origins?.rules["bonus-limit"])
                anotherBonus({sim:this,state,actor:combatant,roller,roundStats})
            this.fallbackAction(state,combatant,roller,roundStats)
            return this.finishWithoutStrike(state,combatant,roller,roundStats,planning)
        }

        if (!declared && !bonusActionUsed && this.tryMistyStepGapClose(state, combatant, action)) {
            bonusActionUsed = true
        }

        if (!this.canAct(combatant) || this.getWinner(state)) return true
        combatant.bonusSpent=bonusActionUsed
        if(combatant.srd?.origins?.rules["joint-spells"] && !state.turn?.direction){
            const joint=jointPlan({sim:this,state,actor:combatant,action})
            if(joint)declared={joint}
        }
        // A declined Dash ends travel at this exact position. Keep the decision
        // so the same choice never consumes two rolls of tactical variance.
        let alternative
        const reconsider = () => alternative ??= this.immediateAction(state, combatant, action)
        if (!declared && action.srd?.key!=="blink-dog-teleport") {
            // With no contact, stop at the first legal firing lane. Commit
            // to the actual attack only after the usual reassessment.
            const shot=planning.noSight && action.type==="attack" && isMeleeAction(action) &&
                !usesDirectTactics(state.options,combatant) && combatant.actions.find(a=>
                    a.actionSlot==="action" && a.type==="attack" && a.tags.includes("rwak") &&
                    !a.tags.includes("thrown") && this.isActionAvailable(a,state.options,combatant))
            this.prepareMovementForAction(state, combatant, shot || action, roller, roundStats, reconsider)
        }
        if (!this.canAct(combatant) || this.getWinner(state)) return true
        if (!hasActionAvailable(combatant)) this.tryActionSurge(state,combatant,roller,roundStats)
        if (!hasActionAvailable(combatant)) {
            return this.finishWithoutStrike(state,combatant,roller,roundStats,planning)
        }

        if (alternative || !declared && !this.canActionAffectAnyTarget(state, combatant, action)) {
            action = state.world && reconsider()
        } else if (planning.noSight && !declared &&
            state.combatants.some(t=>t.team===opposingTeam(combatant.team) && t.engaged!==false &&
                !t.dead && t.currentHP>0 && visible(state,combatant,t))) {
            // A weapon picked while searching is still legal after a door opens.
            // Compare it with newly available spells before committing the action.
            const next=this.immediateAction(state,combatant,null,action)
            if (next && next!==action) {
                this.logReasoning(state,`${combatant.name}: ${action.name} → ${next.name} (обнаружена цель)`)
                action=next
            }
        }
        if (!action) {
            this.fallbackAction(state,combatant,roller,roundStats)
            return this.finishWithoutStrike(state,combatant,roller,roundStats,planning)
        }
        if (planning.rite && !combatant.bonusSpent && action.type==="attack" && action.tags.includes("mwak") &&
            this.isActionAvailable(planning.rite,state.options,combatant) && this.canActionAffectAnyTarget(state,combatant,action))
            this.resolveTurnAction(state,combatant,planning.rite,roller,roundStats)
        this.resolveTurnAction(state, combatant, action, roller, roundStats,declared)
        while (hasActionAvailable(combatant) && !combatant.srdTimeStop && this.canAct(combatant) && !this.getWinner(state)) {
            const next = state.world ? this.immediateAction(state,combatant) : this.chooseAction(state,combatant,{slot:"action"})
            if (!next || !this.canActionAffectAnyTarget(state,combatant,next)) break
            const before = combatant.actionSlotsRemaining
            this.resolveTurnAction(state,combatant,next,roller,roundStats)
            if (combatant.actionSlotsRemaining >= before) break
        }
        if (hasHasteAction(combatant) && !combatant.srdTimeStop)
            this.tryHastedStrike(state,combatant,roller,roundStats)
        if (!hasActionAvailable(combatant) && !combatant.srdTimeStop) this.tryActionSurge(state,combatant,roller,roundStats)

        if (this.getWinner(state)) {
            this.grantEndOfTurnEffects(state, combatant, roller)
            this.expireActiveEffects(combatant, state, roller)
            combatant.turnActionSpent = false
            return true
        }

        if (!combatant.srdTimeStop && !combatant.bonusSpent && this.canAct(combatant)) {
            const bonusAction = this.chooseAction(state, combatant, { slot: "bonus", phase: "postAction", afterAction: action })
            if (bonusAction) this.resolveTurnAction(state, combatant, bonusAction, roller, roundStats)
        }
        if(combatant.bonusSpent && combatant.srd?.origins?.rules["bonus-limit"])
            anotherBonus({sim:this,state,actor:combatant,roller,roundStats},null,action)

        if (state.world) {
            if (state.turn?.shot) takeCover(this,state,combatant,roller,roundStats,
                p=>getMovementCells(combatant,false,p)*5,p=>allowedFearStep(state,combatant,p))
            this.tryHide(state,combatant,roller)
        }
        this.grantEndOfTurnEffects(state, combatant, roller)
        this.expireActiveEffects(combatant, state, roller)
        combatant.turnActionSpent = false

        return true
    }

    finishWithoutStrike(state,actor,roller,roundStats,planning) {
        // Dodge, a blocked path or Dash may bypass the normal post-action
        // choice. Recheck the deferred ward after any movement or reactions.
        if (planning.deferredWard && !actor.bonusSpent && !actor.srdTimeStop &&
            this.canAct(actor) && !this.getWinner(state))
            this.resolveTurnAction(state,actor,planning.deferredWard,roller,roundStats)
        this.grantEndOfTurnEffects(state,actor,roller)
        this.expireActiveEffects(actor,state,roller)
        actor.turnActionSpent=false
        return true
    }

    consumeSkipTurnEffect(state, combatant) {
        const effects = normalizeActiveEffects(combatant.activeEffects)
        const skip = effects.find(effect => effect.kind === "skip-turn")
        if (!skip) return false

        combatant.activeEffects = effects.filter(effect => effect.kind !== "skip-turn")
        refreshAbilityGroups(combatant)
        this.log(state, `${combatant.name} loses the turn (${skip.label || skip.sourceName || "slowed"})`)
        return true
    }

    grantEndOfTurnEffects(state, combatant, roller) {
        if (!combatant || combatant.currentHP <= 0 || combatant.dead) return
        const providers = state.combatants
            .filter(actor => actor.team === combatant.team && actor.currentHP > 0 && !actor.dead)
            .flatMap(actor => normalizeActiveEffects(actor.activeEffects)
                .filter(effect => effect.endOfTurnTempHpFormula)
                .map(effect => ({ actor, effect })))

        for (const { actor, effect } of providers) {
            if (!isCombatantInEffectArea(actor, combatant, effect)) continue
            const amount = Math.max(0, Math.floor(roller.roll(effect.endOfTurnTempHpFormula)))
            if (!offerTemporaryHP(combatant,amount,effect)) continue
            this.log(state, `${actor.name} grants ${combatant.name} ${amount} temp HP (${effect.label || effect.sourceName || effect.kind})`)
        }
    }

    teleport(state,actor,point,action) {
        const position = {...actor.position,...point}
        const destination = {position,size:actor.size}
        const power=isOriginTransfer(action)
        if(power){
            if(!canTransfer({sim:this,state,actor,action},position,getMovementCells(actor,true)))return false
        }else if (state.world && (!state.world.canPlace(actor,position,state.combatants) || !state.world.canSee(actor,destination)
            || this.distance(state,actor,destination)>action.range)) return false
        if (actor.bonusSpent || !this.canAct(actor) || !this.isActionAvailable(action,state.options,actor)) return false
        const roller=state.roller ?? new DiceRoller(state.rng)
        const roundStats=state.turn?.roundStats ?? state.rounds.at(-1) ?? this.createRoundStats(state)
        const slot=this.consumeAction(actor,action,{state}) || action.srd?.level || action.spellLevel
        if(!power)this.observeSpell(state,actor,action)
        if (!power && srdEvent({sim:this,state,actor,action,roller,roundStats},"counter",{action,slot})) {
            this.emit(state,"counter",actor,{name:action.name})
            return false
        }
        if (!this.canAct(actor) || this.getWinner(state)) return false
        const ctx={sim:this,state,actor,action,roller,roundStats,event:srdEvent}
        const jump=action.srd?.originKey==="rabbit-hop" || power && action.srd.originVariant==="jet"
        if (!jump && !srdEvent(ctx,"teleport",{position})) return false
        if(power){
            transferEffect(ctx,true)
            this.emit(state,"action",actor,{actionId:action.id,name:action.name})
        }
        actor.position = position
        this.moved(state,actor,roller,roundStats,0,jump)
        if(power && this.canAct(actor))transferEffect(ctx,false)
        return true
    }

    tryMistyStepEscape(state, actor) {
        if (!actor?.position) return false
        if (!this.isRangedOrCaster(actor, state.options)) return false
        if (!this.getReachThreats(state, actor).length) return false

        const action = actor.actions
            .filter(entry => entry.disabled !== true && entry.actionSlot === "bonus")
            .filter(entry => isMistyStepAction(entry))
            .filter(entry => this.isActionAvailable(entry, state.options, actor))
            .sort((left, right) => (left.spellLevel || 0) - (right.spellLevel || 0))[0]
        if (!action) return false

        const plannedAction = this.peekMainActionForMistyStep(state, actor)
        if (!plannedAction || !this.shouldKeepDistance(actor, plannedAction, state.options)) {
            this.logReasoning(state, `${actor.name} skips ${action.name}: planned action ${plannedAction?.name ?? "none"} does not need ranged escape`)
            return false
        }

        const oldPosition = clonePosition(actor.position)
        const enemies=this.aliveTeam(state,opposingTeam(actor.team)).filter(t=>visible(state,actor,t))
        let distanceCells = Math.max(1, toNumber(action.range, 30) / 5)
        if (!state.world) {
            const target=closestCombatant(actor,enemies)
            if (!target) return false
            distanceCells=Math.min(distanceCells,retreatCells(actor,target,plannedAction))
            if (distanceCells<=0) return false
        }
        const landing = moveAwayFromEnemies(actor,enemies,distanceCells)
        if (!this.teleport(state,actor,landing,action)) return !!actor.bonusSpent
        this.log(state, `[teleport] ${actor.name} uses ${action.name}: (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)})`)
        return true
    }

    peekMainActionForMistyStep(state, actor) {
        if (!hasActionAvailable(actor)) return null

        const downedAlly = state.combatants
            .filter(ally => ally.team === actor.team && !ally.dead && ally.currentHP <= 0)
            .sort((left, right) => left.currentHP - right.currentHP)[0]
        if (downedAlly) {
            const heal = actor.actions
                .filter(action => action.disabled !== true && action.type === "heal" && !isTemporaryHpAction(action) && isActionForSlot(action, "action") && canUseActionInTurnSlot(action, "action", { phase: "main" }) && this.isActionAvailable(action, state.options, actor))
                .sort((left, right) => scoreHealingAction(right) - scoreHealingAction(left))[0]
            if (heal) return heal
        }

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const allies = this.aliveTeam(state, actor.team)
        const effect = actor.actions
            .filter(action => action.disabled !== true && action.type === "effect" && isActionForSlot(action, "action") && canUseActionInTurnSlot(action, "action", { phase: "main" }) && this.isActionAvailable(action, state.options, actor))
            .filter(action => shouldUseEffectAction(actor, action, enemies, allies))
            .map(action => ({
                action,
                score: evaluateEffectAction(action, actor, allies, enemies, state.options).score
            }))
            .filter(entry => entry.score >= state.options.effectActionScoreThreshold)
            .sort((left, right) => right.score - left.score)[0]?.action
        if (effect) return effect

        return actor.actions
            .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect" && isActionForSlot(action, "action") && canUseActionInTurnSlot(action, "action", { phase: "main" }) && this.isActionAvailable(action, state.options, actor))
            .map(action => ({
                action,
                score: scoreAction(projectedOffense(this,state,actor,action), state.round, enemies, state.options,undefined,actor)
            }))
            .sort((left, right) => right.score - left.score)[0]?.action ?? null
    }

    tryMistyStepGapClose(state, actor, plannedAction) {
        if (!actor?.position || !plannedAction || plannedAction.actionSlot !== "action") return false
        if (!["attack", "save", "damage"].includes(plannedAction.type)) return false

        const action = actor.actions
            .filter(entry => entry.disabled !== true && entry.actionSlot === "bonus")
            .filter(entry => isMistyStepAction(entry))
            .filter(entry => this.isActionAvailable(entry, state.options, actor))
            .sort((left, right) => (left.spellLevel || 0) - (right.spellLevel || 0))[0]
        if (!action) return false
        if (isLeveledSpellAction(action) && isLeveledSpellAction(plannedAction)) return false

        const target = this.chooseMovementTarget(state, actor, plannedAction)
        if (!target) return false

        const rangeFeet = getActionRangeFeet(plannedAction)
        const movementCells = getMovementCells(actor)
        const walkingPosition = moveTowardRange(actor, target, rangeFeet / 5, movementCells)
        if (isWithinFeet({ ...actor, position: walkingPosition }, target, rangeFeet)) return false

        const teleportCells = Math.max(1, toNumber(action.range, 30) / 5)
        const oldPosition = clonePosition(actor.position)
        const teleportPosition = moveTowardRange(actor, target, rangeFeet / 5, teleportCells)
        if (!positionsDiffer(oldPosition, teleportPosition)) return false

        const afterTeleportWalk = moveTowardRange({ ...actor, position: teleportPosition }, target, rangeFeet / 5, movementCells)
        if (!isWithinFeet({ ...actor, position: afterTeleportWalk }, target, rangeFeet)) return false

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const plannedScore = scoreAction(projectedOffense(this,state,actor,plannedAction), state.round, enemies, state.options,undefined,actor)
        const reachableScore = this.bestReachableActionScoreAfterMovement(state, actor, plannedAction)
        const slotCost = estimateMistyStepSlotCost(action)
        const net = plannedScore - reachableScore - slotCost
        this.logReasoning(state, `${actor.name} ${action.name} gap-close for ${plannedAction.name}: score ${formatScore(plannedScore)}, reachable ${formatScore(reachableScore)}, slot cost ${formatScore(slotCost)}, net ${formatScore(net)}`)
        if (net <= 0) return false

        if (!this.teleport(state,actor,teleportPosition,action)) return !!actor.bonusSpent
        this.log(state, `[teleport] ${actor.name} uses ${action.name} to close: (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)}) toward ${target.name}`)
        return true
    }

    bestReachableActionScoreAfterMovement(state, actor, excludedAction = null) {
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const movementCells = getMovementCells(actor)
        return Math.max(0, ...actor.actions
            .filter(action => action !== excludedAction)
            .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect" && action.actionSlot === "action")
            .filter(action => this.isActionAvailable(action, state.options, actor))
            .filter(action => {
                const target = this.chooseMovementTarget(state, actor, action)
                if (!target) return false
                const moved = moveTowardRange(actor, target, getActionRangeFeet(action) / 5, movementCells)
                return isWithinFeet({ ...actor, position: moved }, target, getActionRangeFeet(action))
            })
            .map(action => scoreAction(projectedOffense(this,state,actor,action), state.round, enemies, state.options,undefined,actor)))
    }

    tryHastedStrike(state,actor,roller,roundStats) {
        if (!this.canAct(actor) || this.getWinner(state)) return false
        let best,part,score=-1
        for(const action of actor.actions) {
            if (action.type!=="attack" || action.actionSlot!=="action" || action.components.length ||
                action.tags.includes("spell") || action.tags.includes("multiattack") ||
                !this.isActionAvailable(action,state.options,actor)) continue
            const strike=action.attacks[0]
            if (!strike || !isWeaponAttackAction(action,strike)) continue
            const value=attackDamageAverage(strike)
            if (value<=score || !this.canActionAffectAnyTarget(state,actor,action)) continue
            best=action
            part=strike
            score=value
        }
        if (!best) return false
        const target=this.chooseTargets(state,actor,best)[0]
        if (!target) return false
        actor.hasteSpent=true
        this.consumeAction(actor,best,{withinAttack:true})
        const name=(part.name || best.name)+" (Ускорение)"
        this.emit(state,"action",actor,{actionId:best.id,name,targetId:target.id})
        this.resolveAttackDamage(state,actor,target,best,roller,roundStats,{...part,name})
        return true
    }

    archerShield(state,actor,afterMovement=false) {
        const {archerShield:shield,carriesShield}=actor.srd
        if (actor.srdHold || actor.srdFrozen || limitedActions(actor) && actor.bonusSpent) return false
        if (!carriesShield && actor.actions.some(a=>a.srd?.ammunition && a.tags.includes("twoHanded") && shotsLeft(actor,a)>0))
            return false
        const targets=this.aliveTeam(state,opposingTeam(actor.team))
        if (!targets.length) return false
        let canShoot=false
        // After the last available strike has been checked, walking speed
        // cannot bridge a remaining gap, for example to a flying creature.
        const reach=afterMovement ? null : getMovementCells(actor)*5+getMeleeThreatReachFeet(actor)
        for (const target of targets) {
            const distance=this.distance(state,actor,target)
            if (!canSee({sim:this,state},actor,target) || !canTargetUnderConditions(actor,target)) continue
            if (reach!==null && distance<=reach+.001) return false
            for (const action of actor.actions) {
                if (action.actionSlot!=="action" || action.disabled || !action.srd?.ammunition) continue
                if (shotsLeft(actor,action)<1) continue
                if (!this.canTarget(state,actor,target,action)) continue
                if (!action.tags.includes("twoHanded")) {
                    if (this.isActionAvailable(action,state.options,actor)) return false
                    continue
                }
                if (distance>(normalRangeFeet(action) || action.range)+.001) continue
                const free=Object.create(actor)
                if (state.srdRegisteredFields) registerFields(state,[free])
                free.srd=Object.assign(Object.create(actor.srd),{carriesShield:false})
                if (this.isActionAvailable(action,state.options,free)) canShoot=true
            }
        }
        if (carriesShield && !canShoot || !spendTurnAction(actor)) return false
        actor.AC+=carriesShield ? -shield.bonus : shield.bonus
        actor.srd.carriesShield=!carriesShield
        actor.srd.shieldBonus=carriesShield ? 0 : shield.bonus
        actor.srd.metalShield=!carriesShield && shield.metal
        refreshHands(actor)
        const name=carriesShield?"Снять щит":"Надеть щит"
        actor.actionUses[name]=(actor.actionUses[name] || 0)+1
        this.emit(state,"shield",actor,{name,ac:actor.AC})
        this.log(state,actor.name+" — "+name+", КД "+actor.AC)
        return true
    }

    aggressive(state,actor,target,next,origin=actor.position) {
        if (!actor.srd?.monster?.aggressive || actor.bonusSpent || limitedActions(actor) || !this.canAct(actor)
            || !target?.position || target.team!==opposingTeam(actor.team) || target.engaged===false || target.dead ||
            target.currentHP<=0 || target.hidden || !canSee({sim:this,state},actor,target)) return false
        const distance=position=>this.distance(state,{position,size:actor.size},target)
        if (distance(next)>=distance(origin)-.001) return false
        actor.bonusSpent=true
        actor.endShadows?.()
        actor.actionUses["Агрессивность"]=(actor.actionUses["Агрессивность"] ?? 0)+1
        this.log(state,actor.name+" — Агрессивность, сближение с "+target.name)
        return true
    }

    unarmedStrike(actor) {
        return new CombatActionModel({type:"attack",name:"Безоружный удар",range:5,
            tags:["weaponAttack","melee","str","unarmed"],attackBonus:actor.proficiencyBonus+(actor.abilityMods.str || 0),
            damageFormula:String(Math.max(0,1+(actor.abilityMods.str || 0))),damageType:"bludgeoning"})
    }

    bonusMovement(actor,disengage=false) {
        if(!this.canAct(actor) || disengage && (actor.gruumsh?.curse===3 || actor.originGrowth?.mode==="heroism")) return false
        if(disengage && !actor.disengaged && originRule(actor,"cat-disengage") && feline(actor)){
            actor.disengaged=true
            return true
        }
        const cunning=!actor.bonusSpent && (knows(actor,"cunning-action") || disengage && actor.srd?.monster?.nimbleEscape || !disengage && !!actor.srd?.origins?.rules.charger)
        if (!cunning && hasHasteAction(actor)) actor.hasteSpent=true
        else {
            if(actor.bonusSpent)return false
            if(!cunning && (disengage || !adrenaline(actor))){
                if(!(knows(actor,"step-of-the-wind") && usePool(actor,actor.srd.poolKeys?.["monks-focus"])))return false
                actor.srdWindStep=true
            }
            actor.bonusSpent=true
        }
        actor.endShadows?.()
        if (limitedActions(actor)) spendTurnAction(actor)
        if (disengage) {
            actor.disengaged=true
            actor.actionUses.Disengage=(actor.actionUses.Disengage??0)+1
        }
        return true
    }

    lightMovement(state,actor) {
        return {
            left:p=>getMovementCells(actor,false,p)*5,
            allowedStep:(p,from=actor.position)=>allowedFearStep(state,actor,p,from)
        }
    }

    planLightWalk(state,actor,target,radius) {
        // The circular edge of the light need not match the grid distance.
        // Inspect the prefix of a single route and stop at the first useful square.
        const {world}=state
        return safeApproach(this,state,actor,target,world.grid.feet,this.lightMovement(state,actor),
            getMeleeThreatReachFeet,probe=>world.lightsOverlap({position:probe.position,radius},
                {position:target.position,radius:0}))
    }

    prepareMovementForAction(state, actor, action, roller, roundStats, reconsider, betweenTarget=null, forced=false) {
        if (!actor?.position || (!action && !state.world) || state.turn?.direction && !state.turn.direction.entry.removed) return false
        if(actor.foldedChain && !forced)readyChain({sim:this,state,actor,action})
        if(!betweenTarget && !forced && actor.srd?.origins && action?.type==="attack" &&
            (actor.srd.origins.rules["border-step"] || actor.srd.origins.rules.lunge) && isMeleeAction(action) &&
            prepareReach({sim:this,state,actor,action,roller,roundStats},getActionRangeFeet(action)))return true
        if (state.world) {
            let rushTarget
            const initialBonus=actor.movementBonusFeet || 0
            const movement = {
                between:!!betweenTarget && !forced,
                voluntary:!betweenTarget && !forced,
                forced:forced && betweenTarget,
                allowedTarget: target => canTargetUnderConditions(actor,target) && srdCanTarget(actor,target,action),
                allowedStep: (position,from=actor.position) => {
                    if (rushTarget && (rushTarget.dead || this.distance(state,{position,size:actor.size},rushTarget) >=
                        this.distance(state,{position:from,size:actor.size},rushTarget)-.001)) return false
                    return allowedFearStep(state,actor,position,from)
                },
                full: step => {
                    const to=movement.destination
                    const bonus=to && pursuit(state,actor,to)
                    const approach=bonus && (!step || this.distance(state,{position:step,size:actor.size},to)<this.distance(state,actor,to))
                    return getMovementCells(actor,true,step,false,approach?bonus:0)*5
                },
                left: step => {
                    const speed=movement.full(step)
                    return speed ? Math.max(0,speed+(actor.movementBonusFeet||0)-(actor.movementSpent??0)) : 0
                },
                ink: !forced && actor.srd?.origins?.rules.ink && (()=>tattooMove(state,actor)),
                dive: () => !betweenTarget && !forced && spendTurnAction(actor),
                dash: (step,target,rushAllowed=true) => {
                    if (betweenTarget || !hasActionAvailable(actor)) return false
                    if(actor.srd?.origins && feline(actor)){
                        actor.movementBonusFeet=(actor.movementBonusFeet||0)+movement.full(step)
                        this.emit(state,"move",actor,{name:"Кошачье проворство"})
                        return true
                    }
                    if (rushAllowed && this.aggressive(state,actor,target,step)) {
                        rushTarget=target
                        actor.movementBonusFeet=initialBonus+movement.full(step)
                        this.emit(state,"aggressive",actor,{targetId:target.id})
                        return true
                    }
                    if (!this.bonusMovement(actor)) {
                        if (reconsider?.()) return false
                        spendTurnAction(actor)
                    }
                    actor.movementBonusFeet = (actor.movementBonusFeet || 0) + movement.full(step)
                    if(actor.srd?.origins)actor.originDashed=true
                    actor.actionUses.Dash = (actor.actionUses.Dash ?? 0)+1
                    this.emit(state,"dash",actor)
                    this.log(state,`[dash] ${actor.name} — Рывок`)
                    return true
                }
            }
            if (!betweenTarget && actor.srd?.monster?.body) {
                const path=enterBodyPath({sim:this,state,actor,action},movement.left(actor.position),dangerousPath(state,actor))
                if (path) {
                    let moved=false
                    for (const step of path) {
                        if (!this.canAct(actor) || this.getWinner(state) || !movement.allowedStep(step) ||
                            step.doorId && !state.world.doors.get(step.doorId) && !changeDoor(this,state,actor,step.doorId,true) ||
                            !travelStep(this,state,actor,step,roller,roundStats,movement.left)) break
                        moved=true
                    }
                    return moved
                }
            }
            const range=getActionRangeFeet(action)
            const flew=forced ? false : state.world.hasWater && state.world.waterAt(actor) ?
                swimForAction({sim:this,state,actor,roller,roundStats},action,range,movement) :
                actor.srdEffects?.some(e=>e.key==="etherealness") ?
                flyForAction({sim:this,state,actor,roller,roundStats,event:srdEvent},action,range,movement,true) :
                actor.srdEffects?.some(e=>e.key==="levitate") ?
                floatForAction({sim:this,state,actor,roller,roundStats},action,range) :
                actor.movement?.fly>0 && flyForAction({sim:this,state,actor,roller,roundStats,event:srdEvent},action,range,movement)
            if (!flew && movement.voluntary && this.sceneRetreat(state,actor,action,roller,roundStats,movement)) return true
            let preferred=flew ? null : betweenTarget
            const moved=travel(this,state,actor,action,roller,roundStats,movement,range,()=>{
                const selected=preferred
                preferred=null
                return selected || action && this.chooseMovementTarget(state,actor,action)
            })
            if (rushTarget) actor.movementBonusFeet=initialBonus
            if (actor.originDashed) goringRush({sim:this,state,actor,roller,roundStats})
            if (!moved && !flew && movement.voluntary && action?.type==="attack" &&
                action.tags.includes("rwak") && !action.isAoE) {
                if (action.tags.includes("thrown"))
                    return approachThrow(this,state,actor,action,roller,roundStats,movement,getMeleeThreatReachFeet)
                return lineUpShot(this,state,actor,action,Math.min(range,normalRangeFeet(action)||Infinity),
                    roller,roundStats,movement,getMeleeThreatReachFeet)
            }
            return moved || flew
        }

        if (!this.canAct(actor) || this.getWinner(state)) return false
        let target = this.chooseMovementTarget(state, actor, action)
        if (!target) return false
        const rangeFeet = getActionRangeFeet(action)
        let moved = false
        if (this.shouldKeepDistance(actor, action, state.options)) {
            // A voluntary retreat must not cost another action just to get
            // back into range. Use the normal range for this positioning.
            const spare=retreatCells(actor,target,action,rangeFeet)
            if (spare>0) moved=this.moveAwayFromThreatEnvelope(state,actor,roller,roundStats,spare)
            if (moved) {
                if (!this.canAct(actor) || this.getWinner(state)) return true
                if (target.dead || !target.currentHP || target.team===actor.team) {
                    target=this.chooseMovementTarget(state,actor,action)
                    if (!target) return true
                }
            }
        }
        const withinReach=()=>action.srd?.bloodiedDice ? overlaps(state,actor,target) : isWithinFeet(actor,target,rangeFeet)
        if (!withinReach()) {
            moved = this.moveTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action) || moved
        }
        while (this.canAct(actor) && !this.getWinner(state) && !withinReach() && hasActionAvailable(actor)) {
            const dashed = this.dashTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action)
            if (!dashed) break
            moved = true
        }

        return moved
    }

    offensiveTargets(state,actor,action) {
        if (action?.srd?.drain==="kiss" || action?.srd?.drain==="psychic") {
            return state.combatants.filter(t=>t!==actor && !t.dead && t.currentHP && t.engaged!==false &&
                (t.srdFeyCharm?.actor===actor || t.srd?.willing===true) && srdCanTarget(actor,t,action))
        }
        const team=opposingTeam(actor.team)
        return state.combatants.filter(t=>t.engaged!==false && t.team===team && !t.dead &&
            (fighting(t) || canStopRegeneration(t,action?.damageType,state.options)))
    }

    canActionAffectAnyTarget(state, actor, action) {
        if(actor?.srd?.origins?.rules["joint-spells"] && jointPlan({sim:this,state,actor,action}))return true
        if (action?.components?.length) return action.components.some(component=>{
            const part=liveComponent(actor,component)
            return part && this.isActionAvailable(part,state.options,actor) &&
                state.combatants.some(t=>t.team===opposingTeam(actor.team) && !t.dead && (fighting(t) || canStopRegeneration(t,part.damageType,state.options)) && this.canTarget(state,actor,t,part))
        })
        if (action?.type === "srd") {
            const ctx={sim:this,state,actor,action}
            return (action.srd?.key==="greater-restoration" ? srdTargets(ctx,{deciding:true}) : srdTargets(ctx)).length>0
        }
        if (action && (state.world || action.srd?.drain || action.srd?.specialThrow)) {
            if (action.type==="effect") return this.effectRecipients(state,actor,action).length>0
            if (action.type === "heal") return chooseHealingTargets(state,actor,action).length>0
            return this.offensiveTargets(state,actor,action).some(t=>this.canTarget(state,actor,t,action))
        }
        if (!action || action.type === "heal" || action.type === "effect") return true
        const enemies = this.offensiveTargets(state,actor,action)
        return enemies.some(enemy => action.srd?.bloodiedDice ? overlaps(state,actor,enemy) :
            isWithinFeet(actor, enemy, getActionRangeFeet(action,actor)))
    }

    chooseMovementTarget(state, actor, action) {
        if (action?.srd?.drain) return this.offensiveTargets(state,actor,action)
            .find(t=>srdCanTarget(actor,t,action) && located(state,actor,t,action))
        const owner=actor.srdNemesis
        if (owner && owner.team!==actor.team && owner.engaged!==false && !owner.dead && owner.currentHP>0 &&
            canTargetUnderConditions(actor,owner) && srdCanTarget(actor,owner,action) && located(state,actor,owner,action)) return owner
        if (action?.type === "srd") return srdTargets({sim:this,state,actor,action},{ignoreRange:true}).find(t=>visible(state,actor,t))
        if (state.world) {
            const targets = state.combatants.filter(t=>t.engaged && !t.dead && located(state,actor,t,action))
            if (action.type==="heal") return targets.find(t=>t.team===actor.team && t.currentHP<=0)
            if (action.type==="effect" && ["ally","allies"].includes(getEffectTargetMode(action,action.effect))) {
                return targets.find(t=>t.team===actor.team && !hasActiveEffect(t,action.effect.kind))
            }
            const enemies = targets.filter(t=>t.team!==actor.team && (fighting(t) || canStopRegeneration(t,action.damageType,state.options)) &&
                canTargetUnderConditions(actor,t) && srdCanTarget(actor,t,action))
            if (enemies.length < 2) return enemies[0] ?? null

            // Prefer a productive hit this turn. Only check a second path when
            // another target scores higher and could be reached without Dash.
            const walk = getMovementCells(actor)*5
            const range = getActionRangeFeet(action)
            const skill = getTacticalIntelligenceScale(state.options,actor)
            const compare = walk > 0 && skill > 0 && isDamagingAction(action) && !action.isAoE
            let nearest = null, shortest = Infinity, best = null, bestScore = -Infinity
            for (const target of enemies) {
                const distance = state.world.distance(actor,target)
                if (distance < shortest) {
                    shortest = distance
                    nearest = target
                }
                const gap = Math.max(0,distance-range)
                if (!compare || gap > walk) continue
                const value = scoreTargetChoice(action,state.round,target,state.options,actor,state,undefined,this)
                const score = value / (1 + (1-skill)*gap/walk)
                if (score > bestScore) {
                    best = target
                    bestScore = score
                }
            }
            if (!best || best === nearest) return nearest
            const route = state.world.path(actor,best,range,state.combatants)
            return route.length && sum(route.map(step=>step.cost)) <= walk ? best : nearest
        }
        if (action?.type === "heal") return this.chooseHealingMovementTarget(state, actor)

        if (action?.type === "effect") {
            const effect = normalizeActiveEffect(action.effect ?? {})
            const mode = getEffectTargetMode(action, effect)
            if (mode === "self") return actor

            const enemies = this.aliveTeam(state, opposingTeam(actor.team))
            if (mode === "enemy" || mode === "enemies") {
                return this.chooseTargets(state, actor, action, { ignoreRange: true, suppressReasoning: true })[0] ?? closestCombatant(actor, enemies)
            }

            const allies = this.aliveTeam(state, actor.team)
            return getEffectTargetCandidates(action, actor, allies, enemies)
                .map(ally => ({
                    ally,
                    evaluation: evaluateEffectOnTarget(action, actor, ally, enemies, state.options)
                }))
                .sort((left, right) => right.evaluation.score - left.evaluation.score)
                .map(entry => entry.ally)[0] ?? actor
        }

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        return this.chooseTargets(state, actor, action, { ignoreRange: true, suppressReasoning: true })[0] ?? closestCombatant(actor, enemies)
    }

    chooseHealingMovementTarget(state, actor) {
        return chooseHealingTargets(state, actor, { healingFormula: "1" })[0] ?? null
    }

    shouldKeepDistance(actor, action, options = {}) {
        if (usesDirectTactics(options,actor) && (actor.currentHP>actor.maxHP/4 || usesPrimitiveTactics(options,actor))) return false
        if (!isRangedMovementAction(action, options)) return false
        if (isMeleeAction(action)) return false
        const tags = getActionTagSet(action, action?.attacks?.[0] ?? action)
        return tags.has("ranged") || tags.has("rwak") || tags.has("rsak") || getActionRangeFeet(action) > toNumber(options.rangedDistanceThresholdFeet, 30)
    }

    isRangedOrCaster(actor, options = {}) {
        const actions = actor?.actions ?? []
        const attackActions = actions.filter(action => action.disabled !== true && ["attack", "save", "damage"].includes(action.type))
        if (!attackActions.length) return false
        return attackActions.some(action => isRangedMovementAction(action, options) && !isMeleeAction(action))
    }

    sceneRetreat(state,actor,action,roller,stats,movement) {
        if (actor.srdHold || action?.isAoE || action?.aoeShape || !this.shouldKeepDistance(actor,action,state.options) ||
            !this.canAct(actor) || !hasActionAvailable(actor)) return false
        const {world,options}=state
        const feet=world.grid.feet
        const left=movement.left(actor.position)
        if (left<feet) return false
        const range=Math.min(getActionRangeFeet(action),normalRangeFeet(action)||Infinity)
        let threat,goal,margin=0,closest=Infinity
        const melee=[]
        for (const foe of this.aliveTeam(state,opposingTeam(actor.team))) {
            if (foe.engaged===false || foe.srdIsolated) continue
            const distance=this.distance(state,actor,foe)
            if (distance+feet<=range && distance<closest && this.canTarget(state,actor,foe,action)) {
                goal=foe
                closest=distance
            }
            const reach=getMeleeThreatReachFeet(foe)
            const advance=Math.max(0,foe.speed||0)*options.threatMovementMultiplier
            if (!reach || distance>reach+Math.max(left,advance) ||
                !this.canAct(foe) || !legal(state,actor,foe)) continue
            melee.push({foe,reach,distance})
            const gap=reach+advance+feet-distance
            if (gap>=feet && gap>margin) {
                margin=gap
                threat=foe
            }
        }
        if (!threat || !goal) return false
        if (skirmisher(options,actor) && action.tags.includes("rwak") && !action.tags.includes("thrown") &&
            firingLane(this,state,actor,action).hold) return false
        if (usesDirectTactics(options,actor) && !melee.some(t=>t.distance<=t.reach)) return false
        const budget=Math.min(left,range-closest,margin)
        const path=world.path(actor,threat,0,state.combatants,budget,null,dangerousPath(state,actor))
        if (!path?.length) return false
        const projected=Object.create(actor)
        if (state.srdRegisteredFields) registerFields(state,[projected])
        let moved=false
        for (const step of path) {
            // No speculative door, portal or transit through an occupied cell on a voluntary retreat.
            if (step.teleport || step.doorId || step.passageCost || !movement.allowedStep(step) || !this.canAct(actor) ||
                this.getWinner(state) || !this.canAct(goal) || goal.team===actor.team) break
            projected.position=step
            if (this.distance(state,projected,goal)>range || !this.canTarget(state,projected,goal,action) ||
                melee.some(({foe,reach,distance})=>foe!==threat && distance>reach && this.distance(state,projected,foe)<=reach)) break
            if (!travelStep(this,state,actor,step,roller,stats,movement.left,null,true)) break
            moved=true
        }
        return moved
    }

    useDisengageAction(actor) {
        if (actor.gruumsh?.curse===3 || actor.originGrowth?.mode==="heroism" || !hasActionAvailable(actor)) return false
        spendTurnAction(actor)
        actor.disengaged=true
        actor.actionUses.Disengage=(actor.actionUses.Disengage??0)+1
        return true
    }

    moveAwayFromThreatEnvelope(state, actor, roller, roundStats, maxCells=Infinity) {
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const threats = enemies.filter(enemy => distanceBetweenCombatantsFeet(actor, enemy) <= getThreatEnvelopeFeet(enemy, state.options))
        if (!threats.length) return false

        const attacks=new Map()
        const reachThreats = this.getReachThreats(state, actor, attacks)
        if (!reachThreats.length && usesDirectTactics(state.options,actor)) return false
        const shouldDisengage = reachThreats.length && this.shouldDisengage(state, actor, reachThreats, attacks)
        const movementCells = Math.min(maxCells,getMovementCells(actor))
        if (movementCells <= 0) return false

        const oldPosition = clonePosition(actor.position)
        const away=moveAwayFromEnemies(actor, threats, movementCells)
        const proposed=actor.srdGuards ? guardedMove(actor,oldPosition,away,movementCells).position : away
        actor.position=actor.originDuel || actor.chainTether ? duelMove({sim:this,state,actor,roller,roundStats,event:srdEvent},proposed,true) : proposed
        if (!positionsDiffer(oldPosition, actor.position)) return false

        spendMovement(actor, oldPosition,state.paceZones)
        if (shouldDisengage && (this.bonusMovement(actor,true) || this.useDisengageAction(actor))) {
            this.emit(state,"disengage",actor)
            this.log(state, `[movement] ${actor.name} disengages and moves (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)})`)
        }
        else {
            this.log(state, `[movement] ${actor.name} moves away (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)})`)
            this.resolveOpportunityAttacks(state, actor, oldPosition, actor.position, roller, roundStats)
        }
        if (state.srdHands?.size && positionsDiffer(oldPosition,actor.position))
            srdEvent({sim:this,state,actor,roller,roundStats},"move")
        if(positionsDiffer(oldPosition,actor.position)) this.emit(state,"move",actor)

        return true
    }

    dashTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action = null) {
        const movementCells = getMovementCells(actor, true,undefined,false,pursuit(state,actor,target))
        if (movementCells <= 0 || !hasActionAvailable(actor)) return false

        const oldPosition = actor.position
        const proposed=this.chooseMovementPosition(state, actor, target, rangeFeet, movementCells, action)
        actor.position=actor.originDuel || actor.chainTether ? duelMove({sim:this,state,actor,roller,roundStats,event:srdEvent},proposed,true) : proposed
        if (!positionsDiffer(oldPosition, actor.position)) return false
        if (tracksCharge(actor)) chargeStep(state,actor,oldPosition,actor.position,
            this.distance(state,{position:oldPosition},{position:actor.position}),target)

        const agile=actor.srd?.origins && feline(actor)
        const aggressive=!agile && this.aggressive(state,actor,target,actor.position,oldPosition)
        if (!aggressive && !agile) {
            if(actor.srd?.origins){
                actor.originDashed=true
                actor.originTravel=(actor.originTravel||0)+this.distance(state,{position:oldPosition},{position:actor.position})
            }
            if (!this.bonusMovement(actor)) spendTurnAction(actor)
            actor.actionUses.Dash = (actor.actionUses.Dash ?? 0) + 1
            this.emit(state,"dash",actor)
            this.log(state, `[dash] ${actor.name} uses Dash: (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)}) toward ${target.name}`)
        }
        this.resolveOpportunityAttacks(state, actor, oldPosition, actor.position, roller, roundStats)
        if (state.srdHands?.size && positionsDiffer(oldPosition,actor.position))
            srdEvent({sim:this,state,actor,roller,roundStats},"move")
        if(positionsDiffer(oldPosition,actor.position)) this.emit(state,"move",actor,{name:agile?"Кошачье проворство":aggressive?"Агрессивность":"Рывок"})
        if (actor.originDashed) goringRush({sim:this,state,actor,roller,roundStats})
        return true
    }

    moveTowardTargetRange(state, actor, target, rangeFeet, roller, roundStats, action = null) {
        if(actor.srd?.origins?.rules.charger && !state.world)startCharge(this,state,actor,target,action)
        const ordinary=getMovementCells(actor,false,undefined,false,pursuit(state,actor,target))
        const startFeet=actor.movementSpent||0
        const gap=ordinary>0 && actor.srd?.origins?.rules.ink && inkReady(state,actor) &&
            state.turn?.actor===actor ? this.distance(state,actor,target)-rangeFeet-ordinary*5:0
        const approach=gap>0 && gap<=10
        const movementCells=approach?ordinary+2:ordinary
        if (movementCells <= 0) return false

        const oldPosition = actor.position
        const proposed=this.chooseMovementPosition(state, actor, target, rangeFeet, movementCells, action)
        actor.position=actor.originDuel || actor.chainTether ? duelMove({sim:this,state,actor,roller,roundStats,event:srdEvent},proposed,true) : proposed
        if (!positionsDiffer(oldPosition, actor.position)) return false
        if (tracksCharge(actor)) chargeStep(state,actor,oldPosition,actor.position,
            this.distance(state,{position:oldPosition},{position:actor.position}),target)

        spendMovement(actor, oldPosition,state.paceZones)
        if(approach && actor.movementSpent>startFeet+ordinary*5)
            tattooMove(state,actor,actor.movementSpent-10)
        if(actor.srd?.origins)actor.originTravel=actor.movementSpent
        if(actor.originWhip)commitWhipMovement(actor)
        this.log(state, `[movement] ${actor.name} moves (${formatCoord(oldPosition.x)}, ${formatCoord(oldPosition.y)}) -> (${formatCoord(actor.position.x)}, ${formatCoord(actor.position.y)}) toward ${target.name}`)
        this.resolveOpportunityAttacks(state, actor, oldPosition, actor.position, roller, roundStats)
        if (state.srdHands?.size && positionsDiffer(oldPosition,actor.position))
            srdEvent({sim:this,state,actor,roller,roundStats},"move")
        if(positionsDiffer(oldPosition,actor.position)) this.emit(state,"move",actor)
        return true
    }

    chooseMovementPosition(state, actor, target, rangeFeet, movementCells, action = null) {
        const directPosition = moveTowardRange(actor, target, rangeFeet / 5, state.paceZones?movementCells*2:movementCells)
        if (!canMoveCloserUnderConditions(actor, target, directPosition)) {
            this.logReasoning(state, `${actor.name} cannot approach ${target.name} while frightened`)
            return clonePosition(actor.position)
        }
        const choice = chooseTacticalMovementPosition(state, actor, target, rangeFeet, movementCells, action, directPosition)
        if (state?.options?.showDecisionReasons && choice.changed) {
            const aggression = getCombatantAggressionProfile(actor)
            const aggressionLabel = aggression.streak >= 3
                ? `; aggression ${aggression.streak}r approach x${formatScore(aggression.approachMultiplier)} risk x${formatScore(aggression.riskMultiplier)}`
                : ""
            this.logReasoning(state, `${actor.name} positioning toward ${target.name}: chosen (${formatCoord(choice.position.x)}, ${formatCoord(choice.position.y)}) score ${formatScore(choice.score)} aura ${formatScore(choice.auraScore)} danger ${formatScore(choice.incomingDamage)}; direct (${formatCoord(directPosition.x)}, ${formatCoord(directPosition.y)}) score ${formatScore(choice.directScore)}${aggressionLabel}`)
        }
        // Walking in the abstract grid only changes horizontal coordinates.
        if (actor.srdGuards || state.paceZones)
            choice.position=guardedMove(actor,actor.position,choice.position,movementCells,state.paceZones).position
        return actor.position.levelId || actor.position.elevation!=null ?
            {...actor.position,...choice.position} : choice.position
    }

    leaveField(state,actor,roller,stats,field) {
        const budget=getMovementCells(actor)*5
        if (!budget) return
        const source={position:field.zone.position,size:{width:1,height:1}}
        if (state.world) {
            const path=state.world.path(actor,source,0,state.combatants,budget)
            this.followRetreat(state,actor,roller,stats,path,field)
        } else {
            // In abstract encounters the ground costs double within the zone.
            const cells=Math.min(Math.floor(budget/10),Math.max(1,Math.ceil((field.zone.radius-this.distance(state,actor,source))/5)+1))
            if (cells) this.retreatOnOpenGround(state,actor,roller,stats,source,cells,cells*10)
        }
    }

    confusedAction(state,actor,roller,stats) {
        const roll=state.turn.confusion
        if (roll===1) {
            const directions=gridDirections(state.world?.grid ?? {type:1})
            this.moveInDirection(state,actor,roller,stats,directions[roller.die(directions.length)-1])
        }
        if (roll<7) return
        const others=this.forcedMeleeChoices(state,actor)
        if (!others.length) return
        const {target,action,attack}=others[roller.die(others.length)-1]
        this.consumeAction(actor,action)
        this.emit(state,"action",actor,{action:action.name,targetId:target.id})
        this.resolveAttackDamage(state,actor,target,action,roller,stats,attack,null,{candidates:()=>[]})
    }

    forcedMeleeChoices(state,actor,alliesOnly=false) {
        const pairs=getOpportunityAttackPairs(actor).filter(p=>this.isActionAvailable(p.action,state.options,actor))
        const unarmed=this.unarmedStrike(actor)
        pairs.push({action:unarmed,attack:unarmed.attacks[0]})
        pairs.sort((a,b)=>attackDamageAverage(b.attack)-attackDamageAverage(a.attack))
        const others=[]
        for (const t of state.combatants) {
            if (t===actor || t.dead || t.hidden || t.engaged===false || alliesOnly && (t.team!==actor.team || t.currentHP<=0)) continue
            const range=this.distance(state,actor,t)
            const pair=pairs.find(({action,attack})=>range<=getAttackReachFeet(action,attack) && this.canTarget(state,actor,t,action))
            if (pair) others.push({target:t,...pair})
        }
        return others
    }

    moveInDirection(state,actor,roller,stats,vector,avoidDanger=false) {
        const budget=getMovementCells(actor)*5
        if (!budget) return
        const world=state.world
        let path
        if (world) path=world.path(actor,actor,0,state.combatants,null,{vector,budget},avoidDanger ? dangerousPath(state,actor) : null)
        else {
            const [dx,dy]=vector
            path=Array.from({length:Math.floor(budget/5)},(_,i)=>({...actor.position,
                x:actor.position.x+dx*(i+1),y:actor.position.y+dy*(i+1),cost:5}))
        }
        if (avoidDanger && !world && state.srdZones?.length) {
            const hazards=state.srdZones.filter(z=>z.rule?.damage && !inside(state,z,actor))
            if (hazards.length) {
                const stop=path.findIndex(step=>hazards.some(z=>inside(state,z,{...actor,position:step})))
                if (stop>=0) path.length=stop
            }
        }
        if (world) this.followRetreat(state,actor,roller,stats,path,{})
        else for (const step of path) {
            const next={...actor.position,x:step.x,y:step.y}
            if (!this.canAct(actor) || getMovementCells(actor)<1 ||
                this.resolveOpportunityAttacks(state,actor,actor.position,next,roller,stats)===false) break
            actor.position=next
            actor.movementSpent=(actor.movementSpent || 0)+step.cost
            this.moved(state,actor,roller,stats)
        }
    }

    inkRetreat(state,actor,threat,roller,stats) {
        if (!state.world || !this.canAct(actor) || actor.srdHold) return
        const bonus=!actor.bonusSpent && !limitedActions(actor) ? getMovementCells(actor,true)*5 : 0
        const budget=getMovementCells(actor)*5+bonus
        if (!budget) return
        const path=state.world.path(actor,threat,0,state.combatants,budget,null,dangerousPath(state,actor))
        if (!path?.length) return
        if (bonus) {
            actor.bonusSpent=true
            actor.movementBonusFeet=(actor.movementBonusFeet ?? 0)+bonus
            actor.actionUses.Dash=(actor.actionUses.Dash ?? 0)+1
            this.emit(state,"dash",actor)
        }
        this.followRetreat(state,actor,roller,stats,path,{})
    }

    followSong(ctx) {
        const {state,actor,roller,roundStats}=ctx
        const entry=actor.srdLured
        if (!canFollowSong(actor,entry) || !this.availableMovement(actor)) return
        const source=entry.actor
        if (!source.position || source.dead || source.srdIsolated || this.distance(state,actor,source)<=5) return
        ctx.compelled=true
        ctx.lure=entry
        try {
            const left=()=>this.availableMovement(actor)
            if (!state.world) {
                const point=moveTowardRange(actor,source,1,left()/5)
                const feet=Math.min(left(),this.distance(state,actor,source)-5)
                if (this.resolveOpportunityAttacks(state,actor,actor.position,point,roller,roundStats,false)!==false &&
                    canFollowSong(actor,entry)) {
                    actor.position=point
                    actor.movementSpent+=feet
                    this.moved(state,actor,roller,roundStats,feet)
                }
                return
            }
            // Take the shortest legal route without pricing risk, Dash or Disengage.
            const route=state.world.path(actor,source,5,state.combatants)
            if (!route?.length) return
            const dangerous=dangerousPath(state,actor,true)
            let inside=dangerous?.(body(state.world.grid,actor))
            for (const step of route) {
                if (!canFollowSong(actor,entry) || this.getWinner(state) || (step.passageCost ?? step.cost)>left()) break
                if (step.doorId && !state.world.doors.get(step.doorId) && !changeDoor(this,state,actor,step.doorId,true)) break
                if (!step.cost && !step.teleport) continue
                const next=dangerous?.(body(state.world.grid,actor,step))
                if (next && !inside && repeatMelody({...ctx,event:srdEvent},actor)) break
                inside=next
                if (!travelStep(this,state,actor,step,roller,roundStats,left,source,false)) break
                if (!step.passageCost && this.distance(state,actor,source)<=5) break
            }
        } finally {
            delete ctx.lure
            if (!actor.srdLured) delete ctx.compelled
        }
    }

    reactionRetreat({state,actor:source,roller,roundStats},actor,limit=Infinity,silent=false) {
        const feet=Math.min(limit,this.fullMovement(actor))
        if(!feet || !actor.position || !source.position)return 0
        const initial=this.distance(state,source,actor)
        const spent=actor.movementSpent,bonus=actor.movementBonusFeet,prior=actor.originSilentStep
        if(silent)actor.originSilentStep=true
        actor.movementSpent=actor.movementBonusFeet=0
        try {
            if(state.world){
                const path=state.world.path(actor,source,0,state.combatants,feet,null,dangerousPath(state,actor))
                if(path?.length)this.followRetreat(state,actor,roller,roundStats,path,{})
            }else this.retreatOnOpenGround(state,actor,roller,roundStats,source,feet/5,feet)
            return Math.max(0,this.distance(state,source,actor)-initial)
        }finally{
            if(silent)actor.originSilentStep=prior
            actor.movementSpent=spent
            actor.movementBonusFeet=bonus
        }
    }

    followRetreat(state,actor,roller,stats,path,entry) {
        const left=()=>getMovementCells(actor)*5
        for (const step of path) {
            if (!this.canAct(actor) || this.getWinner(state) || entry.removed || (step.passageCost ?? step.cost)>left()) break
            if (step.doorId && !state.world.doors.get(step.doorId) && !changeDoor(this,state,actor,step.doorId,true)) break
            if (!step.cost && !step.teleport) continue
            if (!travelStep(this,state,actor,step,roller,stats,left)) break
            if (!step.passageCost && entry.zone && !inside(state,entry,actor)) break
        }
    }

    retreatOnOpenGround(state,actor,roller,stats,source,cells,cost) {
        const next=moveAwayFromEnemies(actor,[source],cells)
        if (this.resolveOpportunityAttacks(state,actor,actor.position,next,roller,stats)!==false && this.canAct(actor)) {
            actor.position=next
            actor.movementSpent+=cost
            this.moved(state,actor,roller,stats,cells*5)
        }
    }

    obeyDirective(state,actor,roller,stats,entry) {
        const ctx={sim:this,state,actor,roller,roundStats:stats}
        const {directive,actor:source}=entry
        if (directive==="grovel" || directive==="halt" || directive==="drop") {
            obeyCommand(ctx,entry)
            return true
        }
        if (directive==="retreat" && !getMovementCells(actor,true) && hasActionAvailable(actor) && escapeHold(ctx))
            spendTurnAction(actor)
        const full=getMovementCells(actor,true)*5
        const left=()=>getMovementCells(actor)*5
        const dash=full && hasActionAvailable(actor)
        const budget=left()+(dash ? full : 0)
        if (directive==="approach") {
            if (nearby(ctx,actor,source,5)) return true
            if (!budget) return false
            const path=state.world?.path(actor,source,5,state.combatants,null,null,dangerousPath(state,actor))
            if (path && !path.length) return false
            const need=path ? path.reduce((n,s)=>n+s.cost,0) : this.distance(state,actor,source)-5
            if (need>left() && dash) {
                spendTurnAction(actor)
                actor.movementBonusFeet+=full
                actor.actionUses.Dash=(actor.actionUses.Dash || 0)+1
                this.emit(state,"dash",actor)
            }
            if (path) this.followRetreat(state,actor,roller,stats,path,entry)
            else {
                const point=moveTowardRange(actor,source,1,left()/5)
                if (this.resolveOpportunityAttacks(state,actor,actor.position,point,roller,stats)!==false && this.canAct(actor)) {
                    const distance=Math.min(need,left())
                    actor.position=point
                    actor.movementSpent+=distance
                    this.moved(state,actor,roller,stats,distance)
                }
            }
            return true
        }
        const path=state.world ? state.world.path(actor,source,0,state.combatants,budget,null,dangerousPath(state,actor)) : null
        if (!budget || (path && !path.length)) {
            if (directive==="fear") return false
            if (directive==="retreat") this.tryDodge(state,actor)
            return true
        }
        actor.bonusSpent=true
        if (dash) {
            spendTurnAction(actor)
            actor.movementBonusFeet+=full
            actor.actionUses.Dash=(actor.actionUses.Dash || 0)+1
            this.emit(state,"dash",actor)
            this.log(state,`[dash] ${actor.name} бежит от ${source.name}`)
        }
        if (path) this.followRetreat(state,actor,roller,stats,path,entry)
        else this.retreatOnOpenGround(state,actor,roller,stats,source,budget/5,budget)
        return true
    }

    fallbackAction(state,actor,roller,roundStats) {
        if(state.constructions?.size && !state.turn?.direction && hasActionAvailable(actor) &&
            attackConstruction({sim:this,state,actor,roller,roundStats}))return true
        if (state.srdHands?.size && hasActionAvailable(actor) && !state.turn?.direction &&
            srdEvent({sim:this,state,actor,roller,roundStats},"breakHand")) return true
        if (hasActionAvailable(actor) && state.srdZones?.some(e=>e.zone.sections) &&
            srdEvent({sim:this,state,actor,roller,roundStats},"breach")) return true
        if (actor.srd?.archerShield && !state.turn?.direction && hasActionAvailable(actor) &&
            this.archerShield(state,actor,true)) return true
        if (state.world && (knows(actor,"naturally-stealthy") || originRule(actor,"mask-of-wild") || originRule(actor,"skulker")) && !actor.sneaking) {
            this.tryHide(state,actor,roller,true)
            if (!hasActionAvailable(actor)) return true
        }
        return this.tryDodge(state,actor)
    }

    tryDodge(state, actor) {
        if (!actor || !hasActionAvailable(actor)) return false
        spendTurnAction(actor)
        actor.actionUses.Dodge = (actor.actionUses.Dodge ?? 0) + 1
        actor.activeEffects ??= []
        actor.activeEffects = [
            ...actor.activeEffects.filter(effect => effect.kind !== "dodge"),
            {
                kind: "dodge",
                label: "Dodge",
                sourceName: "Dodge",
                attackersDisadvantage: true,
                dexSaveAdvantage: true,
                tags: ["dodge", "defense"]
            }
        ]
        refreshAbilityGroups(actor)
        if(actor.srd?.origins?.rules["dwarven-fortitude"] && state.turn?.actor===actor)
            spendHitDice(state.turn,actor)
        this.emit(state,"dodge",actor)
        this.log(state, `[dodge] ${actor.name} uses Dodge`)
        return true
    }

    shouldDisengage(state, actor, threats, attacks) {
        const rows = threats.map(enemy => ({
            enemy,
            risk: estimateOpportunityDropChance(this,state,enemy,actor,attacks?.get(enemy) ?? this.reactionAttack(state,enemy,actor))
        }))
        const risk = Math.max(0, ...rows.map(row => row.risk))
        const threshold = state.options.opportunityDisengageDropChance
        const tolerance = state.options.opportunityRiskTolerance
        if (risk < threshold) {
            this.logReasoning(state, `${actor.name} opportunity risk ${formatPercentValue(risk)} vs threshold ${formatPercentValue(threshold)}; no Disengage`)
            return false
        }
        const roll = getDecisionRng(state,actor,true)()
        const disengage = roll >= tolerance
        const threatLabel = rows
            .sort((left, right) => right.risk - left.risk)
            .slice(0, 3)
            .map(row => `${row.enemy.name} ${formatPercentValue(row.risk)}`)
            .join(", ")
        this.logReasoning(state, `${actor.name} opportunity risk ${formatPercentValue(risk)} (${threatLabel}) vs threshold ${formatPercentValue(threshold)}; risk tolerance ${formatPercentValue(tolerance)}; roll ${formatPercentValue(roll)} => ${disengage ? "Disengage" : "risk OA"}`)
        return disengage
    }

    reactionAttack(state,actor,target,destination=null,weaponOnly=false) {
        if(actor.duped && deceivedBy(actor,target))return null
        if(actor.hexes?.some(e=>e.master && e.stat==="dex" && e.id===target.id))return null
        if(target.mobileTargets && target.gruumsh?.curse!==3 && target.mobileTurn===(state.srdTurn??0) &&
            target.mobileTargets.get(actor)===target.id && !originRule(actor,"sentinel"))return null
        if (!canReact(actor))return null
        return this.meleeStrike(state,actor,target,destination,weaponOnly)
    }

    meleeStrike(state,actor,target,destination=null,weaponOnly=false) {
        if (!this.canAct(actor) || !canTargetUnderConditions(actor,target) ||
            !legal(state,actor,target)) return null
        const before=this.distance(state,actor,target)
        const after=destination ? this.distance(state,actor,destination) : Infinity
        if (after<=before && !actor.srd?.monster?.swarm) return null
        let best=null, value=-1
        for (const pair of getOpportunityAttackPairs(actor)) {
            const {action,attack}=pair
            const reach=getAttackReachFeet(action,attack)-(state.turn?.actor===actor?0:action.srd?.turnReach??0)-
                (actor.poleLong?0:action.srd?.poleReach??0)
            const leaves=action.srd?.bloodiedDice ? overlaps(state,actor,target) &&
                (!destination || !overlaps(state,actor,destination)) : before<=reach && after>reach
            if (!leaves || !isActionForSlot(action) ||
                (weaponOnly && !isWeaponAttackAction(action,attack)) || !srdCanTarget(actor,target,action) ||
                !this.isActionAvailable(action,state.options,actor)) continue
            const damage=action.srd?.weaponEffect || state.srdAntimagic?.size ? attackDamageAverage(opportunityProjection(state,actor,target,pair)) :
                attackDamageAverage(attack)
            if (damage>value) {
                best=pair
                value=damage
            }
        }
        return best
    }

    getReachThreats(state, actor, attacks) {
        const threats=[]
        const flyby=actor.flying && actor.srd?.monster?.flyby && actor.gruumsh?.curse!==3
        if (flyby && !state.sentries) return threats
        for(const enemy of this.aliveTeam(state,opposingTeam(actor.team))) {
            if(flyby && !originRule(enemy,"sentinel"))continue
            const pair=this.reactionAttack(state,enemy,actor)
            if(!pair || !legal(state,actor,enemy)) continue
            attacks?.set(enemy,pair)
            threats.push(enemy)
        }
        return threats
    }

    consumeAttackReaction(actor,action,label) {
        if(!takeReaction(actor)) return false
        actor.actionUses[label]=(actor.actionUses[label]??0)+1
        this.payActionResources(actor,action)
        return true
    }

    resolveOpportunityAttacks(state, movingActor, oldPosition, newPosition, roller, roundStats, voluntary) {
        if(movingActor.originSilentStep)return true
        const ownTurn=!state.turn?.actor || state.turn.actor===movingActor
        const avoids=movingActor.gruumsh?.curse!==3 && (ownTurn && movingActor.disengaged || movingActor.flying && movingActor.srd?.monster?.flyby)
        if (avoids && !state.sentries) return
        if(state.polearms && movingActor.position===newPosition && voluntary!==false && !state.world)
            poleEntry({sim:this,state,actor:movingActor,roller,roundStats,event:srdEvent},oldPosition)
        const enemies = this.aliveTeam(state, opposingTeam(movingActor.team))
        const before=movingActor.position===oldPosition?movingActor:{...movingActor,position:oldPosition}
        const after=movingActor.position===newPosition?movingActor:{...movingActor,position:newPosition}
        // Decide before any reaction is paid. A weak first attacker must not
        // get a free hit just because a lethal reach was enumerated last.
        let attacks,known
        for (const enemy of enemies) {
            const sentinel=state.sentries && originRule(enemy,"sentinel")
            if((avoids || ownTurn && (movingActor.diveEscape===enemy || movingActor.whirlEscape===enemy)) && !sentinel)continue
            const attack=this.reactionAttack(state,enemy,before,after)
            if (!attack) continue
            attacks??=new Map()
            attacks.set(enemy,attack)
            if (!sentinel && ownTurn && voluntary!==false && canSee({sim:this,state},movingActor,enemy)) (known??=[]).push(enemy)
        }
        if (!attacks) return
        if (ownTurn && voluntary!==false && movingActor.srd?.origins && tattooEscape(state,movingActor,oldPosition,newPosition))return true
        if (known && (this.bonusMovement(movingActor,true) || voluntary && hasActionAvailable(movingActor) &&
            this.shouldDisengage(state,movingActor,known,attacks) && this.useDisengageAction(movingActor))) {
            this.emit(state,"disengage",movingActor)
            if(!state.sentries)return
            for(const enemy of attacks.keys())if(!originRule(enemy,"sentinel"))attacks.delete(enemy)
        }
        let reacted=false
        for (const [enemy,planned] of attacks) {
            const attack=reacted ? this.reactionAttack(state,enemy,before,after) : planned
            if (!attack) continue
            movingActor.position = oldPosition
            if(!enemy.srd?.origins?.rules["war-caster"] ||
                !battleSpell({sim:this,actor:enemy,state,roller,roundStats,srdTargets,resolveSrdAction},movingActor,attackDamageAverage(attack.attack))){
                if (!this.consumeAttackReaction(enemy,attack.action,"Opportunity: "+attack.action.name)) continue
                this.log(state, `[opportunity] ${enemy.name} attacks ${movingActor.name} (${attack.action.name})`)
                const hit=this.resolveAttackDamage(state, enemy, movingActor, attack.action, roller, roundStats, {...attack.attack,opportunity:true})
                if(hit && state.sentries && originRule(enemy,"sentinel"))
                    halt({sim:this,state,actor:enemy,roller,roundStats,event:srdEvent},movingActor)
            }
            reacted=true
            if (!this.canTravel(state,movingActor) || this.getWinner(state) || !getMovementCells(movingActor,true) || movingActor.position !== oldPosition) return false
            if (!state.world) movingActor.position = newPosition
        }
    }

    helpAvailable(ctx,target) {
        return helpAvailable(ctx,target,isTemporaryHpAction,getMovementCells,allowedFearStep)
    }

    allowedStep(state,actor,position) {
        return allowedFearStep(state,actor,position,actor.position)
    }

    canTravel(state,actor) {
        const lure=state.turn?.lure
        return lure && state.turn.actor===actor ? canFollowSong(actor,lure) : this.canAct(actor)
    }

    fullMovement(actor) {
        return getMovementCells(actor,true)*5
    }

    availableMovement(actor) {
        if(actor.originStepped)return 0
        const feet=getMovementCells(actor,true)*5
        return feet ? Math.max(0,feet+(actor.movementBonusFeet??0)-(actor.movementSpent??0)) : 0
    }

    allowsApproach(actor,target,position) {
        return canMoveCloserUnderConditions(actor,target,position)
    }

    standUp(state,actor) {
        if (!hasCondition(actor,"prone") || actor.srdEffects?.some(e=>e.key==="mind-pressure") || actor.originShell && !actor.originShell.trait.cover || !this.canAct(actor) || actor.srdIsolated ||
            actor.srdEffects?.some(e=>e.key==="hideous-laughter")) return false
        const speed=getMovementCells(actor,true,undefined,true)*5
        const cost=Math.min(speed/2,originRule(actor,"rise-safe")?.cost??Infinity)
        const spent=actor.movementSpent ?? 0
        if (!cost || spent+cost>speed+(actor.movementBonusFeet ?? 0)) return false
        actor.movementSpent=spent+cost
        if(actor.originWhip)commitWhipMovement(actor)
        if(actor.originShell)openShell(this,state,actor)
        actor.conditions=actor.conditions.filter(c=>conditionId(c)!=="prone")
        this.emit(state,"stand",actor,{cost})
        return true
    }

    canAct(combatant) {
        return !combatant.srdFrozen && !hasCondition(combatant,"surprised") && fighting(combatant) && (combatant.lifeState === "active" || !!combatant.awakeAtZero) && combatant.dead !== true &&
            !combatant.activeEffects?.some(e=>e.kind==="skip-turn") &&
            (!combatant.srdIsolated || combatant.srdSwallowed && !combatant.srdSuppressed || combatant.srdEffects?.some(e=>e.key==="maze")) && !hasCondition(combatant, "incapacitated") && !hasCondition(combatant, "stunned") && !hasCondition(combatant, "paralyzed") && !hasCondition(combatant, "petrified") && !hasCondition(combatant, "unconscious")
    }

    refreshStartOfTurnDefenses(combatant) {
        combatant.reactionAvailable = true
        combatant.tempACBonus = 0
        if (combatant.shieldOrigin) delete combatant.shieldOrigin
        if (combatant.resistanceOrigin) delete combatant.resistanceOrigin
        combatant.temporaryResistances = []
        combatant.turnRiderUses = {}
        if (Array.isArray(combatant.activeEffects) && combatant.activeEffects.some(effect => effect.kind === "reckless-attack" || effect.kind === "dodge")) {
            combatant.activeEffects = combatant.activeEffects.filter(effect => effect.kind !== "reckless-attack" && effect.kind !== "dodge")
            refreshAbilityGroups(combatant)
        }
    }

    tryActionSurge(state,actor,roller,roundStats) {
        if (!state.world || limitedActions(actor) || !knows(actor,"action-surge") || !this.canAct(actor) || this.getWinner(state)) return
        const pool = actor.srd.poolKeys?.["action-surge"]
        if (!actor.pools[pool]) return
        const action = this.immediateAction(state,actor)
        if (!action) return
        const blocked=state.turn?.blockedStrike
        if (blocked?.action===action && state.turn.actor===actor && state.options.useResistances &&
            visible(state,actor,blocked.target) &&
            this.weaponStrikes(actor,action).every(part=>harmlessWeaponHit({state,actor,action},blocked.target,
                state.srdAntimagic?.size ? fieldStrike(state,actor,action,part,blocked.target) : part)) &&
            !this.offensiveTargets(state,actor,action).some(t=>t!==blocked.target && this.canTarget(state,actor,t,action))) {
            this.logReasoning(state,`${actor.name} сохраняет Всплеск действий. У ${blocked.target.name} иммунитет к урону этой атаки.`)
            return
        }
        if (!usePool(actor,pool)) return
        actor.actionSlotsRemaining = 1
        actor.turnActionSpent = false
        this.log(state,`[decision] ${actor.name} — Всплеск действий: ${action.name}`)
        this.resolveTurnAction(state,actor,action,roller,roundStats)
    }

    immediateAction(state, actor, planned, current) {
        const actions = []
        const consider = action => {
            if (action === planned || !isActionForSlot(action,"action") ||
                !this.isActionAvailable(action,state.options,actor)) return
            if (this.canActionAffectAnyTarget(state,actor,action)) actions.push(action)
        }
        for (const action of actor.actions) {
            if (action.disabled) continue
            consider(action)
            for (const variant of action.alternatives) consider(variant)
        }
        if (!actions.length) return null
        if (actions.length===1 && actions[0]===current) return current
        const chosen = this.chooseAction(state,actor,{immediate:actions})
        if (chosen && planned) this.log(state,`[decision] ${actor.name}: ${planned.name} → ${chosen.name} (доступно с текущей позиции)`)
        return chosen
    }

    effectRecipients(state,actor,action,allies,enemies) {
        const eligible=getEffectTargetCandidates(action,actor,
            allies ?? this.aliveTeam(state,actor.team),enemies ?? this.aliveTeam(state,opposingTeam(actor.team)))
        const reachable=state.world || state.srdAntimagic?.size || action.srd?.key ? eligible.filter(t=>this.canTarget(state,actor,t,action)) : eligible
        return action.srd?.metamagic==="twinned-spell" && reachable.length<2 ? [] : reachable
    }

    effectChoices(state,actor,actions,enemies,allies,slot,phase) {
        const result=new Map()
        for (const action of actions) {
            if (action.type!=="effect" || !isActionForSlot(action,slot) || !canUseActionInTurnSlot(action,slot,{phase}) ||
                !this.isActionAvailable(action,state.options,actor) || !shouldUseEffectAction(actor,action,enemies,allies)) continue
            if(action.srd?.expertMark && !actor.srdSlowed && actor.actions.some(a=>a.type==="attack" &&
                a.actionSlot==="action" && this.isActionAvailable(a,state.options,actor)))continue
            const targets=this.effectRecipients(state,actor,action,allies,enemies)
            if (!targets.length) continue
            const forecast=tacticalBless(action,actor,state.options) ? {sim:this,state} : null
            result.set(action,evaluateEffectAction(action,actor,allies,enemies,state.options,targets,forecast))
        }
        return result
    }

    // Compare attacks after a feasible approach. Full pathfinding remains
    // in travel(), once for the chosen action. Obstacles can force a replan.
    canCloseForAttack(state,actor,action,enemies,decision) {
        if (action.type!=="attack" || !isMeleeAction(action)) return false
        if (decision.approach==null) {
            const speed=getMovementCells(actor,true)*5
            const extra=(actor.srd?.monster?.aggressive && !actor.bonusSpent || canBurst(actor)) && !limitedActions(actor) ? speed : 0
            const feet=Math.max(0,speed+(actor.movementBonusFeet||0)-(actor.movementSpent||0))+extra
            let gap=Infinity
            if (feet>0) for (const t of enemies) {
                const remain=this.distance(state,actor,t)-feet
                if ((remain<gap || decision.approachGaps) && canTargetUnderConditions(actor,t) &&
                    canMoveCloserUnderConditions(actor,t,t.position) && visible(state,actor,t) &&
                    (!state.world || state.world.lineOfEffect(actor,t))) {
                    decision.approachGaps?.set(t,remain)
                    gap=Math.min(gap,remain)
                }
            }
            decision.approach=gap
        }
        return decision.approach<=getActionRangeFeet(action)+.001
    }

    chooseAction(state, combatant, { slot = "action", phase = "main", afterAction = null, immediate = null, planning = null } = {}) {
        let actions = immediate ?? combatant.actions
        if (slot === "action" && !immediate && !hasActionAvailable(combatant)) return null
        if (slot === "action" && usesPrimitiveTactics(state.options, combatant)) {
            const basicAction = chooseBasicAttackAction(combatant, state, { slot, phase, afterAction, actions }, this)
            if (basicAction) {
                const level=getTacticalIntelligence(state.options,combatant)
                // Keep the simplest weapon fallback, but don't reduce a caster
                // to a staff or a multiattack to the first alphabetical strike.
                if (level===1) actions=actions.filter(a=>a===basicAction || isDirectPower(a))
                if (!level || actions.length===1) {
                    this.logReasoning(state, `${combatant.name} tactical intelligence ${level}/10 => basic attack ${basicAction.name}`)
                    return basicAction
                }
            }
        }

        const downedAlly = state.combatants.some(t=>fallenAlly(combatant,t) && visible(state,combatant,t))

        if (downedAlly) {
            const healCandidates = actions
                .filter(action => action.disabled !== true && action.type === "heal" && !isTemporaryHpAction(action) && isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { afterAction, phase }) && this.isActionAvailable(action, state.options, combatant))
            const healEvaluations = new Map(healCandidates.map(action => [action, evaluateHealingAction(action, combatant, state, { slot })]))
            this.logActionReasoning(state, combatant, `${slot} healing`, healCandidates, action => healEvaluations.get(action)?.score ?? 0, {
                describeFn: action => describeHealingEvaluation(action, healEvaluations.get(action))
            })
            let severity=-1
            for (const {score,target} of healEvaluations.values())
                if (score>0 && target?.currentHP===0) severity=Math.max(severity,rescueUrgency(target))
            const healChoice = chooseWeightedCandidate(
                healCandidates.filter(a=>{
                    const {target,score}=healEvaluations.get(a)
                    return score>0 && target?.currentHP===0 && rescueUrgency(target)===severity
                }),
                action => healEvaluations.get(action)?.score ?? 0,
                {
                    rng: getDecisionRng(state,combatant),
                    options: state.options,
                    variance: getDecisionVarianceFor(state.options, combatant)
                }
            )
            const heal = healChoice?.candidate
            if (healChoice?.changed) {
                this.log(state, `[decision] ${combatant.name} chooses ${choiceLabel(heal)}: base ${formatScore(healChoice.baseScore)}, weighted ${formatScore(healChoice.adjustedScore)} over ${healChoice.bestBaseName}`)
            }
            // Rank casualties across items, features and spells before
            // comparing scores within one kind of treatment.
            let rescue=healChoice?.adjustedScore>0 ? heal : null, best=0
            for (const action of actions) {
                if (action.type!=="srd" || !isActionForSlot(action,slot) || !this.isActionAvailable(action,state.options,combatant)) continue
                const ctx={sim:this,state,actor:combatant,action}
                const score=srdActionScore(ctx,{rescueOnly:true})
                if (!(score>0) || !ctx.rescueTarget) continue
                const priority=rescueUrgency(ctx.rescueTarget)
                if (priority<severity || priority===severity && (rescue===heal || score<=best)) continue
                rescue=action
                best=score
                severity=priority
            }
            // A lesser rescue by a bonus spell must not lock out the
            // action spell needed by a more urgent casualty.
            const protectMain=slot==="bonus" && phase==="preAction" && hasActionAvailable(combatant) &&
                (!rescue || (rescue.consumesSpellSlot || rescue.tags.includes("spell")) &&
                    state.combatants.some(t=>fallenAlly(combatant,t) && rescueUrgency(t)>severity)) &&
                actions.some(a=>{
                    if (a.type!=="heal" && !(a.type==="srd" && srdRule(a.srd?.key)?.family==="heal") ||
                        !isActionForSlot(a,"action") || !isLeveledSpellAction(a) || !this.isActionAvailable(a,state.options,combatant)) return false
                    if (a.type==="heal") {
                        if (isTemporaryHpAction(a)) return false
                        const {score,target}=evaluateHealingAction(a,combatant,state,{slot:"action"})
                        return score>0 && target?.currentHP===0 && rescueUrgency(target)>severity
                    }
                    const ctx={sim:this,state,actor:combatant,action:a}
                    return srdActionScore(ctx,{rescueOnly:true})>0 && ctx.rescueTarget && rescueUrgency(ctx.rescueTarget)>severity
                })
            if (protectMain) actions=actions.filter(a=>!a.consumesSpellSlot && !a.tags.includes("spell"))
            else if (rescue) return rescue
        }

        if(slot==="bonus" && combatant.concentration?.hex?.afterTurn!=null){
            const transfer=moveHexChoice(this,state,combatant)
            if(transfer)return transfer
        }
        if (slot==="bonus" && (combatant.concentration?.mark || combatant.expertMark)) {
            const transfer=moveMarkChoice(this,state,combatant)
            if (transfer) return transfer
        }
        if(!immediate && slot==="action" && combatant.srd?.origins?.rules["joint-spells"]){
            const combined=supportSpell(this,state,combatant,actions)
            if(combined)return combined
        }
        if (slot==="action" && combatant.currentHP>0 && combatant.currentHP<=combatant.maxHP/4) {
            const potion = actions.filter(a=>canRegainHP(combatant) && a.tags.includes("potion") && a.type==="heal" &&
                isActionForSlot(a,slot) && this.isActionAvailable(a,state.options,combatant) &&
                (!downedAlly || getHealingTargetCandidates(state,combatant,a)[0]===combatant))
                .sort((a,b)=>averageFormula(b.healingFormula)-averageFormula(a.healingFormula))[0]
            if (potion) return potion
        }
        const enemies = this.aliveTeam(state, opposingTeam(combatant.team)).filter(t=>visible(state,combatant,t))
        const allies = this.aliveTeam(state, combatant.team)
        if (slot === "bonus" && phase === "preAction") {
            const effectEvaluations=this.effectChoices(state,combatant,actions,enemies,allies,slot,phase)
            const effectCandidates=[...effectEvaluations.keys()]
            this.logActionReasoning(state, combatant, "bonus effect", effectCandidates, action => effectEvaluations.get(action)?.score ?? 0, {
                describeFn: action => describeEffectEvaluation(action, effectEvaluations.get(action))
            })
            const effectChoice = chooseWeightedCandidate(
                effectCandidates,
                action => effectEvaluations.get(action)?.score ?? 0,
                {
                    rng: getDecisionRng(state,combatant),
                    options: state.options,
                    variance: getDecisionVarianceFor(state.options, combatant)
                }
            )
            const effectAction = effectChoice?.candidate
            if (effectChoice?.changed) {
                this.log(state, `[decision] ${combatant.name} chooses ${choiceLabel(effectAction)}: base ${formatScore(effectChoice.baseScore)}, weighted ${formatScore(effectChoice.adjustedScore)} over ${effectChoice.bestBaseName}`)
            }
            if (effectAction && (effectChoice.adjustedScore ?? 0) > 0) return effectAction
        }

        let blessing
        if (slot === "action") {
            const effectEvaluations=this.effectChoices(state,combatant,actions,enemies,allies,slot,phase)
            const effectCandidates=[...effectEvaluations.keys()]
            this.logActionReasoning(state, combatant, "action effect", effectCandidates, action => effectEvaluations.get(action)?.score ?? 0, {
                suffix: `threshold ${formatScore(state.options.effectActionScoreThreshold)}, lookahead ${state.options.futureLookaheadRounds}r, intelligence ${getTacticalIntelligence(state.options, combatant)}/10`,
                describeFn: action => describeEffectEvaluation(action, effectEvaluations.get(action))
            })
            const effectChoice = chooseWeightedCandidate(
                effectCandidates,
                action => effectEvaluations.get(action)?.score ?? 0,
                {
                    rng: getDecisionRng(state,combatant),
                    options: state.options,
                    variance: getDecisionVarianceFor(state.options, combatant)
                }
            )
            if ((effectChoice?.adjustedScore ?? -Infinity) >= state.options.effectActionScoreThreshold) {
                const effectAction = effectChoice.candidate
                if (effectChoice.changed) {
                    this.log(state, `[decision] ${combatant.name} chooses ${choiceLabel(effectAction)}: base ${formatScore(effectChoice.baseScore)}, weighted ${formatScore(effectChoice.adjustedScore)} over ${effectChoice.bestBaseName}`)
                }
                if (!tacticalBless(effectAction,combatant,state.options)) return effectAction
                const recovery=!downedAlly && canPlanRecovery(state,combatant)
                if (!enemies.length && !recovery) return effectAction
                blessing={action:effectAction,evaluation:effectEvaluations.get(effectAction),recovery}
            }
        }

        const available = actions
            .filter(action => action.disabled !== true && action.type !== "heal" && action.type !== "effect" && isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { afterAction, phase }) && this.isActionAvailable(action, state.options, combatant))

        const scores = new Map()
        const decision=this.attackDecision(state,combatant)
        if (blessing?.recovery) decision.urgentHealing=new Set()
        const waiting=!enemies.length && state.combatants.some(t=>t.srdRegenerating && t.team===opposingTeam(combatant.team))
        const keepRange=!immediate && slot==="action" && enemies.length && state.world &&
            available.length>1 && skirmisher(state.options,combatant)
        if (keepRange) decision.approachGaps=new Map()
        let approaches,shotValue=0
        for (const action of available) {
            if (waiting && action.type!=="srd" && !this.offensiveTargets(state,combatant,action).length) continue
            if (action.srd?.drain && !this.offensiveTargets(state,combatant,action).some(t=>srdCanTarget(combatant,t,action))) continue
            if (action.srd?.proneOnly && !enemies.some(t=>srdCanTarget(combatant,t,action))) continue
            const usable=projectedOffense(this,state,combatant,action,!!immediate)
            if (!usable) continue
            const simple=keepRange && action.type==="attack" && action.targetCount===1 && !action.isAoE &&
                !action.components.length && !action.alternatives.length && !action.tags.includes("spell")
            const lane=simple && action.tags.includes("rwak") && !action.tags.includes("thrown") &&
                directedHit(usable,state.round,enemies,state.options,decision)
            const stance=lane ? getCombatantAggressionProfile(combatant).damageScoreMultiplier : 1
            let score = lane ? (master(state,combatant) ? lane.value : lane.uncapped)*stance :
                action.type === "srd" ? srdActionScore({sim:this,state,actor:combatant,action,planning,
                pressure:decision?.pressure,decision,beforeMain:phase==="preAction" && hasActionAvailable(combatant)})
                : scoreActionForCombatant(usable, combatant, state.round, enemies, state.options, !immediate,decision)
            if ((action.srd?.teleport || action.srd?.pulse) && score<=0) continue
            if (planning?.rite && action.type==="attack" && action.tags.includes("mwak")) {
                const level=eminenceSlot(combatant,planning.rite)
                if (level) score+=averageFormula(planning.rite.srd.eminence[level])
            }
            if (action.srd?.glareId) score+=openingGlare({sim:this,state,actor:combatant},action,true)
            if (!immediate && (state.world || action.srd?.glareId || action.hitSave?.mummyRot) && enemies.length &&
                !action.srd?.inBody && !planning?.declarations?.has(action)) {
                // directedHit already validated a living opponent for this exact action.
                const ready=!!lane && usable===action && !action.srd?.drain ||
                    this.canActionAffectAnyTarget(state,combatant,action)
                if (!ready) {
                    const close=this.canCloseForAttack(state,combatant,action,enemies,decision)
                    if (!close) score*=.35
                    if (simple && isMeleeAction(action)) {
                        if (close) {
                            const reach=getActionRangeFeet(action)+.001
                            const reachable=enemies.filter(t=>decision.approachGaps.get(t)<=reach)
                            if (reachable.length<enemies.length)
                                score=scoreActionForCombatant(usable,combatant,state.round,reachable,state.options,false,decision)
                        }
                        if (score>0) (approaches??=[]).push(action)
                    }
                }
                // A one-HP finish should not look worse than the same hit
                // after charging. Compare only shots that can land now.
                if (ready && lane && !decision.pressure())
                    shotValue=Math.max(shotValue,lane.uncapped*stance)
            }
            const charge=combatant.srd?.monster?.charge
            if (charge && charge.hit===action.sourceId && charge.bonus && !combatant.bonusSpent &&
                !limitedActions(combatant) && (state.turn?.run?.feet>=20 ||
                    enemies.length && enemies.every(t=>this.distance(state,combatant,t)>=25))) score+=5
            if (action.type !== "srd" || score>0) scores.set(action,score)
        }
        if (approaches && shotValue>0) for (const attack of approaches)
            if (scores.get(attack)<=shotValue+.001) scores.delete(attack)
        if (!enemies.length && !immediate && planning?.declarations?.size) {
            // A route through a tree can restore contact with a remembered enemy.
            // An attack with no legal target is still only a fallback for searching.
            for (const plan of planning.declarations.values()) if (plan.treePlan?.reconnect) {
                for (const [candidate,value] of scores) if (candidate.type==="attack" &&
                    !this.canActionAffectAnyTarget(state,combatant,candidate)) scores.set(candidate,value*.35)
                break
            }
        }
        let candidates
        if (blessing) {
            // Use this decision's scores. No new attack roll, target selection
            // or tactical draw just to estimate the opportunity cost.
            let alternative,value=0
            candidates=[]
            for (const [a,score] of scores) {
                if (score<=0) continue
                if (!decision.urgentHealing?.has(a) && (!enemies.length ||
                    !(a.type==="srd" ? directSrdDamage(a) : isDamagingAction(a)) ||
                    !this.canActionAffectAnyTarget(state,combatant,a))) continue
                candidates.push(a)
                if (score>value) {alternative=a; value=score}
            }
            if (!alternative) return blessing.action
            const hp=sum(enemies.map(t=>t.currentHP+availableTempHP(t)))
            const gain=Math.min(blessing.evaluation.futureGain,hp*averageFormula(blessing.action.effect.attackBonusFormula)/20)
            if (state.options.showDecisionReasons)
                this.logReasoning(state,`${combatant.name} · Благословение ${formatScore(gain)}, ${alternative.name} сейчас ${formatScore(value)}`)
            if (gain>=value) return blessing.action
        }
        candidates??=[...scores.keys()]
        this.logActionReasoning(state, combatant, `${slot} candidates`, candidates, action => scores.get(action))
        const choice = chooseWeightedCandidate(candidates, action => scores.get(action), {
            rng: getDecisionRng(state,combatant),
            options: state.options,
            variance: getDecisionVarianceFor(state.options, combatant)
        })
        if (choice?.candidate && choice.changed) {
            this.log(state, `[decision] ${combatant.name} chooses ${choiceLabel(choice.candidate)}: base ${formatScore(choice.baseScore)}, weighted ${formatScore(choice.adjustedScore)} over ${choice.bestBaseName}`)
        }

        if (immediate) return choice?.candidate ?? null
        const selected = selectActionVariant(choice?.candidate, state.round, enemies, state.options, state, combatant,decision)
        if (slot==="bonus" && phase==="preAction" && !downedAlly && selected && selected===choice.candidate &&
            deferForRecovery(this,state,combatant,selected,choice.baseScore)) return null
        if (planning && state.world && slot==="action" && !enemies.length && isDamagingAction(selected) &&
            (actions.length>1 || selected.alternatives?.length)) planning.noSight=true
        return selected ?? null
    }

    legendarySpell(ctx,enemies) {
        const {state,actor}=ctx
        return planLegendSpell(ctx,cast=>{
            if (cast.type==="srd") return srdActionScore({...ctx,action:cast})
            if (!this.canActionAffectAnyTarget(state,actor,cast)) return 0
            enemies??=this.aliveTeam(state,opposingTeam(actor.team)).filter(t=>visible(state,actor,t))
            if (cast.type==="effect") return evaluateEffectAction(cast,actor,aliveAlliesFor(state,actor),enemies,
                state.options,this.effectRecipients(state,actor,cast)).score
            if (cast.type==="heal") return evaluateHealingAction(cast,actor,state).score
            return scoreAction(cast,state.round,enemies,state.options,this.attackDecision(state,actor))
        })
    }

    legendaryStride(ctx,enemies) {
        return planStride(ctx,enemies ?? this.aliveTeam(ctx.state,opposingTeam(ctx.actor.team)),
            {speed:getMovementCells,allowed:allowedFearStep,advance:moveTowardRange})
    }

    chooseLegendaryAction(state, combatant, intent) {
        const budget = combatant.legendaryActionsRemaining ?? getLegendaryActionBudget(combatant)
        if (budget <= 0 || combatant.srdCommand && !combatant.srdCommand.ordered) return null

        const enemies = this.aliveTeam(state, opposingTeam(combatant.team)).filter(t=>visible(state,combatant,t))
        let detect,jumpPlan,planning,move,spellPlan
        const available = combatant.actions
            .filter(action => action.actionSlot === "legendary" && (action.srd?.key!=="legendary-detect" || state.srdHiders?.size))
            .filter(action => action.disabled !== true)
            .filter(action => action.legendaryCost <= budget)
            .filter(action => this.isActionAvailable(action, state.options, combatant))
            .filter(action => {
                if (action.srd?.legendSpell) {
                    spellPlan=this.legendarySpell({sim:this,state,actor:combatant,action},enemies)
                    return !!spellPlan
                }
                if (action.srd?.stride) {
                    move=action
                    return false
                }
                if (action.srd?.teleport) {
                    const ctx={sim:this,state,actor:combatant,action}
                    if (!srdTargets(ctx).length) return false
                    jumpPlan=ctx.jumpPlan
                    if (intent) intent.jumpPlan=jumpPlan
                    return true
                }
                if (action.srd?.pulse || action.srd?.monsterField) {
                    planning??={}
                    return srdActionScore({sim:this,state,actor:combatant,action,planning})>0
                }
                if (action.srd?.key==="legendary-detect") {
                    detect=action
                    return false
                }
                return action.type==="heal" ?
                    (action.targetMode!=="self" || combatant.currentHP<=combatant.maxHP/2) &&
                        getHealingTargetCandidates(state,combatant,action).length :
                    this.canActionAffectAnyTarget(state,combatant,action)
            })
        if (!available.length && move) {
            const path=this.legendaryStride({sim:this,state,actor:combatant,action:move},enemies)
            if (path) {
                if (intent) intent.stride=path
                return move
            }
        }
        if (!available.length && detect) {
            const lead=searchLead(state,combatant)
            if (!lead) return null
            if (intent) intent.lead=lead
            return detect
        }

        const decision=this.attackDecision(state,combatant)
        const score=action=>action.srd?.legendSpell ? spellPlan.score :
            action.srd?.pulse || action.srd?.monsterField ? planning.declarations.get(action).score :
            action.srd?.teleport ? jumpPlan.score : action.type==="srd" ? srdActionScore({sim:this,state,actor:combatant,action})
            : action.type==="heal" ? action.targetMode==="self" ? action.averageHealing*2 : 100
            : scoreAction(projectedOffense(this,state,combatant,action,true), state.round, enemies, state.options,decision)
        const choice = chooseWeightedCandidate(available, score, {
            rng: getDecisionRng(state,combatant),
            options: state.options,
            variance: getDecisionVarianceFor(state.options, combatant)
        })
        if (choice?.candidate && choice.changed) {
            this.log(state, `[decision] ${combatant.name} chooses ${choiceLabel(choice.candidate)}: base ${formatScore(choice.baseScore)}, weighted ${formatScore(choice.adjustedScore)} over ${choice.bestBaseName}`)
        }

        if (intent && choice?.candidate?.srd?.pulse) Object.assign(intent,planning.declarations.get(choice.candidate))
        if (intent && choice?.candidate?.srd?.legendSpell) intent.spellPlan=spellPlan
        return selectActionVariant(choice?.candidate, state.round, enemies, state.options, state, combatant,decision)
    }

    logActionReasoning(state, combatant, label, candidates = [], scoreFn = () => 0, { suffix = "", describeFn = null } = {}) {
        if (!state?.options?.showDecisionReasons) return
        const rows = (candidates ?? [])
            .map(action => ({
                name: choiceLabel(action),
                score: scoreFn(action),
                label: typeof describeFn === "function" ? describeFn(action) : ""
            }))
            .sort((left, right) => right.score - left.score)
            .slice(0, 5)

        const body = rows.length
            ? rows.map(row => row.label || `${row.name} ${formatScore(row.score)}`).join(" | ")
            : "none"
        this.logReasoning(state, `${combatant.name} ${label}: ${body}${suffix ? `; ${suffix}` : ""}`)
    }

    effectiveSlot(actor,action) {
        if(!action.consumesSpellSlot)return action.srd?.level || action.spellLevel || 0
        const base=findAvailableSpellSlotForAction(actor,action)
        return actor.srd?.origins?.rules["strong-magic"]?strongSlot(actor,action,base):base
    }

    isActionAvailable(action, options, actor = null, familiarOrder = false, component = false) {
        return actionAvailable(action,options,actor,familiarOrder,component)
    }

    weaponStrikes(actor,action) {
        if (!action.tags.includes("extraAttack") || action.tags.includes("noExtraAttack") ||
            !isWeaponAttackAction(action,action.attacks[0])) return [action]
        return getEffectiveAttacks(actor,action)
    }

    // One attack was exchanged for a grapple or the familiar's reaction.
    // Use ordinary weapon resolution for the remaining strikes, without spending another action.
    finishAttackAction({actor,state,roller,roundStats},target) {
        if (actor.srdSlowed || !this.canAct(actor) || this.getWinner(state)) return
        let best=null, remaining=[], value=0
        for (const action of actor.actions) {
            if (action.type!=="attack" || action.actionSlot!=="action" || action.tags.includes("spell") ||
                action.consumesSpellSlot ||
                !this.isActionAvailable(action,state.options,actor)) continue
            const parts=this.weaponStrikes(actor,action).slice(1)
            const score=parts.reduce((total,part)=>total+attackDamageAverage(part),0)
            if (score<=value || !this.canActionAffectAnyTarget(state,actor,action)) continue
            best=action
            remaining=parts
            value=score
        }
        let paid=false
        for (let i=0;i<remaining.length;++i) {
            if (lostAlterWeapon(actor,best)) {
                best=unarmedFallback(actor)
                remaining.fill(best.attacks[0],i)
            }
            const part=remaining[i]
            if (!this.canAct(actor) || this.getWinner(state) || !srdAllowed(actor,best) ||
                best.srd?.ammunition && shotsLeft(actor,best)<1) break
            if (!target || target.dead || target.currentHP<=0 || !this.canTarget(state,actor,target,best))
                target=this.chooseTargets(state,actor,best)[0]
            if (!target || !this.canTarget(state,actor,target,best)) break
            if (!paid) {
                this.consumeAction(actor,best,{withinAttack:true})
                paid=true
            }
            this.resolveAttackDamage(state,actor,target,best,roller,roundStats,part)
        }
    }

    resolveTurnAction(state, actor, action, roller, roundStats,declared=null) {
        if(actor.bonusSpent && action?.actionSlot==="bonus" && actor.srd?.origins?.rules["bonus-limit"])
            return anotherBonus({sim:this,state,actor,roller,roundStats},action,null,declared)
        const aimed=state.turn?.actor===actor && state.turn.aimedShot
        if (aimed) state.turn.aimedShot=null
        if (!this.canAct(actor)) return false
        if (!action || action.executable !== true) {
            if (action) state?.warnings?.push(`${action.name}: unsupported`)
            return false
        }
        if (!this.isActionAvailable(action,state.options,actor)) return false
        if(action.transferHex)return moveHex(this,state,actor,action.transferHex)
        if (action.transferMark) return moveMark(this,state,actor,action)
        let recipients
        const ctx = {sim:this,state,actor,action,roller,roundStats}
        if(actor.srd?.origins?.rules["joint-spells"]){
            const joint=declared?.joint??jointPlan(ctx)
            if(joint)return cooperate(ctx,joint,resolveSrdAction)
        }
        if (action.srd?.stride) return stride(ctx,declared?.stride ?? this.legendaryStride(ctx))
        if (action.srd?.legendSpell) {
            const plan=declared?.spellPlan ?? this.legendarySpell(ctx)
            if (!plan) return false
            return this.resolveTurnAction(state,actor,plan.cast,roller,roundStats)
        }
        if (action.srd?.teleport) {
            ctx.jumpPlan=declared?.jumpPlan
            ctx.declaredScene=ctx.jumpPlan ? [actor] : srdTargets(ctx)
            if (!ctx.declaredScene.length) return false
        } else if (action.srd?.pulse) {
            ctx.pulsePlan=declared?.pulsePlan
            ctx.declaredScene=ctx.pulsePlan ? declared.declaredScene : srdTargets(ctx)
            if (!ctx.declaredScene.length) return false
        } else if (action.type==="srd" && (action.srd?.key==="swallow" || action.srd?.activeItem ||
            action.srd?.key==="greater-restoration")) {
            ctx.declaredScene=srdTargets(ctx)
            if (!ctx.declaredScene.length) return false
        } else if (action.type==="srd" && action.srd?.key==="arcane-hand") {
            if (declared?.handPlan) {
                ctx.handPlan=declared.handPlan
                ctx.declaredScene=declared.declaredScene
            } else ctx.declaredScene=srdTargets(ctx)
            if (!ctx.declaredScene.length) return false
        } else if (action.type==="srd" && action.srd?.key==="dimension-door") {
            // Declare both passengers and the destination before verbal
            // components alert hidden creatures or engage bystanders.
            if (!srdTargets(ctx).length) return false
            ctx.declaredTransfer=ctx.transferPlan
        } else if (beastForm(action.srd?.key) || action.srd?.key==="change-animal-shapes") {
            if (declared?.declaredForms) {
                ctx.formPlans=declared.formPlans
                ctx.declaredForms=declared.declaredForms
            } else ctx.declaredForms=srdTargets(ctx)
            if (!ctx.declaredForms.length) return false
        } else if (isCalling(action.srd?.key) || action.srd?.key==="faithful-hound") {
            if (declared) ctx.summonPlan=declared.summonPlan
            const candidates=declared?.summonPlan?[declared.anchor]:srdTargets(ctx)
            if (!candidates.length) return false
            ctx.declaredSummon=candidates
        } else if (sceneHelper(action.srd?.key) || sensoryCantrip(action.srd?.key) ||
            action.srd?.key==="plant-growth" || action.srd?.key==="speak-with-plants" ||
            action.srd?.key==="tree-stride" || action.srd?.key==="earthquake" || action.srd?.key==="enlarge-reduce" ||
            action.srd?.key==="alter-self") {
            if (declared?.declaredScene) {
                ctx.scenePlan=declared.scenePlan
                ctx.plantPlan=declared.plantPlan
                ctx.treePlan=declared.treePlan
                ctx.sizeObject=declared.sizeObject
            }
            ctx.declaredScene=declared?.declaredScene ?? srdTargets(ctx)
            if (!ctx.declaredScene.length) return false
        } else if (action.srd?.key==="call-lightning") {
            if (!declareBolt(ctx)) return false
        } else if (action.type==="heal") {
            recipients=chooseHealingTargets(state,actor,action)
            if (!recipients.length) return false
        } else if (action.type==="effect" && (state.world || state.srdAntimagic?.size || action.srd?.key)) {
            recipients=this.effectRecipients(state,actor,action)
            if (!recipients.length) return false
        } else if ((state.world || action.srd?.drain || action.srd?.specialThrow || action.components?.length) && !this.canActionAffectAnyTarget(state,actor,action)) return false
        if (actor.srdTimeStop && !actor.srdTimeStop.sculpted && !selfAction(action)) releaseTime(state)
        // SRD actions record the same event at payment, with their target and slot.
        if (action.type!=="srd" && !action.srd?.activeItem) {
            this.emit(state,"action",actor,{actionId:action.id,name:action.name})
            if (state.options.showDecisionReasons && action.srd?.metamagic)
                this.logReasoning(state,actor.name+" выбирает "+choiceLabel(action))
        }
        if (action.srd?.key==="adjust-hood") return resolveSrdAction(ctx)
        if (action.type!=="attack" && actor.sneaking && !action.srd?.componentless) {
            actor.sneaking=false
            actor.sneakingFrom=undefined
            recordHide(state,actor)
        }
        if (action.tags.includes("spell")) this.observeSpell(state,actor,action)
        else if (!ctx.scenePlan?.dismiss) {
            if (action.type!=="attack") this.reveal(state,actor)
            observe(this,state,actor,30)
        }
        if (action.type === "srd") return resolveSrdAction(ctx)
        if (!action.srd?.gem && delaySpell(ctx,0)) {
            actor.srdDelayedSpell.slot=this.consumeAction(actor,action,{state}) || action.spellLevel
            return true
        }
        // A reaction to this spell can only spend resources left after casting it.
        const spell=action.tags.includes("spell")
        if(spell && state.mageSlayers)beforeCast(ctx)
        const paid=spell ? this.consumeAction(actor,action,{state}) : null
        if(action.srd?.gem && !readGem(ctx))return true
        if (spell && srdEvent(ctx,"counter",{action,slot:paid || action.srd?.level || action.spellLevel || 0})) return true
        if (action.type==="heal") this.resolveHealing(state,actor,action,roller,roundStats,spell,recipients)
        else if (action.type==="effect") this.resolveEffectAction(state,actor,action,roller,paid,recipients)
        else if (spell) this.resolveOffenseEffects(state,actor,action,roller,roundStats)
        else this.resolveOffense(state,actor,action,roller,roundStats,aimed?.action===action ? aimed.target : null)
        return true
    }

    completeDelayedSpell(state,actor,prepaid,roller,roundStats) {
        const {action,slot}=prepaid
        if (!srdAllowed(actor,action) || !actor.actions.some(a=>a.id===action.id && !a.disabled)) return
        spendTurnAction(actor)
        recordTurnSpellCast(actor,action)
        const ctx={sim:this,state,actor,action,roller,roundStats,prepaid}
        this.log(state,actor.name+" завершает "+action.name)
        if (action.type==="srd") return resolveSrdAction(ctx)
        if (state.world && !this.canActionAffectAnyTarget(state,actor,action)) return
        if (srdEvent(ctx,"counter",{action,slot})) return
        if (action.type==="effect") this.resolveEffectAction(state,actor,action,roller,slot)
        else if (action.type==="heal") this.resolveHealing(state,actor,action,roller,roundStats,true)
        else this.resolveOffenseEffects(state,actor,action,roller,roundStats)
    }

    resolveHealing(state, actor, action, roller, roundStats, prepaid=false, recipients=null) {
        if (isTemporaryHpAction(action)) return

        const targets = (recipients ?? chooseHealingTargets(state, actor, action))
            .slice(0, action.isAoE ? action.targetCount : 1)

        if (!targets.length) return

        if (!prepaid) this.consumeAction(actor, action)
        for (const target of targets) {
            if (target.srdEffects?.length) interruptMemory({sim:this,state,action},target)
            if (!canRegainHP(target)) continue
            const healing = roller.roll(action.healingFormula || "1d6")
            const applied = Math.max(0, Math.min(target.fadedLife?share(target,healing):healing, healableHP(target)))
            if(target.awakeAtZero && redirectHealing({sim:this,state,actor},target,applied))continue
            target.currentHP += applied
            if(applied>0 && target.tendonWound)detach({sim:this,state,actor},target.tendonWound)
            if (applied > 0 && target.lifeState !== "active") {
                activateCombatant(target)
                target.conditions = target.conditions.filter(condition => condition.id !== "unconscious")
            }
            actor.healingDone += applied
            roundStats[originalTeam(actor) === "party" ? "partyHealing" : "enemyHealing"] += applied
            this.emit(state,"heal",actor,{targetId:target.id,amount:applied})
            this.log(state, `${actor.name} лечит ${target.name} на ${applied}`)
        }
    }

    resolveEffectAction(state,actor,action,roller,prepaidSlot=null,recipients=null) {
        const consumedSpellSlot = prepaidSlot ?? this.consumeAction(actor, action)
        const concentrationId = action.effect?.concentration
            ? `${actor.id}:${action.id}:${state.round}:${actor.turns}`
            : ""
        if (concentrationId) this.endConcentration(state, actor, { reason: "new concentration" })

        const baseEffect = normalizeActiveEffect({
            ...(action.effect ?? {}),
            ...magicFlags(action.effect,action),
            label: effectLabelOrActionName(action),
            sourceName: action.sourceName || action.name,
            sourceId: action.sourceId,
            sourceUuid: action.sourceUuid,
            casterId: actor.id,
            spellLevel: action.tags?.includes("spell") || action.consumesSpellSlot
                ? consumedSpellSlot || action.spellLevel || 0 : null,
            concentrationId,
            concentrationOwnerId: concentrationId ? actor.id : ""
        })
        if (!baseEffect.kind) return
        if(baseEffect.kind==="hex"){
            baseEffect.remainingRounds=baseEffect.durationRounds=hexDuration(consumedSpellSlot)
            if(actor.srd?.origins?.rules["hex-master"])baseEffect.attackDamageParts=[{formula:"1d8",type:"necrotic",magical:true}]
        }
        if (action.srd?.key==="hunters-mark") {
            const base=consumedSpellSlot>=5 ? 14400 : consumedSpellSlot>=3 ? 4800 : 600
            const duration=action.srd.metamagic==="extended-spell" ? Math.min(14400,2*base) : base
            baseEffect.remainingRounds=baseEffect.durationRounds=duration
        }
        if (action.srd?.key==="rage" && actor.srd?.heavyArmor) {
            baseEffect.resistances=[]
            baseEffect.damageBonus=0
        }

        const targets = this.chooseEffectTargets(state,actor,action,baseEffect,consumedSpellSlot,recipients)
        this.logEffectTargetReasoning(state, actor, action, baseEffect, targets)
        for (const target of targets) {
            if (target.srdEffects?.length) interruptMemory({sim:this,state,action},target)
            const effectHost = baseEffect.applyToCaster ? actor : target
            const effect = normalizeActiveEffect({
                ...baseEffect,
                targetId: target.id
            })
            effectHost.activeEffects ??= []
            const stackable = effect.stackable === true
            effectHost.activeEffects = stackable
                ? [...effectHost.activeEffects, effect]
                : [...effectHost.activeEffects.filter(entry => !(entry.kind === effect.kind && (!entry.casterId || entry.casterId === actor.id))), effect]
            if (effect.kind==="rage") this.enterRage(state,effectHost,action.srd?.key==="rage")
            if (effect.tempHpFormula) this.grantTemporaryHitPoints(state, actor, effectHost, effect.tempHpFormula, action.name, roller, effect)
            refreshAbilityGroups(effectHost)
        }

        if(baseEffect.kind==="hunters-mark" && targets[0]){
            clearExpert(state,actor)
            if(action.srd?.expertMark){
                const id="mark-"+actor.id+"-"+(state.srdSerial=(state.srdSerial??0)+1)
                actor.expertMark={id}
                markTarget(state,actor,targets[0],action.range,actor.expertMark)
            }
        }
        if (concentrationId) {
            actor.concentration = {
                id: concentrationId,
                actionName: action.name,
                level: baseEffect.spellLevel,
                label: baseEffect.label || action.name
            }
            if(baseEffect.kind==="hex" && targets[0])startHex(state,actor,targets[0],action)
            if (baseEffect.kind==="hunters-mark" && targets[0]) markTarget(state,actor,targets[0],action.range)
        }
        this.log(state, `${actor.name} uses ${action.name}${targets.length ? ` on ${targets.map(target => target.name).join(", ")}` : ""}`)
    }

    preferredMarkTarget(state,actor,targets,effect) {
        if (targets.length<2) return targets[0]
        const decision=this.attackDecision(state,actor)
        decision.mark={weaponDamageParts:effect.weaponDamageParts,...magicFlags(effect)}
        let best, score=0
        for (const weapon of actor.actions) {
            if (weapon.type!=="attack" || weapon.actionSlot!=="action" || weapon.components?.length ||
                !isWeaponAttackAction(weapon,weapon.attacks?.[0]) || !this.isActionAvailable(weapon,state.options,actor)) continue
            for (const target of targets) {
                if (!this.canTarget(state,actor,target,weapon)) continue
                const value=scoreTargetChoice(weapon,state.round,target,state.options,actor,state,decision)
                if (value>score) { best=target; score=value }
            }
        }
        return best
    }

    chooseEffectTargets(state, actor, action, effect, consumedSpellSlot = 0,recipients=null) {
        const mode = getEffectTargetMode(action, effect)
        if (mode === "self") return [actor]

        const baseCount = Math.max(1, action.targetCount || 1)
        const slotBonus = effect.upcastTargets && consumedSpellSlot > action.spellLevel
            ? consumedSpellSlot - action.spellLevel
            : 0
        const count = Math.max(1, baseCount + slotBonus)

        if (mode === "enemy" || mode === "enemies") {
            if (effect.kind==="hunters-mark") {
                const enemies=recipients ?? this.effectRecipients(state,actor,action)
                const target=this.preferredMarkTarget(state,actor,enemies.filter(t=>canSee({sim:this,state},actor,t)),effect)
                if (target) return [target]
            }
            return this.chooseTargets(state, actor, action).slice(0, count)
        }

        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const allies=recipients ?? this.effectRecipients(state,actor,action,undefined,enemies)
        if (tacticalBless(action,actor,state.options)) {
            const visibleEnemies=enemies.filter(t=>visible(state,actor,t))
            const rows=blessingRows(this,state,actor,action,allies,visibleEnemies,blessRisk).slice(0,count)
            if (state.options.showDecisionReasons)
                this.logReasoning(state,actor.name+" · Благословение · "+rows.map(row=>row.target.name+" +"+formatScore(row.futureGain)).join(", "))
            return rows.map(row=>row.target)
        }
        return allies
            .map(ally => ({
                ally,
                evaluation: evaluateEffectOnTarget(action, actor, ally, enemies, state.options)
            }))
            .sort((left, right) => right.evaluation.score - left.evaluation.score)
            .map(entry => entry.ally)
            .slice(0, Math.min(count, allies.length))
    }

    logEffectTargetReasoning(state, actor, action, effect, targets = []) {
        if (!state?.options?.showDecisionReasons || tacticalBless(action,actor,state.options)) return
        const mode = getEffectTargetMode(action, effect)
        if (mode === "self" || !targets.length) return
        const enemies = this.aliveTeam(state, opposingTeam(actor.team))
        const rows = targets
            .map(target => evaluateEffectOnTarget(action, actor, target, enemies, state.options))
            .map(row => `${row.target.name}: gain ${formatScore(row.futureGain)}, risk ${formatScore(row.riskPenalty)}, score ${formatScore(row.score)}`)
            .join(" | ")
        this.logReasoning(state, `${actor.name} ${choiceLabel(action)} targets ${rows}`)
    }

    grantTemporaryHitPoints(state, actor, target, formula, sourceName = "", roller = new DiceRoller(state.rng),effect) {
        const amount = Math.max(0, Math.floor(roller.roll(formula)))
        if (!offerTemporaryHP(target,amount,effect)) return 0
        this.log(state, `${actor.name} grants ${target.name} ${amount} temp HP (${sourceName})`)
        return amount
    }

    resolveOffense(state, actor, action, roller, roundStats, aimed=null) {
        this.consumeAction(actor, action)
        this.resolveOffenseEffects(state, actor, action, roller, roundStats, aimed)
    }

    closeBetweenAttacks(state,actor,action,roller,roundStats,paid=false) {
        if (state.turn?.actor!==actor || state.turn.direction || actor.srdSlowed || action.type!=="attack" ||
            action.actionSlot!=="action" || !isMeleeAction(action)) return false
        const feet=getMovementCells(actor)*5
        if (!feet) return false
        const next=this.chooseMovementTarget(state,actor,action)
        const range=getActionRangeFeet(action)
        if (!next || !canSee({sim:this,state},actor,next) || this.distance(state,actor,next)>feet+range+.001) return false
        if (state.world) this.prepareMovementForAction(state,actor,action,roller,roundStats,null,next)
        else this.moveTowardTargetRange(state,actor,next,range,roller,roundStats,action)
        return this.canAct(actor) && !this.getWinner(state) &&
            (paid ? !action.disabled && srdAllowed(actor,action) : this.isActionAvailable(action,state.options,actor,false,true)) &&
            this.canActionAffectAnyTarget(state,actor,action)
    }

    resolveOffenseEffects(state, actor, action, roller, roundStats, aimed=null) {
        if(state.hasRideHealth && action.isAoE && state.rideArea?.action!==action)
            return rideArea(state,actor,action,()=>this.resolveOffenseEffects(state,actor,action,roller,roundStats,aimed))
        if (action.components?.length) {
            if (action.srd?.presenceId) beforeMultiattack({sim:this,state,actor,roller,roundStats,event:srdEvent},action)
            if (action.srd?.nimbusFirst) emitNimbus({sim:this,state,actor,roller,roundStats,event:srdEvent})
            if (action.srd?.glareId) openingGlare({sim:this,state,actor,roller,roundStats,event:srdEvent},action)
            for (const component of action.components) {
                if (!this.canAct(actor) || this.getWinner(state)) break
                const part=liveComponent(actor,component)
                if (!part) continue
                const selected=part.alternatives.length
                    ? selectActionVariant(part,state.round,
                        this.aliveTeam(state,opposingTeam(actor.team)).filter(t=>visible(state,actor,t)),
                        state.options,state,actor,this.attackDecision(state,actor),true)
                    : part
                if (!selected || !this.isActionAvailable(selected,state.options,actor,false,true)) continue
                if (!this.canActionAffectAnyTarget(state,actor,selected) &&
                    !this.closeBetweenAttacks(state,actor,selected,roller,roundStats)) continue
                this.payActionResources(actor,selected)
                if (!(selected.srd?.swallowBite && actor.srdHold && replaceBite({sim:this,state,actor,action:selected,roller,roundStats})))
                    this.resolveOffenseEffects(state,actor,selected,roller,roundStats)
                if (actor.srdSlowed && selected.type==="attack") break
            }
            if (action.srd?.afterGrip) followGrip({sim:this,state,actor,roller,roundStats,event:srdEvent},action.srd.afterGrip)
            return
        }

        if (action.type === "attack") {
            if (action.srd?.chomp && actor.srdHold && replaceBite({sim:this,state,actor,action,roller,roundStats})) return
            const attacks = getEffectiveAttacks(actor, action)
            if(actor.swiftAttack)swiftBlow(this,state,actor,action,attacks)
            // Reactions, movement and noise can invalidate a shot before release.
            let targets = aimed && aimed.team===opposingTeam(actor.team) && !aimed.dead && fighting(aimed) &&
                state.combatants.includes(aimed) && this.canTarget(state,actor,aimed,action) ?
                [aimed] : this.chooseTargets(state, actor, action)
            for (let index = 0; index < attacks.length; index += 1) {
                if (!this.canAct(actor) || this.getWinner(state)) break
                if(index && action.srd?.magazine!=null && !canRepeat({sim:this,state,actor,action,roller,roundStats}))break
                if (index && lostAlterWeapon(actor,action)) {
                    // Retaliation can break concentration between blows. The
                    // remaining attacks are still part of the paid action.
                    action=unarmedFallback(actor)
                    attacks.fill(action.attacks[0],index)
                }
                const attack = attacks[index]
                let target = targets[index % Math.max(1, targets.length)]
                if (!target || target.dead || !fighting(target) && !canStopRegeneration(target,action.damageType,state.options) ||
                    index>0 && isMeleeAction(action) && !this.canTarget(state,actor,target,action)) {
                    targets = this.chooseTargets(state, actor, action)
                    if (!targets.length && index>0 && this.closeBetweenAttacks(state,actor,action,roller,roundStats,true))
                        targets=this.chooseTargets(state,actor,action)
                    target = targets[index % Math.max(1, targets.length)]
                }
                if (!target) break
                if(index && action.srd?.meleeStyle?.swing)
                    target=swingTarget({sim:this,state,actor,action},target,attack)
                if(actor.originAim && actor.srd?.origins?.rules.multishot &&
                    arrows({sim:this,state,actor,action,roller,roundStats},target,attack,index+1===attacks.length))continue
                this.resolveAttackDamage(state, actor, target, action, roller, roundStats, attack, null, null, index+1===attacks.length)
            }
            return
        }

        if (isSleepAction(action)) {
            this.resolveSleepControl(state, actor, action, roller)
            return
        }

        let center
        const selected = this.chooseTargets(state, actor, action,action.srd?.bomb?{onPlacement:p=>{
            if(p.center)center=pointPosition(p.center,state.world?.grid??{type:1,feet:5})
        }}:undefined)
        let targets = action.srd?.bomb?selected:guardSpell({sim:this,state,actor,action,roller,roundStats,event:srdEvent},selected)
        if (!targets.length) return

        if (action.tags.includes("spell")) for (const target of targets) interruptMemory({sim:this,state,action},target)
        if (action.type === "save") {
            const spray=action.srd?.volley && action.srd.magazine!=null &&
                volley({sim:this,state,actor,action,roller,roundStats},targets,recordResourceUse)
            if(spray){
                targets=spray.targets
                if(!targets.length)return
            }
            const stream=action.srd?.stream && {sim:this,state,actor,action,roller,roundStats,event:srdEvent}
            const heat=stream && flameRoll(stream,recordResourceUse)
            if(stream && !heat)return
            const rolledParts=reduceDamageRoll({sim:this,state,actor,roller},targets,heat?.parts??this.rollDamageParts(roller,action,action,{actor}))
            if(spray?.half)for(const p of rolledParts)p.amount=Math.floor(p.amount/2)
            this.logDamageRoll(state, actor, action, rolledParts, targets)
            const bomb=action.srd?.bomb
            const ctx=bomb && {sim:this,state,actor,action,roller,roundStats,event:srdEvent}
            if(bomb?.group===4)glueField(ctx,center??targets[0].position)
            for (const target of targets) this.resolveSaveDamage(state, actor, target, action, roller, roundStats, rolledParts,center)
            if(heat)afterFlame(stream,heat)
            if(bomb || stream)this.finishAttackAction(ctx || stream,targets.find(t=>t.team!==actor.team && !t.dead && t.currentHP>0))
            if (action.srd?.wingAttack) wingLift({sim:this,state,actor,roller,roundStats},getMovementCells,allowedFearStep)
            return
        }

        for (const target of targets) {
            if (action.type === "damage") {
                const damageResult = this.finalizeRolledTypedDamage(state, target,
                    spellParts(actor,target,action,reduceDamageRoll({sim:this,state,actor,roller},target,this.rollDamageParts(roller,action,action,{actor})),roller),{action})
                const riderResult = damageResult.total > 0
                    ? this.rollOnHitRiderDamage(state, actor, target, action, roller)
                    : { total: 0 }
                this.applyDamage(state, actor, target, action, combinedTotal(state,target,action,damageResult,riderResult), roundStats,
                    { adjusted: true, roller, parts:combineAdjustedParts(damageResult,riderResult) })
            } else {
                this.resolveAttackDamage(state, actor, target, action, roller, roundStats)
            }
        }
    }

    resolveSleepControl(state, actor, action, roller) {
        const targets = this.chooseTargets(state, actor, action)
        if (!targets.length) return

        const budget = Math.max(0, roller.roll(action.damageFormula || "5d8"))
        const {affected}=hitPointPool({sim:this,state,actor,action,key:"sleep"},targets,budget)

        this.log(state, `${actor.name} uses ${action.name}: ${affected} target(s) asleep`)
    }

    resolveLegendaryActions(state, finishedCombatant, roller, roundStats) {
        if (!this.canTriggerLegendaryActions(finishedCombatant)) return

        this.initiativeOrder(state)
        for (const actor of state.legendaryOrder) {
            if (actor.engaged===false || !availableThisRound(actor,state.round)) continue
            if (actor === finishedCombatant || actor.srdOrder?.precise) continue
            if (!this.canAct(actor)) continue
            if ((actor.legendaryActionsRemaining ?? getLegendaryActionBudget(actor)) <= 0) continue
            if (!actor.srdCharmed?.size && !this.aliveTeam(state, opposingTeam(actor.team)).length) continue

            const intent={}
            const action = this.chooseLegendaryAction(state, actor, intent)
            if (!action) continue

            const beforeBudget = actor.legendaryActionsRemaining ?? getLegendaryActionBudget(actor)
            const remaining=Math.max(0,beforeBudget-action.legendaryCost)
            this.log(state, `[legendary] ${actor.name} uses ${action.name} after ${finishedCombatant.name}; cost ${action.legendaryCost}, remaining ${remaining}/${actor.legendaryActionsMax ?? getLegendaryActionBudget(actor)}`)
            if (intent?.lead) resolveDetect({sim:this,state,actor,action,roller,roundStats},intent.lead)
            else if (action.type === "heal") this.resolveHealing(state, actor, action, roller, roundStats)
            else if (action.type === "srd") this.resolveTurnAction(state,actor,action,roller,roundStats,intent)
            else this.resolveOffense(state, actor, action, roller, roundStats)
            if (this.getWinner(state)) return
        }
    }

    canTriggerLegendaryActions(combatant) {
        // An incapacitated creature still took its initiative slot.
        return combatant.engaged!==false && !combatant.dead && !combatant.srdIsolated
    }

    resolveAttackDamage(state, actor, target, action, roller, roundStats, attackPart = action, firstPart = null, aim = null, lastInAction = true) {
        const rules=actor.srd?.origins?.rules
        if(!rules?.readied && !rules?.["safe-attack"])
            return this.singleAttack(state,actor,target,action,roller,roundStats,attackPart,firstPart,aim,lastInAction)
        const strike=last=>{
            if(rules["safe-attack"] && quietAttack(this,state,actor,target,action)){
                this.log(state,actor.name+" · Стремительнейшая атака −"+actor.proficiencyBonus)
                return withoutReactions(state,()=>this.singleAttack(state,actor,target,action,roller,roundStats,attackPart,firstPart,aim,last,true))
            }
            return this.singleAttack(state,actor,target,action,roller,roundStats,attackPart,firstPart,aim,last)
        }
        if(!rules.readied || !counterPair(state,actor,action,attackPart))return strike(lastInAction)
        const first=strike(false)
        if(!this.canAct(actor) || target.dead || target.currentHP<=0 || actor.srdSlowed ||
            (isRangedAttack(action,attackPart)?!this.canTarget(state,actor,target,action):
                this.distance(state,actor,target)>getAttackReachFeet(action,attackPart)) ||
            action.srd?.ammunition && shotsLeft(actor,action)<1)return first
        const second=strike(lastInAction)
        return second || first
    }

    singleAttack(state,actor,target,action,roller,roundStats,attackPart,firstPart,aim,lastInAction,quiet=false){
        if (target.dead || !this.canAct(actor) || !canTargetUnderConditions(actor,target) || !(aim?.origin ? visible(state,actor,target) && state.world?.lineOfEffect(aim.origin,target)!==false :
            legal(state,actor,target,attackPart.opportunity ? null : action)) || !srdCanTarget(actor,target,action)) return false
        if (action.srd?.bloodiedDice && !overlaps(state,actor,target)) return false
        if (actor.srdSlowed && state.turn?.actor===actor) {
            if (state.turn.attackAttempted) return false
            state.turn.attackAttempted=true
        }
        const ctx = {sim:this,state,actor,action,roller,roundStats,event:srdEvent}
        if(actor.acidBrand){
            acidStrike(ctx)
            if(!this.canAct(actor))return false
        }
        if(actor.originChallenge && actor.originChallenge.target!==target)
            this.endConcentration(state,actor,{reason:actor.originChallenge.action.name})
        const intended=target
        const ranged=isRangedAttack(action,attackPart)
        if (state.catchingShields && ranged && action.srd?.ammunition && !shotsLeft(actor,action)) return false
        target = guardTarget(ctx,target,attackPart,aim?.candidates,aim?.exclude)
        if (!target || target!==intended && action.srd?.bloodiedDice && !overlaps(state,actor,target)) return false
        const wand=actor.srd?.warWands && spellAim(state,actor,action,attackPart)
        if (state.catchingShields && ranged) {
            const chosen=intercept(ctx,target,aim?.exclude,wand)
            if (aim && chosen!==target) aim.intercepted=target
            target=chosen
        }
        if(state.oathWatch){
            challenge(ctx)
            if(!this.canAct(actor) || target.dead)return false
        }
        if(state.sentries)guardOthers(ctx,target)
        const penalty=state.originDefenders ? solidarity(ctx,target) : 0
        if ((state.sentries || state.originDefenders) && (!this.canAct(actor) || target.dead)) return false
        const obstacle=effectiveCover(actor,action,attackPart,attackCover(coverBetween(state,aim?.origin || actor,target),wand))
        if (!Number.isFinite(obstacle)) return false
        const sworn=ranged && action.srd?.weaponEffect?.key==="oathbow" && oathTarget(state,actor,action,target)
        const cover=(sworn ? 0 : state.oathArchers?exposeCover(ctx,target,obstacle):obstacle)+(ranged ? rangedArmor(state,target) : 0)+closeDefense(this,state,actor,target)
        if (aim?.landedProjectile) {
            ctx.landedProjectile=aim.landedProjectile
            ctx.landedProjectile.position={...target.position}
            objectMoved(ctx,ctx.landedProjectile)
        }
        if (action.srd?.ammunition) {
            if(action.srd.magazine!=null && !gunReady(actor,action))return false
            const shot=this.payProjectile(ctx,target)
            if (!shot) return false
            if(action.srd.magazine!=null)attackPart=shotFired(ctx,attackPart)
            if(shot.payload)ctx.payload=shot.payload
            attackPart=shotPart(attackPart,shot)
        }
        if (action.srd) attackPart=monsterStrike(actor,action,attackPart)
        if (state.srdAntimagic?.size) attackPart=fieldStrike(state,actor,action,attackPart,target)
        const weapon=action.srd?.weaponEffect
        if (weapon) attackPart=weaponStrike(state,actor,action,attackPart,target)
        const water=state.world?.hasWater && waterAttack(actor,action,attackPart)
        if (underwaterMiss(water,this,state,actor,target,action)) {
            this.reveal(state,actor)
            this.log(state,actor.name+" — автоматический промах за пределами обычной дистанции под водой")
            return false
        }
        if (state.srdZones?.length && !srdEvent(ctx,"prismReach",{target,attackPart})) return false
        if (action.srd?.specialThrow==="lightning") lightningLine(ctx,target)
        if (sworn) swear(ctx,target)
        if (target.srdEffects?.length) interruptMemory(ctx,target)
        if (aim) aim.target=target
        this.activateRecklessAttack(state, actor, action, attackPart)
        if(actor.srd?.origins?.rules["polearm-master"] && action.actionSlot==="action" && state.turn?.actor===actor && !attackPart.opportunity)
            poleStrike(actor,action)
        if (ranged && state.turn?.actor===actor && action.tags.includes("rwak") && !attackPart.opportunity)
            state.turn.shot=action
        const sight=state.options.useAdvantage ? {
            sees:canSee(ctx,actor,target),seen:canSee(ctx,target,actor)
        } : null
        if(actor.srd?.origins?.rules.analyze && isWeaponAttackAction(action,attackPart) && (sight?.sees??canSee(ctx,actor,target)))
            analyzeOpponent(ctx,target)
        const rollMode = getAttackRollMode(actor,target,action,attackPart,state.options,sight,state.turn?.actor,
            ranged && this.rangedPressure(state,actor),undefined,state,this)
        if (water?.disadvantage && state.options.useAdvantage) {
            rollMode.disadvantage=true
            rollMode.reasons.push("Под водой")
        }
        if(actor.riding && !ranged && state.options.useAdvantage)mountedMode(actor,target,rollMode)
        if(actor.originStep || actor.srd?.origins?.rules["defensive-stance"])attackPosture(ctx,rollMode,attackPart,ranged)
        if(actor.srd?.origins && state.turn?.actor===actor && isWeaponAttackAction(action,attackPart)){
            actor.originWeaponTurn=state.srdTurn??0
            if(actor.srd.origins.rules["grapple-bonus"])attemptedGrip(actor,target,action,attackPart,false)
            if(action.actionSlot==="action" && !attackPart.opportunity && !action.tags.includes("unarmed") &&
                !action.tags.includes("twoHanded") && !action.tags.includes("spell"))actor.originOneHand=true
        }
        if (actor.srd?.berserkerAxe) axeMode(ctx,action,rollMode)
        if(actor.diving && !ranged && !attackPart.opportunity)diveRoll(ctx,target,rollMode)
        srdEvent(ctx,"attackMode",{target,action,attackPart,mode:rollMode,sight})
        const noRoll=action.srd?.automaticTail && actor.srdHold?.target===target
        if(attackPart.swiftCritical)rollMode.criticalOnHit=true
        const expansion=!noRoll && (actor.srd?.origins || actor.srdEffects?.length)?criticalRange(ctx,target,rollMode):0
        if(actor.srdEffects?.length)useControlAttack(ctx,target)
        // Keep the benefit on the first roll, including misses and reactions.
        const quietHit=action.srd?.mastery && ambush(ctx,target,ranged)
        const quietMiss=actor.sneaking && ranged && isWeaponAttackAction(action,attackPart) &&
            action.tags.includes("rwak") && originRule(actor,"skulker")
        if ((actor.hidden || actor.sneaking) && !quietMiss && !quietHit) this.reveal(state,actor)
        const effectParts = this.collectActiveDamageParts(actor, action, attackPart, target)
        if(!ranged && !noRoll && target.srd?.origins?.rules["roll-away"])beginRoll(ctx,target)
        const powerAttack = chooseGreatWeaponMaster(actor, target, action, attackPart, {
            ...rollMode,
            options: state.options,
            extraParts: effectParts
        })
        if(!quiet && !noRoll && actor.srd?.origins?.rules.hamstring && canCut(target,action,attackPart)){
            ctx.cut=true
            ctx.tradeSneak=tradeSneak(ctx,target,attackPart,rollMode)
        }
        if(!ranged && !noRoll && actor.srd?.origins?.rules["vine-precision"])
            ctx.vineBonus=vineStrike(ctx,target,getAttackReachFeet(action,attackPart)+poisedReach(actor))
        const baseAttackBonus = toNumber(attackPart.attackBonus, action.attackBonus) + (wand?.bonus ?? 0) + (ctx.vineBonus||0) + (ctx.diving===1?2:0)
            - (quiet || ctx.cut && !ctx.tradeSneak?actor.proficiencyBonus:0)
        const powerAttackPenalty = toNumber(powerAttack?.attackPenalty, 0)
        const attackBonus = baseAttackBonus + powerAttackPenalty + (target.duped && deceivedBy(target,actor)?1:0) - penalty - (actor.originGuard||0) - fearPenalty(actor) -
            (actor.conditions?.length?numericFear(ctx,actor):0) +
            (action.srd?.meleeStyle && !ranged?windup(ctx,target,attackPart,getArmorClass(target,cover)):0) +
            (action.srd?.mastery?masteryBonus(ctx,target):0) +
            (!noRoll && actor.srd?.origins?.rules["quick-thrust"]?startThrust(ctx,target,attackPart):0) +
            (!ranged && actor.srd?.origins?.rules["oath-feature"]?sacredWeapon(ctx,attackPart):0)
        if (powerAttack) {
            actor.actionUses[powerAttack.name] = (actor.actionUses[powerAttack.name] ?? 0) + 1
            this.log(state, `[power-attack] ${actor.name} uses ${powerAttack.name}: ${powerAttack.attackPenalty} attack, +${powerAttack.damageBonus} damage`)
        }

        let fixed
        if(actor.srd?.origins){
            mobileAttack(state,actor,target,ranged)
            ctx.coating=coatStrike(actor,target,action,attackPart)
            prepareStrike(ctx,target,attackPart)
            if(!noRoll && actor.srd.origins.rules["spell-sniper"])
                fixed=fixedSpellRoll(actor,action,attackBonus,getArmorClass(target,cover),rollMode)
        }
        if(!noRoll && !fixed && (actor.srd?.origins || target.srd?.origins))beforeRoll(state,actor,rollMode,target,action,attackPart)
        if(rollMode.advantage && target.srdEffects?.length && wildHunt(ctx,target))rollMode.advantage=false
        const attackRoll = noRoll ? null : fixed??roller.d20Result(rollMode)
        let d20 = noRoll ? 0 : attackRoll.value
        let d20Label = noRoll ? "без броска" : describeD20Result(attackRoll)
        const activeAttackBonus = noRoll ? {total:0,label:""} : this.rollActiveAttackBonus(state, actor, roller)
        let baseBonus = attackBonus + activeAttackBonus.total + (!noRoll && actor.biteBonus ? takeBiteBonus(actor) : 0)
        const armor = getArmorClass(target,cover)
        if(!noRoll && actor.srd?.origins?.rules["red-moon"] && balance(actor,d20,armor-baseBonus)){
            d20=10
            d20Label+=" · Магический баланс 10"
        }
        const threshold=state.options.useCriticalHits ? Math.max(2,
            (actor.srd?.criticalThreshold<20 && isWeaponAttackAction(action,attackPart)?actor.srd.criticalThreshold:20)-expansion):20
        if(ctx.thrust){
            const follow=rollThrust(ctx,rollMode,d20)
            d20Label+=" · Быстрый выпад "+describeD20Result(follow)
            if(ctx.thrust.better)d20=follow.value
        }
        const paired=actor.dualStance==="attack" && !noRoll && !ranged &&
            pairRoll(ctx,target,attackPart,rollMode,threshold,armor,d20,baseBonus)
        if(paired){
            d20Label+=" · "+paired.other.name+" "+describeD20Result(paired.roll)
            if(paired.better){
                d20=paired.roll.value
                baseBonus+=paired.delta
            }
            if(paired.useOther){
                action=ctx.action=paired.other
                attackPart=paired.next
            }
        }
        // Armor may downgrade a critical hit, but cannot turn it into a miss.
        const automatic = () => d20>=threshold
        const bonus = noRoll ? 0 : baseBonus + (srdEvent(ctx,"attackBonus",{target,action,d20,automatic:automatic(),margin:d20+baseBonus-armor}) || 0)
        const hits = () => noRoll || automatic() || (d20 !== 1 && d20 + bonus >= getArmorClass(target,cover))
        if(!noRoll && hits() && target.srd?.origins && secondChance(ctx,target)){
            const next=roller.d20Result(rollMode)
            d20=next.value
            d20Label+=" · Второй шанс "+describeD20Result(next)
        }
        const canCrit=state.options.useCriticalHits && !target.srd?.stopCritical
        if (!noRoll && hits() && canCrit && (automatic() || rollMode.criticalOnHit)) {
            const reaction = this.trySilveryBarbs(state, actor, target, roller)
            if (reaction.used) {
                d20 = Math.min(d20, reaction.reroll)
                d20Label = `${d20Label}; reroll ${reaction.reroll} keep ${d20}`
            }
        }

        const attackTotal = d20 + bonus
        let hit = hits()
        if (hit && !noRoll && !automatic() && this.tryShieldReaction(state, target, attackTotal,roller,roundStats,cover,ctx,attackPart,effectParts)) hit = hits()
        const rescued=!hit && knows(actor,"stroke-of-luck") && usePool(actor,actor.srd.poolKeys?.["stroke-of-luck"])
        if (rescued) hit=true
        if (hit && srdEvent(ctx,"preventHit",{target,action,attackPart,attackTotal,d20,cover,automatic:noRoll || rescued || automatic()})) hit=false
        if(actor.pendingSpite)finishSpite(ctx,target,hit)
        if(hit && !noRoll && state.originSentinels)target=takeHit(ctx,target)
        if(hit && !noRoll && target.srdHold && target.srd?.origins?.rules.gladiator)target=livingShield(ctx,target)
        const critical = hit && state.options.useCriticalHits && !target.srd?.stopCritical && (automatic() || rollMode.criticalOnHit === true) &&
            !(target.srd?.origins && cancelCritical(ctx,target))
        const rollModeLabel = rollMode.reasons?.length
            ? `; ${describeRollModeLabel(rollMode)}: ${rollMode.reasons.join(", ")}`
            : ""
        const attackBonusLabel = describeAttackBonus(baseAttackBonus, powerAttackPenalty, activeAttackBonus.label)
        this.log(state, `[attack] ${actor.name} -> ${target.name} (${attackPart.name ?? action.name}): d20 ${d20Label} ${attackBonusLabel} = ${attackTotal} vs AC ${getArmorClass(target,cover)} => ${critical ? "crit" : hit ? "hit" : "miss"}${rollModeLabel}`)

        if(ctx.circle)whirlOthers(ctx,attackPart,d20,attackTotal,threshold)
        if(action.srd?.magazine!=null && action.tags.includes("scatter"))scatter(ctx,target,attackPart,d20,attackTotal,threshold)
        if(action.srd?.mastery==="axe" && !ranged)wideHit(ctx,target,attackPart,attackTotal,d20,threshold)
        if (!hit) {
            if(action.srd?.arena && actor.srdHold)
                collateral(ctx,actor.srdHold.target,this.rollDamageParts(roller,attackPart,action,{actor}))
            if(target.fireBrand)consumeMark(ctx,target,"fireBrand")
            if(quietHit && !quietMiss)this.reveal(state,actor)
            srdEvent(ctx,"miss",{target,action,attackPart,attackTotal})
            if(ctx.circle)whirlSpeed(ctx,target)
            if(ctx.wind)windResult(ctx,false,attackTotal)
            if(!ranged && actor.srd?.origins?.rules["extended-hit"] && action.tags.includes("reach"))
                extendedHit(ctx,target,attackPart,false)
            if(ctx.payload==="wild")wildRound(ctx,target,false)
            if(action.srd?.mastery)masteryMiss(ctx,target,attackPart)
            if(target.srd?.origins?.rules["blade-master"] && !noRoll && d20!==1 && attackTotal>=armor &&
                attackTotal<getArmorClass(target,cover))riposte(ctx,target)
            if(actor.originCharger)spendCharge(state,actor,target,action,attackPart)
            if(target.srd?.origins)contactStrike(ctx,target,attackPart,ranged,false)
            if(ctx.rollAway)finishRoll(ctx,target)
            if(actor.srd?.origins?.rules.hamstring || action.srd?.mastery==="sword")stepAfterAttack(ctx,target,lastInAction)
            this.log(state, `${actor.name} промахивается по ${target.name} (${attackPart.name ?? action.name})`)
            return false
        }

        if(quietHit?!keepCover(ctx,target):quietMiss)this.reveal(state,actor)
        if(critical && action.srd?.mastery==="rogue" && useTrick(ctx,target,attackTotal))
            firstPart=formula=>roller.roll(formula)
        if (action.srd?.key==="monster-web" || action.srd?.key==="contagion") {
            if (target.srdFeyCharm) srdEvent(ctx,"hostile",{target,action})
            return true
        }
        const fatal=critical && action.srd?.weaponEffect && deathBlade(state,actor,action,target)
        if(action.srd?.deathTouch){
            const pool=originRule(actor,"lay-on-hands")?.resource
            if(!pool || !actor.pools[pool] || !usePool(actor,pool,actor.pools[pool]))return false
        }
        const riderParts = this.collectOnHitRiders(state, actor, target, action, attackPart, { critical, strike:ctx })
        const powerAttackParts = powerAttack ? [{ formula: String(powerAttack.damageBonus), type: powerAttack.damageType }] : []
        const hitDetails={target,action,attackPart,critical,margin:actor.srd?.origins?.rules.gunslinger?attackTotal-getArmorClass(target,cover):0,
            paired:paired && paired.main && paired.second && (paired.roll.value>=threshold ||
                paired.roll.value+paired.next.attackBonus+activeAttackBonus.total>=getArmorClass(target,cover)),
            advantage:rollMode.advantage && !rollMode.disadvantage,disadvantage:rollMode.disadvantage && !rollMode.advantage}
        const additional = srdEvent(ctx,"attack",hitDetails)
        if (critical && d20===20 && action.srd?.natural20) {
            effectParts.push({formula:String(roller.roll(action.srd.natural20)),type:rageDamageType(action,attackPart)})
        }
        const maximize=critical && actor.srd?.origins && maximumCritical(actor)
        const deepHex=actor.concentration?.hex && empoweredHex(ctx,target,effectParts,critical,maximize)
        const extraParts = [...riderParts, ...effectParts, ...powerAttackParts, ...(additional || [])]
        const heat=target.srd?.monster?.heat && !actor.houndOwner && isMeleeAction(action) && !isRangedAttack(action,attackPart) &&
            this.distance(state,actor,target)<=5 && target.srd.monster.heat
        const charge=actor.srd?.monster?.charge && chargeHit(ctx,target,attackPart)
        if (charge?.parts.length) extraParts.push(...charge.parts)
        const damageSource = extraParts.length
            ? mergeDamageSourceWithRiders(attackPart, action, extraParts)
            : attackPart
        if(!maximize && !firstPart && (actor.srd?.origins?.rules["holy-path"] || actor.srd?.origins?.rules.gunslinger))
            firstPart=individualReroll(ctx)
        if(maximize)firstPart=null
        if(ctx.thrust)firstPart=thrustDamage(ctx,d20,bonus,threshold,getArmorClass(target,cover),
            critical,rollMode.criticalOnHit,firstPart,maximize)
        const rolledParts = this.rollDamageParts(roller, damageSource, action, { actor, critical, firstPart, maximize, enchanted:hitDetails.magical })
        if(actor.srd?.origins && !maximize)improveWeaponDice(ctx,rolledParts[0],critical,firstPart)
        if(actor.hexes && !maximize && rolledParts[0] && state.options.useAdvantage!==false && usesStrength(action,attackPart) &&
            actor.hexes.some(e=>e.master && e.stat==="str")){
            const part=rolledParts[0]
            part.amount=Math.min(part.amount,roller.roll(part.formula,{critical}))
        }
        if(actor.srd?.origins && state.options.useResistances!==false && attackPart.tags?.includes("unarmed"))
            burnUnarmed(actor,target,rolledParts[0])
        const fate=attackPart.vorpal && weapon.formula && d20===20 && vorpalFate(target)
        if (attackPart.vorpal && rolledParts[0]?.type==="slashing") rolledParts[0].ignoreResistance=true
        if (d20===20 && action.srd?.weaponEffect) {
            const bonus=naturalBlade(actor,action,target,state)
            if (bonus) rolledParts.push({...bonus,amount:roller.roll(bonus.formula)})
        }
        const poison=weapon?.key==="dagger-of-venom" && spendVenom(ctx,target,weapon)
        if(ctx.dose?.startsWith("rare-"))rareHit(ctx,target,rolledParts)
        if (poison) rolledParts.push({type:"poison",formula:weapon.formula,amount:roller.roll(weapon.formula),magical:true})
        const followUp=action.hitSave && onMonsterHit(ctx,target,rolledParts)
        if (hitDetails.reduceWeaponDamage && rolledParts[0]) rolledParts[0].amount=Math.max(1,rolledParts[0].amount-roller.die(4))
        reduceDamageRoll(ctx,target,rolledParts)
        this.logDamageRoll(state, actor, { ...action, name: attackPart.name || action.name }, rolledParts, [target], { critical })
        const hitAction = { ...action, name: attackPart.name || action.name,
            ...ctx.smite?.option==="disrupt" && {disruptWeave:true},
            ...ctx.payload==="shock" && {nonlethal:true},
            damageType: damageSource.damageType ?? attackPart.damageType ?? action.damageType }
        if (weapon?.key==="wounding") woundHit(ctx,target,hitAction)
        const mitigation=srdEvent(ctx,"attackMitigation",{target,action:hitAction,attackPart,parts:rolledParts})
        if(action.srd?.arena)collateral(ctx,actor.srdHold?.target,rolledParts)
        if(ctx.splitWith){
            collateral(ctx,ctx.splitWith,rolledParts,.5)
            mitigation.multiplier*=.5
        }
        if(ctx.rollAway)mitigation.multiplier*=.5
        if(ctx.circle && !ctx.circle.single)mitigation.multiplier*=.5
        const frost=!ranged && frostArmor(target)
        const ward=target.srdEffects?.length && isWeaponAttackAction(action,attackPart) && (effect(target,"blade-ward") ||
            effect(target,"stone-ward") && !magicalAttack(action) && !hitDetails.magical)
        const result = this.finalizeRolledTypedDamage(state, target, rolledParts,ward || target.srd?.origins?.rules.absorb || target.activeGem || action.srd?.trap?{...mitigation,ward,action}:mitigation)
        if (result.immune && state.turn?.actor===actor && action.tags.includes("weaponAttack") && !action.tags.includes("spell") &&
            actor.srd?.poolKeys?.["action-surge"] && visible(state,actor,target)) {
            state.turn.blockedStrike={action,target}
        }
        const struckBody=action.srd?.strengthDrain && target.abilityMods
        this.applyDamage(state, actor, target, hitAction, result.total, roundStats,
            {adjusted:true,roller,critical,parts:result.adjustedParts,mitigated:true,aim,immune:result.immune,
                physicalHit:!!state.reserves?.size && !action.tags.includes("spell") && !action.consumesSpellSlot})
        if (state.world && ranged && result.total>0 && action.tags.includes("rwak") &&
            !action.tags.includes("spell") && !action.consumesSpellSlot && !aim?.origin)
            incomingShot(state,actor,target)
        if(target.srd?.infusion)deviceHit(ctx,target,ranged)
        if(ctx.payload)payloadHit(ctx,target,attackPart,attackTotal,critical,rolledParts)
        if(ctx.cut)tendonHit(ctx,target)
        if(action.sourceId && actor.srd?.origins?.fishingWeapon===action.sourceId)topplingHit(ctx,target)
        if(ctx.smite)finishSmite(ctx,target,result.adjustedParts[damageSource.damageParts.length-extraParts.length+ctx.smite.index])
        if(action.srd?.originKey)naturalHit(ctx,target,action,result,rolledParts)
        if (struckBody && struckBody===target.abilityMods && !target.dead) drainStrength(ctx,target)
        this.applyCondition(state, actor, target, action)
        if (poison) poisonTarget(ctx,target,poison)
        if (hitDetails.withering) wither(ctx,target,hitDetails.withering)
        if (fatal) takeLife(ctx,target,fatal)
        if (fate) vorpalHit(ctx,target,fate)
        if (weapon?.giant) hammerHit(ctx,target,d20===20)
        if (weapon && (weapon.key==="mace-of-disruption" || weapon.key==="mace-of-smiting") &&
            magicInReach(state,actor,target)) maceOutcome(ctx,target,weapon,d20===20)
        if(deepHex)hexEffect(ctx,target,deepHex,attackTotal)
        if (followUp && (!target.dead || followUp.hitSave.mummyRot)) applyMonsterCondition(ctx,target,followUp)
        if (action.srd?.absorbKill && target.dead && result.total>0) {
            target.srdAbsorbed=actor.id
            this.log(state,actor.name+" поглощает "+target.name)
        }
        if (action.srd?.constrictDC && !target.dead) constrain(ctx,target)
        if (action.srd?.burn) igniteCreature(ctx,target,action.srd.burn)
        if(frost && !actor.dead)frostReturn(ctx,target,frost)
        if (heat && !actor.dead) heatedBody(ctx,target,heat)
        if(target.srd?.origins)contactStrike(ctx,target,attackPart,ranged,true)
        if (charge) finishCharge(ctx,target,charge)
        if(actor.srd?.origins?.rules.brawler && state.turn?.actor===actor)attemptedGrip(actor,target,action,attackPart,true)
        if(ctx.circle)whirlSpeed(ctx,target,result.total)
        if(ctx.wind)windResult(ctx,true,attackTotal)
        if(!ranged && actor.srd?.origins?.rules["extended-hit"] && action.tags.includes("reach"))
            extendedHit(ctx,target,attackPart,true)
        if(action.srd?.mastery)masteryHit(ctx,target,attackPart,critical,result.total,lastInAction,attackTotal)
        if (!ranged && actor.srd?.origins) rushOnHit(ctx,target,attackPart,lastInAction)
        if(ctx.rollAway)finishRoll(ctx,target)
        if(actor.srd?.origins?.rules.hamstring || action.srd?.mastery==="sword")stepAfterAttack(ctx,target,lastInAction)
        return true
    }

    involveTarget(state,actor,target,reason) {
        if (!state.world || target===actor || target.engaged || target.srdIsolated || target.srdBanished || target.dead) return
        if (target.team==="neutral") target.team=opposingTeam(actor.team)
        join(this,state,target,reason)
    }

    applyCondition(state, actor, target, action) {
        if (actor.srdTimeStop && !actor.srdTimeStop.sculpted && target!==actor) releaseTime(state)
        const payload = action?.conditionPayload
        if (!payload?.supported) return false
        const origin=magicFlags(payload,action)
        if (effectSuppressed(target,origin)) return false
        if (resistsCondition(actor,target,payload.id) || freedomApplies(target,payload.id,action) || protectedFromControl({sim:this,state,actor},target,payload.id)) {
            this.log(state, `[condition] ${target.name} is immune to ${payload.id}`)
            return false
        }
        if(payload.id==="prone" && target.srd?.origins && !hasCondition(target,"prone") &&
            (deviceReaction({sim:this,state},target,"strength") || bastion({sim:this,state,actor,action},target) ||
            (target.srd.origins.rules.acrobat || target.srd.origins.rules["recover-flight"]) &&
                recoverBalance({sim:this,state,actor,action,event:srdEvent,
                    roller:state.turn?.roller ?? state.roller ?? new DiceRoller(state.rng),
                    roundStats:state.turn?.roundStats ?? this.createRoundStats(state)},target)))return false
        if (payload.id!=="invisible" && CONDITION_IDS.has(payload.id)) this.involveTarget(state,actor,target,"контроль")
        const condition = {
            ...cloneConditionPayload(payload),
            ...origin,
            sourceCombatantId: actor.id,
            sourceActionId: action.id
        }
        if(payload.id==="frightened")markFear({state,actor},target,action,condition)
        // Ordinary payloads refresh by source. Linked SRD effects are
        // removed independently when their own casting ends.
        target.conditions = [
            ...target.conditions.filter(entry => {
                if (entry.id!==condition.id || entry.sourceCombatantId!==actor.id) return true
                if (entry.sourceActionId===action.id) return false
                return !!action.srd?.key || target.srdEffects?.some(e=>e.actor===actor && e.action.id===entry.sourceActionId)
            }),
            condition
        ]
        syncExhaustionState(target)
        if(target.brawling)brawlBoundary({sim:this,state,actor:target},target)
        if ((target.concentration || target.srdSong || state.srdCountercharms?.has(target)) &&
            ["incapacitated","stunned","unconscious","paralyzed","petrified"].includes(payload.id) && hasCondition(target,payload.id)) {
            if (state.srdCountercharms?.size) interruptCountercharm(state,target)
            if (target.concentration) this.endConcentration(state,target,{reason:payload.id})
            if (target.srdSong) target.srdSong.stop()
        }
        if (state.srdCountercharms?.size && (payload.id==="silenced" || payload.id==="silence")) interruptCountercharm(state,target)
        if (target.srdSong && (payload.id==="silenced" || payload.id==="silence")) target.srdSong.stop()
        if (payload.id==="unconscious" && hasCondition(target,"unconscious")) {
            const shape=target.srdEffects?.find(e=>e.form && e.key==="wild-shape")
            if (shape) detach({sim:this,state},shape)
        }
        if (target.flying || target.srdClimbing) checkFlight({sim:this,state,actor,action,event:srdEvent,roller:state.turn?.roller ?? state.roller ?? new DiceRoller(state.rng),
            roundStats:state.turn?.roundStats ?? this.createRoundStats(state)},target)
        if ((target.srdHold || target.srdTendrils) && !this.canAct(target)) releaseGrips({sim:this,state},target)
        if (state.srdLeaders?.has(target) && !this.canAct(target)) detach({sim:this,state},effect(target,"leadership"))
        if (state.srdWhirlwinds?.size && payload.id==="blinded") checkWhirlwinds({sim:this,state})
        if (payload.id==="unconscious") endSacredWeapon({sim:this,state},target)
        if (payload.id==="unconscious" && hasActiveEffect(target,"rage")) {
            removeActiveEffectsOnIncapacitated(target)
            this.leaveRage(state,target)
        }
        if(target.packLeader && condition.id!=="invisible")endTaming({sim:this,state,actor,action},target)
        if (target.srdFeyCharm?.key==="fiend-charm" && condition.id!=="invisible")
            target.srdFeyCharm.onHarm({sim:this,state,actor,action,event:srdEvent,roundStats:state.turn?.roundStats},target.srdFeyCharm,true)
        this.log(state, `[condition] ${actor.name} applies ${condition.id} to ${target.name}`)
        return true
    }

    collectOnHitRiders(state, actor, target, action, attackPart, { critical = false, strike } = {}) {
        const parts = []
        if(actor.srdAbsorbReady && !effectSuppressed(actor,actor.srdAbsorbReady,target) && action.type==="attack" && !isRangedAttack(action,attackPart) && isMeleeAction(action)){
            const {formula,type}=actor.srdAbsorbReady
            parts.push({formula,type})
            delete actor.srdAbsorbReady
        }
        if (!actor.riders?.length) return parts
        let smiteSpent=false
        for (const rider of actor.riders) {
            if (!canUseRiderThisTurn(actor, rider)) continue
            if (rider.trigger === "damage-hit" || rider.kind === "radiant-soul") {
                if (!isDamageDealingAction(action)) continue
                markRiderUsed(actor, rider)
                actor.actionUses[rider.name] = (actor.actionUses[rider.name] ?? 0) + 1
                parts.push({ formula: rider.damageFormula || "1", type: rider.damageType || "radiant" })
                this.log(state, `${actor.name} uses ${rider.name} as a hit effect`)
                continue
            }
            if (rider.trigger !== "weapon-hit") continue
            if (rider.kind !== "divine-smite" || smiteSpent || (actor.srdOrder && !actor.srdOrder.precise)) continue
            const trained=originRule(actor,"divine-smite")
            if (trained && actor.originSmiteTurn===(state.srdTurn??0)) continue
            if (!shouldUseDivineSmite(actor, target, attackPart, { critical })) continue
            if (!isWeaponAttackAction(action, attackPart)) continue
            const tags=getActionTagSet(action,attackPart)
            const name=trained && oath(actor)
            const ranged=tags.has("ranged") || tags.has("rwak")
            if (tags.has("spell") || (ranged?name!=="nir":!isMeleeAction(action))) continue

            const slotLevel = consumeSpellSlot(actor, rider.spellLevel)
            if (!slotLevel) continue
            smiteSpent=true
            if (trained)actor.originSmiteTurn=state.srdTurn??0

            markRiderUsed(actor, rider)
            actor.actionUses[rider.name] = (actor.actionUses[rider.name] ?? 0) + 1
            recordResourceUse(actor, `Ячейка ${slotLevel} ур.`)
            const option=name && smiteOption(name,target,ranged)
            if(option && strike)strike.smite={option,index:parts.length}
            parts.push({
                formula: divineSmiteDamageFormula(slotLevel, rider, target, trained,option),
                type: option==="rot"?"necrotic":rider.damageType || "radiant"
            })
            this.log(state, `${actor.name} усиливает попадание: ${rider.name} (ячейка ${slotLevel} ур.)`)
        }

        return parts
    }

    rollOnHitRiderDamage(state, actor, target, action, roller, { critical = false } = {}) {
        const riderParts = this.collectOnHitRiders(state, actor, target, action, action, { critical })
        if (!riderParts.length) return { total: 0, adjustedParts: [] }

        const source = {
            name: `${action.name}: hit effects`,
            damageFormula: joinDamagePartFormulas(riderParts),
            damageType: damagePartsTypeLabel(riderParts),
            damageParts: riderParts
        }
        const rolledParts = this.rollDamageParts(roller, source, action, { actor,critical })
        this.logDamageRoll(state, actor, source, rolledParts, [target], { critical })
        return this.finalizeRolledTypedDamage(state, target, rolledParts,{action})
    }

    collectActiveDamageParts(actor, action, attackPart, target = null) {
        const parts = []
        for (const effect of normalizeActiveEffects(actor.activeEffects)) {
            if (effectSuppressed(actor,effect,effect.applyToCaster ? target : null)) continue
            if (effect.kind === "rage" && isRageEligibleAttack(action, attackPart)) {
                const formula = effect.damageParts?.length
                    ? ""
                    : String(toNumber(effect.damageBonus, 0))
                if (formula && formula !== "0") {
                    parts.push({ formula, type: rageDamageType(action, attackPart) })
                }
                for (const part of effect.damageParts ?? []) parts.push({ ...part })
            }
            if (effect.weaponDamageParts?.length && isWeaponAttackAction(action, attackPart) && isEffectTargetMatched(effect, target)) {
                for (const part of effect.weaponDamageParts) parts.push(part.type || effect.kind!=="hunters-mark" ?
                    {...part} : {...part,type:rageDamageType(action,attackPart)})
            }
            if (effect.attackDamageParts?.length && isEffectTargetMatched(effect, target)) {
                for (const part of effect.attackDamageParts) parts.push(effect.kind==="hex"?{...part,hex:true,magical:true}:{...part})
            }
        }
        return parts
    }

    activateRecklessAttack(state, actor, action, attackPart) {
        if (state.options.useAdvantage === false) return false
        const passive = normalizePassiveEffects(actor.passiveEffects).find(effect => effect.kind === "reckless-attack" && !effectSuppressed(actor,effect))
        if (!passive) return false
        if (knows(actor,"reckless-attack") && state.turn) {
            if (state.turn.actor!==actor || state.turn.recklessDecided) return false
            state.turn.recklessDecided=true
        }
        if (hasActiveEffect(actor, "reckless-attack")) return true
        if (!isRecklessEligibleAttack(action, attackPart)) return false
        if (!spendReckless(state,actor))return false

        const label = passive.name || passive.label || "Reckless Attack"
        actor.activeEffects ??= []
        actor.activeEffects.push({
            kind: "reckless-attack",
            label,
            sourceName: passive.sourceName || label,
            tags: ["advantage", "reckless-attack"]
        })
        actor.actionUses[label] = (actor.actionUses[label] ?? 0) + 1
        refreshAbilityGroups(actor)
        this.log(state, `[advantage] ${actor.name} uses ${label}`)
        return true
    }

    resolveSaveDamage(state, actor, target, action, roller, roundStats, rolledParts = null,center=null) {
        if(actor.nausea && action.tags.includes("spell"))action={...action,saveDC:action.saveDC-actor.nausea}
        const ctx = {sim:this,state,actor:target,action,roller,roundStats}
        const ability = action.saveAbility
        let cover = ability==="dex" ? coverBetween(state,center?{position:center}:actor,target) : 0
        if(cover && state.oathArchers)cover=exposeCover({...ctx,actor},target,cover)
        const saveBonus = getSaveBonus(target,ability) + (Number.isFinite(cover)?cover:0) + closeDefense(this,state,actor,target)
        const saveMode = getSaveRollMode(target, ability, state.options)
        const evasion = ability==="dex" && action.tags.includes("saveHalf") &&
            (target.srd?.evasion || target.srd?.origins && raiseShield(ctx,target))
        if(action.srd?.stream && state.options.useAdvantage && originRule(actor,"fire-stream"))saveMode.disadvantage=true
        srdEvent(ctx,"saveMode",{ability,mode:saveMode,action,caster:actor})
        const d20 = saveMode.autoFail ? 0 : roller.d20(saveMode)
        const activeBonus = saveMode.autoFail ? {total:0,label:""} : this.rollActiveSaveBonus(state, target, ability, roller)
        if(state.banners && !saveMode.autoFail && scare(action))activeBonus.total-=intimidateBonus(ctx,actor,false)
        if(actor.bloodGift && !saveMode.autoFail)activeBonus.total-=giftSave({...ctx,actor},target,ability,d20+saveBonus+activeBonus.total-action.saveDC)
        const saveRoll = d20 + saveBonus + activeBonus.total
        const measured=actor.srd?.origins?.rules["element-master"]?{total:saveRoll}:undefined
        const failed = (saveMode.autoFail || saveRoll < action.saveDC) &&
            !srdEvent(ctx,"saveFailed",{ability,action,dc:action.saveDC,mode:saveMode,roll:d20,bonus:saveBonus+activeBonus.total,result:measured})
        const multiplier = evasion ? (failed ? .5 : 0) : failed ? 1 : .5
        const damageResult = failed || action.tags.includes("saveHalf")
            ? this.finalizeRolledTypedDamage(state, target,
                spellParts(actor,target,action,rolledParts ?? this.rollDamageParts(roller,action,action,{actor}),roller),{multiplier,action,actor})
            : { total: 0, adjustedParts: [] }
        const riderResult = damageResult.total > 0
            ? this.rollOnHitRiderDamage(state, actor, target, action, roller)
            : { total: 0 }
        const damage = combinedTotal(state,target,action,damageResult,riderResult)
        this.log(state, `[save] ${target.name} vs ${action.name}: ${action.saveAbility} d20 ${d20} + ${saveBonus}${activeBonus.label} = ${saveRoll} vs DC ${action.saveDC} => ${failed ? "fail" : "success"}${damage > 0 ? `; x${multiplier}; damage ${describeAdjustedDamage(damageResult.adjustedParts)} = ${damage}` : ""}`)
        const conditionApplied = failed || action.conditionPayload?.onSave ? this.applyCondition(state, actor, target, action) : false
        if(action.srd?.bomb)areaEffect({...ctx,actor,event:srdEvent},target,failed,center)

        if (damage<=0 && target.srd?.split) splitOoze(ctx,target,damageResult.adjustedParts)
        if (damage<=0 && target.srd?.monster?.absorb)
            absorbHit(ctx,target,action,0,damageResult.adjustedParts)
        if (damage<=0 && target.srdFeyCharm) srdEvent({...ctx,actor},"hostile",{target,action})
        if (damage <= 0 && conditionApplied) {
            this.log(state, `${target.name} suffers ${action.conditionPayload.id} from ${action.name}`)
            return
        }

        if (damage <= 0) {
            this.log(state, `${target.name} избегает эффекта ${action.name}`)
            return
        }

        this.applyDamage(state, actor, target, action, damage, roundStats,
            { adjusted: true, roller, parts:combineAdjustedParts(damageResult,riderResult),
                saveMargin:failed && measured && !saveMode.autoFail?action.saveDC-measured.total:0 })
    }

    rollTypedDamage(state, roller, source, fallback, target, { critical = false, multiplier = 1 } = {}) {
        return this.finalizeRolledTypedDamage(state, target, this.rollDamageParts(roller, source, fallback, { critical }), { multiplier,action:fallback }).total
    }

    rollDamageParts(roller, source, fallback, { actor, critical = false, firstPart = null, maximize = null, enchanted = false } = {}) {
        const conditionOnly = Boolean(source?.conditionPayload || fallback?.conditionPayload || fallback?.srd?.gripStrike)
        const parts = normalizeDamageParts(source?.damageParts, {
            formula: source?.damageFormula || fallback?.damageFormula || (conditionOnly ? "" : "1d6"),
            type: source?.damageType ?? fallback?.damageType ?? ""
        })

        const magical = enchanted || !source?.suppressedWeapon && (magicalAttack(fallback) || magicalAttack(source))
        const material = attackMaterial(source) || attackMaterial(fallback)
        const spell=actor?.srd?.origins && fallback?.tags?.includes("spell")
        const floor=actor?.srd?.origins && !spell?weaponMinimum(actor,fallback):0
        const rolled=parts.map((part,index) => ({
            type: part.type,
            formula: part.formula,
            magical:part.magical ?? magical, ...(part.material || material ? {material:part.material || material} : {}),
            amount: Math.floor(!index && firstPart ? firstPart(part.formula, critical) : maximize?maximize(part.formula): !index && !floor && fallback?.tags?.includes("rerollWeaponDice") ?
                equipmentDamageRoll(roller,part.formula,critical) : roller.roll(part.formula, { critical,
                    minimum:spell?elementFloor(actor,part.type):!index?floor:0 }))
        }))
        return actor?.srd?.origins?damageRules(actor,rolled,spell):rolled
    }

    finalizeRolledTypedDamage(state, target, rolledParts, { multiplier = 1, reduction = 0,ward=false,action,actor } = {}) {
        const round=multiplier!==1 && actor?.srd?.origins?.rules["round-up"] && actor.team!==target.team?Math.ceil:Math.floor
        const fractions=multiplier!==1 && rolledParts?.length>1 ? new Map() : null
        const scaledParts = (rolledParts ?? []).map(part => {
            const rolled=toNumber(part.amount,0)
            const absorbed=Math.min(reduction,rolled)
            reduction-=absorbed
            const raw=(rolled-absorbed)*multiplier
            if (!fractions) return {...part,amount:round(raw)}
            const type=part.type?.toLowerCase()
            const combined=raw+(fractions.get(type) || 0)
            const amount=round(combined)
            fractions.set(type,combined-amount)
            return {...part,amount}
        })
        if(target.inventedWeakness?.size)falseWeakness(target,scaledParts)
        if(target.fireWeakness || target.shocked){
            weakness(target,scaledParts)
        }
        if (state.options.useResistances!==false) this.tryAbsorbElements(state,target,scaledParts)
        return applyDamageTraits(scaledParts,target,state.options.useResistances!==false,ward,action)
    }

    logDamageRoll(state, actor, action, rolledParts, targets = [], { critical = false } = {}) {
        this.log(state, `[damage-roll] ${actor.name} ${action.name}: ${describeRolledDamage(rolledParts)}${critical ? " (crit)" : ""}${targets.length ? `; targets ${targets.map(target => target.name).join(", ")}` : ""}`)
    }

    tryShieldReaction(state,target,attackTotal,roller,roundStats,cover=0,ctx,part,extra) {
        if (!canReact(target) || attackTotal < getArmorClass(target,cover) || attackTotal >= getArmorClass(target,cover,5)) return false
        if (ctx && state.options.useResistances && target.immunities?.length && harmlessWeaponHit(ctx,target,part,extra)) return false
        const reaction=spendReaction({sim:this,state,actor:target,roller,roundStats},target,"shield")
        if (!reaction) return false
        const {action,slot}=reaction
        if (roller && action.tags?.includes("spell") && srdEvent({sim:this,state,actor:target,action,roller,roundStats},"counter",{action,slot})) return false
        grantShield(target,action)
        this.log(state, `${target.name} использует ${action.name} (+${action.reaction?.acBonus ?? 5} AC)`)
        return true
    }

    trySilveryBarbs(state, attacker, target, roller) {
        const defenders = this.aliveTeam(state, target.team).filter(c=>!state.world || legal(state,c,attacker) && this.distance(state,c,attacker)<=60)
        const userAction = this.findReactionAction(defenders, "silvery-barbs")
        if (!userAction) return { used: false, reroll: 20 }

        this.consumeReaction(userAction.actor, userAction.action)
        const reroll = roller.d20()
        this.log(state, `${userAction.actor.name} использует ${userAction.action.name}: ${attacker.name} перебрасывает крит (${reroll})`)
        return { used: true, reroll }
    }

    tryAbsorbElements(state, target, rolledParts) {
        const reaction = this.findReactionAction([target], "absorb-elements")
        if (!reaction) return false
        const { action } = reaction

        const allowed = normalizeStrings(action.reaction?.damageTypes ?? ["acid", "cold", "fire", "lightning", "thunder"])
        const candidate = rolledParts
            .filter(part => part.amount > 0 && allowed.includes(part.type))
            .filter(part => !resistsDamage(target,part.type))
            .sort((left, right) => right.amount - left.amount)[0]
        if (!candidate) return false

        target.temporaryResistances = uniqueStrings([...(target.temporaryResistances ?? []), candidate.type])
        const slot=this.consumeReaction(target, action) || action.spellLevel || 1
        target.resistanceOrigin={type:candidate.type,...magicFlags(action)}
        target.srdAbsorbNext={formula:slot+"d6",...target.resistanceOrigin}
        this.log(state, `${target.name} использует ${action.name}: сопротивление ${candidate.type}`)
        return true
    }

    findReactionAction(actors, kind) {
        for (const actor of actors) {
            if (!canReact(actor) || !this.canAct(actor)) continue
            const action = actor.actions
                .filter(entry => entry.actionSlot === "reaction" && entry.reaction?.kind === kind)
                .filter(entry => this.isActionAvailable(entry, { ...this.options, useRecharge: this.options.useRecharge }, actor))
                .sort((left, right) => (left.spellLevel || 0) - (right.spellLevel || 0))[0]
            if (action) return { actor, action }
        }

        return null
    }

    consumeReaction(actor, action) {
        if (takeReaction(actor)) return this.consumeAction(actor, action)
    }

    applyDamage(state, actor, target, action, damage, roundStats,
        {adjusted=false,pure=false,roller=null,critical=false,saveMargin=0,parts=null,mitigated=false,aim=null,physicalHit=false,immune=false,rideCredit}={}) {
        if(state.rideArea && !rideCredit && target.rideHealth &&
            deferArea({state,actor},target,action,credit=>this.applyDamage(state,actor,target,action,damage,roundStats,
                {adjusted,pure,roller,critical,saveMargin,parts,mitigated,aim,physicalHit,immune,rideCredit:credit})))return
        if(!adjusted && !pure && damage>0){
            if(target.inventedWeakness)for(const rule of target.inventedWeakness.values())
                if(action.damageType===rule.type)damage+=rule.value
            if(target.fireWeakness && action.damageType==="fire")damage+=target.fireWeakness.bonus
            if(target.shocked && action.damageType==="lightning")damage+=target.shocked.value
        }
        if(!pure && !parts && damage>1 && (target.speechWards || target.srd?.origins?.rules.absorb))
            damage=absorbOne(target,action.damageType,action,damage)
        let adjustedDamage = !adjusted && state.options.useResistances
            ? adjustDamageForTraits(damage, action.damageType, target, magicalAttack(action), attackMaterial(action),false,action)
            : damage
        if (target.dead || target.srdBanished || actor!==target && (target.srdGlobe || actor.srdGlobe)) return
        const environmental=action.environmental===true
        // Capture allegiance before damage can end a control effect. Ignore friendly fire and terrain.
        const attackingTeam=state.options.showDebugRun && !environmental &&
            (actor.team==="party" && target.team==="enemy" || actor.team==="enemy" && target.team==="party") && actor.team
        if (actor.hidden && !environmental && target!==actor) this.reveal(state,actor)
        if (!environmental && actor.srdTimeStop && !actor.srdTimeStop.sculpted && target!==actor) releaseTime(state)
        if (!environmental && !target.engaged) this.involveTarget(state,actor,target,"попадание")
        const ctx = {sim:this,state,actor,roller,roundStats,environmental}
        if(!pure && state.waterWalls?.size && !environmental)adjustedDamage=waterDamage(ctx,target,action,adjustedDamage,parts)
        if (!pure && target.srd?.monster?.absorb) absorbHit(ctx,target,action,adjusted?0:damage,parts)
        const fury=!pure && adjustedDamage>0 && actor.srd?.origins?.rules["fury-small"] ?
            furyBonus(state,actor,target,action,parts?.find(p=>p.amount>0),true):0
        if(fury)this.log(state,actor.name+" — Ярость мелкого +"+fury)
        const reveal=!pure && adjustedDamage>0 && actor.srdEffects?.length && actor.srd?.origins?.rules.revelation ?
            revealedDamage(ctx,target,action):0
        const demon=!pure && adjustedDamage>0 && actor.originGrowth?demonicDamage(ctx,target):0
        const hit = { target, action, damage: adjustedDamage+fury+reveal+demon, critical, formDamage: 0, mitigated, parts }
        let remainder = pure?adjustedDamage:Math.max(0, srdEvent(ctx, "beforeDamage", hit) ?? adjustedDamage)
        if(!pure && target.riding && remainder>0)remainder=shieldPassenger(ctx,target,remainder)
        parts=hit.parts
        // Only overflow hits the restored body. The concentration check uses the whole hit.
        const applied = remainder + hit.formDamage
        if (aim) aim.primaryDamage=Math.min(applied,parts?.[0]?.adjusted || 0)
        if (parts?.at(-1)?.lifeSteal) {
            const credited=parts.at(-1).adjusted-Math.max(0,adjustedDamage-(hit.sent??0)-applied)
            offerTemporaryHP(actor,credited)
        }
        ctx.concentrationDamage=applied
        const hpBeforeDamage = target.currentHP
        const wasAtZero = hpBeforeDamage <= 0 && !target.dead
        const tempBeforeDamage = availableTempHP(target)
        const tempAbsorbed = Math.min(tempBeforeDamage, remainder)
        if (tempAbsorbed) target.tempHP-=tempAbsorbed
        const loss = Math.max(0, remainder - tempAbsorbed)
        const shared=rideCredit?previousLoss(rideCredit,loss):0
        const hpDamage=loss-shared

        target.currentHP = Math.max(0, target.currentHP - hpDamage)
        if(hpDamage>0 && !environmental && actor.srd?.origins)lethal(actor,action,target)
        if (!target.currentHP && hpBeforeDamage>0 && hpDamage<hpBeforeDamage+target.maxHP)
            this.tryRelentlessEndurance(state,target,roller,roundStats,ctx)
        if(target.summonBond && !target.currentHP && hpBeforeDamage>0 && hpDamage<hpBeforeDamage+target.maxHP &&
            !ctx.suffocation && !action.srd?.drain && !action.srd?.clayDC)returnSummon(ctx,target)
        if (applied>0 && target.srd?.monster && (target.srd.monster.troll || target.srd.monster.undeadFortitude || target.srd.monster.relentless))
            monsterDamage({...ctx,event:srdEvent,roller:roller ?? new DiceRoller(state.rng)},hit,applied,hpBeforeDamage)
        if (action.wounding && hpBeforeDamage>0) {
            const primary=parts[0].adjusted-tempAbsorbed-hit.formDamage
            if (target.currentHP>0) woundLoss(target,primary,hpBeforeDamage)
            else ctx.woundPrimary=primary
        }
        // A fallen hero can still burn until rescued. Keep resolving those
        // hits, but do not award the attacker damage against already empty HP.
        const counted=wasAtZero && !state.options.useDeathSaves && !target.srdRegenerating &&
            !action.srd?.drain && !action.srd?.clayDC && originalTeam(target)==="party"
            ? tempAbsorbed+hit.formDamage : applied-shared
        target.damageTaken += counted
        if (!environmental) {
            actor.damageDealt += counted
            if (counted>0) actor.dealtDamageThisRound = true
            const credited=actor.srdGiant ? actor.team : originalTeam(actor)
            roundStats[credited === "party" ? "partyDamage" : "enemyDamage"] += counted
        }
        if (applied>0 && knows(target,"rage")) target.srdRageActivity=true

        this.log(state, `${environmental?action.name:actor.name} наносит ${target.name} ${applied} урона (${action.name}); ${formatHpState(target)}`)

        if (tempAbsorbed > 0) this.log(state, `[temp-hp] ${target.name}: ${tempAbsorbed} absorbed; temp HP ${tempBeforeDamage} -> ${target.tempHP}`)

        const impact={targetId:target.id,amount:applied,critical}
        if (counted!==applied) impact.countedDamage=counted
        if (immune && !applied) impact.immune=true
        if (attackingTeam) impact.attackingTeam=attackingTeam
        this.emit(state,"damage",environmental?null:actor,impact)
        if (state.reserves?.size && (applied>0 || physicalHit) && !environmental && actor.team!==target.team &&
            target.team==="enemy" && !target.srdIsolated)
            witnessImpact(this,state,target,applied>0,physicalHit)
        if (target.currentHP<=0 && hpDamage>0) target.srdFatalWound=true
        const drained=applied>0 && (action.srd?.drain || action.srd?.clayDC) &&
            drainLife({...ctx,event:srdEvent},target,action,parts,applied)
        if (applied>0 && target.srd?.monster?.fireAversion) scareWithFire(ctx,target,action,parts)
        if (applied > 0) srdEvent(ctx,"afterDamage",{target,action,damage:applied,critical,parts,saveMargin})
        else if (action.type==="attack") srdEvent(ctx,"hitWithoutDamage",{target,action})
        else if (target.srdFeyCharm) srdEvent(ctx,"hostile",{target,action})
        if (applied>0 && target.srd?.berserkerAxe && target.currentHP>0)
            axeDamage({...ctx,event:srdEvent,roller:roller ?? new DiceRoller(state.rng)},target)
        if (applied > 0) this.tryRageOnDamageReaction(state, target)
        if (applied > 0 && fighting(target)) this.rollConcentration(state, target, applied, roller,environmental?null:actor,action?.disruptWeave)

        if (target.dead) return
        const massive=drained || state.options.useDeathSaves && hpDamage>=hpBeforeDamage+target.maxHP
        if (wasAtZero && !target.srdRegenerating && !massive && remainder > 0 && state.options.useDeathSaves && originalTeam(target) === "party") {
            target.lifeState = "unstable"
            const previous=target.deathFailures
            target.deathFailures = Math.min(3, previous + (critical ? 2 : 1))
            if (state.options.showDebugRun) this.emit(state,"deathFailure",target,{
                added:target.deathFailures-previous,failures:target.deathFailures,critical
            })
            if (target.deathFailures >= 3) {
                if(target.awakeAtZero)leaveDying(ctx,target,true)
                target.dead = true
                target.lifeState = "dead"
                target.deathRound = state.round
                clearTransientConditionsOnDeath(target)
                if (!environmental) actor.kills += 1
                srdEvent({...ctx,actor:target},"drop")
                this.emit(state,"death",target,{sourceId:environmental?null:actor.id})
            }
            this.log(state, `[death-failure] ${target.name}: damage at 0 HP; failures ${target.deathFailures}/3${target.dead ? "; dead" : ""}`)
            return
        }

        if (target.currentHP<=0) this.resolveDrop(ctx,target,hpDamage,hpBeforeDamage,massive,action)
        else if (target.srd?.split) splitOoze(ctx,target,parts,damage,action.damageType)
    }

    tryRelentlessEndurance(state,target,roller,roundStats,ctx) {
        if(target.srd?.origins?.rules["nine-lives"] &&
            ninthLife({sim:this,state,roller,roundStats,event:srdEvent},target))return true
        if(target.srd?.origins && endure(state,target)){
            if(ctx && target.srd.origins.rules["orc-fury"])orcReprisal(ctx,target)
            this.log(state,target.name+" — стойкость, осталось хитов "+target.currentHP)
            return true
        }
        if (!knows(target,"relentless-endurance") || !usePool(target,target.srd.poolKeys?.["relentless-endurance"])) return false
        target.currentHP=1
        this.log(state,target.name+" — Непоколебимая стойкость, остался 1 хит")
        return true
    }

    reduceToZero(ctx,target) {
        if (target.dead || target.currentHP<=0) return
        if (!ctx.suffocation && this.tryRelentlessEndurance(ctx.state,target,ctx.roller,ctx.roundStats,ctx)) return
        const before=target.currentHP
        target.currentHP=0
        this.log(ctx.state,ctx.actor.name+" — "+ctx.action.name+" → "+target.name+", 0 хитов")
        this.resolveDrop(ctx,target,0,before)
    }

    resolveDrop(ctx,target,hpDamage,hpBeforeDamage,massive=false,action=null) {
        const {actor,state,roundStats,roller}=ctx
        const team=originalTeam(target)
        const wasAtZero=hpBeforeDamage<=0
        const knockout=action?.nonlethal && !massive && !wasAtZero && !target.summonedById && !target.srdFamiliarOf && !target.srdBoundUndeadOf
        const awake=!knockout && canStayAwake(ctx,target,massive,team)
        if (!target.dead && !awake) {
            target.conditions = [
                ...target.conditions.filter(condition => condition.id !== "unconscious"),
                { id: "unconscious", level: 1, sourceCombatantId: "", sourceActionId: "", remainingRounds: 0, endSave: null, supported: true }
            ]
        }

        const survived=!massive && !ctx.suffocation && !wasAtZero && target.currentHP<=0 &&
            this.tryRelentlessRage(state,target,hpDamage,hpBeforeDamage,roller)
        if (ctx.woundPrimary>0) woundLoss(target,ctx.woundPrimary,hpBeforeDamage)
        if (survived) {
            if (ctx.concentrationDamage>0) this.rollConcentration(state,target,ctx.concentrationDamage,roller,ctx.environmental?null:actor)
            return
        }

        if (target.currentHP <= 0 && !wasAtZero && !target.dead) {
            if(target.riding || target.passenger)leaveRide(ctx,target)
            if(state.flanks && !awake)flankBoundary({...ctx,actor:target},"inactive")
            if(actor.srd?.origins && !ctx.environmental)earnedStrike({...ctx,action:action??ctx.action})
            if (!target.fellToZero) target.firstDropRound = state.round
            target.fellToZero = true
            if (!awake){
                if (state.srdCountercharms?.size) interruptCountercharm(state,target)
                if (target.concentration) this.endConcentration(state, target, { reason: "incapacitated" })
                removeActiveEffectsOnIncapacitated(target)
                if (target.srdRaging || target.srdFrenzy || target.srdRageControl) this.leaveRage(state,target)
            }
            target.lifeState = team === "enemy" || target.summonedById || target.srdFamiliarOf || target.srdBoundUndeadOf ? "dead" : "unstable"
            if (team === "party") target.currentHP = 0
            if (team === "party" && !target.summonedById && !target.srdFamiliarOf && !target.srdBoundUndeadOf && !state.firstPartyDropRound) {
                state.firstPartyDropRound = state.round
                roundStats.firstPartyDrop = true
            }
        }

        if(awake && target.lifeState==="unstable" && target.currentHP<=0){
            stayAwake(ctx,target)
            if(!wasAtZero && ctx.concentrationDamage>0 && target.concentration)
                this.rollConcentration(state,target,ctx.concentrationDamage,roller,ctx.environmental?null:actor)
            return
        }
        if(knockout && target.currentHP<=0 && !target.dead){
            target.currentHP=target.deathSuccesses=target.deathFailures=0
            target.lifeState="stable"
        }else if (target.currentHP<=0 && !target.dead && target.srd?.monster?.troll) {
            target.lifeState="stable"
            target.srdRegenerating??={sourceId:ctx.environmental ? null : actor.id}
        } else if (target.currentHP<=0 && (massive || team==="enemy" || target.summonedById || target.srdFamiliarOf || target.srdBoundUndeadOf)) {
            if (target.summonSource==="animate-objects") ctx.excessDamage=Math.max(0,hpDamage-hpBeforeDamage)
            this.finishDeath(ctx,target,massive)
        } else if (!wasAtZero && target.lifeState==="unstable" && state.options.useDeathSaves &&
            action?.srd?.centipedes && !drowning(target)) {
            centipedeBite({...ctx,action},target)
        }
        if (target.currentHP<=0){
            if(!wasAtZero && actor.demonBlood!=null && actor!==target && !ctx.environmental)
                demonDrop({...ctx,event:srdEvent,action},target)
            srdEvent({...ctx,actor:target},"drop")
        }
    }

    finishDeath(ctx,target,massive=false,instant=false) {
        const {state,actor}=ctx
        if(target.awakeAtZero)leaveDying(ctx,target,true)
        target.dead=true
        target.lifeState="dead"
        if (state.srdCountercharms?.size) interruptCountercharm(state,target)
        target.deathRound=state.round
        clearTransientConditionsOnDeath(target)
        if (!ctx.environmental) actor.kills+=1
        if (massive) this.log(state,target.name+" — мгновенная смерть от урона")
        if (instant || massive || target.srd?.monster?.troll) this.emit(state,"death",target,{sourceId:ctx.environmental ? null : actor.id})
        if (target.srdFamiliarOf) {
            target.excluded=true
            target.engaged=false
            this.emit(state,"dismiss",target,{targetId:target.id,sourceId:target.srdFamiliarOf})
        }
        if(target.infusedServant) dismissSummon(ctx,target.infusedServant)
        if (target.summonedById || target.srdBoundUndeadOf) dismissSummon(ctx,target)
    }

    refreshMaximumHP(target) {
        syncExhaustionState(target)
    }

    enterRage(state,actor,fromSrd=false) {
        if (fromSrd) {
            actor.srdRaging=true
            if (actor.concentration) this.endConcentration(state,actor,{reason:"Ярость"})
        }
        if (knows(actor,"mindless-rage")) {
            const control=actor.srdEffects?.find(e=>e.team && e.key.startsWith("dominate-"))
            if (control) {
                actor.team=control.team
                actor.srdRageControl=control
            }
        }
        if (knows(actor,"frenzy") && !actor.srdFrenzy && getExhaustionLevel(actor)<3 &&
            skillWeapon({sim:this,state,actor},"frenzy")) {
            actor.srdFrenzy={turn:state.srdTurn ?? 0}
            this.log(state,actor.name+" — Бешенство")
        }
    }

    finishRageTurn(state,actor) {
        const maintained=actor.srdRageActivity
        actor.srdRageActivity=false
        if (!actor.srdRaging || maintained || knows(actor,"persistent-rage")) return
        removeActiveEffectsOnIncapacitated(actor)
        this.leaveRage(state,actor)
        this.log(state,actor.name+" — Ярость окончилась без атаки или полученного урона")
    }

    leaveRage(state,actor) {
        delete actor.srdRaging
        const control=actor.srdRageControl
        if (control && !control.removed && actor.srdEffects?.includes(control) && !suppressed(actor,"charmed")) actor.team=control.actor.team
        delete actor.srdRageControl
        if (!actor.srdFrenzy) return
        delete actor.srdFrenzy
        this.exhaust(state,actor,"frenzy","закончилось Бешенство")
    }

    exhaust(state,actor,id,label) {
        if (actor.conditionImmunities.includes("exhaustion")) return false
        const level=Math.min(6,getExhaustionLevel(actor)+1)
        actor.conditions=actor.conditions.filter(c=>c.id!=="exhaustion")
        actor.conditions.push({id:"exhaustion",level,sourceCombatantId:actor.id,sourceActionId:id,
            remainingRounds:0,durationRounds:0,supported:true})
        syncExhaustionState(actor)
        if (state) this.log(state,actor.name+" — "+label+", истощение "+level)
        return true
    }

    tryRageOnDamageReaction(state, target) {
        if (!target || target.dead || hasActiveEffect(target, "rage")) return false
        const reaction = this.findReactionAction([target], "rage-on-damage")
        if (!reaction) return false

        const { action } = reaction
        const effect = normalizeActiveEffect({
            ...(action.effect ?? {}),
            label: action.effect?.label || action.name,
            sourceName: action.sourceName || action.name
        })
        if (effect.kind !== "rage") return false

        target.activeEffects ??= []
        target.activeEffects = [
            ...target.activeEffects.filter(entry => entry.kind !== "rage"),
            effect
        ]
        this.enterRage(state,target)
        this.consumeReaction(target, action)
        refreshAbilityGroups(target)
        this.log(state, `[rage-reaction] ${target.name} uses ${action.name}`)
        return true
    }

    rangedPressure(state,actor,observers=state.combatants) {
        if (state.options.useAdvantage===false || actor.srd?.closeRanged || actor.hidden) return false
        return observers.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
            !t.srdIsolated && this.canAct(t) && isWithinFeet(actor,t,5) && canSee({state,sim:this},t,actor))
    }

    attackDecision(state,actor) {
        let pressure
        const decision={actor,state,sim:this,turnActor:state.turn?.actor,pressure:()=>pressure ??= this.rangedPressure(state,actor)}
        if (actor.srd?.warWands || state.srdAntimagic?.size) decision.aimState=state
        if (actor.srd?.monster?.sunlight && state.options.useAdvantage!==false) {
            let exposed
            decision.sunlight=()=>exposed ??= !!state.world?.sunlight?.(actor)
        }
        if(actor.expertMark)decision.mark=actor.activeEffects.find(e=>e.kind==="hunters-mark" && e.tags.includes("expertMark"))
        else if (actor.concentration?.mark) decision.mark=actor.activeEffects.find(e=>e.kind==="hunters-mark" &&
            e.concentrationId===actor.concentration.id)
        if (actor.srd?.monster?.packTactics && state.options.useAdvantage!==false) {
            const results=new Map()
            decision.pack=target=>{
                if (!results.has(target)) results.set(target,packAdvantage({sim:this,state,actor},target))
                return results.get(target)
            }
        }
        return decision
    }

    estimatedAttackChance(state,actor,target,action,ranged,pressure,decision,shield=0) {
        const part=state.srdAntimagic?.size ? fieldStrike(state,actor,action,action,target) : action
        const mode=getAttackRollMode(actor,target,action,part,state.options,null,state.turn?.actor,
            ranged && (pressure?.() ?? this.rangedPressure(state,actor)),undefined,state,this,decision)
        if (actor.srd?.monster?.packTactics && state.options.useAdvantage!==false &&
            packAdvantage({sim:this,state,actor},target)) mode.advantage=true
        const wand=actor.srd?.warWands && spellAim(state,actor,action,action,ranged)
        const cover=effectiveCover(actor,action,action,attackCover(coverBetween(state,actor,target),wand))+
            (ranged ? rangedArmor(state,target) : 0)+closeDefense(this,state,actor,target)
        if (!Number.isFinite(cover)) return 0
        const required=getArmorClass(target,cover)+shield-toNumber(part.attackBonus,0)-(wand?.bonus ?? 0)
        return bonusChance(required,mode,true,actor.activeEffects?.length && activeBonusFormulas(actor,"attackBonusFormula"))
    }

    saveRollMode(target,ability,state,options={}) {
        const mode=getSaveRollMode(target,ability,state?.options)
        if (state?.options?.useAdvantage!==false) {
            const traits=target.srd?.monster
            mode.advantage ||= !!options.advantage || wardSave(target,options.action) ||
                !!((target.gourmet || target.srd?.origins) && saveAdvantage(target,ability,options.action,options.repeatCondition)) ||
                !!(traits?.magicResistance && magicalCondition(options.action)) ||
                !!(traits?.duergarResilience && duergarSave(options.action)) ||
                !!(traits?.sureFooted && (ability==="str" || ability==="dex") &&
                    (options.knockProne || options.action?.conditionPayload?.id==="prone"))
            mode.disadvantage ||= !!options.disadvantage || !!target.stoneSave
        }
        return mode
    }
    endConditionSave(state,actor,condition,roller) {
        const {ability,dc}=condition.endSave
        const mode=getSaveRollMode(actor,ability,state?.options)
        const ctx={sim:this,state,actor,roller}
        if (mode.autoFail) return !!state && srdEvent(ctx,"saveFailed",{ability,dc,mode})
        if (state) {
            const caster=state.combatants?.find(c=>c.id===condition.sourceCombatantId)
            const action=caster?.actions?.find(a=>a.id===condition.sourceActionId) ?? {conditionPayload:condition}
            srdEvent(ctx,"saveMode",{mode,ability,action,caster,repeatCondition:condition.id})
        }
        const roll=roller.d20(mode)
        const bonus=getSaveBonus(actor,ability)
            +(state ? this.rollActiveSaveBonus(state,actor,ability,roller).total : 0)
        const remove=roll+bonus>=dc || !!state && srdEvent(ctx,"saveFailed",{ability,mode,roll,bonus,dc})
        this.log(state,`[condition-save] ${actor.name} ${condition.id}: ${roll} + ${bonus} vs DC ${dc} => ${remove ? "removed" : "remains"}`)
        return remove
    }
    rollConcentration(state, target, damage, roller,source=null,disrupt=false) {
        if (!roller || !target?.concentration?.id || target.dead) return false
        const dc = Math.max(10, Math.floor(damage / 2))
        const saveAbility = "con"
        const baseBonus = getSaveBonus(target,saveAbility)
        const mode = getSaveRollMode(target, saveAbility, state.options)
        if(source?.srd?.origins || target.srd?.origins || target.srdEffects?.length)
            concentrationMode({state,sim:this,roller,disrupt},target,source,mode)
        srdEvent({sim:this,state,actor:target,roller},"saveMode",{ability:saveAbility,mode})
        const d20 = roller.d20(mode)
        const activeBonus = this.rollActiveSaveBonus(state, target, saveAbility, roller)
        const total = d20 + baseBonus + activeBonus.total
        const success = !mode.autoFail && (total >= dc || srdEvent({sim:this,state,actor:target,roller},"saveFailed",
            {ability:saveAbility,dc,mode,roll:d20,bonus:baseBonus+activeBonus.total}) ||
            deviceReaction({sim:this,state},target,"mind"))
        this.log(state, `[concentration] ${target.name}: con d20 ${d20} + ${baseBonus}${activeBonus.label} = ${total} vs DC ${dc} => ${success ? "success" : "fail"}`)
        if (!success) this.endConcentration(state, target, { reason: "failed save" })
        return success
    }

    rollActiveAttackBonus(state, actor, roller) {
        const bonus=rollActiveFormulaBonus(activeBonusFormulas(actor,"attackBonusFormula"),roller)
        if (state?.srdLeaders?.size) leadership({sim:this,state,actor,roller},bonus)
        return bonus
    }

    rollActiveSaveBonus(state, actor, ability, roller) {
        const activeBonus=rollActiveFormulaBonus(activeBonusFormulas(actor,"saveBonusFormula",ability),roller)
        if (state?.srdLeaders?.size) leadership({sim:this,state,actor,roller},activeBonus)
        if(actor.activeGem?.gem==="diamond" && actor.activeGem.ability===ability){
            activeBonus.total+=actor.proficiencyBonus
            activeBonus.label+=" + "+actor.proficiencyBonus+" [Алмаз]"
        }
        if(state?.banners && ability==="dex" && bannerBurden(state,actor)){
            activeBonus.total-=2
            activeBonus.label+=" - 2 [Знамя]"
        }
        const auraBonus = this.rollPassiveSaveAuraBonus(state, actor, ability, roller)
        return {
            total: activeBonus.total + auraBonus.total + (srdEvent({...state.turn,sim:this,state,actor,roller},"save",{ability})||0),
            label: `${activeBonus.label}${auraBonus.label}`
        }
    }

    rollPassiveSaveAuraBonus(state, actor, ability, roller) {
        const bonuses = []
        for (const provider of state?.combatants ?? []) {
            if (provider.team !== actor.team) continue
            if (provider.dead || provider.currentHP<=0 || provider.srdBanished || provider.srdIsolated || provider.engaged===false) continue
            for (const effect of provider.passiveEffects ?? []) {
                if (!effect?.saveBonusFormula || effect.saveAbilities?.length && !effect.saveAbilities.includes(ability)) continue
                if (hasCondition(provider,"unconscious") || !srdCanTarget(provider,actor,{})) continue
                if (!isCombatantInEffectArea(provider, actor, effect)) continue
                bonuses.push({
                    kind: effect.kind,
                    formula: effect.saveBonusFormula,
                    source: effect.label || effect.name || effect.kind,
                    amount: Math.floor(roller.roll(effect.saveBonusFormula))
                })
            }
        }

        const auraOfProtection = bonuses
            .filter(entry => entry.kind === "aura-of-protection")
            .sort((left, right) => right.amount - left.amount)[0]
        const selected = [
            ...bonuses.filter(entry => entry.kind !== "aura-of-protection"),
            auraOfProtection
        ].filter(Boolean)

        return {
            total: sum(selected.map(entry => entry.amount)),
            label: selected.length
                ? ` + ${selected.map(entry => `${entry.amount} [${entry.formula}]`).join(" + ")}`
                : ""
        }
    }

    endActiveEffects(combatant, remove) {
        const remaining=[]
        for (const effect of combatant.activeEffects) {
            if (!remove(effect)) remaining.push(effect)
            else if (effect.skipTurnOnEnd && combatant.currentHP>0 && !combatant.dead) {
                remaining.push(normalizeActiveEffect({
                    kind:"skip-turn", label:(effect.label || effect.sourceName || "Haste")+" ended",
                    remainingRounds:1, durationRounds:1
                }))
            }
        }
        combatant.activeEffects=remaining
        refreshAbilityGroups(combatant)
    }

    dispelActiveEffect(state,target,effect) {
        const id=effect.concentrationId
        this.endActiveEffects(target,e=>e===effect)
        if (!id || state.combatants.some(c=>c.activeEffects?.some(e=>e.concentrationId===id))) return
        const owner=state.combatants.find(c=>c.concentration?.id===id)
        if (owner) this.endConcentration(state,owner,{reason:"dispel"})
    }

    endConcentration(state, caster, { reason = "" } = {}) {
        const concentration=caster?.concentration
        const concentrationId = concentration?.id
        if (!concentrationId) return false
        if(concentration.hex)releaseHex(this,state,caster)
        if (concentration.mark) clearMark(state,caster)
        srdEvent({...state.turn,sim:this,state,actor:caster,
            roller:state.turn?.roller ?? state.roller ?? new DiceRoller(state.rng)},"concentrationEnd",{reason,concentrationId})
        let removed = !caster.concentration

        for (const combatant of state.combatants) {
            if (!combatant.activeEffects?.some(effect=>effect.concentrationId===concentrationId)) continue
            this.endActiveEffects(combatant,e=>e.concentrationId===concentrationId)
            removed=true
        }

        if (removed) this.log(state, `[concentration] ${caster.name} loses ${concentration.actionName || concentration.label || "concentration"}${reason ? ` (${reason})` : ""}`)
        endJoint(state,caster)
        return removed
    }

    tryRelentlessRage(state, target, appliedDamage, hpBeforeDamage, roller) {
        const srd2014=knows(target,"relentless-rage")
        if (!roller || (!srd2014 && originalTeam(target) !== "party")) return false
        if (!hasActiveEffect(target, "rage")) return false
        const passive = normalizePassiveEffects(target.passiveEffects).find(effect => effect.kind === "relentless-rage" && !effectSuppressed(target,effect))
        if (!passive) return false
        if (appliedDamage >= hpBeforeDamage + target.maxHP) return false

        const dc = clampInteger(target.relentlessRageDC ?? passive.dc ?? 10, 10, 100, 10)
        const saveAbility = passive.saveAbility || "con"
        const mode=srd2014 ? getSaveRollMode(target,saveAbility,state.options) : {}
        const ctx={sim:this,state,actor:target,roller}
        if (srd2014) srdEvent(ctx,"saveMode",{ability:saveAbility,mode})
        const d20 = roller.d20(mode)
        const saveBonus = getSaveBonus(target,saveAbility)
            + (srd2014 ? this.rollActiveSaveBonus(state,target,saveAbility,roller).total : 0)
        const total = d20 + saveBonus
        const success = total >= dc || srd2014 && srdEvent(ctx,"saveFailed",{ability:saveAbility,mode,dc,roll:d20,bonus:saveBonus})
        const label = passive.name || passive.label || "Relentless Rage"
        target.relentlessRageDC = dc + 5
        target.actionUses[label] = (target.actionUses[label] ?? 0) + 1
        this.log(state, `[relentless-rage] ${target.name}: ${saveAbility} d20 ${d20} + ${saveBonus} = ${total} vs DC ${dc} => ${success ? "success" : "fail"}`)

        if (!success) return false

        const barbarianLevel = passive.barbarianLevel || target.level || 1
        target.currentHP = srd2014 ? 1 : Math.min(target.maxHP, Math.max(1, barbarianLevel * 2))
        activateCombatant(target)
        target.conditions = target.conditions.filter(condition => condition.id !== "unconscious")
        refreshAbilityGroups(target)
        return true
    }

    payProjectile(ctx,target) {
        const {state,actor,action}=ctx
        const shot=payShot(actor,action,recordResourceUse)
        if (!shot) return false
        if (state?.options.showDebugRun && actor.initialAmmo) {
            const stock=action.srd.ammunition[0]?.stock
            if (stock) this.emit(state,"shot",actor,{stock,name:action.name,targetId:target?.id})
        }
        const pool=action.srd.thrownPool
        if(pool && action.srd.boomerang && state?.turn?.actor===actor && shot.key===pool){
            const returns=actor.returningAxes??=new Map()
            returns.set(pool,(returns.get(pool)??0)+shot.cost)
        }else if (state && pool && (action.srd.projectileObject || !actor.pools[pool])) {
            const item=actor.srd?.heldObjects?.find(o=>o.sourceId===action.sourceId)
            if (item) ctx.landedProjectile=dropObject(ctx,actor,{...item,thrownPool:pool},target)
        }
        return shot
    }

    wallAttackRoll({actor,state,roller},action,impact,part) {
        const mode=getAttackRollMode(actor,impact,action,part,state.options,{seen:true,sees:true},
            state.turn?.actor,isRangedAttack(action,part) && this.rangedPressure(state,actor),undefined,state,this)
        const normal=normalRangeFeet(action)
        if (state.options.useAdvantage!==false && normal && impact.distance>normal+.001) mode.disadvantage=true
        if (knows(actor,"lucky")) mode.rerollOne=true
        if(actor.srd?.origins)beforeRoll(state,actor,mode,impact,action,part)
        return roller.d20(mode)
    }

    payWallAttack(actor,action,extra=false,state=null,landing,part=null) {
        const shot=action.srd?.ammunition ? this.payProjectile({sim:this,state,actor,action},landing) : true
        if (!shot) return false
        if (!extra) this.consumeAction(actor,action)
        if (!part) return true
        const paid=shotPart(action.srd ? monsterStrike(actor,action,part) : part,shot)
        return state?.srdAntimagic?.size ? fieldStrike(state,actor,action,paid,landing) : paid
    }

    spendTurnAction(actor) {
        return spendTurnAction(actor)
    }

    consumeAction(actor, action, {withinAttack=false,state}={}) {
        if (action[legendaryOrigin]) {
            const {card,spell}=action[legendaryOrigin]
            this.consumeAction(actor,card)
            actor.actionUses[spell.name]=(actor.actionUses[spell.name]??0)+1
            return this.payActionResources(actor,spell)
        }
        actor.endShadows?.()
        actor.actionUses[action.name] = (actor.actionUses[action.name] ?? 0) + 1
        if (action.actionSlot==="action" && action.tags?.includes("lightMain")) {
            actor.srdOffhandReady=action.sourceId
            actor.srdOffhandPair=(actor.pools["quantity:"+action.sourceId] ?? 2)>=2
        }
        if (action.actionSlot==="legendary") actor.legendaryActionsRemaining=Math.max(0,
            (actor.legendaryActionsRemaining ?? getLegendaryActionBudget(actor))-action.legendaryCost)
        if (action?.actionSlot === "bonus"){
            actor.bonusSpent=true
            if(actor.srd?.origins?.rules["bonus-limit"])markBonus(actor,action)
        }
        if (limitedActions(actor) && action?.actionSlot==="bonus") spendTurnAction(actor)
        if (!withinAttack && (action?.actionSlot || "action") === "action") {
            if (action.tags?.includes("useObject") && hasHasteAction(actor) &&
                !action.consumesSpellSlot && !action.tags.some(t=>["spell","magicItem","potion"].includes(t))) {
                actor.hasteSpent=true
            } else if (fastHands(actor,action)) {
                actor.bonusSpent=true
                if (limitedActions(actor)) spendTurnAction(actor)
            }
            else spendTurnAction(actor)
        }
        if(state?.weavers && action.consumesSpellSlot && action.tags?.includes("spell")){
            const level=findAvailableSpellSlotForAction(actor,action)
            if(level && weavePayment({state,sim:this,actor},level))return applyActionCosts(actor,action,level)
        }
        return this.payActionResources(actor,action)
    }

    spendSlot(actor,minimum) {
        const n=consumeSpellSlot(actor,minimum)
        if(n)recordResourceUse(actor,`Ячейка ${n} ур.`)
        return n
    }

    defenseSlot(actor,damage,modifier) {
        let level=0
        for(let n=1;n<=9;n++)if(actor.spellSlots?.[n]?.value>0){
            level=n
            if(n*3.5+modifier>=Math.min(damage,actor.currentHP) || n>=3)break
        }
        if(!level || !takeReaction(actor))return 0
        recordResourceUse(actor,`Ячейка ${level} ур.`)
        return spendSlotAt(actor,level)
    }

    payActionResources(actor,action) {
        return applyActionCosts(actor,action)
    }

    expireActiveEffects(combatant, state = null, roller = null) {
        if (Array.isArray(combatant.conditions)) {
            const retained = []
            for (const condition of combatant.conditions) {
                let remove = condition.endSave && roller && !effectSuppressed(combatant,condition) && this.endConditionSave(state,combatant,condition,roller)
                const next = condition.durationRounds > 0
                    ? { ...condition, remainingRounds: Math.max(0, condition.remainingRounds - 1) }
                    : condition
                if (next.durationRounds > 0 && next.remainingRounds <= 0) remove = true
                if (!remove) retained.push(next)
                else this.log(state, `[condition] ${combatant.name} loses ${condition.id}`)
            }
            combatant.conditions = retained
            syncExhaustionState(combatant)
        }
        if (!Array.isArray(combatant.activeEffects) || !combatant.activeEffects.length) return
        const decremented = combatant.activeEffects
            .map(effect => {
                if (!effect.remainingRounds || effect.kind==="skip-turn") return effect
                return { ...effect, remainingRounds: Math.max(0, effect.remainingRounds - 1) }
            })
        const expiredConcentrations = [...new Set(decremented
            .filter(effect => effect.durationRounds && effect.remainingRounds <= 0 && effect.concentrationId)
            .map(effect => effect.concentrationId))]

        combatant.activeEffects = decremented
        if (state && expiredConcentrations.length) {
            for (const concentrationId of expiredConcentrations) {
                const caster = state.combatants.find(entry => entry.concentration?.id === concentrationId || entry.id === decremented.find(effect => effect.concentrationId === concentrationId)?.concentrationOwnerId)
                if (caster?.concentration?.id === concentrationId) this.endConcentration(state, caster, { reason: "expired" })
            }
        }

        combatant.activeEffects = normalizeActiveEffects(combatant.activeEffects)
            .filter(effect => !effect.durationRounds || effect.remainingRounds > 0)
        if(state && combatant.expertMark && !combatant.activeEffects.some(e=>e.kind==="hunters-mark"))clearExpert(state,combatant)
        if ((combatant.srdRaging || combatant.srdFrenzy || combatant.srdRageControl) && !hasActiveEffect(combatant,"rage")) this.leaveRage(state,combatant)
        refreshAbilityGroups(combatant)
    }

    rollRecharges(combatant, roller, options, state = null) {
        if (!options.useRecharge) return
        const rolled=new Set()
        for (const action of combatant.actions) {
            if(action.rechargeKey && rolled.has(action.rechargeKey)) continue
            if (action.recharge > 0 && action.rechargeCharged === false) {
                const roll = roller.die(6)
                const ready = roll >= action.recharge
                this.log(state, `[recharge] ${combatant.name} ${action.name}: d6 ${roll} vs ${action.recharge} => ${ready ? "ready" : "not ready"}`)
                if (ready) action.rechargeCharged = true
                if (action.rechargeKey) {
                    rolled.add(action.rechargeKey)
                    for(const other of combatant.actions) if(other.rechargeKey===action.rechargeKey) other.rechargeCharged=ready
                }
            }
        }
    }

    rollDeathSave(state, combatant, roller) {
        if (combatant.lifeState !== "unstable" || combatant.dead) return
        const ctx={sim:this,state,actor:combatant,roller}
        const ability="death",mode=getSaveRollMode(combatant,ability,state.options)
        srdEvent(ctx,"saveMode",{ability,mode})
        let roll=roller.d20(mode)
        const bonus=toNumber(combatant.saveBonuses?.death,knows(combatant,"disciplined-survivor") ? combatant.proficiencyBonus : 0)
            + this.rollActiveSaveBonus(state,combatant,ability,roller).total
        const result={ability,mode,roll,bonus,dc:10}
        const passed=roll===20 || (roll!==1 && roll+bonus>=10) || srdEvent(ctx,"saveFailed",result)
        roll=result.reroll ?? roll
        if (roll===20 && canRegainHP(combatant)) {
            if(combatant.awakeAtZero)leaveDying(ctx,combatant)
            combatant.currentHP=1
            activateCombatant(combatant)
            combatant.conditions=combatant.conditions.filter(c=>c.id!=="unconscious")
            if (state.options.showDebugRun) this.emit(state,"deathSave",combatant,{roll,bonus,success:true,revived:true})
            this.log(state, `[death-save] ${combatant.name}: d20 20 => nat20, returns to 1 HP`)
            return
        }
        if (roll===1) combatant.deathFailures+=2
        else if (passed) combatant.deathSuccesses++
        else combatant.deathFailures++
        const stabilized=combatant.deathFailures<3 && combatant.deathSuccesses>=3 && !drowning(combatant)
        if (state.options.showDebugRun) this.emit(state,"deathSave",combatant,{
            roll,bonus,success:Boolean(passed),successes:Math.min(3,combatant.deathSuccesses),
            failures:Math.min(3,combatant.deathFailures),stabilized
        })
        if(combatant.awakeAtZero && (combatant.deathFailures>=3 || stabilized)){
            leaveDying(ctx,combatant,true)
            removeActiveEffectsOnIncapacitated(combatant)
            if(stabilized)srdEvent(ctx,"drop")
        }
        if (combatant.deathFailures>=3) {
            combatant.deathFailures=3
            combatant.dead=true
            combatant.lifeState="dead"
            combatant.deathRound=state.round
            clearTransientConditionsOnDeath(combatant)
            srdEvent(ctx,"drop")
            this.emit(state,"death",combatant)
        } else if (stabilized) {
            combatant.lifeState="stable"
            combatant.deathSuccesses=combatant.deathFailures=0
        }
        this.log(state, `[death-save] ${combatant.name}: d20 ${roll} + ${bonus} => ${passed ? "success" : "failure"}; successes ${combatant.deathSuccesses}/3; failures ${combatant.deathFailures}/3${combatant.lifeState === "stable" ? "; stable" : combatant.dead ? "; dead" : ""}`)
    }

    chooseTargets(state, actor, action, { ignoreRange = false, suppressReasoning = false, onPlacement, areaScore, areaLimit, areaBonus, targetDecision } = {}) {
        state.conditionDecisionReasons = new Map()
        const potential = action.isAoE
            ? state.combatants.filter(combatant => combatant.team === opposingTeam(actor.team) && !combatant.dead && (combatant.currentHP > 0 || ["unstable", "stable"].includes(combatant.lifeState)))
            : this.offensiveTargets(state,actor,action)
        const enemies = potential.filter(t=>t.engaged !== false && srdCanTarget(actor,t,action) && (ignoreRange ? located(state,actor,t,action) : legal(state,actor,t,action)))
        if (!enemies.length) return []

        if (action.type !== "srd" && isSleepAction(action) && !(action.isAoE && hasAreaTemplate(action))) {
            const sleepTargets = [...(ignoreRange ? enemies : enemies.filter(enemy => isWithinFeet(actor, enemy, getActionRangeFeet(action))))]
                .sort((left, right) => left.currentHP - right.currentHP)
                .filter(sleepEligible).slice(0, Math.min(action.targetCount || 20, enemies.length))
            if (!suppressReasoning) this.logTargetCandidateReasoning(state, actor, action, sleepTargets.map((candidate, index) => ({
                candidate,
                baseScore: candidate.currentHP,
                adjustedScore: candidate.currentHP,
                index
            })))
            return sleepTargets
        }

        const targetCount = Math.min(action.targetCount, enemies.length)

        const legalEnemies = enemies.filter(enemy => canTargetUnderConditions(actor, enemy))
        const inReach = ignoreRange ? legalEnemies : legalEnemies.filter(enemy => action.srd?.bloodiedDice ?
            overlaps(state,actor,enemy) : isWithinFeet(actor, enemy, getActionRangeFeet(action,actor)))
        if (actor.srdNemesis && inReach.includes(actor.srdNemesis)) return [actor.srdNemesis]
        if(actor.beastOrder && !action.isAoE && inReach.includes(actor.beastOrder.foe))return [actor.beastOrder.foe]
        const candidates=action.isAoE ? inReach : preferThreats(state,inReach)
        if (!candidates.length) return []

        if (action.isAoE && hasAreaTemplate(action) && actor?.position) {
            const areaMembers = state.combatants.filter(c => !c.dead && c.position && !c.srdIsolated && srdCanTarget(actor,c,action))
            const placement = isSourceAreaTemplate(action)
                ? chooseSourceAreaTemplatePlacement(actor, action, candidates, state, areaMembers)
                : chooseAreaTemplatePlacement(actor, action, candidates, state, areaMembers, areaScore, areaLimit, areaBonus)
            if (placement?.targets?.length) {
                onPlacement?.(placement)
                if(!suppressReasoning) this.logTemplatePlacement(state, actor, action, placement)
                return placement.targets.filter(target => canTargetUnderConditions(actor, target))
            }
            if(!ignoreRange) return []
        }

        if (usesPrimitiveTactics(state.options, actor) && targetCount === 1) {
            const finish=getTacticalIntelligence(state.options,actor)===1 && candidates.length>1 &&
                action.type==="attack" && basicFinisher(candidates,action,state,actor,this)
            const target = finish || choosePrimitiveTarget(candidates)
            this.logReasoning(state, `${actor.name} tactical target: ${target.name} (${finish?"добивание":"tank/basic priority"})`)
            return [target]
        }

        const decision=targetDecision ?? (action.type==="attack" && this.attackDecision(state,actor))
        const ranked = rankWeightedCandidates(candidates, target => scoreTargetChoice(action, state.round, target, state.options, actor, state,decision,this), {
            rng: getDecisionRng(state,actor),
            options: state.options,
            variance: getTargetVarianceFor(state.options, actor)
        })
        if (!suppressReasoning) {
            this.logTargetCandidateReasoning(state, actor, action, ranked)
            if (ranked.length>1) explainOpponent({sim:this,state,actor,decision},ranked[0].candidate,
                action.type==="save" ? action.saveAbility : null)
        }
        if (ranked.length>1 && targetCount===1 && action.type==="attack" && !action.isAoE) {
            const focus=frontTarget(this,state,actor,action,ranked)
            if (focus) {
                if (!suppressReasoning) this.logReasoning(state,actor.name+" → "+focus.target.name+" · "+focus.reason)
                return [focus.target]
            }
        }
        if (ranked[0]?.changed) {
            this.log(state, `[target-choice] ${actor.name} targets ${ranked[0].candidate.name}: base ${formatScore(ranked[0].baseScore)}, weighted ${formatScore(ranked[0].adjustedScore)} over ${ranked[0].bestBaseName}`)
        }
        const conditionReason = state.conditionDecisionReasons?.get(ranked[0]?.candidate?.id)
        if (conditionReason) this.logReasoning(state, `${actor.name} prioritizes ${ranked[0].candidate.name}: ${conditionReason}`)

        return ranked.map(entry => entry.candidate).slice(0, targetCount)
    }

    logTargetCandidateReasoning(state, actor, action, ranked = []) {
        if (!state?.options?.showDecisionReasons) return
        const rows = ranked
            .slice(0, 5)
            .map(entry => {
                const weighted = Math.abs(toNumber(entry.adjustedScore, 0) - toNumber(entry.baseScore, 0)) > 0.001
                    ? ` weighted ${formatScore(entry.adjustedScore)}`
                    : ""
                return `${entry.candidate.name} score ${formatScore(entry.baseScore)}${weighted}`
            })
        this.logReasoning(state, `${actor.name} target candidates for ${action?.name ?? "action"}: ${rows.length ? rows.join(" | ") : "none"}`)
    }

    logTemplatePlacement(state, actor, action, placement) {
        if (!state?.options?.showDebugRun) return
        const shape = getAreaShape(action)
        const size = getActionAreaSizeFeet(action)
        const origin = placement.origin ?? placement.center
        if (origin && !state.world) this.emit(state,"template",actor,{
            name:action.name,template:{shape,actionName:action.name,point:{...origin},sizeFeet:size,
                widthCells:placement.widthCells ?? (action.areaWidth || 5)/5,
                sizeCells:placement.sizeCells ?? size/5,angleRadians:placement.angleRadians ?? getConeAngleRadians(action),
                direction:placement.direction && {...placement.direction},
                ...(isSourceAreaTemplate(action) && {sourcePosition:{...actor.position},sourceSize:{...actor.size}})}
        })
        const originLabel = origin ? ` from (${formatCoord(origin.x)}, ${formatCoord(origin.y)})` : ""
        const centerLabel = placement.center && !placement.origin ? ` at (${formatCoord(placement.center.x)}, ${formatCoord(placement.center.y)})` : ""
        const friendlyTargets = placement.targets.filter(target => target.team === actor.team)
        const friendlyLabel = friendlyTargets.length ? `; friendly fire: ${friendlyTargets.map(target => target.name).join(", ")}` : ""
        this.log(state, `[template] ${actor.name} places ${action.name} (${shape} ${formatCoord(size)} ft)${originLabel}${centerLabel}; covering ${placement.targets.map(target => target.name).join(", ")}${friendlyLabel}`)
    }

    aliveTeam(state, team, getTeam=null) {
        return state.combatants.filter(combatant => combatant.engaged !== false && (getTeam ? getTeam(combatant) : combatant.team) === team && fighting(combatant) && !combatant.dead)
    }

    getWinner(state) {
        if (state.noContact) return "noContact"
        // A dropped spell can remove the last sight barrier after the noise of
        // an attack. Observe once per changed view before resolving victory.
        if (state.world && (state.visibilityDirty || state.observedRevision!==state.world.sightRevision)) {
            if (state.srdWhirlwinds?.size) checkWhirlwinds({sim:this,state})
            observe(this,state)
        }
        let partyAlive=false, enemiesAlive=false, partySurvivor=false, partyUnstable=false
        for (const c of state.combatants) {
            if (c.dead || c.srdFamiliarOf) continue
            const team=originalTeam(c)
            const active=c.engaged!==false && (fighting(c) || c.srdRegenerating) && !(c.packLeader && tamedBy(c))
            if (team==="party" && (!c.summonedById || c.summonSource==="ooze-split") && !c.srdBoundUndeadOf) {
                if (active) partyAlive=true
                if (!c.srdBanished) {
                    partySurvivor=true
                    if (c.lifeState==="unstable") partyUnstable=true
                }
            } else if (team==="enemy" && active) enemiesAlive=true
            if (partyAlive && enemiesAlive) return null
        }

        if (!enemiesAlive && (partyAlive || partySurvivor)) return "party"
        if (!partyAlive && enemiesAlive && state.options.useDeathSaves && partyUnstable) return null
        if (!partyAlive && enemiesAlive) return "enemy"
        if (!partyAlive && !enemiesAlive) return "timeout"
        return null
    }

    getWinnerReason(state, winner = this.getWinner(state)) {
        if (winner === "noContact") return "noContact"
        // An explicit terminal result is different from falling out of the
        // round loop without a winner, including on the very last turn.
        if (winner === "timeout") return "bothSidesOut"
        if (winner === "party") return "enemiesEliminated"
        if (winner === "enemy") {
            const party = state.combatants.filter(combatant => originalTeam(combatant) === "party" && !combatant.summonedById && !combatant.srdFamiliarOf && !combatant.srdBoundUndeadOf)
            return party.length > 0 && party.every(combatant => combatant.dead || combatant.lifeState === "dead")
                ? "partyEliminated"
                : "partyIncapacitated"
        }
        return "timeout"
    }

    log(state, text) {
        if (state?.options?.showDebugRun) state.log.push(`Раунд ${state.round}: ${text}`)
    }

    logReasoning(state, text) {
        if (state?.options?.showDebugRun && state?.options?.showDecisionReasons) this.log(state, `[reasoning] ${text}`)
    }

    logSetup(state, text) {
        if (state?.options?.showDebugRun) state.log.push(text)
    }
}

class SimulationProgressController {
    constructor({ simulator, iterations = 100, chunkSize = 20, onProgress = null, onComplete = null } = {}) {
        this.simulator = simulator
        this.iterations = clampInteger(iterations, 1, 100000, 100)
        this.chunkSize = clampInteger(chunkSize, 1, 1000, 20)
        this.onProgress = onProgress
        this.onComplete = onComplete
        this.cancelled = false
        this.results = []
    }

    cancel() {
        this.cancelled = true
    }

    async start() {
        const stats=this.simulator.createStats?.(this.iterations)
        while (this.results.length < this.iterations && !this.cancelled) {
            const chunkEnd = Math.min(this.iterations, this.results.length + this.chunkSize)
            for (let index = this.results.length; index < chunkEnd; index += 1) {
                this.results.push(this.simulator.runOnce(index))
                stats?.add(this.results[index],index)
            }

            const summary = stats?.summary() ?? this.simulator.aggregateResults(this.results, this.iterations)
            if (this.onProgress) this.onProgress({
                completed: this.results.length,
                total: this.iterations,
                percent: percentage(this.results.length, this.iterations),
                cancelled: this.cancelled,
                summary
            })

            await waitForNextTick()
        }

        const summary = stats?.summary() ?? this.simulator.aggregateResults(this.results, this.iterations)
        if (this.onComplete) this.onComplete({
            completed: this.results.length,
            total: this.iterations,
            percent: percentage(this.results.length, this.iterations),
            cancelled: this.cancelled,
            summary
        })
        return summary
    }
}

function normalizeActions(actions) {
    const rows = Array.isArray(actions) ? actions : []
    return rows.map(action => action instanceof CombatActionModel ? action : new CombatActionModel(action))
}

function normalizeLifeState(value, currentHP = 0, dead = false) {
    if (dead || value === "dead") return "dead"
    if (currentHP > 0) return "active"
    if (value === "stable") return "stable"
    return "unstable"
}

function activateCombatant(combatant) {
    if (!combatant) return
    combatant.dead = false
    combatant.lifeState = "active"
    if (combatant.srdFatalWound) delete combatant.srdFatalWound
    combatant.deathSuccesses = 0
    combatant.deathFailures = 0
}

function hasDeclaredDamagePayload(data = {}) {
    if (cleanFormula(data?.damageFormula ?? "")) return true
    if (Array.isArray(data?.damageParts) && data.damageParts.some(part => cleanFormula(part?.formula ?? part?.damageFormula ?? part))) return true
    if (Array.isArray(data?.attacks) && data.attacks.some(attack => hasDeclaredDamagePayload(attack))) return true
    if (Array.isArray(data?.components) && data.components.some(component => hasDeclaredDamagePayload(component))) return true
    return false
}

function deriveActionSupportStatus(action, { hasDeclaredDamage = false } = {}) {
    const type = String(action?.type ?? "").toLowerCase()
    const tags = new Set((action?.tags ?? []).map(tag => String(tag).toLowerCase()))
    if (type === "srd" && action.srd?.key) return "supported"
    if (tags.has("unsupported") || type === "utility" || type === "control") return "unsupported"
    if (action?.conditionPayload?.supported === false) return "unsupported"
    if (action?.condition && !action?.conditionPayload && !hasDeclaredDamage && !action?.effect?.kind) return "unsupported"
    if (action?.components?.some(component => component.executable !== true)) return "unsupported"

    if (type === "attack") return hasDeclaredDamage && action?.attacks?.length ? "supported" : "unsupported"
    if (type === "save" || type === "damage") return hasDeclaredDamage || action?.conditionPayload?.supported === true ? "supported" : "unsupported"
    if (type === "heal") return action?.healingFormula ? "supported" : "unsupported"
    if (type === "effect") {
        if (!action?.effect?.kind) return "unsupported"
        return action.effect.kind === "haste" ? "approximated" : "supported"
    }
    if (type === "reaction") {
        const kind = String(action?.reaction?.kind ?? "").toLowerCase()
        return ["shield", "absorb-elements", "silvery-barbs", "rage-on-damage"].includes(kind)
            ? "approximated"
            : "unsupported"
    }
    return "unsupported"
}

function inferActionSlotsPerTurn(data = {}, actions = [], team = "party") {
    const explicit = data.actionSlotsPerTurn ?? data.actionSlots ?? data.actionsPerTurn
    if (explicit !== undefined && explicit !== null && explicit !== "") return clampInteger(explicit, 1, 10, 1)
    return 1
}

// Fetid Cloud restricts the slots, but unlike Slow does not reduce speed or attacks.
function commitWhipMovement(actor){
    actor.originWhip.moving=true
    actor.actionSlotsRemaining=0
    actor.bonusSpent=actor.turnActionSpent=true
}

function limitedActions(actor) { return actor?.originDazed || actor?.srdSlowed || actor?.srdFetid || actor?.originWhip }

function getActionSlotsPerTurn(actor) {
    if (limitedActions(actor)) return 1
    return clampInteger(actor?.actionSlotsPerTurn, 1, 10, 1)
}

function hasHasteAction(actor) {
    return !actor.hasteSpent && !limitedActions(actor) && actor.activeEffects?.some(e=>e.hastedWeaponAttack && !effectSuppressed(actor,e))
}

function resetTurnActions(actor) {
    if (!actor) return
    actor.hasteSpent=false
    actor.actionSlotsRemaining = getActionSlotsPerTurn(actor)
    actor.turnActionSpent = false
}

function hasActionAvailable(actor) {
    if (!actor) return false
    if (Number.isFinite(actor.actionSlotsRemaining)) return actor.actionSlotsRemaining > 0
    return actor.turnActionSpent !== true
}

function spendTurnAction(actor) {
    if (!hasActionAvailable(actor)) return false
    actor.endShadows?.()
    const remaining = Number.isFinite(actor.actionSlotsRemaining)
        ? actor.actionSlotsRemaining
        : (actor.turnActionSpent ? 0 : getActionSlotsPerTurn(actor))
    if (limitedActions(actor)) actor.bonusSpent=true
    actor.actionSlotsRemaining = limitedActions(actor) ? 0 : Math.max(0, remaining - 1)
    actor.turnActionSpent = actor.actionSlotsRemaining <= 0
    return true
}

function normalizeRiders(riders) {
    const rows = Array.isArray(riders) ? riders : []
    return rows
        .map((rider, index) => ({
            id: rider?.id ?? createId("rider"),
            name: cleanFormula(rider?.name) || `Эффект ${index + 1}`,
            kind: cleanFormula(rider?.kind ?? rider?.type ?? ""),
            trigger: rider?.trigger ?? "weapon-hit",
            spellLevel: clampInteger(rider?.spellLevel ?? rider?.level, 1, 9, 1),
            damageFormula: cleanFormula(rider?.damageFormula ?? ""),
            damageType: cleanFormula(rider?.damageType ?? "radiant"),
            baseDice: cleanFormula(rider?.baseDice ?? ""),
            maxDice: clampInteger(rider?.maxDice, 1, 20, 5),
            oncePerTurn: rider?.oncePerTurn === true,
            consumesSpellSlot: rider?.consumesSpellSlot !== false,
            img: rider?.img ?? rider?.sourceImg ?? "",
            sourceImg: rider?.sourceImg ?? rider?.img ?? "",
            sourceId: rider?.sourceId ?? "",
            sourceUuid: rider?.sourceUuid ?? "",
            sourceName: rider?.sourceName ?? "",
            tags: Array.isArray(rider?.tags) ? [...rider.tags] : []
        }))
        .filter(rider => rider.kind || rider.damageFormula)
}

function cloneRiders(riders = []) {
    return riders.map(rider => ({
        ...rider,
        tags: Array.isArray(rider.tags) ? [...rider.tags] : []
    }))
}

function normalizeMovement(movement = {}, fallbackSpeed = 30) {
    const speeds=movement?.speeds ?? movement
    const unit=movement?.units ? feetPerUnit(movement.units) : 1
    const feet=(raw,fallback=0)=>{
        const value=raw?.value ?? raw?.max ?? raw
        return Math.max(0,value!=null && Number.isFinite(+value) ? +value*unit : fallback)
    }
    const result={walk:feet(speeds?.walk ?? speeds?.ground,toNumber(fallbackSpeed,30)), fly:feet(speeds?.fly)}
    for (const mode of ["swim","climb","burrow"]) if (speeds?.[mode]!=null) result[mode]=feet(speeds[mode])
    return result
}

function normalizePosition(position = null) {
    if (!position || typeof position !== "object") return null
    const x = toNumber(position.x, NaN)
    const y = toNumber(position.y, NaN)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return "levelId" in position || "elevation" in position ? { x, y, levelId: position.levelId, elevation: position.elevation ?? 0 } : quantizePosition({ x, y })
}

function normalizeSize(size = {}) {
    const width = Math.max(0.1, toNumber(size?.width ?? size?.value ?? size, 1))
    const height = Math.max(0.1, toNumber(size?.height ?? size?.value ?? size, width))
    return { width, height }
}

function clonePosition(position = null) {
    return position ? { ...position } : null
}

function quantizePosition(position = null) {
    if (!position) return null
    return {
        x: Math.round(toNumber(position.x, 0)),
        y: Math.round(toNumber(position.y, 0))
    }
}

function normalizeSpellSlots(slots = {}) {
    const normalized = {}
    if (!slots || typeof slots !== "object") return normalized

    for (const [key, value] of Object.entries(slots)) {
        const level = clampInteger(String(key).replace(/^spell/i, ""), 1, 9, 0)
        if (!level) continue
        const max = clampInteger(value?.max ?? value?.override, 0, 99, 0)
        const current = clampInteger(value?.value ?? max, 0, 99, max)
        if (max > 0 || current > 0) normalized[level] = { value: current, max: Math.max(max, current) }
        if (value?.pact && normalized[level]) normalized[level].pact={value:clampInteger(value.pact.value,0,current,0),max:clampInteger(value.pact.max,0,normalized[level].max,0)}
    }

    return normalized
}

function cloneSpellSlots(slots = {}) {
    return Object.fromEntries(Object.entries(slots).map(([level, slot]) => [level, { ...slot }]))
}

function activeBonusFormulas(actor,key,ability) {
    const formulas=[]
    let blessed=false
    for (const e of actor.activeEffects ?? []) {
        const kind=e?.kind || e?.type
        if (!kind || !e[key] || effectSuppressed(actor,e) || key==="saveBonusFormula" && e.saveAbilities?.length && !e.saveAbilities.includes(ability)) continue
        if (kind==="bless") {
            if (blessed) continue
            blessed=true
        }
        formulas.push(e[key])
    }
    return formulas
}

function normalizeActiveEffects(effects = []) {
    const rows = Array.isArray(effects) ? effects : []
    return rows
        .map(effect => normalizeActiveEffect(effect))
        .filter(effect => effect.kind)
}

function normalizeActiveEffect(effect = {}, source) {
    const kind = cleanFormula(effect?.kind ?? effect?.type ?? "")
    const remainingRounds = clampInteger(effect?.remainingRounds ?? effect?.durationRounds, 0, 14400, 0)
    const damageParts = normalizeDamageParts(effect?.damageParts, { formula: "", type: "" }).filter(part => part.formula)
    const weaponDamageParts = normalizeDamageParts(effect?.weaponDamageParts, { formula: "", type: "" }).filter(part => part.formula)
    const attackDamageParts = normalizeDamageParts(effect?.attackDamageParts, { formula: "", type: "" }).filter(part => part.formula)
    return {
        kind,
        ...magicFlags(effect,source),
        label: cleanFormula(effect?.label ?? effect?.name ?? kind),
        sourceName: cleanFormula(effect?.sourceName ?? ""),
        sourceId: cleanFormula(effect?.sourceId ?? ""),
        sourceUuid: cleanFormula(effect?.sourceUuid ?? ""),
        casterId: cleanFormula(effect?.casterId ?? ""),
        spellLevel: Number.isFinite(effect?.spellLevel) ? effect.spellLevel : null,
        concentrationId: cleanFormula(effect?.concentrationId ?? ""),
        concentrationOwnerId: cleanFormula(effect?.concentrationOwnerId ?? ""),
        targetId: cleanFormula(effect?.targetId ?? ""),
        targetTeam: cleanFormula(effect?.targetTeam ?? ""),
        targetMode: cleanFormula(effect?.targetMode ?? ""),
        applyToCaster: effect?.applyToCaster === true,
        concentration: effect?.concentration === true,
        durationRounds: clampInteger(effect?.durationRounds ?? remainingRounds, 0, 14400, remainingRounds),
        remainingRounds,
        acBonus: toNumber(effect?.acBonus, 0),
        attackBonusFormula: cleanFormula(effect?.attackBonusFormula ?? ""),
        saveBonusFormula: cleanFormula(effect?.saveBonusFormula ?? ""),
        saveAbilities: Array.isArray(effect?.saveAbilities) ? [...effect.saveAbilities] : [],
        attackAdvantage: effect?.attackAdvantage === true,
        attackersDisadvantage: effect?.attackersDisadvantage === true,
        dexSaveAdvantage: effect?.dexSaveAdvantage === true,
        extraWeaponAttacks: clampInteger(effect?.extraWeaponAttacks, 0, 10, 0),
        hastedWeaponAttack: effect?.hastedWeaponAttack === true,
        skipTurnOnEnd: effect?.skipTurnOnEnd === true,
        upcastTargets: effect?.upcastTargets === true,
        tempHpFormula: cleanFormula(effect?.tempHpFormula ?? ""),
        endOfTurnTempHpFormula: cleanFormula(effect?.endOfTurnTempHpFormula ?? ""),
        auraRadius: toNumber(effect?.auraRadius ?? effect?.auraRadiusFeet, 0),
        areaShape: cleanFormula(effect?.areaShape ?? effect?.aoeShape ?? ""),
        areaSize: toNumber(effect?.areaSize ?? effect?.templateSize, 0),
        damageBonus: toNumber(effect?.damageBonus, 0),
        damageParts,
        weaponDamageParts,
        attackDamageParts,
        resistances: normalizeStrings(effect?.resistances),
        vulnerabilities: normalizeStrings(effect?.vulnerabilities),
        immunities: normalizeStrings(effect?.immunities),
        stackable: effect?.stackable === true,
        tags: Array.isArray(effect?.tags) ? [...effect.tags] : []
    }
}

function cloneActiveEffect(effect = {}) {
    return {
        ...effect,
        saveAbilities: [...(effect.saveAbilities ?? [])],
        damageParts: (effect.damageParts ?? []).map(part => ({ ...part })),
        weaponDamageParts: (effect.weaponDamageParts ?? []).map(part => ({ ...part })),
        attackDamageParts: (effect.attackDamageParts ?? []).map(part => ({ ...part })),
        resistances: [...(effect.resistances ?? [])],
        vulnerabilities: [...(effect.vulnerabilities ?? [])],
        immunities: [...(effect.immunities ?? [])],
        tags: [...(effect.tags ?? [])]
    }
}

function normalizePassiveEffects(effects = []) {
    const rows = Array.isArray(effects) ? effects : []
    return rows
        .map((effect, index) => ({
            id: effect?.id ?? createId("passive"),
            ...magicFlags(effect),
            kind: cleanFormula(effect?.kind ?? effect?.type ?? ""),
            name: cleanFormula(effect?.name ?? effect?.label ?? effect?.sourceName ?? `Passive ${index + 1}`),
            label: cleanFormula(effect?.label ?? effect?.name ?? effect?.sourceName ?? ""),
            sourceName: cleanFormula(effect?.sourceName ?? effect?.name ?? ""),
            sourceId: effect?.sourceId ?? "",
            sourceUuid: effect?.sourceUuid ?? "",
            img: effect?.img ?? effect?.sourceImg ?? "",
            sourceImg: effect?.sourceImg ?? effect?.img ?? "",
            saveAbility: cleanFormula(effect?.saveAbility ?? ""),
            dc: clampInteger(effect?.dc, 0, 100, 0),
            auraRadius: toNumber(effect?.auraRadius ?? effect?.auraRadiusFeet, 0),
            saveBonusFormula: cleanFormula(effect?.saveBonusFormula ?? ""),
            saveAbilities: Array.isArray(effect?.saveAbilities) ? [...effect.saveAbilities] : [],
            barbarianLevel: clampInteger(effect?.barbarianLevel ?? effect?.level, 0, 20, 0),
            restoreFormula: cleanFormula(effect?.restoreFormula ?? ""),
            attackPenalty: toNumber(effect?.attackPenalty, 0),
            damageBonus: toNumber(effect?.damageBonus, 0),
            damageType: cleanFormula(effect?.damageType ?? ""),
            requiresHeavy: effect?.requiresHeavy === true,
            grantsAdvantage: effect?.grantsAdvantage === true,
            grantsAttackersAdvantage: effect?.grantsAttackersAdvantage === true,
            tags: Array.isArray(effect?.tags) ? [...effect.tags] : []
        }))
        .filter(effect => effect.kind || effect.name)
}

function buildAbilityGroups(combatant) {
    const actions = Array.isArray(combatant?.actions) ? combatant.actions : []
    return {
        actions: actions.filter(action => (action.actionSlot || "action") === "action"),
        bonusActions: actions.filter(action => action.actionSlot === "bonus"),
        reactions: actions.filter(action => action.actionSlot === "reaction"),
        passiveEffects: normalizePassiveEffects(combatant?.passiveEffects),
        activeEffects: normalizeActiveEffects(combatant?.activeEffects),
        hitEffects: normalizeRiders(combatant?.riders)
    }
}

function refreshAbilityGroups(combatant) {
    if (!combatant) return
    combatant.abilityGroups = buildAbilityGroups(combatant)
}

function getRelentlessRageInitialDC(combatant) {
    const effect = normalizePassiveEffects(combatant?.passiveEffects).find(entry => entry.kind === "relentless-rage" && !effectSuppressed(combatant,entry))
    return effect?.dc || 10
}

function normalizeDamageParts(parts, fallback = {}) {
    const rows = Array.isArray(parts) && parts.length
        ? parts
        : [{ formula: fallback.formula ?? "1d6", type: fallback.type ?? "" }]

    return rows
        .map(part => ({
            formula: cleanFormula(part?.formula ?? part?.damageFormula ?? part),
            type: cleanFormula(part?.type ?? part?.damageType ?? ""),
            ...(typeof part?.magical==="boolean" ? {magical:part.magical} : {}),
            ...(part?.material ? {material:part.material} : {})
        }))
        .filter(part => part.formula)
}

function joinDamagePartFormulas(parts = []) {
    return parts.map(part => cleanFormula(part?.formula)).filter(Boolean).join(" + ")
}

function damagePartsTypeLabel(parts = []) {
    return uniqueStrings(parts.map(part => cleanFormula(part?.type))).join(", ")
}

function averageDamageParts(parts = []) {
    return sum(normalizeDamageParts(parts, { formula: "" }).map(part => averageFormula(part.formula)))
}

function attackDamageAverage(attack) {
    return averageDamageParts(attack?.damageParts?.length ? attack.damageParts : [{ formula: attack?.damageFormula, type: attack?.damageType }])
}

function unarmedFallback(actor) {
    const basic=actor.actions.find(a=>a.type==="attack" && a.actionSlot==="action" && a.executable && !a.disabled &&
        a.tags.includes("basic-unarmed") && !a.costs.length && !a.consumesSpellSlot)
    return basic ?? new CombatActionModel(monkAttack({actor,key:"basic-unarmed",
        action:{id:"basic-unarmed",name:"Безоружный удар",range:5}}))
}

function getEffectiveAttacks(actor, action) {
    const base = action?.attacks?.length ? action.attacks : [action]
    if (!base.length) return []
    if (actor?.srdSlowed || action.srd?.specialThrow || action.tags?.includes("loading")) return [base[0]]

    let attacks = [...base]
    const effects = normalizeActiveEffects(actor?.activeEffects)
    const weaponTemplate = base.find(attack => isWeaponAttackAction(action, attack))
    if (!weaponTemplate) return attacks

    const requiredWeaponAttacks = Math.max(0, ...effects.map(effect => effectSuppressed(actor,effect) ? 0 : effect.extraWeaponAttacks || 0))
    if (actor?.srdPossessed) return [base[0]]
    while (attacks.length < requiredWeaponAttacks) attacks.push({ ...weaponTemplate })
    if(action.srd?.magazine!=null)return bulkyStrike(actor,action,attacks)

    return attacks
}

function combinedTotal(state,target,action,base,rider){
    if(rider.adjustedParts?.length && target.srd?.origins?.rules.absorb)
        return applyDamageTraits(combineAdjustedParts(base,rider),target,state.options.useResistances!==false,false,action).total
    return base.total+rider.total
}
function combineAdjustedParts(base,rider) {
    return rider?.adjustedParts?.length ? [...base.adjustedParts,...rider.adjustedParts] : base.adjustedParts
}

function mergeDamageSourceWithRiders(source, fallback, riderParts) {
    const baseParts = normalizeDamageParts(source?.damageParts, {
        formula: source?.damageFormula || fallback?.damageFormula || "1d6",
        type: source?.damageType ?? fallback?.damageType ?? ""
    })
    const damageParts = [...baseParts, ...normalizeDamageParts(riderParts, { formula: "", type: "" })]
    return {
        ...source,
        damageParts,
        damageFormula: joinDamagePartFormulas(damageParts),
        damageType: damagePartsTypeLabel(damageParts)
    }
}

function isWeaponAttackAction(action, attackPart) {
    const tags = new Set([
        ...(Array.isArray(action?.tags) ? action.tags : []),
        ...(Array.isArray(attackPart?.tags) ? attackPart.tags : [])
    ])
    return tags.has("weaponAttack")
}

function isRageEligibleAttack(action, attackPart) {
    if (!isWeaponAttackAction(action, attackPart)) return false
    const tags = new Set([
        ...(Array.isArray(action?.tags) ? action.tags : []),
        ...(Array.isArray(attackPart?.tags) ? attackPart.tags : [])
    ].map(tag => String(tag).toLowerCase()))
    if (tags.has("spell")) return false
    if (tags.has("ranged") || tags.has("rwak")) return false
    const abilityTags = ["str", "dex", "con", "int", "wis", "cha"].filter(tag => tags.has(tag))
    if (abilityTags.length && !tags.has("str")) return false
    return true
}

function isRecklessEligibleAttack(action, attackPart) {
    if (!isWeaponAttackAction(action, attackPart)) return false
    const tags = getAttackTagSet(action, attackPart)
    if (!(tags.has("melee") || tags.has("mwak"))) return false
    if (tags.has("ranged") || tags.has("rwak")) return false
    const abilityTags = ["str", "dex", "con", "int", "wis", "cha"].filter(tag => tags.has(tag))
    return !abilityTags.length || tags.has("str")
}

function isGreatWeaponMasterEligibleAttack(action, attackPart, effect = {}) {
    if (!isRecklessEligibleAttack(action, attackPart)) return false
    const tags = getAttackTagSet(action, attackPart)
    if (effect.requiresHeavy === true && !tags.has("heavy")) return false
    return true
}

function getAttackTagSet(action, attackPart) {
    return new Set([
        ...(Array.isArray(action?.tags) ? action.tags : []),
        ...(Array.isArray(attackPart?.tags) ? attackPart.tags : [])
    ].map(tag => String(tag).toLowerCase()))
}

function getActionTagSet(action, attackPart = action) {
    return getAttackTagSet(action, attackPart)
}

function isRangedAttack(action,part) {
    const tags=part?.tags?.length ? part.tags : action.tags
    return !!(tags?.includes("ranged") || tags?.includes("rwak") || tags?.includes("rsak"))
}

function dodgeEffect(effect) {
    const kind=effect.kind ?? effect.type
    return kind==="dodge" || kind==="patient-defense"
}

function canDodge(actor) {
    return !hasCondition(actor,"incapacitated") && getMovementCells(actor,true)>0
}

const isAbilityTag=tag=>tag==="str" || tag==="dex" || tag==="con" || tag==="int" || tag==="wis" || tag==="cha"

function getAttackRollMode(actor, target, action, attackPart, options = {}, sight=null, turnActor=null, pressed=false, sunlight, state, sim, decision) {
    const criticalOnHit = (hasCondition(target, "paralyzed") || hasCondition(target, "unconscious")) && isWithinFeet(actor, target, 5)
    if (options?.useAdvantage === false) return { advantage: false, disadvantage: false, reasons: [], criticalOnHit }

    const reasons = []
    let advantage = actor?.advantage === true
    let disadvantage = actor?.disadvantage === true
    if (advantage) reasons.push("actor")
    if(actor.openingTargets && state?.round===1 && actor.openingTargets.has(target.id)){
        advantage=true
        reasons.push("Ликвидация")
    }
    if (attackPart?.opportunity) {
        if (knows(target,"escape-the-horde")) {
            reasons.push("Уход от орды")
            disadvantage=true
        }
        if (target.srd?.wards?.["boots-of-speed"] && !target.srdMobilityBlocked && effect(target,"boots-of-speed")) {
            reasons.push("Сапоги скорости")
            disadvantage=true
        }
    }
    if (actor?.srd?.monster?.sunlight && ((sunlight ? sunlight() : (state?.world??worldFor(actor))?.sunlight?.(actor)) ||
        originRule(actor,"sunlight") && (state?.world??worldFor(target))?.sunlight?.(target))) {
        disadvantage=true
        reasons.push("Чувствительность к солнечному свету")
    }
    if (actor?.srd?.monster?.frenzy && target.currentHP<target.maxHP &&
        !isRangedAttack(action,attackPart) && isMeleeAction(action)) {
        advantage=true
        reasons.push("Кровавое бешенство")
    }
    const wards=wardsFor(target)
    if (wards?.shield && target.srd.carriesShield && (action?.tags?.includes("spell") || attackPart?.tags?.includes("spell"))) {
        disadvantage=true
        reasons.push("Щит от заклинаний")
    }
    if (wards?.cloak && !target.displacementLost && target.currentHP>0 && !target.srdFrozen &&
        !hasCondition(target,"incapacitated") && getMovementCells(target,true,undefined,true)>0) {
        disadvantage=true
        reasons.push("Плащ ускользания")
    }

    if (pressed) {
        disadvantage=true
        reasons.push("Противник рядом")
    }
    if (hasCondition(target,"prone") && (isWithinFeet(actor,target,5) ||
        !action.tags.includes("rwak") || !originRule(actor,"shoot-prone"))) {
        if (isWithinFeet(actor,target,5)) advantage=true
        else disadvantage=true
        reasons.push("Цель сбита с ног")
    }
    if (hasActiveEffect(actor, "reckless-attack") && (actor.srd?.monster?.reckless ?
        turnActor===actor : !turnActor || turnActor===actor || !knows(actor,"reckless-attack")) &&
        isRecklessEligibleAttack(action, attackPart)) {
        advantage = true
        reasons.push("Reckless Attack")
    }

    if (hasActiveEffect(target, "reckless-attack")) {
        advantage = true
        reasons.push(`${target.name} reckless`)
    }

    // A GM-hidden token is outside play. Its map flag is not invisibility
    // and must not change a hypothetical attack mode.
    if (!sight && state && sim && !actor.hidden && !target.hidden && (outlined(actor) || outlined(target) ||
        state.world?.previewSight && isRangedAttack(action,attackPart))) {
        sight=decision?.sightChecks?.get(target)
        if (!sight) {
            const sees=state.world?.previewSight ?? ((a,b)=>canSee({state,sim},a,b))
            sight={sees:sees(actor,target),seen:sees(target,actor)}
            if (decision) (decision.sightChecks ??= new Map()).set(target,sight)
        }
        if (sight.sees && outlined(target) && !knows(target,"elusive")) advantage=true
    }
    if (actor.activeEffects?.some(effect => effect.attackAdvantage && !effectSuppressed(actor,effect) && !(sight && effect.kind==="greater-invisibility"))) {
        advantage = true
        reasons.push("active effect")
    }

    if (target.activeEffects?.some(effect=>{
        if (!effect.attackersDisadvantage || effectSuppressed(target,effect)) return false
        if (!dodgeEffect(effect)) return !(sight && effect.kind==="greater-invisibility")
        return canDodge(target) && (sight?.seen ?? (!actor.hidden && (worldFor(target)?.canSee(target,actor) ??
            (!hasCondition(target,"blinded") && !hasCondition(actor,"invisible") && !hasActiveEffect(actor,"greater-invisibility")))))
    })) {
        disadvantage = true
        reasons.push(`${target.name} protected`)
    }

    if (armorPenalty(actor.srd) || actor.srdWeakened) {
        const ability=attackPart?.tags?.find(isAbilityTag) ?? action.tags?.find(isAbilityTag) ?? action.srd?.castAbility
        const weak=ability==="str" && actor.srdWeakened
        if (weak || armorRollPenalty(actor.srd,ability)) {
            disadvantage=true
            reasons.push(weak?"Ослабляющее дыхание":"Доспех без владения")
        }
    }
    const impaired=actor.srdDisease?.ability
    if ((impaired==="dex" || impaired==="str") &&
        (attackPart?.tags?.includes(impaired) || !attackPart?.tags?.some(t=>t==="str" || t==="dex") &&
            (action.tags?.includes(impaired) || action.srd?.castAbility===impaired))) {
        disadvantage=true
        reasons.push("Заражение")
    }
    if (hasCondition(actor, "poisoned") || hasCondition(actor, "prone") || hasCondition(actor, "restrained") ||
        hasCondition(actor, "frightened") && visibleFearSource(state,sim,actor) || getExhaustionLevel(actor) >= 3) {
        disadvantage = true
        reasons.push("condition")
    }
    if ((sight ? !sight.seen : hasCondition(actor,"invisible") || hasCondition(target,"blinded")) &&
        !(originRule(target,"alert") && !hasCondition(target,"unconscious"))) {
        advantage = true
        reasons.push("invisible")
    }
    if (hasCondition(target, "restrained") || hasCondition(target, "stunned") || hasCondition(target, "paralyzed") || hasCondition(target, "unconscious") || hasCondition(target, "petrified")) {
        advantage = true
        reasons.push(`${target.name} condition`)
    }
    if (!knows(actor,"feral-senses") && (sight ? !sight.sees : hasCondition(target,"invisible") || hasCondition(actor,"blinded"))) {
        disadvantage = true
        reasons.push(`${target.name} invisible`)
    }

    return {
        advantage,
        disadvantage,
        reasons,
        criticalOnHit
    }
}

function describeRollModeLabel(rollMode = {}) {
    if (rollMode.advantage && rollMode.disadvantage) return "advantage/disadvantage"
    if (rollMode.disadvantage) return "disadvantage"
    return "advantage"
}

function getSaveRollMode(actor, ability, options = {}) {
    const conditions=actor?.conditions?.length ? normalizeConditions(actor.conditions) : []
    const autoFail=(ability==="str" || ability==="dex") && conditions.some(c=>
        ["paralyzed","petrified","stunned","unconscious"].includes(c.id) && !suppressed(actor,c.id))
    if (autoFail || options?.useAdvantage===false) return {advantage:false,disadvantage:false,autoFail}
    return {
        advantage:!!actor.srdTimeStop?.sculpted || !!actor.originShell?.trait.saveAdvantage?.includes(ability) ||
            (ability==="str" || ability==="con") && !!originRule(actor,"goliath-endurance") && canDodge(actor) && actor.activeEffects?.some(dodgeEffect) ||
            ability==="str" && !!actor.srdEffects?.some(e=>e.duergar && !e.removed) ||
            ability==="dex" && !!actor?.activeEffects?.some(e=>(e?.kind || e?.type) && e.dexSaveAdvantage===true && !effectSuppressed(actor,e) && (!dodgeEffect(e) || canDodge(actor))),
        disadvantage:ability==="dex" && !!actor.originShell || armorRollPenalty(actor.srd,ability) || ability==="str" && !!actor.srdWeakened || ability!=="cha" && !!ability && actor.srdDisease?.ability===ability ||
            conditions.some(c=>c.id==="exhaustion" && c.level>=3 && !effectSuppressed(actor,c) ||
            ability==="dex" && c.id==="restrained" && !suppressed(actor,c.id)),
        autoFail
    }
}

function chooseGreatWeaponMaster(actor, target, action, attackPart, { advantage = false, disadvantage = false, options = {}, extraParts = [] } = {}) {
    const custom=actor?.brawling && wildStrike(actor,action,attackPart) ||
        actor?.srd?.origins?.rules["power-attack"] && originPowerAttack(actor,action,attackPart)
    const passive = custom || normalizePassiveEffects(actor?.passiveEffects).find(effect => effect.kind === "great-weapon-master" && !effectSuppressed(actor,effect))
    if (!passive) return null
    if (!custom && !isGreatWeaponMasterEligibleAttack(action, attackPart, passive)) return null

    const attackPenalty = passive.attackPenalty || -Math.max(1, toNumber(actor?.proficiencyBonus, 0))
    const damageBonus = passive.damageBonus || Math.max(1, toNumber(actor?.proficiencyBonus, 0)) * 2
    if (!attackPenalty || !damageBonus) return null

    const baseAttackBonus = toNumber(attackPart?.attackBonus, action?.attackBonus)
    const damageType = passive.damageType || rageDamageType(action, attackPart)
    const baseSource = extraParts.length
        ? mergeDamageSourceWithRiders(attackPart, action, extraParts)
        : attackPart
    const boostedSource = mergeDamageSourceWithRiders(baseSource, action, [{ formula: String(damageBonus), type: damageType }])
    const baseExpected = averageDamageAgainstTargets(baseSource, [target], options, 1) * attackHitChance(baseAttackBonus, target, { advantage, disadvantage })
    const boostedExpected = averageDamageAgainstTargets(boostedSource, [target], options, 1) * attackHitChance(baseAttackBonus + attackPenalty, target, { advantage, disadvantage })
    if (boostedExpected <= baseExpected + 0.001) return null

    return {
        name: passive.name || passive.label || "Great Weapon Master",
        attackPenalty,
        damageBonus,
        damageType
    }
}

function rageDamageType(action, attackPart) {
    const typedPart = normalizeDamageParts(attackPart?.damageParts, {
        formula: attackPart?.damageFormula || action?.damageFormula || "",
        type: attackPart?.damageType ?? action?.damageType ?? ""
    }).find(part => part.type)
    return typedPart?.type || cleanFormula(attackPart?.damageType ?? action?.damageType ?? "") || "slashing"
}

function shouldUseDivineSmite(_actor, target, attackPart, { critical = false } = {}) {
    if (!target || target.currentHP <= 0) return false
    if (critical) return true
    return target.currentHP > Math.ceil(attackDamageAverage(attackPart))
}

function canUseRiderThisTurn(actor, rider) {
    if (!rider?.oncePerTurn) return true
    const key = rider.id || rider.name || rider.kind
    return (actor?.turnRiderUses?.[key] ?? 0) <= 0
}

function markRiderUsed(actor, rider) {
    if (!rider?.oncePerTurn) return
    const key = rider.id || rider.name || rider.kind
    actor.turnRiderUses ??= {}
    actor.turnRiderUses[key] = (actor.turnRiderUses[key] ?? 0) + 1
}

function isDamageDealingAction(action) {
    if (!action) return false
    if (["attack", "save", "damage"].includes(action.type)) return true
    return normalizeDamageParts(action.damageParts, { formula: action.damageFormula || "", type: action.damageType ?? "" }).length > 0
}

function divineSmiteDamageFormula(slotLevel, rider, target, trained,option) {
    if (rider?.damageFormula) return rider.damageFormula
    if(option==="distance")return Math.min(4,slotLevel)+"d8"
    const baseDice = 2
    const dice = Math.min(clampInteger(rider?.maxDice, 1, 20, 5), baseDice + Math.max(0, slotLevel - 1))
    if(option==="holy" || option==="rot" && (target.srd?.kind || target.creatureType)==="humanoid")return (dice+1)+"d8"
    const extra=!trained && ["undead","fiend"].includes(target?.srd?.kind || target?.creatureType) ? 1 : 0
    return `${dice+extra}d8`
}

const attackAbilities = new Set(["str","dex","con","int","wis","cha"])
const attackModes = new Set(["ranged","melee","mwak","rwak","msak","rsak"])
function individualAttackTags(parent=[],part=[]) {
    if (parent===part || !part.length) return uniqueStrings(parent)
    const ability=part.some(t=>attackAbilities.has(t))
    const mode=part.some(t=>attackModes.has(t))
    return uniqueStrings([...parent.filter(t=>!(ability && attackAbilities.has(t) || mode && attackModes.has(t))), ...part])
}

function normalizeAttackParts(attacks, fallback = {}) {
    const count = clampInteger(fallback.count, 1, 20, 1)
    const rows = Array.isArray(attacks) && attacks.length
        ? attacks
        : Array.from({ length: count }, () => fallback)

    return rows.map((attack, index) => {
        const damageFormula = cleanFormula(attack?.damageFormula || fallback.damageFormula || "1d6")
        const damageParts = normalizeDamageParts(attack?.damageParts, {
            formula: damageFormula,
            type: cleanFormula(attack?.damageType ?? fallback.damageType ?? "")
        })

        const tags = individualAttackTags(fallback.tags,Array.isArray(attack?.tags)?attack.tags:[])

        return {
            name: cleanFormula(attack?.name) || (rows.length > 1 ? `${fallback.name ?? "Атака"} ${index + 1}` : fallback.name ?? "Атака"),
            attackBonus: toNumber(attack?.attackBonus, fallback.attackBonus ?? 3),
            damageFormula: damageFormula || joinDamagePartFormulas(damageParts) || "1d6",
            damageType: cleanFormula(attack?.damageType ?? damagePartsTypeLabel(damageParts) ?? fallback.damageType ?? ""),
            damageParts,
            reach: toNumber(attack?.reach, inferReachFromTags(tags, fallback.reach ?? fallback.range ?? 5, "attack")),
            img: attack?.img ?? fallback.img ?? "",
            sourceImg: attack?.sourceImg ?? fallback.sourceImg ?? attack?.img ?? fallback.img ?? "",
            sourceId: attack?.sourceId ?? fallback.sourceId ?? "",
            sourceUuid: attack?.sourceUuid ?? fallback.sourceUuid ?? "",
            sourceName: attack?.sourceName ?? fallback.sourceName ?? "",
            tags
        }
    })
}

function inferReachFromTags(tags = [], range = 5, type = "attack") {
    const tagSet = new Set((Array.isArray(tags) ? tags : []).map(tag => String(tag).toLowerCase()))
    const rangeFeet = Math.max(5, toNumber(range, 5))
    if (tagSet.has("reach")) return Math.max(10, rangeFeet)
    if (tagSet.has("melee") || tagSet.has("mwak") || tagSet.has("msak")) return rangeFeet
    if (tagSet.has("ranged") || tagSet.has("rwak") || tagSet.has("rsak")) return 5
    return type === "attack" ? Math.min(Math.max(5, toNumber(range, 5)), 5) : 0
}

function isDirectPower(action) {
    if (action.disabled || !isActionForSlot(action) || action.srd?.castTurns>1) return false
    if (action.type==="srd") return directSrdDamage(action)
    const sheetSpell=action.tags.includes("spell") && (action.sourceId || action.sourceUuid)
    return action.attacks?.length>1 || isDamagingAction(action) &&
        (action.recharge>0 || action.components?.length>1 || sheetSpell || isLeveledSpellAction(action))
}

function chooseBasicAttackAction(combatant, state, { slot = "action", phase = "main", afterAction = null, actions = combatant?.actions ?? [] } = {}, simulator = null) {
    const available = actions
        .filter(action => action.disabled !== true && action.type === "attack")
        .filter(action => isActionForSlot(action, slot) && canUseActionInTurnSlot(action, slot, { afterAction, phase }) && canUseActionWithTurnSpellRule(combatant, action))
        .filter(action => !simulator || simulator.isActionAvailable(action, state.options, combatant))
    if (!available.length) return null

    const aggression = getCombatantAggressionProfile(combatant)
    if (aggression.streak >= 3 && simulator) {
        const usableNow = available.filter(action => simulator.canActionAffectAnyTarget(state, combatant, action))
        if (usableNow.length) {
            const enemies=simulator.aliveTeam(state,opposingTeam(combatant.team))
            return usableNow.map(action=>({action,score:scoreActionForCombatant(
                projectedOffense(simulator,state,combatant,action,true),combatant,state.round,enemies,state.options
            )})).sort((left,right)=>right.score-left.score)[0].action
        }
    }

    // The filtered list is local. Stable ties keep the order on the sheet,
    // including when a translated action has a different display name.
    const basic=available.sort((left, right) => {
        const leftMelee = isMeleeAction(left) ? 1 : 0
        const rightMelee = isMeleeAction(right) ? 1 : 0
        const leftWeapon = isWeaponAttackAction(left, left.attacks?.[0] ?? left) ? 1 : 0
        const rightWeapon = isWeaponAttackAction(right, right.attacks?.[0] ?? right) ? 1 : 0
        return rightMelee - leftMelee || rightWeapon - leftWeapon
    })
    if (simulator && basic.length>1 && getTacticalIntelligence(state.options,combatant)===1 &&
        !simulator.canActionAffectAnyTarget(state,combatant,basic[0])) {
        const enemies=simulator.aliveTeam(state,opposingTeam(combatant.team))
        if (!simulator.canCloseForAttack(state,combatant,basic[0],enemies,{})) {
            const ready=basic.find(a=>a!==basic[0] && !a.tags.includes("spell") &&
                simulator.canActionAffectAnyTarget(state,combatant,a))
            if (ready) return ready
        }
    }
    return basic[0]
}

function isMeleeAction(action) {
    const tags = getActionTagSet(action, action?.attacks?.[0] ?? action)
    return tags.has("melee") || tags.has("mwak") || tags.has("msak") || getActionRangeFeet(action) <= getAttackReachFeet(action, action?.attacks?.[0] ?? action)
}

function retreatCells(actor,target,action,range=getActionRangeFeet(action)) {
    const limit=Math.min(range,normalRangeFeet(action) || range)
    return Math.floor((limit-distanceBetweenCombatantsFeet(actor,target)+.001)/5)
}

function isRangedMovementAction(action, options = {}) {
    if (!["attack", "save", "damage", "control"].includes(action?.type)) return false
    if (action.isAoE || action.aoeShape) {
        const shape=getAreaShape(action)
        if (shape==="cone" || shape==="line" || isSourceAreaTemplate(action)) return false
    }
    const tags = getActionTagSet(action, action?.attacks?.[0] ?? action)
    return tags.has("ranged")
        || tags.has("rwak")
        || tags.has("rsak")
        || getActionRangeFeet(action) > toNumber(options.rangedDistanceThresholdFeet, 30)
}

// Rank the targets we can hit now. Keep the damage before the HP cap
// for the ranged vs. melee tie-break, after accounting for cover.
function directedHit(action,round,targets,options,decision) {
    const {actor,state,sim}=decision
    let best=-Infinity,value,uncapped
    const estimate={}
    for (const foe of targets) {
        if (!sim.canTarget(state,actor,foe,action)) continue
        const priority=scoreTargetChoice(action,round,foe,options,actor,state,decision,sim,estimate)
        if (priority>best) {
            best=priority
            value=estimate.value
            uncapped=estimate.uncapped
        }
    }
    return best===-Infinity ? null : {value,uncapped}
}

// When none is in reach, retain the normal approach and movement planning.
function directedScore(action,round,targets,options,decision) {
    if (decision && master(decision.state,decision.actor) && !action.isAoE && action.targetCount===1 &&
        !action.components.length && ["damage","attack","save"].includes(action.type) && !isSleepAction(action)) {
        const hit=directedHit(action,round,targets,options,decision)
        if (hit) return hit.value
    }
    return scoreActionBase(action,round,targets,options,decision)
}

function scoreAction(action, round, targets = [], options = {},decision,actor=decision?.actor) {
    if (!action) return -Infinity
    const base=directedScore(action,round,targets,options,decision)
    if (!action.alternatives.length) return base
    const variants=scoreVariants(action,round,targets,options,decision,actor)
    // A projected multiattack and its live action share this particular list.
    // Reuse only during this decision, before movement or payment can change it.
    if (decision) (decision.variants??=new Map()).set(action.alternatives,{base,variants})
    return Math.max(base,...variants.values())
}

function scoreVariants(action,round,targets,options,decision,actor,component=false) {
    const scores=new Map()
    const immediate=action.actionSlot==="legendary"
    for (const variant of action.alternatives) {
        if (variant.actionSlot!==action.actionSlot || !actionAvailable(variant,options,actor,false,component)) continue
        let usable=variant
        if (decision) {
            const {sim,state}=decision
            // Tremorsense can give a legal shot without any visible targets.
            // A legendary attack cannot count on movement later in the turn.
            if ((immediate || targets.length) && !sim.canActionAffectAnyTarget(state,actor,variant) &&
                (immediate || !sim.canCloseForAttack(state,actor,variant,targets,decision))) continue
            usable=projectedOffense(sim,state,actor,variant,immediate)
            if (!usable) continue
        }
        scores.set(variant,directedScore(usable,round,targets,options,decision))
    }
    return scores
}

function scoreActionForCombatant(action, combatant, round, targets = [], options = {}, includeVariants = true,decision) {
    const score = includeVariants ? scoreAction(action, round, targets, options,decision,combatant) : directedScore(action, round, targets, options,decision)
    if (!isDamagingAction(action)) return score
    return score * getCombatantAggressionProfile(combatant).damageScoreMultiplier
}

function isDamagingAction(action) {
    if (!action) return false
    if (["attack", "save", "damage"].includes(action.type)) return true
    return (action.components ?? []).some(isDamagingAction)
}

function scoreActionBase(action, round, targets = [], options = {},decision) {
    const targetList = Array.isArray(targets) ? targets : []
    const targetCount = action.isAoE && targetList.length >= 2
        ? Math.min(action.targetCount, targetList.length)
        : 1
    if (isSleepAction(action)) return averageSleepImpact(action, targetList)
    let score = action.components?.length
        ? sum(action.components.map(component => scoreActionBase(component, round, targetList, options,decision)))
        : expectedDamageAgainstTargets(action, targetList, options, targetCount,decision)
    if (decision && score>0 && !action.components?.length && (action.damageType==="fire" || action.damageType==="acid")) {
        let benefit=0
        for (const target of targetList) {
            if (!target.srd?.monster?.troll || target.srdRegenBlocked) continue
            const amount=averageDamageAgainstTargets(action,[target],options)
            const saved=action.type==="save" && !action.tags.includes("saveHalf") ? saveSuccessChance(action,target,options) : 0
            const odds=action.type==="attack" ? attackHitChance(action.attackBonus,target,
                predictedAttackMode(decision.actor,target,action,action,options,decision)) : 1-saved
            benefit=Math.max(benefit,suppressionValue(target,action.damageType,amount)*odds)
        }
        score+=benefit
    }
    if (action.conditionPayload?.supported === true) {
        const eligible = targetList.filter(target => !resistsCondition(decision?.actor,target,action.conditionPayload.id))
        const impact = conditionTacticalValue(action.conditionPayload.id, action.conditionPayload.level)
        if (eligible.length) {
            const chance = action.type === "save" && !action.conditionPayload.onSave
                ? average(eligible.map(target => 1 - saveSuccessChance(action, target, options)))
                : 1
            score += impact * chance * (action.isAoE ? Math.min(action.targetCount, eligible.length) : 1)
        }
    }
    if (action.uses > 0 && round <= 3) score *= 1.2
    if (action.recharge > 0 && action.rechargeCharged) score *= 1.15
    return score
}

function conditionTacticalValue(id, level = 1) {
    const values = {
        blinded: 14, charmed: 10, deafened: 1, exhaustion: 8 * level, frightened: 12,
        grappled: 8, incapacitated: 32, invisible: 18, paralyzed: 42, petrified: 45,
        poisoned: 10, prone: 10, restrained: 18, stunned: 36, unconscious: 50
    }
    return values[id] ?? 0
}

function isSleepAction(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    if (tags.includes("sleep")) return true
    const name = String(action?.sourceName || action?.name || "").toLowerCase()
    return action?.type === "control" && (name === "sleep" || name.includes("sleep /") || name.includes("/ sleep"))
}

function averageSleepImpact(action, targets = []) {
    let remainingHP = averageDamageParts(action?.damageParts?.length ? action.damageParts : [{ formula: action?.damageFormula || "5d8", type: "" }])
    let score = 0
    const rows = Array.isArray(targets) ? targets.filter(sleepEligible) : []
    for (const target of rows.sort((left, right) => left.currentHP - right.currentHP)) {
        if (target.currentHP > remainingHP) continue
        remainingHP -= target.currentHP
        score += target.currentHP
    }
    return score * 1.25
}

// Components use the actor's live action, including disabled toggles,
// shared charges, ammunition, and recharge.
const componentSlots=new WeakMap()
function liveComponent(actor,part) {
    if (!part.componentActionId) return part
    const slot=componentSlots.get(part)
    const fromSlot=slot!=null && actor.actions[slot]
    if (fromSlot?.id===part.componentActionId && !fromSlot.components.length) return fromSlot
    const index=actor.actions.findIndex(a=>a.id===part.componentActionId && !a.components.length)
    if(index<0) return null
    componentSlots.set(part,index)
    return actor.actions[index]
}

// Project shared payments in strike order without writing to a combatant or
// consuming RNG. The live action is still rechecked after every real strike.
function projectedOffense(sim,state,actor,action,immediate=false) {
    if (!action?.components?.length) return monsterAttack(actor,action)
    const components=[]
    let budget=actor, charged, projected
    const reserve=part=>{
        if (budget===actor) {
            budget=Object.assign(Object.create(actor),{
                pools:Object.create(actor.pools), actions:[], resourceUses:{}, turnSpellCast:{...actor.turnSpellCast}
            })
            if (state?.srdRegisteredFields) registerFields(state,[budget])
        }
        if (part.consumesSpellSlot && budget.spellSlots===actor.spellSlots) {
            budget.spellSlots=Object.fromEntries(Object.entries(actor.spellSlots).map(([level,slot])=>
                [level,{...slot,pact:slot.pact && {...slot.pact}}]))
        }
        if (part.rechargeKey && part.recharge>0) (charged??=new Set()).add(part.rechargeKey)
        if (part.recharge>0 || (!part.costs?.length && part.uses>0)) {
            const copy=Object.create(part)
            projected??=new Map()
            projected.set(part,copy)
            part=copy
        }
        applyActionCosts(budget,part)
        if (part.srd?.ammunition) payShot(budget,part,recordResourceUse)
    }
    const priced=part=>part.costs?.length || part.uses>0 || part.recharge>0 || part.consumesSpellSlot || part.srd?.ammunition
    if (priced(action)) reserve(action)
    for (const row of action.components) {
        const part=liveComponent(actor,row)
        if (!part || charged?.has(part.rechargeKey) || !sim.isActionAvailable(projected?.get(part) ?? part,state.options,budget,false,true)) continue
        if (immediate && !sim.canActionAffectAnyTarget(state,actor,part)) continue
        components.push(part)
        if (actor.srdSlowed && part.type==="attack") break
        if (priced(part)) reserve(part)
    }
    if (!components.length) return null
    return Object.assign(Object.create(action),{components})
}

function selectActionVariant(action, round, targets, options, state, actor, decision, component=false) {
    if (!action) return null
    if (!action.alternatives.length) {
        // Preserve the seeded tactical stream even for a single variant.
        if (options.useTacticalVariance!==false && options.decisionVariance>0 &&
            getTacticalIntelligence(options,actor)<10) getDecisionRng(state,actor)()
        return action
    }
    const cached=decision.variants?.get(action.alternatives)
    const variants=cached?.variants ?? scoreVariants(action,round,targets,options,decision,actor,component)
    const candidates=[...variants.keys()]
    if (cached || actionAvailable(action,options,actor,false,component)) candidates.unshift(action)
    return chooseWeightedCandidate(candidates, entry => entry===action
        ? cached?.base ?? directedScore(action,round,targets,options,decision) : variants.get(entry), {
        rng: getDecisionRng(state,actor),
        options,
        variance: options.decisionVariance*(1-getTacticalIntelligenceScale(options,actor))
    })?.candidate ?? null
}

function underwaterMiss(water,sim,state,actor,target,action) {
    return water?.ranged && sim.distance(state,actor,target)>(action.srd?.normalRange ?? getActionRangeFeet(action))+.001
}

function predictedAttackMode(actor,target,action,attack,options,decision) {
    const ranged=isRangedAttack(action,attack)
    const mode=getAttackRollMode(actor,target,action,attack,options,null,decision?.turnActor,ranged && decision?.pressure(),decision?.sunlight,decision?.state,decision?.sim,decision)
    if (actor?.activeEffects?.length) mode.attackBonuses=activeBonusFormulas(actor,"attackBonusFormula")
    if (actor?.srd?.berserkerAxe && decision?.state) axeMode(decision,action,mode)
    if (decision?.pack?.(target)) mode.advantage=true
    if (ranged && target.srd?.wards?.catchingShield) mode.rangedAC=rangedArmor(decision?.aimState,target)
    if (action.srd?.weaponEffect?.key==="oathbow") mode.sworn=oathTarget(decision?.aimState,actor,action,target)
    if (options.useAdvantage!==false && (mode.sworn || actor?.srdOath))
        oathMode(decision?.aimState,actor,action,mode,mode.sworn)
    if (ranged && !mode.sworn && options.useAdvantage!==false) {
        const normal=normalDistance(actor,action,normalRangeFeet(action))
        if (normal && !isWithinFeet(actor,target,normal)) mode.disadvantage=true
    }
    return mode
}

function scoreTargetChoice(action, round, target, options = {}, actor = null, state = null,decision,sim=decision?.sim,estimate) {
    const shots=decision && (action.srd?.magicAmmo || action.srd?.preparedAmmo) && previewShots(decision,action)
    const projected=shots || action.srd?.weaponEffect || actor?.srd?.berserkerAxe || decision?.aimState || decision?.sunlight || decision?.mark && isEffectTargetMatched(decision.mark,target) ? decision : undefined
    const base = scoreActionBase(actor ? monsterAttack(actor,action) : action, round, [target], options,projected)
    const maxHP = Math.max(1, toNumber(target?.maxHP, 1))
    const currentHP = Math.max(1, toNumber(target?.currentHP, maxHP) + availableTempHP(target))
    const hpRatio = Math.max(0, Math.min(1, currentHP / maxHP))
    // Preserve direct damage as the floor. A practiced team pays more
    // attention to finishing a turn and interrupting a visible caster.
    const skill=actor ? getTacticalIntelligenceScale(options,actor) : 0
    const finish=Math.min(1,base/currentHP)
    const concentrating=target?.concentration && actor && actor.team!==target.team && state &&
        sim && canSee(decision || {state,sim},actor,target)
    const pressure=.6*finish+.35*(1-hpRatio)+(concentrating ? .5 : 0)
    if (skill && state?.options?.showDecisionReasons && (concentrating || finish===1)) {
        const reason=finish===1 ? "можно добить" : "можно прервать концентрацию"
        state.conditionDecisionReasons?.set(target.id,`${reason} (тактика ${getTacticalIntelligence(options,actor)}/10)`)
    }
    const intel=skill===1 && sim && state && actor.team!==target.team ?
        readOpponent({actor,state,sim,decision},target) : null
    const priority=(1+.4*finish+skill*pressure)*(1+(intel?.threat||0))
    let score=base*priority
    if(actor?.examined && action.type==="attack" && skill)score*=1-.1*skill*(actor.examined.get(target.id)??0)
    if(actor?.provoked && action.type==="attack")score*=Math.max(.2,1+tauntBonus(actor,target)/10)
    if (intel?.legendary && action.type==="save" && !action.tags.includes("saveHalf")) score*=.2
    let cap=Infinity
    const first=shots?.[0] ?? action?.attacks?.[0] ?? action
    let attackPart=state?.srdAntimagic?.size ? fieldStrike(state,actor,action,first,target) : first
    if (action.srd?.weaponEffect) attackPart=weaponStrike(state,actor,action,attackPart,target)
    const rollMode = actor && action.type==="attack" ? predictedAttackMode(actor,target,action,attackPart,options,decision) : null
    if (rollMode) {
        const wand=actor.srd?.warWands && spellAim(state,actor,action,attackPart)
        const obstacle=effectiveCover(actor,action,attackPart,attackCover(coverBetween(state,actor,target),wand))
        const cover=rollMode.sworn && Number.isFinite(obstacle) ? 0 : obstacle
        const bonus=toNumber(attackPart?.attackBonus ?? action?.attackBonus,0)+(wand?.bonus ?? 0)
        const normalChance=attackHitChance(projected ? bonus : attackPart?.attackBonus ?? action?.attackBonus,target,projected && rollMode)
        const shield=Math.max(0,(intel?.shield||0)-temporaryArmor(target))
        const adjusted=bonus-cover-shield
        let followChance
        if (skill && sim && state) {
            const water=state.world?.hasWater && waterAttack(actor,action,attackPart)
            if (underwaterMiss(water,sim,state,actor,target,action)) {
                if (estimate) estimate.uncapped=estimate.value=0
                return 0
            }
            if (options.useAdvantage!==false) {
                if (water?.disadvantage) rollMode.disadvantage=true
                if (actor.srdEffects?.length || target.srdEffects?.length || knows(target,"elusive") || knows(target,"purity-of-spirit")) {
                    const ctx=decision || {sim,state,actor}
                    // A one-roll mark or penalty belongs only to the first
                    // attempt. The later attacks retain ongoing effects.
                    if (action.attacks.length>1) {
                        const later={...rollMode}
                        attackEffectMode(ctx,target,later,{repeat:true})
                        followChance=attackHitChance(adjusted,target,later)
                    }
                    attackEffectMode(ctx,target,rollMode)
                }
            }
        }
        const conditionChance=attackHitChance(adjusted,target,rollMode)
        const routineChance=followChance==null || conditionChance===followChance ? conditionChance :
            followChance+(conditionChance-followChance)/action.attacks.length
        if (normalChance>0) score*=routineChance/normalChance
        if (skill && conditionChance && state && sim && score<currentHP*conditionChance*priority) {
            const extra=expectedWeaponRiders(decision || {sim,state,actor},target,action,attackPart,rollMode)
            if (extra>0) score+=skill*Math.min(extra*conditionChance*priority,currentHP*conditionChance*priority-score)
        }
        // The attack can only remove the hit points still on the sheet.
        // Preserve secondary effects and sequences which can change targets.
        if (estimate && !action.hitSave && !action.conditionPayload && !action.srd?.specialThrow &&
            action.attacks.length<=1 && !action.tags.includes("extraAttack"))
            cap=currentHP*conditionChance
        if (options.useCriticalHits!==false && rollMode.criticalOnHit && !target.srd?.stopCritical) {
            const weaponBonus = criticalDiceAverage(attackPart)
            const smite = availableDivineSmiteAverage(actor,target,state)
            score += (weaponBonus + smite) * conditionChance
            if (state?.options?.showDecisionReasons) {
                state.conditionDecisionReasons ??= new Map()
                state.conditionDecisionReasons.set(target.id, `paralyzed/unconscious melee critical${smite > 0 ? ` + Divine Smite ${formatScore(smite)}` : ""}`)
            }
        }
    }
    if (estimate) {
        estimate.uncapped=score/priority
        estimate.value=Math.min(cap,estimate.uncapped)
    }
    return score
}

function criticalDiceAverage(source) {
    const parts = normalizeDamageParts(source?.damageParts, { formula: source?.damageFormula || "", type: source?.damageType || "" })
    return sum(parts.map(part => {
        const dice = cleanFormula(part.formula).match(/\d*d\d+/gi) ?? []
        return sum(dice.map(averageFormula))
    }))
}

function availableDivineSmiteAverage(actor,target,state) {
    const trained=originRule(actor,"divine-smite")
    if(trained && actor.originSmiteTurn===(state?.srdTurn??0))return 0
    const rider = normalizeRiders(actor?.riders).find(entry => entry.kind === "divine-smite" && entry.trigger === "weapon-hit")
    if (!rider) return 0
    const slotLevel = findAvailableSpellSlotLevel(actor, rider.spellLevel)
    return slotLevel ? averageFormula(divineSmiteDamageFormula(slotLevel, rider, target, trained,trained && smiteOption(oath(actor),target,false))) : 0
}

function chooseWeightedCandidate(candidates = [], scoreFn = () => 0, settings = {}) {
    return rankWeightedCandidates(candidates,scoreFn,settings,true)[0] ?? null
}

function rankWeightedCandidates(candidates = [], scoreFn = () => 0, { rng = null, options = {}, variance = 0 } = {},firstOnly=false) {
    const rows=[]
    let base, best
    // Score all rows before the first random draw, as in the full ranking.
    for (const candidate of candidates) {
        if (!candidate) continue
        const row={candidate,index:rows.length,baseScore:Math.max(0,toNumber(scoreFn(candidate),0))}
        rows.push(row)
        if (!base || row.baseScore>base.baseScore) base=row
    }
    if (!base) return rows
    const active=options.useTacticalVariance===false ? 0 : Math.max(0,toNumber(variance,0))
    for (const row of rows) {
        row.jitterFactor=active>0 ? jitterScore(1,rng,active) : 1
        row.adjustedScore=row.baseScore*row.jitterFactor
        row.changed=false
        if (!best || row.adjustedScore>best.adjustedScore ||
            row.adjustedScore===best.adjustedScore && row.baseScore>best.baseScore) best=row
    }
    best.changed=best.candidate!==base.candidate
    if (best.changed) best.bestBaseName=choiceLabel(base.candidate)
    if (firstOnly) return [best]
    return rows.sort((a,b)=>b.adjustedScore-a.adjustedScore || b.baseScore-a.baseScore || a.index-b.index)
}

function jitterScore(score, rng = null, variance = 0) {
    const random = typeof rng === "function" ? rng : () => 0.5
    const roll = Math.max(0, Math.min(1, toNumber(random(), 0.5)))
    const range = Math.max(0, toNumber(variance, 0))
    return score * (1 + ((roll * 2) - 1) * range)
}

function getDecisionRng(state,actor,risk=false) {
    const streams=state?.teamRng
    if (streams) {
        // Tolerance is a separate setting. Ranking even a single candidate
        // must never reroll a later choice to provoke an opportunity attack.
        const team=actor?.team==="party" ? "party" : "enemy"
        if (risk) return streams[team+"Risk"] ??= createRng(state.options.seed+":risk:"+team,streams.runIndex)
        const actors=streams.actors
        if (!actors) return state.tacticalRng
        let turn=actors.get(actor)
        if (!turn) {
            // Summons join at the end of the roster. Index each one only once.
            for(let i=actors.size;i<state.combatants.length;i++) actors.set(state.combatants[i],{index:i})
            turn=actors.get(actor)
            if (!turn) return state.tacticalRng
        }
        // An unchosen option must not shift an ally's roll or a later round.
        // The roster slot is stable even if a temporary Actor has a random id.
        if (turn.round!==state.round || turn.team!==team) {
            turn.round=state.round
            turn.team=team
            turn.rng=createRng(state.options.seed+":tactical:"+team+":"+turn.index+":"+state.round,streams.runIndex)
        }
        return turn.rng
    }
    if (typeof state?.tacticalRng === "function") return state.tacticalRng
    return typeof state?.rng === "function" ? state.rng : () => 0.5
}

function usesPrimitiveTactics(options = {}, actorOrTeam = "enemy") {
    return getTacticalIntelligence(options, actorOrTeam) <= 1
}

function formatScore(value) {
    return Number.isFinite(value) ? Number(value).toFixed(2).replace(/\.00$/, "") : "0"
}

function formatPercentValue(value) {
    return `${Math.round(Math.max(0, Math.min(1, toNumber(value, 0))) * 100)}%`
}

function formatHpState(combatant = {}) {
    const current = Math.max(0, Math.floor(toNumber(combatant.currentHP, 0)))
    const max = Math.max(0, Math.floor(toNumber(combatant.maxHP, 0)))
    const temp = Math.max(0, Math.floor(toNumber(combatant.tempHP, 0)))
    return `HP ${current}/${max}${temp ? `, temp ${temp}` : ""}`
}

function describeD20Result(result = {}) {
    const rolls = Array.isArray(result.rolls) ? result.rolls : []
    if (rolls.length >= 2) return `${rolls.join("/")} keep ${result.value}`
    return String(result.value ?? rolls[0] ?? 0)
}

function describeAttackBonus(baseAttackBonus = 0, powerAttackPenalty = 0, activeBonusLabel = "") {
    return [
        formatSignedTerm(baseAttackBonus),
        powerAttackPenalty ? formatSignedTerm(powerAttackPenalty) : "",
        activeBonusLabel || ""
    ].filter(Boolean).join(" ")
}

function formatSignedTerm(value) {
    const numeric = toNumber(value, 0)
    return numeric >= 0 ? `+ ${numeric}` : `- ${Math.abs(numeric)}`
}

// Movement and vision affect which attacks are legal, not the damage of
// a legal hit. Leave unfamiliar effects eligible for both Shield and Surge.
const movementAndSight = new Set(["longstrider","fly","darkvision","see-invisibility","true-seeing"])
const mayModifyWeaponHit = effect => !movementAndSight.has(effect.key)

function harmlessWeaponHit(ctx,target,part,extra) {
    const {actor,action}=ctx
    if (!action.tags.includes("weaponAttack") || !part?.damageParts?.length ||
        action.hitSave || part.hitSave || action.conditionPayload || part.conditionPayload ||
        action.srd?.weaponEffect || actor.riders?.length || actor.srdEffects?.some(mayModifyWeaponHit) ||
        actor.srd?.monster?.charge || knows(actor,"stunning-strike") || knows(actor,"improved-divine-smite")) return false
    if (action.srd && Object.keys(action.srd).some(k=>k!=="throwRange" && k!=="ammunition" && k!=="normalRange" && k!=="thrownPool" && k!=="weaponBonus")) return false
    const magic=magicalAttack(part) || magicalAttack(action), material=attackMaterial(part) || attackMaterial(action)
    const blocked=p=>p.type && immuneToDamage(target,p.type,p.magical??magic,p.material||material)
    return part.damageParts.every(blocked) && (!extra?.length || extra.every(blocked)) &&
        !hasSecondaryHitEffect(ctx,target,part)
}

function averageDamageAgainstTargets(source, targets = [], options = {}, targetCount = 1, fallback = null) {
    const sourceType = source?.type ?? ""
    const defaultFormula = ["reaction", "effect", "heal", "control"].includes(sourceType) ? "" : "1d6"
    const parts = normalizeDamageParts(source?.damageParts, {
        formula: source?.damageFormula || defaultFormula,
        type: source?.damageType ?? ""
    })
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (!targetList.length || options?.useResistances === false) return averageDamageParts(parts) * Math.max(1, targetCount)

    const magical=magicalAttack(source) || magicalAttack(fallback)
    const material=attackMaterial(source) || attackMaterial(fallback)
    const scores = targetList
        .map(target => sum(parts.map((part,i) => adjustDamageForTraits(averageFormula(part.formula), part.type, target,
            part.magical??magical,part.material||material,!i && source.vorpal && part.type==="slashing"))))
        .sort((left, right) => right - left)

    return sum(scores.slice(0, Math.max(1, targetCount)))
}

function expectedDamageAgainstTargets(action, targets = [], options = {}, targetCount = 1,decision) {
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (action?.type === "attack") {
        const attacks = decision && (action.srd?.magicAmmo || action.srd?.preparedAmmo) ? previewShots(decision,action) :
            action.attacks?.length ? action.attacks : [action]
        const limit=decision ? Math.min(attacks.length,decision.actor.srdSlowed ? 1 : shotsLeft(decision.actor,action)) : attacks.length
        let value=0
        for (let i=0;i<limit;i++) value+=expectedAttackDamageAgainstTargets(action,attacks[i],targetList,options,decision,i?0:limit)
        return value
    }

    if (action?.type === "save") return expectedSaveDamageAgainstTargets(action, targetList, options, targetCount)
    return averageDamageAgainstTargets(action, targetList, options, targetCount)
}

function specialThrowScore(decision,action,target,hit,options) {
    const {actor,state,sim}=decision
    const weapon=action.srd.weaponEffect
    const lightning=action.srd.specialThrow==="lightning"
    const check={saveAbility:lightning?"dex":"con",saveDC:weapon.dc,srd:{magical:true}}
    const amount=lightning ? averageFormula(weapon.line) : conditionTacticalValue("stunned")
    let score=0
    for (const t of throwArea({sim,state,actor,action},target,true)) {
        if (!lightning && (t.conditionImmunities?.includes("stunned") || hasCondition(t,"stunned"))) continue
        const saved=saveSuccessChance(check,t,options)
        const value=lightning ? (options.useResistances===false ? amount : adjustDamageForTraits(amount,"lightning",t,true))*
            (t.srd?.evasion ? (1-saved)/2 : 1-saved/2) : amount*(1-saved)*hit
        score+=value*(t.team===opposingTeam(actor.team) ? 1 : t===actor ? -1.5 : -1)
    }
    return score
}

function expectedAttackDamageAgainstTargets(action, attack, targets = [], options = {},decision,attempts) {
    const weapon=action.srd?.weaponEffect
    const field=decision?.aimState?.srdAntimagic?.size
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (!targetList.length) return averageDamageAgainstTargets(
        field ? fieldStrike(decision.aimState,decision.actor,action,attack) : attack, [], options, 1)

    const scores = targetList
        .map(target=>{
            const effective=field ? fieldStrike(decision.aimState,decision.actor,action,attack,target) : attack
            const part=weapon ? weaponStrike(decision?.aimState,decision?.actor,action,effective,target) : effective
            const mode=decision && predictedAttackMode(decision.actor,target,action,part,options,decision)
            let value=averageDamageAgainstTargets(part,[target],options,1,action)
            let onTwenty=0
            if (action.srd?.weaponEffect) {
                const extra=weaponRider(decision?.actor,action,part,target,decision?.aimState)
                const twenty=naturalBlade(decision?.actor,action,target,decision?.aimState)
                if (twenty) {
                    const damage=averageFormula(twenty.formula)
                    onTwenty=d20Chance(20,mode,true)*(options.useResistances===false ? damage :
                        adjustDamageForTraits(damage,twenty.type,target,true,undefined,twenty.ignoreResistance))
                }
                if (extra) {
                    const damage=averageFormula(extra.formula)
                    value+=options.useResistances===false ? damage : adjustDamageForTraits(damage,extra.type,target,true)
                }
            }
            const mark=decision?.mark
            if (mark?.weaponDamageParts?.length && !effectSuppressed(decision.actor,mark,target) && isEffectTargetMatched(mark,target) && isWeaponAttackAction(action,attack)) {
                for (const part of mark.weaponDamageParts) {
                    const damage=averageFormula(part.formula)
                    value+=options.useResistances===false ? damage : adjustDamageForTraits(damage,
                        part.type || rageDamageType(action,attack),target,part.magical ?? (magicalAttack(attack) || magicalAttack(action)),
                        part.material || attackMaterial(attack) || attackMaterial(action))
                }
            }
            const check=action.hitSave
            if (check && monsterSaveApplies(check,target)) {
                const success=saveSuccessChance({saveDC:check.dc,saveAbility:check.ability,damageParts:check.damageParts},target,options,check.condition)
                if (check.damageParts.length) value+=averageDamageAgainstTargets(check,[target],options,1,action) *
                    (1-success*(check.half ? .5 : 1))
                if (check.condition && !resistsCondition(decision?.actor,target,check.condition) && !hasCondition(target,check.condition))
                    value+=conditionTacticalValue(check.condition)*(1-success)
            }
            const wand=decision?.aimState && spellAim(decision.aimState,decision.actor,action,attack)
            const hit=attackHitChance((part?.attackBonus ?? action?.attackBonus)+(wand?.bonus ?? 0),target,mode)
            let score=onTwenty+value*hit
            if (decision?.state && action.srd?.specialThrow) score+=specialThrowScore(decision,action,target,hit,options)
            if (attempts && weapon?.key==="dagger-of-venom" && coating(decision?.actor,action.sourceId) &&
                magicInReach(decision?.aimState,decision?.actor,target)) {
                const chance=1-saveSuccessChance({saveDC:weapon.dc,saveAbility:"con",damageType:"poison",
                    srd:{magical:true}},target,options)
                const average=averageFormula(weapon.formula)
                const damage=options.useResistances===false ? average : adjustDamageForTraits(average,"poison",target,true)
                // One dose is lost at the first hit, including an extra attack.
                score+=(1-(1-hit)**attempts)*chance*damage
            }
            return score
        })
        .sort((left, right) => right - left)

    return scores[0] ?? 0
}

function expectedSaveDamageAgainstTargets(action, targets = [], options = {}, targetCount = 1) {
    const targetList = Array.isArray(targets) ? targets.filter(Boolean) : []
    if (!targetList.length) return averageDamageAgainstTargets(action, [], options, targetCount)

    const saveHalf = Array.isArray(action?.tags) && action.tags.includes("saveHalf")
    const scores = targetList
        .map(target => {
            const baseDamage = averageDamageAgainstTargets(action, [target], options, 1)
            const successChance = saveSuccessChance(action, target, options)
            const failChance = 1 - successChance
            return baseDamage * (failChance + (saveHalf ? successChance * 0.5 : 0))
        })
        .sort((left, right) => right - left)

    return sum(scores.slice(0, Math.max(1, targetCount)))
}

// Count the faces of a single bonus die (e.g. Bless) without touching the
// battle RNG. Keep compound formulas as a bounded estimate for the planner.
function bonusChance(required,mode,attack,formulas) {
    if (!formulas?.length) return d20Chance(required,mode,attack)
    if (formulas.length===1 && /^1?d(4|6|8|10|12|20)$/i.test(formulas[0])) {
        const sides=Number(formulas[0].split(/d/i)[1])
        let total=0
        for (let i=1;i<=sides;i++) total+=d20Chance(required-i,mode,attack)
        return total/sides
    }
    let bonus=0
    for (const formula of formulas) bonus+=formulaValue(formula) || 0
    return d20Chance(required-bonus,mode,attack)
}

function attackHitChance(attackBonus, target, mode) {
    return bonusChance(getArmorClass(target,mode?.rangedAC)-toNumber(attackBonus,0),mode,true,mode?.attackBonuses)
}

function saveSuccessChance(action, target, options = {},condition) {
    const ability = action?.saveAbility || "dex"
    const bonus = getSaveBonus(target,ability)
    const dc = toNumber(action?.saveDC, 12)
    const mode=getSaveRollMode(target,ability,options)
    if (options.useAdvantage!==false && (wardSave(target,action) ||
        target?.srd?.monster?.magicResistance && magicalCondition(action) ||
        target?.srd?.monster?.duergarResilience && duergarSave(action,condition))) mode.advantage=true
    return bonusChance(dc-bonus,mode,false,target?.activeEffects?.length && activeBonusFormulas(target,"saveBonusFormula",ability))
}

function actionAvailable(action, options, actor = null, familiarOrder = false, component = false) {
    if(actor?.srdLaw && action.tags?.includes("spell") && actor.srdLaw("spell-"+(action.spellLevel||0)))return false
    if (action?.actionSlot==="legendary" && actor && action.legendaryCost>actor.legendaryActionsRemaining) return false
    if (action?.components?.length && actor && !action.components.some(c=>{
        const part=liveComponent(actor,c)
        return part && actionAvailable(part,options,actor,familiarOrder,component)
    })) return false
    if (actor?.srdFamiliarOf && (!familiarOrder || actor.droneScout) && action.type==="attack") return false
    if(action?.srd?.emptyFallback && actor?.srd?.magazines?.some(g=>!actor.srdDropped?.has(g.id) &&
        !g.spent && !g.jammed && actor.pools[g.key]>=g.cost && (!g.payload || g.payload[0])))return false
    if(actor && action?.srd?.magazine!=null && !gunReady(actor,action))return false
    if (action?.srd?.ammunition && shotsLeft(actor,action)<1) return false
    if (!component && limitedActions(actor) && actor.turnSpellCast && (actor.bonusSpent || !hasActionAvailable(actor))) return false
    if (action?.actionSlot==="bonus" && (actor?.bonusSpent || actor?.originBonuses && repeatedBonus(actor,action))) return false
    if(action.srd?.reverse && (actor?.reverseWeapon!==action.sourceId || !originRule(actor,"backswing")))return false
    if(action.srd?.haftBonus && (actor?.poleAttack!==action.sourceId ||
        !actor?.srd?.origins?.rules["polearm-master"]?.some(r=>r.mode==="butt")))return false
    if(action.srd?.crossbowBonus && (!actor?.originOneHand || !originRule(actor,"crossbow-expert")))return false
    if (actor && (action.srd?.key==="mace-of-terror" || action.srd?.specialThrow || action.srd?.key==="coat-venom" || action.srd?.key==="adjust-hood" || action.srd?.key==="wings-of-flying" || action.srd?.dose?.kind==="climbing") && !hasActionAvailable(actor)) return false
    if (action?.tags?.includes("offhand") && (actor?.dualStarted || !actor?.srdOffhandReady || actor.srdOffhandReady!==action.srd?.mainHand ||
        action.sourceId===action.srd.mainHand && !actor.srdOffhandPair)) return false
    if (action?.executable !== true || (actor && !srdAllowed(actor,action,component))) return false
    if (action.disabled === true || !canUseActionWithTurnSpellRule(actor, action)) return false
    if (actor && action.srd?.metamagic === "twinned-spell" && action.consumesSpellSlot) {
        action = priceTwinnedSpell(action, findAvailableSpellSlotForAction(actor, action))
        if (!action) return false
    }
    if (actor && toggledGear(action.srd?.key)) {
        if (actor.srdMobilityBlocked || !validMobility(actor,action)) return false
        action=gearPrice(actor,action)
    }
    if(action.srd?.deathTouch && !actor?.pools?.[originRule(actor,"lay-on-hands")?.resource])return false
    if (!canPay(actor, action) || (!action.costs?.length && action.uses > 0 && !isRechargeAction(action) && action.usesRemaining <= 0)) return false
    if (options.useRecharge && action.recharge > 0 && action.rechargeCharged === false) return false
    if (action.consumesSpellSlot && actor && !hasAvailableSpellSlotForAction(actor, action)) return false
    if (action.srd?.eminence && actor && !eminenceSlot(actor,action)) return false
    return true
}

function isRechargeAction(action) {
    return (action?.recharge ?? 0) > 0
}

function isTurnAction(action) {
    return !["legendary", "mythic", "reaction", "lair"].includes(action?.actionSlot)
}

function isActionForSlot(action, slot = "action") {
    const actionSlot = action?.actionSlot || "action"
    if (slot === "action") return actionSlot === "action"
    if (slot === "bonus") return actionSlot === "bonus"
    return isTurnAction(action)
}

function canUseActionInTurnSlot(action, slot = "action", { afterAction = null, phase = "main" } = {}) {
    if (slot !== "bonus" || action?.type === "srd") return true
    if (action?.type === "heal") return !isTemporaryHpAction(action)
    if (action?.type === "effect") return phase === "preAction"
    if (action?.type !== "attack") return false
    if (action.srd?.originKey==="hungry-jaws" || action.tags.includes("speedAttack")) return true
    if (phase !== "postAction") return false
    if (!afterAction) return false
    return isImmediateBonusAttack(action, afterAction)
}

function canPlanRecovery(state,actor) {
    return (knows(actor,"heal") || knows(actor,"mass-heal")) && !actor.srdCasting &&
        !state.turn?.direction && hasActionAvailable(actor) && !usesDirectTactics(state.options,actor)
}

function deferForRecovery(sim,state,actor,bonus,score) {
    const key=bonus.srd?.key
    if (key!=="healing-word" && key!=="mass-healing-word" && key!=="spiritual-weapon" ||
        !bonus.consumesSpellSlot || bonus.srd.follow || bonus.srd.metamagic ||
        bonus.tags.includes("magicItem") || !canPlanRecovery(state,actor)) return false
    // The main action still chooses afresh after movement. Never let this
    // earlier sight check remove another creature's Hide.
    const world=state.world
    const view=world?.previewSight ? Object.create(state,{world:{value:
        Object.create(world,{canSee:{value:world.previewSight}})}}) : state
    const decision={urgentHealing:new Set()}
    for (const action of actor.actions) {
        if (action.type!=="srd" || action.srd?.key!=="heal" && action.srd?.key!=="mass-heal" ||
            !sim.isActionAvailable(action,state.options,actor)) continue
        const value=srdActionScore({sim,state:view,actor,action,decision})
        if (value>score && decision.urgentHealing.has(action)) {
            if (state.options.showDecisionReasons)
                sim.logReasoning(state,`${actor.name} · откладывает ${bonus.name} ради лечения тяжёлой раны (${action.name})`)
            return true
        }
    }
    return false
}

function reserveForMainSpell(sim,state,actor,bonus,planning) {
    if (!hasActionAvailable(actor) || bonus.type==="heal" || srdRule(bonus.srd?.key)?.family==="heal" || bonus.srd?.recall ||
        !bonus.tags.includes("spell") || usesPrimitiveTactics(state.options,actor)) return false
    if (actor.srdCasting) return isCalling(actor.srdCasting.action.srd?.key)
    if (actor.concentration || state.round>=state.options.maxRounds) return false
    return actor.actions.some(action=>action.type==="srd" &&
        (isCalling(action.srd?.key) || action.srd?.key==="tree-stride") &&
        !action.srd.follow && action.tags.includes("spell") && isActionForSlot(action,"action") &&
        sim.isActionAvailable(action,state.options,actor) &&
        srdActionScore({sim,state,actor,action,planning})>(action.srd.key==="tree-stride"?srdRule(action.srd.key).score:0))
}

function canUseActionWithTurnSpellRule(actor,action){
    return allowedSpellTiming(actor,action) || extendMagic(actor,action)
}

function allowedSpellTiming(actor, action) {
    const state = actor?.turnSpellCast
    if (!state || (!action?.tags?.includes("spell") && !action?.consumesSpellSlot)) return true
    const slot = action.actionSlot || "action"
    if (slot === "bonus") return !state.actionLeveled && !state.reactionSpell && !state.bonusSpell
    return !state.bonusSpell || (slot === "action" && !action.spellLevel && !(action.srd?.castTurns > 1))
}

function recordTurnSpellCast(actor, action) {
    const state = actor?.turnSpellCast
    if (!state || (!action?.tags?.includes("spell") && !action?.consumesSpellSlot)) return
    const slot = action.actionSlot || "action"
    if (actor.srd?.origins?.rules["bonus-spell-limit"] && !allowedSpellTiming(actor,action))extendMagic(actor,action,true)
    if (slot === "bonus") state.bonusSpell = true
    else if (slot === "reaction") state.reactionSpell = true
    else if (action.spellLevel > 0 || action.srd?.castTurns > 1) state.actionLeveled = true
}

function isLeveledSpellAction(action) {
    if (!action) return false
    const tags = Array.isArray(action.tags) ? action.tags.map(tag => String(tag).toLowerCase()) : []
    const isSpell = tags.includes("spell") || action.consumesSpellSlot === true
    return isSpell && clampInteger(action.spellLevel, 0, 9, 0) > 0
}

function isMistyStepAction(action) {
    if (!action) return false
    const tags = Array.isArray(action.tags) ? action.tags.map(tag => String(tag).toLowerCase()) : []
    const kind = String(action.effect?.kind ?? "").toLowerCase()
    const name = String(action.name ?? action.sourceName ?? "").toLowerCase()
    return kind === "misty-step" || tags.includes("misty-step") || name.includes("misty step") || name.includes("туманный шаг")
}

function isImmediateBonusAttack(action, afterAction = null) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    const name = String(action?.sourceName || action?.name || "").toLowerCase()
    if (name.includes("spiritual weapon") || name.includes("духовное оружие")) return true

    if (tags.includes("weapon") || tags.includes("weaponAttack")) {
        const afterAttack = (afterAction?.attacks ?? [afterAction]).find(Boolean)
        return isWeaponAttackAction(afterAction, afterAttack)
    }

    if (tags.includes("spell") && action?.consumesSpellSlot) return false

    return !tags.includes("spell")
}

function rollTypedDamage(roller, source, fallback, target, options, { critical = false, multiplier = 1 } = {}) {
    const parts = normalizeDamageParts(source?.damageParts, {
        formula: source?.damageFormula || fallback?.damageFormula || "1d6",
        type: source?.damageType ?? fallback?.damageType ?? ""
    })

    return sum(parts.map(part => {
        const rolled = Math.floor(roller.roll(part.formula, { critical }) * multiplier)
        return options?.useResistances === false ? rolled : adjustDamageForTraits(rolled, part.type, target,magicalAttack(fallback),attackMaterial(fallback))
    }))
}

function describeRolledDamage(parts = []) {
    return (parts ?? [])
        .map(part => `${part.amount} ${part.type || "damage"}${part.formula ? ` (${part.formula})` : ""}`)
        .join(" + ") || "0 damage"
}

function describeAdjustedDamage(parts = []) {
    return (parts ?? [])
        .map(part => {
            const label = `${part.adjusted} ${part.type || "damage"}`
            return part.adjusted === part.amount ? label : `${label} (from ${part.amount})`
        })
        .join(" + ") || "0 damage"
}

function hasAvailableSpellSlot(actor, minimumLevel = 1) {
    return findAvailableSpellSlotLevel(actor, minimumLevel) > 0
}

function actionSupportsUpcast(action) {
    if (action?.reaction?.kind==="absorb-elements") return true
    if (action?.type === "srd" || action?.srd?.key && action.tags?.includes("spell")) return true
    return action?.effect?.upcastTargets === true
}

export function findAvailableSpellSlotForAction(actor, action) {
    const level = clampInteger(action?.spellLevel, 1, 9, 1)
    if (action?.srd?.pactOnly) {
        for (let i = level; i <= 5; i++) if (actor.spellSlots?.[i]?.pact?.value > 0) return i
        return 0
    }
    if (clampInteger(actor?.spellSlots?.[level]?.value, 0, 99, 0) > 0) return level
    if (actionSupportsUpcast(action)) return findAvailableSpellSlotLevel(actor,level)
    for (let i=level+1;i<=9;i++) if(actor.spellSlots?.[i]?.pact?.value>0) return i
    return 0
}

function hasAvailableSpellSlotForAction(actor, action) {
    return findAvailableSpellSlotForAction(actor, action) > 0
}

// Keep the legacy total at each level, with Pact Magic as an identified subset.
function spendSlotAt(actor,level) {
    const slot=actor.spellSlots[level]
    if (slot.pact?.value>0) slot.pact.value--
    else if(actor.burnSlots)spendBurn(actor,level)
    slot.value=Math.max(0,slot.value-1)
    return level
}

function consumeSpellSlotForAction(actor, action) {
    const level = findAvailableSpellSlotForAction(actor, action)
    if (!level) return 0
    return spendSlotAt(actor,level)

}

function findAvailableSpellSlotLevel(actor, minimumLevel = 1) {
    const level = clampInteger(minimumLevel, 1, 9, 1)
    for (let current = level; current <= 9; current += 1) {
        if (clampInteger(actor?.spellSlots?.[current]?.value, 0, 99, 0) > 0) return current
    }
    return 0
}

function consumeSpellSlot(actor, minimumLevel = 1) {
    const level = findAvailableSpellSlotLevel(actor, minimumLevel)
    if (!level) return 0
    return spendSlotAt(actor,level)

}

function estimateMistyStepSlotCost(action) {
    const level = clampInteger(action?.spellLevel, 1, 9, 2)
    return 10 + (level * 10)
}

function applyActionCosts(actor,action,covered=0) {
    let consumedSpellSlot = 0
    if (action.consumesSpellSlot) consumedSpellSlot = covered || consumeSpellSlotForAction(actor, action)
    else if (action.srd?.eminence) {
        const level=eminenceSlot(actor,action)
        if (level) consumedSpellSlot=spendSlotAt(actor,level)
    }
    if (consumedSpellSlot && !covered) recordResourceUse(actor, `Ячейка ${consumedSpellSlot} ур.`)
    if (action.costs?.length) {
        const priced = action.srd?.metamagic === "twinned-spell" ? priceTwinnedSpell(action, consumedSpellSlot) : action
        payCosts(actor, priced, recordResourceUse)
    }
    else if (!consumedSpellSlot && action.consumesResource) recordResourceUse(actor, action.resourceLabel || action.sourceName || action.name || "Ресурс")
    recordTurnSpellCast(actor, action)
    if (!action.costs?.length && action.uses > 0 && !isRechargeAction(action)) action.usesRemaining = Math.max(0, action.usesRemaining - 1)
    if (action.recharge > 0) {
        action.rechargeCharged = false
        if(action.rechargeKey) for(const other of actor.actions) if(other.rechargeKey===action.rechargeKey) other.rechargeCharged=false
    }
    return consumedSpellSlot && actor.srd?.origins?.rules["strong-magic"]?
        strongSlot(actor,action,consumedSpellSlot,true):consumedSpellSlot
}

function recordResourceUse(actor, label, amount = 1) {
    actor.resourcesUsed += amount
    actor.resourceUses ??= {}
    actor.resourceUses[label] = (actor.resourceUses[label] ?? 0) + amount
}

function getLegendaryActionBudget(combatant) {
    const resource = (combatant.resources ?? []).find(entry => entry.id === "legact" || entry.id === "legendary")
    const max = clampInteger(resource?.max ?? resource?.value, 0, 20, 0)
    if (max > 0) return max
    return combatant.actions?.some(action => action.actionSlot === "legendary") ? 3 : 0
}

function scoreHealingAction(action) {
    let score = action.averageHealing
    if (action.actionSlot === "bonus") score += 1000
    return score
}

function chooseHealingTargets(state, actor, action) {
    return getHealingTargetCandidates(state, actor, action)
        .map(target => ({
            target,
            evaluation: evaluateHealingTarget(action, actor, target, state)
        }))
        .sort((left, right) =>
            rescueUrgency(right.target)-rescueUrgency(left.target) ||
            right.evaluation.score - left.evaluation.score
            || distanceBetweenCombatantsFeet(actor, left.target) - distanceBetweenCombatantsFeet(actor, right.target)
        )
        .map(entry => entry.target)
}

function getHealingTargetCandidates(state, actor, action) {
    if(action?.srd?.alchemy && !maySwallow(actor,action))return []
    if (action?.targetMode==="self") return fighting(actor) && actor.currentHP<actor.maxHP &&
        canRegainHP(actor) && srdCanTarget(actor,actor,action) ? [actor] : []
    const fallen = (state?.combatants ?? [])
        .filter(target => target.engaged !== false && target.team === actor.team && target.currentHP <= 0 && canRegainHP(target) && srdCanTarget(actor,target,action) && legal(state,actor,target,action))
        .filter(target => action?.range === undefined || action.range <= 0 || isWithinFeet(actor, target, getActionRangeFeet(action)))
    if (!fallen.length && action?.tags?.includes("potion") && canRegainHP(actor) && actor.currentHP>0 && actor.currentHP<=actor.maxHP/4) return [actor]
    return fallen
}

function evaluateHealingAction(action, actor, state, { slot = action?.actionSlot ?? "action", targets } = {}) {
    const rows = (targets ?? getHealingTargetCandidates(state, actor, action))
        .map(target => ({
            target,
            ...evaluateHealingTarget(action, actor, target, state)
        }))
        .sort((left, right) => rescueUrgency(right.target)-rescueUrgency(left.target) || right.score-left.score)
    const best = rows[0] ?? null
    const slotCost = slot === "bonus"
        ? bestBonusActionOpportunityCost(actor, state, action)
        : bestImmediateActionExpectedDamage(actor, aliveOpponentsFor(state, actor), state?.options ?? {})
    const score = Math.max(0, (best?.score ?? 0) - slotCost)
    return {
        score,
        target: best?.target ?? null,
        appliedHealing: best?.appliedHealing ?? 0,
        turnValue: best?.turnValue ?? 0,
        canActBeforeEnemy: best?.canActBeforeEnemy === true,
        slotCost,
        rows
    }
}

function evaluateHealingTarget(action, actor, target, state) {
    const averageHealing = averageFormula(action?.healingFormula || "1d6")
    const appliedHealing = Math.max(0, Math.min(averageHealing, healableHP(target)))
    const canActBeforeEnemy = target.currentHP <= 0 && canActBeforeNextEnemy(state, actor, target)
    const turnValue = canActBeforeEnemy
        ? bestImmediateActionExpectedDamage(target, aliveOpponentsFor(state, actor), state?.options ?? {})
        : 0
    const resourcePenalty = action?.consumesResource ? Math.min(50, appliedHealing * 0.25) : 0
    const downedMultiplier = target.currentHP <= 0 ? 2 : 0.5
    const score = Math.max(0, (appliedHealing * downedMultiplier) + (turnValue * 4) - resourcePenalty)
    return {
        score,
        appliedHealing,
        turnValue,
        canActBeforeEnemy,
        resourcePenalty
    }
}

function bestBonusActionOpportunityCost(actor, state, healingAction) {
    const enemies = aliveOpponentsFor(state, actor)
    return Math.max(0, ...actor.actions
        .filter(action => action !== healingAction)
        .filter(action => action.disabled !== true && action.actionSlot === "bonus" && action.type !== "heal")
        .filter(action => !action.consumesSpellSlot || hasAvailableSpellSlotForAction(actor, action))
        .map(action => action.type === "effect"
            ? evaluateEffectAction(action, actor, aliveAlliesFor(state, actor), enemies, state?.options ?? {}).score
            : scoreAction(action, state?.round ?? 1, enemies, state?.options ?? {},undefined,actor)))
}

function activeParticipant(entry) {
    return entry.engaged!==false && entry.team!=="neutral" && !entry.dead &&
        !entry.excluded && !entry.srdIsolated && !entry.srdBanished
}

function canActBeforeNextEnemy(state, actor, target) {
    const order = [...(state?.combatants ?? [])]
        .filter(entry => activeParticipant(entry) && (entry.currentHP > 0 || entry === target))
        .sort((left, right) => right.initiative - left.initiative)
    const actorIndex = order.indexOf(actor)
    const targetIndex = order.indexOf(target)
    if (actorIndex < 0 || targetIndex < 0) return false

    for (let step = 1; step <= order.length; step += 1) {
        const entry = order[(actorIndex + step) % order.length]
        if (entry === target) return true
        if (entry.team !== actor.team && entry.currentHP > 0 && !entry.dead) return false
    }
    return false
}

function aliveOpponentsFor(state, actor) {
    return (state?.combatants ?? []).filter(entry => entry.team !== actor.team && entry.currentHP > 0 && activeParticipant(entry))
}

function aliveAlliesFor(state, actor) {
    return (state?.combatants ?? []).filter(entry => entry.team === actor.team && (entry===actor || !actor.srdUncontrolled && !entry.srdUncontrolled) && entry.currentHP > 0 && activeParticipant(entry))
}

function describeHealingEvaluation(action, evaluation = null) {
    if (!evaluation) return `${choiceLabel(action)} 0`
    const target = evaluation.target?.name ?? "no target"
    return `${choiceLabel(action)} ${formatScore(evaluation.score)} -> ${target}; heal ${formatScore(evaluation.appliedHealing)}, turn ${formatScore(evaluation.turnValue)}, cost ${formatScore(evaluation.slotCost)}${evaluation.canActBeforeEnemy ? "" : ", enemy before turn"}`
}

function rollActiveFormulaBonus(formulas = [], roller) {
    const parts = formulas
        .map(formula => cleanFormula(formula))
        .filter(Boolean)
        .map(formula => ({
            formula,
            amount: Math.floor(roller.roll(formula))
        }))
    const total = sum(parts.map(part => part.amount))
    return {
        total,
        label: parts.length ? ` + ${parts.map(part => `${part.amount} [${part.formula}]`).join(" + ")}` : ""
    }
}

function getEffectTargetMode(action, effect = action?.effect ?? {}) {
    const explicitEffectMode = cleanFormula(effect?.targetTeam || effect?.targetMode || "")
    if (explicitEffectMode) return explicitEffectMode

    const actionMode = cleanFormula(action?.targetMode ?? "")
    if (action?.type === "effect") {
        const kind = cleanFormula(effect?.kind ?? "")
        if (kind === "rage" || kind === "misty-step") return "self"
        if (!actionMode || actionMode === "lowestHP") return "self"
    }

    return actionMode || "self"
}

function effectLabelOrActionName(action) {
    const label = cleanFormula(action?.effect?.label ?? "")
    const kind = cleanFormula(action?.effect?.kind ?? "")
    return label && label !== kind ? label : (action?.name ?? kind)
}

function hasSustainedCasterEffect(combatant, effect = {}, combatants = []) {
    const normalized = normalizeActiveEffect(effect)
    if (!normalized.kind || normalized.stackable) return false
    const id=normalized.concentration && combatant?.concentration?.id
    if (id && combatants.some(t=>!t.dead && t.currentHP>0 && t.activeEffects?.some(e=>
        e.kind===normalized.kind && e.concentrationId===id && e.concentrationOwnerId===combatant.id))) return true

    const active = normalizeActiveEffects(combatant?.activeEffects)
        .find(entry => entry.kind === normalized.kind && (!entry.casterId || entry.casterId === combatant?.id))
    if (!active) return false
    if (!active.targetId) return true

    const target = combatants.find(entry => entry?.id === active.targetId)
    return Boolean(target && target.currentHP > 0 && !target.dead)
}

function shouldUseEffectAction(combatant, action, enemies = [], allies = [combatant]) {
    const effect = action?.effect
    if (!effect?.kind) return false
    if (effect.kind === "misty-step" || isMistyStepAction(action)) return false
    if(effect.kind==="hex" && combatant.concentration?.hex)return false
    if (effect.kind==="hunters-mark" && combatant.concentration?.mark) return false
    if ((effect.concentration || effect.kind==="rage") && combatant.concentration &&
        (combatant.srdCasting || combatant.srdFollowers?.size &&
        [...combatant.srdFollowers].some(e=>e.concentrationId===combatant.concentration.id))) return false
    if (hasSustainedCasterEffect(combatant, effect, [...allies, ...enemies])) return false
    const mode = getEffectTargetMode(action, effect)
    if (mode === "self" && hasActiveEffect(combatant, effect.kind)) return false
    if ((mode === "ally" || mode === "allies") && !allies.some(ally => !hasActiveEffect(ally, effect.kind))) return false
    if (effect.kind === "rage") {
        if (!enemies.length) return false
        return hasRageEligibleAttack(combatant)
    }
    return true
}

function scoreEffectAction(action, combatant, enemies = [], options = {}) {
    return evaluateEffectAction(action, combatant, [combatant], enemies, options).score
}

const blessRisk={drop:estimateOneTurnDropRisk,concentration:estimateConcentrationBreakRisk}

function evaluateEffectAction(action,combatant,allies=[combatant],enemies=[],options={},recipients=null,forecast=null) {
    const effect=action?.effect ?? {}
    const targets=recipients ?? getEffectTargetCandidates(action,combatant,allies,enemies)
    if (!targets.length) return { score: 0, target: null, futureGain: 0, riskPenalty: 0, targetDropRisk: 0, concentrationBreakRisk: 0, rows: [] }

    if (isRecurringTempHpAuraEffect(effect)) {
        return evaluateRecurringTempHpAuraAction(action, combatant, allies, enemies, options)
    }

    if (effect.kind === "rage") {
        const attackCount = countRageEligibleAttacks(combatant)
        const resistanceScore = enemies.length ? 20 : 0
        const score = 1000 + (toNumber(effect.damageBonus, 0) * Math.max(1, attackCount) * 10) + resistanceScore
        return { score, target: combatant, futureGain: score - 1000, riskPenalty: 0, targetDropRisk: 0, concentrationBreakRisk: 0, rows: [] }
    }

    const extra=forecast && effect.upcastTargets ? Math.max(0,forecast.sim.effectiveSlot(combatant,action)-action.spellLevel) : 0
    const count = getEffectTargetCount(action, effect)+extra
    const rows = forecast ? blessingRows(forecast.sim,forecast.state,combatant,action,targets,enemies,blessRisk) : targets
        .map(target => evaluateEffectOnTarget(action, combatant, target, enemies, options))
        .sort((left, right) => right.score - left.score)
    const selected = rows.slice(0, Math.min(count, rows.length))
    const concentrationSwitchPenalty = estimateConcentrationSwitchPenalty(action, combatant, allies, enemies, options)
    const rawScore = selected.length > 1
        ? sum(selected.map(row => row.score))
        : selected[0]?.score ?? 0
    const score = Math.max(0, rawScore - concentrationSwitchPenalty)

    return {
        score,
        target: selected[0]?.target ?? null,
        futureGain: sum(selected.map(row => row.futureGain)),
        riskPenalty: sum(selected.map(row => row.riskPenalty)) + concentrationSwitchPenalty,
        targetDropRisk: Math.max(0, ...selected.map(row => row.targetDropRisk)),
        concentrationBreakRisk: Math.max(0, ...selected.map(row => row.concentrationBreakRisk)),
        concentrationSwitchPenalty,
        rows
    }
}

function evaluateEffectOnTarget(action, caster, target, enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    const baseScore = effectBaseScore(action, caster, target, enemies)
    const benefitTarget = effect.applyToCaster ? caster : target
    const futureGain = estimateFutureEffectDamageGain(action, benefitTarget, enemies, options, caster)
    const concentrationBreakRisk = effect.concentration ? estimateConcentrationBreakRisk(caster, enemies, options) : 0
    const targetDropRisk = estimateOneTurnDropRisk(target, enemies, options)
    const riskPenalty = estimateEffectRiskPenalty(action, caster, target, enemies, options, { futureGain, concentrationBreakRisk, targetDropRisk })
    const score = Math.max(0, baseScore + futureGain - riskPenalty)

    return {
        target,
        score,
        baseScore,
        futureGain,
        riskPenalty,
        concentrationBreakRisk,
        targetDropRisk
    }
}

function effectBaseScore(action, caster, target, enemies = []) {
    const effect = action?.effect ?? {}
    if (effect.kind === "bless") return 900 + scoreEffectTarget(target, effect)
    if (effect.kind === "haste") return 500
    if (effect.kind === "greater-invisibility") return 480
    if (effect.kind === "tensers-transformation") return 450 + (effect.tempHpFormula ? 80 : 0)
    if (effect.kind === "twilight-sanctuary") return 1000
    if (effect.kind === "hunters-mark" || effect.kind === "hex") return 650 + countWeaponOrAttackActions(caster) * 60
    if (effect.kind === "shield-of-faith") {
        const bestAc = Math.max(0, ...[target, ...enemies].filter(Boolean).map(entry => getArmorClass(entry)))
        return bestAc >= 18 ? 580 : 80
    }
    return 100 + scoreEffectTarget(target, effect) * 0.1
}

function isRecurringTempHpAuraEffect(effect = {}) {
    return Boolean(effect.endOfTurnTempHpFormula && toNumber(effect.auraRadius ?? effect.auraRadiusFeet, 0) > 0)
}

function evaluateRecurringTempHpAuraAction(action, caster, allies = [caster], enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    const recipients = uniqueCombatants([caster, ...allies])
        .filter(ally => ally?.currentHP > 0 && !ally.dead)
        .filter(ally => isCombatantInEffectArea(caster, ally, effect))
    if (!recipients.length) return { score: 0, target: caster, futureGain: 0, riskPenalty: 0, targetDropRisk: 0, concentrationBreakRisk: 0, rows: [] }

    const averageTempHp = averageFormula(effect.endOfTurnTempHpFormula)
    const perRound = sum(recipients.map(ally => Math.max(0, averageTempHp - Math.min(availableTempHP(ally), averageTempHp))))
    const horizon = getRecurringTempHpAuraHorizon(effect, options, caster)
    const futureGain = perRound * horizon
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    const immediateCost = bestImmediateActionExpectedDamage(caster, enemies, options) * 0.2 * intelligenceScale
    const casterDropRisk = estimateOneTurnDropRisk(caster, enemies, options)
    const riskPenalty = immediateCost + (futureGain * casterDropRisk * 0.25 * intelligenceScale)
    const score = Math.max(0, 450 + (futureGain * 2) - riskPenalty)

    return {
        score,
        target: caster,
        futureGain,
        riskPenalty,
        targetDropRisk: casterDropRisk,
        concentrationBreakRisk: 0,
        details: `${recipients.length} recipients, ${formatScore(perRound)}/round, ${formatScore(horizon)}r`,
        rows: recipients.map(target => ({
            target,
            score: Math.max(0, averageTempHp * horizon),
            baseScore: 0,
            futureGain: averageTempHp * horizon,
            riskPenalty: 0,
            concentrationBreakRisk: 0,
            targetDropRisk: 0
        }))
    }
}

function getRecurringTempHpAuraHorizon(effect = {}, options = {}, caster = null) {
    const horizonLimit = clampInteger(options.futureLookaheadRounds, 1, 10, 3)
    const minimum = 5
    const duration = Math.max(1, toNumber(effect.durationRounds, Math.max(minimum, horizonLimit)))
    const horizonBase = Math.min(duration, Math.max(minimum, horizonLimit))
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    return Math.max(1, 1 + ((horizonBase - 1) * intelligenceScale))
}

function getEffectTargetCandidates(action, caster, allies = [caster], enemies = []) {
    const effect = action?.effect ?? {}
    const mode = getEffectTargetMode(action, effect)
    if (mode === "self") return [caster].filter(Boolean)
    if (mode === "enemy" || mode === "enemies") return enemies.filter(enemy => !hasActiveEffect(enemy, effect.kind))
    return allies.filter(ally => !hasActiveEffect(ally, effect.kind))
}

function getEffectTargetCount(action, effect = action?.effect ?? {}) {
    const mode = getEffectTargetMode(action, effect)
    if (mode === "self") return 1
    return Math.max(1, action?.targetCount || 1)
}

function describeEffectEvaluation(action, evaluation = null) {
    if (!evaluation) return `${choiceLabel(action)} 0`
    const targetLabel = evaluation.target ? ` target ${evaluation.target.name}` : ""
    const gainLabel = evaluation.futureGain > 0 ? ` gain ${formatScore(evaluation.futureGain)}` : ""
    const detailsLabel = evaluation.details ? `, ${evaluation.details}` : ""
    const switchLabel = evaluation.concentrationSwitchPenalty > 0 ? ` switch ${formatScore(evaluation.concentrationSwitchPenalty)}` : ""
    const riskLabel = evaluation.riskPenalty > 0
        ? ` risk ${formatScore(evaluation.riskPenalty)} (${formatPercentValue(evaluation.concentrationBreakRisk)} conc, ${formatPercentValue(evaluation.targetDropRisk)} drop${switchLabel})`
        : ""
    return `${choiceLabel(action)} ${formatScore(evaluation.score)}${targetLabel}${gainLabel}${detailsLabel}${riskLabel}`
}

function estimateConcentrationSwitchPenalty(action, caster, allies = [caster], enemies = [], options = {}) {
    const effect = action?.effect ?? {}
    if (!effect.concentration || !caster?.concentration?.id) return 0

    const active = getActiveConcentrationEffects(caster, allies, enemies)
        .filter(entry => entry.effect.kind !== effect.kind)
    if (!active.length) return 0

    return Math.max(0, ...active.map(entry => estimateActiveConcentrationValue(entry.effect, caster, entry.host, allies, enemies, options)))
}

function getActiveConcentrationEffects(caster, allies = [caster], enemies = []) {
    const concentrationId = caster?.concentration?.id ?? ""
    const ownerId = caster?.id ?? ""
    if (!concentrationId && !ownerId) return []

    const hosts = uniqueCombatants([caster, ...allies, ...enemies])
    return hosts.flatMap(host => normalizeActiveEffects(host?.activeEffects)
        .filter(effect => effect.concentration && (effect.concentrationId === concentrationId || effect.concentrationOwnerId === ownerId))
        .map(effect => ({ host, effect })))
}

function estimateActiveConcentrationValue(effect, caster, host, allies = [caster], enemies = [], options = {}) {
    const targets = uniqueCombatants([caster, host, ...allies, ...enemies])
    const target = targets.find(entry => entry?.id === effect.targetId) ?? host ?? caster
    const benefitTarget = effect.applyToCaster ? caster : target
    const action = { effect }
    const baseScore = effectBaseScore(action, caster, benefitTarget, enemies)
    const futureGain = estimateFutureEffectDamageGain(action, benefitTarget, enemies, options, caster)
    const concentrationBreakRisk = estimateConcentrationBreakRisk(caster, enemies, options)
    const targetDropRisk = effect.applyToCaster ? 0 : estimateOneTurnDropRisk(benefitTarget, enemies, options)
    const riskPenalty = estimateEffectRiskPenalty(action, caster, benefitTarget, enemies, options, { futureGain, concentrationBreakRisk, targetDropRisk })
    return Math.max(0, baseScore + futureGain - riskPenalty)
}

function uniqueCombatants(combatants = []) {
    const seen = new Set()
    return (combatants ?? []).filter(entry => {
        if (!entry) return false
        const key = entry.id ?? entry.name
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

function estimateFutureEffectDamageGain(action, combatant, enemies = [], options = {}, caster = combatant) {
    const effect = action?.effect ?? {}
    const horizonLimit = clampInteger(options.futureLookaheadRounds, 1, 10, 3)
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    const horizonBase = Math.min(horizonLimit, Math.max(1, effect.durationRounds || horizonLimit))
    const horizon = Math.max(1, 1 + ((horizonBase - 1) * intelligenceScale))
    const baseline = averageActionDamage(combatant)
    let boosted = baseline

    if (effect.extraWeaponAttacks || effect.hastedWeaponAttack) {
        const bestWeapon = Math.max(0, ...getMeleeAttackPairs(combatant).map(({ attack }) => attackDamageAverage(attack)))
        boosted += bestWeapon * Math.max(0, effect.extraWeaponAttacks || 0)
        boosted += bestWeapon * (effect.hastedWeaponAttack ? 1 : 0)
    }

    if (Array.isArray(effect.weaponDamageParts) && effect.weaponDamageParts.length) {
        const extra = averageDamageParts(effect.weaponDamageParts)
        const weaponAttackCount = Math.max(1, countWeaponOrAttackActions(combatant))
        boosted += extra * weaponAttackCount
    }

    if (effect.attackAdvantage) boosted *= 1.18
    if (effect.attackBonusFormula) boosted += averageFormula(effect.attackBonusFormula) * 2

    return Math.max(0, boosted - baseline) * horizon
}

function estimateEffectRiskPenalty(action, caster, target, enemies = [], options = {}, { futureGain = 0, concentrationBreakRisk = 0, targetDropRisk = 0 } = {}) {
    const effect = action?.effect ?? {}
    const intelligenceScale = getTacticalIntelligenceScale(options, caster)
    if (intelligenceScale <= 0) return 0

    let penalty = futureGain * targetDropRisk * 0.75
    if (effect.concentration) {
        penalty += futureGain * concentrationBreakRisk
        if (effect.skipTurnOnEnd) {
            penalty += averageActionDamage(target) * concentrationBreakRisk
        }
    }

    const immediateCost = bestImmediateActionExpectedDamage(caster, enemies, options)
    penalty += immediateCost * 0.2 * intelligenceScale
    return penalty * intelligenceScale
}

function bestImmediateActionExpectedDamage(actor, enemies = [], options = {}) {
    const actions = (actor?.actions ?? [])
        .filter(action => action.disabled !== true && action.type !== "effect" && action.type !== "heal" && isTurnAction(action))
    if (!actions.length || !enemies.length) return 0
    return Math.max(0, ...actions.map(action => scoreAction(action, 1, enemies, options,undefined,actor)))
}

function estimateOneTurnDropRisk(target, enemies = [], options = {}) {
    if (!target || target.currentHP <= 0 || target.dead) return 1
    const incoming = estimateIncomingDamageOneTurn(target, enemies, options)
    if (incoming <= 0) return 0
    const effectiveHp = Math.max(1, target.currentHP + availableTempHP(target))
    return Math.max(0, Math.min(0.95, incoming / (effectiveHp * 1.25)))
}

function estimateConcentrationBreakRisk(caster, enemies = [], options = {}) {
    if (!caster || caster.currentHP <= 0 || caster.dead) return 1
    const incoming = estimateIncomingDamageOneTurn(caster, enemies, options)
    if (incoming <= 0) return 0
    const damageChance = Math.max(0, Math.min(0.95, incoming / Math.max(1, caster.currentHP + availableTempHP(caster))))
    const dc = Math.max(10, Math.floor(incoming / 2))
    const conBonus = getSaveBonus(caster,"con")
    const failChance = 1 - saveBonusSuccessChance(conBonus, dc)
    return Math.max(0, Math.min(0.95, damageChance * failChance))
}

function estimateIncomingDamageOneTurn(target, enemies = [], options = {}) {
    return sum((enemies ?? [])
        .filter(enemy => enemy?.currentHP > 0 && !enemy.dead)
        .map(enemy => {
            const actions = (enemy.actions ?? [])
                .filter(action => action.disabled !== true && action.type !== "effect" && action.type !== "heal")
            if (!actions.length) return 0
            return Math.max(0, ...actions.map(action => expectedDamageAgainstTargets(monsterAttack(enemy,action), [target], options, action.isAoE ? Math.max(1, action.targetCount) : 1)))
        }))
}

function saveBonusSuccessChance(bonus, dc) {
    let successes = 0
    for (let roll = 1; roll <= 20; roll += 1) {
        if (roll + bonus >= dc) successes += 1
    }
    return successes / 20
}

function scoreEffectTarget(combatant, effect = {}) {
    const kind = effect.kind
    if (kind === "shield-of-faith") return getArmorClass(combatant) * 20 + Math.max(0, combatant.maxHP - combatant.currentHP)
    if (kind === "bless") return countWeaponOrAttackActions(combatant) * 80 + toNumber(combatant.proficiencyBonus, 0) * 10
    if (kind === "haste" || kind === "greater-invisibility" || kind === "tensers-transformation") return countWeaponOrAttackActions(combatant) * 100 + averageActionDamage(combatant)
    return averageActionDamage(combatant) + getArmorClass(combatant)
}

function countWeaponOrAttackActions(combatant) {
    return (combatant?.actions ?? [])
        .filter(action => action.disabled !== true && action.type === "attack")
        .flatMap(action => action.attacks?.length ? action.attacks.map(attack => ({ action, attack })) : [{ action, attack: action }])
        .filter(({ action, attack }) => isWeaponAttackAction(action, attack) || action.type === "attack")
        .length
}

function averageActionDamage(combatant) {
    return Math.max(0, ...(combatant?.actions ?? []).filter(action => action.disabled !== true).map(action =>
        action.srd?.bloodiedDice || action.srd?.duergarDie ? attackDamageAverage(monsterStrike(combatant,action,action)) : action.averageDamage || 0))
}

function hasActiveEffect(combatant, kind) {
    return !!kind && !!combatant?.activeEffects?.some(effect=>cleanFormula(effect?.kind ?? effect?.type)===kind && !effectSuppressed(combatant,effect))
}

function isEffectTargetMatched(effect, target) {
    return !effect?.targetId || !target || effect.targetId === target.id
}

function hasRageEligibleAttack(combatant) {
    return countRageEligibleAttacks(combatant) > 0
}

function countRageEligibleAttacks(combatant) {
    return (combatant?.actions ?? [])
        .filter(action => action.type === "attack" && action.actionSlot === "action")
        .flatMap(action => action.attacks?.length ? action.attacks.map(attack => ({ action, attack })) : [{ action, attack: action }])
        .filter(({ action, attack }) => isRageEligibleAttack(action, attack))
        .length
}

function isTemporaryHpAction(action) {
    const parts = normalizeDamageParts(action?.damageParts, {
        formula: action?.healingFormula || action?.damageFormula || "",
        type: action?.damageType ?? ""
    })
    return parts.some(part => ["temphp", "temporary", "temporary-hp"].includes(cleanFormula(part.type).toLowerCase()))
}


function removeActiveEffectsOnIncapacitated(combatant) {
    if (!Array.isArray(combatant?.activeEffects)) return
    combatant.activeEffects = combatant.activeEffects.filter(effect => !["rage"].includes(effect.kind))
    refreshAbilityGroups(combatant)
}


function mapCombatantResult(combatant) {
    const stock=combatant.srdForm?.original ?? combatant
    return {
        id: combatant.id,
        baseId: combatant.baseId,
        ...(combatant.createdById && {createdById:combatant.createdById}),
        ...(combatant.createdKind && {createdKind:combatant.createdKind}),
        ...(combatant.srdSpiritTakenBy && {spiritTakenBy:combatant.srdSpiritTakenBy,deathRound:combatant.deathRound}),
        ...(combatant.beforeLoss && {beforeLoss:{...combatant.beforeLoss}}),
        ...((combatant.srdCompanions || combatant.srd?.split && combatant.srdSummonLedger) && {initiative:combatant.initiative}),
        ...(combatant.srdItemCosts && {itemCosts:{...combatant.srdItemCosts}}),
        ...(combatant.srdSummonCosts && {summonCosts:{...combatant.srdSummonCosts}}),
        ...(combatant.srdSummonLedger && {summonLedger:combatant.srdSummonLedger}),
        ...(combatant.srdBoundUndeadOf && {srdBoundUndeadOf:combatant.srdBoundUndeadOf}),
        ...(combatant.packLeader && tamedBy(combatant) && {tamedBy:tamedBy(combatant)}),
        ...(combatant.srdFamiliarOf && {srdFamiliarOf:combatant.srdFamiliarOf}),
        ...(combatant.summonSource && {summonSource:combatant.summonSource,summonProfile:combatant.summonProfile,
            summonAction:combatant.summonAction,summonGroup:combatant.summonGroup,summonSize:combatant.summonSize,
            summonedRound:combatant.summonedRound,firstTurnRound:combatant.firstTurnRound,
            summonSlot:combatant.summonSlot,summonedById:combatant.summonedById,initiative:combatant.initiative}),
        name: combatant.name.replace(/\s#\d+$/, ""),
        team: originalTeam(combatant),
        engaged: combatant.engaged !== false,
        banished: !!combatant.srdBanished,
        ...(combatant.srdSuppressed && {suppressed:true,suppressedBy:combatant.srdSuppressedBy}),
        maxHP: combatant.maxHP,
        initialHP: combatant.initialHP ?? combatant.maxHP,
        currentHP: Math.max(0, combatant.currentHP),
        minHP: combatant.currentHP,
        ...(combatant.rideHealth && ownHealth(combatant)),
        survived: !combatant.dead && ["active", "stable"].includes(combatant.lifeState),
        fellToZero: combatant.fellToZero,
        dead: combatant.dead,
        lifeState: combatant.lifeState,
        deathSuccesses: combatant.deathSuccesses,
        deathFailures: combatant.deathFailures,
        damageDealt: combatant.damageDealt,
        damageTaken: combatant.damageTaken,
        roundsWithoutDamage: combatant.roundsWithoutDamage,
        healingDone: combatant.healingDone,
        resourcesUsed: combatant.resourcesUsed,
        resourceUses: { ...(combatant.resourceUses ?? {}) },
        ...(stock.initialAmmo && {ammunition:remainingAmmo(stock)}),
        turns: combatant.turns,
        roundsAlive: combatant.roundsAlive,
        kills: combatant.kills,
        firstDropRound: combatant.firstDropRound,
        actionUses: { ...combatant.actionUses },
        position: clonePosition(combatant.position),
        size: { ...combatant.size },
        movement: { ...combatant.movement },
        conditions: normalizeConditions(combatant.conditions).map(cloneCondition),
        conditionImmunities: [...(combatant.conditionImmunities ?? [])]
    }
}

function selectBestPartyDebugResult(results = []) {
    const rows = Array.isArray(results) ? results.filter(Boolean) : []
    return [...rows].sort((left, right) => partySuccessScore(right) - partySuccessScore(left))[0] ?? null
}

function partySuccessScore(result = {}) {
    const party = Array.isArray(result.party) ? result.party : []
    const enemies = Array.isArray(result.enemies) ? result.enemies : []
    const partyMaxHp = sum(party.map(entry => Math.max(0, toNumber(entry.maxHP, 0))))
    const partyCurrentHp = sum(party.map(entry => Math.max(0, toNumber(entry.currentHP, 0))))
    const enemyMaxHp = sum(enemies.map(entry => Math.max(0, toNumber(entry.maxHP, 0))))
    const enemyCurrentHp = sum(enemies.map(entry => Math.max(0, toNumber(entry.currentHP, 0))))
    const survivors = party.filter(entry => entry.survived || (toNumber(entry.currentHP, 0) > 0 && entry.dead !== true)).length
    const drops = party.filter(entry => entry.fellToZero).length
    const deaths = party.filter(entry => entry.dead).length
    const partyDamage = sum(party.map(entry => toNumber(entry.damageDealt, 0)))
    const partyResources = sum(party.map(entry => toNumber(entry.resourcesUsed, 0)))
    const enemyDamageTaken = Math.max(0, enemyMaxHp - enemyCurrentHp)
    const hpRatio = partyMaxHp > 0 ? partyCurrentHp / partyMaxHp : 0

    return (result.winner === "party" ? 1_000_000 : result.timeout ? 100_000 : 0)
        + survivors * 25_000
        + hpRatio * 10_000
        + partyCurrentHp * 100
        + enemyDamageTaken * 25
        + partyDamage * 5
        - drops * 4_000
        - deaths * 8_000
        - partyResources * 100
        - toNumber(result.rounds, 0)
}

function rateDanger({ partyWinRate, tpkRate, deathRate, dropRate, averageRemainingHpRatio, durationSpread, timeoutRate }) {
    let label = "Умеренно"
    let score = 35

    score += tpkRate * 0.45
    score += deathRate * 0.25
    score += dropRate * 0.16
    score += (100 - partyWinRate) * 0.32
    score += Math.min(20, durationSpread * 1.5)
    score += timeoutRate * 0.1
    score += Math.max(0, 45 - averageRemainingHpRatio * 100) * 0.25

    const instability = Math.min(100, Math.abs(50 - partyWinRate) < 20 ? 65 + durationSpread : 25 + durationSpread)

    if (100 - partyWinRate - timeoutRate >= 70) label = "Раздавит"
    else if (partyWinRate >= 90 && dropRate < 15 && tpkRate < 3) label = "Безопасно"
    else if (partyWinRate >= 70 && tpkRate < 10) label = "Умеренно"
    else if (partyWinRate >= 55 && (dropRate >= 35 || deathRate >= 15)) label = "Опасно"
    else if (tpkRate >= 25 || deathRate >= 35) label = "Смертельно"
    else if (partyWinRate < 45 && tpkRate >= 20) label = "Раздавит"
    if (instability >= 70 && partyWinRate > 35 && partyWinRate < 75) label = "Нестабильно"

    return {
        label,
        score: clampInteger(score, 0, 100, 50),
        instability: clampInteger(instability, 0, 100, 0),
        notes: [
            `Победа группы: ${formatPercent(partyWinRate)}`,
            `TPK: ${formatPercent(tpkRate)}`,
            `Падения: ${formatPercent(dropRate)}`
        ]
    }
}

function average(values) {
    const safeValues = values.filter(value => Number.isFinite(value))
    return safeValues.length ? sum(safeValues) / safeValues.length : 0
}

function sum(values) {
    return values.reduce((total, value) => total + (Number(value) || 0), 0)
}

function percentage(value, total) {
    return total > 0 ? (value / total) * 100 : 0
}

function formatPercent(value) {
    return `${Math.round(value)}%`
}

function toNumber(value, fallback = 0) {
    const numeric = Number(value)
    return Number.isFinite(numeric) ? numeric : fallback
}

function clampInteger(value, min, max, fallback = min) {
    const numeric = Number(value)
    if (!Number.isFinite(numeric)) return fallback
    return Math.min(max, Math.max(min, Math.floor(numeric)))
}

function cleanFormula(value) {
    return String(value ?? "").trim()
}

function averageFormula(formula) {
    return Math.max(0, formulaValue(formula) || 0)
}

function normalizeStrings(values) {
    if (!Array.isArray(values)) return []
    return values.map(value => String(value ?? "").trim()).filter(Boolean)
}

const CONDITION_IDS = new Set([
    "blinded", "charmed", "deafened", "exhaustion", "frightened",
    "grappled", "incapacitated", "invisible", "paralyzed", "petrified",
    "poisoned", "prone", "restrained", "stunned", "surprised", "unconscious"
])

function normalizeConditionId(value) {
    const id = cleanFormula(value).toLowerCase().replace(/[\s_]+/g, "-")
    return CONDITION_IDS.has(id) ? id : ""
}

function normalizeConditionEndSave(value) {
    if (!value || typeof value !== "object") return null
    const ability = cleanFormula(value.ability).toLowerCase()
    const dc = toNumber(value.dc, 0)
    return ability && dc > 0 ? { ability, dc } : null
}

function normalizeConditionPayload(value, source) {
    const row = value && typeof value === "object" ? value : { id: value }
    const rawId = cleanFormula(row.id ?? row.condition).toLowerCase().replace(/[\s_]+/g, "-")
    const id = normalizeConditionId(rawId)
    if (!rawId) return null
    const durationRounds = clampInteger(row.remainingRounds ?? row.durationRounds, 0, 100, 0)
    return {
        id: id || rawId,
        ...magicFlags(row,source),
        ...(row.onSave===true && {onSave:true}),
        level: id === "exhaustion" ? clampInteger(row.level, 1, 6, 1) : 1,
        durationRounds,
        remainingRounds: durationRounds,
        endSave: normalizeConditionEndSave(row.endSave),
        supported: row.supported !== false && Boolean(id)
    }
}

function cloneConditionPayload(payload) {
    return { ...payload, endSave: payload.endSave ? { ...payload.endSave } : null }
}

function normalizeConditions(values) {
    const rows = Array.isArray(values) ? values : []
    return rows.map(value => {
        const row = value && typeof value === "object" ? value : { id: value }
        const rawId = cleanFormula(row.id ?? row.condition).toLowerCase().replace(/[\s_]+/g, "-")
        const id = normalizeConditionId(rawId)
        if (!rawId) return null
        return {
            id: id || rawId,
            level: id === "exhaustion" ? clampInteger(row.level, 1, 6, 1) : 1,
            ...magicFlags(row),
            ...(row.innate===true && {innate:true}),
            ...((row.sourceKind==="token" || row.sourceKind==="actor") && {sourceKind:row.sourceKind}),
            sourceCombatantId: cleanFormula(row.sourceCombatantId),
            sourceActionId: cleanFormula(row.sourceActionId),
            durationRounds: clampInteger(row.durationRounds ?? row.remainingRounds, 0, 100, 0),
            remainingRounds: clampInteger(row.remainingRounds ?? row.durationRounds, 0, 100, 0),
            endSave: normalizeConditionEndSave(row.endSave),
            supported: row.supported !== false && Boolean(id)
        }
    }).filter(Boolean)
}

// Conditions are normalized when loading a model. Read the live records in
// place, including legacy strings, without mapping the entire list per check.
function conditionId(row) {
    const id=row?.id ?? row?.condition ?? row
    return CONDITION_IDS.has(id) ? id : normalizeConditionId(id)
}

function hasCondition(combatant, id) {
    return !!combatant?.conditions?.some(row=>conditionId(row)===id) && !suppressed(combatant,id)
}

function causedBy(actor,id,target) {
    if (!actor?.conditions?.length) return false
    return actor.conditions.some(row=>{
        const origin=row.sourceCombatantId
        return origin && !effectSuppressed(actor,row) && !row.fearPoint && !row.calmId && conditionId(row)===id && (origin===target.id || origin===target.baseId ||
            row.sourceKind==="actor" && origin===target.actorId || row.sourceKind==="token" && origin===target.tokenId)
    }) && !suppressed(actor,id)
}

function canTargetUnderConditions(actor, target) {
    return !target || !causedBy(actor,"charmed",target)
}

function allowedFearStep(state,actor,position,from) {
    if (!hasCondition(actor,"frightened")) return true
    if(actor.conditions.some(c=>c.fearPoint && !c.calmId && !effectSuppressed(actor,c) && !keepsDistance(actor,c.fearPoint,position,from)))return false
    for (const source of state.combatants) {
        if (!source.engaged || source.dead || !causedBy(actor,"frightened",source) || facesFear(actor,source)) continue
        const seen=visible(state,actor,source)
        const known=seen ? source : actor.memory?.get(source.id)
        if (!known?.position || !seen && state.world.canSee(actor,known)) continue
        if (!keepsDistance(actor,known,position,from)) return false
    }
    return true
}

function keepsDistance(actor, target, nextPosition, origin) {
    const world=worldFor(actor)
    const gap=p=>world ? world.distance({position:p,size:actor.size},target) :
        distanceBetweenCombatantsFeet({position:p,size:actor.size}, target)
    return gap(nextPosition)>=gap(origin)-0.001
}

function canMoveCloserUnderConditions(actor, target, nextPosition, origin=actor?.position) {
    if(origin && nextPosition && actor?.conditions?.length && hasCondition(actor,"frightened") &&
        actor.conditions.some(c=>c.fearPoint && !c.calmId && !effectSuppressed(actor,c) && !keepsDistance(actor,c.fearPoint,nextPosition,origin)))return false
    return !origin || !target?.position || !nextPosition || !causedBy(actor,"frightened",target) || facesFear(actor,target)>0 ||
        keepsDistance(actor,target,nextPosition,origin)
}

export function getExhaustionLevel(combatant) {
    const row=combatant?.conditions?.find(c=>conditionId(c)==="exhaustion" && !effectSuppressed(combatant,c))
    return row ? clampInteger(row.level,1,6,1) : 0
}

function exhaustedMaximum(combatant) {
    const extra=combatant.hpAdjustment || 0
    return Math.floor((combatant.baseMaxHP-extra)/2)+extra
}

function syncExhaustionState(combatant) {
    if (!combatant) return
    const baseMaxHP = clampInteger(combatant.baseMaxHP ?? combatant.maxHP, 1, 9999, combatant.maxHP || 1)
    combatant.baseMaxHP = baseMaxHP
    let extra=0
    for (const entry of combatant.srdEffects ?? []) {
        if (entry.hp) extra+=entry.hp
        if (entry.hpLoss) extra-=entry.hpLoss
    }
    const exhaustion=getExhaustionLevel(combatant)
    combatant.maxHP = Math.max(1,(exhaustion >= 4 ? exhaustedMaximum(combatant) : baseMaxHP)+extra)
    combatant.currentHP = Math.min(combatant.currentHP, combatant.maxHP)
    if (exhaustion >= 6) {
        combatant.dead = true
        combatant.lifeState = "dead"
    }
}

function clearTransientConditionsOnDeath(combatant) {
    combatant.conditions = normalizeConditions(combatant?.conditions).filter(condition => (
        condition.id === "petrified" || (condition.id !== "unconscious" && condition.durationRounds <= 0)
    ))
}

function cloneCondition(condition) {
    return {
        ...condition,
        endSave: condition.endSave ? { ...condition.endSave } : null
    }
}

function uniqueStrings(values) {
    return [...new Set(values.filter(Boolean))]
}

function createSpawnPosition(combatant, index = 0, rng = Math.random, options = {}) {
    const spawnCenterX = toNumber(options.spawnCenterX, 50)
    const spawnCenterY = toNumber(options.spawnCenterY, 50)
    const spawnRadius = Math.max(0, toNumber(options.spawnRadiusCells, 30))
    const angle = (rng() * Math.PI * 2) + (index * 2.399963229728653)
    const radius = rng() * spawnRadius
    const center = {
        x: spawnCenterX + Math.cos(angle) * radius,
        y: spawnCenterY + Math.sin(angle) * radius
    }
    return quantizePosition({
        x: center.x - (combatant.size?.width ?? 1) / 2,
        y: center.y - (combatant.size?.height ?? 1) / 2
    })
}

function spendMovement(actor, start,pace) {
    const cost=actor.srdGuards || pace ? guardedMove(actor,start,actor.position,Infinity,pace).cost :
        Math.max(Math.abs(start.x-actor.position.x),Math.abs(start.y-actor.position.y))
    actor.movementSpent=(actor.movementSpent ?? 0)+cost*5
}

function getMovementCells(actor, full = false, position, standing=false,approachBonus=0) {
    if (actor.riding || actor.glued || !full && actor.originStepped || actor.originPin || actor.originGrounded || actor.originWhip && !actor.originWhip.moving && (actor.turnActionSpent || actor.bonusSpent) || actor.originShell && !standing || actor.srdGlobe || actor.srdSwallowed && !actor.srdSwallowed.actor.dead) return 0
    const exhaustion = getExhaustionLevel(actor)
    if (exhaustion >= 5 || hasCondition(actor, "grappled") || hasCondition(actor, "restrained") || hasCondition(actor, "stunned") || hasCondition(actor, "paralyzed") || hasCondition(actor, "petrified") || hasCondition(actor, "unconscious")) return 0
    let base = Math.max(0, toNumber(waterSpeed(actor,position), 0) / 5)
    if(base>0 && actor.srd?.origins)base+=(approachBonus+terrainSpeed(actor,worldFor(actor),position))/5
    if(base>0 && actor.gruumsh?.blessing===3)base+=3
    if (actor.activeEffects?.some(e=>e.kind==="haste" && !effectSuppressed(actor,e))) base*=2
    if (worldFor(actor)?.guardianSlow?.(actor,position)) base/=2
    if (actor.srdHold && (sizeRank(actor)-sizeRank(actor.srdHold.target)<2 ||
        actor.srdSecondHold && sizeRank(actor)-sizeRank(actor.srdSecondHold.target)<2)) base=Math.floor(base/2)
    if (exhaustion >= 2) base = Math.floor(base / 2)
    if (!standing && hasCondition(actor, "prone") && !actor.srd?.origins?.rules.crawl) base = Math.floor(base / 2)
    return full ? base : Math.max(0, base + ((actor.movementBonusFeet || 0)-(actor.movementSpent ?? 0)) / 5)
}

function positionsDiffer(left, right) {
    return Math.abs((left?.x ?? 0) - (right?.x ?? 0)) > 0.001
        || Math.abs((left?.y ?? 0) - (right?.y ?? 0)) > 0.001
}

function combatantCenter(combatant) {
    return {
        x: (combatant?.position?.x ?? 0) + (combatant?.size?.width ?? 1) / 2,
        y: (combatant?.position?.y ?? 0) + (combatant?.size?.height ?? 1) / 2
    }
}

function distanceBetweenCombatantsFeet(left, right) {
    return distanceBetweenAreasFeet(left, right)
}

function distanceBetweenAreasFeet(left, right) {
    if (!left?.position || !right?.position) return 0
    const world = worldFor(left) ?? worldFor(right)
    if (world) return world.distance(left,right)
    const lw=(left.size?.width??1)/2, lh=(left.size?.height??1)/2
    const rw=(right.size?.width??1)/2, rh=(right.size?.height??1)/2
    const dx=squareGap(left.position.x+lw,lw,right.position.x+rw,rw)
    const dy=squareGap(left.position.y+lh,lh,right.position.y+rh,rh)
    const height=Math.abs((left.position.elevation??0)-(right.position.elevation??0))
    return Math.max(dx*5,dy*5,height)
}

function isWithinFeet(actor, target, rangeFeet) {
    return distanceBetweenCombatantsFeet(actor, target) <= Math.max(0, rangeFeet) + 0.001
}

function isCombatantInEffectArea(source, target, effect = {}) {
    if (effectSuppressed(source,effect,target)) return false
    const radius = toNumber(effect.auraRadius ?? effect.auraRadiusFeet, 0)
    if (radius <= 0) return true
    if (worldFor(source) && !worldFor(source).lineOfEffect(source,target)) return false
    return distanceBetweenCombatantsFeet(source, target) <= radius + 0.001
}

function hasAreaTemplate(action) {
    return Boolean(getAreaShape(action)) && getActionAreaSizeFeet(action) > 0
}

function isSourceAreaTemplate(action) {
    if(action.srd?.key==="thunderwave") return false
    // Directional templates already originate at the caster's footprint.
    const shape = getAreaShape(action)
    if (shape === "cone" || shape === "line") return false
    const origin = cleanFormula(action?.areaOrigin ?? action?.templateOrigin ?? "").toLowerCase()
    return origin === "self" || origin === "source"
}

function getAreaShape(action) {
    const shape = cleanFormula(action?.aoeShape ?? "").toLowerCase()
    if (shape === "circle" || shape === "radius") return "sphere"
    if (shape === "square") return "cube"
    return ["sphere", "cylinder", "cube", "cone", "line"].includes(shape) ? shape : ""
}

function getActionAreaSizeFeet(action) {
    return Math.max(0, toNumber(action?.areaSize, 0) || (action?.isAoE ? toNumber(action?.range, 0) : 0))
}

function chooseAreaTemplatePlacement(actor, action, candidates = [], state = null, areaMembers = candidates, areaScore, areaLimit, areaBonus) {
    const shape = getAreaShape(action)
    if (!shape || !actor?.position) return null
    const targets = candidates.filter(target => target?.position)
    const directional = shape === "cone" || shape === "line"
    const fromCaster=directional || action.srd?.key==="thunderwave"
    const members = areaMembers.filter(target => target?.position && (!fromCaster || target!==actor))
    if (!targets.length || !members.length) return null

    const grid=state?.world?.grid ?? {type:1,feet:5}
    const key=action.srd?.key
    const placements = directional
        ? buildDirectionalTemplatePlacements(actor, action, targets,grid)
        : key==="call-lightning" ? strikePlacements(actor,targets,grid,state?.world,getActionRangeFeet(action),getActionAreaSizeFeet(action)/grid.feet)
        : buildCenteredTemplatePlacements(actor, action, targets,grid,state?.scene)

    // All directions share the caster's line of effect. Centred templates
    // instead need a fresh ray from each possible centre.
    const bodies = members.map(templateBody)
    const spread=key==="fireball" || key==="meteor-swarm"
    const visibleEnemies=new Set(targets)
    const scored=new Map()
    const points=target=>{
        if (target.team!==actor.team && !visibleEnemies.has(target)) return 0
        if (!scored.has(target)) {
            if (areaScore && target.team===actor.team &&
                (target.hidden || target.engaged===false || !visible(state,actor,target))) return 0
            scored.set(target,areaScore ? areaScore(target) : scoreAreaPlacementTarget(actor,action,target,state))
        }
        return scored.get(target)
    }
    function evaluate(placement) {
        const origin = placement.center && state?.world && !fromCaster
            ? {position:pointPosition(placement.center,grid),srdEffects:actor.srdEffects} : actor
        const hits = []
        let score = 0, hostile = false, knownHits=0, reachable
        for (const body of bodies) {
            const {target} = body
            if (body.blocked || !intersectsTemplate(body,placement,grid.feet)) continue
            if (state?.world) {
                if (fromCaster) {
                    body.blocked ??= !state.world.lineOfEffect(origin,target)
                    if (body.blocked) continue
                } else if (!state.world.lineOfEffect(origin,target)) {
                    if (!spread) continue
                    reachable ??= aroundCorners(state,origin,placement.sizeCells)
                    if (!reachable(target)) continue
                }
            }
            body.score ??= points(target)
            if (areaLimit) {
                if (!visibleEnemies.has(target) || body.score<=0) continue
                // Keep the strongest legal choices while traversing the volume.
                // A later equal score never displaces an earlier candidate.
                let i=hits.length
                while (i>0 && scored.get(hits[i-1])<body.score) i--
                if (i>=areaLimit) continue
                hits.splice(i,0,target)
                if (hits.length>areaLimit) score-=scored.get(hits.pop())
                knownHits=hits.length
                score+=body.score
                hostile=true
                continue
            }
            hits.push(target)
            hostile ||= visibleEnemies.has(target) && (!areaScore || body.score>0)
            if (areaScore?body.score!==0:visibleEnemies.has(target) || target.team===actor.team && !target.hidden && target.engaged!==false) knownHits++
            score += body.score
        }
        if (hostile && areaBonus) {
            const bonus=areaBonus(hits)
            if (bonus==null) hostile=false
            else score+=bonus
        }
        return {...placement,targets:hits,score,hostile,knownHits}
    }
    if (key==="fire-storm") return fireStorm(actor,state,placements,evaluate,points)
    if (key==="meteor-swarm") return meteorSwarm(placements.map(evaluate).filter(p=>p.hostile),points)
    let best=null
    for(const placement of placements) {
        const current=evaluate(placement)
        if (current.hostile && (!best || current.score>best.score || current.score===best.score &&
            current.knownHits>best.knownHits)) best=current
    }
    return best
}

function chooseSourceAreaTemplatePlacement(actor, action, candidates = [], state = null, areaMembers = candidates) {
    const shape = getAreaShape(action)
    if (!shape || !actor?.position) return null
    const targets = areaMembers
        .filter(target => target?.position && (!state?.world || state.world.lineOfEffect(actor,target)) && combatantIntersectsSourceArea(actor, target, action))
        .sort((left, right) => scoreAreaPlacementTarget(actor, action, right, state) - scoreAreaPlacementTarget(actor, action, left, state))
    if (!targets.some(target => target.team !== actor.team)) return null
    return {
        shape,
        sizeCells: getActionAreaSizeFeet(action) / (worldFor(actor)?.grid?.feet || 5),
        source: true,
        origin: combatantCenter(actor),
        targets
    }
}

function scoreAreaPlacementTarget(actor, action, target, state = null) {
    const score = Math.max(1, scoreTargetChoice(action, state?.round ?? 1, target, state?.options ?? {}))
    return target.team === actor.team ? -score : score
}

function buildCenteredTemplatePlacements(actor,action,targets,grid,scene) {
    const shape=getAreaShape(action)
    const sizeCells=getActionAreaSizeFeet(action)/grid.feet
    if (action.srd?.key==="thunderwave") return adjacentCubes(actor,grid,sizeCells)
    const grounded=["ice-storm","flame-strike","entangle"].includes(action.srd?.key)
    const heightCells=(action.areaHeight || (shape==="cylinder" && grounded?40:getActionAreaSizeFeet(action)))/grid.feet
    return targets.filter(target=>isWithinFeet(actor,target,getActionRangeFeet(action))).map(target=>{
        const center=templateCenter(target,grid)
        if(grounded) center.elevation=scene?.levels?.find(l=>l.id===(center.levelId || scene.defaultLevel))?.bottom ?? 0
        return {shape,sizeCells,heightCells,center}
    })
}

function buildDirectionalTemplatePlacements(actor,action,targets,grid) {
    const shape=getAreaShape(action)
    const sizeCells=getActionAreaSizeFeet(action)/grid.feet
    const widthCells=(toNumber(action?.areaWidth,5) || 5)/grid.feet
    const origins=combatantGridIntersections(actor)
    const centers=targets.map(target=>templateCenter(target,grid))
    const angleRadians=getConeAngleRadians(action)
    const cosHalfAngle=Math.cos(Math.min(Math.PI,angleRadians/2+.001))
    const placements=[]
    for (const origin of origins) {
        origin.elevation=actor.position.elevation ?? 0
        origin.levelId=actor.position.levelId
        for (const target of centers) {
            placements.push({shape,sizeCells,widthCells,angleRadians,cosHalfAngle,origin,
                direction:directionTo(origin,target,grid.feet)})
        }
    }
    return placements
}

function combatantIntersectsSourceArea(source, target, action) {
    return distanceBetweenCombatantsFeet(source, target) <= getActionAreaSizeFeet(action) + 0.001
}

function getConeAngleRadians(action) {
    const explicit = toNumber(action?.aoeAngle, 0)
    if (explicit > 0) return explicit * Math.PI / 180
    return 2 * Math.atan(0.5)
}

function combatantGridIntersections(combatant) {
    if (!combatant?.position) return []
    const position = quantizePosition(combatant.position)
    const width = Math.max(1, Math.round(toNumber(combatant.size?.width, 1)))
    const height = Math.max(1, Math.round(toNumber(combatant.size?.height, 1)))
    const points = []
    for (let y = 0; y <= height; y += 1) {
        for (let x = 0; x <= width; x += 1) {
            points.push({ x: position.x + x, y: position.y + y })
        }
    }
    return points
}

function chooseTacticalMovementPosition(state, actor, target, rangeFeet, movementCells, action = null, directPosition = null) {
    const startPosition = quantizePosition(actor?.position)
    const direct = quantizePosition(directPosition ?? moveTowardRange(actor, target, rangeFeet / 5, movementCells))
    // These inputs stay fixed while comparing destinations in this decision.
    const context = movementContext(state, actor, target, action)
    let best, directRow
    for (const position of buildMovementCandidatePositions(startPosition,movementCells,direct)) {
        const row=scoreMovementPosition(actor,target,rangeFeet,position,direct,context)
        const isDirect=sameGridPosition(position,direct)
        if (isDirect) directRow=row
        if (!best || row.score>best.score || row.score===best.score && isDirect) best=row
    }
    return {
        ...best,
        directScore: directRow.score,
        changed: !sameGridPosition(best.position, direct)
    }
}

function buildMovementCandidatePositions(startPosition, movementCells, directPosition) {
    const steps = Math.floor(Math.max(0, movementCells))
    const positions = new Map()
    const add = position => {
        const normalized = quantizePosition(position)
        positions.set(`${normalized.x}:${normalized.y}`, normalized)
    }
    add(startPosition)
    add(directPosition)
    for (let x = startPosition.x - steps; x <= startPosition.x + steps; x += 1) {
        for (let y = startPosition.y - steps; y <= startPosition.y + steps; y += 1) {
            if (Math.max(Math.abs(x - startPosition.x), Math.abs(y - startPosition.y)) > steps) continue
            add({ x, y })
        }
    }
    return [...positions.values()]
}

function scoreMovementPosition(actor,target,rangeFeet,position,directPosition,context) {
    const {probe,occupants,startDistance,aggression,intelligenceScale,auras,threats}=context
    probe.position=position
    if (occupants.some(other=>combatantAreasOverlap(probe,other))) {
        return {
            position: probe.position,
            score: -Infinity,
            targetScore: -Infinity,
            auraScore: 0,
            incomingDamage: 0
        }
    }
    const targetDistance = distanceBetweenCombatantsFeet(probe, target)
    const canAffect = context.swarmBite ? overlaps(context.state,actor,target,position) :
        targetDistance <= Math.max(0, rangeFeet) + 0.001
    const approachGain = Math.max(0, startDistance - targetDistance)
    const holdBonus = !canAffect && sameGridPosition(probe.position, actor.position)
        ? 40 * aggression.holdBonusMultiplier
        : 0
    const forcedApproachBonus = aggression.forceApproach && !canAffect && approachGain > 0 ? 1_000_000 + approachGain : 0
    const targetScore = canAffect
        ? (aggression.forceApproach ? 2_000_000 : 100000) - targetDistance
        : (approachGain * 2 * aggression.approachMultiplier) + forcedApproachBonus
    let auraScore = 0, incomingDamage = 0
    for (const aura of auras) if (isCombatantInEffectArea(aura.source,probe,aura.effect)) auraScore+=aura.weight
    auraScore *= (0.2 + intelligenceScale * 0.8)
    const covered=context.fields && inAntimagic(probe)
    for (const {enemy,actions} of threats) {
        const distance=distanceBetweenCombatantsFeet(enemy,probe)
        let worst=0
        for(const row of actions) if (distance<=row.reach) {
            if (covered && row.stopped) continue
            // Non-save damage depends on the field, not the exact square.
            // Saves can also change with distance to a friendly aura.
            const damage=row.action.type==="save" ? expectedDamageAtPosition(context.state,actor,probe,row.action) :
                covered ? row.covered??=expectedStrikeAtPosition(context.state,enemy,probe,row.action) :
                    row.open??=expectedStrikeAtPosition(context.state,enemy,probe,row.action)
            worst=Math.max(worst,damage)
        }
        incomingDamage+=worst
    }
    const riskScale = (0.45 + (intelligenceScale * 1.75)) * aggression.riskMultiplier
    const directBias = sameGridPosition(probe.position, directPosition) ? 2 : -gridDistanceCells(probe.position, directPosition) * 0.25

    return {
        position: probe.position,
        score: targetScore + auraScore + holdBonus - (incomingDamage * riskScale) + directBias,
        targetScore,
        auraScore,
        incomingDamage
    }
}

function getCombatantAggressionProfile(combatant) {
    const streak = Math.max(0, Math.floor(toNumber(combatant?.roundsWithoutDamage, 0)))
    if (streak >= 5) {
        return {
            streak,
            approachMultiplier: 10,
            holdBonusMultiplier: 0,
            riskMultiplier: 0.02,
            damageScoreMultiplier: 4,
            forceApproach: true
        }
    }
    if (streak >= 4) {
        return {
            streak,
            approachMultiplier: 5,
            holdBonusMultiplier: 0.1,
            riskMultiplier: 0.25,
            damageScoreMultiplier: 2.5,
            forceApproach: false
        }
    }
    if (streak >= 3) {
        return {
            streak,
            approachMultiplier: 2.5,
            holdBonusMultiplier: 0.5,
            riskMultiplier: 1,
            damageScoreMultiplier: 1.5,
            forceApproach: false
        }
    }
    return {
        streak,
        approachMultiplier: 1,
        holdBonusMultiplier: 1,
        riskMultiplier: 1,
        damageScoreMultiplier: 1,
        forceApproach: false
    }
}

function combatantAreasOverlap(left, right) {
    if (!left?.position || !right?.position) return false
    const leftRight = left.position.x + (left.size?.width ?? 1)
    const rightRight = right.position.x + (right.size?.width ?? 1)
    const leftBottom = left.position.y + (left.size?.height ?? 1)
    const rightBottom = right.position.y + (right.size?.height ?? 1)
    return left.position.x < rightRight
        && leftRight > right.position.x
        && left.position.y < rightBottom
        && leftBottom > right.position.y
}

function movementContext(state,actor,target,plannedAction) {
    const opponents=aliveOpponentsFor(state,actor)
    const probe={...actor}
    const fields=!!state.srdAntimagic?.size
    if (fields) registerFields(state,[probe])
    const occupants=actor.srd?.monster?.swarm ? [] :
        state.combatants.filter(c=>c!==actor && !c.dead && c.currentHP>0 && !c.srd?.monster?.swarm)
    const threats=opponents.map(enemy=>{
        const move=getMovementCells(enemy,true)*5
        const blocked=fields && inAntimagic(enemy)
        const actions=enemy.actions.filter(a=>!a.disabled && a!==plannedAction && !["heal","effect"].includes(a.type) &&
            !(blocked && fieldStopsTargeting(a))).map(action=>{
            let range=getActionRangeFeet(action)
            if(hasAreaTemplate(action)) {
                const area=getActionAreaSizeFeet(action)
                range=["cone","line"].includes(getAreaShape(action)) ? Math.max(range,area) : isSourceAreaTemplate(action) ? area : range+area
            }
            return {action:monsterAttack(enemy,action),reach:move+range+.001,stopped:fields && fieldStopsTargeting(action)}
        })
        return {enemy,actions}
    })
    const saveThreat=threats.some(t=>t.actions.some(row=>row.action.type==="save" && row.action.averageDamage>0))
    const auras=[]
    for(const provider of state.combatants) {
        if(provider.team!==actor.team || provider.dead || provider.currentHP<=0) continue
        const source=provider===actor?probe:provider
        for(const effect of normalizePassiveEffects(provider.passiveEffects)) {
            if(effect.saveBonusFormula) auras.push({source,effect,weight:averageFormula(effect.saveBonusFormula)*(saveThreat?60:15)})
        }
        for(const effect of normalizeActiveEffects(provider.activeEffects)) {
            let weight=0
            if(effect.endOfTurnTempHpFormula) weight+=Math.max(0,averageFormula(effect.endOfTurnTempHpFormula)-availableTempHP(actor))*8
            if(effect.saveBonusFormula) weight+=averageFormula(effect.saveBonusFormula)*(saveThreat?45:12)
            if(weight) auras.push({source,effect,weight})
        }
    }
    return {state,probe,fields,occupants,auras,threats,swarmBite:plannedAction?.srd?.bloodiedDice,startDistance:distanceBetweenCombatantsFeet(actor,target),
        aggression:getCombatantAggressionProfile(actor),intelligenceScale:getTacticalIntelligenceScale(state.options,actor)}
}

function expectedStrikeAtPosition(state,enemy,probe,action) {
    if (state.srdAntimagic?.size && action.type==="attack" && action.attacks?.length) {
        const attacks=action.attacks.map(part=>fieldStrike(state,enemy,action,part,probe))
        action={...action,attacks}
    }
    return expectedDamageAgainstTargets(action,[probe],state.options)
}

function expectedDamageAtPosition(state, actor, probe, action) {
    const ability = action.saveAbility || "dex"
    const auraBonus = estimatePassiveSaveAuraBonusAtPosition(state, actor, probe, ability)
    if (!auraBonus) return expectedDamageAgainstTargets(action,[probe],state.options)
    const baseBonus = toNumber(probe.saveBonuses?.[ability], toNumber(probe.abilityMods?.[ability], 0))
    const adjustedProbe = {
        ...probe,
        saveBonuses: {
            ...(probe.saveBonuses ?? {}),
            [ability]: baseBonus + auraBonus
        }
    }
    if (state?.srdAntimagic?.size) registerFields(state,[adjustedProbe])
    return expectedDamageAgainstTargets(action, [adjustedProbe], state?.options ?? {})
}

function estimatePassiveSaveAuraBonusAtPosition(state, actor, probe, ability) {
    const bonuses = []
    for (const provider of state?.combatants ?? []) {
        if (provider.team !== actor.team) continue
        if (provider.dead || provider.currentHP <= 0) continue
        const providerProbe = provider === actor ? probe : provider
        for (const effect of normalizePassiveEffects(provider.passiveEffects)) {
            if (!effect.saveBonusFormula) continue
            if (effect.saveAbilities.length && !effect.saveAbilities.includes(ability)) continue
            if (!isCombatantInEffectArea(providerProbe, probe, effect)) continue
            bonuses.push({ kind: effect.kind, amount: averageFormula(effect.saveBonusFormula) })
        }
    }
    const auraOfProtection = Math.max(0, ...bonuses.filter(entry => entry.kind === "aura-of-protection").map(entry => entry.amount))
    return auraOfProtection + sum(bonuses.filter(entry => entry.kind !== "aura-of-protection").map(entry => entry.amount))
}

function sameGridPosition(left, right) {
    return Math.abs((left?.x ?? 0) - (right?.x ?? 0)) < 0.001
        && Math.abs((left?.y ?? 0) - (right?.y ?? 0)) < 0.001
}

function gridDistanceCells(left, right) {
    return Math.max(Math.abs((left?.x ?? 0) - (right?.x ?? 0)), Math.abs((left?.y ?? 0) - (right?.y ?? 0)))
}

function moveTowardRange(actor, target, desiredDistanceCells, movementCells) {
    let position = quantizePosition(actor.position)
    const steps = Math.floor(Math.max(0, movementCells))
    const desiredFeet = Math.max(0, desiredDistanceCells) * 5
    for (let step = 0; step < steps; step += 1) {
        const probe = { ...actor, position }
        if (distanceBetweenCombatantsFeet(probe, target) <= desiredFeet + 0.001) break
        const delta = gridDeltaFromVector(vectorTowardCombatantArea(probe, target))
        if (!delta.x && !delta.y) break
        const nextPosition = {
            x: position.x + delta.x,
            y: position.y + delta.y
        }
        if (distanceBetweenCombatantsFeet({ ...actor, position: nextPosition }, target) > distanceBetweenCombatantsFeet(probe, target) + 0.001) break
        position = nextPosition
    }
    return position
}

function vectorTowardCombatantArea(actor, target) {
    const from = combatantCenter(actor)
    const targetLeft = target?.position?.x ?? from.x
    const targetTop = target?.position?.y ?? from.y
    const targetRight = targetLeft + (target?.size?.width ?? 1)
    const targetBottom = targetTop + (target?.size?.height ?? 1)
    const closest = {
        x: Math.min(Math.max(from.x, targetLeft), targetRight),
        y: Math.min(Math.max(from.y, targetTop), targetBottom)
    }
    return normalizeVector({ x: closest.x - from.x, y: closest.y - from.y })
}

function moveAwayFromEnemies(actor, enemies = [], movementCells = 0) {
    if (!actor?.position || movementCells <= 0) return clonePosition(actor?.position)
    let position = quantizePosition(actor.position)
    const steps = Math.floor(Math.max(0, movementCells))
    for (let step = 0; step < steps; step += 1) {
        const direction = gridDeltaAwayFromEnemies({ ...actor, position }, enemies)
        if (!direction.x && !direction.y) break
        position = {
            x: position.x + direction.x,
            y: position.y + direction.y
        }
    }
    return position
}

function gridDeltaAwayFromEnemies(actor, enemies = []) {
    const actorCenter = combatantCenter(actor)
    const vector = enemies.reduce((total, enemy) => {
        const enemyCenter = combatantCenter(enemy)
        return {
            x: total.x + (actorCenter.x - enemyCenter.x),
            y: total.y + (actorCenter.y - enemyCenter.y)
        }
    }, { x: 0, y: 0 })
    return gridDeltaFromVector(vector.x || vector.y ? vector : { x: actor.team === "party" ? -1 : 1, y: 0 })
}

function gridDeltaFromVector(vector = {}) {
    return {
        x: Math.sign(toNumber(vector.x, 0)),
        y: Math.sign(toNumber(vector.y, 0))
    }
}

function normalizeVector(vector) {
    const length = Math.hypot(vector.x, vector.y)
    if (!length) return { x: 1, y: 0 }
    return { x: vector.x / length, y: vector.y / length }
}

function closestCombatant(actor, targets = []) {
    return [...targets].sort((left, right) => distanceBetweenCombatantsFeet(actor, left) - distanceBetweenCombatantsFeet(actor, right))[0] ?? null
}

// A team can get distracted by the front line together, but every
// attacker checks its own targets. Share only a tactical preference,
// never locations, vision, initiative, or a roll from the combat stream.
function staysOnFront(state,actor,level) {
    const streams=state.teamRng ?? state
    const key=actor.team==="party" ? "partyFocus" : "enemyFocus"
    const round=state.round ?? 0
    if (streams[key]?.round!==round) {
        const roll=state.options.seed ?
            createRng(state.options.seed+":focus:"+actor.team+":"+round,streams.runIndex ?? 0)() :
            state.tacticalRng?.() ?? .5
        streams[key]={round,roll}
    }
    return streams[key].roll>=focusChance(level)
}

function frontTarget(sim,state,actor,action,ranked) {
    const level=getTacticalIntelligence(state.options,actor)
    if (level===10 || level<2 || !action.tags.includes("weaponAttack")) return
    const varied=state.options.useTacticalVariance!==false
    if (varied ? !staysOnFront(state,actor,level) : level>5) return
    const viable=ranked.filter(row=>row.baseScore>0).map(row=>row.candidate)
    if (viable.length<2) return
    const finish=basicFinisher(viable,action,state,actor,sim)
    if (finish) return varied ? {target:finish,reason:"добивание"} : undefined
    const front=choosePrimitiveTarget(viable),best=ranked[0]
    if (!varied && (sim.distance(state,actor,front)>=sim.distance(state,actor,best.candidate) ||
        ranked.find(row=>row.candidate===front).baseScore*(1+(6-level)*.8)<best.baseScore)) return
    return {target:front,reason:"держит внимание на защитнике"}
}

function basicFinisher(candidates,action,state,actor,sim) {
    const first=action.attacks?.[0] ?? action
    let best=null
    for (const t of candidates) {
        const hp=t.currentHP+availableTempHP(t)
        if (hp<=0 || hp>=t.maxHP || best && hp>=best.currentHP+availableTempHP(best)) continue
        if (hp<=averageDamageAgainstTargets(first,[t],state.options,1,action) && canSee({state,sim},actor,t)) best=t
    }
    return best
}

function choosePrimitiveTarget(targets = []) {
    // Retain the supplied order on ties. The caller may already have
    // ranked the visible candidates for this particular attack.
    let first=null, best=-Infinity
    for (const target of targets) {
        const score=primitiveTankScore(target)
        if (score>best) {
            first=target
            best=score
        }
    }
    return first
}

function primitiveTankScore(target) {
    return (toNumber(target?.maxHP, 0) * 2)
        + toNumber(target?.currentHP, 0)
        + (getArmorClass(target) * 5)
}

function getActionRangeFeet(action,actor) {
    if (!action) return 5
    const attack = action.attacks?.[0] ?? action
    const tags = getActionTagSet(action, attack)
    if (tags.has("melee") || tags.has("mwak") || tags.has("msak")) return getAttackReachFeet(action, attack)+poisedReach(actor)+(actor?.srd?.origins?vineReach(actor):0)
    return Math.max(0, toNumber(action.range, 5))
}

function getAttackReachFeet(action, attackPart = action) {
    if (action?.srd?.bloodiedDice) return 0
    return Math.max(5, toNumber(attackPart?.reach ?? action?.reach, inferReachFromTags([...(action?.tags ?? []), ...(attackPart?.tags ?? [])], 5, "attack")))
}

function getMeleeThreatReachFeet(actor) {
    return Math.max(0, ...getMeleeAttackPairs(actor).map(({ action, attack }) => getAttackReachFeet(action, attack)))
}

function getThreatEnvelopeFeet(actor, options = {}) {
    return getMeleeThreatReachFeet(actor) + (Math.max(0, toNumber(actor?.speed, 0)) * Math.max(0, toNumber(options.threatMovementMultiplier, 1)))
}

function getMeleeAttackPairs(actor) {
    return (actor?.actions ?? [])
        .filter(action => action.disabled !== true && action.type === "attack")
        .flatMap(action => (action.attacks?.length ? action.attacks : [action]).map(attack => ({ action, attack:monsterStrike(actor,action,attack) })))
        .filter(({ action, attack }) => {
            const tags = getActionTagSet(action, attack)
            return tags.has("melee") || tags.has("mwak") || tags.has("msak") || (!tags.has("ranged") && !tags.has("rwak") && !tags.has("rsak"))
        })
}

function getOpportunityAttackPairs(actor) {
    if (actor.srdFamiliarOf) return []
    return getMeleeAttackPairs(actor)
        .filter(({ action, attack }) => isOpportunityAttackEligible(action, attack))
}

function isOpportunityAttackEligible(action, attack) {
    if (action?.type !== "attack" || action.components?.length || action.tags?.includes("multiattack")) return false
    const tags = getActionTagSet(action, attack)
    if (tags.has("spell") || tags.has("cantrip") || tags.has("msak") || tags.has("rsak")) return false
    return true
}

function opportunityProjection(state,actor,target,{action,attack}) {
    if (state.srdAntimagic?.size) attack=fieldStrike(state,actor,action,attack,target)
    if (!action.srd?.weaponEffect) return attack
    const part=weaponStrike(state,actor,action,attack,target)
    const extra=weaponRider(actor,action,part,target,state)
    return extra ? mergeDamageSourceWithRiders(part,action,[extra]) : part
}

function estimateOpportunityDropChance(sim,state,enemy,target,pair) {
    if (!pair) return 0
    const part=opportunityProjection(state,enemy,target,pair)
    const mode=predictedAttackMode(enemy,target,pair.action,{...part,opportunity:true},state.options,sim.attackDecision(state,enemy))
    const threshold=state.options.useCriticalHits && enemy.srd?.criticalThreshold<20 &&
        isWeaponAttackAction(pair.action,part) ? enemy.srd.criticalThreshold : 20
    const auto=d20Chance(threshold,mode,true)
    const hit=Math.max(auto,attackHitChance(part.attackBonus ?? pair.action.attackBonus,target,mode))
    const crit=!state.options.useCriticalHits || target.srd?.stopCritical ? 0 : mode.criticalOnHit ? hit : auto
    const hp=Math.max(1,target.currentHP+availableTempHP(target))
    const parts=normalizeDamageParts(part.damageParts,{
        formula:part.damageFormula || pair.action.damageFormula || (part.conditionPayload ? "" : "1d6"),
        type:part.damageType ?? pair.action.damageType ?? ""
    })
    const magic=magicalAttack(part)||magicalAttack(pair.action)
    const material=attackMaterial(part)||attackMaterial(pair.action)
    for (const p of parts) {
        p.magical??=magic
        p.material??=material
    }
    // Only evaluate a reaction that could actually occur. Round same-type
    // damage together with the same routine as a real hit.
    const chance=critical=>opportunityDamageChance(parts,target,state.options.useResistances,hp,critical)
    return (hit>crit ? (hit-crit)*chance(false) : 0) + (crit ? crit*chance(true) : 0)
}

function opportunityDamageChance(parts,target,resistances,hp,critical) {
    if (!parts.length) return 0
    const rolls=[]
    let combinations=1
    for (const part of parts) {
        const values=damageDistribution(part.formula,critical)
        if (parts.length>12 || !values || (combinations*=values.size)>4096) {
            for (const p of parts) p.amount=averageFormula(p.formula)
            return Math.max(0,Math.min(1,applyDamageTraits(parts,target,resistances).total/hp))
        }
        rolls.push(values)
    }
    let chance=0
    function combine(index,p) {
        if (index===parts.length) {
            if (applyDamageTraits(parts,target,resistances).total>=hp) chance+=p
            return
        }
        for (const [value,weight] of rolls[index]) {
            parts[index].amount=Math.floor(Math.max(0,value))
            combine(index+1,p*weight)
        }
    }
    combine(0,1)
    return Math.min(1,chance)
}

function damageDistribution(formula,critical) {
    const parsed = parseDamageProbabilityFormula(formula)
    if (!parsed) return null

    let distribution = new Map([[parsed.constant, 1]])
    for (const die of parsed.dice) {
        for (let index = 0; index < die.count*(critical?2:1); index += 1) {
            if (distribution.size * die.sides > 100000) return null
            const next = new Map()
            for (const [sumValue, probability] of distribution.entries()) {
                for (let face = 1; face <= die.sides; face += 1) {
                    const nextValue = sumValue + die.sign * face
                    next.set(nextValue, (next.get(nextValue) ?? 0) + probability / die.sides)
                }
            }
            distribution = next
        }
    }

    return distribution
}

function parseDamageProbabilityFormula(formula) {
    const text = cleanFormula(formula)
    if (!text) return null
    const normalized = text
        .replace(/\[[^\]]+\]/g, "")
        .replace(/−/g, "-")
        .replace(/\s+/g, "")
    const parts = normalized.match(/[+-]?[^+-]+/g) ?? []
    if (!parts.length) return null

    const dice = []
    let constant = 0
    for (const part of parts) {
        const sign = part.startsWith("-") ? -1 : 1
        const unsigned = part.replace(/^[+-]/, "")
        const diceMatch = /^(\d*)d(\d+)$/i.exec(unsigned)
        if (diceMatch) {
            const rawCount = Number(diceMatch[1] || 1)
            const rawSides = Number(diceMatch[2])
            if (!Number.isFinite(rawCount) || !Number.isFinite(rawSides) || rawCount < 1 || rawSides < 1) return null
            if (rawCount > 80 || rawSides > 200) return null
            const count = clampInteger(rawCount, 1, 80, 1)
            const sides = clampInteger(rawSides, 1, 200, 6)
            dice.push({ count, sides, sign })
            continue
        }

        const numeric = Number(unsigned)
        if (!Number.isFinite(numeric)) return null
        constant += sign * numeric
    }

    return { constant, dice }
}

function formatCoord(value) {
    return Number.isFinite(Number(value)) ? Number(value).toFixed(1).replace(/\.0$/, "") : "0"
}

function createId(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

function opposingTeam(team) {
    return team === "party" ? "enemy" : "party"
}


function waitForNextTick() {
    return new Promise(resolve => setTimeout(resolve, 0))
}

export {
    CombatActionModel,
    CombatantModel,
    DiceRoller,
    EncounterSimulator,
    SimulationOptions,
    SimulationProgressController,
    SimulationRunResult,
    SimulationState,
    SimulationSummaryResult,
    averageFormula,
    clampInteger,
    cleanFormula,
    selectBestPartyDebugResult
}
