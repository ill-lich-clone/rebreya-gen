import {grantShield,temporaryArmor} from "./armor.mjs"
import {wardsFor} from "./protective-items.mjs"
import {isJoint} from "../origins/cooperation.mjs"
import {readGem} from "./checks.mjs"
import {share} from "../origins/rounding.mjs"
import {cureBurn} from "../origins/burn.mjs"
import {mayDefer} from "../origins/casters.mjs"
import {takeSaveMargin} from "./core.mjs"
import {doesNotBreathe} from "../scene/water.mjs"
import {whisperSave,fleeWhispers,lifeChannel} from "../origins/moons.mjs"
import {beforeCast} from "../origins/casters.mjs"
import {raiseWaterWall} from "../origins/water-wall.mjs"
import {clearWind} from "./weather.mjs"
import {bindCrown,bindChallenge,challengeSpell} from "../origins/compulsion.mjs"
import {earthboundDescent} from "./flight.mjs"
import {registerSpellAura,preservesLife} from "../origins/auras.mjs"
import {castEnchant} from "../origins/enchant.mjs"
import {bloom,spendHitDice} from "../origins/hit-dice.mjs"
import {runOrigin} from "../origins/actions.mjs"
import {explainOpponent} from "../combat/master-tactics.mjs"
import {targetedRule} from "./tactical-value.mjs"
import {trueSight} from "./vision-items.mjs"
import {choiceLabel} from "../combat/tactics.mjs"
import {lastWandCharge} from "./active-items.mjs"
import {breakVeil} from "./monster-concealment.mjs"
import {outlineGroup} from "./faerie-fire.mjs"
import {areaControl,canAffectControl} from "./area-control.mjs"
import {finalPower} from "./staff-power.mjs"
import {kill} from "./instant-death.mjs"
import {toggledGear,gearPrice} from "./mobility-gear.mjs"
import {intercept} from "./reaction-items.mjs"
import {spellAim} from "./aim-items.mjs"
import {commandHand} from "./arcane-hand.mjs"
import {castContagion} from "./contagion.mjs"
import {changeObject,resize} from "./size-change.mjs"
import {changeBrightness,raiseVoice} from "../combat/sensory-cantrips.mjs"
import {moveObject} from "./telekinesis.mjs"
import {settleFalls} from "./falling.mjs"
import {orderFollowers} from "./summon-control.mjs"
import {enhance,enhancementChoice} from "./enhance-ability.mjs"
import {feyHarm} from "./monster-fey.mjs"
import {castMonsterPower} from "./monster-powers.mjs"
import {createHelper} from "../combat/scene-interactions.mjs"
import {takeBerry} from "./goodberry.mjs"
import {castDouble,damageDoubles} from "./illusory-double.mjs"
import {detect,detects} from "./detection.mjs"
import {dance} from "./dancing-lights.mjs"
import {castSource} from "./light-sources.mjs"
import {castAtLayer,damagePrisms,prismWeather} from "./prism-layers.mjs"
import {trackBand} from "./wall-effects.mjs"
import {damageStructures,spellSaveDisadvantage} from "./structures.mjs"
import {castGlobe} from "./resilient-globe.mjs"
import {forceGeometry,clearBoundary,destroyForce} from "./force-fields.mjs"
import {igniteArea,igniteField,igniteSphere,startWeb} from "./fire.mjs"
import {hasShapechanger,moveField,revertShape,startMobile} from "./moving-fields.mjs"
import { immersed, startWeather } from "./weather.mjs"
import { castBlink } from "./ethereal.mjs"
import { checkFlight, onFlightEnd } from "./flight.mjs"
import { hitPointPool } from "./hit-point-pool.mjs"
import { offerTemporaryHP } from "../combat/temporary-hp.mjs"
import {knownToCaster,saveSubjects} from "./save-subjects.mjs"
import { prepareSaves,saveMultiplier,savesAtCreation,zoneShape,zoneTargets } from "./save-choice.mjs"
import { isRangedSpellAttack,dice,hitCount,saveParts,strikeFormula,finishDamage,prepareDamage,rollSpellDamage,spellAmount } from "./spell-damage.mjs"
import { active, applyCondition, attach, canHear, challengeRating, has, counter, damage, detach, effect, heal, healableHP, inside, isolate, keyOf, kind, knows, level, maxed,
    mod, nearby, push, react, save, spellParts, srdAllowed } from "./core.mjs"
import { castGaze, castPresence, controlDuration, feeblemind, foresee, interruptMemory, setCurse } from "./mind.mjs"
import { monkAttack } from "./monk.mjs"
import { skillWeapon } from "./weapon-skills.mjs"
import { linkBond } from "./protection.mjs"
import {alter} from "./alter-self.mjs"
import { attachBuff, dispelDarkness, threatEnergy } from "./enchantments.mjs"
import { srdRule } from "./rules.mjs"
import { saveSelection, selectTargets, srdTargets } from "./targets.mjs"
import { guardSpell } from "./guards.mjs"
import { moveProjection, projected, withinReach } from "./projections.mjs"
import {dispel} from "./dispelling.mjs"
import { check,reduceDamageRoll } from "./checks.mjs"
import { healingPlan, immuneToDisease, priceLayOnHands, treat, treatmentsFor } from "./restoration.mjs"
import { dismissSummon, transform } from "./forms.mjs"
import {teleport} from "./dimension-door.mjs"
import {resolveCall} from "./summoning.mjs"
import { castSpace, wall } from "./space.mjs"
import { castSpecial,spellHit } from "./special.mjs"
import { banish,enableDispel,foreign,leavePlane,spendDispel,travelPlane,wordExile } from "./planes.mjs"
import { castEquipment, wandExtraCharges } from "./equipment.mjs"
import { dominate } from "./domination.mjs"
import { dropHeld } from "./objects.mjs"
import { commandWord, delaySpell, directCompulsion, isTurning, markCompulsion, tieCompulsion } from "./compulsion.mjs"
import { stopTime } from "./time-stop.mjs"
import { rollWonder } from "./wonder.mjs"

function healTargets(ctx, targets) {
    const { actor, key, action, rule, roller, up, slot } = ctx
    if (key==="mending")return spendHitDice(ctx,targets[0])
    if (key==="eat-berry") takeBerry(ctx)
    if (key === "lay-on-hands") return ctx.lay.cures ? treat(ctx,targets[0],ctx.lay.cures) : heal(ctx,targets[0],ctx.lay.cost)
    const {expression,spellHeal,bonus,preserve,pool:budget}=healingPlan(ctx)
    const factor=isJoint(action)?2:1
    let pool=budget*factor
    if (key === "false-life") {
        const amount=roller.roll(expression)
        if (amount>actor.tempHP) offerTemporaryHP(actor,amount,attach(ctx,actor,{remaining:600}))
        return
    }
    const value = roller.roll(expression)
    let other = false
    for (const target of targets) {
        if (key === "revivify") {
            target.dead = false
            target.deathRound = 0
            delete target.srdBurstSpent
            target.currentHP = 0
        }
        if (key === "aid") {
            attach(ctx, target, { hp: value, remaining: 4800 })
            ctx.sim.refreshMaximumHP(target)
        }
        if (key === "regenerate") attach(ctx, target, { remaining: 600 })
        if (key==="mass-heal" || key==="heal") {
            cureBurn(ctx,target)
            treat(ctx,target,treatmentsFor(target,key))
        }
        const max = preserve ? share(actor,target.maxHP) : target.maxHP
        const maximize = effect(target, "beacon-of-hope") || (spellHeal && knows(actor, "supreme-healing"))
        const amount = Math.min(healableHP(target), max - target.currentHP, pool, pool === Infinity ? (maximize ? roller.roll(maxed(expression)) : value) : Infinity)
        if (amount > 0) {
            heal(ctx, target, (pool===Infinity?amount*factor:amount)+bonus*factor)
            if (key==="revivify" && target.currentHP>0) ctx.sim.returnToScene(ctx.state,target)
            other ||= target !== actor
            pool -= amount
        }
    }
    if (spellHeal && other && knows(actor, "blessed-healer")) heal(ctx, actor, slot + 2)
}

function attack(ctx, target, source=null) {
    const { actor, action, rule, key, sim, state, roller, roundStats, up } = ctx
    const origin=source || projected(key) && moveProjection(ctx,target)
    if (projected(key) && !origin) return
    const beams = hitCount(ctx)
    const melee = !isRangedSpellAttack(ctx)
    const formula = strikeFormula(ctx)
    const strike = { ...action, type: "attack", damageFormula: formula, damageParts: [{ type: rule.damage, formula }],
        tags: [...action.tags, melee ? "melee" : "ranged", melee ? "msak" : "rsak"] }
    let intended
    for (let i = 0; i < beams && active(ctx, actor); i++) {
        if (intended) target=intended
        intended=null
        if (actor.srdSlowed && i) break
        if (target.dead || target.currentHP <= 0 || !origin && !sim.canTarget(state, actor, target, action))
            target = ctx.warTarget ? null : srdTargets(ctx)[0]
        if (!target) break
        const aim = { origin, candidates:()=>origin ? srdTargets(ctx).filter(t=>withinReach(ctx,origin,t)) : srdTargets(ctx), exclude:ctx.selected }
        const firstPart = ctx.castDamage ? (formula, critical) => rollSpellDamage(ctx, [{ formula,type:rule.damage }], critical)[0].amount : null
        const hit = sim.resolveAttackDamage(state, actor, target, strike, roller, roundStats, strike, firstPart, aim)
        if (!aim.target) continue
        intended=aim.intercepted
        target = aim.target
        if (hit && key==="vampiric-touch") heal(ctx,actor,share(actor,aim.primaryDamage))
        ctx.selected?.add(target)
        if (key==="acid-arrow" && !hit && !damage(ctx,target,spellAmount(ctx,formula,"acid",target),"acid",.5) &&
            target.srdFeyCharm) feyHarm(ctx,target)
        if (!hit || target.dead) continue
        if (key==="ray-of-sickness" && !save(ctx,target,"con") && applyCondition(ctx,target,"poisoned"))
            attach(ctx,target,{condition:"poisoned",remaining:1,expireEnd:true})
        if (key === "acid-arrow") attach(ctx, target, { delayed: (2 + up) + "d4", remaining: 1 })
        if (key === "ray-of-frost") {
            attach(ctx,target,{remaining:1})
            if (target.flying) checkFlight(ctx,target)
        }
        if (["chill-touch", "guiding-bolt"].includes(key)) attach(ctx, target, { remaining: 1 })
        if (key==="eldritch-blast" && knows(actor,"repelling-blast")) push(ctx,target,10,{optional:true})
    }
}

function resolveSave(ctx, targets) {
    const { key, action, actor, rule, roller, state, sim } = ctx
    if (key==="wither-and-bloom") targets=bloom(ctx,targets)
    if (key==="sunburst") dispelDarkness(ctx,targets[0])
    const parts = saveParts(ctx)
    if (parts.some(p=>p.type==="fire")) igniteArea(ctx)
    const rolled=key==="blight" && targets.every(t=>kind(t)==="plant") ? null : rollSpellDamage(ctx,parts)
    if (rolled && !ctx.castDamage?.maximum) reduceDamageRoll(ctx,targets,rolled)
    if (state.srdZones?.length || state.srdObjects?.length) damageStructures(ctx,rolled)
    if (state.srdZones?.length) {
        damagePrisms(ctx,rolled)
        damageDoubles(ctx,rolled)
    }
    for (const target of targets) {
        const hand=key==="maximilians-earthen-grasp" && effect(actor,key)
        const squeeze=hand?.held?.target===target && !hand.held.removed
        if(hand?.held && !squeeze)detach(ctx,hand.held)
        const disadvantage=spellSaveDisadvantage(key,target)
        const half = Boolean(action.spellLevel) && key !== "disintegrate" && (!hand || squeeze) || !action.spellLevel && knows(actor, "potent-cantrip")
        const success = key==="dissonant-whispers" && whisperSave(ctx,target) ||
            save(ctx, target, rule.ability, action.saveDC, { disadvantage,half:!!action.spellLevel && half })
        const multiplier=key==="befuddlement" ? 1 : !action.spellLevel && half ?
            success ? .5 : 1 : half ? saveMultiplier(ctx,target,success,rule.ability) : success ? 0 : 1
        if (!multiplier && target.srdFeyCharm) feyHarm(ctx,target)
        if (multiplier) {
            const payload = key === "blight" && disadvantage ? [{ ...parts[0], amount: roller.roll(maxed(parts[0].formula)) }] : rolled
            const life=!success && actor.srd?.origins?.rules["black-moon"] && lifeChannel(ctx,target)
            const hit=life?payload.map((p,i)=>i?p:{...p,amount:p.amount+life}):payload
            const result = sim.finalizeRolledTypedDamage(state, target, spellParts(actor,target,action,hit,roller), { multiplier,action,actor })
            let amount=result.total
            if (key === "harm") amount = Math.min(amount, target.tempHP + Math.max(0, target.currentHP - 1))
            const before=target.currentHP+target.tempHP
            const alive=!target.dead
            sim.applyDamage(state, actor, target, action, amount, ctx.roundStats, { adjusted: true, roller, parts:result.adjustedParts,
                saveMargin:success?0:takeSaveMargin(ctx,target,action) })
            if (key==="harm" && !success && !immuneToDisease(target) && !preservesLife(target)) {
                const loss=before-target.currentHP-target.tempHP
                if (loss>0 && loss>=(effect(target,key)?.hpLoss ?? 0)) {
                    attach(ctx,target,{hpLoss:loss,remaining:600})
                    sim.refreshMaximumHP(target)
                }
            }
            if (key==="finger-of-death" && alive && target.dead && kind(target)==="humanoid" && !target.summonedById) {
                (actor.srdSlain ??= []).push({target,action,slot:ctx.slot})
            }
        }
        if (success) continue
        if(key==="dissonant-whispers")fleeWhispers(ctx,target)
        if (key === "disintegrate" && !target.currentHP) {
            target.dead = true
            target.lifeState = "dead"
            target.deathRound = state.round
            target.disintegrated = true
            if (target.summonedById) dismissSummon(ctx, target)
        }
        if (target.dead || !target.currentHP) continue
        if (key==="tidal-wave")applyCondition(ctx,target,"prone")
        if (key==="mind-spike"){
            attach(ctx,target,{remaining:600,onDetach(){delete target.spikeBy}})
            target.spikeBy=actor.id
        }
        if (hand && !squeeze && applyCondition(ctx,target,"restrained"))
            hand.held=attach(ctx,target,{condition:"restrained",remaining:hand.remaining,escape:"str"})
        if (key==="tashas-mind-whip")target.originWhip=attach(ctx,target,{remaining:1,expireOnTarget:true,
            onDetach(){delete target.originWhip}})
        if (key === "thunderwave") push(ctx, target, 10)
        if (key === "vicious-mockery") attach(ctx, target, { remaining: 1, expireOnTarget: true })
        if (key === "befuddlement") feeblemind(ctx,target)
        if (["sunbeam", "sunburst"].includes(key) && applyCondition(ctx, target, "blinded")) {
            attach(ctx, target, { key: key + "-blind", condition: "blinded", remaining: key === "sunbeam" ? 1 : 10, repeatSave: key === "sunburst" ? "con" : "" })
        }
    }
    if (key === "ice-storm" && targets.length) createZone({ ...ctx, rule: { kind: "difficultTerrain", radius: 20, rounds: 1 } }, targets[0])
}

function control(ctx, target) {
    const { key, rule, actor } = ctx
    if (key==="intimidating-presence") {
        const old=effect(target,key)
        if (old?.actor===actor) {
            old.createdTurn=ctx.state.srdTurn
            return
        }
    }
    if (key==="hypnotic-pattern" && !canAffectControl(ctx,key,target)) return
    if (target.srdFeyCharm) feyHarm(ctx,target)
    const advantage = key.startsWith("dominate-") || ["charm-person", "modify-memory", "enthrall"].includes(key)
    if (save(ctx, target, rule.ability, ctx.action.saveDC, { advantage })) {
        if (key==="intimidating-presence") (actor.srdResistedPresence ??= new Set()).add(target.id)
        return
    }
    if (target.srdGhostHost && isTurning(key)) detach(ctx,target.srdGhostHost)
    if (key === "channel-divinity-turn-undead" && knows(actor, "sear-undead")) {
        const l = level(actor, "cleric")
        const threshold = l >= 17 ? 4 : l >= 14 ? 3 : l >= 11 ? 2 : l >= 8 ? 1 : 0.5
        if (target.cr !== "" && challengeRating(target.cr) <= threshold) return kill(ctx, target)
    }
    if (key==="fear") dropHeld(ctx,target)
    const linkedCharm=key==="hypnotic-pattern" || key==="modify-memory"
    const condition=key==="banishment" && (foreign(ctx.state,target) || target.conditionImmunities.includes("incapacitated")) ? "" :
        key==="blindness-deafness" && (target.conditionImmunities.includes("blinded") || target.conditions.some(c=>c.id==="blinded"))
        ? "deafened" : rule.condition
    if (linkedCharm && (target.conditionImmunities.includes("incapacitated") || !applyCondition(ctx,target,"charmed"))) return
    if (condition && !applyCondition(ctx, target, condition)) return
    if (!condition) ctx.sim.involveTarget(ctx.state,actor,target,"контроль")
    if (key==="faerie-fire") return true
    const entry = attach(ctx, target, {condition,remaining:key==="wand-of-paralysis"?ctx.action.srd.rounds:controlDuration(ctx)})
    if (key==="compelled-duel")bindChallenge(entry)
    if (key==="crown-of-madness")bindCrown(entry)
    if (key==="bestow-curse") setCurse(ctx,entry)
    if (key==="enthrall") entry.onPhase=next=>{
        if (!next.sim.canAct(actor) || !canHear(next,target,actor,Infinity)) detach(next,entry)
    }
    if (key==="intimidating-presence") entry.expireEnd=true
    markCompulsion(entry,ctx.commandWord)
    if (key==="compulsion") tieCompulsion(ctx,entry)
    if (key==="entangle") Object.assign(entry,{escape:"str",fieldId:ctx.field?.id})
    if (key==="irresistible-dance") entry.escape="wis-save"
    if (key==="maze") entry.escape="maze"
    if (key==="maze") isolate(entry,ctx)
    if (key==="banishment") banish(ctx,entry)
    if (key === "hideous-laughter") applyCondition(ctx, target, "prone")
    if (linkedCharm) entry.condition = "incapacitated charmed"
    if (key === "slow") target.AC -= 2
    if (target.flying && (key==="slow" || key==="irresistible-dance")) checkFlight(ctx,target)
    if (key.startsWith("dominate-")) dominate(ctx,entry)
}

function power(ctx, target) {
    const { key, rule } = ctx
    if (save(ctx, target, rule.ability)) return
    if (key === "power-word-kill") return kill(ctx,target)
    if (key === "divine-word") {
        if (wordExile(ctx,target)) leavePlane(ctx,target)
        if (target.currentHP<=20) return kill(ctx,target)
        if (target.currentHP>50) return
        const ids = ["deafened"]
        if (target.currentHP <= 40) ids.push("blinded")
        if (target.currentHP <= 30) ids.push("stunned")
        const condition = ids.filter(id => applyCondition(ctx, target, id)).join(" ")
        attach(ctx, target, { condition, remaining: target.currentHP <= 30 ? 600 : target.currentHP <= 40 ? 100 : 10 })
    } else if (applyCondition(ctx, target, rule.condition)) attach(ctx, target, { remaining: Infinity })
}

function buff(ctx, target) {
    const { key, actor, sim, state, slot, roller } = ctx
    if (key==="dispel-evil-and-good" && ctx.action.srd.follow) return spendDispel(ctx,target,spellHit)
    const activeEffect = {}
    if (key==="blink") return castBlink(ctx)
    if (key==="enlarge-reduce") {
        const enemy=actor.team!==target.team
        if ((enemy || target.srd?.willing===false && actor!==target) && save(ctx,target,"con")) return
        const size=attachBuff(ctx,target)
        if (size && !size.removed) resize(ctx,size,enemy || ctx.action.srd.sizeMode==="self-reduce")
        return
    }
    if (key==="alter-self") return alter(ctx,ctx.action.srd.follow ? effect(actor,key) : attachBuff(ctx,target))
    const entry = attachBuff(ctx,target)
    if (!entry || entry.removed) return
    if (key==="fly" || key==="freedom-of-movement") onFlightEnd(ctx,entry)
    if (key==="dispel-evil-and-good") enableDispel(entry)
    if (key === "warding-bond") {
        linkBond(ctx,entry)
        activeEffect.acBonus = 1
        activeEffect.saveBonusFormula = "1"
        activeEffect.resistances = "acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ")
    }
    if (key === "superior-defense") {
        activeEffect.resistances = "acid bludgeoning cold fire lightning necrotic piercing poison psychic radiant slashing thunder".split(" ")
        applyCondition(ctx, target, "invisible")
        entry.condition = "invisible"
    }
    if (key==="fiendish-vigor") offerTemporaryHP(target,roller.roll("1d4+4"),entry)
    if (key === "protection-from-poison") {
        treat(ctx,target,treatmentsFor(target,key,1))
        activeEffect.resistances = ["poison"]
    }
    if (key === "mind-blank") activeEffect.immunities = ["psychic"]
    if (key === "stoneskin") activeEffect.resistances = ["bludgeoning", "piercing", "slashing"]
    if (key === "fire-shield") {
        const energy=threatEnergy(ctx,target,["cold","fire"],"cold")
        entry.retaliation=energy==="fire" ? "cold" : "fire"
        activeEffect.resistances=[energy]
    }
    if (key === "protection-from-energy") {
        activeEffect.resistances=[threatEnergy(ctx,target,["acid","cold","fire","lightning","thunder"],"fire")]
    }
    if (["foresight", "blur", "patient-defense", "holy-aura"].includes(key)) activeEffect.attackersDisadvantage = true
    if (key === "foresight") {
        activeEffect.attackAdvantage = true
        foresee(ctx,entry)
    }
    if (key === "patient-defense") activeEffect.dexSaveAdvantage = true
    if (key === "mirror-image") entry.images = 3
    if (["invisibility", "one-with-shadows"].includes(key) && applyCondition(ctx, target, "invisible")) entry.condition = "invisible"
    if (key==="one-with-shadows") {
        target.endShadows=()=>detach(ctx,entry)
        entry.onDetach=()=>{delete target.endShadows}
    }
    if (key==="enhance-ability") enhance(ctx,entry)
    if (detects(key)) detect(ctx,entry)
    if (key==="true-seeing") trueSight(ctx,target,entry)
    const sense = ({ darkvision: "darkvision", "see-invisibility": "seeInvisibility" })[key]
    if (sense) {
        const prior=target.senses?.[sense] ?? 0
        const next=Math.max(prior,key==="darkvision" ? 60 : Infinity)
        target.senses = { ...target.senses, [sense]: next }
        entry.onDetach=()=>{
            if (target.senses[sense]===next) target.senses={...target.senses,[sense]:prior}
        }
    }
    if (Object.keys(activeEffect).length) {
        entry.activeEffect = activeEffect
        target.activeEffects.push({ ...activeEffect, kind: key, sourceId: entry.id })
    }
    sim.log(state, actor.name + " — " + ctx.action.name + " → " + target.name)
}

export function zoneTrigger(ctx, entry, target, phase) {
    if (ctx.rule.ability==="dex") ctx={...ctx,saveOrigin:entry.zone}
    const { key, rule } = ctx
    if (key === "spirit-guardians" && entry.zone.exempt.includes(target.id)) return
    if (key === "guardian-of-faith" && target.team === ctx.actor.team) return
    if (key === "web" && target.srd?.webWalker) return
    if (["web", "black-tentacles"].includes(key)) {
        if (effect(target, key + "-caught")) {
            if (key === "black-tentacles") damage(ctx, target, spellAmount(ctx,"3d6","bludgeoning",target), "bludgeoning")
        } else if (!save(ctx, target, rule.ability)) {
            if (applyCondition(ctx, target, "restrained")) attach(ctx, target, {
                key:key+"-caught", condition:"restrained", escape:key==="web"?"str":"physical",
                fieldId:entry.id,remaining:Infinity
            })
            if (key === "black-tentacles") damage(ctx, target, spellAmount(ctx,"3d6","bludgeoning",target), "bludgeoning")
        }
        return
    }
    if (key === "grease" || key === "sleet-storm") {
        if (!save(ctx,target,"dex",ctx.action.saveDC,{knockProne:true})) applyCondition(ctx,target,"prone")
        if (key==="sleet-storm" && target.concentration && !save(ctx,target,"con"))
            ctx.sim.endConcentration(ctx.state,target,{reason:ctx.action.name})
        return
    }
    if (key === "stinking-cloud") {
        if (!target.immunities.includes("poison") && !doesNotBreathe(target)
            && immersed(ctx.state,entry.zone,target) && !save(ctx, target, "con")) ctx.sim.spendTurnAction(target)
        return
    }
    if (!rule.dice) return
    const noSave=key==="wall-of-fire" && phase!=="cast"
    const shapechanger=key==="moonbeam" && hasShapechanger(target)
    const saved=!noSave && save(ctx,target,rule.ability,ctx.action.saveDC,{disadvantage:!!shapechanger,ignoreCover:!!entry.zone.band,half:true})
    if (shapechanger && !saved) revertShape(ctx,entry,target)
    const multiplier=noSave ? 1 : saveMultiplier(ctx,target,saved,rule.ability)
    const amount=ctx.initialZoneRoll ?? (multiplier ? spellAmount(ctx,dice(ctx),rule.damage,target) : 0)
    const type=key==="wall-of-thorns" && phase==="cast" ? "piercing" : rule.damage
    const life=multiplier && !noSave && !saved && ctx.actor.srd?.origins?.rules["black-moon"]?lifeChannel(ctx,target):0
    const dealt=multiplier ? damage(ctx,target,amount+life,type,multiplier) : 0
    if (key==="dust-devil" && !saved && !target.dead){
        const p=entry.zone.position,t=target.position
        push(ctx,target,10,{vector:{x:t.x-p.x,y:t.y-p.y}})
    }
    if (key === "guardian-of-faith" && (entry.dealt += dealt) >= 60) detach(ctx, entry)
}

function createZone(ctx, target) {
    const { rule, key, actor, state } = ctx
    const zone=zoneShape(ctx,target)
    if (key==="forcecage" || key==="wall-of-force") {
        forceGeometry(ctx,zone,target)
        clearBoundary(ctx,zone)
        if (ctx.concentrationId && actor.concentration?.id!==ctx.concentrationId) return
    }
    const immediate=savesAtCreation(key)
    const track=rule.when || immediate || key==="entangle"
    const occupants=track ? zoneTargets(ctx,zone) : []
    if (immediate || rule.when && rule.ability) prepareSaves(ctx,knownToCaster(ctx,occupants))
    const zoneRule=key==="spirit-guardians" && actor.srd?.evil ? {...rule,damage:"necrotic"} : rule
    const entry = attach(ctx, actor, { zone, rule:zoneRule, anchor: target, triggered:rule.when?new Map():null,occupants:track?new Set():null,dealt:0,
        follows:key==="spirit-guardians",
        key:key==="entangle"?"entangle-field":key, condition:"", remaining:rule.rounds })
    if (ctx.action.srd?.zoneRounds) entry.remaining=ctx.action.srd.zoneRounds
    if (entry.removed) return
    if (zone.band) trackBand(state,entry)
    const first=immediate && rule.dice && occupants.length ?
        {...ctx,initialZoneRoll:spellAmount(ctx,dice(ctx),key==="wall-of-thorns"?"piercing":rule.damage,occupants)} : ctx
    for (const t of occupants) {
        entry.occupants.add(t.id)
        if (immediate) zoneTrigger(first, entry, t, "cast")
    }
    if (key==="daylight") prismWeather(ctx)
    if (key==="incendiary-cloud" || key==="wall-of-fire") igniteField(ctx,entry)
    if (!entry.removed) startWeather(ctx,entry)
    startMobile(ctx,entry)
    if (key==="web" && !entry.removed) startWeb(ctx,entry)
    if (key==="flaming-sphere" && !entry.removed) igniteSphere(ctx,entry.zone.position,2.5)
    return entry
}

function strike(ctx, targets) {
    const { key, actor, sim, state, action } = ctx
    const count = key === "flurry-of-blows" ? 2 : 1
    let attack = ["martial-arts", "flurry-of-blows"].includes(key) ? monkAttack(ctx)
        : skillWeapon(ctx,key)
    if (!attack) return
    for (let target of targets) for (let i = 0; i < count; i++) {
        if (!active(ctx,actor)) return
        if (i && attack.tags.includes("naturalWeapon")) attack=monkAttack(ctx)
        if (target.dead || target.currentHP <= 0 || !sim.canTarget(state, actor, target, attack)) {
            target = i && srdTargets(ctx)[0]
            if (!target) break
        }
        sim.resolveAttackDamage(state, actor, target, attack, ctx.roller, ctx.roundStats, attack.attacks?.[0] || attack)
    }
}

function follow(ctx) {
    const { actor, key, action } = ctx
    const slot = ["maximilians-earthen-grasp", "sunbeam", "call-lightning", "vampiric-touch", "flame-blade", "eyebite", "telekinesis", "telekinetic-ring", "produce-flame"].includes(key) ? "action" : "bonus"
    const next = new action.constructor({
        ...action, id: action.id + "-repeat", actionSlot: slot, costs: [], uses: 0, consumesSpellSlot: false,
        requiresSpellSlot: false, tags: ["repeat", key], srd: { ...action.srd, follow: true, vocal: false, level: ctx.slot }
    })
    if (action.tags.includes("spell")) next.srd.spellEffect=true
    if (key==="call-lightning") {
        next.srd.storm=!!ctx.storm
        delete next.srd.metamagic
    }
    const entry=attachBuff(ctx,actor,{follow:next})
    if (entry && !entry.removed) actor.actions.push(next)
}

function recordAction(ctx,candidates,slot,placement) {
    const {sim,state,actor,action}=ctx
    if (!state.options.showDebugRun) return
    if (state.options.showDecisionReasons && action.srd?.metamagic)
        sim.logReasoning(state,actor.name+" выбирает "+choiceLabel(action))
    const objectId=ctx.sizeObject?.id ?? ctx.prismTarget?.id ?? ctx.dispelPlan?.id ?? ctx.forceTarget?.id
    const chosen=placement ?? ctx.declaredBolt?.hits
    const pendingArea=ctx.rule.size && !objectId && !chosen
    const targetId=objectId ?? chosen?.[0]?.id ?? (pendingArea?undefined:candidates[0].id)
    const event=sim.emit(state,"action",actor,{action:action.name,name:action.name,actionId:action.id,sourceId:action.sourceId,targetId,slot})
    // Damage areas may be chosen only after reactions. Use the actual
    // selection without re-running the targeting decision for replay.
    if (pendingArea) ctx.areaFrame=event
}

export function runSrdAction(input, event) {
    if(input.action.srd?.key==="origin")return runOrigin(input,event)
    const { actor, action, sim, state, roller } = input
    const key = keyOf(action)
    const rule = srdRule(key)
    if (!rule?.family || rule.family === "reaction" || !active(input, actor) || !srdAllowed(actor, action) ||
        (!input.prepaid && !sim.isActionAvailable(action, state.options, actor))) return false
    const candidates = input.warTarget ? [input.warTarget] : input.declaredBolt?.candidates ?? input.declaredSummon ?? input.declaredForms ?? input.declaredScene ?? srdTargets(input)
    if (!candidates.length) return false
    const ctx = { ...input, event, key, rule }
    let placement=input.warTarget && candidates
    if (areaControl(key)) {
        placement=selectTargets(ctx,candidates)
        if (!placement.length) return false
    }
    if (!action.srd.follow && action.srd.metamagic==="heightened-spell" && state.options.useAdvantage===false) return false
    if (!action.srd.follow && (action.srd.savingTargetId!=null || action.srd.protectIds!=null)) {
        const slot=sim.effectiveSlot(actor,action) ?? action.spellLevel
        const preview={...ctx,slot,up:Math.max(0,slot-action.spellLevel),preview:true}
        const group=knownToCaster(ctx,placement ?? saveSelection(preview,candidates))
        prepareSaves(preview,group)
        if (action.srd.metamagic==="heightened-spell" && !preview.castSaves?.heightened ||
            action.srd.metamagic==="careful-spell" && !preview.castSaves?.careful?.size) return false
    }
    if (input.prepaid) {
        ctx.slot=input.prepaid.slot
        ctx.up=Math.max(0,ctx.slot-(action.srd.baseLevel ?? action.spellLevel))
        return resolvePaidAction(ctx,candidates,placement)
    }
    if (action.srd.castTurns > 1) {
        const pending = actor.srdCasting
        if (pending?.lastRound === state.round) return false
        if (pending?.action.id !== action.id) {
            if (actor.concentration) sim.endConcentration(state, actor, { reason: action.name })
            const id = "casting-" + actor.id + "-" + action.id
            actor.concentration = { id, actionName: action.name }
            actor.srdCasting = attach({ ...ctx, concentrationId: id }, actor, {
                key: "casting", remaining: Infinity, progress: 0,
                onDetach() { delete actor.srdCasting }
            })
        }
        actor.srdCasting.lastRound = state.round
        if (++actor.srdCasting.progress < action.srd.castTurns) {
            // The action still counts as casting this turn. Only the cost
            // waits for completion of the uninterrupted cast.
            sim.consumeAction(actor, { ...action, costs: [], consumesSpellSlot: false, consumesResource: false })
            recordAction(ctx,candidates,0)
            sim.emit(state, "casting", actor, { action: action.name, progress: actor.srdCasting.progress })
            return true
        }
        detach(ctx, actor.srdCasting)
    }
    if (key === "lay-on-hands") {
        ctx.lay=priceLayOnHands(ctx,candidates)
        if (!(ctx.lay.cost>0)) return false
    }
    let paid = ctx.lay ? { ...action, costs: [{ ...action.costs[0], cost: ctx.lay.cost }] } : action
    if (toggledGear(key)) paid=gearPrice(actor,action)
    // Price the actual placement once. A second selection could roll a different
    // group of targets after the item has already been charged.
    let extra = 0
    if (action.srd.chargeScaling && !ctx.prismTarget) {
        if (!placement) {
            const trial={...ctx,slot:action.srd.level,up:0}
            placement = selectTargets(trial,candidates)
            ctx.areaCenter=trial.areaCenter
            ctx.areaPlacement=trial.areaPlacement
            if (!placement.length) return false
        }
        extra = wandExtraCharges(ctx,placement)
        if (extra) paid = {...action,costs:[{...action.costs[0],cost:1+extra},...action.costs.slice(1)]}
    }
    if (action.srd.metamagic === "empowered-spell") {
        // Eligibility was checked above, but an interrupted cast or miss has no damage dice.
        paid = { ...paid, costs: paid.costs.slice(0, -1), consumesResource: paid.consumesSpellSlot }
    }
    if (key==="amulet-of-the-planes" && check(ctx,actor,"int",15)<15) {
        // The activation was attempted, but no spell was cast.
        sim.consumeAction(actor,{...paid,tags:["magicItem"]})
        recordAction(ctx,candidates,0)
        travelPlane(ctx,true)
        return true
    }
    if(state.mageSlayers)beforeCast(ctx)
    const slot = sim.consumeAction(actor, paid,{state}) || (action.srd.level || action.spellLevel) + extra
    ctx.slot = slot
    ctx.up = Math.max(0, slot - (action.srd.baseLevel ?? action.spellLevel))
    recordAction(ctx,candidates,slot,placement)
    if(action.srd.gem && !readGem(ctx))return true
    if (action.srd.origin === "chains-of-carceri") (actor.srdChains ??= new Set()).add(candidates[0].id)
    if (delaySpell(ctx,slot)) {
        if (action.srd.powerStaff && paid.costs.some(c=>c.key==="uses:"+action.sourceId && c.cost>0)) {
            // The charge is already spent. The delayed cast may finish after a
            // roll of 1 but the original action must never bypass exhaustion.
            actor.srdDelayedSpell.action={...action,srd:{...action.srd,powerStaff:false}}
            finalPower(ctx,action.sourceId,"uses:"+action.sourceId)
        }
        return true
    }
    if (key==="wand-of-paralysis") {
        const resolved=resolvePaidAction(ctx,candidates,placement)
        lastWandCharge(ctx)
        return resolved
    }
    if (key==="wand-of-wonder") {
        const spell=rollWonder(ctx,candidates[0])
        return spell ? resolvePaidAction(spell.ctx,candidates,spell.targets) : true
    }
    if (action.srd.powerStaff) {
        const pool="uses:"+action.sourceId
        if (actor.pools[pool]===0 && paid.costs.some(c=>c.key===pool && c.cost>0)) {
            try { return resolvePaidAction(ctx,candidates,placement) }
            finally { finalPower(ctx,action.sourceId,pool) }
        }
    }
    return resolvePaidAction(ctx,candidates,placement)
}

function resolvePaidAction(ctx,candidates,placement) {
    const {actor,action,sim,state,roller,rule,key,slot}=ctx
    if (counter(ctx, action, slot)) return true
    if (key==="disintegrate" && ctx.forceTarget) {
        destroyForce(ctx)
        return true
    }
    if (rule.concentration && !action.srd.noConcentration && !action.srd.follow && !(key==="bestow-curse" && slot>=5) && !(key==="major-image" && slot>=6)) {
        const defer=mayDefer(actor,action,rule)
        if (actor.concentration && !defer) sim.endConcentration(state, actor, { reason: action.name })
        ctx.concentrationId = actor.id + "-" + action.id + "-" + (state.srdSerial = (state.srdSerial || 0) + 1)
        const focus={ id:ctx.concentrationId, actionName:action.name, level:slot }
        if(defer)ctx.pendingFocus={...focus,actor}
        else actor.concentration=focus
    }
    if (ctx.sizeObject) {
        changeObject(ctx,ctx.sizeObject)
        return true
    }
    if (ctx.doublePlan) {
        castDouble(ctx)
        return true
    }
    if (ctx.prismTarget) {
        if (action.srd.follow) ctx.concentrationId=effect(actor,key)?.concentrationId
        prepareDamage(ctx,[])
        castAtLayer(ctx,castSpace,createZone,resolveSave)
        finishDamage(ctx)
        return true
    }
    let targets = guardSpell(ctx,placement ?? selectTargets(ctx, candidates),candidates)
    if(action.tags.includes("spell"))challengeSpell(ctx,targets)
    if (ctx.areaFrame) ctx.areaFrame.targetId=targets[0]?.id
    if (targets[0] && state.options.showDecisionReasons && targetedRule(rule) && targets[0].team!==actor.team)
        explainOpponent(ctx,targets[0],rule.ability)
    if (key==="ray-of-enfeeblement" && state.catchingShields) {
        const taken=targets.length>1 ? new Set(targets) : null
        ctx.beamAim=spellAim(state,actor,action,action,true)
        targets=targets.map(t=>{
            const next=intercept(ctx,t,taken,ctx.beamAim)
            taken?.add(next)
            return next
        })
    }
    if (!targets.length) {
        if (ctx.concentrationId && !ctx.pendingFocus) sim.endConcentration(state,actor,{reason:action.name})
        return true
    }
    if (state.world && ["thunderwave","shatter","fireball","knock"].includes(key)) {
        sim.spellSound(state,actor,action,key==="thunderwave" ? null : ctx.areaCenter ?? targets[0].position)
    }
    if (!ctx.dispelPlan && rule.family!=="attack" && action.tags.includes("spell")) for (const t of targets) interruptMemory(ctx,t)
    if (rule.family==="attack" && targets.length>1) ctx.selected=new Set(targets)
    if (!savesAtCreation(key) && (!rule.when || action.srd.follow)) {
        const group=(rule.areaSave || rule.delayedArea || rule.deferredSave) && !action.srd.follow ?
            knownToCaster(ctx,saveSubjects(ctx,targets)) : targets
        prepareSaves(ctx,group)
    }
    prepareDamage(ctx,targets)
    if (rule.repeat && !action.srd.follow) follow(ctx)
    if (action.srd.follow) ctx.concentrationId = effect(actor, key)?.concentrationId
    switch (rule.family) {
        case "grant":
            if(key==="aura-of-life" || key==="aura-of-purity")registerSpellAura(ctx,attach(ctx,actor))
            else if(key==="wall-of-water")raiseWaterWall(ctx,targets[0])
            else if(key==="warding-wind"){
                const entry=attach(ctx,actor,{anchor:actor,follows:true,
                    zone:{kind:"difficultTerrain",position:{...actor.position},radius:10,size:actor.size,
                        blockedByWalls:true,exceptId:actor.id,auraBody:true,wardingWind:true}})
                registerSpellAura(ctx,entry)
                clearWind(ctx,entry)
            }else if(key==="aura-of-vitality"){
                if(action.srd.follow)healTargets({...ctx,slot:action.srd.level},targets.slice(0,1))
            }else if(key==="earthbind"){
                if(!save(ctx,targets[0],"str")){
                    const entry=attach(ctx,targets[0])
                    onFlightEnd(ctx,entry)
                    earthboundDescent(ctx,entry)
                }
            }else if(key==="gust"){
                if(!save(ctx,targets[0],"str"))push(ctx,targets[0],5)
            }else castEnchant(ctx,targets[0])
            break
        case "scene":
            if (ctx.scenePlan?.voice) raiseVoice(ctx)
            else if (ctx.scenePlan?.flame || ctx.scenePlan?.dismiss) changeBrightness(ctx)
            else if (ctx.scenePlan?.create) createHelper(ctx)
            else if (ctx.scenePlan?.object) {
                const plan=ctx.scenePlan
                plan.existing.position={...plan.position}
                moveObject(ctx,plan)
                if (!plan.delivered) action.srd.objectId=plan.object.id
                else if (plan.existing.action.srd.objectId==null) delete action.srd.objectId
            }
            else sim.resolveSceneSpell(ctx,targets)
            break
        case "space":
        case "special": {
            if (key==="contagion") {
                for (const target of targets) castContagion(ctx,target,()=>srdTargets(ctx))
                break
            }
            const cast=rule.family==="space" ? castSpace : castSpecial
            if (action.srd.metamagic==="twinned-spell") for (const t of targets) cast(ctx,[t])
            else cast(ctx,targets)
            break
        }
        case "monster": castMonsterPower(ctx,targets[0],candidates); break
        case "equipment": castEquipment(ctx, targets, candidates); break
        case "attack":
            if (key==="arcane-hand") {
                commandHand(ctx,targets[0],origin=>attack(ctx,targets[0],origin))
                break
            }
            if (key==="produce-flame" && targets[0]===actor) { follow(ctx); break }
            if (key !== "flame-blade" || action.srd.follow) for (const target of targets) attack(ctx, target)
            if (key==="produce-flame" && effect(actor,key)) detach(ctx,effect(actor,key))
            break
        case "missiles": {
            const target = targets[0]
            if (wardsFor(target)?.brooch || temporaryArmor(target)>=5) break
            if (!react(ctx, target, "shield")) {
                const value=spellAmount(ctx,"1d4+1","force",target)
                for (let i = 0, n=hitCount(ctx); i < n && !target.dead; i++) damage(ctx, target, value, "force")
            } else grantShield(target)
            break
        }
        case "save": resolveSave(ctx, targets); break
        case "heal": healTargets(ctx, targets); break
        case "cure":
            if (key === "spare-the-dying") {
                for (const t of targets) {
                    t.lifeState="stable"
                    t.deathSuccesses=t.deathFailures=0
                }
            } else {
                for (const target of targets) treat(ctx,target,treatmentsFor(target,key,1))
            }
            break
        case "dispel": dispel(ctx, targets[0]); break
        case "condition":
            if (key==="quasit-scare") breakVeil(ctx)
            if (key==="command") ctx.commandWord=commandWord(ctx,targets)
            if (key==="resilient-sphere") castGlobe(ctx,targets[0])
            else if (key==="faerie-fire") outlineGroup(ctx,targets,control)
            else if (key==="draconic-presence") castPresence(ctx,targets)
            else if (key==="eyebite") for (const t of targets) castGaze(ctx,t)
            else if (key==="compulsion") {
                if (action.srd.follow) directCompulsion(ctx,targets)
                else {
                    for (const t of targets) control(ctx,t)
                    const anchor=effect(actor,key)
                    if (anchor && !anchor.bound?.size) detach(ctx,anchor)
                }
            } else if (key==="entangle") {
                ctx.field=createZone({...ctx,rule:{kind:"difficultTerrain",radius:10,rounds:10}},candidates[0])
                for(const t of state.combatants) {
                    if (ctx.field.occupants.has(t.id) && t.currentHP>0 && !t.srdIsolated) control(ctx,t)
                }
            } else for (const target of targets) control(ctx, target)
            break
        case "power": for (const target of targets) power(ctx, target); break
        case "pool": hitPointPool(ctx,targets,roller.roll(dice(ctx))); break
        case "buff":
            if (key==="enhance-ability") ctx.enhancement=enhancementChoice(action,targets)
            for (const target of targets) buff(ctx,target)
            break
        case "zone":
            if (ctx.dance) dance(ctx)
            else if (ctx.lightPlan) {
                castSource(ctx)
                if (key==="daylight") prismWeather(ctx)
            }
            else if (key==="wall-of-stone") wall(ctx,targets[0])
            else if (action.srd.follow) moveField(ctx,targets[0],zoneTrigger)
            else createZone(ctx,targets[0])
            break
        case "form": {
            // Grant every body before any fall can remove the first effect
            // and prematurely end concentration. A single reaction may
            // protect multiple creatures that fell at the same instant.
            const change=targets.length>1 && !ctx.falls ? {...ctx,falls:[]} : ctx
            for (const target of targets) {
                if (key==="polymorph" && actor.team!==target.team && save(ctx,target,"wis")) continue
                transform(change,target)
            }
            if (change!==ctx && change.falls.length) settleFalls(ctx,change.falls)
            if (key==="giant-insect") orderFollowers(ctx)
            break
        }
        case "summon": resolveCall(ctx); break
        case "teleport": teleport(ctx); break
        case "strike": strike(ctx, targets); break
        case "control":
            stopTime(ctx)
            break
        default: throw new Error("Unknown SRD family " + rule.family)
    }
    finishDamage(ctx)
    if (ctx.concentrationId && actor.concentration?.id===ctx.concentrationId && ![...(state.srdEffects || [])].some(e => e.concentrationId === ctx.concentrationId)) actor.concentration = null
    return true
}
