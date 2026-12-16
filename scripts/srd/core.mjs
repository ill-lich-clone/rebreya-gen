import {getSaveBonus} from "../combat/actor-stats.mjs"
import {magicFlags} from "../combat/magic.mjs"
import {isJoint,endJoint} from "../origins/cooperation.mjs"
import {share} from "../origins/rounding.mjs"
import {giftSave} from "../origins/talents.mjs"
import {settleFocus,hideOneComponent} from "../origins/casters.mjs"
import {intimidateBonus} from "../origins/banner.mjs"
import {heart,scare} from "../origins/fear.mjs"
import {redirectHealing} from "../origins/dying.mjs"
import {exposeCover} from "../origins/oaths.mjs"
import {raiseShield} from "../origins/shields.mjs"
import {breakSpell} from "../origins/casters.mjs"
import {bastion} from "../origins/giants.mjs"
import {rememberSpellAuras,windDeaf} from "../origins/auras.mjs"
import {touchPoison} from "../origins/strikes.mjs"
import {damageRules} from "../origins/damage.mjs"
import {closeDefense} from "../origins/strikes.mjs"
import {armorPenalty} from "../combat/equipped.mjs"
import {syncPower} from "./staff-power.mjs"
import {plateDistance} from "./reaction-items.mjs"
import {coverBetween} from "../scene/interposition.mjs"
import {drowning} from "../scene/water.mjs"
import { changesMovement, spellSlow, refreshMovement, resetMovement, restrictsMovement, freeMovement } from "./movement-effects.mjs"
import { forcedSteps } from "../scene/path.mjs"
import {touchesBand} from "../scene/wall-band.mjs"
import { body } from "../scene/geometry.mjs"
import { webCell } from "../scene/web.mjs"
import { srdRule } from "./rules.mjs"
import { spellCheck } from "./checks.mjs"
import { antimagicAt, effectSuppressed, ethereal, outlined, spaceAllowed, spaceCanTarget, songSuppressed } from "../scene/space-guards.mjs"

export const sizeRank = actor => actor.srd?.sizeRank ?? Math.ceil(Math.max(actor.size.width,actor.size.height)) + 1
export const knows = (actor, key) => actor?.srd?.features?.[key] === true
// Conditions remain in the snapshot for duration, saves and source-specific
// removal. Only their consequences pause while an ally is in an active aura.
const auraContexts = new WeakMap()
export function rememberAuras(state,target) {
    rememberSpellAuras(state,target)
    if (target.srd?.monster?.horror) (state.srdHags??=new Set()).add(target)
    if (state.auraSources?.length) auraContexts.set(target,state)
    else auraContexts.delete(target)
}
export function suppressed(target,id,incoming=false) {
    if (!incoming && target.conditions?.some(c=>c.id===id && c.magical) &&
        target.conditions.every(c=>(c.id ?? c)!==id || effectSuppressed(target,c))) return true
    if (restrictsMovement(id)) return !!freeMovement(target) &&
        target.conditions.every(c=>c.id!==id || c.magical)
    if (!incoming && (id==="charmed" || id==="incapacitated") && target.srdLured && songSuppressed(target) &&
        target.conditions.every(c=>c.id!==id || c.sourceCombatantId===target.srdLured.actorId &&
            c.sourceActionId===target.srdLured.action.id)) return true
    if (id==="incapacitated") {
        return suppressed(target,"charmed") && target.conditions.every(c=>c.id!==id ||
            target.srdEffects?.some(e=>["hypnotic-pattern","modify-memory","luring-song"].includes(e.key) &&
                c.sourceCombatantId===e.actorId && c.sourceActionId===e.action.id))
    }
    if (id==="surprised" && (effect(target,"foresight") || knows(target,"alert") && target.currentHP>0 && !has(target,"unconscious"))) return true
    if (id==="charmed" && effect(target,"mind-blank") || id==="frightened" && effect(target,"heroism")) return true
    if (id!=="charmed" && id!=="frightened") return false
    if (!incoming && target.conditions?.some(c=>c.id===id && c.calmId) &&
        target.conditions.every(c=>c.id!==id || c.calmId)) return true
    if (knows(target,"mindless-rage") && target.activeEffects?.some(e=>e.kind==="rage" && !effectSuppressed(target,e))) return true
    const state=auraContexts.get(target)
    if (!state) return false
    const team=target.srdEffects?.find(e=>e.team)?.team ?? target.team
    const key=id==="charmed" ? "aura-of-devotion" : "aura-of-courage"
    return state.auraSources.some(a=>a.team===team && (target===a || !a.srdUncontrolled && !target.srdUncontrolled) && knows(a,key) && !a.dead && a.currentHP>0 &&
        !has(a,"unconscious") && (a===target || (!a.srdIsolated && !target.srdIsolated &&
            (state.world?.distance(a,target) ?? state.auraDistance(a,target))<=(level(a,"paladin")>=18 ? 30 : 10) &&
            state.world?.lineOfEffect?.(a,target)!==false)))
}
// An order changes targeting, never ownership in the result or death-save rules.
export const originalTeam = target => target.srdGiant?.team ?? target.srdOrder?.team ?? target.srdEffects?.find(e=>e.key==="possessed")?.original?.team ?? target.team
export const has = (target, id) => id==="deafened" && windDeaf(target) || target?.conditions?.some(c => c.id === id) && !suppressed(target,id)
export const effect = (target, key) => target?.srdEffects?.find(e => e.key===key && !effectSuppressed(target,e))
export const kind = target => target.srd?.kind || target.creatureType || ""
export const extraplanar = source => !!source?.srd?.feySpirit || ["aberration","celestial","elemental","fey","fiend","undead"].includes(kind(source))
export const warded = target => !!effect(target,"protection-from-evil-and-good") || knows(target,"purity-of-spirit")
export const challengeRating = value => ({ "1/8": 0.125, "1/4": 0.25, "1/2": 0.5 })[value] ?? Number(value)
export const mod = (actor, ability) => actor.abilityMods?.[ability] || 0
export const nearby = ({ sim, state }, actor, target, range) =>
    actor === target || !actor.srdIsolated && !target.srdIsolated && (state.world || ethereal(actor)===ethereal(target)) && sim.distance(state, actor, target) <= range && state.world?.lineOfEffect?.(actor, target) !== false
export function canSee({state,sim},actor,target,eyesOnly=false) {
    if (actor.srdIsolated || target.srdIsolated || target.hidden && actor!==target) return false
    if (state.world?.canSee) return state.world.canSee(actor,target,false,eyesOnly)
    const limited=actor.srd?.origins?.rules["blind-beyond"]?.[0]
    if(limited && (eyesOnly || sim.distance(state,actor,target)>limited.distance))return false
    const senses=actor.senses
    if (ethereal(actor)!==ethereal(target)) {
        const d=sim.distance(state,actor,target)
        if (ethereal(actor) ? d>60 : !(senses?.truesight>0 && senses.truesight>=d || senses?.seeInvisibility>0 && senses.seeInvisibility>=d)) return false
    }
    if (!eyesOnly && senses?.blindsight>0 && sim.distance(state,actor,target)<=senses.blindsight &&
        (!actor.srd?.monster?.echolocation || canHear({sim,state},actor,target,senses.blindsight))) return true
    if (has(actor,"blinded") || actor.sight?.visionMode==="blindness") return false
    if (actor===target || target.originBranded || target.oathBranded || target.spikeBy && target.spikeBy===actor.id && ethereal(actor)===ethereal(target) || outlined(target) || target.houndOwner && target.houndOwner===actor.id || !target.invisible && !has(target,"invisible") &&
        !target.activeEffects?.some(e=>e.kind==="greater-invisibility" && !effectSuppressed(target,e))) return true
    const reach=Math.max(senses?.seeInvisibility || 0,senses?.truesight || 0,knows(actor,"witch-sight") ? 30 : 0)
    return reach>0 && sim.distance(state,actor,target)<=reach
}
export function canHear({sim,state}, listener, speaker, feet) {
    if (listener.srdIsolated || speaker.srdIsolated || ethereal(speaker) && !ethereal(listener)) return false
    if (speaker.originBat || listener.srdSilenced && !listener.srdProxy || speaker.srdSilenced || has(listener,"deafened") ||
        has(listener,"silenced") || has(speaker,"silenced")) return false
    return state.world?.canHear?.(listener,speaker,feet) ?? sim.distance(state,listener,speaker)<=feet
}
export const active = (ctx, actor) => actor.engaged !== false && !actor.dead && ctx.sim.canAct(actor)
export const isWeapon = action => action?.tags?.includes("weaponAttack") || action?.tags?.includes("weapon")
export const keyOf = action => action?.srd?.key
export const maxed = dice => String(dice).replace(/(\d+)d(\d+)/gi, (_, n, d) => String(Number(n) * Number(d)))
export const level = (actor, klass) => actor.srd?.classes?.[klass] || actor.level || 1
export function martialArtsDie(actor) {
    if(actor.srd?.trainedArts || !actor.srd?.classes?.monk && actor.srd?.origins?.rules["martial-arts"])
        return 4+2*[6,10,14,17].filter(n=>actor.level>=n).length
    const monk = level(actor,"monk")
    return monk >= 17 ? 10 : monk >= 11 ? 8 : monk >= 5 ? 6 : 4
}
export const bardDie = actor => !actor.srd?.classes?.bard && actor.srd?.origins?.rules["bardic-inspiration"] ? 6 : [6, 8, 10, 12][Math.min(3, Math.floor(level(actor, "bard") / 5))]

// None of the current SRD beast forms can pronounce the owner's words.
// Beast Spells concerns spell components, not ordinary speech.
export const canSpeakCommand=actor=>!actor?.originBat && !(actor?.srdForm && actor.srd?.kind==="beast") &&
    !actor?.srdSilenced && !actor?.srdSmother && !has(actor,"silenced") && !has(actor,"silence")

export function lostAlterWeapon(actor,action) {
    if (!action?.srd?.alterWeapon) return false
    const e=effect(actor,"alter-self")
    return e?.natural!==action || e.id!==action.srd.alterWeapon || !actor.actions.includes(action)
}

export function srdAllowed(actor, action, withinSequence=false) {
    if(actor?.chainTether?.bindsHands && (action?.srd?.somatic || action?.tags?.includes("rwak")))return false
    if(actor?.nausea && action.tags?.includes("potion"))return false
    if (actor?.originShell && !actor.originShell.trait.cover &&
        !(action?.srd?.originKey==="shell" && action.srd.originVariant==="leave")) return false
    if (action?.srd?.embedded && !actor?.originDrawn)return false
    if (lostAlterWeapon(actor,action)) return false
    if (action?.srd?.powerStaff && actor.srdDrainedStaves?.has(action.sourceId)) return false
    // A previously queued action from the hidden sheet must not borrow the
    // fresh body's pool or fall back to the item's original number of uses.
    if (actor?.srdForm && !actor.actions.includes(action) &&
        actor.srdForm.original.actions.some(a=>a===action || a.id===action.id) &&
        !actor.actions.some(a=>a.id===action.id)) return false
    if ((actor?.srd?.carriesShield || actor?.srdHold && !actor.srd?.origins?.rules.trunk && !actor.srd?.origins?.rules["grapple-bonus"]) && action?.tags?.includes("twoHanded")) return false
    if (actor?.srdDropped?.size && !action?.srd?.follow &&
        (actor.srdDropped.has(action?.sourceId) || actor.srdDropped.has(action?.srd?.mainHand))) return false
    if ((action?.srd?.teleport || action?.srd?.pulse && !withinSequence) && (action.actionSlot==="legendary" ?
        (actor?.legendaryActionsRemaining??0)<action.legendaryCost :
        (actor?.actionSlotsRemaining??(actor?.turnActionSpent?0:1))<1)) return false
    if (action?.srd?.activeItem && (actor?.srdDestroyed?.has(action.sourceId) || actor?.srdMundane?.has(action.sourceId) ||
        action.actionSlot==="action" && (actor?.actionSlotsRemaining??(actor?.turnActionSpent?0:1))<=0)) return false
    if (action?.srd?.commandWord && (!canSpeakCommand(actor) ||
        actor?.srdMundane?.has(action.sourceId) || actor?.srdDestroyed?.has(action.sourceId))) return false
    if (actor?.srdSilenced && action?.srd?.key==="flame-tongue") return false
    if (action?.srd?.key==="wand-of-wonder" && (actor?.turnSpellCast?.bonusSpell || armorPenalty(actor?.srd))) return false
    if (action?.srd?.requiresVictory && actor?.srd?.elementalRings?.[action.srd.element]!==true) return false
    if (!spaceAllowed(actor, action)) return false
    if (actor?.srdFrozen || actor?.srdTimeStop && (!actor.srdTimeStop.extra || keyOf(action)==="time-stop")) return false
    if (actor?.srdIsolated && (!actor.srdSwallowed || actor.srdSuppressed || action?.type!=="attack" || action.isAoE) ||
        effect(actor, "maze") || effect(actor, "banishment")) return false
    if (actor?.srdRaging && (action?.tags?.includes("spell") || action?.consumesSpellSlot || action?.srd?.concentration)) return false
    if (action?.tags?.includes("magicItem") && effect(actor,"befuddlement")) return false
    if (!action?.tags?.includes("spell")) return true
    if (armorPenalty(actor?.srd) && !action.srd?.follow && !action.transferMark) return false
    return !effect(actor, "befuddlement") && !(action.srd?.vocal && (actor.originBat || actor.srdSilenced || actor.srdSmother))
}

const divinations = new Set(["hunters-mark","foresight","guidance","true-seeing","true-strike","see-invisibility","detect-evil-and-good"])
function drainTarget(actor,target,drain) {
    if (target.srdFeyCharm?.actor===actor && has(target,"charmed")) return true
    if (drain==="psychic") return false
    if (target.srd?.willing===true) return true
    return drain==="bite" && (has(target,"grappled") && target.conditions.some(c=>c.id==="grappled" &&
        c.sourceCombatantId===actor.id) || has(target,"restrained") ||
        ["incapacitated","stunned","unconscious","paralyzed","petrified"].some(id=>has(target,id)))
}

export function srdCanTarget(actor, target, action) {
    const chain=actor.chainHold
    if(chain && chain.target!==target && (action?.type==="attack" || action?.tags?.includes("attack")) &&
        (!chain.onlySource || action.sourceId===chain.action.sourceId))return false
    if(action?.srd?.selfOnly && actor!==target && actor.id!==target.id)return false
    if(action?.srd?.originTarget==="snake" && (kind(target)!=="beast" ||
        !/^(?:giant-)?(?:poisonous-|venomous-|constrictor-|flying-)?snake$/.test(target.srd?.species || target.srd?.identifier)))return false
    if (action?.srd?.wingAttack && actor===target ||
        action?.srd?.disruptLife && (actor===target || kind(target)==="undead")) return false
    if (target.srd?.monster?.immutableForm && ["polymorph","true-polymorph","enlarge-reduce","flesh-to-stone",
        "animal-shapes","gaseous-form","shapechange"].includes(keyOf(action))) return false
    if (action?.srd?.drain && !drainTarget(actor,target,action.srd.drain)) return false
    if (lostAlterWeapon(actor,action)) return false
    if (target.srdEffects?.length && (action?.transferMark || action?.tags?.includes("spell") &&
        (action.srd?.school==="div" || divinations.has(keyOf(action)))) && effect(target,"mind-blank")) return false
    if (action?.srd?.proneOnly && !has(target,"prone")) return false
    if (action?.srd?.constrictDC && !action.srd.tendril) {
        if (action.srd.attackMedium && sizeRank(target)>2 || action.srd.attackLarge && sizeRank(target)>3) return false
        if (!action.srd.claw && actor.srdHold && actor.srdHold.target!==target && (!action.srd.twoClaws ||
            actor.srdSecondHold && actor.srdSecondHold.target!==target)) return false
    }
    if (action?.srd?.excludeHeld && actor.srdHold?.target===target) return false
    if (actor === target) return true
    if ((actor.srdUncontrolled || target.srdUncontrolled) && actor.team===target.team) return false
    if (actor.srdIsolated && (actor.srdSwallowed?.actor!==target || actor.srdSuppressed ||
        action?.type!=="attack" || action.isAoE) || target.srdIsolated || !spaceCanTarget(actor, target, action)) return false
    return !effect(target, "banishment") && !effect(target, "maze") && !effect(target, "resilient-sphere")
        && !effect(actor, "resilient-sphere")
}

export function usePool(actor, key, cost = 1) {
    const value = actor.pools?.[key]
    if (!(value >= cost)) return false
    actor.pools[key] -= cost
    actor.resourceUses[key] = (actor.resourceUses[key] || 0) + cost
    actor.resourcesUsed += cost
    return true
}

export function react(ctx,actor,key,prefer) {
    const use=spendReaction(ctx,actor,key,prefer)
    if (!use || counter({...ctx,actor},use.action,use.slot)) return 0
    return use.slot
}

export function canReact(actor) {
    if (!actor?.reactionAvailable || actor.srdFrozen || actor.noAttackReaction || actor.srdLaw?.("reactions") || actor.originShell || actor.originWhip || actor.srdOrder?.key==="aboleth-enslave" || has(actor,"surprised") || actor.srdGhostHost) return false
    let leader=actor.srdReactionLeader
    if (!leader) return true
    const seen=new Set([actor])
    while (leader) {
        if (seen.has(leader) || !leader.reactionAvailable || leader.dead || leader.srdIsolated ||
            has(leader,"unconscious") || has(leader,"incapacitated") || has(leader,"stunned") ||
            has(leader,"paralyzed") || has(leader,"petrified")) return false
        seen.add(leader)
        leader=leader.srdReactionLeader
    }
    return true
}

export function takeReaction(actor) {
    if (!canReact(actor)) return false
    while (actor) {
        actor.endShadows?.()
        actor.reactionAvailable=false
        actor=actor.srdReactionLeader
    }
    return true
}

export function spendReaction(ctx,actor,key,prefer,legal) {
    if (!canReact(actor) || !active(ctx, actor)) return 0
    const eligible=a=>a.actionSlot==="reaction" && (keyOf(a)===key || a.reaction?.kind===key) &&
        (!legal || legal(a)) && ctx.sim.isActionAvailable(a,ctx.state.options,actor)
    const subtle=knows(actor,"subtle-spell") && ctx.state.combatants.some(foe=>foe.team!==actor.team &&
        foe.team!=="neutral" && foe.engaged!==false && canReact(foe) && knows(foe,"counterspell") &&
        active(ctx,foe) && nearby(ctx,foe,actor,60) && canSee(ctx,foe,actor) && canSee(ctx,actor,foe) &&
        foe.actions.some(a=>keyOf(a)==="counterspell" && ctx.sim.isActionAvailable(a,ctx.state.options,foe)))
    const variant=meta=>actor.actions.find(a=>a.srd?.metamagic===meta && eligible(a))
    const action=(subtle && actor.actions.find(a=>a.srd?.metamagic==="subtle-spell" && !a.srd.material && eligible(a))) ||
        (prefer && variant(prefer)) || actor.actions.find(eligible)
    if (!action) return null
    takeReaction(actor)
    const slot = ctx.sim.consumeAction(actor, action,{state:ctx.state}) || action.spellLevel || 1
    if (ctx.state.world && action.tags.includes("spell")) ctx.sim.observeSpell?.(ctx.state,actor,action)
    ctx.sim.log(ctx.state, actor.name + " — " + action.name)
    return {slot,action}
}

export function breakSanctuary(ctx,actor=ctx.actor) {
    const ward=effect(actor,"sanctuary")
    if (ward) detach(ctx,ward)
}

export function endConcealment(ctx,attacking=false) {
    const {actor,state}=ctx
    for (const e of actor.srdEffects ?? []) {
        if (e.key==="mislead" && e.condition==="invisible") {
            actor.conditions=actor.conditions.filter(c=>c.id!=="invisible" || c.sourceCombatantId!==actor.id || c.sourceActionId!==e.action.id)
            e.condition=""
            state.visibilityDirty=true
        } else if (e.key==="invisibility" || e.key==="dust-of-disappearance" || e.key==="ring-of-invisibility" || e.key==="one-with-shadows" || attacking && e.key==="sanctuary") detach(ctx,e)
    }
}
export function counter(ctx, action, level = action.spellLevel) {
    if (!action.tags?.includes("spell")) return false
    // Test a reaction against the moment of casting. Invisibility wears
    // off even when that spell is successfully interrupted.
    const interrupted=interruptCast(ctx,action,isJoint(action)?Math.min(9,level+2):level)
    endConcealment(ctx)
    return interrupted
}

function interruptCast(ctx,action,level) {
    const {actor,state,sim}=ctx
    const concealed=actor.srd?.origins && hideOneComponent(ctx,action)
    if ((action.srd?.componentless || action.srd?.metamagic === "subtle-spell" || action.srd?.archdruid || action.srd?.device) && !action.srd.material) return false
    for (const foe of state.combatants) {
        if(foe.engaged===false || foe.team===actor.team || foe.team==="neutral")continue
        if(concealed && canReact(foe) && (foe.srd?.origins?.rules["mage-slayer"] || knows(foe,"counterspell")) &&
            nearby(ctx,foe,actor,60) && canSee(ctx,foe,actor) && concealed(foe))continue
        if(state.mageSlayers && breakSpell(ctx,foe,action,level))return true
        if (!knows(foe, "counterspell") ||
            !nearby(ctx, foe, actor, 60) || !canSee(ctx, foe, actor)) continue
        const use = spendReaction(ctx,foe,"counterspell")
        if (!use) continue
        const {slot,action:reaction}=use
        if (counter({ ...ctx, actor: foe }, reaction, slot)) continue
        if (slot >= level || spellCheck(ctx,foe,reaction,10+level,actor) >= 10 + level) {
            breakSanctuary(ctx,foe)
            sim.log(state, actor.name + " — прервано " + action.name)
            return true
        }
    }
    return false
}

export const healableHP=target=>target.srdMummyRot ? 0 : Math.max(0,target.maxHP-target.currentHP-(target.srdIncurable || 0))
export const canRegainHP=target=>!target.dead && !target.srdMummyRot && (!target.srdIncurable || healableHP(target)>0) && !target.srd?.monster?.swarm && !drowning(target) && !target.srdEffects?.some(e=>e.key==="chill-touch" || e.key==="channel-negative-energy")
export function heal(ctx, target, value) {
    if (!canRegainHP(target)) return
    const applied = Math.max(0, Math.min(healableHP(target), target.fadedLife?share(target,value):Math.floor(value)))
    if (!applied || target.awakeAtZero && redirectHealing(ctx,target,applied)) return
    target.currentHP += applied
    if(target.tendonWound)detach(ctx,target.tendonWound)
    if (target.srdBerserk && target.srd?.monster?.berserk && target.currentHP===target.maxHP) delete target.srdBerserk
    if (target.lifeState !== "active") {
        target.lifeState = "active"
        target.deathSuccesses = target.deathFailures = 0
        target.conditions = target.conditions.filter(c => c.id !== "unconscious")
    }
    ctx.actor.healingDone += applied
    ctx.roundStats[originalTeam(ctx.actor) === "party" ? "partyHealing" : "enemyHealing"] += applied
    ctx.sim.log(ctx.state, ctx.actor.name + " восстанавливает " + target.name + " " + applied + " хитов")
    ctx.sim.emit?.(ctx.state, "heal", ctx.actor, { targetId: target.id, amount: applied })
}

export function curseDamage(actor,target) {
    const entry=effect(target,"bestow-curse")
    return entry?.necrotic && entry.actor===actor
}

export function spellParts(actor,target,action,parts,roller) {
    if(actor?.srd?.origins)parts=damageRules(actor,parts,action.tags?.includes("spell") || action.srd?.follow)
    if (!target.srdEffects?.length || !(action.tags?.includes("spell") || action.srd?.follow) || !curseDamage(actor,target))
        return parts
    return [...parts,{amount:roller.die(8),type:"necrotic",formula:"1d8",magical:true}]
}

export function damage(ctx, target, amount, type, multiplier = 1, action = ctx.action) {
    const { sim, state, actor, roller, roundStats } = ctx
    const magical=!!(action.tags?.includes("spell") || action.srd?.follow)
    const saveMargin=takeSaveMargin(ctx,target,action)
    const result = sim.finalizeRolledTypedDamage(state, target, spellParts(actor,target,action,[{type,amount,magical}],roller), { multiplier,action,actor })
    if (result.total > 0 || target.srd?.monster?.absorb===type || target.srd?.split && (type==="slashing" || type==="lightning")) sim.applyDamage(state, actor, target, { ...action, damageType: type }, result.total, roundStats,
        { adjusted:true, roller, parts:result.adjustedParts, saveMargin })
    return result.total
}

export function takeSaveMargin(ctx,target,action){
    const check=ctx.elementSave
    if(!check)return 0
    delete ctx.elementSave
    return check.target===target && check.action===action?check.margin:0
}

export function automaticFailure(target,ability) {
    return (ability==="str" || ability==="dex") && ["paralyzed","unconscious","stunned","petrified"].some(c=>has(target,c))
}

export function save(ctx, target, ability, dc = ctx.action?.saveDC, options = {}) {
    if(ctx.elementSave)delete ctx.elementSave
    if(ctx.actor?.nausea && ctx.action?.tags?.includes("spell"))dc-=ctx.actor.nausea
    if (!ability) return false
    const { sim, state, actor, roller, action } = ctx
    const mode = sim.saveRollMode(target,ability,state,target.srd?.monster?.sureFooted && !options.action ?
        {...options,action} : options)
    if(ctx.raisedShield)delete ctx.raisedShield
    const choices=ctx.castSaves
    if (choices?.heightened===target.id) {
        if (state.options.useAdvantage!==false) mode.disadvantage = true
        choices.heightened=null
    }
    if (choices?.sculpt?.has(target.id) || choices?.turn===state.srdTurn && choices?.careful?.has(target.id)) return true
    if(ability==="dex" && options.half && target.srd?.origins && raiseShield(ctx,target))ctx.raisedShield=target
    const event = (phase, extra) => ctx.event({ ...ctx, actor: target }, phase, { mode, ability, action, caster:actor, dc, ...extra })
    if (mode.autoFail) return !!target.srd?.monster?.legendaryResistance && event("saveFailed")
    event("saveMode")
    const base = getSaveBonus(target,ability)
    const origin=ctx.saveOrigin ?? (ctx.areaCenter ? {position:ctx.areaCenter,etherealPlane:ethereal(actor)} : actor)
    const cover=ability==="dex" && !options.ignoreCover && !["sacred-flame","fireball","meteor-swarm"].includes(keyOf(action)) ?
        coverBetween(state,origin,target):0
    let bonus = base + sim.rollActiveSaveBonus(state, target, ability, roller).total + closeDefense(sim,state,actor,target)
        + (cover && state.oathArchers?exposeCover(ctx,target,cover):cover)
    const roll = roller.d20(mode)
    if(state.banners && scare(action,options.repeatCondition))bonus-=intimidateBonus(ctx,actor,false)
    if(actor.bloodGift)bonus-=giftSave(ctx,target,ability,roll+bonus-dc)
    const element=actor.srd?.origins?.rules["element-master"]
    const result=options.result??(element?{}:undefined)
    if (result) result.total=roll+bonus
    const success = !mode.autoFail && (roll + bonus >= dc || event("saveFailed", { roll, bonus, result }))
    if(element && !success && result.total<dc)ctx.elementSave={target,action,margin:dc-result.total}
    if(target.srd?.origins?.rules.courage || target.encouraged)heart(ctx,target,success,options.repeatCondition)
    sim.log(state, target.name + " — " + ability + " " + roll + " + " + bonus + " / " + dc + (success ? " ✓" : " ×"))
    return success
}

export function protectedFromControl(ctx,target,id) {
    if (id==="surprised" && (effect(target,"foresight") || knows(target,"alert") && target.currentHP>0 && !has(target,"unconscious"))) return true
    if (id!=="frightened" && id!=="charmed") return false
    if (ctx.actor && knows(target,"natures-ward") && (ctx.actor.srd?.feySpirit || ["fey","elemental"].includes(kind(ctx.actor)))) return true
    if (ctx.actor && warded(target) && extraplanar(ctx.actor)) return true
    return suppressed(target,id,true)
}

// Falling and its impact are synchronous inside applyCondition. Register
// wake-up before that call, including falls triggered by lost concentration.
export function putToSleep(ctx,target,options) {
    const entry=attach(ctx,target,{...options,condition:"unconscious"})
    if (applyCondition(ctx,target,"unconscious")) return entry
    detach(ctx,entry)
}

export function applyCondition(ctx, target, id, action = ctx.action) {
    if (!id || target.dead) return false
    if (!target.currentHP && !target.awakeAtZero) {
        const s=action?.srd
        const hold=(s?.constrictDC || s?.inBody==="water") && (id==="grappled" || id==="restrained")
        const venom=s?.centipedes && (id==="poisoned" || id==="paralyzed")
        if (!hold && !venom && s?.key!=="swallow" && !(s?.inBody==="air" && id==="prone")) return false
    }
    return ctx.sim.applyCondition(ctx.state, ctx.actor, target, {
        ...action, conditionPayload: { id, level: 1, supported: true, remainingRounds: 0, durationRounds: 0 }
    })
}

// Only spells can be dispelled. Ambient sources on the snapshot retain their own priority.
export function dispelOverlappingLights(ctx) {
    const { state } = ctx
    const zones = state.srdZones
    if (!zones || zones.length < 2) return
    for (const dark of zones) {
        if (dark.removed || dark.zone.covered || dark.zone.absent || dark.zone.kind !== "darkness") continue
        if (dark.zone.feature && antimagicAt(state,dark.anchor)) continue
        for (const light of zones) {
            if (light.removed || light.zone.covered || light.zone.absent || light.zone.etherealPlane!==dark.zone.etherealPlane) continue
            const dispelsDark = dark.key === "darkness" && light.key === "daylight" && dark.level <= 3
            if (!dispelsDark && (light.zone.kind !== "light" && !light.zone.light || light.zone.feature || light.level > 2)) continue
            if (light.outlines && antimagicAt(state,light.anchor)) continue
            const a = dark.zone, b = light.zone
            const overlap = state.world?.lightsOverlap?.(a, b) ??
                (Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y) * 5 <= a.radius + (b.light?.dim ?? b.dimRadius ?? b.radius))
            if (!overlap) continue
            const ended = dispelsDark ? dark : light
            if (ended.outlines) ended.onConcentrationEnd({...ctx,holdLights:true},ended)
            else detach(ctx, ended)
            ctx.sim.log(state, ended.action.name + " — заклинание рассеяно")
            if (dispelsDark) break
        }
    }
}

export function checkReturningLights(ctx) {
    if (ctx.state.srdZones?.some(e=>(e.outlines || e.key==="darkness-aura") && e.zone.dormant)) dispelOverlappingLights(ctx)
}

export function syncZones(state) {
    const zones = state.srdZones ?? []
    if (zones.length>1) {
        const byName=new Map()
        for(const entry of zones) {
            if (!entry.rule?.when) continue
            const group=byName.get(entry.key) ?? []
            group.unshift(entry)
            byName.set(entry.key,group)
        }
        for (const group of byName.values()) {
            if (group.length>1) group.sort((a,b)=>(b.level ?? 0)-(a.level ?? 0))
            for (const e of group) e.overlaps=group.length>1 ? group : null
        }
    } else if (zones.length) zones[0].overlaps=null
    if (state.srdAntimagic) for (const e of zones) {
        if (e.outlines || e.key==="darkness-aura") e.zone.dormant=!!antimagicAt(state,e.anchor)
    }
    state.world?.setZones(zones.map(z => z.zone))
    refreshSilence(state)
}

export function interruptCountercharm(state,actor) {
    const performance=state.srdCountercharms?.get(actor)
    if (performance) detach({state},performance)
}

export function refreshSilence(state,entrants) {
    const silent = (state.srdZones ?? []).filter(z => z.zone.kind === "silence")
    if (entrants && !silent.length) return
    for (const actor of entrants ?? state.combatants) {
        actor.srdSilenced = silent.some(e => inside(state, e, actor))
        if (actor.srdSilenced && state.srdCountercharms?.size) interruptCountercharm(state,actor)
        if (actor.srdSilenced && actor.srdSong) actor.srdSong.stop()
    }
}

export function inside(state, field, actor) {
    if (effectSuppressed(actor,field)) return false
    const { position, radius } = field.zone
    const etherealPlane=field.zone.etherealPlane ?? ethereal(field.actor)
    if (!actor.position || !position || actor.srdIsolated || ethereal(actor)!==etherealPlane) return false
    if (field.zone.band) return touchesBand(field.zone.band,body(state.world?.grid ?? {type:1,feet:5},actor))
    if ((field.zone.kind === "difficultTerrain" || field.zone.shape==="cylinder" || field.zone.spreads) && state.world?.insideTerrain) return state.world.insideTerrain(field.zone, actor)
    if (field.zone.web) return webCell(field.zone.web,body({type:1,feet:field.zone.web.feet},actor))!==-1
    if (field.zone.shape==="cylinder") {
        const z=(actor.position.elevation ?? 0)-(position.elevation ?? 0)
        return z>=0 && z<=field.zone.height && Math.hypot(actor.position.x-position.x,actor.position.y-position.y)*5<=radius
    }
    if (field.zone.grounded && (actor.flying || effect(actor, "fly"))) return false
    const center = { position, ...position, etherealPlane, size: { width: 1, height: 1 } }
    if (state.world?.distance) return state.world.distance(center,actor)<=radius && state.world.lineOfEffect?.(center,actor)!==false
    return Math.max(Math.abs(position.x - actor.position.x), Math.abs(position.y - actor.position.y)) * 5 <= radius
}

// Changing or removing a body also ends containment. Incapacitation
// alone only ends a grapple, so keep the two lifecycles separate.
export function releaseStomach(ctx,actor) {
    if (actor.srdStomach) for (const entry of actor.srdStomach) detach(ctx,entry)
}

export function releaseGrips(ctx,actor) {
    if (actor.srdTendrils) for (const e of actor.srdTendrils) detach(ctx,e)
    if (actor.srdSecondHold) detach(ctx,actor.srdSecondHold)
    if (actor.srdHold) detach(ctx,actor.srdHold)
}

export function detach(ctx, entry) {
    const { state } = ctx
    const { target, actor, action } = entry
    if (entry.removed) return
    entry.removed = true
    state.srdEffects?.delete(entry)
    const owner=durationOwner(entry)
    if (owner?.srdDeferredTimers?.delete(entry) && !owner.srdDeferredTimers.size) delete owner.srdDeferredTimers
    state.dominations?.delete(entry)
    state.srdWakeable?.delete(entry)
    target.srdEffects = target.srdEffects?.filter(e => e !== entry)
    if (entry.zone) {
        state.srdZones = state.srdZones.filter(e => e !== entry)
        if (["web","black-tentacles","entangle-field"].includes(entry.key)) {
            for (const caught of state.srdEffects) if (caught.fieldId===entry.id) detach(ctx,caught)
        }
        if (entry.zone.kind==="antimagic") checkReturningLights(ctx)
        if (!ctx.holdLights) {
            syncZones(state)
            ctx.sim.emit(state, "zones", actor)
        }
    }
    if (state.world && ["invisible","blinded","unconscious","incapacitated","stunned","paralyzed"].includes(entry.condition)) state.visibilityDirty=true
    if (entry.condition) {
        target.conditions = target.conditions.filter(c =>
            c.sourceCombatantId !== actor.id || c.sourceActionId !== action.id || !entry.condition.split(" ").includes(c.id))
    }
    if (entry.activeEffect) target.activeEffects = target.activeEffects.filter(e => e.sourceId !== entry.id)
    if (entry.team) target.team = entry.team
    if (entry.hp || entry.hpLoss) {
        if (entry.hp) target.currentHP = Math.max(0, target.currentHP - entry.hp)
        ctx.sim.refreshMaximumHP(target)
    }
    if (entry.form) resetMovement(target)
    if (entry.original) {
        Object.assign(target, entry.original)
        if (target.srd?.powerGear) syncPower(target)
        if (entry.form && spellSlow(target)) target.AC-=2
        state.bardRosterSize = undefined
    }
    if (changesMovement(entry)) refreshMovement(target)
    if (entry.summon) {
        target.engaged = false
        target.dead = true
        target.currentHP = 0
        target.lifeState = "dead"
        target.excluded=true
    }
    if (entry.follow) {
        const keep=action=>action.id!==entry.follow.id && action.id!==entry.senses?.id && action!==entry.natural
        actor.actions=actor.actions.filter(keep)
        for (const saved of actor.srdEffects??[]) {
            if(saved.original?.actions) saved.original.actions=saved.original.actions.filter(keep)
        }
    }
    if (target.temporaryHPSource===entry.id) {
        target.tempHP=0
        target.temporaryHPSource=null
        delete target.tempHPOrigin
    }
    if (entry.concentrationId && actor.concentration?.id === entry.concentrationId &&
        ![...state.srdEffects].some(e => e.concentrationId === entry.concentrationId)) endJoint(state,actor)
    entry.onDetach?.(ctx, entry)
    if (entry.summon) ctx.sim.emit?.(state,"dismiss",actor,{targetId:target.id})
}

export const durationOwner=entry=>entry.expireOnTarget || entry.expireStartTarget ? entry.target : entry.actor

// A one-turn effect on another combatant still needs the source's next
// initiative slot if the source dies. No turn or global death scan is needed.
export const needsNextSlot=e=>e.keepDeadline || e.remaining===1 && e.actor!==e.target && durationOwner(e)===e.actor

export function attach(ctx, target, extra = {}) {
    if(ctx.pendingFocus)settleFocus(ctx)
    const { actor, state, action } = ctx
    const key = extra.key ?? keyOf(action)
    const rule = srdRule(key)
    const existing = key==="palm-mark" ? actor.srdPalm : target.srdEffects?.find(e=>e.key===key)
    if (existing && !action.srd?.pulse && !extra.summon && !extra.hound && !extra.flame && !extra.zone && !extra.wind && key!=="grapple" &&
        key!=="horror-nimbus" && key!=="horrific-appearance" && key!=="frightful-presence" && key!=="dreadful-glare") detach(ctx, existing)
    const id = "srd-" + (state.srdSerial = (state.srdSerial || 0) + 1)
    const entry = {
        ...magicFlags(extra,action),
        key, id, actor, actorId: actor.id, target, action, level: ctx.slot || action.spellLevel, concentrationId: ctx.concentrationId,
        castDamage:ctx.castDamage, castSaves:ctx.castSaves,
        remaining: rule?.rounds ?? 10, condition: rule?.condition, repeatSave: rule?.repeatSave,
        createdTurn: state.srdTurn, expireEnd: ["true-strike", "color-spray"].includes(key), ...extra
    }
    if (key==="countercharm") {
        entry.expireEnd=true
        ;(state.srdCountercharms??=new Map()).set(actor,entry)
        entry.onDetach=()=>state.srdCountercharms.delete(actor)
    }
    if (key==="palm-mark") {
        actor.srdPalm=entry
        entry.onDetach=()=>{if(actor.srdPalm===entry) delete actor.srdPalm}
    }
    if (action.srd?.metamagic === "extended-spell" && entry.remaining>=10 && entry.remaining<14400) entry.remaining = Math.min(14400, entry.remaining * 2)
    ;(state.srdEffects ??= new Set()).add(entry)
    if (needsNextSlot(entry)) (actor.srdDeferredTimers??=new Set()).add(entry)
    if (key === "sleep" || key==="sleep-breath" || key === "hypnotic-pattern" || key==="eyebite" && entry.condition==="unconscious")
        (state.srdWakeable ??= new Set()).add(entry)
    ;(target.srdEffects ??= []).push(entry)
    if (state.srdAntimagic?.size && entry.magical && !entry.antimagicImmune)
        (state.mobilityUsers??=new Set()).add(target)
    if(key==="grapple"){
        if(actor.srd?.origins?.rules["poison-skin"])touchPoison(ctx,actor,target,true)
        if(target.srd?.origins?.rules["poison-skin"])touchPoison(ctx,target,actor,true)
    }
    if (changesMovement(entry)) refreshMovement(target)
    if (entry.activeEffect) target.activeEffects.push({ kind:key, sourceId:id, ...entry.activeEffect, ...magicFlags(entry.activeEffect,entry) })
    if (entry.zone) {
        entry.zone.id = entry.id
        if (entry.magical && !entry.antimagicImmune && key!=="antimagic-field") entry.zone.magical=true
        entry.zone.etherealPlane=ethereal(actor)
        ;(state.srdZones ??= []).push(entry)
        if (ctx.holdLights) {
            entry.zone.spellLevel=entry.level
            return entry
        }
        if (entry.zone.light || ["darkness", "daylight", "light"].includes(entry.zone.kind)) {
            entry.zone.spellLevel = entry.level
            dispelOverlappingLights(ctx)
            if (entry.removed) return entry
        }
        syncZones(state)
        ctx.sim.emit(state, "zones", actor)
    }
    return entry
}

export function suspendFields(ctx,target,absent=true) {
    if (!ctx?.state?.srdZones?.length) return
    let changed=false
    for (const e of ctx.state.srdZones) {
        if (!e.follows || e.anchor!==target || !!e.zone.absent===absent) continue
        e.zone.absent=absent
        if (!absent && target.position) {
            e.zone.position={...target.position}
            e.zone.etherealPlane=ethereal(target)
        }
        changed=true
    }
    if (!changed) return
    if (!absent) dispelOverlappingLights(ctx)
    syncZones(ctx.state)
    ctx.sim.emit(ctx.state,"zones",ctx.actor)
}

export function breakPlanarLinks(ctx,target) {
    if (target.srdFeyCharm?.planeBound) detach(ctx,target.srdFeyCharm)
    if (target.srdCharmed) for (const e of target.srdCharmed) if (e.planeBound) detach(ctx,e)
}

export function isolate(entry,ctx,afterReturn) {
    const {target}=entry
    target.srdIsolated=true
    breakPlanarLinks(ctx,target)
    releaseStomach(ctx,target)
    suspendFields(ctx,target)
    entry.onDetach=turn=>{
        delete target.srdIsolated
        if (!target.dead) turn.sim.returnToScene(turn.state,target,turn)
        if (!target.srdSuppressed) suspendFields(turn,target,false)
        afterReturn?.(turn)
    }
}

function threatenedAllies(ctx,target) {
    const {actor,state,sim}=ctx
    const reach=Math.max(0,...target.actions.filter(a=>a.type==="attack" && !a.disabled &&
        !a.tags?.includes("ranged") && !a.tags?.includes("rwak")).map(a=>a.reach || 5))
    if (!reach) return null
    const allies=state.combatants.filter(t=>t!==actor && t.team===actor.team && !t.dead && t.engaged!==false &&
        t.currentHP<=t.maxHP/3 && !t.hidden && canSee(ctx,actor,t) && sim.distance(state,target,t)>reach)
    if (!allies.length) return null
    const next={size:target.size,levelId:target.levelId}
    return position=>{
        next.position=position
        return allies.some(t=>sim.distance(state,next,t)<=reach && state.world?.lineOfEffect?.(next,t)!==false)
    }
}

export function push(ctx,target,feet,{vector,optional=false,followStep,onBlocked,provoke=false}={}) {
    const {actor,state,sim}=ctx
    if (target.srdIsolated || target.dead || !actor.position || !target.position || target===actor) return
    if(feet>=5 && target.srd?.origins && bastion(ctx,target))return
    const grid=state.world?.grid || {type:1,feet:5,diagonals:0}
    if (!vector) {
        const start=body(grid,target),origin=body(grid,actor)
        vector={x:start.x-origin.x,y:start.y-origin.y}
    }
    const avoid=optional && threatenedAllies(ctx,target)
    if (target.srd?.wards?.dwarvenPlate) {
        feet=plateDistance(ctx,target,grid,feet,vector,avoid,followStep)
        if (!(feet>0)) return
    }
    let travel=state.world?.forcedMovement?.(target,state.combatants)
    for (const {position,cost} of forcedSteps(grid,target.position,vector,feet)) {
        if (target.chainTether && sim.distance(state,target.chainTether.actor,{position,size:target.size})>target.chainTether.reach)break
        if (avoid && avoid(position)) break
        if (travel ? !travel(position) : state.world?.canPlace?.(target,position,state.combatants)===false){
            if(!onBlocked?.(position,grid,feet))break
            travel=state.world?.forcedMovement?.(target,state.combatants)
            if(!travel?.(position))break
        }
        if (followStep && !followStep(position)) break
        if(provoke && sim.resolveOpportunityAttacks(state,target,target.position,position,ctx.roller,ctx.roundStats,false)===false)break
        target.position=position
        sim.moved(state,target,ctx.roller,ctx.roundStats,cost)
        if (target.dead || target.srdIsolated || target.position!==position) break
    }
}
