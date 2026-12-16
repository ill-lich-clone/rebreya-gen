import {stayAwake,leaveDying} from "../origins/dying.mjs"
import {maskLamps} from "./lantern.mjs"
import {rebaseSight} from "./vision-items.mjs"
import {retainedSpell} from "./ability-items.mjs"
import {pauseSize,resize} from "./size-change.mjs"
import {changedBody,joinShapes,leaveShapes} from "./form-groups.mjs"
import {chosenForm,druidLevel,formPosition,returnPosition,restoreVolume,smallerBody} from "./beast-forms.mjs"
import { formChecks } from "./checks.mjs"
import {instantiate,profileFor} from "./summon-catalog.mjs"
import {rollNpcStocks} from "../combat/monster-ammunition.mjs"
import { checkFlight, onFlightEnd } from "./flight.mjs"
import { resetMovement,refreshMovement,spellSlow } from "./movement-effects.mjs"
import {blockedByMoon} from "./moving-fields.mjs"
import { attach, canSpeakCommand, detach, effect, interruptCountercharm, nearby, releaseGrips, releaseStomach, knows } from "./core.mjs"

const names={
    baboon:"Бабуин",mastiff:"Мастиф",wolf:"Волк","black-bear":"Чёрный медведь","brown-bear":"Бурый медведь",
    "giant-elk":"Гигантский лось","giant-ape":"Гигантская человекообразная обезьяна",
    "giant-spider":"Гигантский паук","giant-centipede":"Гигантская многоножка",
    "giant-wasp":"Гигантская оса","giant-scorpion":"Гигантский скорпион",
    rhinoceros:"Носорог",elephant:"Слон",rat:"Крыса"
}
export const formLabel=p=>names[p.key] ?? p.name

function beast(ctx,p,id,team=ctx.actor.team) {
    const actor=instantiate(ctx.actor.constructor,p,id,team)
    actor.name=formLabel(p)
    delete actor.summonProfile
    return actor
}


// The actor keeps its own currency and inventory. Creature-only pools go
// away with the body, but class resources spent in that body stay spent.
function bodyResources(ctx,target,body,original,retains) {
    original.initialAmmo=target.initialAmmo
    original.pools=target.pools
    if (body.srd?.ammoKinds?.length) rollNpcStocks(ctx.state,ctx.state.ammoRng,[body])
    target.initialAmmo=body.initialAmmo
    if (!retains) {
        target.pools=body.pools
        return
    }
    const special=Object.keys(body.pools)
    if (!special.length) return
    target.pools={...original.pools,...body.pools}
    const used=target.pools
    return ()=>{
        for (const key of Object.keys(original.pools)) {
            if (!special.includes(key) && original.pools[key]!==used[key]) original.pools[key]=used[key]
        }
    }
}
function occupied(candidate, other) {
    if (other.dead || other.excluded || !other.position) return false
    const dx = candidate.position.x - other.position.x
    const dy = candidate.position.y - other.position.y
    return dx < other.size.width && dx > -candidate.size.width && dy < other.size.height && dy > -candidate.size.height
}

// A cast only adds occupants. Continue the same search after each placement.
function* placements(ctx, data, center) {
    const { state, actor } = ctx
    if (!center?.position || !actor.position) return
    const candidate = footprint(ctx, data)
    const range = ctx.action.range
    const bounds = state.scene?.bounds
    const span = Math.max(Math.abs(actor.position.x - center.position.x), Math.abs(actor.position.y - center.position.y))
    const reach = Math.ceil(span + range / (state.world?.grid?.feet || 5) + Math.max(actor.size.width, actor.size.height))
    const radius = bounds ? Math.min(reach, Math.ceil(Math.max(bounds.width, bounds.height))) : reach
    if (!Number.isFinite(radius)) return
    for (let distance = 0; distance <= radius; distance++) {
        for (let x = -distance; x <= distance; x++) {
            const stride = Math.abs(x) === distance ? 1 : 2 * distance
            for (let y = -distance; y <= distance; y += stride) {
                const position = { ...center.position, x: center.position.x + x, y: center.position.y + y }
                if (bounds && (position.x < bounds.x || position.y < bounds.y ||
                    position.x >= bounds.x + bounds.width || position.y >= bounds.y + bounds.height)) continue
                candidate.position = position
                if (!nearby(ctx, actor, candidate, range)) continue
                if (state.world) {
                    if (!state.world.canPlace(candidate, position, state.combatants) || !state.world.canSee(actor, candidate)) continue
                } else if (state.combatants.some(t => occupied(candidate, t))) continue
                yield position
            }
        }
    }
}


function footprint(ctx, data, id) {
    return { id, team: ctx.actor.team, size: data.size ?? {width:data.width,height:data.height}, depth:data.depth, creatureType: data.kind ?? "beast" }
}

function planBody(ctx,target) {
    if (!target.position || target.srdTight || blockedByMoon(ctx.state,target) || target.srdEffects?.some(e=>e.original?.actions)) return
    const form=chosenForm(ctx,target)
    if (!form) return
    const position=formPosition(ctx.state,target,form)
    return position ? {form,position} : smallerBody(ctx,target,form)
}

export function canTransform(ctx,target) {
    const plan=planBody(ctx,target)
    if (plan) (ctx.formPlans??=new Map()).set(target,plan)
    return !!plan
}

export function dismissSummon(ctx, target) {
    const summon = target.srdEffects?.find(e => e.summon)
    if (summon) detach(ctx, summon)
}


export {resize} from "./size-change.mjs"

export function wildBody({actor,action,state}) {
    const e=effect(actor,"wild-shape")
    if (!e?.form || e.id!==action.srd.link) return
    const old=e.original
    if (old.size.width<=actor.size.width && old.size.height<=actor.size.height && old.depth<=actor.depth ||
        returnPosition(state,actor,old)) return e
}

function retainShape(ctx,entry) {
    const {sim,state}=ctx,{target,action}=entry
    const unlimited=knows(target,"archdruid")
    if (!sim.canAct(target) || !unlimited && (!action.costs?.length ||
        !action.costs.every(c=>target.pools[c.key]>=c.cost))) return detach(ctx,entry)
    if (!unlimited) sim.payActionResources(target,action)
    entry.remaining=Math.floor(druidLevel(target)/2)*600
    sim.log(state,target.name+" продлевает Дикий облик")
}

function applyBody(target,body,original,retainsFeatures,mental,changing=false) {
    const fields = ["depth","weight","maxHP", "baseMaxHP", "hpAdjustment", "currentHP", "srdIncurable", "AC", "speed", "movement", "size", "abilityMods", "strength",
        "saveBonuses", "actions", "srd", "creatureType", "cr", "senses", "passivePerception", "stealth"]
    if (!retainsFeatures) fields.push("proficiencyBonus", "immunities", "resistances", "vulnerabilities", "conditionImmunities", "riders", "passiveEffects")
    for (const field of fields) {
        if (!changing) original[field]=target[field]
        target[field]=body[field]
    }
    if (target.srdBaseSight!=null) {
        if (!changing) original.senses={...original.senses,truesight:target.srdBaseSight}
        rebaseSight(target)
    }
    if (spellSlow(target)) {
        if (!changing) original.AC+=2
        target.AC-=2
    }
    if (!mental) return
    target.abilityMods={...body.abilityMods}
    const gear=original.srd?.itemScores
    target.srd.intelligence=gear?.int?.initial ?? original.srd?.intelligence ?? 10+2*(original.abilityMods.int ?? 0)
    for (const field of ["int","wis","cha"]) {
        const mod=target.abilityMods[field]=(original.abilityMods[field] ?? 0)-(gear?.[field]?.contribution || 0)
        target.saveBonuses[field]=(body.saveBonuses[field] ?? body.abilityMods[field])+mod-body.abilityMods[field]
    }
}

function replaceAnimal(ctx,target,{entry,form,position}) {
    if (entry.removed || entry.shapeGroup!==ctx.actor.srdShapeGroup) return false
    const body=beast(ctx,form,target.id,target.team)
    const scale=pauseSize(target)
    releaseGrips(ctx,target)
    resetMovement(target)
    target.position=position
    target.initialAmmo=body.initialAmmo
    target.pools=body.pools
    applyBody(target,body,entry.original,false,true,true)
    releaseStomach(ctx,target)
    formChecks(target,entry.original,body.abilityMods,false)
    entry.profile=form.key
    if (scale) resize(ctx,scale,scale.reduced)
    changedBody(ctx,entry)
    refreshMovement(target)
    checkFlight(ctx,target)
    if (entry.removed) return true
    if (ctx.state.world) ctx.state.visibilityDirty=true
    ctx.sim.emit(ctx.state,"transform",target,{form:body.name})
    return true
}

export function transform(ctx, target) {
    const plan=ctx.formPlans?.get(target) ?? planBody(ctx,target)
    if (!plan) return false
    if (plan.entry) return replaceAnimal(ctx,target,plan)
    const wild=ctx.key==="wild-shape"
    const {form,position}=plan
    const scale=pauseSize(target)
    const prior=target.position
    target.position=position
    if (target.srdViewing) detach(ctx,target.srdViewing)
    if (target.srdLamps) maskLamps(ctx,target,true)
    if (target.srdRingVeil) detach(ctx,target.srdRingVeil)
    const staff=effect(target,"shillelagh")
    if (staff) detach(ctx,staff)
    releaseGrips(ctx,target)
    const body = beast(ctx,form,target.id,target.team)
    const retainsFeatures = wild || ctx.key === "shapechange"
    const remaining = wild ? Math.floor(druidLevel(target)/2) * 600 : ctx.rule.rounds
    const wasAwake=!!target.awakeAtZero
    if(wasAwake)leaveDying(ctx,target)
    resetMovement(target)
    const original = {}
    if(wasAwake){
        original.lifeState=target.lifeState
        target.lifeState="active"
    }
    const reconcile=bodyResources(ctx,target,body,original,retainsFeatures)
    applyBody(target,body,original,retainsFeatures,retainsFeatures || ctx.key==="animal-shapes")
    releaseStomach(ctx,target)
    const bodyMods=body.abilityMods
    if (retainsFeatures) {
        for (const [ability, bonus] of Object.entries(original.saveBonuses)) {
            const training = bonus - (original.abilityMods[ability] || 0) - (original.srd?.itemSave || 0)
            target.saveBonuses[ability] = target.abilityMods[ability] + training
        }
        if (original.srd?.itemResistances?.length) {
            original.resistances=target.resistances
            target.resistances=target.resistances.filter(type=>!original.srd.itemResistances.includes(type))
        }
        if (original.srd?.itemImmunities?.length) {
            original.immunities=target.immunities
            target.immunities=target.immunities.filter(type=>!original.srd.itemImmunities.includes(type))
        }
        if (original.srd?.itemConditions?.length) {
            original.conditionImmunities=target.conditionImmunities
            target.conditionImmunities=target.conditionImmunities.filter(type=>!original.srd.itemConditions.includes(type))
        }
        const b=body.srd
        const gear=original.srd?.itemScores
        const loss=gear?.[original.srd?.ability]?.contribution || 0
        target.srd = { ...original.srd,kind:b.kind,monster:b.monster,demon:b.demon,species:b.species,identifier:b.identifier,
            sizeRank:b.sizeRank,skills:b.skills,strength:b.strength,ammoKinds:b.ammoKinds,elementalKind:b.elementalKind,
            wards:undefined, itemConditions:undefined, itemScores:undefined,
            ...(gear && {intelligence:gear.int?.initial ?? original.srd.intelligence,
                mod:original.srd.mod-loss,spellDC:original.srd.spellDC-loss}),
            // Retained spell attacks may still include Foundry's equipment bonus.
            warWands:original.srd?.wandInAttack ? [] : undefined,
            itemAC:0, itemSave:0, magicShield:0, magicArmor:0, armorFloor:0, retainedAC:0, retainedSave:0,
            itemResistances:undefined, itemImmunities:undefined, stopCritical:false, noisyArmor:false,
            elementalRings:undefined, holyAvengers:undefined, maceLights:undefined, powerGear:undefined, hammer:undefined, frostBrands:undefined, webWalker:b.webWalker,
            swim:body.movement.swim || 0, hover:b.hover, noBreath:b.noBreath, aquatic:b.aquatic, weight:undefined,
            load:undefined,carryingCapacity:undefined,overCapacity:false,
            untrainedArmor:false,untrainedShield:false,
            armored:false,heavyArmor:false,metalArmor:false,carriesShield:false,shield:false,shieldBonus:0,metalShield:false,
            shillelagh:undefined,pactWeapon:undefined,createdPact:undefined,wingOpenings:false,
            archerShield:undefined,handsFull:false,handsUsed:0,heldObjects:[] }
        target.actions.push(...original.actions.filter(a=>a.srd?.follow && a.srd.key!=="alter-self"))
        if (!wild || original.srd?.features?.["beast-spells"]) {
            for (const a of original.actions) {
                if (a.tags.includes("spell") && (!wild ||
                    a.srd && a.srd.druidSpell!==false && !a.srd.device && !a.srd.requiredMaterial &&
                    (!a.srd.material || original.srd?.features?.archdruid)))
                    target.actions.push(gear ? retainedSpell(a,gear) : a)
            }
        }
    }
    if (retainsFeatures || ctx.key==="animal-shapes")
        formChecks(target,original,bodyMods,retainsFeatures)
    if (scale) resize(ctx,scale,scale.reduced)
    const harmless=ctx.key==="polymorph" && target.team!==ctx.actor.team && !form.canFight
    if (harmless) (ctx.state.srdHarmless??=new Set()).add(target)
    const entry=attach(ctx,target,{form:true,profile:form.key,original,remaining,onDetach(next) {
        if (target.srdForm===entry) delete target.srdForm
        if(wasAwake)stayAwake(next,target)
        if (target.srdBaseSight!=null) rebaseSight(target)
        if (harmless) next.state.srdHarmless.delete(target)
        reconcile?.()
        releaseGrips(next,target)
        const ongoing=effect(target,"enlarge-reduce")
        const volume=ongoing?.volume ?? profileFor(entry.profile)
        // The form's original has already been restored by detach.
        if (ongoing?.base?.anchor && target.position===ongoing.base.anchor) target.position=ongoing.base.position
        if (target.position===position && prior!==position) target.position=prior
        if (ongoing) resize(next,ongoing,ongoing.reduced)
        restoreVolume(next.state,target,volume)
        if (target.srdLamps) maskLamps(next,target,false)
        releaseStomach(next,target)
        leaveShapes(entry)
        // The new body can start an ongoing spell too. Recover live controls
        // even if a different ongoing effect removed an action in the meantime.
        if (retainsFeatures) for (const e of next.state.srdEffects) {
            if (e.actor!==target || e.removed || !e.follow) continue
            if (!target.actions.includes(e.follow)) target.actions.push(e.follow)
            if (e.senses && !target.actions.includes(e.senses)) target.actions.push(e.senses)
        }
        if (next.state.world) next.state.visibilityDirty=true
    }})
    target.srdForm=entry
    if (ctx.state.srdCountercharms?.has(target) && !canSpeakCommand(target)) interruptCountercharm(ctx.state,target)
    if (ctx.key==="animal-shapes" || ctx.key==="giant-insect") joinShapes(ctx,entry)
    if (wild) {
        entry.onExpire=retainShape
        target.actions.push(new ctx.action.constructor({id:entry.id+"-end",name:"Дикий облик · Вернуться",
            type:"srd",actionSlot:"bonus",tags:["feature","revert-wild-shape"],
            srd:{key:"revert-wild-shape",link:entry.id}}))
    }
    onFlightEnd(ctx,entry)
    if (target.flying || target.srdClimbing) checkFlight(ctx,target)
    if (entry.removed) return true
    if (ctx.state.world) ctx.state.visibilityDirty=true
    ctx.state.bardRosterSize = undefined
    ctx.sim.emit(ctx.state, "transform", target, { form: body.name })
    return true
}

export function appearAnimal(ctx,target,roll) {
    const data=profileFor(roll<=25?"rhinoceros":roll<=50?"elephant":"rat")
    const animal=beast(ctx,data,ctx.actor.id+"-wonder-"+ctx.state.combatants.length)
    // The first free top-left cell need not be the nearest space for a
    // creature occupying a fraction of a cell or several cells.
    let position, best=Infinity
    const feet=ctx.state.world?.grid?.feet || 5
    for (const candidate of placements({...ctx,actor:target},data,target)) {
        const ring=Math.max(Math.abs(candidate.x-target.position.x),Math.abs(candidate.y-target.position.y))
        if ((ring-Math.max(data.width,target.size.width,target.size.height))*feet>best) break
        animal.position=candidate
        const distance=ctx.sim.distance(ctx.state,animal,target)
        if (distance<best) { best=distance; position=candidate }
        if (best<=feet) break
    }
    if (!position) return ctx.sim.log(ctx.state,"Нет свободного места для животного")
    animal.position=position
    animal.team="neutral"
    animal.createdKind="wand-of-wonder"
    ctx.sim.addCombatant(ctx.state,animal,ctx.actor)
    animal.engaged=false
    delete animal.summonedById
}

export {teleport} from "./dimension-door.mjs"
