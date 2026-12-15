import {maySwallow,resistancePotion} from "../origins/alchemy.mjs"
import {resize,weaponBlows} from "./size-change.mjs"
import {raiseStrength,strengthSource,strengthBeforeLoss,strengthValue} from "./giant-strength.mjs"
import {resistsDamage} from "../combat/damage-traits.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {applyCondition,attach,canSee,effect,has} from "./core.mjs"
import {onFlightEnd} from "./flight.mjs"
import {srdRule} from "./rules.mjs"

const resistance=new Map([
    ["34YKlIJVVWLeBv7R","cold"],["8MPnSrvEeZhPhtTi","lightning"],["Jj4iFQQGvckx8Wsj","fire"],
    ["LBQWNqX6hZOKhQ8a","radiant"],["c0luemOP0iW8L23R","psychic"],["f5chGcpQCi1HYPQw","poison"],
    ["kKGJjVVlJVoakWgQ","force"],["xw99pcqPBVwtMOLw","necrotic"],["zBX8LLC2CjC89Dzl","thunder"],["zgZkJAyFAfYmyn11","acid"]
])
const effects=new Map([
    ["ctKfjHjk9gs9UtZI","haste"],["wNKYbKYwOHbA7SH8","bless"],["rTn4p9nJr4Aq2GPB","invisibility"],
    ["gTRFQLdVD1gsKtPi","growth"],["HY8duCwmvlXOruTG","diminution"],
    ["eTNc8XPtvZNe3yQs","fly"],["CAZMwFBWp9VC0ZCg","water-breathing"],["aMnWi1WXWpxRHq4r","climbing"]
])
const entries=xs=>Array.isArray(xs)?xs:xs?.contents ?? (xs?.values?[...xs.values()]:Object.values(xs??{}))

export function importDose(item,id,add) {
    const strength=strengthSource(item,id)
    const element=resistance.get(id),kind=strength?"giant-strength":element?"resist-"+element:effects.get(id)
    if (!kind) return false
    const s=item.system
    const drink=entries(s.activities).find(a=>["utility","heal"].includes(a.type))
    if (!drink || drink.disabled) return true
    const costs=entries(drink.consumption?.targets)
    if (costs.length>1 || costs.some(c=>c.type!=="itemUses" || c.target)) return true
    if (kind==="climbing" && (s.type?.value!=="potion" || s.magicAvailable===false ||
        (drink.id ?? drink._id)!=="tbj9v3KiTzZwBX2E" || drink.type!=="utility" || drink.activation?.type!=="action" ||
        Number(drink.activation.value)!==1 || Number(drink.duration?.value)!==1 || drink.duration.units!=="hour" ||
        drink.uses?.max || Number(costs[0]?.value)!==1)) return true
    const cost=Number(costs[0]?.value ?? 1)
    const remaining=Number(s.quantity ?? 1)*Number(s.uses?.max || 1)-Number(s.uses?.spent || 0)
    if (!Number.isSafeInteger(cost) || cost<1 || !Number.isSafeInteger(remaining) || remaining<cost) return true
    const sourceId=item.id ?? item._id
    const duration=Number(drink.duration?.value)*({round:1,minute:10,hour:600})[drink.duration?.units]
    add({id:sourceId+"-"+(drink.id ?? drink._id),sourceId,sourceName:item.name,sourceUuid:item.uuid,
        type:"srd",name:item.name,img:item.img,actionSlot:drink.activation?.type || "action",tags:["potion","magicItem"],
        range:0,srd:{key:"drink-potion",dose:{kind,element,...(strength?{strength}:{}),rounds:duration>0?duration:kind==="haste"?10:600}},
        costs:[{key:"quantity:"+sourceId,label:item.name,cost,remaining}]})
    return true
}

export function canDrink(actor,action) {
    if(action.srd.alchemy && !maySwallow(actor,action))return false
    const dose=action.srd.dose
    if (dose?.kind==="growth" || dose?.kind==="diminution") return !actor.srdTight && !effect(actor,"enlarge-reduce")
    if (dose?.strength) return dose.strength>strengthBeforeLoss(actor)
    if (dose?.kind==="bless" && actor.tempHP<10) return true
    return !!dose && !effect(actor,dose.kind) && !actor.activeEffects?.some(e=>e.kind===dose.kind) &&
        !(dose.kind==="invisibility" && has(actor,"invisible"))
}

function threatens(t,type) {
    return t.actions.some(a=>!a.disabled && a.executable!==false && (a.damageType===type ||
        a.damageParts?.some(p=>p.type===type) || a.srd?.key && srdRule(a.srd.key)?.damage===type))
}

// A blind search for an opponent on another level must not reveal it.
// Only evaluate a known pursuit route with a paid climb along the way.
function climbingValue({actor,state}) {
    if (!state.world || !actor.movement?.walk || actor.movement.climb || actor.flying ||
        actor.srd?.features?.["second-story-work"] || actor.srd?.wards?.climbingGloves || actor.srd?.webWalker) return 0
    let destination
    for (const contact of actor.memory?.values() ?? []) {
        if (contact.position.levelId===actor.position.levelId) return 0
        destination??=contact
    }
    destination??=actor.rally
    if (!destination?.position || destination.position.levelId===actor.position.levelId) return 0
    const steps=state.world.path(actor,destination,5,state.combatants)
    return steps.some(s=>s.ladder && s.cost>0) ? 12 : 0
}

export function drinkScore(ctx) {
    const {actor,state,action}=ctx
    const {element,kind,strength}=action.srd.dose
    if (kind==="climbing") return climbingValue(ctx)
    if (kind==="diminution") return 0
    if (kind==="growth") {
        const blows=weaponBlows(ctx,actor)
        return blows && state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
            !t.hidden && !t.dead && t.currentHP>0 && canSee(ctx,actor,t)) ? 6+blows*3 : 0
    }
    const benefit=strength && strengthValue(ctx,strength)
    if (strength && !benefit) return 0
    if (element && (state.options.useResistances===false || resistsDamage(actor,element))) return 0
    if (kind==="water-breathing") return state.world?.nearLiquid?.(actor,"water-breathing") ? 10 : 0
    if (kind==="invisibility") return actor.currentHP<=actor.maxHP/3 ? 12 : 0
    for (const t of state.combatants) {
        if (t.team===actor.team || t.team==="neutral" || t.engaged===false || t.hidden || t.dead || t.currentHP<=0 ||
            !canSee(ctx,actor,t)) continue
        if (strength) return 6+3*benefit
        if (element) {
            if (threatens(t,element)) return 16
            continue
        }
        if (kind==="fly") {
            if (!actor.movement?.fly && (t.position?.elevation ?? 0)>(actor.position?.elevation ?? 0)+5) return 13
            continue
        }
        return kind==="haste"?18:actor.tempHP<10?16:9
    }
    return 0
}

export function drinkPotion(ctx) {
    if(ctx.action.srd.alchemy)ctx={...ctx,action:resistancePotion(ctx.action,ctx.roller)}
    const {actor,action}=ctx
    const {kind,element,rounds:remaining}=action.srd.dose
    if (kind==="growth" || kind==="diminution") {
        const entry=attach(ctx,actor,{key:"enlarge-reduce",remaining:ctx.roller.die(4)*600})
        return resize(ctx,entry,kind==="diminution")
    }
    const data={key:kind,remaining,...action.srd.alchemy && {reagents:action.srd.reagents}}
    if (element) data.activeEffect={resistances:[element]}
    if (kind==="bless") {
        // The temporary HP belong to the potion, independently of any other Bless.
        data.key="potion-of-heroism"
        data.activeEffect={kind:"bless",casterId:"potion:"+action.sourceId,attackBonusFormula:"1d4",saveBonusFormula:"1d4"}
    }
    if (kind==="haste") {
        data.activeEffect={acBonus:2,dexSaveAdvantage:true,hastedWeaponAttack:true}
        data.onDetach=()=>{
            if (!actor.dead && actor.currentHP>0)
                actor.activeEffects.push({kind:"skip-turn",label:action.name,remainingRounds:1,durationRounds:1})
        }
    }
    if (kind==="fly") data.flyWalking=true
    if (kind==="climbing") (ctx.state.mobilityUsers??=new Set()).add(actor)
    const entry=attach(ctx,actor,data)
    if (action.srd.dose.strength) entry.onDetach=raiseStrength(actor,action.srd.dose.strength,ctx.state)
    if (kind==="bless") offerTemporaryHP(actor,10,entry)
    if (kind==="fly") onFlightEnd(ctx,entry)
    if (kind==="invisibility" && applyCondition(ctx,actor,"invisible")) entry.condition="invisible"
}
