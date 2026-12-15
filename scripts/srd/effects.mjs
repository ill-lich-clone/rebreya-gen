import {rideArea} from "../origins/mount.mjs"
import {readHitDice} from "../origins/hit-dice.mjs"
import {grantedSpell} from "../origins/additional-spells.mjs"
import {demonType} from "../combat/pulse-origin.mjs"
import {handSource,validHandSource} from "./hand-source.mjs"
import {projectileKind} from "../combat/monster-ammunition.mjs"
import {racialFeature} from "./racial-traits.mjs"
import {readMonsterTrait,prepareMonster} from "./monster-traits.mjs"
import { addMetamagic } from "./metamagic.mjs"
import { describeSrdItem, srdRule } from "./rules.mjs"
import { srdSources } from "./sources.mjs"
import { components, npcSpellCosts, spellMethod, slotFree } from "./components.mjs"
import { innateComponents, fixedElement, monsterSpecies, monsterOrigin } from "../combat/monster-origin.mjs"
import { runSrdAction } from "./actions.mjs"
import { srdEvent } from "./events.mjs"
import { knownDestination } from "./planes.mjs"
import { level, mod } from "./core.mjs"
import { applyEquipment, deviceSources } from "./equipment.mjs"
export { srdTargets, srdActionScore, priceTwinnedSpell } from "./targets.mjs"
export { srdEvent }
export { dismissSummon } from "./forms.mjs"
export { srdSources, describeSrdItem }
export { srdAllowed, srdCanTarget } from "./core.mjs"

const invocations = {
    "minions-of-chaos": "conjure-elemental", "sign-of-ill-omen": "bestow-curse", "thief-of-five-fates": "bane",
    "bewitching-whispers": "compulsion", "chains-of-carceri": "hold-monster", "dreadful-word": "confusion",
    "mire-the-mind": "slow", "sculptor-of-flesh": "polymorph",
    "ascendant-step": "levitate", "otherworldly-leap": "jump", "misty-visions": "silent-image",
    "master-of-myriad-forms": "alter-self"
}
const atWillInvocations = new Set(["chains-of-carceri", "ascendant-step", "otherworldly-leap", "misty-visions", "master-of-myriad-forms"])
const minuteCast = new Set(["mending", "conjure-celestial", "conjure-elemental", "conjure-minor-elementals", "conjure-fey", "foresight", "regenerate", "animate-dead", "magic-jar"])

function entries(items) {
    if (Array.isArray(items)) return items
    return items?.contents ?? (items?.values ? [...items.values()] : Object.values(items || {}))
}

function prepared(item, actor) {
    if (item.type !== "spell" || actor.type === "npc" || Number(item.system?.level) === 0) return true
    const sys = item.system
    if (sys.prepared != null) return Number(sys.prepared) > 0
    return sys.preparation?.prepared || ["always", "atwill", "innate", "pact"].includes(spellMethod(item))
}

function poolsFor(actor, known, grants, document, options) {
    const fighter = level(actor, "fighter")
    const cleric = actor.srd.classes.cleric
    const uses = {
        "action-surge": fighter >= 17 ? 2 : 1, "divine-sense": Math.max(1, 1 + mod(actor, "cha")),
        "second-wind": 1, "relentless-endurance":1, "lay-on-hands": 5 * level(actor, "paladin"),
        "wholeness-of-body": 1,
        "bardic-inspiration": Math.max(1, mod(actor, "cha")),
        "channel-divinity": cleric >= 18 ? 3 : cleric >= 6 ? 2 : 1,
        "wild-shape": 2, "holy-nimbus": 1, overchannel:1,
        "restoring-touch": Math.max(1, mod(actor, "cha")),
        "monks-focus": level(actor, "monk"),
        "font-of-magic": level(actor, "sorcerer"),
        "dark-ones-own-luck": 1, "hurl-through-hell": 1, "stroke-of-luck": 1,
        indomitable: fighter >= 17 ? 3 : fighter >= 13 ? 2 : 1
    }
    const pools = new Map()
    const poolKeys = actor.srd.poolKeys = {}
    actor.pools ??= {}
    for (const { key, item, source } of grants) {
        if (item.type==="spell") {
            const prices=npcSpellCosts(item,document,options.resolveCost)
            if (prices) {
                for (const price of prices) actor.pools[price.key] ??= price.remaining
                pools.set(item,prices)
                continue
            }
        }
        const raw = item.system?.uses || {}
        const limited = invocations[key] && !atWillInvocations.has(key)
        const maximum = Number(raw.max) || uses[key] || (limited ? 1 : 0)
        if (!maximum || key === "wild-shape" && known.has("archdruid")) continue
        const remaining = Math.max(0, Number(raw.value ?? (maximum - Number(raw.spent || 0))))
        const id = "uses:" + (item.id || item._id || key)
        if (source.type !== "spell") poolKeys[key] = id
        actor.pools[id] = remaining
        const price={ key: id, remaining, cost: 1, label: item.name || key }
        if (source.type==="spell") pools.set(item,[price])
        else pools.set(key,price)
    }
    return pools
}

function costsFor(key, pools, item) {
    if (item.type === "spell") return pools.get(item) ?? []
    const source = key.startsWith("channel-divinity-") ? "channel-divinity" :
        ["flurry-of-blows", "patient-defense", "superior-defense"].includes(key) ? "monks-focus" :
        key === "draconic-presence" ? "font-of-magic" : key
    if (source === key && !pools.has(source)) return []
    const cost = key === "superior-defense" ? 4 : key === "draconic-presence" ? 5 : 1
    return [{ ...(pools.get(source) ?? { key: "uses:" + source, label: source, remaining: 0, error: "Нет ресурса " + source }), cost }]
}

// The factory adds a forward Activity to the specific Item selected for
// Spell Mastery or Signature Spells. Keep both cast options attached to it.
function freeForward(item) {
    if (item.type!=="spell") return null
    const activities=entries(item.system?.activities)
    return activities.find(a=>a.type==="forward" && a.consumption?.spellSlot===false &&
        (!a.activity?.id || activities.some(base=>(base.id ?? base._id)===a.activity.id && base.type!=="forward")) &&
        entries(a.consumption.targets).every(t=>t.type==="itemUses" && !t.target && Number(t.value)===1))
}

// These three legacy NPCs still embed an attack instead of the current
// summon activity. Keep other custom damage and consumption on the source.
const legacyCasters=new Set(["PVD5wRdyO7iCJPs1","tYfQIxCJT0WaaKmc","UFW8M3JHzHkxUEGM"])
function legacyProjection(actor,item,activities) {
    const s=item.system, a=activities[0]
    if (actor.system?.source?.rules!=="2014" || !legacyCasters.has(monsterOrigin(actor)) ||
        s?.source?.rules!=="2014" || s.level!==2 || s.activation?.type!=="bonus" || s.activation.value!==1 ||
        !(item._stats?.compendiumSource || item.flags?.core?.sourceId || item.sourceId) ||
        s.uses?.max || s.range?.units!=="ft" || Number(s.range.value)!==60 ||
        slotFree(item) || s.duration?.units!=="minute" || Number(s.duration.value)!==1 ||
        entries(s.properties).includes("concentration") ||
        activities.length!==1 || a.type!=="attack" || (a.id ?? a._id)!=="dnd5eactivity000" ||
        a.disabled || a.activation?.override || a.range?.override || a.duration?.override || a.target?.override ||
        a.uses?.max || entries(a.effects).length || a.consumption?.scaling?.allowed ||
        a.attack?.type?.classification!=="spell" ||
        a.attack.type.value!=="melee" || a.attack.flat || a.attack.bonus || a.attack.ability ||
        a.consumption?.spellSlot!==true || entries(a.consumption.targets).length ||
        a.damage?.critical?.bonus || a.attack.critical?.threshold) return false
    const parts=entries(a.damage?.parts), part=parts[0]
    const types=entries(part?.types)
    return parts.length===1 && types.length===1 && types[0]==="force" && !part.bonus &&
        !part.scaling?.formula && !part.scaling?.number && !part.scaling?.mode && part.custom?.enabled===true && part.custom.formula==="(floor(@item.level / 2))d8 + @mod"
}

// Keep explicitly authored formulas in the adapter's resolved Activity. SRD healing
// and fixed-damage sources below already use a custom formula in the original pack.
const fixedFormulas = new Set(["aid", "goodberry", "guardian-of-faith", "heal", "heroism", "mass-heal", "raise-dead", "revivify"])
function customFormula(source, item, actor) {
    if (source.type !== "spell" || fixedFormulas.has(source.key) || !srdRule(source.key)?.family) return ""
    const activities=entries(item.system?.activities)
    if (source.key==="spiritual-weapon" && legacyProjection(actor,item,activities)) return ""
    for (const activity of activities) {
        const parts = [...entries(activity.damage?.parts), activity.healing]
        for (const part of parts) if (part?.custom?.enabled && part.custom.formula) return part.custom.formula
    }
    return ""
}

// Only this import boundary reads Foundry system fields. All run state is local to the simulation.
export function applySrdFeatures(combatant, actor, options = {}) {
    const {CombatActionModel}=options
    const items = options.items ?? entries(actor?.items)
    const coverage = []
    const known = new Map()
    const classes = {}
    let closeRanged=false,monster,innateKit
    const grants = []
    const replace = new Set()
    const familiarOrigins = []
    let traps
    const {links:deviceLinks,origins} = options.devices ?? deviceSources(items)
    for (const item of items) {
        if(item.type==="spell" && spellMethod(item)==="ritual")continue
        const trap=item.flags?.["rebreya-gen"]?.trap??item.flags?.["rebreya-main"]?.trap
        if(trap==="constructed" || trap==="natural")(traps??=new Map()).set(item.id||item._id,trap)
        // Granted spells are represented by their owning Cast activity, even
        // when that item is currently unusable. Keep independently learnt spells.
        if (item.type === "spell" && deviceLinks.has(item.system?.sourceItem + "/" + item._stats?.compendiumSource)) {
            replace.add(item.id || item._id)
            continue
        }
        if (actor.type==="npc" && item.type==="feat") {
            monster=readMonsterTrait(monster,item,actor,options.monsterSave)
            innateKit??=innateComponents(actor,item)
        }
        if (item.type==="feat" && ["crossbow-expert","gunner"].includes(item.system?.identifier)) closeRanged=true
        if (item.type === "class") classes[item.system?.identifier] = Number(item.system?.levels) || 1
        const racial=racialFeature(item)
        if (racial) {
            known.set(racial,item)
            if (racial==="breath-weapon-green") {
                const id=item.id || item._id
                for (const action of combatant.actions)
                    if (id && action.sourceId===id && !action.tags.includes("inhaled")) action.tags.push("inhaled")
            }
            // The pack models this trigger as self-healing. It only applies at a drop to zero.
            if (racial==="relentless-endurance") grants.push({key:racial,item,source:{key:racial,type:"feat"}})
            const resistance=racial==="dwarven-resilience" ? "poison" : racial==="hellish-resistance" ? "fire" : null
            if (resistance && !combatant.resistances.includes(resistance)) combatant.resistances.push(resistance)
            continue
        }
        let source = describeSrdItem(item) ?? grantedSpell(item)
        const element=actor.type==="npc" && item.type==="spell" && spellMethod(item)==="innate" &&
            fixedElement(actor,item,source)
        if (element && !source) source=describeSrdItem({type:"spell",_id:"1LkZvINag7KqBmDR"})
        if (!source) continue
        const available = Boolean(prepared(item, actor))
        if (["find-familiar", "pact-of-the-chain"].includes(source.key) && item.uuid) familiarOrigins.push(item.uuid)
        const row = { ...source, name: item.name || source.key, available }
        coverage.push(row)
        if (source.key==="arcane-hand" && !validHandSource(item,entries)) {
            row.status="gap"
            row.reason="Изменён профиль Длани Бигби"
            replace.add(item.id || item._id)
            continue
        }
        if (!available && !options.book?.reserve.has(item.id||item._id)) {
            replace.add(item.id || item._id)
            continue
        }
        const formula = customFormula(source, item, actor)
        if (formula) {
            row.status = "partial"
            row.reason = "Сохранена авторская формула " + formula + ". Проверьте дополнительные эффекты"
            grants.push({key:source.key,item,source:row,custom:true})
            continue
        }
        if (available) known.set(source.key, item)
        grants.push({ key: source.key, item, source: row, element })
    }
    if (actor.type==="npc" && combatant.actions.some(a=>a.srd?.key==="variable-illumination"))
        (monster??={}).light={bright:5,dim:10,variable:true}
    if (!traps && !monster && !closeRanged && !coverage.length && !known.size && !deviceLinks.size && actor.type !== "character" && !actor.system?.details?.type?.value && !actor.flags?.dnd5e?.summon?.origin &&
        !items.some(i=>i.type==="consumable" || i.type==="equipment") &&
        !["di", "dr", "dv"].some(k => entries(actor.system?.traits?.[k]?.bypasses).some(tag=>["mgc","sil","ada"].includes(tag))) &&
        !items.some(i => i.type === "weapon" && (actor.type==="npc" && projectileKind(i) ||
            entries(i.system?.properties).some(tag=>["mgc","sil","ada","thr","amm"].includes(tag)) || Number(i.system?.magicalBonus)))) return combatant
    const attributes = actor.system?.attributes ?? {}
    const languages=actor.system?.traits?.languages
    const ability = attributes.spellcasting || "int"
    const mod = combatant.abilityMods[ability] ?? 0
    combatant.srd = {
        coverage, classes, ability, mod, closeRanged, monster, features: Object.fromEntries([...known.keys()].map(k => [k, true])),
        languages: languages ? entries(languages.value).map(String) : null,
        identifier:actor.system?.identifier,
        ...((options.gear?.int?.value??actor.system?.abilities?.int?.value)!=null &&
            {intScore:options.gear?.int?.value??actor.system.abilities.int.value}),
        planarDestination:knownDestination(actor.flags?.["rebreya-gen"]?.planarDestination),
        homePlane:String(actor.flags?.["rebreya-gen"]?.homePlane || "").trim().toLowerCase(),
        otherLanguages: Boolean(languages?.custom),
        ...(options.gear && {itemScores:options.gear}),
        spellDC: Number(attributes.spelldc) ? Number(attributes.spelldc)+(options.gear?.[ability]?.delta || 0)
            : 8 + combatant.proficiencyBonus + mod,
        kind: actor.system?.details?.type?.value || (actor.type === "character" ? "humanoid" : ""),
        species: monsterSpecies(actor),
        ...(demonType(actor,monsterOrigin) && {demon:true}),
        elementalKind: actor.system?.details?.type?.value==="elemental" ?
            /^(air|earth|water|fire)-elemental$/.exec(actor.system.identifier)?.[1] : undefined,
        swim: combatant.movement?.swim || 0,
        intelligence: options.gear?.int?.value ?? (Number(actor.system?.abilities?.int?.value) || null),
        familiarOrigins,
        summonOrigin: actor.flags?.dnd5e?.summon?.origin || "",
        hover:actor.system?.attributes?.movement?.hover===true,
        material:String(actor.flags?.["rebreya-gen"]?.material ?? "").trim().toLowerCase(),
        shapechanger:/shapechanger|перев[её]ртыш/i.test(actor.system?.details?.type?.subtype ?? "") ||
            items.some(i=>i.type==="feat" && i.system?.identifier==="shapechanger"),
        evil:/(?:\bevil\b|^[nlc]e$|зл(?:ой|ая|ое|ые)|^[пнхз]з$)/i.test(String(actor.system?.details?.alignment ?? "").trim()),
        noBreath:items.some(i=>i.type==="feat" && i.system?.identifier==="unusual-nature"),
        aquatic:items.some(i=>i.type==="feat" && ["amphibious","water-breathing","unusual-nature"].includes(i.system?.identifier)),
        weight:Number(actor.flags?.["rebreya-gen"]?.weight) || undefined,
        ...(Number.isFinite(attributes.encumbrance?.value) && Number.isFinite(attributes.encumbrance?.max) &&
            {load:attributes.encumbrance.value,carryingCapacity:attributes.encumbrance.max}),
        overCapacity:actor.statuses?.has?.("exceedingCarryingCapacity") ||
            !!(attributes.encumbrance?.max>0 && attributes.encumbrance.value>attributes.encumbrance.max),
        choices: { ...actor.flags?.["rebreya-gen"]?.hero?.choices },
        criticalThreshold: known.has("superior-critical") ? 18 : known.has("improved-critical") ? 19 : 20,
        evasion: known.has("evasion")
    }
    const pools = poolsFor(combatant, known, grants, actor, options)
    readHitDice(combatant,actor,items)
    const Action = CombatActionModel ?? combatant.actions[0]?.constructor
    const additions = []
    const freeCasts=new Map()
    for (const { key, item, source, custom, element } of grants) {
        const mapped = invocations[key]
        const row = mapped ? srdSources.find(entry => entry.key === mapped) : source
        const rule = srdRule(row.key)
        const id = item.id || item._id || row.id
        const kit = item.type==="spell" ? components(combatant,item,actor,options,source,innateKit) : {costs:[],flags:{vocal:Boolean(mapped)}}
        if (custom || source.status === "engine") {
            if (["divine-smite", "reckless-attack", "relentless-rage", "aura-of-protection", "extra-attack"].includes(key)) {
                replace.add(id)
                continue
            }
            if (key === "shield" && !combatant.actions.some(a => a.sourceId===id && a.reaction?.kind === "shield") && Action) {
                replace.add(id)
                additions.push(new Action({ type: "reaction", actionSlot: "reaction", reaction: { kind: "shield", acBonus: 5 },
                    id: "srd-" + id, name: item.name, tags: ["spell"], sourceId: id, sourceUuid: source.uuid,
                    spellLevel: 1, costs:[...costsFor(key,pools,item),...kit.costs],
                    consumesSpellSlot:!slotFree(item),
                    requiresSpellSlot:!slotFree(item),
                    srd: { key, ...kit.flags, vocal:kit.flags.vocal || (!kit.flags.componentless && !item.system?.properties) } }))
            }
            const forward=freeForward(item)
            for (let i=0;i<combatant.actions.length;i++) {
                let a=combatant.actions[i]
                if (a.sourceId!==id) continue
                a.srd={...a.srd,...(custom ? {origin:key} : {key}),...kit.flags}
                // Generic activities may already carry the same linked quantity.
                const required=!a.consumesSpellSlot && item.type==="spell" && pools.has(item) ?
                    [...pools.get(item),...kit.costs] : kit.costs
                const extra=required.filter(c=>!a.costs?.some(paid=>paid.key===c.key))
                if (extra.length) {
                    const priced={...a,costs:[...(a.costs||[]),...extra]}
                    a=combatant.actions[i]=Action && Action!==Object ? new Action(priced) : priced
                }
                if (!forward || !a.consumesSpellSlot || !Action || Action===Object) continue
                const costs=costsFor(key,pools,item)
                if (entries(forward.consumption.targets).length && !costs.length) continue
                freeCasts.set(a,new Action({...a,id:a.id+"-free",costs:[...costs,...kit.costs],requiresSpellSlot:false,
                    consumesSpellSlot:false,consumesResource:!!costs.length,uses:0,usesRemaining:0}))
            }
            continue
        }
        if (!rule?.family) {
            replace.add(id)
            continue
        }
        replace.add(id)
        const spell = row.type === "spell"
        const innate = spell && spellMethod(item) === "innate"
        const level = innate ? Math.max(row.level, Math.min(9, Number(item.system.level) || 0)) : row.level
        const stats=spell ? options.spellStats?.get(item) : null
        const spellAbility = spell && item.system?.ability
        const castMod = spellAbility ? combatant.abilityMods[spellAbility] ?? mod : mod
        const spellDC = key==="intimidating-presence" ? 8 + combatant.proficiencyBonus + (combatant.abilityMods.cha || 0)
            : castMod === mod ? combatant.srd.spellDC : 8 + combatant.proficiencyBonus + castMod
        const atWill = atWillInvocations.has(key) || slotFree(item)
        const consumesSpellSlot = spell && level > 0 && !atWill
        const extra = !mapped && freeForward(item)
        const costs = costsFor(key, pools, item)
        if (costs[0]?.error) {
            source.status = "gap"
            source.reason = costs[0].error
        }
        const data = {
            id: "srd-" + id, type: "srd", actionSlot: rule.slot || "action", name: item.name || key, img: item.img,
            sourceId: id, sourceName: item.name, sourceUuid: item.uuid || row.uuid, spellLevel: level,
            costs: extra && consumesSpellSlot ? kit.costs : [...costs,...kit.costs],
            consumesSpellSlot, requiresSpellSlot: consumesSpellSlot, targetCount: rule.count || (rule.size ? 20 : 1),
            tags: [spell ? "spell" : "feature", row.key], range: key === "eldritch-blast" && known.has("eldritch-spear") ? 300 : rule.range, isAoE: Boolean(rule.size),
            aoeShape: rule.shape, areaOrigin: ["cone", "line"].includes(rule.shape) || key === "thunderwave" ? "self" : "",
            areaSize: rule.size, areaWidth: rule.width??5, aoeAngle: 90, saveDC:key==="dust-devil" ? 12+combatant.proficiencyBonus : stats?.saveDC ?? spellDC,
            saveAbility: rule.ability, attackBonus: stats?.attackBonus ?? castMod + combatant.proficiencyBonus, damageType: rule.damage,
            srd: { key: row.key, origin: key, castMod, castAbility:spellAbility || ability, baseLevel: row.level, castTurns: minuteCast.has(row.key) ? 10 : 1,
                ...(stats?.attackBonus!=null && {preparedAttack:true}),
                ...(options.gear && stats?.fixedAttack && {fixedItemAttack:true}),
                ...(options.gear && stats?.fixedDC && {fixedItemDC:true}),
                ...(key==="arcane-hand" && {handSource}),
                ...(element && {fixedSummon:element,summonElement:element,summonProfile:element+"-elemental"}),
                ...(key==="enhance-ability" && item.flags?.["rebreya-gen"]?.enhanceAbility &&
                    {ability:item.flags["rebreya-gen"].enhanceAbility}),
                ...(key==="command" && {commandWord:item.flags?.["rebreya-gen"]?.commandWord}),
                ...(key==="levitate" && {objectId:item.flags?.["rebreya-gen"]?.objectId}),
                pactOnly: Boolean(mapped && !atWill), ...kit.flags, school: item.system?.school }
        }
        const add = data => additions.push(Action && Action !== Object ? new Action(data) : data)
        if (extra && consumesSpellSlot) add({ ...data, id: data.id + "-free", costs:[...costs,...kit.costs], consumesSpellSlot: false, requiresSpellSlot: false })
        add(data)
    }
    combatant.actions = combatant.actions.filter(action => !replace.has(action.sourceId) && !(known.has("lay-on-hands") && action.tags.includes("lay-on-hands"))).concat(additions)
    if (freeCasts.size) combatant.actions=combatant.actions.flatMap(a=>freeCasts.has(a)?[freeCasts.get(a),a]:[a])
    applyPassives(combatant, known)
    if(traps)for(const a of combatant.actions)if(traps.has(a.sourceId))a.srd={...a.srd,trap:traps.get(a.sourceId)}
    if (monster) prepareMonster(combatant,actor,monster)
    if(options.originKeys?.has("martial-arts") && !known.has("martial-arts")){
        combatant.srd.features["martial-arts"]=true
        combatant.srd.trainedArts=true
    }
    if(options.originKeys?.has("ki-empowered-strikes"))combatant.srd.features["empowered-strikes"]=true
    applyEquipment(combatant, actor, known, Action, origins, options.proficiency, items,options.originKeys)
    addMetamagic(combatant,grants,known,pools.get("font-of-magic"),Action)
    for (const row of coverage) {
        if (row.available && ["gap", "partial", "excluded"].includes(row.status)) combatant.warnings.push(row.name + " — " + row.reason)
    }
    return combatant
}

export function resolveSrdAction(ctx) {
    if(ctx.state?.hasRideHealth && ctx.action.isAoE)
        return rideArea(ctx.state,ctx.actor,ctx.action,()=>runSrdAction(ctx,srdEvent))
    return runSrdAction(ctx, srdEvent)
}

function applyPassives(actor, known) {
    if (known.has("blindsense")) actor.senses.blindsense=Math.max(actor.senses.blindsense || 0,10)
    const features = actor.srd
    const add = (array, value) => {
        if (value && !array.includes(value)) array.push(value)
    }
    const ancestor = features.choices.dragonAncestor
    features.element = ({ black: "acid", blue: "lightning", brass: "fire", bronze: "lightning", copper: "acid",
        gold: "fire", green: "poison", red: "fire", silver: "cold", white: "cold" })[ancestor]
    if (known.has("fiendish-resilience")) add(actor.resistances, features.choices.fiendishResilience)
    if (known.has("purity-of-body") || known.has("natures-ward")) {
        add(actor.immunities, "poison")
        add(actor.conditionImmunities, "poisoned")
    }
    const initiative = mod(actor, "dex")
    if (actor.initiativeBonus === initiative) {
        if (known.has("remarkable-athlete")) actor.initiativeBonus += Math.ceil(actor.proficiencyBonus / 2)
        else if (known.has("jack-of-all-trades")) actor.initiativeBonus += Math.floor(actor.proficiencyBonus / 2)
    }
}
