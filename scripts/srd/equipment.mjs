import {importArea} from "../origins/alchemical-area.mjs"
import {mainProduct,importPotion} from "../origins/alchemy.mjs"
import {choke,rebreyaPin} from "../origins/grip.mjs"
import {stabilizeWithKit} from "../origins/aid.mjs"
import {guardTarget} from "./guards.mjs"
import {activateItem,importActiveItem} from "./active-items.mjs"
import {equipEdge} from "./cursed-weapons.mjs"
import {coatVenom} from "./marked-weapons.mjs"
import {casters,fishCommand,weaponRequirements,specialWeaponLimit,powerStaff} from "./cast-weapons.mjs"
import {registerPower} from "./staff-power.mjs"
import {staffStrike} from "./charged-staves.mjs"
import {mobilityGear,toggledGear,toggleMovement} from "./mobility-gear.mjs"
import {reactionGear} from "./reaction-items.mjs"
import {stealthGear,toggleHood} from "./stealth-items.mjs"
import {travelGear,applyTravel} from "./travel-items.mjs"
import {archeryBracers, bowBenefit, physicalIndex, addWarWand} from "./aim-items.mjs"
import {importResistanceArmor} from "./resistance-armor.mjs"
import {importSummoningItem} from "./summon-items.mjs"
import {deviceAction,summoningDevices} from "./summon-devices.mjs"
import {raiseStrength,strengthSource,holdHammer} from "./giant-strength.mjs"
import {importWard} from "./protective-items.mjs"
import {source} from "../combat/item-origin.mjs"
import {drinkPotion,importDose} from "./potions.mjs"
import {drawFrostBrand} from "../combat/scene-interactions.mjs"
import {weaponRider} from "./magic-weapons.mjs"
import {fieldException,isMagicalEffect} from "../combat/magic.mjs"
import {applicable} from "../combat/foundry-effects.mjs"
import {armorEnchantment,armorValue,fixedArmorClass,legacyRollKey,preparedSave,rollBonus,statValue} from "../combat/actor-stats.mjs"
import {npcProjectile,projectileKind} from "../combat/monster-ammunition.mjs"
import { availableWeapon, equipped, inStock, intrinsicWeapon, isUnarmed, untrained } from "../combat/equipped.mjs"
import { feetPerUnit } from "../scene/units.mjs"
import { checkedFormula,formulaValue } from "../combat/formula.mjs"
import { activityCosts } from "../combat/resources.mjs"
import { blessFields } from "../combat/bless.mjs"
import { applyCondition, attach, detach, effect, endConcealment, has, isWeapon, keyOf, knows, mod, nearby, save } from "./core.mjs"
import { describeSrdItem, srdRule } from "./rules.mjs"
import { monkWeaponPart, monkAttack } from "./monk.mjs"
import { ammunitionFor } from "./weapon-skills.mjs"
import { knownDestination } from "./planes.mjs"
import { heldObject, isMetal, recoverObject, refreshHands } from "./objects.mjs"
import { importChecks, grappleContest } from "./checks.mjs"

const rows = data => Array.isArray(data) ? data : data?.contents ?? (data?.values ? [...data.values()] : Object.values(data ?? {}))
const itemId = item => item.id ?? item._id
const property = (item, prop) => rows(item?.system?.properties).includes(prop)
const tag = (list, ...tags) => [...new Set([...list, ...tags])]
const isRanged = action => action.tags.some(t => t === "ranged" || t === "rwak")
const held = (actor, target) => target.conditions?.some(c => c.id === "grappled" && c.sourceCombatantId === actor.id)

const eyesOfCharming = "8dfhaa1g3VDjhtm3"
const animalInfluence = "ElLfmohtIFMagr5f"
const shootingStars = "etA2SBgWwduCLgLT"
const levitationBoots = "HLhFCDGfI8EK7uV9"
const jumpingRing = "x7LfMrLafLKfemGH"
const arachnida="VwJjuNbBf2KHMPrY"
const prayerBeads="wqVSRfkcTjuhvDyx"
const slipperyOil="FIDyR0kZnxGy7bj8"
const fearWand="EJFql4aNWHHJSxT9"
const wonderWand="lPsueMv4ZoXqCYf9"
const telekineticRing="hxfOtvFrY1PXHQN1"
const planesAmulet="8ABk0XV76Hzq8Qul"
const elementalRings = new Map([
    ["HnIERWmmra74hSCw","water"], ["L9KBLub5vfb3mTDz","fire"],
    ["XZWHQ20ynJBK6xmU","air"], ["Zf7kBZa5f4WBepn1","earth"]
])
const scalableWands = new Set(["1taRIMF9w7jpnonN","DoSvjhRARhRqWZXg","bPFVfq81EsMNu6OQ"])
const devices = new Map([
    ...summoningDevices,
    [wonderWand,"caster"],
    [fearWand,"any"],
    [telekineticRing,"any"],
    [planesAmulet,"any"],
    [slipperyOil,"any"],
    [prayerBeads,["cleric","druid","paladin"]],
    ...[arachnida,animalInfluence,shootingStars,levitationBoots,jumpingRing,...elementalRings.keys()].map(id=>[id,"any"]),
    ...weaponRequirements,
    // Attunement by a spellcaster.
    ...["4sR5HOah6KwVPHOb","7jEKkA9qbwJ3IuCb","DoSvjhRARhRqWZXg","bPFVfq81EsMNu6OQ","khyjT3dKyoEOf4eA"].map(id=>[id,"caster"]),
    // Magic missiles, necklace of fireballs, robe of stars, circlet of blasting.
    ...["1taRIMF9w7jpnonN","3ALOhh6JNInIK4o7","66UkbfH0PVwo4HgA","9UvWQTY5yIgkJmmb"].map(id=>[id,"any"]),
    // Eyes of Charming, helms of brilliance and teleportation, cape, rod of alertness.
    ...[eyesOfCharming,"rhGulc3gEJhnuP31","DEQkJiQdGyfmSNkV","gpHgWLsD8k2yzbfR","Do3qeSHtBjUsmfvz"].map(id=>[id,"any"])
])
const potions = new Set(["5m9ErO9In8Uc5yyf","JFiSlgcm3uSSBM5t","L887NdWEP5NqHCrQ","ytlsBjYsZ7OBSEBs"])

export function deviceSources(items) {
    const links = new Set(), origins=new Map()
    for (const item of items) {
        const id=source(item)
        if (id) origins.set(item,id)
        if (!devices.has(id)) continue
        for (const cast of rows(item.system.activities)) {
            if (cast.type === "cast" && cast.spell?.uuid)
                links.add(item.type + ":" + item.system.identifier + "/" + cast.spell.uuid)
        }
    }
    return {links,origins}
}

function qualified(actor, document, requirement) {
    if (requirement === "any" || knows(actor,"use-magic-device")) return true
    const classes = actor.srd.classes ?? {}
    if (requirement !== "caster") return requirement.some(id => classes[id])
    return casters.some(id => classes[id]) || classes.ranger >= 2 || classes.paladin >= 2 ||
        Boolean(document.system?.attributes?.spellcasting) || actor.actions.some(a=>a.tags.includes("spell") && !a.tags.includes("magicItem"))
}

function potionAction(item) {
    const s = item.system
    const heal = rows(s.activities).find(a=>a.type==="heal" && !a.disabled)
    const h = heal?.healing
    const remaining = Number(s.quantity ?? 1) - Number(s.uses?.spent ?? 0)
    if (!h || !(remaining > 0)) return
    const bonus = String(h.bonus ?? "").trim()
    const formula = h.custom?.enabled ? h.custom.formula :
        h.number+"d"+h.denomination+(bonus && !/^[+-]/.test(bonus) ? "+" : "")+bonus
    return { id:itemId(item)+"-"+itemId(heal), sourceId:itemId(item), sourceUuid:item.uuid, sourceName:item.name,
        name:item.name, img:item.img, type:"heal", actionSlot:heal.activation?.type || "action",
        range:5, targetCount:1, healingFormula:formula, tags:["magicItem","potion"],
        costs:[{key:"quantity:"+itemId(item),label:item.name,cost:1,remaining}] }
}

const mundane = new Map([["6rocoBx5jdzG1QQH","healers-kit"],["Fc6UfFNOnW80XMzi","antitoxin"]])

export function fastHands(actor,action) {
    return !actor.bonusSpent && action.tags?.includes("useObject") && knows(actor,"fast-hands") &&
        !action.consumesSpellSlot && !action.tags.some(t=>["spell","magicItem","potion"].includes(t))
}

export {poisonEffect} from "./save-traits.mjs"

function ordinaryObject(actor,item,key,add) {
    const sys=item.system, id=itemId(item)
    if (property(item,"mgc")) return
    const maximum=Number(sys.uses?.max || (key==="healers-kit"?10:1))
    const remaining=Number(sys.quantity ?? 1)*maximum-Number(sys.uses?.spent || 0)
    if (!Number.isFinite(remaining) || remaining<1) return
    const data={type:"srd",name:item.name,id:id+"-object",sourceId:id,sourceName:item.name,sourceUuid:item.uuid,
        img:item.img,range:srdRule(key).range,actionSlot:"action",srd:{key},tags:["useObject",key],
        costs:[{key:"object:"+id,label:item.name,cost:1,remaining}]}
    add(data)
    if (fastHands(actor,data)) add({...data,id:data.id+"-quick",actionSlot:"bonus"})
}

function equipmentTrait(actor,document,field,key,value) {
    const list=actor[field]
    const own=field==="resistances" && (value==="poison" && knows(actor,"dwarven-resilience") ||
        value==="fire" && knows(actor,"hellish-resistance")) ||
        (value==="poison" || value==="poisoned") && (knows(actor,"purity-of-body") || knows(actor,"natures-ward"))
    const included=list.includes(value)
    if (!included) list.push(value)
    if (own) return
    if (included) {
        // A prepared Actor already includes transferred effects. Its source still
        // distinguishes base resistances from those that vanish with the item.
        const source=document?._source?.system ?? document?.system?._source
        if (!source || rows(source.traits?.[key]?.value).includes(value)) return
    }
    const traits=field==="resistances" ? (actor.srd.itemResistances ??= []) :
        field==="conditionImmunities" ? (actor.srd.itemConditions ??= []) : (actor.srd.itemImmunities ??= [])
    if (!traits.includes(value)) traits.push(value)
}

// Recognize SRD gear and explicitly marked transferred defenses. Keep the
// prepared actor totals intact and retain the contribution for Mage Armor.
function importDefenses(actor,document,item,id) {
    const srd=actor.srd
    const artifact=fieldException(item)
    const changes=rows(item.effects).filter(e=>e.transfer && applicable(e) && (id || isMagicalEffect(e)))
        .flatMap(e=>rows(e.system?.changes ?? e.changes).map(c=>({change:c,retained:artifact || fieldException(e)})))
    const ac=document.system?.attributes?.ac
    const unprepared=statValue(ac?.value,null)==null
    const fixed=fixedArmorClass(ac)
    for (const {change:c,retained} of changes) {
        if (c.type!=="add") continue
        if (c.key==="system.traits.dr.value" && typeof c.value==="string" && /^[a-z]+$/.test(c.value)) {
            equipmentTrait(actor,document,"resistances","dr",c.value)
            if (retained) (srd.retainedDR??=[]).push(c.value)
            continue
        }
        const n=statValue(c.value,0)
        if (!n) continue
        if (c.key==="system.attributes.ac.bonus") {
            if (fixed || id==="DSHi7yT6OUyDoCcu" && (srd.armored || srd.carriesShield)) continue
            srd.itemAC=(srd.itemAC ?? 0)+n
            if (retained) srd.retainedAC=(srd.retainedAC ?? 0)+n
            if (unprepared) actor.AC+=n
        } else if (c.key==="system.bonuses.abilities.save" || c.key==="system.rolls.ability.save.bonus") {
            srd.itemSave=(srd.itemSave ?? 0)+n
            if (retained) srd.retainedSave=(srd.retainedSave ?? 0)+n
            for (const key of Object.keys(actor.abilityMods))
                if (preparedSave(document.system?.abilities?.[key])==null)
                    actor.saveBonuses[key]=(actor.saveBonuses[key] ?? actor.abilityMods[key] ?? 0)+n
        }
    }
}

function importDevices(actor, document, items, Action, origins,originKeys) {
    let defenses,strength=0
    // The default Intelligence fallback in a snapshot is not a spellcasting
    // ability. A thief with no such ability still adds proficiency (DMG 2014).
    const noAbility=knows(actor,"use-magic-device") && !document.system?.attributes?.spellcasting
    const castMod=noAbility ? 0 : actor.srd.mod ?? 0
    const saveDC=noAbility ? 8+actor.proficiencyBonus : actor.srd.spellDC
    let activePrices
    const add = data => {
        const action=Action && Action !== Object ? new Action(data) : data
        actor.actions.push(action)
        if (!action.srd?.activeItem) return
        if (action.srd.key==="gem-of-seeing" || action.srd.lantern) actor.srd.inspectLostContact=true
        const price=action.costs?.find(c=>c.key==="uses:"+action.sourceId || c.key==="quantity:"+action.sourceId)
        if (!price) return
        // Preserve the familiar label on single items. Split only ambiguous
        // copies, keeping the local ID in the expense ledger and replay.
        const label=price.label
        const seen=activePrices?.get(label)
        if (!seen) (activePrices??=new Map()).set(label,{price,count:1})
        else {
            if (seen.count===1) seen.price.label=label+" #1"
            price.label=label+" #"+(++seen.count)
        }
    }
    for (const item of items) {
        const s = item.system
        if (!s || s.identified === false || !inStock(item)) continue
        const id = origins.get(item)
        const product=item.type==="consumable" && mainProduct(item)
        if(product){
            const activities=rows(s.activities)
            if(importPotion(item,product,activities,add,potionAction) || importArea(item,product,activities,add,
                originKeys?.has("expert-alchemy")?saveDC:0))continue
        }
        if (mundane.has(id)) {
            ordinaryObject(actor,item,mundane.get(id),add)
            continue
        }
        if (id) importActiveItem(id,item,document,rows,add,()=>qualified(actor,document,"caster"))
        if (id && item.type==="consumable" && (importDose(item,id,add) ||
            importSummoningItem(id,document,item,s.activities,add))) continue
        if (potions.has(id)) {
            const data = potionAction(item)
            if (data) add(data)
            continue
        }
        if ((!s.equipped && id!==slipperyOil) || (s.attunement === "required" && !s.attuned)) continue
        const requirement = devices.get(id)
        if (!requirement && !["equipment","weapon","consumable"].includes(item.type)) continue
        if (requirement && !qualified(actor,document,requirement)) continue
        if (weaponRequirements.has(id)) {
            if (s.magicAvailable===false || !s.attuned) continue
            if (id===powerStaff) registerPower(actor,document,item,rows)
            const reason=specialWeaponLimit(id)
            if (reason) actor.srd.coverage?.push({name:item.name,available:true,status:"partial",reason})
        }
        if (id && item.type==="equipment" && s.magicAvailable!==false) {
            if (s.type?.value==="wand" && qualified(actor,document,"caster")) addWarWand(actor,item,id,transfer,document,rows)
            reactionGear(actor,item,id,rows)
            travelGear(actor,item,id,rows)
            mobilityGear(actor,item,id,rows,add)
            stealthGear(actor,item,id,rows,add)
            importWard(actor,document,id,equipmentTrait,item,rows)
            importResistanceArmor(actor,item,id,rows)
            strength=Math.max(strength,strengthSource(item,id))
        }
        if (item.type!=="consumable" && s.source?.rules!=="2024" && s.magicAvailable!==false &&
            (item.effects?.length || item.effects?.size || item.effects?.contents?.length) && !defenses?.has(id || item)) {
            importDefenses(actor,document,item,id)
            defenses ??= new Set()
            defenses.add(id || item)
        }
        if (requirement && deviceAction(id,document,item,rows(s.activities),add)) continue
        if (id===wonderWand) {
            const activities=rows(s.activities)
            const point=activities.find(a=>itemId(a)==="J8RHNvGM7pmoqBNJ" && !a.disabled)
            if (!point) continue
            const spells={}
            for (const a of activities) {
                if (a.type!=="cast" || a.disabled || !a.spell?.uuid) continue
                const row=describeSrdItem({type:"spell",sourceId:a.spell.uuid})
                if (row) spells[row.key]={id:itemId(a),level:row.level,uuid:row.uuid}
            }
            add({id:itemId(item)+"-"+itemId(point),sourceId:itemId(item),sourceUuid:item.uuid,sourceName:item.name,
                name:item.name,img:item.img,type:"srd",actionSlot:"action",range:Number(point.range?.value)||120,
                saveDC:15,tags:["magicItem"],srd:{key:"wand-of-wonder",level:0,spells},
                costs:activityCosts(item,point,document,[{type:"itemUses",value:1}],text=>text)})
            actor.srd.coverage?.push({name:item.name,available:true,status:"partial",
                reason:"Бросок d100 после выбора существа. Свободный выбор мастера, чтение мыслей и косметические изменения не влияют на тактику."})
            continue
        }
        if (id===arachnida) {
            actor.srd.webWalker=true
            equipmentTrait(actor,document,"resistances","dr","poison")
            actor.srd.coverage?.push({name:item.name,available:true,status:"partial",
                reason:"Учитываются лазание и защита от заклинания Паутина. Перемещение по потолку и немагические сети пока не моделируются."})
        }
        const element=elementalRings.get(id)
        if (element) {
            const rings=actor.srd.elementalRings ??= {}
            rings[element] ||= item.flags?.["rebreya-gen"]?.elementalVictory===true
            if (element==="fire") equipmentTrait(actor,document,"resistances","dr","fire")
            if (rings[element]) empowerRing(actor,element,document)
            actor.srd.coverage?.push({name:item.name,available:true,status:"partial",
                reason:"Дополнительные заклинания открывает участие в победе над элементалем. Учитывается нанесённый урон. Перемещение и языки учтены частично."})
        }
        for (const cast of rows(s.activities)) {
            if (cast.disabled) continue
            if (id===fearWand && cast.type==="save" && itemId(cast)==="zj1bSgRYmMvM3xaO") {
                const size=Number(cast.target?.template?.size) || 60
                add({id:itemId(item)+"-"+itemId(cast),sourceId:itemId(item),sourceName:item.name,sourceUuid:item.uuid,
                    name:item.name+" · "+(cast.name || "Конус страха"),img:item.img,type:"srd",actionSlot:"action",
                    range:size,isAoE:true,targetCount:1000,areaSize:size,aoeShape:"cone",aoeAngle:90,areaOrigin:"self",
                    saveDC:Number(cast.save?.dc?.formula) || 15,saveAbility:"wis",tags:["magicItem","wand-fear-cone"],
                    costs:activityCosts(item,cast,document,[{type:"itemUses",value:2}],text=>text),
                    srd:{key:"wand-fear-cone",level:0}})
                continue
            }
            if (cast.type !== "cast" || !cast.spell?.uuid) continue
            const row = describeSrdItem({ type: "spell", sourceId: cast.spell.uuid })
            const rule = row && srdRule(row.key)
            const blessing=id===prayerBeads && row?.key==="bless"
            if (!requirement || (!rule?.family && !blessing)) {
                actor.srd.coverage?.push({name:item.name,available:true,status:"gap",reason:"Не моделируется действие предмета " + (cast.name || row?.key || cast.spell.uuid)})
                continue
            }
            if (id===telekineticRing && row.key!=="telekinesis") continue
            if (id===planesAmulet && row.key!=="plane-shift") continue
            if (id!==telekineticRing && id!==planesAmulet && row.status==="partial") actor.srd.coverage?.push({...row,name:item.name+" · "+row.key,available:true})
            // The 2014 pack points Command at a blank activity pool instead
            // of the shared wand charges specified in its description.
            const targets = id===fearWand && row.key==="command"
                ? [{type:"itemUses",value:1}] : rows(cast.consumption?.targets)
            // A blank activity count on an unconfigured necklace means there
            // is no bead of this kind. The two curing spells share item uses.
            if (id===prayerBeads && !targets.length) continue
            const costs = targets.length ? activityCosts(item, cast, document, targets, text => text) : []
            if (id===prayerBeads) {
                if (!costs.length) continue
                if (targets[0]?.type==="activityUses" && !cast.uses?.max && cast.uses?.value==null)
                    Object.assign(costs[0],{remaining:0,error:""})
            }
            const data = {
                id: itemId(item) + "-" + itemId(cast), sourceId: itemId(item), sourceName: item.name,
                sourceUuid: item.uuid, name: item.name + " · " + (cast.name || row.key), img: item.img,
                type: "srd", actionSlot: id===prayerBeads ? "bonus" : cast.activation?.type || rule.slot || "action",
                spellLevel: row.level, requiresSpellSlot: false, consumesSpellSlot: false, costs,
                targetCount: rule.count || (rule.size ? 20 : 1), tags: ["spell", "magicItem", row.key],
                range: rule.range, isAoE: Boolean(rule.size), areaSize: rule.size, aoeShape: rule.shape,
                areaOrigin: ["cone", "line"].includes(rule.shape) ? "self" : "",
                saveAbility: rule.ability, saveDC: Number(cast.spell.challenge?.save) || saveDC,
                attackBonus: Number(cast.spell.challenge?.attack) || actor.proficiencyBonus + castMod, damageType: rule.damage,
                srd: { key: row.key, device:true, castMod, level: Number(cast.spell.level) || row.level, vocal: false,
                    ...(id===powerStaff && {powerStaff:true}),
                    wandCommand:id===fearWand,
                    doubleWebArea:id===arachnida,
                    wearerOnly:id===levitationBoots || id===jumpingRing,
                    dimOnly:id===shootingStars && ["light","dancing-lights"].includes(row.key),
                    swimmingBeast:id===fishCommand,
                    simpleBeasts:id===animalInfluence && row.key==="fear",
                    element, requiresVictory:Boolean(element && row.key!=="dominate-monster"),
                    chargeScaling: scalableWands.has(id) && cast.consumption?.scaling?.allowed === true &&
                        targets.length===1 && targets[0].type==="itemUses" && targets[0].scaling?.mode==="amount" &&
                        costs[0]?.cost===1 && ["magic-missile","fireball","lightning-bolt"].includes(row.key),
                    mutualSight: id===eyesOfCharming }
            }
            if (id===planesAmulet) {
                data.actionSlot="action"
                data.srd.key="amulet-of-the-planes"
                data.srd.grantedSpell=row.key
                data.srd.destination=knownDestination(item.flags?.["rebreya-gen"]?.planarDestination)
                actor.srd.coverage?.push({name:item.name,available:true,status:"active",
                    reason:"Перенос группы требует знакомого места на другом плане и проверки Интеллекта."})
            }
            if (id===telekineticRing) {
                data.srd.grantedSpell=row.key
                data.srd.key="telekinetic-ring"
                actor.srd.coverage?.push({name:item.name,available:true,status:"active",
                    reason:"Только свободные предметы до 1000 фунтов и обычные двери."})
            }
            if (blessing) {
                Object.assign(data,blessFields(data.name))
                data.tags.push("effect","concentration")
            }
            if (id===slipperyOil) {
                if (row.key!=="grease") continue
                const remaining=Number(s.quantity ?? 1)-Number(s.uses?.spent ?? 0)
                if (!(remaining>0)) continue
                data.range=5
                data.tags=["magicItem","grease"]
                data.costs=[{key:"quantity:"+itemId(item),label:item.name,cost:1,remaining}]
                data.srd.zoneRounds=4800
                actor.srd.coverage?.push({name:item.name,available:true,status:"partial",
                    reason:"Масло разливается в пределах 5 футов. Без заданной Сл используется Сл носителя. Минутное нанесение на тело вне модели."})
            }
            add(data)
        }
    }
    applyTravel(actor,document)
    if (strength) {
        actor.srd.giantBelt=strength
        raiseStrength(actor,strength)
    }
}

function empowerRing(actor,element,document) {
    actor.srd.elementalRings[element]=true
    if (element==="fire") equipmentTrait(actor,document,"immunities","di","fire")
    if (element==="earth") equipmentTrait(actor,document,"resistances","dr","acid")
}

export function ringDamage(actor,target) {
    const element=target.srd?.elementalKind
    if (!element || actor.team===target.team || actor.srd?.elementalRings?.[element]!==false) return
    ;(target.ringContributors ??= new Set()).add(actor)
}

export function wandExtraCharges({actor,action,state,rule,key},targets) {
    const cost=action.costs[0]
    const available=(actor.pools[cost.key] ?? cost.remaining)-cost.cost
    const maximum=Math.min(available,9-action.srd.level)
    if (maximum<1 || targets.some(t=>t.team===actor.team || t.team==="neutral")) return 0
    // A dart (1d4+1) and an extra d6 both average 3.5 before saves.
    const baseDice=key==="magic-missile" ? 3 : 8
    let best=Infinity
    for (const target of targets) {
        let hp=target.currentHP+target.tempHP
        if (state.options.useResistances!==false) {
            if (target.immunities.includes(rule.damage)) continue
            if (target.resistances.includes(rule.damage) || target.srd?.wards?.resistanceArmor?.type===rule.damage) hp*=2
            if (target.vulnerabilities.includes(rule.damage)) hp/=2
        }
        const extra=Math.ceil(hp/3.5)-baseDice
        if (extra>0 && extra<=maximum) best=Math.min(best,extra)
    }
    return Number.isFinite(best) ? best : 0
}

function transfer(item, key) {
    return rows(item?.effects).some(e => e.transfer && applicable(e) &&
        (e.system?.changes ?? e.changes ?? []).some(c => legacyRollKey(c.key) === key))
}

export function makeAction(Action, original, attacks, patch = {}) {
    const first = attacks[0]
    const parts = attacks.flatMap(a => a.damageParts)
    const data = { ...original, attacks, attackBonus: first.attackBonus, damageParts: parts,
        damageFormula: parts.map(p => p.formula).join(" + "), attackCount: attacks.length, ...patch }
    return Action && Action !== Object ? new Action(data) : data
}

export function changePart(part, tags, attackBonus, damageBonus,index=0) {
    const damageParts = part.damageParts.map((p, i) => !damageBonus || i!==index ? p : {
        ...p, formula: `(${p.formula}) ${damageBonus < 0 ? "-" : "+"} ${Math.abs(damageBonus)}`
    })
    return { ...part, tags: tag(part.tags, ...tags), damageParts, attackBonus: part.attackBonus + attackBonus,
        damageFormula: damageParts.map(p => p.formula).join(" + ") }
}

function prepareThrow(actor,item,action,Action,npc) {
    const {throwRange:{normal,limit},...traits}=action.srd
    const rangedTags=tags=>tag(tags.filter(t=>!["melee","mwak","reach","rerollWeaponDice"].includes(t)),
        "ranged","rwak","projectile")
    // The thrown melee item keeps the ability and damage of its base attack.
    const strikes=action.attacks.map(p=>({...p,tags:rangedTags(p.tags),reach:5}))
    return makeAction(Action,action,strikes,{
        name:item.name+" (бросок)",id:action.id+"-throw",tags:rangedTags(action.tags),range:limit,reach:5,
        srd:thrownCost(actor,item,action,{...traits,normalRange:normal},npc),
        costs:action.costs.filter(c=>c.key!=="quantity:"+itemId(item))
    })
}

function specialAttack(actor,item,next,Action,document,effect) {
    const id=effect.waveId ?? effect.throwId
    const row=rows(item.system.activities).find(a=>itemId(a)===id)
    const costs=activityCosts(item,row,document,rows(row.consumption.targets),text=>text)
    const common={id:next.sourceId+"-"+id,sourceId:next.sourceId,sourceName:next.sourceName,
        sourceUuid:next.sourceUuid,actionSlot:"action",img:next.img,costs}
    if (effect.waveId) return new Action({...common,name:item.name+" (волна ужаса)",type:"srd",range:30,
        saveDC:effect.dc,saveAbility:"wis",tags:["magicItem"],srd:{key:effect.key,device:true,magical:true}})
    const lightning=effect.key==="javelin-of-lightning"
    const limit=lightning?120:60
    const base=prepareThrow(actor,item,{...next,srd:{...next.srd,throwRange:{normal:lightning?120:20,limit}}},Action,lightning && document.type==="npc")
    const part=base.attacks[0]
    const damageParts=lightning ? [...part.damageParts,{type:"lightning",formula:effect.impact,magical:true}] : part.damageParts
    const tags=tag(base.tags.filter(t=>t!=="extraAttack"),"noExtraAttack","magicItem","limited")
    return makeAction(Action,base,[{...part,tags,damageParts,damageFormula:damageParts.map(p=>p.formula).join(" + ")}],{
        ...common,name:item.name+(lightning?" (молния)":" (громовой бросок)"),tags,
        srd:{...base.srd,device:true,specialThrow:lightning?"lightning":"thunder",commandWord:lightning}})
}

function thrownCost(actor,item,action,srd,npc) {
    if (item.system.identifier==="dwarven-thrower" || property(item,"ret")) return srd
    if (npc) {
        const shared=npcProjectile(actor,"thrown",srd,true)
        // One charged item cannot be thrown again just because the NPC has
        // another ordinary projectile. Retrieval restores both together.
        if (srd.weaponEffect?.key==="javelin-of-lightning") shared.projectileObject=true
        return shared
    }
    const key="quantity:"+itemId(item)
    const remaining=Math.max(0,Number(item.system.quantity ?? 1))
    const row=action.costs.find(c=>c.key===key) ?? {key,label:item.name,cost:1,remaining}
    actor.pools[key] ??= remaining
    return {...srd,ammunition:[row],thrownPool:key}
}

function prepareWeapon(actor, info, item, action, Action) {
    const ranged = isRanged(action)
    const unarmed = isUnarmed(item)
    const pact = info.pact === itemId(item)
    const light = info.light.includes(item)
    const saved = item.flags?.dnd5e?.last ?? {}
    const mode = saved[action.id?.split(".").at(-1)] ?? (Object.keys(saved).length === 1 ? Object.values(saved)[0] : null)
    const stock=info.npc && ranged && projectileKind(item)
    const two = property(item, "two") || action.tags.includes("twoHanded")
        || (property(item, "ver") && !info.shield && mode?.attackMode === "twoHanded")
    const tags = []
    if (two) tags.push("twoHanded")
    if (unarmed) tags.push("unarmed")
    // An explicit ranged activity and a generated throw both keep the
    // item's weapon category for Sneak Attack.
    if (knows(actor,"sneak-attack") && ["simpleM","martialM"].includes(item.system.type?.value)) tags.push("meleeWeapon")
    if (ranged && !unarmed) {
        if (stock || property(item,"amm") || property(item,"thr")) tags.push("projectile")
        if (item.system.type?.value==="siege" || item.system.identifier==="rock" && actor.srd.sizeRank>=4)
            tags.push("oversized")
    }
    if (knows(actor,"martial-arts") && !unarmed) {
        const type=item.system.type
        const monk=type?.baseItem==="shortsword" || type?.value==="simpleM" && !property(item,"two") && !property(item,"hvy")
        tags.push(monk ? "monkWeapon" : "nonMonkWeapon")
    }
    for (const material of ["sil","ada"]) if (property(item,material)) tags.push(material)
    if (pact) tags.push("pact-weapon")
    const enchanted=action.srd?.weaponEffect
    if (enchanted?.active && enchanted.key==="frost-brand") {
        const cost=enchanted.extinguish && action.costs.find(c=>c.key==="uses:"+itemId(item))
        ;(actor.srd.frostBrands ??= []).push({sourceId:itemId(item),cost:cost || null})
    }
    if (enchanted?.active && enchanted.key==="mace-of-disruption")
        (actor.srd.maceLights ??= []).push(itemId(item))
    if (enchanted?.active && enchanted.key==="holy-avenger")
        (actor.srd.holyAvengers ??= []).push(itemId(item))
    if (actor.srd.monster?.magicWeapons || pact || (unarmed && knows(actor, "empowered-strikes")) ||
        enchanted?.active!==false && item.system.magicAvailable!==false && (property(item, "mgc") || item.system.magicalBonus)) {
        tags.push("magicWeapon")
    }
    if (light) tags.push("lightMain")
    if (!ranged && two && knows(actor, "great-weapon-fighting")) tags.push("rerollWeaponDice")
    const bow=ranged && bowBenefit(info,item,actor)
    const attackBonus = ranged && info.archery ? 2 : 0
    const dueling = !ranged && !two && !unarmed && !light
    const damageBonus = bow ? bow.bonus : dueling && info.dueling ? 2 : !dueling && info.removeDueling && !ranged ? -2 : 0
    const extra = pact && !action.tags.includes("noExtraAttack") && knows(actor, "thirsting-blade") && action.attacks.length === 1
    if (!tags.length && !extra && !attackBonus && !damageBonus && !enchanted) return action
    const attacks = action.attacks.map(a => {
        let part=monkWeaponPart(actor,item,a,tags)
        if (enchanted?.key==="frost-brand" && !enchanted.active) {
            const damageParts=part.damageParts.filter((p,i)=>!i || p.type!=="cold")
            part={...part,damageParts,damageFormula:damageParts.map(p=>p.formula).join(" + ")}
        }
        const training=bow && !part.tags.includes("fixedAttack") ? bow.training : 0
        return changePart(part,tags,attackBonus+training,damageBonus,bow ? physicalIndex(part.damageParts) : 0)
    })
    if (extra) {
        attacks.push(structuredClone(attacks[0]))
        tags.push("extraAttack")
    }
    const patch={tags:tag(action.tags,...tags)}
    if (enchanted?.extinguish || enchanted?.linkedCharge) {
        // These stock activities link a charge to the attack, even though
        // it is owed only on a separate effect (e.g. stealing a life).
        patch.costs=action.costs.filter(c=>c.key!=="uses:"+itemId(item))
        patch.tags=patch.tags.filter(t=>t!=="limited")
        Object.assign(patch,{uses:0,usesRemaining:0,atWill:true,consumesResource:false})
    }
    if (enchanted?.key==="dwarven-thrower") {
        patch.reach=patch.range=5
        for (const part of attacks) part.reach=5
        if (enchanted.active) patch.srd={...action.srd,throwRange:{normal:20,limit:60}}
    }
    if (ranged && property(item,"thr")) {
        patch.srd=thrownCost(actor,item,action,action.srd ?? {},info.npc)
        if (patch.srd.thrownPool) patch.costs=(patch.costs ?? action.costs).filter(c=>c.key!==patch.srd.thrownPool)
    } else if (stock) {
        patch.srd=npcProjectile(actor,stock,action.srd ?? {})
    } else if (ranged && property(item,"amm") && !(item.flags?.["rebreya-gen"]?.infusion?.mode==="repeating" && item.system.attuned)) {
        const ammunition=ammunitionFor(actor,info.items,item,action)
        if (ammunition && (info.character || ammunition.length)) {
            // Ammo is per actual shot. Other authored costs remain per activation.
            patch.costs=(patch.costs ?? action.costs).filter(c=>!ammunition.some(a=>a.key===c.key))
            patch.srd={...action.srd,ammunition,normalRange:action.srd?.normalRange ?? action.range}
            if (ammunition.some(a=>a.magic)) patch.srd.magicAmmo=true
            if (ammunition.some(a=>a.payload)) patch.srd.preparedAmmo=true
            if (!action.srd?.normalRange) patch.range=Math.max(action.range,
                (Number(item.system.range?.long)||0)*feetPerUnit(item.system.range?.units))
        }
    }
    if (item.system.identifier?.startsWith("vicious-") && info.origins?.has(item) && item.system.magicAvailable!==false) {
        const critical=rows(item.system.activities).find(a=>a.type==="attack" && !a.disabled && a.damage?.critical?.bonus)
        const formula=critical?.damage.critical.bonus
        if (formula && checkedFormula(formula)) patch.srd={...action.srd,...patch.srd,natural20:formula}
    }
    if (bow) patch.srd={...action.srd,...patch.srd,archeryBracers:bow}
    // Standard SRD +1/+2/+3 weapons already include the bonus in the imported roll.
    // Keep the amount available for a local correction when a field suppresses it.
    const bonus=Number(item.system.magicalBonus)
    if (!enchanted && bonus>0 && item.system.magicAvailable!==false && property(item,"mgc") &&
        typeof item.system.identifier==="string" && item.system.identifier.replaceAll("-","")===item.system.type?.baseItem+String(bonus)) {
        patch.srd={...action.srd,...patch.srd,weaponBonus:bonus}
    }
    return makeAction(Action,action,attacks,patch)
}

function secondWeapon(actor, item, action, mainHand, Action) {
    const dex = mod(actor, "dex")
    const str = mod(actor, "str")
    const ability = property(item, "fin") ? Math.max(dex, str) : str
    const penalty = knows(actor, "two-weapon-fighting") ? 0 : Math.max(0, ability)
    const part = changePart(action.attacks[0], ["offhand"], 0, -penalty)
    part.tags = part.tags.filter(t => t !== "lightMain" && t !== "extraAttack")
    return makeAction(Action, action, [part], { id: action.id + "-offhand-" + mainHand, actionSlot: "bonus",
        srd: { ...action.srd, mainHand },
        tags: part.tags, name: item.name + " (вторая рука)" })
}

/** Only this boundary reads documents. All dispatch during combat uses copied values and item IDs. */
export function applyEquipment(actor, document, known, Action, origins, proficiency, items=rows(document.items),originKeys) {
    origins ??= deviceSources(items).origins
    const system = document.system ?? {}
    const srd = actor.srd
    const bypass = ["dr","di","dv"].map(key=>[key, rows(system.traits?.[key]?.bypasses)])
    const bypassBy=tag=>Object.fromEntries(bypass.map(([key,list])=>[key,list.includes(tag)]))
    srd.magicBypass = bypassBy("mgc")
    for (const tag of ["ada","sil"]) {
        if (bypass.some(([,list])=>list.includes(tag))) (srd.materialBypass ??= {})[tag]=bypassBy(tag)
    }
    importChecks(actor,system,!!originKeys?.size)
    const armor = items.filter(i => i.type === "equipment" && equipped(i))
    const shields=armor.filter(i=>i.system.type?.value==="shield")
    const shield=shields.length>0
    if (known.has("protection")) srd.shield=shield
    if (known.has("rage")) srd.heavyArmor=armor.some(i=>i.system.type?.value==="heavy")
    const worn=armor.filter(i=>["light","medium","heavy"].includes(i.system.type?.value))
    const armored=srd.armored=worn.length>0
    const ac=system.attributes?.ac
    const prepared=statValue(ac?.value,null)!=null
    const fixed=fixedArmorClass(ac)
    if (prepared && !fixed && ac.min>0) srd.armorFloor=statValue(ac.min,0)
    srd.wingOpenings=worn.some(i=>i.flags?.["rebreya-gen"]?.wingOpenings===true)
    if (armored) {
        if (worn.some(i=>untrained(document,i))) srd.untrainedArmor=true
        // A prepared Actor selects one armor and one shield. Raw totals use
        // the same order and maximum as equipmentAC in the adapter.
        const selected=prepared ? ac.equippedArmor ?? worn[0] : worn.findLast(i=>armorValue(i)>0)
        const formula=ac?.activeFormula?.formula ?? ac?.formula
        const usesArmor=!fixed && (!prepared || (formula ? formula.includes("@attributes.ac.armor") :
            !ac.calc || ac.calc==="armored" || ac.calc==="default"))
        const bonus=armorEnchantment(selected)
        if (bonus && usesArmor) srd.magicArmor=bonus
        srd.metalArmor=worn.some(isMetal)
        srd.stopCritical=worn.some(i=>property(i,"ada") && i.system.magicAvailable!==false)
        srd.noisyArmor=worn.some(i=>property(i,"stealthDisadvantage"))
    }
    if (shield) {
        if (shields.some(i=>untrained(document,i))) srd.untrainedShield=true
        srd.carriesShield=true
        let full=0, ordinary=0
        for (const i of prepared ? [ac.equippedShield ?? shields[0]] : shields) {
            const value=armorValue(i,2) || 2
            full=Math.max(full,value)
            ordinary=Math.max(ordinary,value-armorEnchantment(i))
        }
        srd.shieldBonus=full
        if (!fixed && full!==ordinary) srd.magicShield=full-ordinary
        srd.metalShield=armor.some(i=>i.system.type?.value==="shield" && isMetal(i))
    }
    if (known.has("defense")) {
        const included = transfer(known.get("defense"), "system.attributes.ac.bonus")
        actor.AC += Number(armored) - Number(included)
    }
    const weapons=new Map(),inactive=new Set()
    for(const item of items) {
        if(item.type!=="weapon") continue
        const id=itemId(item)
        if (availableWeapon(item)) weapons.set(id,item)
        else if (id) inactive.add(id)
    }
    if (inactive.size) actor.actions=actor.actions.filter(a=>!inactive.has(a.sourceId))
    if (weapons.size && document.type==="npc") srd.unarmedAttacks=1
    else if (weapons.size && document.type==="character") {
        srd.unarmedAttacks=actor.actions.find(a=>a.tags.includes("extraAttack") && a.type==="attack")?.attackCount ?? 1
    }
    if (weapons.size) srd.heldObjects=[...weapons.values()].filter(i=>!intrinsicWeapon(i))
        .map(i=>heldObject(i,property(i,"two")))
    for (const item of armor) {
        if (["rod","wand"].includes(item.system.type?.value))
            (srd.heldObjects ??= []).push(heldObject(item))
    }
    const rank = ["tiny","sm","med","lg","huge","grg"].indexOf(system.traits?.size)
    if (rank>=0) srd.sizeRank=rank
    if (knows(actor,"martial-arts")) srd.martialArts = !shield && !armored
    refreshHands(actor)
    const melee = [...weapons.values()].filter(i => i.system.type?.value?.endsWith("M") && !isUnarmed(i))
    if (known.has("shillelagh")) {
        const wood=new Set(melee.filter(i=>{
            const material=i.system.material?.value ?? i.system.material
            return ["club","quarterstaff"].includes(i.system.type?.baseItem) &&
                (!material || typeof material!=="string" || ["wood","wooden","oak","ash","yew"].includes(material.toLowerCase()))
        }).map(itemId))
        const best=actor.actions.filter(a=>wood.has(a.sourceId) && a.type==="attack" && isWeapon(a) &&
            !a.disabled && !isRanged(a) && a.actionSlot==="action")
            .sort((a,b)=>b.averageDamage-a.averageDamage || b.attackBonus-a.attackBonus)[0]
        srd.shillelagh=best?.sourceId
    }
    const pact = known.has("pact-of-the-blade") && ([...weapons.values()].find(i => i.flags?.dnd5e?.pactWeapon && !isUnarmed(i)) ?? melee[0])
    if (pact) srd.pactWeapon=itemId(pact)
    const paired=originKeys?.has("dual-wielder")
    const light = shield || document.type==="npc" && actor.actions.some(action=>action.components?.length) ? [] :
        melee.filter(i => paired?!property(i,"two"):property(i,"lgt"))
    if (light.length === 1 && (light[0].system.quantity ?? 1) < 2) light.length = 0
    const appliedDueling = known.has("dueling") && (transfer(known.get("dueling"), "system.bonuses.mwak.damage")
        || Number(rollBonus(system,"mwak","damage")) === 2)
    const info = {
        items, origins, character:document.type==="character", npc:document.type==="npc", light, shield, pact: pact && itemId(pact),
        bracers:archeryBracers(armor,origins,transfer,rows,document),proficiency,
        archery: known.has("archery") && !transfer(known.get("archery"), "system.bonuses.rwak.attack")
            && Number(rollBonus(system,"rwak","attack")) !== 2,
        dueling: known.has("dueling") && !appliedDueling,
        removeDueling: appliedDueling
    }
    const bonus = []
    const rangedItems=new Set(actor.actions.filter(a=>a.type==="attack" && isRanged(a)).map(a=>a.sourceId))
    actor.actions = actor.actions.map(action => {
        if (action.type !== "attack" || !isWeapon(action) || action.actionSlot!=="action" && !info.npc) return action
        if (action.tags.includes("basic-unarmed") && known.has("martial-arts")) {
            const strike=monkAttack({actor,action:{},key:"basic-unarmed"})
            return new Action({...action,...strike,attacks:action.attacks.map(part=>({...part,...strike}))})
        }
        const item = weapons.get(action.sourceId)
        if (!item) return action
        const next = prepareWeapon(actor, info, item, action, Action)
        if (action.actionSlot!=="action") return next
        const enchantment=next.srd?.weaponEffect
        if (enchantment?.giant) info.hammer=action.sourceId
        if (enchantment?.key==="berserker-axe" || enchantment?.key==="vorpal-sword")
            equipEdge(actor,document,item,enchantment)
        if (enchantment?.mismatch) srd.coverage?.push({name:item.name,available:true,status:"partial",
            reason:"У связанного действия изменена цена. Особый эффект отключён."})
        if (enchantment?.waveId || enchantment?.throwId)
            bonus.push(specialAttack(actor,item,next,Action,document,enchantment))
        if (enchantment?.active && enchantment.key==="scimitar-of-speed") {
            const tags=next.tags.filter(t=>t!=="extraAttack" && t!=="lightMain")
            bonus.push(makeAction(Action,next,[{...next.attacks[0],tags}],{id:next.id+"-speed",actionSlot:"bonus",
                name:item.name+" (быстрая атака)",tags:[...tags,"speedAttack"]}))
        }
        if (enchantment?.formula && enchantment.coat) {
            const activity=rows(item.system.activities).find(a=>itemId(a)===enchantment.coat)
            bonus.push(new Action({id:action.sourceId+"-"+enchantment.coat,name:item.name+" (покрыть ядом)",
                type:"srd",sourceId:action.sourceId,sourceName:item.name,sourceUuid:action.sourceUuid,actionSlot:"action",
                range:0,tags:["magicItem"],srd:{key:"coat-venom",heldId:action.sourceId,magical:true,device:true},
                costs:activityCosts(item,activity,document,rows(activity.consumption.targets),text=>text)}))
        }
        if (enchantment?.formula && enchantment.key==="flame-tongue") {
            bonus.push(new Action({id:next.id+"-ignite",name:item.name+" (командное слово)",type:"srd",
                sourceId:action.sourceId,sourceName:item.name,sourceUuid:action.sourceUuid,actionSlot:"bonus",range:0,
                tags:["magicItem"],srd:{key:"flame-tongue",heldId:action.sourceId}}))
        }
        if (next.srd?.throwRange && !rangedItems.has(action.sourceId)) {
            bonus.push(prepareThrow(actor,item,next,Action,info.npc))
            rangedItems.add(action.sourceId)
        }
        if (light.includes(item)) {
            for (const main of light) {
                if (main !== item || (item.system.quantity ?? 1) > 1) {
                    bonus.push(secondWeapon(actor, item, next, itemId(main), Action))
                }
            }
        }
        return next
    }).concat(bonus)
    if (shield && !srd.shield && !srd.features?.protection &&
        actor.actions.some(a=>a.srd?.ammunition && a.tags.includes("twoHanded"))) {
        // Removing a magical shield may change more than AC. Only opt in
        // characters whose whole shield can be represented by this switch.
        const worn=shields[0]
        const ordinary=info.character && shields.length===1 && !srd.untrainedShield && srd.shieldBonus===2 &&
            !property(worn,"mgc") && !worn.system.magicalBonus && !worn.system.rarity &&
            !rows(worn.effects).some(e=>!e.disabled)
        if (info.npc || ordinary) srd.archerShield={bonus:srd.shieldBonus,metal:srd.metalShield,
            ...(ordinary && {fallbackOnly:true})}
    }
    importDevices(actor, document, items, Action, origins,originKeys)
    if (info.hammer) holdHammer(actor,info.hammer,document)
}

/** Only the first damage component of a two-handed melee attack calls this. */
export function equipmentDamageRoll(roller, formula, critical = false) {
    const total = formulaValue(formula, { critical, die: sides => {
        const first = roller.die(sides)
        return first <= 2 ? roller.die(sides) : first
    } })
    if (!Number.isFinite(total)) throw new Error("Не поддерживается формула " + formula)
    return Math.max(0, Math.floor(total))
}

export const drainsLife = (actor,action) => knows(actor,"lifedrinker") && action.tags.includes("pact-weapon")
export const addsRadiance = (actor,action,part) => knows(actor,"radiant-strikes") && !isRanged(action) &&
    !part.damageParts.some(p => p.type === "radiant" && /\b1?d8\b/i.test(p.formula) || /d8\s*\[radiant\]/i.test(p.formula))

function weaponDamage(ctx, details) {
    const { action, attackPart = action, target }=details
    const {actor}=ctx
    if (!isWeapon(action) && !isWeapon(attackPart)) return []
    const parts = []
    const weapon=action.srd?.weaponEffect
    if (weapon) {
        const extra=weaponRider(actor,action,attackPart,target,ctx.state)
        if (extra && (!extra.staff || staffStrike(ctx,details,weapon))) {
            parts.push(extra)
            if (weapon.key==="giant-slayer" && !save({...ctx,action},target,"str",weapon.dc,{knockProne:true}))
                applyCondition(ctx,target,"prone",action)
        }
    }
    if (drainsLife(actor,action)) {
        parts.push({ type: "necrotic", formula: String(Math.max(1, mod(actor, "cha"))) })
    }
    if (addsRadiance(actor,action,attackPart)) {
        parts.push({ type: "radiant", formula: "1d8" })
    }
    return parts
}

export function grapple(ctx, target) {
    const { actor } = ctx
    if (!nearby(ctx, actor, target, 5)) return
    if (!grappleContest(ctx,actor,target)) return
    if (!held(actor,target)) {
        if (!applyCondition(ctx,target,"grappled")) return
        actor.srdHold = attach(ctx,target,{key:"grapple",condition:"grappled",remaining:Infinity,
            onDetach(turn) {
                delete actor.srdHold
                releasePin(turn,actor)
                if(actor.srd?.origins)choke(turn,actor,target)
            }})
        return
    }
    if(actor.srd?.origins && rebreyaPin(ctx,target))return
    const links = []
    for (const victim of [actor, target]) {
        if (!applyCondition(ctx, victim, "restrained")) continue
        links.push(attach(ctx, victim, { key: "grappler", condition: "restrained", remaining: Infinity }))
    }
    actor.srdPin = { target, links }
}

function releasePin(ctx, actor) {
    if (!actor.srdPin) return
    for (const entry of actor.srdPin.links) detach(ctx,entry)
    delete actor.srdPin
}

function checkHold(ctx, holder) {
    if (holder.srdTendrils) for (const e of holder.srdTendrils) {
        if (!ctx.sim.canAct(holder) || e.target.dead || !held(holder,e.target) ||
            !nearby(ctx,holder,e.target,e.reach)) detach(ctx,e)
    }
    const second=holder.srdSecondHold
    if (second && (second.target.dead || !held(holder,second.target) || !ctx.sim.canAct(holder) ||
        !nearby(ctx,holder,second.target,second.reach))) detach(ctx,second)
    const target = holder.srdHold?.target ?? holder.srdPin?.target
    if (!target) return
    if (held(holder,target) && !target.dead && ctx.sim.canAct(holder) && nearby(ctx,holder,target,holder.srdHold?.reach ?? 5)) return
    if (holder.srdHold) detach(ctx,holder.srdHold)
    releasePin(ctx,holder)
}

function createPactWeapon({actor,action}) {
    if (actor.srd.pactWeapon || actor.srd.handsFull || actor.srdHold) return
    const ability=actor.abilityMods.dex>actor.abilityMods.str?"dex":"str"
    const modifier=actor.abilityMods[ability]
    const id=action.id+"-pact"
    const name=ability==="dex"?"Рапира":"Длинный меч"
    const tags=["weapon","weaponAttack","mwak","melee","attack","pact-weapon","magicWeapon",ability]
    if (knows(actor,"thirsting-blade")) tags.push("extraAttack")
    const data={id,sourceId:id,sourceName:action.name,name:name+" ("+action.name+")",img:action.img,
        type:"attack",actionSlot:"action",reach:5,range:5,tags,
        attackBonus:actor.proficiencyBonus+modifier,damageType:ability==="dex"?"piercing":"slashing",
        damageFormula:"1d8"+(modifier<0?"":"+")+modifier,attackCount:knows(actor,"thirsting-blade")?2:1}
    actor.srd.pactWeapon=id
    actor.srd.createdPact=id
    ;(actor.srd.heldObjects ??= []).push({sourceId:id,name,weight:ability==="dex"?2:3,metal:true})
    refreshHands(actor)
    actor.actions.push(new action.constructor(data))
}

function shillelagh(ctx) {
    const { actor } = ctx
    const source = actor.srd.shillelagh
    if (!source) return
    const prior = effect(actor, "shillelagh")
    if (prior) detach(ctx, prior)
    const originals = new Map()
    actor.actions = actor.actions.map(action => {
        if (action.sourceId !== source || !isWeapon(action) || isRanged(action) || action.type!=="attack") return action
        const ability=action.tags.includes("dex")?"dex":"str"
        const gain=Math.max(0,(ctx.action.srd.castMod ?? actor.srd.mod)-(actor.abilityMods[ability] ?? 0))
        const casting=ctx.action.srd.castAbility ?? actor.srd.ability
        const imbued=tags=>gain && casting ? tag(tags.filter(t=>t!==ability),casting,"magicWeapon") : tag(tags,"magicWeapon")
        const attacks = action.attacks.map(part => {
            const damageParts=part.damageParts.map((piece,index)=>{
                if (index) return piece
                const base=piece.formula.replace(/\b1?d[468]\b/i,"1d8")
                const formula=gain && !action.tags.includes("offhand") ? "("+base+")+"+gain : base
                return {...piece,formula}
            })
            return { ...part, attackBonus:part.attackBonus+gain, tags: imbued(part.tags),
                damageParts, damageFormula: damageParts.map(p => p.formula).join(" + ") }
        })
        const updated = makeAction(action.constructor, action, attacks, { tags: imbued(action.tags) })
        originals.set(updated, action)
        return updated
    })
    if (originals.size) attach(ctx, actor, { key: "shillelagh", remaining: 10, onDetach() {
        actor.actions = actor.actions.map(action => originals.get(action) ?? action)
    } })
}

export function castEquipment(ctx, targets, candidates=targets) {
    const key = keyOf(ctx.action)
    if (key === "grappler" && targets[0]) {
        const pin=held(ctx.actor,targets[0])
        if (pin) grapple(ctx,targets[0])
        else {
            const victim=guardTarget(ctx,targets[0],ctx.action,()=>candidates)
            if (victim) {
                endConcealment(ctx,true)
                grapple(ctx,victim)
            }
            ctx.sim.finishAttackAction(ctx,victim)
        }
    }
    if (key==="healers-kit") {
        const [ally]=targets
        ally.lifeState="stable"
        ally.deathFailures=ally.deathSuccesses=0
        if(ctx.actor.srd?.origins)stabilizeWithKit(ctx,ally)
    }
    if (key==="antitoxin") attach(ctx,ctx.actor)
    if (key==="coat-venom") coatVenom(ctx)
    if (ctx.action.srd.activeItem) activateItem(ctx)
    if (key==="adjust-hood") toggleHood(ctx.actor,ctx.action)
    if (toggledGear(key)) toggleMovement(ctx)
    if (key==="drink-potion") drinkPotion(ctx)
    if (key === "pact-of-the-blade") createPactWeapon(ctx)
    if (key === "shillelagh") shillelagh(ctx)
    return true
}

export function equipmentEvent(ctx, phase, details = {}) {
    const { actor } = ctx
    if (phase==="drop" && actor.dead && actor.srd?.createdPact) {
        actor.actions=actor.actions.filter(a=>a.sourceId!==actor.srd.createdPact)
        delete actor.srd.pactWeapon
        actor.srd.heldObjects=actor.srd.heldObjects.filter(o=>o.sourceId!==actor.srd.createdPact)
        delete actor.srd.createdPact
        refreshHands(actor)
    }
    if (phase==="drop" && actor.dead && actor.ringContributors) {
        const element=actor.srd?.elementalKind
        for (const holder of actor.ringContributors) {
            if (holder.srd?.elementalRings?.[element]!==false) continue
            empowerRing(holder,element)
            ctx.sim.log(ctx.state,holder.name+" — открыты дополнительные заклинания кольца стихий")
        }
        delete actor.ringContributors
    }
    if (phase==="attackMode" && ctx.state.options.useAdvantage!==false) {
        const other=details.target
        if (other.srd?.elementalKind && actor.srd?.elementalRings?.[other.srd.elementalKind]!==undefined) details.mode.advantage=true
        if (actor.srd?.elementalKind && other.srd?.elementalRings?.[actor.srd.elementalKind]!==undefined) details.mode.disadvantage=true
    }
    if (phase === "attack") return weaponDamage(ctx, details)
    if (phase === "start") {
        actor.srdOffhandReady=false
        if (actor.srd?.frostBrands?.length) drawFrostBrand(ctx)
    }
    if (phase==="start" && actor.srdDropped?.size) recoverObject(ctx)
    if (phase === "attackMode" && knows(actor, "grappler") && ctx.state.options.useAdvantage !== false &&
        held(actor, details.target)) details.mode.advantage = true
    if (["start","move","end","drop"].includes(phase)) {
        if (actor.srdHold || actor.srdPin || actor.srdTendrils) checkHold(ctx,actor)
        for (const e of actor.srdEffects ?? []) if (e.key==="grapple") checkHold(ctx,e.actor)
    }
}
