import {monsterItem,specialTrait,chargeSource,passiveSource,monsterOrigin,sunlightTrait} from "../combat/monster-origin.mjs"
import {active,canSee,canReact,nearby,takeReaction,usePool,heal,save,canRegainHP} from "./core.mjs"
import {getArmorClass} from "./armor.mjs"

const flags=new Map([
    ["pack-tactics","packTactics"],
    ["nimble-escape","nimbleEscape"],
    ["aggressive","aggressive"],
    ["magic-resistance","magicResistance"],
    ["magic-weapons","magicWeapons"],
    ["legendary-resistance","legendaryResistance"],
    ["undead-fortitude","undeadFortitude"]
])

const tactics=new Map([
    ["Xa0lRW8VhYHTAQT0",["QGcQYZbVl4bWzi4E","shadow-stealth","nUVFUgyKK7fmQaFh"]],
    ["93TfWPoMzBoaneMx",["13K3XK2A3wwxVKLD","cunning-action","J36uxDWfbkflPV7k"]],
    ["jdlkJyxonR6N7bjE",["13K3XK2A3wwxVKLD","sneak-attack","Compendium.dnd5e.monsters.Actor.EMvcuOpu7ABCmBWi.Item.EcECOhaJIpCtN2o7"]],
    ["EcECOhaJIpCtN2o7",["EMvcuOpu7ABCmBWi","sneak-attack","9uKShqfuA73duQsT"]],
    ["Y73kGtiKbGevpBCo",["6qnT52lZtZblgGw8","martial-advantage","zg0RZmAncKJqIpax"]]
])

function tacticSource(actor,item,id) {
    const [owner,key,origin]=tactics.get(id)
    const s=item.system
    if (key!==s.identifier || actor.system.source?.rules!=="2014" || monsterOrigin(actor)!==owner) return false
    // The spy's damage was copied from the assassin, then changed to 2d6.
    const ref=item._stats?.compendiumSource || item.flags?.core?.sourceId
    if (origin.startsWith("Compendium.") ? ref!==origin :
        ref!=="Compendium.dnd5e.monsterfeatures."+origin && ref!=="Compendium.dnd5e.monsterfeatures.Item."+origin) return false
    const activities=s.activities?.contents ?? Object.values(s.activities ?? {})
    if (activities.some(a=>a.disabled || a.uses?.max)) return false
    if (key==="cunning-action") return !s.uses?.max && activities.length===3 &&
        activities.every(a=>a.activation?.type==="bonus" && !a.consumption?.targets?.length)
    const [a]=activities, price=a?.consumption?.targets
    if (key==="shadow-stealth") {
        const skills=a?.check?.associated
        return item.type==="feat" && !s.uses?.max && activities.length===1 && a.type==="check" &&
            (a.id??a._id)==="m5HKomHXhWE8wMMT" && a.activation?.type==="bonus" &&
            Number(a.activation.value??1)===1 && !price?.length && (skills?.has?.("ste") || skills?.includes?.("ste"))
    }
    const recovery=s.uses?.recovery
    return activities.length===1 && a.type==="damage" && a.activation?.type==="special" &&
        price?.length===1 && price[0].type==="itemUses" && !price[0].target && Number(price[0].value)===1 &&
        Number(s.uses?.max)===1 && recovery?.length===1 && recovery[0].type==="recoverAll" && recovery[0].period==="turnStart"
}

export function readMonsterTrait(traits,item,actor,readSave) {
    const source=item.system
    if (source?.source?.rules!=="2014") return traits
    if ((item.id??item._id)==="mJoNsESU5X2lBKqn" && actor.system.source?.rules==="2014" &&
        monsterOrigin(actor)==="z85EsGS2GVWj46qE" && monsterItem(item,"z85EsGS2GVWj46qE","twrIaUZ79Yn5qpML"))
        (traits??={}).guardianBond=item.name
    const special=specialTrait(actor,item)
    if (special) return Object.assign(traits??{},special)
    const passive=passiveSource(actor,item)
    if (passive && (passive[2]!=="swarm" || actor.system.source?.rules==="2014" &&
        actor.system.details?.type?.swarm==="tiny")) traits=readPassive(traits ?? {},passive,item,readSave)
    const charge=chargeSource(actor,item)
    if (charge && readSave) {
        const data=readSave(item,passive?.[4])
        if (data) (traits??={}).charge={...charge,...data}
    }
    if (source.type?.value!=="monster") return traits
    const id=item.id ?? item._id
    if (tactics.has(id) && tacticSource(actor,item,id)) {
        if (source.identifier==="cunning-action") (traits??={}).cunningAction=true
        else if (source.identifier==="shadow-stealth") (traits??={}).shadowStealth=true
        else (traits??={}).tacticId=id
    }
    if (sunlightTrait(actor,item)) (traits??={}).sunlight=true
    if ((item.id ?? item._id)==="7ePnUuyCcRkB5GHo" && actor.system.source?.rules==="2014" &&
        monsterOrigin(actor)==="iGBdQA3IuKsurcUy") (traits??={}).duergarResilience=true
    if (source.identifier==="regeneration") (traits??={}).regenerationId=item.id ?? item._id
    if (source.identifier==="parry") {
        const bonus=Number(/(?:adds|добавляет|увеличивает (?:свой )?кд на)\s+\+?(\d+)\b/i.exec(source.description?.value)?.[1])
        if (bonus>0) (traits??={}).parry=bonus
    }
    const flag=flags.get(source.identifier)
    if (flag) (traits??={})[flag]=true
    return traits
}

export function tacticDamage(ctx,{target,advantage,disadvantage},add) {
    const {actor,state}=ctx, card=actor.srd.monster.tactic
    const {pool,formula,type,sneak}=card, turn=state.srdTurn ?? 0
    const used=actor.turnRiderUses[pool]
    if (used===turn || sneak && disadvantage) return
    if (!(sneak && advantage) && !packAdvantage(ctx,target)) return
    // A reaction on another creature's turn has a new use. Preserve an
    // exhausted source from the snapshot until this actor starts a turn.
    if (used!==undefined) actor.pools[pool]=1
    if (!usePool(actor,pool)) return
    actor.turnRiderUses[pool]=turn
    add(formula,type || undefined)
}

export function packAdvantage(ctx,target) {
    const {actor,state}=ctx
    return !actor.srdUncontrolled && state.combatants.some(a=>a!==actor && a!==target && !a.srdUncontrolled && a.team===actor.team &&
        !a.srdIsolated && !a.srdBanished && active(ctx,a) && nearby(ctx,a,target,5))
}

export function legendarySave({sim,state,actor}) {
    if (!actor.srd?.monster?.legendaryResistance || !usePool(actor,"legendary-resistance")) return false
    sim.log(state,actor.name+" — Легендарное сопротивление. Осталось "+actor.pools["legendary-resistance"])
    return true
}

export function parry(ctx,{target,action,attackPart,d20,cover,attackTotal},fencing=false) {
    const bonus=fencing?target.proficiencyBonus:target.srd?.monster?.parry
    if (!bonus || d20===20 || !canReact(target) || !active(ctx,target)) return false
    const tags=attackPart?.tags ?? action.tags
    if (!tags?.some(t=>t==="melee" || t==="mwak" || t==="msak") || tags.includes("ranged")) return false
    const ac=getArmorClass(target,cover)
    if (attackTotal<ac || attackTotal>=getArmorClass(target,(cover??0)+bonus) || !canSee(ctx,target,ctx.actor)) return false
    const armed=target.actions.some(a=>a.type==="attack" && !a.disabled && a.tags.includes("melee") &&
        (!fencing || a.tags.includes("finesse")) && !target.srdDropped?.has(a.sourceId) &&
        target.srd.heldObjects?.some(i=>i.sourceId===a.sourceId && !i.reserve))
    if (!armed || !takeReaction(target)) return false
    target.actionUses["Парирование"]=(target.actionUses["Парирование"] || 0)+1
    ctx.sim.log(ctx.state,target.name+" — Парирование (+"+bonus+" к КД против этой атаки)")
    return true
}

function readPassive(traits,[,,key,value,activityId],item,readSave) {
    switch (key) {
        case "reckless": traits.reckless=item.name || "Безрассудство"; break
        case "horrific-appearance": {
            const data=readSave?.(item,activityId)
            if (data?.radius) traits.horror={id:item.id ?? item._id,name:item.name,range:data.radius,
                saveAbility:data.ability,saveDC:data.dc,tags:["feature"],srd:{key}}
            break
        }
        case "death-burst": {
            const data=readSave?.(item,activityId)
            if (data?.radius) traits.burst={...data,id:item.id ?? item._id,name:item.name,kind:value}
            break
        }
        case "swarm": traits.swarm=true; break
        case "air-form": traits.body="air"; break
        case "water-form": traits.body="water"; break
        case "fire-form":
            traits.body="fire"
            traits.heatId=item.id ?? item._id
            break
        case "water-susceptibility": traits.waterId=item.id ?? item._id; break
        case "heated-body":
            traits.heatId=item.id ?? item._id
            break
        case "relentless": {
            const uses=item.system.uses
            if (Number(uses?.value ?? Number(uses?.max ?? 1)-Number(uses?.spent ?? 0))>0)
                traits.relentless=value
            break
        }
        case "blood-frenzy": traits.frenzy=true; break
        case "sure-footed": traits.sureFooted=true; break
        case "flyby": traits.flyby=true; break
        case "echolocation": traits.echolocation=true; break
        case "web-walker": traits.webWalker=true; break
        case "web-sense": traits.webSense=true; break
        case "illumination": traits.light={bright:value,dim:2*value}; break
        case "invisibility": traits.invisible=true; break
        default:
            if (key.startsWith("keen-")) traits.keen={
                sight:key.includes("sight"),hearing:key.includes("hearing"),smell:key.includes("smell")
            }
    }
    return traits
}

export function prepareMonster(combatant,actor,traits) {
    if (traits.cunningAction) combatant.srd.features["cunning-action"]=true
    if (traits.tacticId) {
        const id=traits.tacticId
        const a=combatant.actions.find(t=>t.sourceId===id && t.type==="damage" && t.actionSlot==="special")
        const price=a?.costs[0]
        if (a?.executable && !a.disabled && a.costs.length===1 && !price.error && price.cost===1 &&
            price.key==="uses:"+id && a.damageParts.length===1) {
            traits.tactic={pool:price.key,formula:a.damageFormula,type:a.damageType,sneak:tactics.get(id)[1]==="sneak-attack"}
            combatant.actions=combatant.actions.filter(t=>t!==a)
        }
        delete traits.tacticId
    }
    if (traits.webWalker) combatant.srd.webWalker=true
    if (traits.relentless) combatant.pools.relentless=1
    if (traits.invisible && !combatant.conditions.some(c=>c.id==="invisible"))
        combatant.conditions.push({id:"invisible",level:1,sourceCombatantId:"",sourceActionId:"",
            supported:true,remainingRounds:0,durationRounds:0,endSave:null,innate:true})
    if (traits.burst) combatant.actions=combatant.actions.filter(a=>a.sourceId!==traits.burst.id || a.actionSlot!=="special")
    if (traits.waterId) {
        const cold=combatant.actions.find(a=>a.sourceId===traits.waterId && a.type==="damage" && !a.disabled)
        if (cold) traits.water={name:cold.sourceName,formula:cold.damageFormula,type:cold.damageType}
        combatant.actions=combatant.actions.filter(a=>a.sourceId!==traits.waterId)
    }
    if (traits.heatId) {
        const action=combatant.actions.find(a=>a.sourceId===traits.heatId && a.actionSlot==="special" &&
            a.type==="damage" && !a.disabled && (a.sourceId!=="yud1cnEVQ9KxbmWc" || a.id.endsWith("3xh7g2u2KGcjZSe4")))
        if (action) traits.heat={name:action.sourceName,formula:action.damageFormula,type:action.damageType}
        const first=combatant.actions.find(a=>a.sourceId===traits.heatId && a.id.endsWith("rFzeGndbzECvRuv8") && !a.disabled)
        if (first) traits.entry={name:first.sourceName,formula:first.damageFormula,type:first.damageType}
        combatant.actions=combatant.actions.filter(a=>a.sourceId!==traits.heatId || a.actionSlot!=="special")
    }
    if (traits.charge) {
        const {id,hit,proneOnly}=traits.charge
        const weapon=combatant.actions.find(a=>a.sourceId===hit && a.type==="attack")
        if (!weapon) delete traits.charge
        else {
            for (const part of traits.charge.parts) part.type ||= weapon.damageType
            combatant.actions=combatant.actions.filter(a=>a.sourceId!==id || a.actionSlot!=="special")
            if (proneOnly) for (const a of combatant.actions) if (a.sourceId===proneOnly)
                a.srd={...a.srd,proneOnly:true}
        }
    }
    if (traits.legendaryResistance) {
        const resource=actor.system?.resources?.legres
        const count=Number(resource?.value ?? resource?.max)
        combatant.pools["legendary-resistance"]=Number.isFinite(count) ? Math.max(0,Math.floor(count)) : 0
    }
    const species=actor.system?.identifier
    if (traits.regenerationId && ["troll","oni","shield-guardian"].includes(species)) {
        const regen=combatant.actions.find(a=>a.sourceId===traits.regenerationId && a.actionSlot==="turnStart" && a.type==="heal")
        const value=Number(regen?.healingFormula)
        if (value>0 && Number.isFinite(value) && !regen.disabled) {
            traits.regeneration=value
            traits.troll=species==="troll"
            combatant.actions=combatant.actions.filter(a=>a!==regen)
        }
    }
}

function took(hit,type) {
    return hit.parts?.length ? hit.parts.some(p=>p.type===type && (p.adjusted ?? p.amount)>0) : hit.action?.damageType===type
}

const endure={id:"undead-fortitude",name:"Стойкость нежити",tags:[]}
export function monsterDamage(ctx,hit,damage,oldHP) {
    const {target}=hit
    const traits=target.srd.monster
    if (traits.troll && (took(hit,"fire") || took(hit,"acid"))) target.srdRegenBlocked=true
    if (traits.relentless && target.currentHP===0 && oldHP>0 && damage<=traits.relentless && usePool(target,"relentless")) {
        target.currentHP=1
        ctx.sim.log(ctx.state,target.name+" — остаётся 1 хит")
    }
    if (!traits.undeadFortitude || target.currentHP>0 || oldHP<=0 || hit.critical || took(hit,"radiant")) return
    if (save({...ctx,actor:target,action:endure},target,"con",5+damage)) {
        target.currentHP=1
        target.actionUses[endure.name]=(target.actionUses[endure.name] || 0)+1
        ctx.sim.log(ctx.state,target.name+" — "+endure.name+", остаётся 1 хит")
    }
}

export function regenerate(ctx) {
    const actor=ctx.actor
    const pending=actor.srdRegenerating
    if (!actor.srdRegenBlocked && (actor.currentHP>0 || pending)) heal(ctx,actor,actor.srd.monster.regeneration)
    delete actor.srdRegenBlocked
    if (!pending) return
    delete actor.srdRegenerating
    if (actor.currentHP>0) return
    const source=ctx.state.combatants.find(a=>a.id===pending.sourceId)
    ctx.sim.log(ctx.state,actor.name+" погибает без регенерации")
    ctx.sim.finishDeath({...ctx,actor:source,environmental:!source},actor)
}

export function suppressionValue(target,type,amount,key) {
    if (key!=="chill-touch" && (!(amount>0) || type!=="fire" && type!=="acid")) return 0
    if (!target.srd?.monster?.troll || target.srdRegenBlocked || !canRegainHP(target)) return 0
    return Math.min(target.srd.monster.regeneration,target.maxHP-target.currentHP+amount)
}

export function canStopRegeneration(target,type,options,key) {
    if (!target.srdRegenerating || target.srdRegenBlocked || !canRegainHP(target)) return false
    // Chill Touch denies healing on a hit. Fire and acid require damage.
    return key==="chill-touch" || (type==="fire" || type==="acid") &&
        (options?.useResistances===false || !target.immunities?.includes(type))
}
