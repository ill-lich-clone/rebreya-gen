import {magicFlags} from "./combat/magic.mjs"
import {applicable,effectKind,effectOrigin,effectRounds,effectUuid,projectChanges,separatePrepared,transferable} from "./combat/foundry-effects.mjs"
import {curseGear} from "./origins/curses.mjs"
import {validRide,tokenRide} from "./origins/mount.mjs"
import {classBook,setAside} from "./origins/memory.mjs"
import {mainMelee} from "./origins/momentum.mjs"
import {takesPayload,payloadFor,isVolley,bindMagazines} from "./origins/arsenal.mjs"
import {chompSource} from "./combat/swallow-origin.mjs"
import {glarePower,mummySequence} from "./combat/mummy-origin.mjs"
import {duergarWeapon} from "./combat/duergar.mjs"
import {swarmBite} from "./combat/swarm.mjs"
import {npcPoison} from "./combat/monster-ammunition.mjs"
import {rangedPair,separateSequences} from "./combat/monster-sequence.mjs"
import {hitSaveData,gripData} from "./combat/monster-hit.mjs"
import {monsterItem,linkMonsterDrain,tentacleReach,monsterPower,monsterOrigin,drainsStrength,dragonBreath,secondaryBreath,markDragonDamage,markLegendaryArea,fieryTouch,presenceForSequence,disabledSequence,legendaryDetect} from "./combat/monster-origin.mjs"
import {actionsBySource,monsterActionCard} from "./combat/monster-coverage.mjs"
import {srdRule} from "./srd/rules.mjs"
import {normalizeWeapon,ordinaryWeaponActivity} from "./srd/weapon-action-profiles.mjs"
import { weaponProfile } from "./srd/magic-weapons.mjs"
import { applySrdFeatures, describeSrdItem } from "./srd/effects.mjs"
import { prepareOrigins, inspectOrigins, isOriginFeature } from "./origins/snapshot.mjs"
import { spellMethod,slotFree,npcSpellCosts } from "./srd/components.mjs"
import { isHeroPreview } from "./heroes/hero-factory.mjs"
import {waterWeaponTags} from "./scene/water.mjs"
import { feetPerUnit } from "./scene/units.mjs"
import { abilityItems, abilityArmor, adjusted } from "./srd/ability-items.mjs"
import { deviceSources } from "./srd/equipment.mjs"
import { getAbilityMods, getSaveBonuses, rollBonus, statValue, equipmentAC } from "./combat/actor-stats.mjs"
import { availableWeapon, unarmedStrike } from "./combat/equipped.mjs"
import { activityCosts } from "./combat/resources.mjs"
import { blessFields } from "./combat/bless.mjs"
import { CombatActionModel, CombatantModel, clampInteger, cleanFormula } from "./combat-simulator.mjs"
import { normalizeCr } from "./encounter-math.mjs"

class FoundryActorAdapter {
    static async fromCalculatorRows({ party = [], monsters = [] } = {}) {
        const warnings = []
        const combatants = []

        for (const row of party) {
            if (row?.excluded === true) continue
            const actor = await resolveActor(row.actorUuid)
            if (actor) {
                combatants.push(this.fromActor(actor, {
                    team: "party",
                    quantity: row.count,
                    source: row
                }))
                continue
            }

            combatants.push(this.fromManualRow(row, "party"))
            warnings.push(`${row?.name ?? "Персонаж"}: актор не найден, используются ручные значения`)
        }

        for (const row of monsters) {
            if (row?.excluded === true) continue
            const actor = await resolveActor(row.actorUuid)
            if (actor) {
                combatants.push(this.fromActor(actor, {
                    team: "enemy",
                    quantity: row.count,
                    source: row
                }))
                continue
            }

            combatants.push(this.fromManualRow(row, "enemy"))
            warnings.push(`${row?.name ?? "Противник"}: актор не найден, используются ручные значения`)
        }

        return { combatants, warnings }
    }

    static fromSelectedTokens() {
        const tokens = globalThis.canvas?.tokens?.controlled ?? []
        return tokens
            .map(token => this.fromToken(token))
            .filter(Boolean)
    }

    static fromToken(token, { team = null } = {}) {
        const document = token?.document ?? token
        let actor
        try { actor=token?.actor ?? (document!==token ? document?.actor : null) }
        catch { return null }
        if (!actor) return null
        const grid = getTokenGridData(document)
        const position = getTokenGridPosition(document, grid)
        const size = getTokenSize(document, actor)

        return this.fromActor(actor, {
            team: team ?? (document?.disposition===1 ? "party" : document?.disposition===-1 ? "enemy" : inferTeam(actor)),
            tokenId: document?.id ?? token?.id ?? "",
            quantity: 1,
            source: {
                img: getTokenImage(token, document),
                ride: tokenRide(document),
                position,
                size,
                warnings: grid.warning ? [grid.warning] : []
            }
        })
    }

    static fromActor(actor, { team = null, tokenId = "", quantity = 1, source = {}, trial = false } = {}) {
        const inferredTeam = team ?? inferTeam(actor)
        const level = getActorLevel(actor)
        const details = actor?.system?.details
        const rating = details?.cr?.value ?? details?.cr ?? details?.challenge
        const cr = rating == null || rating === "" ? "" : normalizeCr(rating, "")
        let items=collectionContents(actor?.items)
        const abilities = getAbilityMods(actor)
        const origins=actor.type==="character" || actor.flags?.["rebreya-gen"]?.origin ? inspectOrigins(actor,items,level||1) : null
        if(origins?.missing)items=items.filter(i=>!origins.missing.has(i))
        const devices=deviceSources(items)
        let gear=abilityItems(actor,devices.origins,abilities)
        if(origins?.keys?.has("curse-eater"))gear=curseGear(actor,items,origins,gear,abilities)
        const dice=actor.type==="character" ? level : statValue(actor.system?.attributes?.hd?.max,0)
        const health=gear?.con?.delta ? gear.con.delta*dice : 0
        const originalHP=getActorMaxHP(actor,{team:inferredTeam,cr,level})
        const maxHP=Math.max(1,originalHP+health)
        const proficiencyBonus = getProficiencyBonus(actor, level, cr)
        const saveBonuses = getSaveBonuses(actor, abilities, proficiencyBonus,gear)
        const warnings=[]
        const context = {
            paladin:paladinClass(actor,items),
            warnings,spellStats:new WeakMap(),items,gear,originKeys:origins?.keys,originWeapons:origins?.weapons,
            book:origins?.keys?.has("quick-prepare")?classBook(items):null,
            team: inferredTeam,
            cr,
            level,
            abilityMods: abilities,
            saveBonuses,
            proficiencyBonus
        }
        // Free-text matching is for untyped sheets. Authored racial features and
        // feats have stable keys (e.g. Fury of the Small is not Barbarian Rage).
        if (actor.type === "character") context.items = items.filter(i=>!isOriginFeature(i))
        const passiveEffects = getActorPassiveEffects(actor,context)
        const actions = getActorActions(actor, context)

        if (!actions.length) warnings.push("не удалось распознать действия. Добавлена расчётная «Базовая атака».")
        if (!actor?.system?.attributes?.hp) warnings.push("не удалось распознать HP")
        if (Array.isArray(source.warnings)) warnings.push(...source.warnings)
        const attributes=actor.system?.attributes ?? {}
        const activeEffects=[]
        const conditions=getActorConditions(actor,items,activeEffects)
        const exhaustion=conditions.find(c=>c.id==="exhaustion")?.level ?? 0
        const movement=actorMovement(actor,attributes.movement,exhaustion)
        const hp=attributes.hp
        const zero=readNumber(hp?.value,maxHP)<=0
        const death=zero ? attributes.death : null
        const stable=zero && (conditions.some(c=>c.id==="stable") || death?.success>=3)
        const prepared=exhaustion>=4 && (actor.hasConditionEffect?.("halfHealth") ?? Number.isFinite(hp?.effectiveMax))
        const hpAdjustment=readNumber(hp?.tempmax,0)
        const base=prepared ? (maxHP-hpAdjustment)*2 : maxHP-hpAdjustment
        const raw=actor._source?.system?.attributes?.hp?.max

        const fighter = new CombatantModel({
            id: actor.uuid || actor.id,
            baseId: actor.uuid || actor.id,
            name: actor.name ?? "Участник",
            team: inferredTeam,
            actorId: actor.id ?? "",
            tokenId,
            img: source.img || actor.img || "icons/svg/mystery-man.svg",
            maxHP,
            baseMaxHP:(prepared && raw===base+1 ? raw : base)+hpAdjustment,
            hpAdjustment,
            currentHP: health && !zero ? Math.max(1,readNumber(hp?.value,originalHP)+health) : readNumber(hp?.value,originalHP),
            dead:death?.failure>=3 || conditions.some(c=>c.id==="dead"),
            lifeState:stable ? "stable" : undefined,
            deathSuccesses:stable ? 0 : death?.success,
            deathFailures:death?.failure>=3 ? 3 : stable ? 0 : death?.failure,
            tempHP: readNumber(actor?.system?.attributes?.hp?.temp, 0),
            AC: getActorAC(actor, context),
            initiativeBonus: Number.isFinite(attributes.init?.total)
                ? adjusted(attributes.init.total,gear?.dex?.delta)
                : readNumber(adjusted(attributes.init?.mod,gear?.dex?.delta), abilities.dex ?? 0),
            proficiencyBonus,
            saveBonuses,
            abilityMods: abilities,
            strength:gear?.str?.value ?? actor.system?.abilities?.str?.value,
            movement,
            cr,
            level,
            quantity: quantity || source.count || 1,
            position: source.position,
            size: source.size ?? getActorSize(actor),
            depth: source.depth ?? actor.prototypeToken?.depth ?? 1,
            actions: actions.length ? actions : [buildFallbackAction({ team: inferredTeam, cr, level, abilityMods: abilities, proficiencyBonus })],
            riders: getActorRiders(actor, {
                items:context.items,
                level,
                cr,
                abilityMods: abilities,
                saveBonuses,
                proficiencyBonus
            }),
            resources: getResources(actor),
            spellSlots: getSpellSlots(actor),
            resistances: getTraitValues(actor, "dr"),
            vulnerabilities: getTraitValues(actor, "dv"),
            immunities: getTraitValues(actor, "di"),
            activeEffects,
            conditions: conditions.filter(c=>c.id!=="stable" && c.id!=="dead"),
            conditionImmunities: getTraitValues(actor, "ci"),
            passiveEffects,
            warnings,
            refuge: actor.flags?.["rebreya-gen"]?.refuge,
            stealth: adjusted(actor.system?.skills?.ste?.total,gear?.dex?.delta),
            passivePerception: adjusted(actor.system?.skills?.prc?.passive,gear?.wis?.delta),
            senses: actor.system?.attributes?.senses
        })
        if (activeEffects.length) separatePrepared(actor,fighter,activeEffects)
        applySrdFeatures(fighter, actor, {CombatActionModel, items, devices, gear,originKeys:origins?.keys,book:context.book,spellStats:context.spellStats, preview:trial && isHeroPreview(actor),
            proficiency:item=>getItemProficiencyBonus(item,actor,context),
            monsterSave:(item,id)=>readMonsterSave(item,actor,context,id),
            resolveCost:(formula,item,activity)=>resolveFormulaReferences(formula,actor,context,item,activity)})
        const ride=source.ride??actor.flags?.["rebreya-gen"]?.ride
        if(ride && validRide(ride))(fighter.srd??={}).ride={tokenId:ride.tokenId,shareHP:ride.shareHP===true}
        const rank=actor.flags?.["rebreya-main"]?.rank ?? actor.flags?.["rebreya-gen"]?.rank
        if(fighter.srd && Number.isSafeInteger(rank) && rank>=0)fighter.srd.rank=rank
        if(origins)prepareOrigins(actor,fighter,items,CombatActionModel,origins)
        if(context.book)setAside(fighter,context.book)
        if(fighter.actions.some(a=>a.tags.includes("firearm"))){
            bindMagazines(fighter,items,CombatActionModel)
            if(fighter.srd?.magazines && !fighter.actions.some(a=>a.type==="attack" && a.actionSlot==="action" &&
                a.tags.includes("mwak") && !a.disabled)){
                const fallback=unarmedStrike(context,getExtraAttackCount(actor,context))
                fighter.actions.push(new CombatActionModel({...fallback,srd:{emptyFallback:true}}))
            }
        }
        if (context.paladin.level && fighter.actions.some(a=>a.effect?.kind==="lay-on-hands" && !a.srd?.key))
            fighter.warnings.push("Наложение рук — упрощённое лечение по уровню паладина. Без карточки умения весь запас доступен за одно применение.")
        if (fighter.srd?.kind==="ooze" && fighter.actions.some(a=>a.srd?.split)) fighter.srd.split=true
        if (fighter.srd && monsterOrigin(actor)==="z85EsGS2GVWj46qE" && fighter.actions.some(a=>
            a.srd?.key==="guardian-shield" && a.executable && !a.disabled)) fighter.srd.guardianShield=true
        if (monsterOrigin(actor)==="qZyLwdx7lj5d1wfD" && fighter.srd)
            fighter.srd.tendrilsSpent=fighter.actions.find(a=>a.srd?.tendril)?.srd.spent
        if (fighter.srd?.ammoKinds?.includes("thrown")) addThrownSequences(fighter,actor,context)
        if (actor.type==="npc" && items.length) {
            const owner=monsterOrigin(actor),byId=actionsBySource(fighter)
            for (const item of items) {
                if (item.type==="spell" || !item.system?.activities) continue
                const activities=collectionContents(item.system.activities)
                const card=monsterActionCard(owner,item,activities,byId,fighter.srd?.monster)
                if (card && !card.mapped && !card.via && activities.some(a=>a && !a.disabled))
                    fighter.warnings.push((item.name || card.key)+" — нет отдельного действия в симуляторе")
            }
        }
        return fighter
    }

    static fromManualRow(row = {}, team = "enemy") {
        const cr = normalizeCr(row.cr, team === "enemy" ? "1" : "")
        const level = clampInteger(row.level, 1, 20, team === "party" ? 1 : 0)
        const maxHP = clampInteger(row.maxHP ?? estimateHP({ team, cr, level }), 1, 9999, 10)
        const ac = clampInteger(row.AC ?? row.ac ?? estimateAC({ team, cr, level }), 1, 60, 12)
        const attackBonus = clampInteger(row.attackBonus ?? estimateAttackBonus({ team, cr, level }), -20, 40, 3)
        const damageFormula = cleanFormula(row.damageFormula || estimateDamageFormula({ team, cr, level }))

        return new CombatantModel({
            id: row.actorUuid || row.id || `${team}-${String(row.name ?? "manual").toLowerCase()}`,
            baseId: row.actorUuid || row.id || `${team}-${String(row.name ?? "manual").toLowerCase()}`,
            name: row.name ?? (team === "party" ? "Персонаж" : "Противник"),
            team,
            img: row.img || "icons/svg/mystery-man.svg",
            maxHP,
            currentHP: row.currentHP ?? row.hp?.value ?? maxHP,
            AC: ac,
            initiativeBonus: 0,
            proficiencyBonus: team === "party" ? Math.max(2, Math.ceil(level / 4) + 1) : 2,
            position: row.position,
            size: row.size,
            actionSlotsPerTurn: row.actionSlotsPerTurn ?? row.actionSlots ?? row.actionsPerTurn,
            cr,
            level,
            quantity: row.count || row.quantity || 1,
            manual: true,
            actions: [new CombatActionModel({
                name: "Ручная атака",
                type: "attack",
                attackBonus,
                damageFormula,
                damageType: row.damageType || "",
                atWill: true
            })],
            warnings: ["ручной участник: результат зависит от допущений"]
        })
    }
}

function getActorActions(actor, context) {
    const items = context.items
    context={...context,charismaWeapon:hasCharismaWeaponFeature(actor,items),
        crossbowExpert:items.some(i=>i.type==="feat" && i.system?.identifier==="crossbow-expert"),
        gunner:items.some(i=>i.type==="feat" && i.system?.identifier==="gunner")}
    const actions = items
        .filter(item => isSupportedActionItem(item))
        .flatMap(item => mapItemActions(item, actor, context))
        .filter(Boolean)
    const featureActions = items
        .flatMap(item => [
            mapRageAction(item, actor, context),
            mapWoundedRageAction(item, actor, context)
        ])
        .filter(Boolean)

    if (!actions.length && (actor?.type==="character" ||
        items.some(i=>i.type==="weapon" && !availableWeapon(i)))) {
        actions.push(new CombatActionModel(unarmedStrike(context)))
    }
    const actionSet = actor?.type === "npc"
        ? applyNpcMultiattack(actions, actor, context)
        : applyExtraAttack(actions, actor, context)
    const derivedActions = getDerivedClassActions(actor, context, actionSet)

    return sortActorActions(mergeActions(mergeActions(actionSet, derivedActions), featureActions))
}

function sortActorActions(actions) {
    return [...actions].sort((left, right) => actionListPriority(right) - actionListPriority(left))
}

function actionListPriority(action) {
    const tags = Array.isArray(action?.tags) ? action.tags : []
    const slotScore = action?.actionSlot === "action" || !action?.actionSlot
        ? 100000
        : action?.actionSlot === "bonus"
            ? 10000
            : action?.actionSlot === "legendary"
                ? 5000
                : 0
    const sourceScore = (tags.includes("multiattack") ? 900 : 0)
        + (tags.includes("extraAttack") ? 700 : 0)
        + (tags.includes("twilight-sanctuary") || action?.effect?.kind === "twilight-sanctuary" ? 1200 : 0)
        + (action?.effect?.endOfTurnTempHpFormula ? 1000 : 0)
        + (tags.includes("effect") ? 300 : 0)
        + (tags.includes("weaponAttack") ? 500 : 0)
        + (tags.includes("spell") ? 100 : 0)
    const payloadScore = Math.max(0, Number(action?.averageDamage) || Number(action?.averageHealing) || 0)
    return slotScore + sourceScore + payloadScore
}

function getActorRiders(actor, context = {}) {
    const items = context.items ?? collectionContents(actor?.items)
    const divineSmites = items
        .filter(item => isDivineSmiteItem(item))
        .map(item => ({
            id: item?.uuid || item?.id || "divine-smite",
            name: item?.name || "Divine Smite",
            kind: "divine-smite",
            trigger: "weapon-hit",
            spellLevel: 1,
            damageType: "radiant",
            consumesSpellSlot: true,
            oncePerTurn: false,
            img: item?.img ?? "",
            sourceImg: item?.img ?? "",
            sourceId: item?.id ?? item?._id ?? "",
            sourceUuid: item?.uuid ?? "",
            sourceName: item?.name ?? "",
            tags: ["smite", "spellSlot", "radiant"]
        }))
    const radiantSoul = items
        .map(item => mapRadiantSoulRider(item, actor, context))
        .filter(Boolean)

    return dedupeRiders([...divineSmites, ...radiantSoul])
}

function getActorPassiveEffects(actor, context) {
    const itemPassives = context.items
        .flatMap(item => [
            mapRelentlessRagePassive(item, actor, context),
            mapGreatWeaponMasterPassive(item, actor, context),
            mapRecklessAttackPassive(item, actor, context)
        ])
        .filter(Boolean)
    return dedupePassiveEffects([...itemPassives, ...getDerivedClassPassiveEffects(actor, context)])
}

function getDerivedClassActions(actor, context = {}, existingActions = []) {
    return [
        mapLayOnHandsAction(actor, context, existingActions)
    ].filter(Boolean)
}

function getDerivedClassPassiveEffects(actor, context = {}) {
    return [
        mapAuraOfProtectionPassive(actor, context)
    ].filter(Boolean)
}

function mapLayOnHandsAction(actor, context = {}, existingActions = []) {
    const paladinLevel = context.paladin.level
    if (paladinLevel < 1) return null
    if (existingActions.some(action => hasActionTag(action, "lay-on-hands") || normalizeText(action?.name).includes("lay on hands") || normalizeText(action?.name).includes("\u043d\u0430\u043b\u043e\u0436\u0435\u043d\u0438\u0435 \u0440\u0443\u043a"))) return null

    const pool = Math.max(1, paladinLevel * 5)
    return new CombatActionModel({
        id: `${actor?.uuid || actor?.id || "paladin"}-lay-on-hands`,
        name: "Lay on Hands",
        type: "heal",
        actionSlot: context.paladin.rules==="2014" ? "action" : "bonus",
        healingFormula: String(pool),
        range: 5,
        uses: 1,
        usesRemaining: 1,
        consumesResource: true,
        resourceLabel: "Lay on Hands",
        sourceName: "Lay on Hands",
        img: "icons/magic/life/cross-yellow-green.webp",
        effect: {
            kind: "lay-on-hands",
            label: "Lay on Hands"
        },
        tags: ["feature", "paladin", "heal", "lay-on-hands"]
    })
}

function mapAuraOfProtectionPassive(actor, context = {}) {
    const paladinLevel = context.paladin.level
    if (paladinLevel < 6) return null
    const charismaBonus = Math.max(1, readNumber(context?.abilityMods?.cha ?? getAbilityMods(actor).cha, 0))
    return {
        id: `${actor?.uuid || actor?.id || "paladin"}-aura-of-protection`,
        kind: "aura-of-protection",
        name: "Aura of Protection",
        label: "Aura of Protection",
        sourceName: "Aura of Protection",
        auraRadius: paladinLevel >= 18 ? 30 : 10,
        saveBonusFormula: String(charismaBonus),
        saveAbilities: ["str", "dex", "con", "int", "wis", "cha", "death"],
        tags: ["feature", "paladin", "aura", "saveBonus"]
    }
}

function hasActionTag(action, tag) {
    return Array.isArray(action?.tags) && action.tags.includes(tag)
}

function dedupePassiveEffects(effects = []) {
    const seen = new Set()
    return effects.filter(effect => {
        const key = `${effect.kind}:${effect.sourceId || effect.sourceUuid || normalizeText(effect.sourceName || effect.name)}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

function dedupeRiders(riders) {
    const seen = new Set()
    return riders.filter(rider => {
        const key = `${rider.kind}:${rider.trigger}:${rider.damageType}:${normalizeText(rider.name)}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
}

function isDivineSmiteItem(item) {
    if (!["feat", "spell"].includes(item?.type)) return false
    const source=describeSrdItem(item)
    if (source) return source.key==="divine-smite"
    const raw = `${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`.toLowerCase()
    if (/radiant-strikes|improved[ -]?divine[ -]?smite|улучшенная божественная кара/.test(raw)) return false
    const text = normalizeText(`${raw} ${stripHtml(item?.system?.description?.value ?? "")}`)
    return raw.includes("divinesmite")
        || raw.includes("divine-smite")
        || text.includes("divine smite")
        || text.includes("paladin smite")
        || text.includes("paladin s smite")
        || text.includes("божественная кара")
        || text.includes("божественная кара паладина")
        || text.includes("паладинская кара")
}

function mapRadiantSoulRider(item, actor, context = {}) {
    if (!isRadiantSoulItem(item)) return null

    const level = clampInteger(context.level || getActorLevel(actor), 1, 20, 1)
    const abilityMods = context.abilityMods ?? getAbilityMods(actor)
    const proficiencyBonus = context.proficiencyBonus ?? getProficiencyBonus(actor, level, context.cr ?? "")
    const riderContext = {
        ...context, level, abilityMods, proficiencyBonus,
        saveBonuses: context.saveBonuses ?? getSaveBonuses(actor, abilityMods, proficiencyBonus)
    }
    const damageParts = collectionContents(item?.system?.activities)
        .flatMap(activity => getActivityDamageParts(activity, item, actor, riderContext))
        .filter(part => part?.formula)
    const firstPart = damageParts[0] ?? {}

    return {
        id: item?.uuid || item?.id || "radiant-soul",
        name: item?.name || "Radiant Soul",
        kind: "radiant-soul",
        trigger: "damage-hit",
        damageFormula: cleanFormula(firstPart.formula || String(level)),
        damageType: cleanFormula(firstPart.type || "radiant"),
        consumesSpellSlot: false,
        oncePerTurn: true,
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        tags: ["hitEffect", "radiant-soul", "radiant"]
    }
}

function isRadiantSoulItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    const description = normalizeText(stripHtml(item?.system?.description?.value ?? ""))
    return identifier.includes("radiant-soul")
        || identifier.includes("radiantsoul")
        || name === "radiant soul"
        || name.includes("\u0441\u0438\u044f\u044e\u0449\u0430\u044f \u0434\u0443\u0448\u0430")
        || (description.includes("extra radiant damage") && description.includes("attack or a spell"))
}

function mapRelentlessRagePassive(item, actor, context = {}) {
    if (!isRelentlessRageItem(item)) return null

    const barbarianLevel = getBarbarianLevel(actor) || context.level || getActorLevel(actor) || 1
    return {
        id: item?.uuid || item?.id || "relentless-rage",
        kind: "relentless-rage",
        name: item?.name || "Relentless Rage",
        label: item?.name || "Relentless Rage",
        sourceName: item?.name ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        saveAbility: "con",
        dc: 10,
        barbarianLevel,
        restoreFormula: describeSrdItem(item)?.key==="relentless-rage" ? "1" : String(barbarianLevel * 2),
        tags: ["passive", "rage", "relentless-rage"]
    }
}

function mapGreatWeaponMasterPassive(item, actor, context = {}) {
    if (!isGreatWeaponMasterItem(item)) return null

    const proficiencyBonus = context.proficiencyBonus ?? getProficiencyBonus(actor, context.level || getActorLevel(actor), context.cr ?? "")
    return {
        id: item?.uuid || item?.id || "great-weapon-master",
        kind: "great-weapon-master",
        name: item?.name || "Great Weapon Master",
        label: item?.name || "Great Weapon Master",
        sourceName: item?.name ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        attackPenalty: -Math.max(1, proficiencyBonus),
        damageBonus: Math.max(1, proficiencyBonus) * 2,
        requiresHeavy: true,
        tags: ["passive", "attack-modifier", "great-weapon-master"]
    }
}

function mapRecklessAttackPassive(item, actor, context = {}) {
    if (!isRecklessAttackItem(item)) return null

    return {
        id: item?.uuid || item?.id || "reckless-attack",
        kind: "reckless-attack",
        name: item?.name || "Reckless Attack",
        label: item?.name || "Reckless Attack",
        sourceName: item?.name ?? "",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        grantsAdvantage: true,
        grantsAttackersAdvantage: true,
        tags: ["passive", "advantage", "reckless-attack"]
    }
}

function isGreatWeaponMasterItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    return identifier.includes("great-weapon-master")
        || identifier.includes("great weapon master")
        || name.includes("great weapon master")
        || name.includes("\u043c\u0430\u0441\u0442\u0435\u0440 \u0431\u043e\u043b\u044c\u0448\u043e\u0433\u043e \u043e\u0440\u0443\u0436\u0438\u044f")
}

function isRecklessAttackItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    return identifier.includes("reckless-attack")
        || identifier.includes("reckless attack")
        || name.includes("reckless attack")
        || name.includes("\u0431\u0435\u0437\u0440\u0430\u0441\u0441\u0443\u0434\u043d\u0430\u044f \u0430\u0442\u0430\u043a\u0430")
}

function isRelentlessRageItem(item) {
    if (item?.type !== "feat") return false
    const identifier = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
    const name = normalizeText(item?.name ?? "")
    return identifier.includes("relentless-rage")
        || identifier.includes("relentless rage")
        || name === "relentless rage"
        || name.includes("\u043d\u0435\u043f\u0440\u0435\u043a\u043b\u043e\u043d\u043d\u0430\u044f \u044f\u0440\u043e\u0441\u0442\u044c")
}

function isSupportedActionItem(item) {
    const type = item?.type
    return ["weapon", "spell", "feat"].includes(type)
}

function isUsableAction(item) {
    return mapItemActions(item, item?.actor ?? null, {}).length > 0
}

function isPreparedOrAlwaysSpell(item, actor) {
    if (item?.type !== "spell") return true
    if (getSpellLevel(item) <= 0) return true
    if (actor?.type === "npc") return true

    const prepared = readNumber(item?.system?.prepared, NaN)
    if (prepared > 0) return true
    if (item?.system?.preparation?.prepared === true) return true

    const method = spellMethod(item)
    if (["always", "atwill", "innate", "pact"].includes(method)) return true

    return false
}

function getSpellLevel(item) {
    return clampInteger(item?.system?.level, 0, 9, 0)
}

function spellConsumesSlot(item) {
    if (item?.type !== "spell") return false
    if (getSpellLevel(item) <= 0) return false

    return !slotFree(item)
}

function mapRageAction(item, actor, context) {
    if (!isRageItem(item)) return null

    const barbarianLevel = getBarbarianLevel(actor) || context?.level || 1
    const usesData = item?.system?.uses ?? {}
    const fallbackUses = getDefaultRageUses(barbarianLevel)
    const uses = readNumber(usesData.max, fallbackUses)
    const usesRemaining = readNumber(usesData.max, 0) > 0
        ? getUsesRemaining(usesData)
        : uses

    return new CombatActionModel({
        id: item?.uuid || item?.id || "rage",
        name: item?.name || "Rage",
        type: "effect",
        actionSlot: item?.system?.activation?.type ?? "bonus",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "Rage",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        uses,
        usesRemaining,
        atWill: uses <= 0,
        consumesResource: uses > 0,
        resourceLabel: item?.name || "Rage",
        effect: {
            kind: "rage",
            label: item?.name || "Rage",
            durationRounds: 10,
            damageBonus: getRageDamageBonus(barbarianLevel),
            resistances: ["bludgeoning", "piercing", "slashing"],
            tags: ["rage"]
        },
        tags: ["feature", "rage", "effect"]
    })
}

function mapWoundedRageAction(item, actor, context) {
    if (!isWoundedRageItem(item)) return null

    const barbarianLevel = getBarbarianLevel(actor) || context?.level || 1
    const rageItem = collectionContents(actor?.items).find(entry => isRageItem(entry))
    const usesData = rageItem?.system?.uses ?? {}
    const fallbackUses = getDefaultRageUses(barbarianLevel)
    const uses = readNumber(usesData.max, fallbackUses)
    const usesRemaining = readNumber(usesData.max, 0) > 0
        ? getUsesRemaining(usesData)
        : uses

    return new CombatActionModel({
        id: item?.uuid || item?.id || "wounded-rage",
        name: item?.name || "Wounded Rage",
        type: "reaction",
        actionSlot: "reaction",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "Wounded Rage",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        uses,
        usesRemaining,
        atWill: uses <= 0,
        consumesResource: uses > 0,
        resourceLabel: rageItem?.name || "Rage",
        reaction: { kind: "rage-on-damage" },
        effect: {
            kind: "rage",
            label: rageItem?.name || "Rage",
            durationRounds: 10,
            damageBonus: getRageDamageBonus(barbarianLevel),
            resistances: ["bludgeoning", "piercing", "slashing"],
            tags: ["rage"]
        },
        tags: ["feature", "rage", "reaction", "rage-on-damage"]
    })
}

function isRageItem(item) {
    if (item?.type !== "feat") return false
    if (isRageBeyondDeathItem(item) || isWoundedRageItem(item)) return false
    const identifiers = [item?.system?.identifier, item?.identifier]
        .map(value => normalizeText(value).replace(/\s+/g, "-"))
        .filter(Boolean)
    const name = normalizeText(item?.name ?? "")
    return identifiers.includes("rage")
        || identifiers.includes("barbarian-rage")
        || name === "rage"
        || name.startsWith("rage ")
        || name === "\u044f\u0440\u043e\u0441\u0442\u044c"
        || name.startsWith("\u044f\u0440\u043e\u0441\u0442\u044c ")
}

function isRageBeyondDeathItem(item) {
    if (item?.type !== "feat") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    return text.includes("rage-beyond-death")
        || text.includes("rage beyond death")
        || text.includes("\u044f\u0440\u043e\u0441\u0442\u044c \u043f\u0440\u0435\u0432\u044b\u0448\u0435 \u0441\u043c\u0435\u0440\u0442")
}

function isWoundedRageItem(item) {
    if (item?.type !== "feat") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""} ${stripHtml(item?.system?.description?.value ?? "")}`)
    return text.includes("wounded-rage")
        || text.includes("wounded rage")
        || text.includes("\u044f\u0440\u043e\u0441\u0442\u044c \u043e\u0442 \u0440\u0430\u043d\u0435\u043d\u0438")
        || (text.includes("\u043f\u043e\u043b\u0443\u0447\u0430\u0435\u0442\u0435 \u0443\u0440\u043e\u043d") && text.includes("\u0432\u043f\u0430\u0434\u0430\u0435\u0442\u0435 \u0432 \u044f\u0440\u043e\u0441\u0442\u044c"))
        || (text.includes("take damage") && text.includes("enter your rage"))
}

function getRageDamageBonus(level) {
    const barbarianLevel = clampInteger(level, 1, 20, 1)
    if (barbarianLevel >= 16) return 4
    if (barbarianLevel >= 9) return 3
    return 2
}

function getDefaultRageUses(level) {
    const barbarianLevel = clampInteger(level, 1, 20, 1)
    if (barbarianLevel >= 17) return 6
    if (barbarianLevel >= 12) return 5
    if (barbarianLevel >= 6) return 4
    if (barbarianLevel >= 3) return 3
    return 2
}

function mapKnownSpellEffectAction(item, actor, context = {}) {
    if (item?.type !== "spell") return null
    const kind = knownSpellEffectKind(item)
    if (!kind) return null

    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const base = {
        id: item?.uuid || item?.id || kind,
        name: item?.name || kind,
        type: "effect",
        actionSlot: item?.system?.activation?.type ?? (["hunters-mark", "hex", "shield-of-faith"].includes(kind) ? "bonus" : "action"),
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        targetCount: 1,
        targetMode: "self",
        range: rangeFeet(item, null, 30),
        atWill: false,
        consumesResource: consumesSpellSlot,
        tags: ["spell", "effect", "concentration", kind]
    }

    if (kind === "bless") return new CombatActionModel({ ...base, ...blessFields(item?.name) })

    if (kind === "hunters-mark") return new CombatActionModel({
        ...base,
        targetMode: "enemy",
        range: 90,
        effect: {
            kind,
            label: item?.name || "Hunter's Mark",
            concentration: true,
            durationRounds: 600,
            targetTeam: "enemy",
            applyToCaster: true,
            weaponDamageParts: [{ formula: "1d6", type: "" }],
            tags: ["concentration", "mark", "weapon"]
        }
    })

    if (kind === "hex") return new CombatActionModel({
        ...base,
        targetMode: "enemy",
        range: 90,
        effect: {
            kind,
            label: item?.name || "Hex",
            concentration: true,
            durationRounds: 100,
            targetTeam: "enemy",
            applyToCaster: true,
            attackDamageParts: [{ formula: "1d6", type: "necrotic" }],
            tags: ["concentration", "mark", "necrotic"]
        }
    })

    if (kind === "shield-of-faith") return new CombatActionModel({
        ...base,
        targetMode: "allies",
        range: 60,
        effect: {
            kind,
            label: item?.name || "Shield of Faith",
            concentration: true,
            durationRounds: 100,
            targetTeam: "allies",
            acBonus: 2,
            tags: ["concentration", "ac"]
        }
    })

    if (kind === "haste") return new CombatActionModel({
        ...base,
        spellLevel: Math.max(3, spellLevel),
        targetMode: "allies",
        range: 30,
        effect: {
            kind,
            label: item?.name || "Haste",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            acBonus: 2,
            dexSaveAdvantage: true,
            hastedWeaponAttack: true,
            skipTurnOnEnd: true,
            tags: ["concentration", "haste"]
        }
    })

    if (kind === "greater-invisibility") return new CombatActionModel({
        ...base,
        spellLevel: Math.max(4, spellLevel),
        targetMode: "allies",
        range: 5,
        effect: {
            kind,
            label: item?.name || "Greater Invisibility",
            concentration: true,
            durationRounds: 10,
            targetTeam: "allies",
            attackAdvantage: true,
            attackersDisadvantage: true,
            tags: ["concentration", "invisible", "advantage"]
        }
    })

    if (kind === "tensers-transformation") return new CombatActionModel({
        ...base,
        spellLevel: Math.max(6, spellLevel),
        targetMode: "self",
        range: 0,
        effect: {
            kind,
            label: item?.name || "Tenser's Transformation",
            concentration: true,
            durationRounds: 100,
            targetTeam: "self",
            tempHpFormula: "50",
            attackAdvantage: true,
            extraWeaponAttacks: 2,
            weaponDamageParts: [{ formula: "2d12", type: "force" }],
            saveBonusFormula: "",
            saveAbilities: ["str", "con"],
            tags: ["concentration", "weapon", "tenser"]
        }
    })

    if (kind === "misty-step") return new CombatActionModel({
        ...base,
        type: "effect",
        actionSlot: "bonus",
        spellLevel: Math.max(2, spellLevel),
        targetMode: "self",
        range: 30,
        effect: {
            kind,
            label: item?.name || "Misty Step",
            targetTeam: "self",
            tags: ["teleport", "movement"]
        },
        tags: ["spell", "teleport", "misty-step"]
    })

    return null
}

function knownSpellEffectKind(item) {
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    if (text.includes("bless") || text.includes("\u0431\u043b\u0430\u0433\u043e\u0441\u043b\u043e\u0432")) return "bless"
    if (text.includes("hunter-s-mark") || text.includes("hunters-mark") || text.includes("hunter s mark") || text.includes("hunter's mark") || text.includes("\u043c\u0435\u0442\u043a\u0430 \u043e\u0445\u043e\u0442\u043d")) return "hunters-mark"
    if (text === "hex" || text.includes(" hex") || text.includes("hex ") || text.includes("\u0441\u0433\u043b\u0430\u0437")) return "hex"
    if (text.includes("shield-of-faith") || text.includes("shield of faith") || text.includes("\u0449\u0438\u0442 \u0432\u0435\u0440\u044b")) return "shield-of-faith"
    if (text === "haste" || text.includes(" haste") || text.includes("haste ") || text.includes("\u0443\u0441\u043a\u043e\u0440\u0435\u043d")) return "haste"
    if (text.includes("greater-invisibility") || text.includes("greater invisibility") || text.includes("\u0432\u044b\u0441\u0448\u0430\u044f \u043d\u0435\u0432\u0438\u0434")) return "greater-invisibility"
    if (text.includes("tenser") || text.includes("\u0442\u0440\u0430\u043d\u0441\u0444\u043e\u0440\u043c\u0430\u0446\u0438\u044f \u0442\u0435\u043d\u0437")) return "tensers-transformation"
    if (text.includes("misty-step") || text.includes("misty step") || text.includes("\u0442\u0443\u043c\u0430\u043d\u043d\u044b\u0439 \u0448\u0430\u0433")) return "misty-step"
    return ""
}

function mapTwilightSanctuaryAction(item, actor, context = {}) {
    if (!isTwilightSanctuaryItem(item)) return null
    const clericLevel = getClericLevel(actor) || context.level || getActorLevel(actor) || 1
    const usesData = item?.system?.uses ?? {}
    const uses = readNumber(usesData.max, 1)
    return new CombatActionModel({
        id: item?.uuid || item?.id || "twilight-sanctuary",
        name: item?.name || "Twilight Sanctuary",
        type: "effect",
        actionSlot: item?.system?.activation?.type ?? "action",
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        uses,
        usesRemaining: getUsesRemaining(usesData) || uses,
        atWill: uses <= 0,
        consumesResource: uses > 0,
        resourceLabel: item?.name || "Channel Divinity",
        targetMode: "self",
        effect: {
            kind: "twilight-sanctuary",
            label: item?.name || "Twilight Sanctuary",
            durationRounds: 10,
            auraRadius: 30,
            endOfTurnTempHpFormula: `1d6 + ${clericLevel}`,
            tags: ["aura", "tempHP", "twilight-sanctuary"]
        },
        tags: ["feature", "channel-divinity", "effect", "twilight-sanctuary"]
    })
}

function isTwilightSanctuaryItem(item) {
    if (item?.type !== "feat") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""} ${stripHtml(item?.system?.description?.value ?? "")}`)
    return text.includes("twilight-sanctuary")
        || text.includes("twilight sanctuary")
        || text.includes("\u0441\u0443\u043c\u0435\u0440\u0435\u0447\u043d\u043e\u0435 \u0441\u0432\u044f\u0442\u0438\u043b\u0438\u0449")
        || text.includes("sumerechnoe-svyatil")
        || text.includes("sumerechnoe svyatil")
        || (text.includes("svyatil") && (text.includes("sumerech") || text.includes("provedenie-energii") || text.includes("provedenie energii")))
}

function linkedMonsterSave(activities,item,actor,context,skip) {
    if (actor?.type!=="npc" || item.type!=="weapon" || item.system?.source?.rules!=="2014"
        || !activities.some(a=>getActivityType(a)==="attack")) return
    for (const activity of activities) {
        if (activity.disabled || getActivityType(activity)!=="save" || skip?.has(activity.id ?? activity._id)) continue
        const ability=getActivitySaveAbility(activity)
        if (!ability) continue
        const statuses=new Set()
        const effects=collectionContents(item.effects)
        for (const link of collectionContents(activity.effects)) {
            const effect=effects.find(e=>(e.id ?? e._id)===(link._id ?? link.id))
            for (const status of collectionContents(effect?.statuses)) statuses.add(status)
        }
        const parts=collectionContents(activity.damage?.parts).map(part=>({
            formula:getDamagePartFormula(part),type:getDamagePartType(part)
        })).filter(p=>p.formula)
        const check=hitSaveData(actor,item,activity,parts,statuses,activities)
        if (!check) continue
        check.damageParts=resolveDamageParts(check.damageParts,actor,context,item,activity)
        check.ability=ability
        const dc=activity.save.dc
        check.dc=check.sleep && dc?.value==null && Number(dc?.formula)>0 ? Number(dc.formula) :
            getActivitySaveDC(activity,actor,context,item)
        return {activity,check}
    }
}

// The generic effect/reaction recognizers also handle homebrew spells
// without an SRD grant. Preserve their actual NPC use limit at import.
function priceGenericSpell(action,item,actor,context) {
    if (actor?.type!=="npc" || !slotFree(item) || describeSrdItem(item)) return action
    const costs=npcSpellCosts(item,actor,(formula,doc,activity)=>resolveFormulaReferences(formula,actor,context,doc,activity))
    return costs?.length ? new CombatActionModel({...action,costs}) : action
}

function readMonsterSave(item,actor,context,id) {
    const activity=collectionContents(item.system.activities).find(a=>a.type==="save" && !a.disabled && (a.id ?? a._id)===id)
    if (!activity) return
    const ability=getActivitySaveAbility(activity)
    const dc=getActivitySaveDC(activity,actor,context,item)
    if (!ability || !Number.isFinite(dc)) return
    const parts=getActivityDamageParts(activity,item,actor,context).map(({type,formula})=>({type,formula}))
    const radius=readFormulaNumber(activity.target?.template?.size,actor,context,0,item,activity)
    return {ability,dc,parts,...(radius>0 && {radius,half:isSaveHalfActivity(activity,item)})}
}

function bodyPower(specific,activity,activities,item,actor,context) {
    const find=id=>activities.find(a=>!a.disabled && (a.id ?? a._id)===id)
    const part=a=>a && getActivityDamageParts(a,item,actor,context)[0]
    const hit=part(activity)
    if (!hit) return
    const data={...specific,hit,ability:getActivitySaveAbility(activity)}
    if (specific.inBody==="air") {
        const other=find("k9fqQYuxbnT3pwT3")
        const rock=part(find("NrSJOK3Mb0qPtERy"))
        // The 2014 item references an absent object-collision activity and
        // repeats the main damage on both auxiliary rolls.
        if (rock && rock.formula!=="3d8") data.collision=rock
        if (other) data.collisionDC=getActivitySaveDC(other,actor,context,item)
    } else {
        const check=find("QoSOLmJfjlxffpld")
        const dc=check?.check?.dc
        data.escapeDC=readFormulaNumber(dc?.value ?? dc?.formula,actor,context,14,item,check)
        data.start=part(find("3Ed1FjdlOVvPPqS8"))
    }
    return data
}

function mapMonsterPower({activity,key,specific,rider,check:save,bite,attack},activities,item,actor,context) {
    if (key==="monster-teleport" && collectionContents(activity.consumption?.targets).some(t=>t.type==="spellSlots")) return
    if (key==="swallow") {
        if (collectionContents(activity.consumption?.targets).some(t=>t.type==="spellSlots") ||
            [rider,save].some(a=>a && (a.uses?.max || collectionContents(a.consumption?.targets).length))) return
        const parts=getActivityDamageParts(rider,item,actor,context)
        if (!parts.length || parts.some(p=>!p.formula || getDamagePartType(p)!=="acid")) return
        const saveDC=save ? getActivitySaveDC(save,actor,context,item) : specific.saveDC
        if (save && (getActivitySaveAbility(save)!=="con" || !(saveDC>0))) return
        specific={...specific,saveDC,acid:joinFormulaParts(parts.map(p=>p.formula))}
    }
    if ((specific?.innateVeil || key==="variable-illumination" || key==="consume-life" || key==="quasit-scare") &&
        [activity,rider].some(a=>a && collectionContents(a.consumption?.targets).some(t=>t.type==="spellSlots"))) return
    if (key==="consume-life" || key==="quasit-scare") {
        if (getActivitySaveAbility(activity)!==(key==="consume-life"?"con":"wis")) return
        if (rider) {
            const healing=getActivityHealingFormula(rider,item)
            if (!healing) return
            const prices=collectionContents(rider.consumption?.targets)
            const healingCosts=prices.length || rider.uses?.max ? activityCosts(item,rider,actor,prices,
                formula=>resolveFormulaReferences(formula,actor,context,item,rider)) : []
            specific={...specific,healing,healingCosts}
        }
    }
    if (key==="divine-eminence") {
        const prices=collectionContents(activity.consumption?.targets)
        if (prices.length!==1 || prices[0].type!=="spellSlots" || Number(prices[0].value)!==1 ||
            Number(prices[0].target)!==1 || prices[0].scaling?.mode!=="level") return
        const ids=["PaQtao21YjjGVqKB","tfpaZ6OFBFw27RbT","PgUQuuROJAyV6QEP"]
        const eminence={}
        for (const e of collectionContents(item.effects)) {
            const n=ids.indexOf(e.id??e._id)+1
            if (!n || e.disabled || n>Number(activity.consumption.scaling?.max||3)) continue
            const part=collectionContents(e.system?.changes??e.changes).find(p=>p.key==="system.bonuses.mwak.damage")
            const dice=/^(\d+d\d+)\[radiant\]$/i.exec(String(part?.value??""))
            if (dice) eminence[n]=dice[1]
        }
        if (!Object.keys(eminence).length) return
        specific={...specific,eminence}
    }
    if (specific?.native && (specific.ability && specific.ability!==getActivitySaveAbility(activity) ||
        !specific.eminence &&
        collectionContents(activity.consumption?.targets).some(t=>t.type==="spellSlots"))) return
    if (specific?.inBody) {
        specific=bodyPower(specific,activity,activities,item,actor,context)
        if (!specific) return
    }
    if (key==="djinni-whirlwind") {
        const find=id=>activities.find(a=>!a.disabled && (a.id ?? a._id)===id)
        const save=find("HFesW3NEjtAzAnz1"),move=find("gtStP2vVpkp7MMw5"),pull=find("LlBHDTeLFiSXeSPL")
        if (!save) return
        const dc=pull?.check?.dc
        const template=activity.target?.template
        specific={...specific,saveDC:getActivitySaveDC(save,actor,context,item),ability:getActivitySaveAbility(save),
            escapeDC:readFormulaNumber(dc?.value ?? dc?.formula,actor,context,18,item,pull),
            radius:readFormulaNumber(template?.size,actor,context,5,item,activity),
            height:readFormulaNumber(template?.height,actor,context,30,item,activity),
            moveRange:move ? rangeFeet(item,move,60) : 0}
    }
    const rule=srdRule(key), uses=item.system.uses ?? {}
    const id=item.id ?? item._id
    const recharge=getRechargeValue(uses,item.system.recharge)
    const web=key==="monster-web"
    const check=web && activities.find(a=>a.type==="check")
    const dc=check?.check?.dc
    const saveDC=web ? readFormulaNumber(dc?.value ?? dc?.formula,actor,context,12,item,check) :
        getActivitySaveDC(activity,actor,context,item)
    const costs=specific?.eminence ? [] : activityCosts(item,activity,actor,collectionContents(activity.consumption?.targets).filter(t=>
        !(recharge && t.type==="itemUses" && !t.target)),formula=>resolveFormulaReferences(formula,actor,context,item,activity))
    if ((specific?.teleport==="unicorn" || key==="stunning-screech") && !costs.some(c=>c.key==="uses:"+id && c.cost>0 && !c.error)) return
    if (specific?.spores) {
        const hit=activities.find(a=>!a.disabled && (a.id??a._id)===specific.spores && a.type==="damage" &&
            a.activation?.type==="special")
        const part=collectionContents(hit?.damage?.parts)[0]
        const formula=part && resolveFormulaReferences(getDamagePartFormula(part),actor,context,item,hit)
        if (!formula || getDamagePartType(part)!=="poison") return
        specific={...specific,formula}
    }
    if (specific?.monsterField) {
        const template=activity.target?.template
        const radius=readFormulaNumber(template?.size,actor,context,0,item,activity)
        if (template?.type!=="radius" || !(radius>0 && Number.isFinite(radius))) return
        if (key!=="kraken-ink" && !costs.some(c=>c.key==="uses:"+id && c.cost>0 && !c.error)) return
        specific={...specific,radius}
        if (specific.fieldSave) {
            const check=activities.find(a=>!a.disabled && (a.id??a._id)===specific.fieldSave &&
                a.type==="save" && a.activation?.type==="special")
            if (!check || getActivitySaveAbility(check)!=="con") return
            const dc=getActivitySaveDC(check,actor,context,item)
            if (!(dc>0)) return
            specific={...specific,saveDC:dc,ability:"con"}
            if (key==="kraken-ink") {
                const part=collectionContents(check.damage?.parts)[0]
                const formula=part && resolveFormulaReferences(getDamagePartFormula(part),actor,context,item,check)
                if (!formula || getDamagePartType(part)!=="poison" || check.damage.onSave!=="half") return
                specific={...specific,formula}
            }
        }
    }
    if (specific?.continueSong) {
        const bonus=activities.find(a=>!a.disabled && (a.id??a._id)===specific.continueSong &&
            a.activation?.type==="bonus" && a.type==="utility" && !collectionContents(a.consumption?.targets).length)
        specific={...specific,continueSong:bonus ? bonus.uuid || id+"-"+specific.continueSong : null}
    }
    if (specific?.pulse) {
        const radius=readFormulaNumber(activity.target?.template?.size,actor,context,0,item,activity)
        if (!(radius>0 && Number.isFinite(radius)) ||
            specific.ability && (getActivitySaveAbility(activity)!==specific.ability || !(saveDC>0)) ||
            collectionContents(activity.consumption?.targets).some(t=>t.type==="spellSlots")) return
        specific={...specific,radius}
    }
    if (specific?.smother) {
        const crush=activities.find(a=>(a.id??a._id)==="tXy9M85ms0HKs6R0" && !a.disabled &&
            a.activation?.type==="special" && a.type==="damage")
        const part=collectionContents(crush?.damage?.parts)[0]
        const formula=part && resolveFormulaReferences(getDamagePartFormula(part),actor,context,item,crush)
        if (!formula || getDamagePartType(part)!=="bludgeoning") return
        const link=collectionContents(actor.items).find(i=>(i.id??i._id)==="Jwm0r4Us1rwS6XfV")
        const transfer=link && monsterItem(link,monsterOrigin(actor),"0npeEcwmiVMdwGMV") &&
            collectionContents(link.system.activities).some(a=>!a.disabled && (a.id??a._id)==="zCjol5maXdc3qylg" &&
                a.activation?.type==="special" && a.type==="damage")
        specific={...specific,crush:formula,transfer:transfer ? link.name : ""}
    }
    if (specific?.spittle) {
        const radius=readFormulaNumber(activity.target?.template?.size,actor,context,0,item,activity)
        if (!(radius>0 && saveDC>0)) return
        specific={...specific,radius}
    }
    if (specific?.tendril) {
        const card=collectionContents(actor.items).find(t=>(t.id??t._id)==="hQLj7Zzuva4M9KzH")
        const check=collectionContents(card?.system?.activities).find(a=>(a.id??a._id)==="tmKWsSAfWOtSqU7h" && !a.disabled)
        if (card && (!check || card.system.source?.rules!=="2014")) return
        const uses=card?.system?.uses
        specific={...specific,limit:clampInteger(uses?.max,1,6,6),spent:clampInteger(uses?.spent,0,6,0),
            breakDC:readFormulaNumber(check?.check?.dc?.formula,actor,context,15,card,check)}
    }
    const normal=rangeFeet(item,activity,rule.range || 30)
    return new CombatActionModel({
        id:activity.uuid || id+"-"+(activity.id ?? activity._id), name:item.name, sourceName:item.name,
        sourceId:id,sourceUuid:item.uuid,img:item.img,type:"srd",actionSlot:activity.activation?.type || "action",
        legendaryCost:activity.activation?.type==="legendary"?activity.activation.value:1,
        range:specific?.pulse || specific?.monsterField ? specific.radius : specific?.native ? normal : specific?.teleport ? normal : bite ? rangeFeet(bite,attack,5) : web ? normal*2 : key==="djinni-whirlwind" || specific?.mutualGaze || key==="quasit-scare" || key==="consume-life" ? normal : rule.range,
        saveAbility:specific?.ability ?? (specific?.mutualGaze ? getActivitySaveAbility(activity) : rule.ability),saveDC:specific?.saveDC ?? saveDC,
        attackBonus:web || specific?.gripStrike ? getActivityAttackBonus(activity,item,actor,context) : 0,
        isAoE:!!rule.size,aoeShape:rule.shape,areaSize:specific?.spittle ? specific.radius : rule.size,targetCount:rule.size ? 20 : 1,
        areaOrigin:rule.shape==="cone"?"self":"",aoeAngle:90,
        costs:recharge ? costs.filter(c=>c.key!=="uses:"+id) : costs,
        recharge,rechargeKey:recharge?item.uuid || id:"",rechargeCharged:!recharge || !uses.max || getUsesRemaining(uses)>0,
        tags:specific?.gripStrike ? ["feature","weaponAttack","melee","mwak"] : web ? ["feature","weaponAttack","ranged","rwak"] : ["feature"],
        srd:{key,...specific,...(web && {normalRange:normal})}
    })
}

function mapItemActions(item, actor, context) {
    if (item?.type==="weapon" && !availableWeapon(item)) return []
    if (item?.type==="spell" && spellMethod(item)==="ritual") return []
    if (!isPreparedOrAlwaysSpell(item, actor) && !context.book?.reserve.has(item.id||item._id)) return []
    if (isRadiantSoulItem(item) || isRelentlessRageItem(item) || isGreatWeaponMasterItem(item) || isRecklessAttackItem(item) || isRageBeyondDeathItem(item) || isWoundedRageItem(item)) return []
    const knownSpellEffect = mapKnownSpellEffectAction(item, actor, context)
    if (knownSpellEffect) return [priceGenericSpell(knownSpellEffect,item,actor,context)]
    const twilightSanctuary = mapTwilightSanctuaryAction(item, actor, context)
    if (twilightSanctuary) return [twilightSanctuary]

    let activities = collectionContents(item?.system?.activities)
    const activityActions = []
    if (actor?.type==="npc" && item.type==="weapon" && ["bTiw89tDx64zTqDk","7p94WH1WPMhF1ZP9"].includes(item.id??item._id)) {
        const grip=monsterPower(actor,item,activities)
        if (grip) {
            const action=!grip.skip && item.system?.type?.value==="natural" && mapMonsterPower(grip,activities,item,actor,context)
            return action ? [action] : []
        }
    }
    if (actor?.type==="npc" && item.type==="feat") {
        if (legendaryDetect(actor,item,activities)) {
            const id=item.id ?? item._id
            return [new CombatActionModel({
                id:id+":detect",sourceId:id,sourceUuid:item.uuid ?? "",name:item.name,type:"srd",
                actionSlot:"legendary",legendaryCost:1,targetMode:"self",tags:["feature"],srd:{key:"legendary-detect"}
            })]
        }
        const power=item.system?.identifier==="dreadful-glare" ? glarePower(actor,item,activities) :
            monsterPower(actor,item,activities)
        if (power) {
            const action=!power.skip && mapMonsterPower(power,activities,item,actor,context)
            if (action) activityActions.push(action)
            if (!power.handled) return activityActions
            activities=activities.filter(a=>!power.handled.includes(a.id??a._id))
            if (!activities.length) return activityActions
        }
    }
    const reactionAction = mapReactionSpellAction(activities[0], item, { force: true })
    if (reactionAction) return [...activityActions,priceGenericSpell(reactionAction,item,actor,context)]

    const profile=item.type==="weapon" && weaponProfile(item,actor,activities)
    if (profile && !profile.effect.active) context={...context,suppressWeaponMagic:true}
    const linked = activities.length>1 && linkedMonsterSave(activities,item,actor,context,profile?.skip)
    const touch=activities.length>1 && actor.type==="npc" && fieryTouch(actor,item,activities)
    const dragon=item.type==="feat" && actor.type==="npc" && dragonBreath(actor,item)
    const clay=(item.id??item._id)==="vEEJei0CNaNbfQ2w" && monsterOrigin(actor)==="YOqhbf8WsX0jH9Fu" &&
        monsterItem(item,"YOqhbf8WsX0jH9Fu") && activities.find(a=>(a.id??a._id)==="aKCXvq5B0g2Ted3T" &&
            !a.disabled && a.type==="save" && getActivitySaveAbility(a)==="con" && a.activation?.type==="special")
    const mainGear=item.type==="weapon" && item.flags?.["rebreya-main"]?.sourceType==="gear"
    const mainStrike=mainGear && activities.some(a=>(a.id??a._id)==="lchMeleeAttack01" && !a.disabled)
    let skipLegacy=false
    for (const activity of activities) {
        if (activity.disabled && actor?.type==="npc" && item.type==="feat") {
            skipLegacy=true
            continue
        }
        if (dragon) {
            if (activity.disabled) continue
            const variant=secondaryBreath(actor,activity)
            if (variant) {
                const action=mapMonsterPower(variant,activities,item,actor,context)
                const {size}=variant.specific
                action.range=action.areaSize=size
                action.uses=action.usesRemaining=0
                action.consumesResource=action.recharge>0
                if (activity.name && activity.name!==item.name) action.name=item.name+": "+activity.name
                if (variant.key!=="repulsion-breath") action.tags.push("inhaled")
                activityActions.push(action)
                continue
            }
        }
        if (item.type==="weapon") {
            const type=getActivityType(activity)
            if(mainGear){
                const id=activity.id??activity._id
                // Main's alternate and the generated dnd5e base share one attack.
                // Keep independently authored custom actions and explicit damage.
                if(id==="lchWhirlAttack01" || activity.flags?.["rebreya-main"]?.whirlwindAttack ||
                    mainStrike && id!=="lchMeleeAttack01" && type==="attack" && !activity.name &&
                        !activity.attack?.type?.value && !activity.attack?.ability && !activity.damage?.parts?.length ||
                    type==="utility" && !activity.damage?.parts?.length && !activity.damage?.formula &&
                        !activity.healing?.formula && !activity.healing?.parts?.length){
                    skipLegacy=true
                    continue
                }
            }
            // Escape checks and delayed spawns share their parent weapon.
            // Its base damage is not a second attack or a legacy action.
            if (activity.disabled || actor?.type==="npc" && (type==="check" || type==="summon") &&
                !activity.damage?.includeBase && !activity.damage?.parts?.length &&
                !activity.damage?.formula && !activity.healing?.formula && !activity.healing?.parts?.length) {
                skipLegacy=true
                continue
            }
        }
        if (activity===clay || activity===linked?.activity || activity===touch?.burn || profile?.skip?.has(activity.id ?? activity._id)) continue
        const primary=profile && (activity.id ?? activity._id)===(profile.primary ?? "dnd5eactivity000")
        const data=primary ? ordinaryWeaponActivity(profile.effect,activity) : activity
        const action=mapActivityAction(data,item,actor,primary && profile.staffBase ? {...context,staffBase:true} : context)
        if (!action) continue
        if(mainGear)mainMelee(item,action)
        if(mainGear && action.type==="save" && isVolley(activity))action.srd={...action.srd,volley:true}
        if (actor?.type==="npc") linkMonsterDrain(actor,item,activity,action)
        if (linked && action.type==="attack") action.hitSave=linked.check
        if (dragon && action.type==="save") markDragonDamage(actor,item,activity,action)
        if (actor.type==="npc" && action.actionSlot==="legendary") markLegendaryArea(actor,item,activity,action)
        if (action.type==="attack" && actor.type==="npc") {
            if (touch && (activity.id ?? activity._id)===touch.hit) {
                const part=collectionContents(touch.burn.damage?.parts)[0]
                const formula=part && resolveFormulaReferences(getDamagePartFormula(part),actor,context,item,touch.burn)
                if (formula) action.srd={...action.srd,burn:{formula,type:getDamagePartType(part) || "fire"}}
            }
            if (clay && (activity.id??activity._id)==="BvArXzjf1Nf9tlsz")
                action.srd={...action.srd,clayDC:getActivitySaveDC(clay,actor,context,item)}
            if (drainsStrength(actor,item,activity)) action.srd={...action.srd,strengthDrain:true}
            if ((item.id??item._id)==="lfUDtJ8hdeULQzqa" && (activity.id??activity._id)==="OvjlXOIYK3BASh3A" &&
                monsterOrigin(actor)==="8pX2JhWUpTNNRBVx" && monsterItem(item,"8pX2JhWUpTNNRBVx"))
                action.srd={...action.srd,absorbKill:true}
            const grip=gripData(actor,item,activity)
            if (grip) {
                action.srd={...action.srd,...grip}
                if (grip.constrictDC) action.conditionPayload=null
            }
        }
        if (primary && action.type==="attack") {
            normalizeWeapon(action,profile.effect)
            action.srd={...action.srd,weaponEffect:profile.effect}
        }
        activityActions.push(action)
    }

    if(mainGear && activityActions.length){
        const shot=activityActions.find(a=>a.type==="attack" && a.tags.includes("firearm"))
        if(shot)for(const action of activityActions)if(action.srd?.volley)action.saveDC=8+shot.attackBonus
    }
    if (activityActions.length || skipLegacy || dragon || profile?.primary) return activityActions

    const legacyAction = mapLegacyItemAction(item, actor, context)
    if (legacyAction) {
        if(mainGear)mainMelee(item,legacyAction)
        return [legacyAction]
    }

    const utilitySpell = mapUnsupportedPreparedSpellAction(item, activities[0], actor, context)
    return utilitySpell ? [utilitySpell] : []
}

function mapUnsupportedPreparedSpellAction(item, activity, actor, context) {
    if (item?.type !== "spell") return null
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const target = getActivityTarget(activity, item)
    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-utility`,
        name: item?.name ?? activity?.name ?? "Spell",
        type: "utility",
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        targetCount: target.targetCount,
        range: target.range || rangeFeet(item, activity, 0),
        disabled: true,
        tags: ["spell", "utility", "unsupported"]
    })
}

// A spell attack can be a monster activity stored as a weapon. It is
// magical, but does not cast a spell, pay a slot or count as a weapon hit.
function sourceAttackTags(item,tags) {
    if (item.type==="spell") return ["spell"]
    if (tags.includes("msak") || tags.includes("rsak")) return ["spellAttack"]
    return item.type==="weapon" ? ["weapon","weaponAttack"] : ["weapon"]
}

function mapLegacyItemAction(item, actor, context) {
    const damageFormula = resolveFormulaReferences(getDamageFormula(item), actor, context, item)
    const healingFormula = resolveFormulaReferences(getHealingFormula(item), actor, context, item)
    const damageType = getDamageType(item)
    const damageParts = damageFormula ? [{ formula: damageFormula, type: damageType }] : []
    const save = item?.system?.save ?? {}
    const actionType = healingFormula ? "heal" : (save.ability || save.dc ? "save" : "attack")
    const attackTags = actionType === "attack" ? [...new Set([...getLegacyAttackTags(item, actor, context), ...getWeaponPropertyTags(item,context,actor)])] : []
    // A legacy formula is already complete. The adapter adds no weapon bonus to it.
    if (attackTags.length && usesWeaponBonuses(item,context)) attackTags.push("legacyWeaponRoll")
    if (item?.type==="weapon" && (attackTags.includes("str") || attackTags.includes("finesse"))) {
        const bonus=item.system.attack?.bonus ?? item.system.attackBonus
        if (bonus!=null && bonus!=="" && !/@mod\b|@abilities\.str\.mod\b/.test(bonus)) attackTags.push("fixedAttack")
        if (!/@mod\b|@abilities\.str\.mod\b/.test(getDamageFormula(item))) attackTags.push("fixedDamage")
    }
    const target = normalizeTargetData(item?.system?.target ?? {})
    const sourceArea = isSourceCenteredRadiusActionName(item?.name, actionType)
    const isAoE = target.isAoE
    const saveHalf = actionType === "save" && isSaveHalfItem(item)
    const usesData = npcPoison(actor,item) ? {} : item?.system?.uses ?? {}
    const uses = readNumber(usesData.max, 0)
    const rechargeValue = getRechargeValue(usesData, item?.system?.recharge)
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const attackBonus = readFormulaNumber(
        item?.system?.attack?.bonus ?? item?.system?.attackBonus,
        actor,
        context,
        item.type==="weapon" && actor.type==="character" && actor.system?.traits?.weaponProf?.value &&
            (item.system.proficient==null || Number(item.system.proficient)===0)
            ? getItemProficiencyBonus(item,actor,context)+getActivityAbilityModifier(null,item,actor,context)
            : estimateAttackBonus(context),
        item
    )

    if (!damageFormula && !healingFormula) return null

    return new CombatActionModel({
        id: item.uuid || item.id,
        name: item.name ?? "Действие",
        type: actionType,
        actionSlot: item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        legendaryCost: getActivationCost(item?.system?.activation),
        sourceId: item.id ?? item._id ?? "",
        sourceUuid: item.uuid ?? "",
        sourceName: item.name ?? "",
        img: item?.img ?? "",
        sourceImg: item?.img ?? "",
        attackBonus,
        saveDC: readFormulaNumber(save.dc, actor, context, getActorSaveDC(actor, context), item),
        saveAbility: save.ability || "dex",
        damageFormula,
        healingFormula,
        damageType,
        damageParts,
        targetCount: sourceArea ? 20 : target.targetCount,
        targetMode: "lowestHP",
        ...attackDistance(item,null,attackTags,target.range || rangeFeet(item,null,5)),
        areaSize: sourceArea ? target.range || target.areaSize || 15 : target.areaSize,
        areaWidth: target.areaWidth,
        areaHeight: target.areaHeight,
        aoeAngle: target.aoeAngle,
        areaOrigin: sourceArea ? "self" : target.areaOrigin,
        isAoE: isAoE || sourceArea,
        aoeShape: sourceArea ? "radius" : target.aoeShape,
        costs: rechargeValue ? [] : activityCosts(item, {}, actor, [], formula => resolveFormulaReferences(formula, actor, context, item)),
        uses,
        usesRemaining: getUsesRemaining(usesData),
        recharge: rechargeValue,
        rechargeKey: rechargeValue ? item?.uuid || item?.id : "",
        rechargeCharged: !rechargeValue || !uses || getUsesRemaining(usesData)>0,
        atWill: !uses && !rechargeValue,
        consumesResource: uses > 0 || rechargeValue > 0,
        attacks: actionType === "attack"
            ? [{
                name: item.name ?? "Атака",
                attackBonus,
                damageFormula,
                damageType,
                damageParts,
                sourceId: item.id ?? item._id ?? "",
                sourceUuid: item.uuid ?? "",
                sourceName: item.name ?? "",
                img: item?.img ?? "",
                sourceImg: item?.img ?? "",
                tags: attackTags
            }]
            : [],
        tags: [
            ...sourceAttackTags(item,attackTags),
            ...attackTags,
            isAoE ? "aoe" : "",
            saveHalf ? "saveHalf" : "",
            uses > 0 ? "limited" : "",
            rechargeValue > 0 ? "recharge" : ""
        ].filter(Boolean)
    })
}

function mapActivityAction(activity, item, actor, context) {
    const type = getActivityType(activity)
    const damageParts = getActivityDamageParts(activity, item, actor, context)
    const swarm=type==="attack" && swarmBite(actor,item,activity,damageParts[0])
    const duergarDie=type==="attack" && duergarWeapon(actor,item,activity,damageParts[0],context.abilityMods?.str)
    const sleepAction = mapSleepAction(activity, item, actor, context, damageParts)
    if (sleepAction) return sleepAction

    const bladeCantripAction = mapBladeCantripAction(activity, item, actor, context, damageParts)
    if (bladeCantripAction) return bladeCantripAction

    const damageFormula = joinFormulaParts(damageParts.map(part => part.formula))
    const healingFormula = resolveFormulaReferences(getActivityHealingFormula(activity, item), actor, context, item, activity)
    const hasSave = hasActivitySave(activity)
    // Save-only activities often have no generic damage action. Carry numeric
    // overrides to the SRD action by Item identity, independently of its name.
    let preparedDC
    if (item.type==="spell" && context.spellStats && (type==="save" || hasSave)) {
        const dc=activity.save?.dc
        if (dc?.value!=null || dc?.formula || (dc?.calculation && !["initial","spellcasting"].includes(dc.calculation))) {
            preparedDC=getActivitySaveDC(activity,actor,context,item)
            const row=context.spellStats.get(item) ?? {}
            if (preparedDC>0) row.saveDC??=preparedDC
            if (dc?.formula || dc?.value!=null && !dc.calculation) row.fixedDC=true
            context.spellStats.set(item,row)
        }
    }
    const conditionPayload = getActivityConditionPayload(activity, item)
    const actionType = healingFormula ? "heal" : (type === "save" || (type === "damage" && hasSave) ? "save" : (type === "damage" ? "damage" : "attack"))
    const attackTags = actionType === "attack" ? [...new Set([...getActivityAttackTags(activity, item, actor, context), ...getWeaponPropertyTags(item,context,actor)])] : []
    if (item?.type==="weapon" && activity.attack?.flat) attackTags.push("fixedAttack")
    if (usesWeaponBonuses(item,context) &&
        (activity.damage?.includeBase===false || !getDamagePartFormula(item.system.damage?.base)))
        attackTags.push("noWeaponBase")
    if (!duergarDie && item?.type==="weapon" && (attackTags.includes("str") || attackTags.includes("finesse"))) {
        const source=getDamagePartFormula(item.system.damage?.base)
        if (activity.damage?.includeBase===false || !/@mod\b|@abilities\.str\.mod\b/.test(source) &&
            (item.system.damage?.base?.custom?.enabled || hasExplicitDamageBonus(source) &&
                !numericBaseBonus(item.system.damage?.base,actor))) attackTags.push("fixedDamage")
    }
    const reactionAction = mapReactionSpellAction(activity, item)
    if (reactionAction && !damageFormula && !healingFormula) return reactionAction

    if (!damageFormula && !healingFormula && !conditionPayload) return null
    if (!["attack", "save", "heal", "damage"].includes(type) && !damageFormula && !healingFormula) return null

    const target = getActivityTarget(activity, item)
    const isAoE = target.isAoE
    const saveHalf = actionType === "save" && isSaveHalfActivity(activity, item)
    const usesData = npcPoison(actor,item) ? {} : hasUsesData(activity?.uses) ? activity.uses : item?.system?.uses ?? {}
    const uses = readNumber(usesData.max, 0)
    const rechargeValue = getRechargeValue(usesData, item?.system?.recharge)
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)
    const attackBonus = getActivityAttackBonus(activity, item, actor, context)
    if (type==="attack" && item.type==="spell" && context.spellStats) {
        const row=context.spellStats.get(item) ?? {}
        row.attackBonus??=attackBonus
        if (activity.attack?.flat) row.fixedAttack=true
        context.spellStats.set(item,row)
    }
    const saveDC = preparedDC ?? getActivitySaveDC(activity, actor, context, item)
    const damageType = getActivityDamageType(activity, item, damageParts)
    const attackName = activity?.name && activity.name !== item?.name
        ? `${item.name}: ${activity.name}`
        : item?.name ?? activity?.name ?? "Действие"
    const sourceArea = isSourceCenteredRadiusActionName(attackName, actionType)
    const distance=attackDistance(item,activity,attackTags,target.range || rangeFeet(item,activity,5),actor)
    if (duergarDie) distance.srd={...distance.srd,duergarDie}

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-${activity?._id || activity?.id || type}`,
        name: attackName,
        type: actionType,
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        legendaryCost: getActivationCost(activity?.activation ?? item?.system?.activation),
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        attackBonus,
        saveDC,
        saveAbility: getActivitySaveAbility(activity) || "dex",
        conditionPayload,
        damageFormula,
        healingFormula,
        damageType,
        damageParts,
        targetCount: sourceArea ? 20 : target.targetCount,
        targetMode: actionType==="heal" && activity.activation?.type==="legendary" &&
            activity.target?.affects?.type==="self" ? "self" : "lowestHP",
        ...distance,
        ...(swarm && {srd:swarm,reach:0,range:0}),
        areaSize: sourceArea ? target.range || target.areaSize || 15 : target.areaSize,
        areaWidth: target.areaWidth,
        areaHeight: target.areaHeight,
        aoeAngle: target.aoeAngle,
        areaOrigin: sourceArea ? "self" : target.areaOrigin,
        isAoE: isAoE || sourceArea,
        aoeShape: sourceArea ? "radius" : target.aoeShape,
        costs: rechargeValue ? [] : activityCosts(item, activity, actor, collectionContents(activity?.consumption?.targets),
            formula => resolveFormulaReferences(formula, actor, context, item, activity)),
        uses,
        usesRemaining: getUsesRemaining(usesData),
        recharge: rechargeValue,
        rechargeKey: rechargeValue ? (usesData===activity?.uses ? activity.uuid || activity.id : item?.uuid || item?.id) : "",
        rechargeCharged: !rechargeValue || !uses || getUsesRemaining(usesData)>0,
        atWill: !uses && !rechargeValue,
        consumesResource: uses > 0 || rechargeValue > 0,
        attacks: actionType === "attack"
            ? [{
                name: item?.name ?? attackName,
                ...(swarm && {reach:0}),
                attackBonus,
                damageFormula,
                damageType,
                damageParts,
                sourceId: item?.id ?? item?._id ?? "",
                sourceUuid: item?.uuid ?? "",
                sourceName: item?.name ?? attackName,
                img: activity?.img || item?.img || "",
                sourceImg: item?.img ?? activity?.img ?? "",
                tags: attackTags
            }]
            : [],
        tags: [
            ...sourceAttackTags(item,attackTags),
            ...attackTags,
            type,
            isAoE ? "aoe" : "",
            saveHalf ? "saveHalf" : "",
            uses > 0 ? "limited" : "",
            rechargeValue > 0 ? "recharge" : ""
        ].filter(Boolean)
    })
}

function mapBladeCantripAction(activity, item, actor, context, preparedDamageParts = null) {
    if (!isBladeCantripItem(item)) return null

    const weaponAction = pickBestAction(collectionContents(actor?.items)
        .filter(entry => entry?.type === "weapon")
        .flatMap(entry => mapItemActions(entry, actor, context))
        .filter(action => action.type === "attack" && action.actionSlot === "action")
        .filter(action => {
            const attack = action.attacks?.[0] ?? action
            const tags = new Set([...(action.tags ?? []), ...(attack.tags ?? [])].map(tag => String(tag).toLowerCase()))
            return tags.has("weaponattack") && (tags.has("melee") || tags.has("mwak"))
        }))
    if (!weaponAction) return null

    const weaponAttack = weaponAction.attacks?.[0] ?? weaponAction
    const cantripParts = Array.isArray(preparedDamageParts)
        ? preparedDamageParts
        : getActivityDamageParts(activity, item, actor, context)
    const weaponParts = Array.isArray(weaponAttack.damageParts) && weaponAttack.damageParts.length
        ? weaponAttack.damageParts.map(part => ({ ...part }))
        : [{ formula: weaponAttack.damageFormula || weaponAction.damageFormula || "1d8", type: weaponAttack.damageType || weaponAction.damageType || "" }]
    const damageParts = [...weaponParts, ...cantripParts.map(part => ({ ...part }))]
    const tags = [...new Set([...(weaponAction.tags ?? []), "spell", "cantrip", "bladeCantrip", "weaponAttack", "noExtraAttack"])]

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-blade-cantrip`,
        name: item?.name ?? "Blade Cantrip",
        type: "attack",
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel: 0,
        requiresSpellSlot: false,
        consumesSpellSlot: false,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || weaponAttack.img || weaponAction.img || "",
        sourceImg: item?.img || activity?.img || weaponAttack.sourceImg || weaponAction.sourceImg || "",
        attackBonus: weaponAttack.attackBonus ?? weaponAction.attackBonus,
        damageFormula: joinFormulaParts(damageParts.map(part => part.formula)),
        damageType: damageTypeLabel(damageParts),
        damageParts,
        targetCount: 1,
        targetMode: "lowestHP",
        range: rangeFeet(item, activity, weaponAction.range || 5),
        atWill: true,
        attacks: [{
            ...weaponAttack,
            name: item?.name ?? weaponAttack.name ?? weaponAction.name,
            attackBonus: weaponAttack.attackBonus ?? weaponAction.attackBonus,
            damageFormula: joinFormulaParts(damageParts.map(part => part.formula)),
            damageType: damageTypeLabel(damageParts),
            damageParts,
            img: activity?.img || item?.img || weaponAttack.img || weaponAction.img || "",
            sourceImg: item?.img || activity?.img || weaponAttack.sourceImg || weaponAction.sourceImg || "",
            sourceId: item?.id ?? item?._id ?? weaponAttack.sourceId ?? "",
            sourceUuid: item?.uuid ?? weaponAttack.sourceUuid ?? "",
            sourceName: item?.name ?? weaponAttack.sourceName ?? "",
            tags
        }],
        tags
    })
}

function isBladeCantripItem(item) {
    if (item?.type !== "spell") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    return text.includes("booming-blade")
        || text.includes("booming blade")
        || text.includes("green-flame-blade")
        || text.includes("green flame blade")
        || text.includes("\u0433\u0440\u043e\u043c\u043e\u0432\u043e\u0439 \u043a\u043b\u0438\u043d\u043e\u043a")
        || text.includes("\u043a\u043b\u0438\u043d\u043e\u043a \u0437\u0435\u043b\u0435\u043d\u043e\u0433\u043e \u043f\u043b\u0430\u043c\u0435\u043d\u0438")
}

function mapSleepAction(activity, item, actor, context, preparedDamageParts = null) {
    if (!isSleepItem(item)) return null

    const damageParts = Array.isArray(preparedDamageParts)
        ? preparedDamageParts
        : getActivityDamageParts(activity, item, actor, context)
    const damageFormula = joinFormulaParts(damageParts.map(part => part.formula)) || "5d8"
    const target = getActivityTarget(activity, item)
    const spellLevel = getSpellLevel(item)
    const consumesSpellSlot = spellConsumesSlot(item)

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-sleep`,
        name: item?.name ?? "Sleep",
        type: "control",
        actionSlot: activity?.activation?.type ?? item?.system?.activation?.type ?? "action",
        spellLevel,
        requiresSpellSlot: consumesSpellSlot,
        consumesSpellSlot,
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "Sleep",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        damageFormula,
        damageParts,
        targetCount: Math.max(20, target.targetCount || 1),
        targetMode: "lowestHP",
        range: target.range || rangeFeet(item, activity, 90),
        areaSize: target.areaSize || 20,
        areaWidth: target.areaWidth,
        areaHeight: target.areaHeight,
        aoeAngle: target.aoeAngle,
        isAoE: true,
        aoeShape: target.aoeShape || "sphere",
        atWill: false,
        consumesResource: consumesSpellSlot,
        tags: ["spell", "control", "sleep"]
    })
}

function isSleepItem(item) {
    if (item?.type !== "spell") return false
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.identifier ?? ""} ${item?.name ?? ""}`)
    return text === "sleep"
        || text.includes(" sleep")
        || text.includes("sleep ")
        || text.includes("/ sleep")
        || text.includes("\u0441\u043e\u043d")
}

function mapReactionSpellAction(activity, item, { force = false } = {}) {
    if (item?.type !== "spell") return null
    const kind = inferReactionSpellKind(item)
    if (!kind) return null

    const slot = activity?.activation?.type ?? item?.system?.activation?.type ?? "reaction"
    if (!force && slot && slot !== "reaction") return null

    const spellLevel = getSpellLevel(item)
    const reaction = { kind }
    if (kind === "shield") reaction.acBonus = 5
    if (kind === "absorb-elements") reaction.damageTypes = ["acid", "cold", "fire", "lightning", "thunder"]

    return new CombatActionModel({
        id: activity?.uuid || `${item?.uuid || item?.id}-${activity?._id || activity?.id || kind}`,
        name: item?.name ?? reactionLabel(kind),
        type: "reaction",
        actionSlot: "reaction",
        spellLevel,
        requiresSpellSlot: spellConsumesSlot(item),
        consumesSpellSlot: spellConsumesSlot(item),
        sourceId: item?.id ?? item?._id ?? "",
        sourceUuid: item?.uuid ?? "",
        sourceName: item?.name ?? "",
        img: activity?.img || item?.img || "",
        sourceImg: item?.img ?? activity?.img ?? "",
        reaction,
        atWill: spellLevel === 0 || !spellConsumesSlot(item),
        consumesResource: spellConsumesSlot(item),
        tags: ["spell", "reaction", kind]
    })
}

function inferReactionSpellKind(item) {
    const text = normalizeText(`${item?.system?.identifier ?? ""} ${item?.name ?? ""}`)
    if ((/(^| )(shield|щит)( |$)/u.test(text) || text === "shield")
        && !text.includes("shield of faith")
        && !text.includes("щит веры")) return "shield"
    if (text.includes("absorb elements") || text.includes("absorb-elements") || text.includes("поглощение стих")) return "absorb-elements"
    if (text.includes("silvery barbs") || text.includes("silvery-barbs") || text.includes("искусная острота") || text.includes("искустная острота") || text.includes("серебрян") || text.includes("серебрянные колкости") || text.includes("серебряные колкости")) return "silvery-barbs"
    return ""
}

function reactionLabel(kind) {
    if (kind === "shield") return "Щит"
    if (kind === "absorb-elements") return "Поглощение стихий"
    if (kind === "silvery-barbs") return "Искусная острота"
    return "Реакция"
}

function getActivityType(activity) {
    return String(activity?.type ?? activity?.metadata?.type ?? activity?.constructor?.metadata?.type ?? activity?._source?.type ?? "").trim()
}

function getDamageFormula(item) {
    const parts = item?.system?.damage?.parts
    if (Array.isArray(parts) && parts.length) {
        return parts
            .map(part => Array.isArray(part) ? part[0] : part?.formula)
            .filter(Boolean)
            .join(" + ")
    }

    const activities = collectionContents(item?.system?.activities)
    for (const activity of activities) {
        const damageParts = activity?.damage?.parts
        if (Array.isArray(damageParts) && damageParts.length) {
            return damageParts
                .map(part => part?.formula ?? (part?.number && part?.denomination ? `${part.number}d${part.denomination}` : ""))
                .filter(Boolean)
                .join(" + ")
        }
    }

    return ""
}

function getActivityDamageFormula(activity, item, actor, context) {
    return joinFormulaParts(getActivityDamageParts(activity, item, actor, context).map(part => part.formula))
}

function getActivityDamageParts(activity, item, actor, context) {
    if (context?.suppressWeaponMagic && getActivityType(activity)==="attack")
        return resolveDamageParts(getLocalActivityDamageParts(activity,item,actor,context),actor,context,item,activity)
    const prepared = getPreparedDamageParts(activity)
    if (prepared.length) {
        if (context.gear) for (const part of prepared) {
            const bonus=preparedDamageGain(activity,item,actor,context,part.formula)
            if (!bonus) continue
            part.formula="("+part.formula+") + "+bonus
            break
        }
        return resolveDamageParts(prepared, actor, context, item, activity)
    }

    const configured = getActivityConfiguredDamageParts(activity, item, actor, context)
    if (configured.length) return configured

    const local = getLocalActivityDamageParts(activity, item, actor, context)
    if (local.length) return resolveDamageParts(local, actor, context, item, activity)

    return []
}

function getLocalActivityDamageParts(activity, item, actor, context) {
    const parts = []
    const type = getActivityType(activity)
    if (context.staffBase && type==="attack")
        return [{formula:appendWeaponDamageBonuses("1d6",activity,item,actor,context),type:"bludgeoning"}]
    const includeBase = activity?.damage?.includeBase !== false && !isVolley(activity)
    const baseFormula = includeBase ? getDamagePartFormula(item?.system?.damage?.base) : ""
    if(includeBase && !baseFormula && type==="attack" && takesPayload(item)){
        const payload=payloadFor(item,context.items)
        if(!payload.length)context.warnings?.push((item.name||"Оружие")+" · для урона нужна карточка боеприпаса с формулой")
        return payload
    }
    if (baseFormula) {
        parts.push({
            formula: appendWeaponDamageBonuses(baseFormula, activity, item, actor, context),
            type: getDamagePartType(item?.system?.damage?.base)
        })
    }

    const damageParts = activity?.damage?.parts
    if (Array.isArray(damageParts)) {
        for (const part of damageParts) {
            const formula = getDamagePartFormula(part)
            // dnd5e inserts a marked copy of the base part while preparing the
            // Activity. Equal dice on a second part are still additional damage.
            if (formula && !(baseFormula && (part.base===true || part===item.system.damage.base))) {
                parts.push({
                    formula,
                    type: getDamagePartType(part)
                })
            }
        }
    }

    if (!parts.length && type === "damage") {
        const damage = getDamagePartFormula(activity?.damage)
        if (damage) {
            parts.push({
                formula: damage,
                type: getDamagePartType(activity?.damage)
            })
        }
    }

    return parts
}

const usesAbility=/@(?:mod|(?:abilities\.[a-z]{3}\.mod)|spellmod|spell\.mod)\b/i

function preparedGain(activity,item,actor,context) {
    if (!context.gear || activity.attack?.flat || activity.attack?.ability==="none") return 0
    const key=getActivityAbility(activity,item,actor,context)
    return context.gear[key]?.delta || 0
}

function preparedDamageGain(activity,item,actor,context,formula) {
    if (!context.gear || !isWeaponActivityAttack(activity,item) || activity.damage?.includeBase===false ||
        usesAbility.test(formula)) return 0
    const base=item.system.damage?.base
    const die=/\b(\d+)d(\d+)\b/i.exec(formula)
    if (!die || base?.custom?.enabled || Number(base?.number)!==Number(die[1]) ||
        Number(base?.denomination)!==Number(die[2])) return 0
    return preparedGain(activity,item,actor,context)
}

function getActivityConfiguredDamageParts(activity, item, actor, context) {
    try {
        if (typeof activity?.getDamageConfig !== "function") return []
        const config = activity.getDamageConfig()
        const typeHints = getLocalActivityDamageParts(activity, item, actor, context).map(part => part.type)
        const rollContext = getActivityFormulaContext(activity, item, actor, { ...context, magicalBonus: getMagicBonus(item,context) })
        return (config?.rolls ?? [])
            .map((roll, index) => {
                const formula=joinFormulaParts(roll?.parts ?? [])
                const gain=index ? 0 : preparedDamageGain(activity,item,actor,context,formula)
                return {
                    formula:resolveFormulaReferences(gain ? "("+formula+") + "+gain : formula,actor,rollContext,item,activity),
                    type:cleanFormula(roll?.damageType ?? roll?.type ?? roll?.options?.type ?? typeHints[index] ?? "")
                }
            })
            .filter(part => part.formula)
    } catch (_error) {
        return []
    }
}

function getHealingFormula(item) {
    const healing = item?.system?.healing
    if (typeof healing?.formula === "string") return healing.formula

    const parts = item?.system?.damage?.parts
    if (Array.isArray(parts)) {
        const healingPart = parts.find(part => Array.isArray(part) && String(part[1] ?? "").toLowerCase().includes("healing"))
        if (healingPart) return healingPart[0]
    }

    return ""
}

function getActivityHealingFormula(activity, item) {
    const healing = getDamagePartFormula(activity?.healing)
    if (healing) return healing
    return getHealingFormula(item)
}

function getDamageType(item) {
    const parts = item?.system?.damage?.parts
    if (Array.isArray(parts) && parts.length) {
        const first = parts[0]
        return String(Array.isArray(first) ? first[1] ?? "" : first?.type ?? "").trim()
    }
    return ""
}

function getActivityDamageType(activity, item, damageParts = []) {
    const typedParts = damageParts.map(part => cleanFormula(part?.type)).filter(Boolean)
    if (typedParts.length) return [...new Set(typedParts)].join(", ")

    const prepared = activity?.labels?.damages?.find?.(entry => entry?.damageType)?.damageType
    if (prepared) return String(prepared)

    const baseType = getDamagePartType(item?.system?.damage?.base)
    if (baseType) return baseType

    const activityDamageParts = activity?.damage?.parts
    if (Array.isArray(activityDamageParts) && activityDamageParts.length) return getDamagePartType(activityDamageParts[0])

    return getDamageType(item)
}

function getPreparedDamageFormula(activity) {
    return joinFormulaParts(getPreparedDamageParts(activity).map(part => part.formula))
}

function getPreparedDamageParts(activity) {
    const damages = activity?.labels?.damages
    if (Array.isArray(damages) && damages.length) {
        return damages
            .map(entry => ({
                formula: entry?.formula,
                type: cleanFormula(entry?.damageType ?? entry?.type ?? "")
            }))
            .filter(part => part.formula)
    }

    const damage = activity?.labels?.damage
    if (typeof damage === "string" && /^[\dd+\-*/ ().@]+$/i.test(damage.trim())) {
        return [{ formula: damage.trim(), type: "" }]
    }
    return []
}

function resolveDamageParts(parts, actor, context, item, activity) {
    const rollContext = getActivityFormulaContext(activity, item, actor, context)
    return parts
        .map(part => ({
            formula: resolveFormulaReferences(part?.formula, actor, rollContext, item, activity),
            type: cleanFormula(part?.type ?? "")
        }))
        .filter(part => part.formula)
}

function getDamagePartFormula(part) {
    if (!part) return ""
    if (typeof part === "string") return part
    if (Array.isArray(part)) return cleanFormula(part[0])
    if (typeof part.formula === "string") return cleanFormula(part.formula)
    if (part.custom?.enabled && part.custom?.formula) return cleanFormula(part.custom.formula)

    const number = readNumber(part.number, 0)
    const denomination = readNumber(part.denomination, 0)
    const bonus = cleanFormula(part.bonus || "")
    const dice = number && denomination ? `${number}d${denomination}` : ""
    return joinFormulaParts([dice, bonus])
}

function getDamagePartType(part) {
    if (!part) return ""
    if (Array.isArray(part)) return String(part[1] ?? "").trim()
    const types = part.types
    if (types?.first) return String(types.first() ?? "").trim()
    if (types instanceof Set) return String([...types][0] ?? "").trim()
    if (Array.isArray(types)) return String(types[0] ?? "").trim()
    return String(part.type ?? part.damageType ?? "").trim()
}

function appendWeaponDamageBonuses(formula, activity, item, actor, context) {
    const parts = [formula]
    const type = getActivityType(activity)
    const actionType=getActivityActionType(activity,item)
    const naturalSpell=item?.system?.type?.value==="natural" && (actionType==="msak" || actionType==="rsak")
    const isWeaponAttack = item?.type === "weapon" && type === "attack" && !naturalSpell
    const deterministic = !/\d*d\d+/i.test(formula)
    const rollContext = getActivityFormulaContext(activity, item, actor, context)

    const flatBase=deterministic && item?.system?.type?.baseItem==="blowgun" && String(formula).trim()==="1" &&
        item._stats?.compendiumSource?.startsWith("Compendium.dnd5e.items.Item.") && item.system.source?.rules!=="2024"
    const base=item?.system?.damage?.base
    const numericBonus=numericBaseBonus(base,actor)
    if (isWeaponAttack && (!deterministic || flatBase) && !/@mod\b/.test(formula) &&
        !(actor?.type==="npc" && activity.attack?.ability==="none") && (numericBonus || !hasExplicitDamageBonus(formula))) {
        parts.push(String(getActivityAbilityModifier(activity, item, actor, rollContext)))
    }

    const magic = getMagicBonus(item,context)
    if (magic) parts.push(String(magic))

    const actorDamageBonus = readFormulaNumber(rollBonus(actor?.system,actionType,"damage"), actor, rollContext, 0, item, activity)
    if (actorDamageBonus) parts.push(String(actorDamageBonus))

    return joinFormulaParts(parts)
}

// A numeric bonus on a structured weapon die is added alongside the ability
// modifier. Do not reinterpret a fixed/custom damage formula as a die bonus.
function numericBaseBonus(base,actor){
    if(!base?.number || !base.denomination || base.custom?.enabled || !/^[-+]?\d+$/.test(base.bonus))return false
    if(!base.formula)return actor?.type==="character" || actor?.type==="npc"
    return actor?.type==="character" && cleanFormula(base.formula).replace(/\s/g,"")===
        base.number+"d"+base.denomination+(Number(base.bonus)<0?"":"+")+Number(base.bonus)
}

function hasExplicitDamageBonus(formula) {
    const text = cleanFormula(formula)
    return /@\w/.test(text) || /(?:^|[^d])\+\s*\d/.test(text) || /-\s*\d/.test(text)
}

function getActivityAttackBonus(activity, item, actor, context) {
    if (context?.suppressWeaponMagic) return getLocalActivityAttackBonus(activity,item,actor,context)
    const configured = getActivityConfiguredAttackBonus(activity, item, actor, context)
    if (Number.isFinite(configured)) return configured

    if (activity?.attack?.flat) return getLocalActivityAttackBonus(activity, item, actor, context)

    if (isWeaponActivityAttack(activity, item)) {
        const local = getLocalActivityAttackBonus(activity, item, actor, context)
        if (Number.isFinite(local)) return local
    }

    const prepared = parseSignedNumber(activity?.labels?.modifier ?? activity?.labels?.toHit ?? item?.labels?.modifier)
    if (Number.isFinite(prepared)) return prepared+preparedGain(activity,item,actor,context)

    return getLocalActivityAttackBonus(activity, item, actor, context)
}

function getActivityConfiguredAttackBonus(activity, item, actor, context) {
    try {
        if (typeof activity?.getAttackData !== "function") return NaN
        const { parts } = activity.getAttackData()
        const rollContext = getActivityFormulaContext(activity, item, actor, { ...context, magicalBonus: getMagicBonus(item,context) })
        const formula=joinFormulaParts(parts ?? [])
        const gain=context.gear && !usesAbility.test(formula) ? preparedGain(activity,item,actor,context) : 0
        return readFormulaNumber(formula,actor,rollContext,NaN,item,activity)+gain
    } catch (_error) {
        return NaN
    }
}

function getActivityFormulaContext(activity, item, actor, context = {}) {
    const npcAttack=actor?.type==="npc" && item?.type==="weapon" && getActivityType(activity)==="attack"
    if (npcAttack && activity.attack?.ability==="none") return {...context,formulaMod:0}
    const ability = npcAttack || context.gear && getActivityType(activity)==="attack" ? getActivityAbility(activity,item,actor,context) :
        getFormulaAbilityOverride(activity, item, actor, context)
    if (!ability) return context

    const mod = readNumber(context.abilityMods?.[ability], NaN)
    if (!Number.isFinite(mod)) return context

    return {
        ...context,
        formulaAbility: ability,
        formulaMod: mod,
        attackAbility: ability,
        attackMod: mod
    }
}

function getFormulaAbilityOverride(activity, item, actor, context = {}) {
    const configured = activity?.attack?.ability
    const weaponOverride = getWeaponAttackAbilityOverride(activity, item, actor, context, configured)
    if (weaponOverride) return weaponOverride
    if (configured === "cha") return "cha"

    if (isWeaponActivityAttack(activity, item) && isFinesseWeapon(item) && (!configured || configured === "str" || configured === "dex")) {
        const finesseAbility = getBaselineWeaponAbility(activity, item, context, configured)
        if (finesseAbility && finesseAbility !== configured) return finesseAbility
    }

    return ""
}

function getLocalActivityAttackBonus(activity, item, actor, context) {
    const fallback = estimateAttackBonus(context)
    if (activity?.attack?.flat) {
        if (actor?.type==="npc" && !cleanFormula(activity.attack.bonus)) return 0
        return readFormulaNumber(activity.attack.bonus, actor, context, fallback, item, activity)
    }

    const magic = getMagicBonus(item,context)
    const rollContext = getActivityFormulaContext(activity, item, actor, { ...context, magicalBonus: magic })
    const abilityMod = getActivityAbilityModifier(activity, item, actor, rollContext)
    const proficiency = getItemProficiencyBonus(item, actor, rollContext, activity)
    const attackBonusFormula = activity?.attack?.bonus
    const activityBonus = readFormulaNumber(attackBonusFormula, actor, rollContext, 0, item, activity)
    const itemMagic = formulaReferencesMagic(attackBonusFormula) ? 0 : magic
    const actionType = getActivityActionType(activity, item)
    const actorBonus = readFormulaNumber(rollBonus(actor?.system,actionType,"attack"), actor, rollContext, 0, item, activity)
    return Math.round(abilityMod + proficiency + activityBonus + itemMagic + actorBonus)
}

function getActivityAbilityModifier(activity, item, actor, context) {
    const ability = getActivityAbility(activity, item, actor, context)
    if (!ability && activity?.attack?.ability==="none") return 0
    return ability ? readNumber(context.abilityMods?.[ability], bestAbilityMod(context)) : bestAbilityMod(context)
}

function getActivityAbility(activity, item, actor, context) {
    const configured = activity?.attack?.ability
    if (actor?.type==="npc" && item?.type==="weapon") {
        if (configured==="none") return ""
        if (configured && configured!=="spellcasting") return configured
        if (!configured && item.system?.type?.value==="natural" && activity?.attack?.type?.classification!=="spell") {
            return context.abilityMods?.dex>context.abilityMods?.str ? "dex" : "str"
        }
    }
    const weaponOverride = getWeaponAttackAbilityOverride(activity, item, actor, context, configured)
    if (weaponOverride) return weaponOverride

    if (isWeaponActivityAttack(activity, item) && isFinesseWeapon(item) && (!configured || configured === "str" || configured === "dex")) {
        return getBaselineWeaponAbility(activity, item, context, configured)
    }

    if (configured && configured !== "none" && configured !== "spellcasting") return configured
    if (item?.type==="spell" && activity?.attack?.type?.classification!=="weapon") {
        const ability=item.system?.ability
        return context.abilityMods?.[ability]!=null ? ability : getSpellcastingAbility(actor, context)
    }
    if (configured === "spellcasting" || activity?.attack?.type?.classification === "spell") return getSpellcastingAbility(actor, context)

    const attackType = getActivityActionType(activity, item)
    if (attackType === "rwak" && actor?.type==="npc" && srdRock(item)) return "str"
    if (attackType === "rwak") return "dex"
    if (attackType === "mwak") return "str"

    return bestAbilityKey(context)
}

function getWeaponAttackAbilityOverride(activity, item, actor, context, configured = "") {
    if (!isWeaponActivityAttack(activity, item)) return ""
    if (configured === "cha") return ""
    if (!(context.charismaWeapon ?? hasCharismaWeaponFeature(actor))) return ""

    const charismaMod = readNumber(context.abilityMods?.cha, NaN)
    if (!Number.isFinite(charismaMod)) return ""

    const baselineAbility = getBaselineWeaponAbility(activity, item, context, configured)
    const baselineMod = readNumber(context.abilityMods?.[baselineAbility], -Infinity)
    return charismaMod >= baselineMod ? "cha" : ""
}

function isWeaponActivityAttack(activity, item) {
    if (getActivityType(activity) !== "attack") return false
    const classification = activity?.attack?.type?.classification
    const actionType = getActivityActionType(activity, item)
    if (actionType==="msak" || actionType==="rsak") return false
    return item?.type === "weapon"
        || classification === "weapon"
        || actionType === "mwak"
        || actionType === "rwak"
}

function getBaselineWeaponAbility(activity, item, context, configured = "") {
    if (isFinesseWeapon(item) && (!configured || configured === "str" || configured === "dex")) {
        const str = readNumber(context.abilityMods?.str, 0)
        const dex = readNumber(context.abilityMods?.dex, 0)
        return dex > str ? "dex" : "str"
    }
    if (configured && configured !== "none" && configured !== "spellcasting") return configured
    return getActivityActionType(activity, item) === "rwak" ? "dex" : "str"
}

function isFinesseWeapon(item) {
    return new Set(getWeaponPropertyTags(item)).has("finesse")
}

function hasCharismaWeaponFeature(actor,items=collectionContents(actor?.items)) {
    if (getWarlockLevel(actor,items) <= 0) return false
    if (items.some(isCharismaWeaponFeatureItem)) return true

    return Object.entries(actor?.system?.classes ?? {}).some(([key, value]) => {
        if (!isWarlockClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`)) return false
        return isCharismaWeaponFeatureText(`${value?.subclassIdentifier ?? ""} ${value?.subclass?.identifier ?? ""} ${value?.subclass?.name ?? ""} ${value?.subclassName ?? ""}`)
    })
}

function isCharismaWeaponFeatureItem(item) {
    // 2014 SRD descriptions mention pact weapons, damage, attacks and
    // Charisma, but never grant this substitution. Keep authored traits.
    const source=item?._stats?.compendiumSource || item?.flags?.core?.sourceId || item?.sourceId || item?.uuid
    if (source?.startsWith?.("Compendium.dnd5e.") && item.system?.source?.rules!=="2024") return false
    const text = normalizeText([
        item?.name,
        item?.system?.identifier,
        item?.identifier,
        item?.system?.subclassIdentifier,
        item?.system?.subclass?.identifier,
        item?.system?.subclass?.name,
        stripHtml(item?.system?.description?.value ?? "")
    ].filter(Boolean).join(" "))
    return isCharismaWeaponFeatureText(text)
}

function isCharismaWeaponFeatureText(value) {
    const text = normalizeText(value)
    return text.includes("hexblade")
        || text.includes("hex blade")
        || text.includes("hex warrior")
        || text.includes("pact of the blade")
        || text.includes("pact weapon")
        || text.includes("\u0432\u0435\u0434\u044c\u043c") && text.includes("\u043a\u043b\u0438\u043d\u043e\u043a")
        || text.includes("\u043f\u0430\u043a\u0442") && text.includes("\u043a\u043b\u0438\u043d\u043a")
        || text.includes("\u043e\u0440\u0443\u0436") && text.includes("\u0445\u0430\u0440\u0438\u0437")
        || text.includes("charisma") && text.includes("weapon") && (text.includes("attack") || text.includes("damage"))
}

function getSpellcastingAbility(actor, context) {
    const ability = actor?.system?.attributes?.spellcasting
    if (ability && context.abilityMods?.[ability] !== undefined) return ability
    return ["int", "wis", "cha"].sort((left, right) => readNumber(context.abilityMods?.[right], 0) - readNumber(context.abilityMods?.[left], 0))[0]
}

function getItemProficiencyBonus(item, actor, context, activity) {
    const term = item?.system?.prof?.term
    if(item?.type==="weapon" && item.system?.proficient==null && actor?.type==="character" && (term==null || Number(term)===0)){
        const category=item.system.type?.value
        if(context.originWeapons?.has(item.system.type?.baseItem) ||
            context.originKeys?.has("firearm-training") && (category==="firearmPrimitive" || category==="firearmAdvanced"))
            return context.proficiencyBonus
    }
    if (term != null && term !== "") return readFormulaNumber(term, actor, context, context.proficiencyBonus, item, activity)
    if (actor?.type === "npc") return context.proficiencyBonus * readNumber(item?.system?.proficient ?? 1,1)

    // Compendium weapons with automatic proficiency may not have prepared
    // a Proficiency object yet. An explicit 0 must still win over the trait.
    if (item?.type === "weapon" && item.system?.proficient == null) {
        const values = actor?.system?.traits?.weaponProf?.value
        const type = item.system?.type
        if (values && type?.value) {
            const group = type.value.startsWith("simple") || type.value==="firearmPrimitive" ? "sim" :
                type.value.startsWith("martial") || type.value==="firearmAdvanced" ? "mar" : null
            const trained = id => id && (values.has?.(id) || values.includes?.(id))
            return trained(group) || trained(type.baseItem) || trained("all") || type.baseItem === "unarmed"
                ? context.proficiencyBonus : 0
        }
    }
    const multiplier = readNumber(item?.system?.proficient, 1)
    return multiplier ? context.proficiencyBonus * multiplier : 0
}

function usesWeaponBonuses(item,context) {
    if (item?.type!=="weapon") return false
    const base=item.system?.type?.baseItem
    return base==="longbow" || base==="shortbow" || getMagicBonus(item,context)>0
}

function getMagicBonus(item,context) {
    if (context?.suppressWeaponMagic || item?.system?.magicAvailable === false) return 0
    return readNumber(item?.system?.magicalBonus ?? item?.system?.bonus, 0)
}

function formulaReferencesMagic(formula) {
    return /@(?:magicalBonus|weaponMagic)\b/i.test(String(formula ?? ""))
}

function getActivityActionType(activity, item) {
    try {
        if (typeof activity?.getActionType === "function") return activity.getActionType()
    } catch (_error) {
        // Fall back to local inference below.
    }

    const attackType = activity?.attack?.type
    if (attackType?.classification === "spell" || item?.type==="spell" && !attackType?.classification) {
        const mode=attackType?.value || item?.system?.attackType
        if (mode) return mode==="melee" || mode==="msak" ? "msak" : "rsak"
        // Raw monster activities have not inherited their item's attack mode.
        return item?.type==="spell" || ["simpleR","martialR","siege"].includes(item?.system?.type?.value) ? "rsak" : "msak"
    }
    if (attackType?.classification === "weapon" || item?.type === "weapon") {
        const mode = attackType?.value || item?.system?.attackType
        if (!mode) return inferItemAttackType(item)
        return mode === "ranged" || mode === "rwak" || mode==="firearm" ? "rwak" : "mwak"
    }
    return "mwak"
}

function getActivityAttackTags(activity, item, actor, context) {
    const style=getActivityActionType(activity,item)
    const tags=getAttackStyleTags(style,getActivityAbility(activity,item,actor,context))
    // The spike is catchable but already spends its own stock. Mark it before
    // constructing any multiattack, without adding an ordinary ammo cost.
    if (style==="rwak" && actor?.type==="npc" && item?.system?.identifier==="tail-spike" &&
        item.system.type?.value==="natural") tags.push("projectile")
    return tags
}

function getLegacyAttackTags(item, actor, context) {
    const configured = cleanFormula(item?.system?.actionType ?? item?.system?.attackType ?? "")
    const actionType = configured || inferItemAttackType(item)
    return getAttackStyleTags(actionType, bestAbilityKey(context))
}

function getAttackStyleTags(actionType, ability = "") {
    const type = cleanFormula(actionType).toLowerCase()
    const tags = []
    if (["mwak", "rwak", "msak", "rsak"].includes(type)) tags.push(type)
    if (type === "mwak" || type === "msak" || type.includes("melee")) tags.push("melee")
    if (type === "rwak" || type === "rsak" || type.includes("ranged")) tags.push("ranged")
    if (ability) tags.push(cleanFormula(ability).toLowerCase())
    return [...new Set(tags.filter(Boolean))]
}

function getWeaponPropertyTags(item,context={},actor) {
    if (item?.type !== "weapon") return []
    const rawProperties = [
        ...collectionContents(item?.system?.properties),
        ...collectionContents(item?.system?.type?.properties)
    ].map(value => normalizeText(value).replace(/\s+/g, "-"))
    const base=item.system?.type?.baseItem || item.system?.identifier || ""
    const tags = waterWeaponTags(base)
    const category=item.system?.type?.value
    if(context.originKeys?.size && /^(simple|martial)[MR]$/.test(category))
        tags.push(category.slice(0,-1))
    const firearm=category==="firearmPrimitive" || category==="firearmAdvanced" || /firearm|pistol|musket/i.test(base) || rawProperties.includes("fir") || rawProperties.includes("lchfirearmammunition") ||
        item.system?.ammunition?.type==="firearmBullet"
    if(firearm)tags.push("firearm")
    if(firearm && (rawProperties.includes("scatter") || rawProperties.includes("lchfirearmscatter")))tags.push("scatter")
    if (rawProperties.includes("thr")) tags.push("thrown")
    const expert=context.originKeys?.has("crossbow-expert") && /crossbow/i.test(base) &&
        getItemProficiencyBonus(item,actor,context)>0
    if (rawProperties.includes("lod") && !expert && !(context.crossbowExpert && /crossbow/i.test(base)) &&
        !((context.gunner || context.originKeys?.has("firearm-training")) && firearm)) tags.push("loading","noExtraAttack")
    if (item.system?.identifier==="rock") tags.push("rock")
    if (item.system?.type?.value==="siege" || item.flags?.["rebreya-gen"]?.siegeProjectile===true) tags.push("siegeProjectile")
    if (rawProperties.some(value => ["hvy", "heavy", "\u0442\u044f\u0436\u0435\u043b\u043e\u0435"].includes(value))) tags.push("heavy")
    if (rawProperties.some(value => ["two", "two-handed", "twohanded", "\u0434\u0432\u0443\u0440\u0443\u0447\u043d\u043e\u0435"].includes(value))) tags.push("twoHanded")
    if (rawProperties.some(value => ["rch", "reach", "\u0434\u043b\u0438\u043d\u043d\u043e\u0435"].includes(value))) tags.push("reach")
    if (rawProperties.some(value => ["fin", "finesse", "\u0444\u0435\u0445\u0442\u043e\u0432\u0430\u043b\u044c\u043d\u043e\u0435"].includes(value))) tags.push("finesse")
    return [...new Set(tags)]
}

const srdRock=item=>item?.system?.identifier==="rock" && item.system.source?.rules==="2014"
function inferItemAttackType(item) {
    if (srdRock(item)) return "rwak"
    if (item?.type === "spell") return "rsak"
    const kind = item?.system?.type?.value
    if (kind === "simpleR" || kind === "martialR" || collectionContents(item?.system?.properties).some(k=>k==="amm" || k==="lchFirearmAmmunition")) return "rwak"
    if (kind === "simpleM" || kind === "martialM" || kind === "natural") return "mwak"
    const text = normalizeText(`${item?.system?.type?.value ?? ""} ${item?.system?.type?.baseItem ?? ""} ${item?.system?.type?.subtype ?? ""} ${item?.name ?? ""}`)
    if (text.includes("ranged") || text.includes("bow") || text.includes("crossbow") || text.includes("sling") || text.includes("dart")) return "rwak"
    return "mwak"
}

function getActivitySaveDC(activity, actor, context, item) {
    const prepared = readNumber(activity?.save?.dc?.value ?? NaN, NaN)
    const calculation = activity?.save?.dc?.calculation
    if (Number.isFinite(prepared)) {
        if (!context.gear || !calculation || activity.save.dc.formula) return prepared
        const ability=calculation==="spellcasting" || calculation==="initial" ? getSpellcastingAbility(actor,context) : calculation
        return prepared+(context.gear[ability]?.delta || 0)
    }
    if (calculation && calculation !== "initial") {
        const ability = calculation === "spellcasting" ? getSpellcastingAbility(actor, context) : calculation
        const abilityDc = readNumber(actor?.system?.abilities?.[ability]?.dc, NaN)
        if (Number.isFinite(abilityDc)) return abilityDc+(context.gear?.[ability]?.delta || 0)
        return 8 + context.proficiencyBonus + readNumber(context.abilityMods?.[ability], 0)
    }

    return readFormulaNumber(activity?.save?.dc?.formula, actor, context, getActorSaveDC(actor, context), item, activity)
}

function hasActivitySave(activity) {
    const save = activity?.save
    if (!save) return false
    if (getActivitySaveAbility(activity)) return true
    if (save?.dc?.value !== undefined || save?.dc?.formula || save?.dc?.calculation) return true
    return false
}

function isSaveHalfActivity(activity, item) {
    return [
        activity?.damage?.onSave,
        activity?.save?.onSave,
        activity?.damage?.application,
        activity?.damage?.parts?.some?.(part => isSaveHalfValue(part?.onSave)),
        item?.system?.damage?.onSave
    ].some(isSaveHalfValue)
}

function isSaveHalfItem(item) {
    return [
        item?.system?.damage?.onSave,
        item?.system?.save?.onSave,
        item?.system?.save?.damage
    ].some(isSaveHalfValue)
}

function isSaveHalfValue(value) {
    if (value === true) return true
    if (value === false || value === null || value === undefined) return false
    const text = normalizeText(String(value))
    return text === "half"
        || text.includes("half damage")
        || text.includes("\u043f\u043e\u043b\u043e\u0432")
}

function getActivitySaveAbility(activity) {
    const ability = activity?.save?.ability
    if (typeof ability === "string") return ability
    if (ability?.first) return ability.first()
    if (ability instanceof Set) return [...ability][0]
    if (Array.isArray(ability)) return ability[0]
    return ""
}

// Prepared dnd5e activities flatten value to the maximum. Keep the item
// bands for inherited attacks and honor the original data of an override.
function attackDistance(item,activity,tags,fallback,actor) {
    if (item?.type!=="weapon" || !tags.length) return {range:fallback}
    const override=activity?.range?.override
    const range=override ? (activity._source?.range ?? activity.range) : item.system?.range
    const scale=feetPerUnit(range?.units)
    const normal=readNumber(range?.value,0)*scale
    const limit=Math.max(normal,readNumber(range?.long,0)*scale)
    if (tags.includes("ranged") && normal>0) return {range:limit,srd:{normalRange:normal}}
    if(!override && tags.includes("melee") && item.flags?.["rebreya-main"]?.lichWeaponPropertyValues?.reachBonus &&
        collectionContents(item.system?.properties).includes("lchReach")){
        const extra=Number(item.flags["rebreya-main"].lichWeaponPropertyValues.reachBonus)
        const reach=5+extra
        if(Number.isFinite(extra) && extra>0)return {range:reach,reach,
            ...tags.includes("thrown") && normal>0 && {srd:{throwRange:{normal,limit}}}}
    }
    if (tags.includes("melee") && tags.includes("thrown") && !override && normal>0) {
        const reach=readNumber(range.reach,0)*scale || (tags.includes("reach") ? 10 : 5)
        return {range:reach,reach,srd:{throwRange:{normal,limit}}}
    }
    if (actor?.type==="npc" && tags.includes("melee") && !override) {
        const native=tentacleReach(actor,item,activity)
        const reach=native ?? (range?.reach!=null ? Number(range.reach)*scale :
            tags.includes("reach") ? 10 : fallback || 5)
        if (Number.isFinite(reach)) return {range:reach,reach}
    }
    return {range:fallback}
}

function rangeFeet(item, activity, fallback) {
    const range=activity?.range?.value!=null ? activity.range : item?.system?.range
    const value=readNumber(range?.value,NaN)
    return Number.isFinite(value) ? value*feetPerUnit(range?.units) : fallback
}

function getActivityTarget(activity, item) {
    return normalizeTargetData(activity?.target ?? item?.system?.target ?? {}, activity?.range ?? item?.system?.range ?? {})
}

function normalizeTargetData(target = {}, range = {}) {
    const template = target?.template ?? {}
    const affects = target?.affects ?? {}
    const templateType = String(template.type ?? "").trim()
    const legacyType = String(target.type ?? "").trim()
    const areaTypes = ["circle", "cone", "cube", "cylinder", "line", "radius", "sphere", "square", "wall"]
    const isAoE = areaTypes.includes(templateType) || areaTypes.includes(legacyType)
    const unit=feetPerUnit(template.units ?? target.units)
    const templateSize = firstPositiveNumber(template.size, template.distance, template.value, target.distance, target.size)*unit
    const targetCount = isAoE
        ? Math.max(2, readNumber(affects.count || template.count || target.value, 2))
        : Math.max(1, readNumber(affects.count || target.value, 1))

    return {
        isAoE,
        targetCount,
        aoeShape: isAoE ? templateType || legacyType : "",
        areaSize: templateSize || (isAoE ? readNumber(target.value, 0)*unit : 0),
        areaWidth: readNumber(template.width, 5/unit)*unit,
        areaHeight: readNumber(template.height, 0)*unit,
        aoeAngle: readNumber(template.angle, 0),
        areaOrigin: String(template.origin ?? target.origin ?? "").trim(),
        range: firstPositiveNumber(readNumber(range?.value)*feetPerUnit(range?.units), templateSize, readNumber(target.value)*unit)
    }
}

function firstPositiveNumber(...values) {
    for (const value of values) {
        const numeric = readNumber(value, 0)
        if (numeric > 0) return numeric
    }
    return 0
}

function hasUsesData(uses) {
    if (!uses) return false
    if (collectionContents(uses.recovery).length) return true
    if (readNumber(uses.max, 0) > 0) return true
    if (readNumber(uses.spent, 0) > 0) return true
    return false
}

function getRechargeValue(uses = {}, legacyRecharge = {}) {
    const recharge = collectionContents(uses?.recovery).find(entry => entry?.period === "recharge")
    const value = readNumber(recharge?.formula, 0)
    if (value > 0) return value
    return readNumber(legacyRecharge?.value, 0)
}

function getUsesRemaining(uses = {}) {
    const max = readNumber(uses?.max, 0)
    if (!max) return 0
    return Math.max(0, max - readNumber(uses?.spent, 0))
}

function getActivationCost(activation = {}) {
    return Math.max(1, readNumber(activation?.value ?? activation?.cost, 1))
}

function resolveFormulaReferences(formula, actor, context = {}, item = null, activity = null) {
    const text = cleanFormula(formula)
    if (!text || !text.includes("@")) return text

    const rollData = getActorRollData(actor)
    const itemRollData = getItemRollData(item)
    const activityRollData = getActivityRollData(activity)
    return text.replace(/@([a-zA-Z0-9_.-]+)/g, (_match, path) => {
        const value = readFormulaReference(path, rollData, itemRollData, activityRollData, actor, item, activity, context)
        return value === null || value === undefined || value === "" ? _match : String(value)
    })
}

function readFormulaNumber(value, actor, context, fallback = 0, item = null, activity = null) {
    const raw = cleanFormula(value)
    if (!raw) return fallback

    const resolved = resolveFormulaReferences(raw, actor, context, item, activity)
    if (!resolved) return fallback

    const numeric = Number(resolved)
    if (Number.isFinite(numeric)) return numeric

    const evaluated = evaluateNumericExpression(resolved)
    return Number.isFinite(evaluated) ? evaluated : fallback
}

function readFormulaReference(path, rollData, itemRollData, activityRollData, actor, item, activity, context) {
    if (path === "mod" && context?.formulaMod !== undefined) return context.formulaMod
    if (context?.gear) {
        const ref=/^abilities\.(\w{3})\.(value|mod)$/.exec(path)
        if (ref && context.gear[ref[1]]) return ref[2]==="value" ? context.gear[ref[1]].value : context.abilityMods[ref[1]]
        if (path==="spellmod" || path==="spell.mod") return context.abilityMods[getSpellcastingAbility(actor,context)]
    }

    const candidates = [
        getPropertyValue(activityRollData, path),
        getPropertyValue(itemRollData, path),
        getPropertyValue(rollData, path),
        getPropertyValue(activityRollData?.system, path),
        getPropertyValue(itemRollData?.system, path),
        getPropertyValue(rollData?.system, path),
        getPropertyValue(activity, path),
        getPropertyValue(item?.system, path),
        getPropertyValue(actor?.system, path),
        getContextFormulaValue(path, context)
    ]

    for (const candidate of candidates) {
        const normalized = normalizeFormulaValue(candidate)
        if (normalized !== null && normalized !== undefined && normalized !== "") return normalized
    }

    return null
}

function getActorRollData(actor) {
    try {
        if (typeof actor?.getRollData === "function") return actor.getRollData() ?? {}
    } catch (_error) {
        return {}
    }
    return {}
}

function getActivityRollData(activity) {
    try {
        if (typeof activity?.getRollData === "function") return activity.getRollData() ?? {}
    } catch (_error) {
        return {}
    }
    return {}
}

function getItemRollData(item) {
    try {
        if (typeof item?.getRollData === "function") return item.getRollData() ?? {}
    } catch (_error) {
        return {}
    }
    return {}
}

function getContextFormulaValue(path, context) {
    if (path === "details.level") return context.level
    if (path === "details.cr") return context.cr
    if (path === "prof" || path === "attributes.prof") return context.proficiencyBonus
    if (path === "mod") return bestAbilityMod(context)
    if (path === "spellmod" || path === "spell.mod") return bestSpellcastingMod(context)
    if (path === "magicalBonus" || path === "weaponMagic") return context.magicalBonus ?? 0
    if (path === "ammoBonus" || path === "ammoMagic") return 0

    const abilityMatch = /^abilities\.([a-z]{3})\.(mod|save)$/i.exec(path)
    if (abilityMatch) {
        const ability = abilityMatch[1].toLowerCase()
        return abilityMatch[2] === "save"
            ? context.saveBonuses?.[ability] ?? context.abilityMods?.[ability]
            : context.abilityMods?.[ability]
    }

    return undefined
}

function applyExtraAttack(actions, actor, context) {
    const attackCount = getExtraAttackCount(actor, context)
    if (attackCount <= 1) return actions

    return actions.map(action => {
        if (action.type !== "attack") return action
        if (!action.tags.includes("weaponAttack")) return action
        if (action.tags.includes("noExtraAttack")) return action
        if (action.actionSlot !== "action") return action
        if (action.attackCount > 1) return action

        const attacks = repeatAttackParts(action.attacks, attackCount)
        return new CombatActionModel({
            ...action,
            id: `${action.id}-extra-attack`,
            name: `${action.name} (${attackCount} атаки)`,
            damageFormula: joinFormulaParts(attacks.map(attack => attack.damageFormula)),
            attacks,
            tags: [...new Set([...action.tags, "extraAttack"])]
        })
    })
}

function getExtraAttackCount(actor, context) {
    const feature = collectionContents(actor?.items).find(item => {
        if (item?.type !== "feat") return false
        const name = normalizeText(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`)
        return name.includes("дополнительная атака") || name.includes("extra attack") || name.includes("extra-attack")
    })
    const trained=context.level>=5 && context.originKeys?.has("extra-attack")
    if (!feature) return trained?2:1

    const fighterLevel = getFighterLevel(actor)
    if (fighterLevel >= 5) return fighterLevel >= 20 ? 4 : fighterLevel >= 11 ? 3 : 2
    if (fighterLevel) {
        if(trained)return 2
        const contributes=(key,cls)=>{
            const level=readNumber(cls?.levels ?? cls?.level,0)
            if (level<5) return false
            const name=normalizeText([key,cls?.identifier,cls?.name,cls?.label].join(" "))
            return /barbarian|paladin|ranger|monk|варвар|паладин|следопыт|монах/.test(name) ||
                level>=6 && /bard|бард/.test(name)
        }
        return collectionContents(actor?.items).some(i=>i?.type==="class" && contributes(i.name,i.system)) ||
            Object.entries(actor?.system?.classes ?? {}).some(([key,cls])=>contributes(key,cls)) ? 2 : 1
    }
    const text = normalizeText(`${feature.name} ${stripHtml(feature?.system?.description?.value ?? "")}`)
    if (hasCountWord(text, ["4", "four", "четыре"])) return 4
    if (hasCountWord(text, ["3", "three", "три"])) return 3

    return context.level >= 5 ? 2 : 1
}

function getFighterLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isFighterClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isFighterClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isFighterClassName(value) {
    const text = normalizeText(value)
    return text.includes("fighter") || text.includes("воин") || text.includes("боец")
}

function getBarbarianLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isBarbarianClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isBarbarianClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isBarbarianClassName(value) {
    const text = normalizeText(value)
    return text.includes("barbarian") || text.includes("\u0432\u0430\u0440\u0432\u0430\u0440")
}

function getClericLevel(actor) {
    const classItemLevel = collectionContents(actor?.items)
        .filter(item => item?.type === "class" && isClericClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isClericClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isClericClassName(value) {
    const text = normalizeText(value)
    return text.includes("cleric") || text.includes("\u0436\u0440\u0435\u0446")
}

function paladinClass(actor,items) {
    // The aura and fallback healing use the same class. Prefer the embedded
    // class's edition when system.classes also supplies derived levels.
    let level=0,rules
    for (const item of items) {
        if (item?.type!=="class" || !isPaladinClassName(`${item.name ?? ""} ${item.system?.identifier ?? ""} ${item.identifier ?? ""}`)) continue
        level=Math.max(level,readNumber(item.system?.levels ?? item.system?.level,0))
        rules??=item.system?.source?.rules
    }
    for (const [key,value] of Object.entries(actor?.system?.classes ?? {})) {
        if (!isPaladinClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`)) continue
        level=Math.max(level,readNumber(value?.levels ?? value?.level ?? value,0))
        rules??=value?.source?.rules ?? value?.system?.source?.rules
    }
    return {level,rules}
}

function isPaladinClassName(value) {
    const text = normalizeText(value)
    return text.includes("paladin") || text.includes("\u043f\u0430\u043b\u0430\u0434\u0438\u043d")
}

function getWarlockLevel(actor,items) {
    const classItemLevel = items
        .filter(item => item?.type === "class" && isWarlockClassName(`${item?.name ?? ""} ${item?.system?.identifier ?? ""} ${item?.identifier ?? ""}`))
        .reduce((highest, item) => Math.max(highest, readNumber(item?.system?.levels ?? item?.system?.level, 0)), 0)

    const classDataLevel = Object.entries(actor?.system?.classes ?? {})
        .filter(([key, value]) => isWarlockClassName(`${key} ${value?.identifier ?? ""} ${value?.name ?? ""} ${value?.label ?? ""}`))
        .reduce((highest, [_key, value]) => Math.max(highest, readNumber(value?.levels ?? value?.level, 0)), 0)

    return Math.max(classItemLevel, classDataLevel)
}

function isWarlockClassName(value) {
    const text = normalizeText(value)
    return text.includes("warlock") || text.includes("\u043a\u043e\u043b\u0434\u0443\u043d")
}

function hasCountWord(text, values) {
    const escaped = values.map(value => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${escaped})(?![\\p{L}\\p{N}])`, "u").test(normalizeText(text))
}

// Thrown variants are created by equipment import, after the item's
// primary multiattack has been parsed. Reference the same live variant.
function addThrownSequences(fighter,actor,context) {
    const melee=fighter.actions.find(a=>a.components?.length && a.tags.includes("multiattack"))
    if (!melee || fighter.actions.some(a=>a.components?.length && a.tags.includes("ranged"))) return
    const source=collectionContents(actor.items).find(i=>(i.id ?? i._id)===melee.sourceId)
    if (source?.system?.source?.rules!=="2014" || source.system.identifier!=="multiattack" ||
        !rangedPair(stripHtml(getItemDescription(source)))) return
    const options=fighter.actions.filter(a=>a.actionSlot==="action" && a.srd?.thrownPool && a.tags.includes("ranged"))
    if (options.length!==1) return
    const action=options[0]
    const plan={attacks:repeatAttackParts(action.attacks,2),components:repeatActionComponent(action,2)}
    const row=sequenceAction(source,plan,fighter.actions,context,actor,"throw")
    fighter.actions.push(row)
}

function applyNpcMultiattack(actions, actor, context) {
    const items = collectionContents(actor?.items)
    const itemIndex = buildItemIndex(items,actor)
    const actionIndex = buildActionIndex(actions)
    const linkedUtilityActions = buildLinkedUtilityActions(items, actionIndex, itemIndex, actor)
    const withLinkedActions = mergeActions(actions, linkedUtilityActions)
    const multiattackItems = findMultiattackItems(actor)
    const multiActions = multiattackItems
        .flatMap(item => buildMultiattackAction(item, withLinkedActions, actionIndex, itemIndex, context, actor))
        .filter(Boolean)

    return mergeActions([...multiActions, ...withLinkedActions], [])
}

function buildMultiattackAction(multiattack, actions, actionIndex, itemIndex, context, actor) {
    const activities=collectionContents(multiattack.system?.activities)
    if (disabledSequence(actor,multiattack,activities)) return []
    const id=multiattack.id??multiattack._id
    if (id==="swlYyGYwkdNzuRkG" && monsterOrigin(actor)==="rUg5JMnKNnZNBAq9" &&
        (!monsterItem(multiattack,"rUg5JMnKNnZNBAq9","EqoLg8T8EHvhJgKE") || !activities.some(a=>
            !a.disabled && (a.id??a._id)==="PNSvDHvNCMsHXYWm" && a.type==="utility" && a.activation?.type==="action"))) return []
    const claw=id==="OtOJ4eSobUE30d2S" && monsterOrigin(actor)==="P6qC8jB3pnEH0tIE"
    const bites=id==="qlBBeTku9uoaEv8G" && monsterOrigin(actor)==="8pX2JhWUpTNNRBVx"
    if (claw || bites) {
        const weapon=actions.find(a=>claw ? a.srd?.claw : a.srd?.absorbKill)
        if (!weapon || !monsterItem(multiattack,monsterOrigin(actor),"EqoLg8T8EHvhJgKE") ||
            !activities.some(a=>!a.disabled && (a.id??a._id)===(claw?"dnd5eactivity000":"5dMFDsyuT2WTYruy") &&
                a.activation?.type==="action" && a.type==="utility" && Number(a.activation.value)===1)) return []
        return [sequenceAction(multiattack,{attacks:claw ? [...weapon.attacks,...weapon.attacks] : weapon.attacks,
            components:repeatActionComponent(weapon,claw?2:1),afterGrip:claw?"chuul-tentacles":"blinding-spittle"},actions,context,actor,0)]
    }
    const pair=mummySequence(actor,multiattack,activities,actionIndex.exact)
    if (pair) return [sequenceAction(multiattack,{
        attacks:pair.fist.attacks,components:repeatActionComponent(pair.fist,1),glareId:pair.gaze.id
    },actions,context,actor,0)]
    const rawText = getItemDescription(multiattack)
    const standard=multiattack.system?.source?.rules==="2014" && multiattack.system.identifier==="multiattack"
    const linkedPlan = buildLinkedMultiattackPlan(rawText, actionIndex, itemIndex, standard ? actions : null)
    const fallbackPlan = linkedPlan ?? buildTextMultiattackPlan(multiattack, actions)
    const plans=Array.isArray(fallbackPlan) ? fallbackPlan : [fallbackPlan]
    return plans.filter(plan=>plan?.attacks?.length>1).map((plan,i)=>
        sequenceAction(multiattack,plan,actions,context,actor,i))
}

function sequenceAction(multiattack,fallbackPlan,actions,context,actor,index) {

    const components = fallbackPlan.components?.length ? fallbackPlan.components : attacksToComponents(fallbackPlan.attacks)
    const representative = pickBestAction(components.length ? components : actions.filter(action => action.type === "attack")) ?? buildFallbackAction(context)
    // The sequence has its own cost. Never inherit the cost or condition
    // payload of the attack used for its illustration and reach.
    const activities=collectionContents(multiattack.system?.activities)
    const activity=activities.find(a=>a.activation?.type==="action") ?? activities[0] ?? {}
    const uses=hasUsesData(activity.uses) ? activity.uses : multiattack.system?.uses ?? {}
    const recharge=getRechargeValue(uses,multiattack.system?.recharge)
    const own={
        sourceId:multiattack.id ?? multiattack._id ?? "",sourceUuid:multiattack.uuid ?? "",
        costs:recharge ? [] : activityCosts(multiattack,activity,actor,collectionContents(activity.consumption?.targets),
            formula=>resolveFormulaReferences(formula,actor,context,multiattack,activity)),
        recharge,rechargeCharged:!recharge || !uses.max || getUsesRemaining(uses)>0,
        rechargeKey:recharge ? multiattack.uuid || multiattack.id : "",
        uses:readNumber(uses.max,0),usesRemaining:getUsesRemaining(uses),
        spellLevel:0,requiresSpellSlot:false,consumesSpellSlot:false,consumesResource:false,
        atWill:true,componentActionId:"",conditionPayload:null,hitSave:undefined,
        srd:(multiattack.id??multiattack._id)==="swlYyGYwkdNzuRkG" && actions.some(a=>a.srd?.nimbus) ? {nimbusFirst:true} :
            fallbackPlan.afterGrip ? {afterGrip:fallbackPlan.afterGrip} : fallbackPlan.glareId ? {glareId:fallbackPlan.glareId} : presenceForSequence(multiattack,actions,activity)
    }
    const alternatives = (fallbackPlan.alternatives ?? [])
        .filter(plan => plan.attacks.length > 1)
        .map((plan, index) => new CombatActionModel({
            ...representative, ...own,
            id: `${multiattack.uuid || multiattack.id || "multiattack"}-alternative-${index + 1}`,
            name: `${multiattack.name ?? "Мультиатака"}: вариант ${index + 1}`,
            type: "attack",
            actionSlot: "action",
            damageFormula: joinFormulaParts(plan.attacks.map(attack => attack.damageFormula)),
            damageType: damageTypeLabel(flattenAttackDamageParts(plan.attacks)),
            damageParts: flattenAttackDamageParts(plan.attacks),
            attacks: plan.attacks,
            components: plan.components?.length ? plan.components : attacksToComponents(plan.attacks),
            alternatives: [],
            tags: [...new Set([...(representative.tags ?? []), "multiattack", "alternative"])]
        }))

    return new CombatActionModel({
        ...representative, ...own,
        id: `${multiattack.uuid || multiattack.id || representative.id}-multiattack${index ? "-"+index : ""}`,
        name: index ? `${multiattack.name ?? "Мультиатака"} (${representative.name})` : multiattack.name ?? "Мультиатака",
        type: "attack",
        actionSlot: "action",
        sourceId: multiattack.id ?? multiattack._id ?? "",
        sourceUuid: multiattack.uuid ?? "",
        sourceName: multiattack.name ?? "Мультиатака",
        damageFormula: joinFormulaParts(fallbackPlan.attacks.map(attack => attack.damageFormula)),
        damageType: damageTypeLabel(flattenAttackDamageParts(fallbackPlan.attacks)),
        damageParts: flattenAttackDamageParts(fallbackPlan.attacks),
        attacks: fallbackPlan.attacks,
        components,
        alternatives,
        tags: [...new Set([...(representative.tags ?? []), "multiattack"])]
    })
}

function buildItemIndex(items,actor) {
    const exact = new Map(), aliases = new Map()
    for (const item of items) {
        for (const key of [item.id,item._id,item.uuid]) if (key) exact.set(key,item)
        for (const key of [item.system?.identifier,item.identifier,normalizeText(item.name)]) if (key) aliases.set(key,item)
    }
    const id=actor.id ?? actor._id
    return {exact,aliases,actor,owner:id ? "Actor."+id : ""}
}

function buildActionIndex(actions) {
    const exact = new Map(), aliases = new Map()
    const add=(index,key,action)=>{
        if (!key) return
        const list=index.get(key)
        if (!list) index.set(key,[action])
        else if (list.at(-1)!==action) list.push(action)
    }
    for (const action of actions) {
        add(exact,action.sourceId,action)
        add(exact,action.sourceUuid,action)
        add(aliases,action.id,action)
        add(aliases,action.sourceName,action)
        add(aliases,normalizeText(action.sourceName),action)
        add(aliases,normalizeText(action.name),action)
    }
    return {exact,aliases}
}

function buildLinkedUtilityActions(items, actionIndex, itemIndex, actor) {
    const actions = []
    for (const item of items) {
        if (isMultiattackItem(item)) continue
        const activities = collectionContents(item?.system?.activities)
        const utilityActivities = activities.filter(activity => !activity.disabled && getActivityType(activity) === "utility")
        if (!utilityActivities.length) continue
        const pair=mummySequence(actor,item,activities,actionIndex.exact,true)
        if (pair) {
            actions.push(cloneLinkedAction(pair.fist,item,activities[0],"legendary"))
            const look=cloneLinkedAction(pair.gaze,item,activities[0],"legendary")
            look.id+="-glare"
            look.name=pair.gaze.name
            actions.push(look)
            continue
        }
        const rawText = getItemDescription(item)
        if (!rawText) continue
        let links
        for (const activity of utilityActivities) {
            const slot = activity?.activation?.type ?? item?.system?.activation?.type ?? "action"
            if (!["legendary", "mythic", "reaction", "lair", "bonus"].includes(slot)) continue
            const linked = (links ??= parseItemLinks(rawText,itemIndex))
                .map(link => resolveLinkedAction(link, actionIndex, itemIndex))
                .find(action => action && hasDamagePayload(action))
            if (!linked) continue
            const copy=cloneLinkedAction(linked, item, activity, slot)
            if (linked.srd?.swallowBite && chompSource(monsterOrigin(actor),item,activity))
                copy.srd={...copy.srd,chomp:true}
            actions.push(copy)
        }
    }
    return actions
}

function buildLinkedMultiattackPlan(rawText, actionIndex, itemIndex, standardActions) {
    const links = parseItemLinks(rawText,itemIndex)
    if (!links.length && !standardActions) return null

    const components = []
    const replacementEntries = []
    let missingSource=false

    for (const link of links) {
        const action = resolveLinkedAction(link, actionIndex, itemIndex)
        if (!action && itemIndex.exact.has(link.key)) missingSource=true
        if (!action || !hasDamagePayload(action)) continue
        const entry = {
            link,
            action,
            count: inferLinkedCount(rawText, link)
        }

        if (isReplacementLink(rawText, link)) replacementEntries.push(entry)
        else components.push(entry)
    }

    if (missingSource && !components.length) return []
    if (standardActions && !replacementEntries.length) {
        const attacks=standardActions.filter(a=>a.type==="attack" && a.actionSlot==="action")
        const groups=separateSequences(rawText,components,attacks)
        if (groups) return groups.map(entries=>({
            attacks:flattenLinkedEntries(entries),
            components:entries.flatMap(entry=>repeatActionComponent(entry.action,entry.count))
        }))
    }
    const attacks = flattenLinkedEntries(components)
    if (attacks.length <= 1) return missingSource ? [] : null

    const alternatives = replacementEntries
        .map(entry => buildReplacementPlan(rawText, entry, components))
        .filter(Boolean)

    return {
        attacks,
        components: components.flatMap(entry => repeatActionComponent(entry.action, entry.count)),
        alternatives
    }
}

function buildTextMultiattackPlan(multiattack, actions) {
    const attackActions = actions.filter(action => action.type === "attack" && action.actionSlot === "action")
    if (!attackActions.length) return null

    const text = normalizeText(`${multiattack.name} ${stripHtml(getItemDescription(multiattack))}`)
    const attacks = [],components = []
    for (const action of attackActions) {
        const count = inferMultiattackCountForAction(text, action)
        if (count <= 0) continue
        attacks.push(...repeatAttackParts(action.attacks, count))
        components.push(...repeatActionComponent(action,count))
    }

    if (!attacks.length && /multiattack|мультиатака|совершает|makes/i.test(text)) {
        const best = pickBestAction(attackActions)
        if (best) {
            attacks.push(...repeatAttackParts(best.attacks,2))
            components.push(...repeatActionComponent(best,2))
        }
    }

    return attacks.length > 1
        ? { attacks, components, alternatives: [] }
        : null
}

function embeddedKey(key,itemIndex) {
    const split=key.lastIndexOf(".Item.")
    if (split>0) {
        const owner=key.slice(0,split),{actor}=itemIndex
        if (owner===itemIndex.owner || owner===actor.uuid || owner===actor._stats?.compendiumSource)
            return key.slice(split+6)
    }
    return key
}

function parseItemLinks(rawText,itemIndex) {
    const text = String(rawText ?? "")
    const links = []
    const itemRegex = /\[\[\/item\s+([^\]\s]+)(?:[^\]]*)\]\](?:\{([^}]+)\})?/gi
    let match = itemRegex.exec(text)
    while (match) {
        links.push({
            key: embeddedKey(String(match[1] ?? "").trim().replace(/^\./, ""),itemIndex),
            label: String(match[2] ?? "").trim(),
            index: match.index,
            end: match.index + match[0].length
        })
        match = itemRegex.exec(text)
    }

    const uuidRegex = /@UUID\[[^\]]*Item\.([^\]]+)\](?:\{([^}]+)\})?/gi
    match = uuidRegex.exec(text)
    while (match) {
        links.push({
            key: String(match[1] ?? "").trim().replace(/^\./, ""),
            label: String(match[2] ?? "").trim(),
            index: match.index,
            end: match.index + match[0].length
        })
        match = uuidRegex.exec(text)
    }

    return links.sort((left, right) => left.index - right.index)
}

function resolveLinkedAction(link, actionIndex, itemIndex) {
    // A localized title may be shared by several attacks. An embedded ID
    // narrows the choice to one source even if that source is disabled.
    const item=itemIndex.exact.get(link.key)
    const direct=actionIndex.exact.get(link.key)
    const byItem=i=>i && (actionIndex.exact.get(i.id) ?? actionIndex.exact.get(i._id) ?? actionIndex.exact.get(i.uuid))
    let candidates=direct ?? byItem(item)
    if (!item && !direct) {
        const label=normalizeText(link.label)
        const named=itemIndex.aliases.get(link.key) ?? itemIndex.aliases.get(label)
        candidates=[
            ...(actionIndex.aliases.get(link.key) ?? []),
            ...(byItem(named) ?? []),
            ...(named && actionIndex.aliases.get(normalizeText(named.name)) || []),
            ...(actionIndex.aliases.get(label) ?? [])
        ]
    }
    if (!candidates?.length) return null
    return pickBestAction(candidates.filter(action => action.actionSlot === "action" || !action.actionSlot)) ?? pickBestAction(candidates)
}

function inferLinkedCount(rawText, link) {
    const fragment = rawText.slice(Math.max(0,link.index-110),link.index)
    const before = normalizeText(fragment.slice(fragment.search(/[.!?;][^.!?;]*$/)+1))
    const count = findLastCountWord(before)
    return count || 1
}

function isReplacementLink(rawText, link) {
    const window = normalizeText(getSentenceWindow(rawText, link))
    return /instead of|вместо/.test(window)
}

function getSentenceWindow(rawText, link) {
    const text = String(rawText ?? "")
    const before = text.slice(0, link.index)
    const after = text.slice(link.end)
    const start = Math.max(before.lastIndexOf("."), before.lastIndexOf(";"), before.lastIndexOf("!"), before.lastIndexOf("?")) + 1
    const endings = [after.indexOf("."), after.indexOf(";"), after.indexOf("!"), after.indexOf("?")]
        .filter(index => index >= 0)
    const end = link.end + (endings.length ? Math.min(...endings) : after.length)
    return text.slice(start, end)
}

function buildReplacementPlan(rawText, replacement, baseEntries) {
    const after = normalizeText(rawText.slice(replacement.link.end, Math.min(rawText.length, replacement.link.end + 140)))
    let replacedIndex = -1
    for (let index = 0; index < baseEntries.length; index += 1) {
        const entry = baseEntries[index]
        const names = [
            ...buildAttackAliases(entry.action.sourceName || entry.action.name),
            ...buildAttackAliases(entry.action.name),
            ...buildAttackAliases(entry.link?.label),
            ...buildAttackAliases(entry.link?.key)
        ]
        if (names.some(name => after.includes(name))) {
            replacedIndex = index
            break
        }
    }

    if (replacedIndex < 0) return null

    const entries = baseEntries.map(entry => ({ ...entry }))
    entries[replacedIndex] = {
        ...replacement,
        count: Math.max(1, Math.min(replacement.count, baseEntries[replacedIndex].count))
    }

    return {
        attacks: flattenLinkedEntries(entries),
        components: entries.flatMap(entry => repeatActionComponent(entry.action, entry.count))
    }
}

function flattenLinkedEntries(entries) {
    return entries.flatMap(entry => repeatAttackParts(entry.action.attacks, entry.count))
}

function repeatActionComponent(action, count) {
    return Array.from({ length: Math.max(1, count) }, (_entry, index) => new CombatActionModel({
        ...action,
        id: `${action.id}-component-${index + 1}`,
        componentActionId: action.id,
        alternatives: []
    }))
}

function attacksToComponents(attacks) {
    return attacks.map((attack, index) => new CombatActionModel({
        id: `${attack.sourceId || "attack"}-component-${index + 1}`,
        name: attack.name ?? "Атака",
        type: "attack",
        actionSlot: "action",
        attackBonus: attack.attackBonus,
        damageFormula: attack.damageFormula,
        damageType: attack.damageType,
        damageParts: attack.damageParts,
        attacks: [attack],
        img: attack.img ?? attack.sourceImg ?? "",
        sourceImg: attack.sourceImg ?? attack.img ?? "",
        sourceId: attack.sourceId ?? "",
        sourceUuid: attack.sourceUuid ?? "",
        sourceName: attack.sourceName ?? attack.name ?? "",
        tags: [...new Set([...(attack.tags ?? []), "component"])]
    }))
}

function cloneLinkedAction(linked, item, activity, slot) {
    return new CombatActionModel({
        ...linked,
        id: `${item.uuid || item.id || linked.id}-linked-${activity?._id || activity?.id || slot}`,
        name: item.name ?? linked.name,
        actionSlot: slot,
        legendaryCost: getActivationCost(activity?.activation ?? item?.system?.activation),
        sourceId: item.id ?? item._id ?? "",
        sourceUuid: item.uuid ?? "",
        sourceName: item.name ?? linked.sourceName ?? linked.name,
        attacks: linked.attacks.map(attack => ({
            ...attack,
            damageParts: Array.isArray(attack.damageParts) ? attack.damageParts.map(part => ({ ...part })) : [],
            img: attack.img ?? linked.img ?? "",
            sourceImg: attack.sourceImg ?? linked.sourceImg ?? attack.img ?? linked.img ?? "",
            sourceId: linked.sourceId || attack.sourceId,
            sourceUuid: linked.sourceUuid || attack.sourceUuid,
            sourceName: linked.sourceName || attack.sourceName,
            tags: Array.isArray(attack.tags) ? [...attack.tags] : []
        })),
        alternatives: [],
        tags: [...new Set([...(linked.tags ?? []), "linkedAction", `${slot}Action`])]
    })
}

function mergeActions(primary, secondary) {
    const seen = new Set()
    const merged = []
    for (const action of [...primary, ...secondary]) {
        const key = action.id
        if (seen.has(key)) continue
        seen.add(key)
        merged.push(action)
    }
    return merged
}

function pickBestAction(actions) {
    return [...actions].filter(Boolean).sort((left, right) => right.averageDamage - left.averageDamage)[0] ?? null
}

function hasDamagePayload(action) {
    return !!action && (action.type === "attack" || action.type === "save" || action.type === "damage") && (action.damageFormula || action.attacks?.length)
}

function getItemDescription(item) {
    return `${item?.system?.description?.value ?? ""} ${item?.system?.description?.chat ?? ""}`
}

function findMultiattackItem(actor) {
    return findMultiattackItems(actor)[0] ?? null
}

function findMultiattackItems(actor) {
    return collectionContents(actor?.items).filter(isMultiattackItem)
}

function isMultiattackItem(item) {
    if (item?.system?.identifier==="multiattack" && item.system.source?.rules==="2014") return true
    const name = normalizeText(item?.name)
    if (name.includes("multiattack") || name.includes("мультиатака")) return true
    const description = normalizeText(stripHtml(item?.system?.description?.value ?? ""))
    return description.includes("multiattack") || description.includes("мультиатака")
}

function inferMultiattackCountForAction(text, action) {
    let best = 0
    for (const alias of buildAttackAliases(action.name)) {
        const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        const matcher = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu")
        let match = matcher.exec(text)
        while (match) {
            const before = text.slice(Math.max(0, match.index - 90), match.index)
            best = Math.max(best, findLastCountWord(before))
            match = matcher.exec(text)
        }
    }
    return best
}

function buildAttackAliases(name) {
    const text = normalizeText(name)
    const ignored = new Set(["attack", "attacks", "атака", "атаки", "действие", "action", "midi"])
    const words = text.split(/\s+/).filter(word => word.length >= 3 && !ignored.has(word))
    const aliases = new Set(words)

    const aliasRules = [
        [["bite", "укус", "челюст"], ["bite", "bites", "укус", "укусом", "челюст", "челюстями"]],
        [["claw", "ког"], ["claw", "claws", "коготь", "когти", "когтями", "когот"]],
        [["tail", "хвост"], ["tail", "tails", "хвост", "хвостом"]],
        [["horn", "рог"], ["horn", "horns", "рог", "рога", "рогами"]],
        [["wing", "крыл"], ["wing", "wings", "крыло", "крыльями", "крыл"]],
        [["tentacle", "щуп"], ["tentacle", "tentacles", "щупальце", "щупальцами", "щуп"]],
        [["sword", "меч"], ["sword", "swords", "меч", "мечом"]],
        [["axe", "топор"], ["axe", "axes", "топор", "топором"]],
        [["spear", "коп"], ["spear", "spears", "копье", "копьем", "копь"]]
    ]

    for (const [needles, values] of aliasRules) {
        if (needles.some(needle => text.includes(needle))) values.forEach(value => aliases.add(normalizeText(value)))
    }

    return [...aliases].filter(Boolean).filter(alias => !ignored.has(alias))
}

function isSourceCenteredRadiusActionName(name, actionType = "") {
    if (actionType !== "save") return false
    const text = normalizeText(name)
    return text.includes("wing attack")
        || text.includes("атака крыл")
        || (text.includes("крыл") && text.includes("атака"))
}

function findLastCountWord(text) {
    const counts = {
        "1": 1, "one": 1, "один": 1, "одна": 1, "одно": 1, "одну": 1,
        "2": 2, "two": 2, "два": 2, "две": 2,
        "3": 3, "three": 3, "три": 3,
        "4": 4, "four": 4, "четыре": 4,
        "5": 5, "five": 5, "пять": 5,
        "6": 6, "six": 6, "шесть": 6
    }
    const matches = [...normalizeText(text).matchAll(/(?<![\p{L}\p{N}])(1|2|3|4|5|6|one|two|three|four|five|six|один|одна|одно|одну|два|две|три|четыре|пять|шесть)(?![\p{L}\p{N}])/gu)]
    const last = matches.at(-1)?.[1]
    return counts[last] ?? 0
}

function repeatAttackParts(attacks, count) {
    const rows = attacks?.length ? attacks : []
    return Array.from({ length: count }, (_entry, index) => {
        const attack = rows[index % rows.length] ?? rows[0]
        return {
            name: attack?.name ?? "Атака",
            attackBonus: readNumber(attack?.attackBonus, 3),
            damageFormula: cleanFormula(attack?.damageFormula || "1d6"),
            damageType: cleanFormula(attack?.damageType || ""),
            damageParts: Array.isArray(attack?.damageParts) ? attack.damageParts.map(part => ({ ...part })) : [],
            img: attack?.img ?? "",
            sourceImg: attack?.sourceImg ?? attack?.img ?? "",
            sourceId: attack?.sourceId ?? "",
            sourceUuid: attack?.sourceUuid ?? "",
            sourceName: attack?.sourceName ?? attack?.name ?? "",
            tags: Array.isArray(attack?.tags) ? [...attack.tags] : []
        }
    })
}

function flattenAttackDamageParts(attacks = []) {
    return attacks.flatMap(attack => {
        if (Array.isArray(attack?.damageParts) && attack.damageParts.length) {
            return attack.damageParts.map(part => ({
                formula: cleanFormula(part?.formula),
                type: cleanFormula(part?.type ?? "")
            }))
        }

        return [{
            formula: cleanFormula(attack?.damageFormula || ""),
            type: cleanFormula(attack?.damageType || "")
        }]
    }).filter(part => part.formula)
}

function damageTypeLabel(parts = []) {
    return [...new Set(parts.map(part => cleanFormula(part?.type)).filter(Boolean))].join(", ")
}

function joinFormulaParts(parts) {
    return parts.map(part => cleanFormula(part)).filter(Boolean).join(" + ")
}

function parseSignedNumber(value) {
    const text = cleanFormula(value).replace(/\s+/g, "")
    if (!text) return NaN
    const match = /^[+−-]?(\d+)/.exec(text)
    return match ? Number(text.replace("−", "-")) : NaN
}

function normalizeText(value) {
    return stripHtml(value)
        .toLowerCase()
        .replace(/ё/g, "е")
        .replace(/[^\p{L}\p{N}/ -]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
}

function stripHtml(value) {
    return String(value ?? "").replace(/<[^>]*>/g, " ")
}

function evaluateNumericExpression(value) {
    const expression = cleanFormula(value).replace(/−/g, "-")
    if (!/^[\d+\-*/().\s]+$/.test(expression)) return NaN
    if (!/[+\-*/]/.test(expression)) return NaN

    try {
        const result = Function(`"use strict"; return (${expression})`)()
        return Number.isFinite(result) ? result : NaN
    } catch (_error) {
        return NaN
    }
}

function bestAbilityKey(context) {
    return Object.entries(context.abilityMods ?? {})
        .sort((left, right) => readNumber(right[1], 0) - readNumber(left[1], 0))[0]?.[0] ?? "str"
}

function bestAbilityMod(context) {
    return Math.max(0, ...Object.values(context.abilityMods ?? {}).map(value => Number(value) || 0))
}

function bestSpellcastingMod(context) {
    return Math.max(0, ...["int", "wis", "cha"].map(key => Number(context.abilityMods?.[key]) || 0))
}

function normalizeFormulaValue(value) {
    if (value === null || value === undefined) return null
    if (typeof value === "number" || typeof value === "string") return value
    if (typeof value === "object") {
        if (typeof value.formula === "string") return value.formula
        if (typeof value.value === "number" || typeof value.value === "string") return value.value
        if (typeof value.total === "number" || typeof value.total === "string") return value.total
    }
    return null
}

function getPropertyValue(data, path) {
    if (!data || !path) return undefined

    const getProperty = globalThis.foundry?.utils?.getProperty
    if (typeof getProperty === "function") {
        const value = getProperty(data, path)
        if (value !== undefined) return value
    }

    return path.split(".").reduce((value, key) => value?.[key], data)
}

function buildFallbackAction(context) {
    return new CombatActionModel({
        id: "fallback-basic-attack",
        name: "Базовая атака",
        type: "attack",
        attackBonus: estimateAttackBonus(context),
        damageFormula: estimateDamageFormula(context),
        damageType: "bludgeoning",
        atWill: true
    })
}

function estimateHP({ team, cr, level }) {
    if (team === "party") return Math.max(8, 8 + Math.max(1, level) * 6)
    const value = crToNumber(cr)
    return Math.max(7, Math.round(12 + value * 18))
}

function estimateAC({ team, cr, level }) {
    if (team === "party") return Math.min(20, 12 + Math.floor(Math.max(1, level) / 4))
    return Math.min(24, 12 + Math.floor(crToNumber(cr) / 3))
}

function estimateAttackBonus({ team, cr, level, abilityMods = {}, proficiencyBonus = 2 }) {
    if (team === "party") return Math.max(3, proficiencyBonus + Math.max(abilityMods.str ?? 0, abilityMods.dex ?? 0, 2))
    return Math.max(3, 3 + Math.floor(crToNumber(cr) / 2))
}

function estimateDamageFormula({ team, cr, level }) {
    if (team === "party") return `${Math.max(1, Math.ceil(Math.max(1, level) / 5))}d8 + 3`
    const value = crToNumber(cr)
    if (value < 1) return "1d6 + 1"
    return `${Math.max(1, Math.ceil(value / 2))}d8 + ${Math.max(2, Math.ceil(value * 2))}`
}

function getTokenGridData(document = {}) {
    const gridSize = readNumber(
        document?.parent?.grid?.size
            ?? document?.scene?.grid?.size
            ?? globalThis.canvas?.grid?.size,
        0
    )
    if (gridSize > 0) return { size: gridSize, warning: "" }
    return {
        size: 0,
        warning: "у токена не найдена сетка сцены, позиция импортирована как raw XY. Включите сетку для точной дистанции"
    }
}

function getTokenGridPosition(document = {}, grid = getTokenGridData(document)) {
    const x = readNumber(document?.x, 50)
    const y = readNumber(document?.y, 50)
    if (grid.size > 0) return { x: x / grid.size, y: y / grid.size }
    return { x, y }
}

function getTokenImage(token = {}, document = {}) {
    return document?.texture?.src
        ?? token?.texture?.src
        ?? document?.img
        ?? token?.img
        ?? ""
}

function getTokenSize(document = {}, actor = null) {
    const width = readNumber(document?.width, 0)
    const height = readNumber(document?.height, 0)
    if (width > 0 || height > 0) {
        const fallback = getActorSize(actor)
        return {
            width: width || fallback.width,
            height: height || fallback.height
        }
    }
    return getActorSize(actor)
}

function getActorSize(actor) {
    const raw = normalizeText(actor?.system?.traits?.size ?? actor?.system?.details?.size ?? "")
    const size = {
        tiny: .5,
        tiny1: .5,
        sm: 1,
        small: 1,
        med: 1,
        medium: 1,
        lg: 2,
        large: 2,
        big: 2,
        huge: 3,
        grg: 4,
        gargantuan: 4,
        "\u043a\u0440\u043e\u0448\u0435\u0447\u043d\u044b\u0439": .5,
        "\u043c\u0430\u043b\u0435\u043d\u044c\u043a\u0438\u0439": 1,
        "\u0441\u0440\u0435\u0434\u043d\u0438\u0439": 1,
        "\u0431\u043e\u043b\u044c\u0448\u043e\u0439": 2,
        "\u043e\u0433\u0440\u043e\u043c\u043d\u044b\u0439": 3,
        "\u0433\u0440\u043e\u043c\u0430\u0434\u043d\u044b\u0439": 4
    }[raw] ?? 1
    const proto = actor?.type==="npc" ? actor.prototypeToken : null
    const width = readNumber(proto?.width, 0)
    const height = readNumber(proto?.height, 0)
    return {width:width>0 ? width : size,height:height>0 ? height : size}
}

function actorMovement(actor,movement,exhaustion) {
    if (!movement?.speeds || !actor.hasConditionEffect) return movement
    const half=exhaustion>=2 && actor.hasConditionEffect("halfMovement")
    const stopped=actor.hasConditionEffect("noMovement")
    const crawl=actor.hasConditionEffect("crawl") && !actor.statuses?.has?.("exceedingCarryingCapacity")
    if (!stopped && !crawl && !half) return movement

    // dnd5e prepares immobilized speeds as zero. Restore only the suppressed
    // modes. The simulator applies temporary conditions separately each turn.
    const base=(actor.system?._source ?? actor._source?.system)?.attributes?.movement?.speeds
    const overrides=actor.overrides?.system?.attributes?.movement?.speeds
    const speeds={}
    for (const [key,value] of Object.entries(movement.speeds)) {
        const prepared=readNumber(value)
        if (prepared || !(stopped || crawl && key!=="walk")) {
            speeds[key]=prepared*(half ? 2 : 1)
            continue
        }
        const raw=overrides?.[key] ?? (base?.[key] || movement.fromSpecies?.[key])
        const speed=readFormulaNumber(raw,actor,{})
        if (!(speed>0)) { speeds[key]=0; continue }
        const bonus=readFormulaNumber(movement.bonus,actor,{})
        const multiplier=readFormulaNumber(movement.multiplier,actor,{},1)
        speeds[key]=Math.max(0,(speed+bonus)*multiplier)
    }
    return {units:movement.units,speeds}
}

function getActorMaxHP(actor, context) {
    return clampInteger(
        actor?.system?.attributes?.hp?.effectiveMax ?? actor?.system?.attributes?.hp?.max ?? actor?.system?.attributes?.hp?.value,
        1,
        9999,
        estimateHP(context)
    )
}

function getActorAC(actor, context) {
    const ac = actor?.system?.attributes?.ac
    const prepared = statValue(ac?.value, statValue(ac?.flat))
    if (prepared != null) return clampInteger(prepared+abilityArmor(context.items,ac.calc,context.abilityMods,context.gear), 1, 60, estimateAC(context))
    const dex = actor?.system?.abilities?.dex
    if ((ac?.calc === "default" || ac?.calc==="unarmoredMonk" || ac?.calc==="unarmoredBarb" ||
        actor?.type === "npc" && !ac?.calc)
        && statValue(dex?.mod,statValue(dex?.value)) != null) {
        return clampInteger(equipmentAC(context.items,context.abilityMods.dex,ac?.calc,context.abilityMods), 1, 60, estimateAC(context))
    }
    return estimateAC(context)
}

function getActorLevel(actor) {
    const direct = readNumber(actor?.system?.details?.level, 0)
    if (direct > 0) return clampInteger(direct, 1, 20, 1)

    const classLevels = collectionContents(actor?.items)
        .filter(item => item?.type === "class")
        .reduce((total, item) => total + readNumber(item?.system?.levels ?? item?.system?.level, 0), 0)

    return clampInteger(classLevels || 1, 1, 20, 1)
}

function getProficiencyBonus(actor, level, cr) {
    const prof = readNumber(actor?.system?.attributes?.prof, 0)
    if (prof) return prof
    if (actor?.type === "npc") return Math.max(2, 1 + Math.ceil(crToNumber(cr) / 4))
    return Math.max(2, Math.ceil(level / 4) + 1)
}

function getActorSaveDC(actor, context) {
    const dc=readNumber(actor?.system?.attributes?.spelldc,NaN)
    if (Number.isFinite(dc)) return dc+(dc && context.gear?.[getSpellcastingAbility(actor,context)]?.delta || 0)
    return 8 + context.proficiencyBonus + Math.max(context.abilityMods.int ?? 0, context.abilityMods.wis ?? 0, context.abilityMods.cha ?? 0)
}

function getResources(actor) {
    const resources = actor?.system?.resources ?? {}
    return Object.entries(resources)
        .filter(([_key, value]) => readNumber(value?.max, 0) > 0)
        .map(([key, value]) => ({ id: key, value: readNumber(value.value, 0), max: readNumber(value.max, 0) }))
}

function getSpellSlots(actor) {
    const slots = {}
    for (const [key, value] of Object.entries(actor?.system?.spells ?? {})) {
        const level = clampInteger(value?.level ?? String(key).replace(/^spell/i, ""), 1, 9, 0)
        if (!level) continue
        const max = clampInteger(value?.max, 0, 99, 0)
        const current = clampInteger(value?.value, 0, 99, max)
        if (max <= 0 && current <= 0) continue

        slots[level] ??= { value: 0, max: 0 }
        slots[level].value += current
        slots[level].max += Math.max(max, current)
        if (key==="pact") slots[level].pact={value:current,max:Math.max(max,current)}
    }
    return slots
}

function getTraitValues(actor, key) {
    const value = actor?.system?.traits?.[key]?.value
    if (Array.isArray(value)) return value.map(entry => String(entry).trim()).filter(Boolean)
    if (value instanceof Set) return [...value]
    return []
}

const CONDITION_IDS = new Set([
    "blinded", "charmed", "deafened", "exhaustion", "frightened", "grappled",
    "incapacitated", "invisible", "paralyzed", "petrified", "poisoned", "prone",
    "restrained", "stunned", "surprised", "unconscious"
])

function canonicalConditionId(value) {
    const id = cleanFormula(value).toLowerCase().replace(/^.*[.:]/, "").replace(/[\s_]+/g, "-")
    return CONDITION_IDS.has(id) ? id : ""
}

function conditionStatusRow(value) {
    const rawId = cleanFormula(value).toLowerCase().replace(/^.*[.:]/, "").replace(/[\s_]+/g, "-")
    if (!rawId) return null
    const id = canonicalConditionId(rawId)
    return { id: id || rawId, supported: Boolean(id) }
}

function conditionSourceIds(effect) {
    const origin = cleanFormula(effectUuid(effect))
    const token=origin.match(/(?:^|\.)Token\.([^.]+)/i)?.[1]
    const actor=origin.match(/(?:^|\.)Actor\.([^.]+)/i)?.[1]
    return {
        sourceKind:token ? "token" : actor ? "actor" : undefined,
        sourceCombatantId: token || actor || origin,
        sourceActionId: origin.match(/(?:^|\.)Item\.([^.]+)/i)?.[1] ?? cleanFormula(effect?.id ?? effect?._id)
    }
}

function getActorConditions(actor,items,activeEffects) {
    const conditions=[]
    const own=collectionContents(actor?.effects)
    function collect(effect,transferred) {
        if (!applicable(effect)) return
        const source=conditionSourceIds(effect)
        const time=effectRounds(effect)
        if (time.durationRounds && !time.remainingRounds) return
        const origin=transferred ?? effectOrigin(actor,items,source,effect)
        const kind=effectKind(origin)
        const flags=magicFlags(effect,origin)
        // Equipment contributes its prepared numbers in importDefenses. The
        // transferable status still needs its own duration and provenance.
        if (!transferred) {
            const mods=projectChanges(collectionContents(effect.system?.changes ?? effect.changes),!flags)
            if (mods) {
                if (Number.isFinite(actor.system?.attributes?.ac?.override)) delete mods.acBonus
                if (kind==="haste") Object.assign(mods,{dexSaveAdvantage:true,hastedWeaponAttack:true,skipTurnOnEnd:true})
                activeEffects.push({kind,sourceId:effect.id ?? effect._id,
                    casterId:source.sourceCombatantId,label:effect.name,...time,...flags,...mods})
            }
        }
        const statuses=effect.statuses ?? [effect.statusId,effect.system?.statusId]
        for (const id of statuses) {
            const status=conditionStatusRow(id)
            if (status) conditions.push({
                id:status.id,
                ...(status.id==="exhaustion" && {level:effect.system?.level ?? effect.flags?.dnd5e?.exhaustionLevel}),
                ...flags,
                ...source,
                ...time,
                supported:status.supported
            })
        }
    }
    for (const effect of own) collect(effect)
    const applied=actor?.allApplicableEffects?.() ?? actor?.appliedEffects
    if (applied) {
        const personal=new Set(own)
        for (const effect of collectionContents(applied)) {
            if (!personal.has(effect)) collect(effect,effect.parent ?? true)
        }
    } else {
        for (const item of items) if (transferable(item)) {
            for (const effect of collectionContents(item.effects)) if (effect.transfer) collect(effect,item)
        }
    }
    for (const id of actor?.statuses ?? []) {
        const row=conditionStatusRow(id)
        if(row && !conditions.some(c=>c.id===row.id)) conditions.push(row)
    }
    const exhaustion=clampInteger(actor?.system?.attributes?.exhaustion,0,6,0)
    if (exhaustion>0) {
        const existing=conditions.find(c=>c.id==="exhaustion")
        if (existing) existing.level=exhaustion
        else conditions.push({id:"exhaustion",level:exhaustion})
    }
    return conditions
}

// dnd5e 6 links an activity to an embedded ActiveEffect by ID. Only a
// matching link may supply the status or its magic flag.
function activityStatus(activity,item) {
    const data=activity?.effects
    const explicit=conditionStatusRow(activity?.condition ?? activity?.conditionId ?? data?.condition ?? data?.conditionId)
    let fallback
    const links=collectionContents(data)
    for (const link of links) {
        const id=link?._id ?? link?.id
        const e=id && (item?.effects?.get?.(id) ?? collectionContents(item?.effects).find(row=>(row._id ?? row.id)===id))
        if (e?.disabled || e?.isSuppressed || link?.disabled) continue
        const direct=conditionStatusRow(link?.condition ?? link?.conditionId ?? link?.statusId)
        if (direct && (!explicit || direct.id===explicit.id)) return [direct,e || link,link]
        if (!e) continue
        const statuses=collectionContents(e.statuses)
        if (explicit && statuses.some(k=>conditionStatusRow(k)?.id===explicit.id)) return [explicit,e,link]
        // Several links can be different stages of one save (e.g. Gorgon).
        // Neither those nor special sub-actions imply a standalone status.
        if (!explicit && links.length===1 && statuses.length===1 && getActivityType(activity)==="save" &&
            (activity.activation?.type ?? item?.system?.activation?.type)!=="special") {
            const status=conditionStatusRow(statuses[0])
            if (status?.supported) fallback??=[status,e,link]
        }
    }
    if (explicit) return [explicit,data]
    return fallback ?? [conditionStatusRow(item?.system?.condition ?? item?.system?.conditionId),activity]
}

function getActivityConditionPayload(activity, item) {
    const [status,source,link]=activityStatus(activity,item)
    if (!status) return null
    const duration=[activity?.duration,item?.system?.duration,source?.duration].find(d=>
        d && (d.value!=null && d.value!=="" || d.rounds!=null || d.seconds!=null))
    const rawDuration=duration?.value ?? duration?.rounds ?? duration?.seconds
    const durationIsValid = rawDuration == null || rawDuration === "" || (Number.isFinite(Number(rawDuration)) && Number(rawDuration) >= 0)
    const durationRounds=clampInteger(effectRounds({duration}).durationRounds,0,100,0)
    const ability = cleanFormula(activity?.save?.ability ?? activity?.save?.abilityId)
    const dc = readNumber(activity?.save?.dc?.value ?? activity?.save?.dc, 0)
    return {
        id: status.id,
        ...magicFlags(source,item),
        ...(link?.onSave===true && {onSave:true}),
        durationRounds,
        endSave: activity?.effects?.saveAtEnd === true && ability && dc > 0 ? { ability, dc } : null,
        supported: status.supported && durationIsValid && (activity?.effects?.saveAtEnd !== true || Boolean(ability && dc > 0))
    }
}

async function resolveActor(uuid) {
    if (!uuid) return null
    const fromUuidFn = globalThis.fromUuid ?? globalThis.foundry?.utils?.fromUuid
    if (!fromUuidFn) return null

    try {
        const document = await fromUuidFn(uuid)
        if (document?.documentName === "Actor" || document?.constructor?.documentName === "Actor") return document
        return document?.actor ?? null
    } catch (_error) {
        return null
    }
}

function inferTeam(actor) {
    return actor?.type === "npc" ? "enemy" : "party"
}

function readNumber(value, fallback = 0) {
    const raw = value && typeof value === "object" ? value.value ?? value.max ?? value : value
    const numeric = Number(raw)
    return Number.isFinite(numeric) ? numeric : fallback
}

function crToNumber(cr) {
    const text = normalizeCr(cr, "0")
    if (text.includes("/")) {
        const [left, right] = text.split("/").map(Number)
        return right ? left / right : 0
    }
    return Number(text) || 0
}

function collectionContents(collection) {
    if (!collection) return []
    if (Array.isArray(collection)) return collection
    if (Array.isArray(collection.contents)) return collection.contents
    if (typeof collection.values === "function") return Array.from(collection.values())
    if (typeof collection[Symbol.iterator] === "function") return Array.from(collection)
    if (typeof collection === "object") return Object.values(collection)
    return []
}

export { FoundryActorAdapter }
