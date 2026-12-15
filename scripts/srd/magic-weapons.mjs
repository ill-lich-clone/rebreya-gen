import {vorpalFate} from "./cursed-weapons.mjs"
import {specialWeapons,specialWeaponProfile} from "./weapon-action-profiles.mjs"
import {oathTarget} from "./marked-weapons.mjs"
import {castProfile,weaponRequirements,powerStaff} from "./cast-weapons.mjs"
import { source } from "../combat/item-origin.mjs"
import {checkedFormula,formulaValue} from "../combat/formula.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"

// Map an installed SRD 2014 item's ID to its secondary activity. Restrict the
// conversion to that exact activity so other authored actions remain independent.
const profiles=new Map()
function register(key,pairs) {
    for(const pair of pairs.split(/\s+/)) {
        const [id,rider,saveId]=pair.split("/")
        profiles.set(id,{key,rider,saveId})
    }
}
register("dragon-slayer",`MFd96UkSs5g9QO78/a8XgZTN0KQPRmamc S7TrIOlE600KIOUx/dJMWemgBZgMbudND
SXjs8JghAPBv7d6j/Ii4hYyOm2JbNc3TE feKHv3JUWZdSNKf0/zep9K2ugOoXi9s73 orHjq3XDPz4eXcov/tWAS8PJElukJ0kMI`)
register("giant-slayer",`F3rQcaZvElNEiudk/LUhQwym7xlIj3uSJ I5PWgE4IF40Iv9h4/pyfZl6LF9gpRxncA
YM6bZNmpync83VFa/iV0NKcP1qCn0Nklw ZLpj1bpnWlAFUEHE/aUiTK0NUu2QB61JJ jmSC8I5awCoxNVv7/dnd5eactivity100
nBFr5xTWeChM7xrb/Wpptd4MNJ1ZJOmR1 tTqixDDmzAfs995G/1R1nLwZsyGZLakMP xw2kL7Puwg4wfjW3/NQobq0yfYvud5Q26`)
register("holy-avenger",`FCxG64QUxsnF4Lis/k1SyyiaNeZ22K7fd ULL5nkyN3WzazI4l/pM417k0irAWBuqwj
bHbbIhbTzu4lYMRz/SCErGTJMGdNUFZ09 dZ9zWfhsIlabadKL/DrzUQpQqjYxANf5r kTxi62RTrrdrIBr9/KD1P4pdXDZN60uXn`)

register("flame-tongue",`CoUFHk5keIihsbYL/loujkp9Nh5q64dHk WWb4vAmh18sMAxfY/yxULLc5X4mfBzF5i Z9FBwEoMi6daDGRj/7buUzB3lbWgeEGPC
ducaFdrqwLZ0l3c7/RSFTnirvJePAFrle qVHCzgVvOZAtuk4N/hljsMttmY6XvlMfE`)
register("frost-brand","07R6JFioylOCpVoL DT02xK1DzxLNlVaI NmZMx2u6bHpRyGUa efluRemOguW2YeZY ykB6UKv5BuQnSRSL")
register("scimitar-of-speed","7wY0389wscheFkIa")
register("nine-lives-stealer",`2Lkub0qIwucWEfp3/dnd5eactivity100 9Mdes2tKt0cqsNTw/sFSTSSOvTZIlTaxs
BefbYlWbRYyy6R8s/DDFJPJHxO4hpJkLr OUGMoQYeJzxEcRvm/c7OxfMTmc5olDsea tFLmAPUDLxBY8jFO/52kldFCJtZsFmopV`)
register("dwarven-thrower","kvD4ElYCfCKpjDeg")
register("life-stealing",`902yxeFDwavpm6cv/rXta0GJfFQ1Kaz14 p01JzD9RpIOkJiqK/tppFD0iK7mJ9AKYp
sdHSbitJxgTX6aDG/TedE68TgKKdBwLMY sfegfmo59MHJg2YC/Otct9yMzjfFYqwhW wtctR6tCcYbQPiS0/CWAihMKs4f25qvEL`)
register("sharpness",`8MNDhKb1Q87QszOJ/VtVWAxEUk3kzDKAg QB4CFMTLR6JlD7Kq/Jd1o40IKHttO92Ao ZKyhkS8ud2NpV7ng/q3i57l0zxELku4X2`)

register("staff-of-withering","uHL99JKLUpTKAbz8/48P9wGkMbuzWOOQS/dnd5eactivity100")
register("oathbow","mGIwk9FwTAJB6qTn/D5yTXUwcRcP6znlD")
register("dagger-of-venom","7i4s9msZWpAw4Ynv//dnd5eactivity100")
register("mace-of-smiting","w56FIjFafs2rN6iK/AItO0vg7UJqWWDdP")
register("mace-of-disruption","m7RubLd1lUcMjYgY/A9ycW95JlC9lpKPF/dnd5eactivity100")
register("wounding",`JpwuGtFkfrGibQpP/Y58MGQ57f4jdOsYs/6qPNbABFHwqIACnt KJYqNZgdkRwPmPMl/RUsmZZ5pds5Ne5PI/Z406QcGzqA1mpETG
L4PxYPtYca283sju/3k60lSocT40gjL0w/VGzHv2W32QrKhT9Z SpbjbMMoJiva2zOa/sMuNK1s4Dtvl9KXq/dnd5eactivity100
pG6dddIcb9NmPrdt/uPvWgQrAZHbnZFr0/bl5kA8mU9ikJMBX7`)

register("vorpal-sword","3FNyS6DeCBZzFbqU/hLhkXaGxfKJMEaBe HokQ1loVJTFxt27u/yP86ieX9YNDpvpQJ I7cOsXsklWkzouHA/gchcMiaja9iHlRE9")
register("berserker-axe","dvNzJqb7vq6oJlA2/dnd5eactivity100 gwuffGC4JZ8BbStz/dnd5eactivity100 zSKorO6lwT7vs2uk/dnd5eactivity100")

const idOf=row=>row.id ?? row._id
const values=x=>x?.contents ?? (x?.values?[...x.values()]:Object.values(x ?? {}))
function dice(key,part) {
    if (!part) return
    let formula
    if (part.custom?.enabled) formula=part.custom.formula
    else {
        const n=Number(part.number),sides=Number(part.denomination)
        // In dnd5e 6.0.6 the stock 2014 Dragon Slayer secondary roll is 2d10
        // and the Holy Avenger entry has no denomination. Use the item text.
        if (key==="dragon-slayer" && n===2 && sides===10 && !part.bonus) return "3d6"
        if (key==="holy-avenger" && n===2 && !sides && !part.bonus) return "2d10"
        formula=n+"d"+sides+(part.bonus?" + "+part.bonus:"")
    }
    if (formula && checkedFormula(formula)) return formula
}

function qualified(actor,key) {
    if(key!=="holy-avenger" && key!=="dwarven-thrower" && key!=="staff-of-withering") return true
    return values(actor?.items).some(i=>{
        if (i.type==="feat") return (i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId)===
            "Compendium.dnd5e.classfeatures.Item.NqWyHE7Rpw9lyKWu"
        if (key==="staff-of-withering") return i.type==="class" &&
            ["cleric","druid","warlock"].includes(i.system.identifier) && i.system.levels>0
        if (key==="holy-avenger") return i.type==="class" && i.system.identifier==="paladin" && i.system.levels>0
        return i.type==="race" && /(?:^|-)dwarf$/.test(i.system.identifier)
    })
}

function linkedCharge(a) {
    const prices=values(a?.consumption?.targets)
    const [price]=prices
    return prices.length===1 && price.type==="itemUses" && !price.target && Number(price.value)===1 &&
        !a.uses?.max && !a.consumption?.scaling?.allowed
}

function nineLives(item,activities,extra,profile) {
    const s=item.system, {key,rider}=profile
    const attack=activities.find(a=>idOf(a)==="dnd5eactivity000" && a.type==="attack")
    const active=!!s.attuned && !!s.equipped && s.identified!==false && s.magicAvailable!==false
    const effect={key,active}
    // A user-priced primary is not the pack's one-charge link. Keep its
    // own cost, never debit it again for a death on that attack.
    if (linkedCharge(attack)) {
        effect.linkedCharge=true
        const dc=saveDC(extra,"con")
        if (active && extra?.type==="save" && !extra.disabled && linkedCharge(extra) &&
            dc) {
            effect.dc=dc
            effect.pool="uses:"+idOf(item)
        }
    }
    return {effect,skip:new Set(extra?.type==="save"?[rider]:[])}
}

function saveDC(row,ability) {
    const stat=row?.save?.ability
    const dc=Number(row?.save?.dc?.formula)
    if ((stat===ability || values(stat).includes(ability)) && Number.isSafeInteger(dc) && dc>0) return dc
}

function boundProfile(item,activities,profile,active) {
    const {key,rider,saveId}=profile
    const effect={key,active:!!(active && item.system.equipped)}
    const skip=new Set()
    function linked(id,type) {
        const row=id && activities.find(a=>idOf(a)===id && a.type===type)
        if (!row || !row.disabled && (values(row.consumption?.targets).length || row.uses?.max)) return
        skip.add(id)
        if (!row.disabled && effect.active) return row
    }
    const extra=linked(rider,"damage")
    const save=linked(saveId,"save")
    effect.formula=dice(key,extra?.damage?.parts?.find(p=>!p.base))
    effect.dc=saveDC(save,key==="mace-of-disruption"?"wis":"con")
    effect.magicBonus=Number(item.system.magicalBonus) || 0
    if (key==="oathbow" || key==="dagger-of-venom") {
        const primary=activities.find(a=>idOf(a)==="dnd5eactivity000" && a.type==="attack")
        if (key==="oathbow") {
            if (linkedCharge(primary)) {
                effect.linkedCharge=true
                effect.pool="uses:"+idOf(item)
            }
        } else {
            if (!values(primary?.consumption?.targets).length && !primary?.uses?.max) effect.linkedCharge=true
            const prepare=activities.find(a=>idOf(a)==="dnd5eactivity300" && a.type==="utility")
            if (prepare) skip.add(idOf(prepare))
            if (effect.dc && prepare && !prepare.disabled && linkedCharge(prepare)) {
                effect.formula=dice(key,save.damage?.parts?.find(p=>!p.base))
                effect.coat=idOf(prepare)
            }
        }
    }
    if (key==="mace-of-smiting") {
        // The pack also contains a +3 duplicate meant exclusively for constructs.
        const alt=linked("1qqFEwFQEF8u9w08","attack")
        if (alt) {
            const part=alt.damage?.parts?.[0]
            const bonus=Number(alt.attack?.bonus)
            const damage=String(part?.bonus ?? "").match(/^@mod\s*\+\s*(\d+)$/)
            if (Number.isFinite(bonus) && damage && !part.custom?.enabled && Number(part.number)===1 &&
                Number(part.denomination)===6 && alt.damage.parts.length===1) {
                effect.construct={bonus,damage:Number(damage[1])-effect.magicBonus}
            } else skip.delete(idOf(alt))
        }
    }
    return {effect,skip}
}

function chargeProfile(item,activities,profile) {
    const {effect,skip}=profile
    const power=effect.key==="staff-of-power"
    const primary=activities.find(a=>idOf(a)==="dnd5eactivity000" && a.type==="attack")
    if (linkedCharge(primary)) effect.linkedCharge=true
    function linked(id,type) {
        const row=activities.find(a=>idOf(a)===id && a.type===type)
        if (!row) return
        skip.add(id)
        if (!row.disabled && linkedCharge(row)) return row
    }
    const extra=linked(power?"ahU6uTAGGEVFyPfz":"48P9wGkMbuzWOOQS","damage")
    if (!power) effect.dc=saveDC(linked("dnd5eactivity100","save"),"con")
    if (effect.active && linkedCharge(primary) && (power || effect.dc) && extra) {
        effect.formula=dice(effect.key,extra.damage?.parts?.find(p=>!p.base))
        effect.pool="uses:"+idOf(item)
    }
    return profile
}

export const cursedAxe=i=>i.type==="weapon" && i.system?.equipped && i.system.attuned &&
    i.system.magicAvailable!==false && i.system.identified!==false && profiles.get(source(i))?.key==="berserker-axe"

export function weaponProfile(item,actor,activities) {
    const id=source(item)
    if (specialWeapons.has(id)) return specialWeaponProfile(id,item,actor,activities,{dice,linkedCharge,values,saveDC})
    if (weaponRequirements.has(id)) {
        const profile=castProfile(id,item,actor,activities,linkedCharge,values)
        return id===powerStaff ? chargeProfile(item,activities,profile) : profile
    }
    const profile=profiles.get(id)
    if (!profile) return
    const {key,rider}=profile,s=item.system
    const blade=key==="life-stealing" || key==="sharpness"
    const active=s.identified!==false && s.magicAvailable!==false &&
        (blade ? s.equipped && !!s.attuned : s.attunement!=="required" || !!s.attuned) && qualified(actor,key)
    const extra=rider && activities.find(a=>idOf(a)===rider)
    if (key==="nine-lives-stealer") return nineLives(item,activities,extra,profile)
    if (key==="wounding" || key==="mace-of-disruption" || key==="mace-of-smiting" ||
        key==="oathbow" || key==="dagger-of-venom") return boundProfile(item,activities,profile,active)
    const effect={key,active}
    const skip=new Set()
    if (key==="staff-of-withering") return chargeProfile(item,activities,{effect,skip})
    if (key==="berserker-axe" || key==="vorpal-sword") {
        const axe=key==="berserker-axe"
        effect.active=!!(active && s.equipped && s.attuned)
        effect.magicBonus=Number(s.magicalBonus) || 0
        if (extra?.type===(axe?"save":"damage")) {
            skip.add(rider)
            if (values(extra.consumption?.targets).length || extra.uses?.max) effect.mismatch=true
            else if (effect.active && !extra.disabled) {
                if (axe) effect.dc=saveDC(extra,"wis")
                else effect.formula=dice(key,extra.damage?.parts?.find(p=>!p.base))
            }
        }
        return {effect,skip,primary:"dnd5eactivity000"}
    }
    if (key==="dwarven-thrower") {
        skip.add("nrzlvqGr1Iv0fAa0")
        skip.add("KNkfMHvoRKvrWQbV")
    }
    if (key==="frost-brand") {
        const base=activities.find(a=>idOf(a)==="dnd5eactivity000")
        const costs=values(base?.consumption?.targets)
        const [cost]=costs
        if (Number(s.uses?.max)===1 && costs.length===1 && cost.type==="itemUses" &&
            !cost.target && Number(cost.value)===1 && !base?.consumption?.scaling?.allowed) effect.extinguish=true
    }
    if (blade && extra?.type!=="damage") return
    if (extra && !extra.disabled && (values(extra.consumption?.targets).length || extra.uses?.max)) return
    if (rider) skip.add(rider)
    if (extra && !extra.disabled && active) {
        effect.formula=dice(key,extra.damage?.parts?.find(p=>!p.base))
        if (key==="giant-slayer") effect.dc=Number(extra.save?.dc?.formula) || 15
    }
    return {effect,skip}
}

export const bladeLight=(actor,sourceId)=>actor?.srdEffects?.find(e=>!e.removed && e.key==="flame-tongue" && e.heldId===sourceId)

export function magicInReach(state,actor,target) {
    return !state?.srdAntimagic?.size || !antimagicAt(state,actor) && !antimagicAt(state,target)
}

// Resolve temporary adjustments on the part being rolled. Reactions and
// successive hits can be against different targets with the same weapon.
export function weaponStrike(state,actor,action,part,target) {
    const data=action.srd.weaponEffect
    if (!data.active) return part
    const suppressed=!magicInReach(state,actor,target) ||
        data.key==="berserker-axe" && actor && actor.srd?.berserkerAxe?.id!==action.sourceId
    if (!suppressed && data.key==="vorpal-sword") return {...part,vorpal:true}
    const adjust=suppressed ? {bonus:-(data.magicBonus ?? 0),damage:-(data.magicBonus ?? 0)} :
        (target.srd?.kind || target.creatureType)==="construct" && data.construct
    if (!adjust) return part
    const parts=suppressed && action.srd.specialThrow==="lightning" ?
        part.damageParts.filter((row,index)=>!index || row.type!=="lightning") : part.damageParts
    const damageParts=parts.map((row,index)=>{
        if (index) return row
        const formula=adjust.damage ? "("+row.formula+") "+(adjust.damage<0?"- ":"+ ")+Math.abs(adjust.damage) : row.formula
        return suppressed ? {...row,formula,magical:false} : {...row,formula}
    })
    return {...part,attackBonus:part.attackBonus+adjust.bonus,damageParts,damageFormula:damageParts.map(p=>p.formula).join(" + ")}
}

export function weaponRider(actor,action,part,target,state) {
    const effect=action.srd?.weaponEffect
    if (!effect?.active || !target || !magicInReach(state,actor,target)) return
    const creature=target.srd?.kind || target.creatureType
    const type=part.damageParts?.[0]?.type || part.damageType || action.damageType
    if (effect.key==="dwarven-thrower" && action.tags.includes("ranged"))
        return {type,formula:creature==="giant"?"2d8":"1d8"}
    if (!effect.formula) return
    switch (effect.key) {
        case "oathbow":
            if (oathTarget(state,actor,action,target)) return {type:"piercing",formula:effect.formula}
            break
        case "staff-of-power":
        case "staff-of-withering":
            if (!(actor?.pools?.[effect.pool]>0) || actor.srdDrainedStaves?.has(action.sourceId)) return
            if (effect.key==="staff-of-power" && (part.tags?.includes("ranged") || action.tags.includes("ranged"))) return
            return {type:effect.key==="staff-of-power"?"force":"necrotic",formula:effect.formula,staff:true}
        case "mace-of-disruption":
        case "holy-avenger":
            if (creature==="fiend" || creature==="undead") return {type:"radiant",formula:effect.formula}
            break
        case "dragon-slayer":
            if (creature==="dragon") return {type,formula:effect.formula}
            break
        case "giant-slayer":
            if (creature==="giant") return {type,formula:effect.formula}
            break
        case "flame-tongue":
            if (bladeLight(actor,action.sourceId)) return {type:"fire",formula:effect.formula}
    }
}

// Roll after the ordinary damage dice. A natural twenty is the trigger,
// so these additional dice are not themselves doubled on a critical hit.
export function naturalBlade(actor,action,target,state) {
    const data=action.srd?.weaponEffect
    if (!data?.active || !data.formula || !magicInReach(state,actor,target)) return
    const kind=target.srd?.kind || target.creatureType
    if (data.key==="mace-of-smiting") {
        const formula=kind==="construct" ? "("+data.formula+") + ("+data.formula+")" : data.formula
        return {formula,type:"bludgeoning",magical:true}
    }
    if (data.key==="vorpal-sword" && vorpalFate(target)==="damage")
        return {formula:data.formula,type:"slashing",magical:true,ignoreResistance:true}
    if (data.key==="sharpness") return {formula:data.formula,type:"slashing",magical:true}
    if (data.key==="life-stealing" && kind!=="undead" && kind!=="construct") return {formula:data.formula,type:"necrotic",magical:true,lifeSteal:true}
}

export function sharpObjectDice(ctx,action,target) {
    const blade=action.srd?.weaponEffect
    if (blade?.active && blade.key==="sharpness" && !antimagicAt(ctx.state,ctx.actor) && !antimagicAt(ctx.state,target))
        return (formula,critical)=>formulaValue(formula,{critical,die:sides=>sides})
}

export function deathBlade(state,actor,action,target) {
    const data=action.srd?.weaponEffect
    if (data?.key!=="nine-lives-stealer" || !data.active || !data.pool || !(actor.pools[data.pool]>0) ||
        target.currentHP>=100 || target.dead) return
    const kind=target.srd?.kind || target.creatureType
    if (kind==="construct" || kind==="undead" || antimagicAt(state,actor) || antimagicAt(state,target)) return
    return data
}
