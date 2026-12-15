import {changeAfterAttack,adapted} from "./combat-alter-self.mjs"
import { isDeepStrictEqual } from "node:util"
import { buildHero, heroChoices } from "../scripts/heroes/hero-factory.mjs"
import { FoundryActorAdapter as Adapter } from "../scripts/foundry-actor-adapter.mjs"
import { observeChoice, prepareContest } from "./combat-observations.mjs"
import { CombatActionModel, CombatantModel, DiceRoller, EncounterSimulator, SimulationState } from "../scripts/combat-simulator.mjs"
import { applySrdFeatures, resolveSrdAction, srdEvent } from "../scripts/srd/effects.mjs"
import { srdRule } from "../scripts/srd/rules.mjs"
import { combatSpell } from "./combat-readiness.mjs"
import { scenario } from "./combat-spell-scene.mjs"

function prepare(source) {
    const doc=structuredClone(source)
    doc.id=doc._id
    doc._stats={...doc._stats,compendiumSource:"Compendium.dnd5e.spells.Item."+doc._id}
    doc.system.prepared=1
    const kit=doc.system.materials
    if (kit?.cost>0 || kit?.consumed || doc.system.identifier==="project-image") kit.supply=1
    return doc
}

function participant(id,team,x,y) {
    const c=new CombatantModel({id,name:id,team,level:11,position:{x,y},maxHP:60,currentHP:20,AC:10,
        actions:[{id:"test-hit",type:"attack",tags:["melee","weaponAttack"],attackBonus:6,damageFormula:"4"}]})
    return applySrdFeatures(c,{type:"character",items:[],system:{details:{type:{value:"humanoid"}}}},{CombatActionModel})
}

function reaction(ctx,spells) {
    const {actor,target,key,state,sim,roller,roundStats}=ctx
    const originalHP=actor.currentHP
    if (key==="shield" || key==="hellish-rebuke") {
        const hp=target.currentHP
        sim.resolveAttackDamage(state,target,actor,target.actions[0],roller,roundStats)
        return !actor.reactionAvailable && (key==="shield" ? actor.currentHP===originalHP : target.currentHP<hp)
    }
    if (key==="counterspell") {
        const action={name:"Чужое заклинание",spellLevel:1,tags:["spell"]}
        return srdEvent({...ctx,actor:target},"counter",{action}) && !actor.reactionAvailable
    }
    if (key==="feather-fall") {
        const spell=prepare(spells.find(i=>i.system.identifier==="reverse-gravity"))
        applySrdFeatures(target,{type:"character",items:[spell],system:{}},{CombatActionModel})
        target.spellSlots={7:{value:1,max:1}}
        const action=target.actions.find(a=>a.sourceId===spell.id)
        if (!resolveSrdAction({sim,state,actor:target,action,roller,roundStats})) throw Error("Не удалось вызвать падение")
        if (!(actor.position.elevation>0)) throw Error("Цель не поднялась")
        sim.endConcentration(state,target)
        return !actor.reactionAvailable && actor.currentHP===originalHP
    }
    return false
}

function contagionStage({target,actor,action},failures) {
    const source=target.srdEffects?.find(e=>e.key==="contagion" && e.actor===actor && e.action===action)
    if (source?.failures!==failures || source.successes!==0) return false
    const marker=target.activeEffects.find(e=>e.kind==="contagion" && e.sourceId===source.id)
    const poisoned=target.conditions.some(e=>e.id==="poisoned" && e.sourceActionId===action.id && e.sourceCombatantId===actor.id)
    if (!marker) return false
    if (failures<3) return poisoned && !marker.vulnerabilities?.length && !target.srdDisease
    const expected="acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder".split(" ")
    return !poisoned && source.disease==="flesh-rot" && target.srdDisease?.key===source.disease &&
        expected.every(type=>marker.vulnerabilities?.includes(type))
}

export function trigger(ctx,spells,row) {
    const {sim,state,actor,action,roller,roundStats}=ctx
    if (action.actionSlot==="reaction") return reaction(ctx,spells)
    if (ctx.key==="misty-step") return sim.teleport(state,actor,{x:6,y:5},action)
    const turns=action.srd?.castTurns || 1
    for (let i=0;i<turns;i++) {
        state.round=i+1
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        state.turn=ctx
        srdEvent(ctx,"start")
        if (!sim.resolveTurnAction(state,actor,action,roller,roundStats)) return false
        if (ctx.key==="unseen-servant" && i===turns-1) {
            const next=actor.actions.find(a=>a.srd?.key===ctx.key && a.srd.follow)
            if (next?.actionSlot!=="bonus" || state.events.some(e=>e.type==="door") || actor.bonusSpent ||
                !sim.resolveTurnAction(state,actor,next,roller,roundStats) || !actor.bonusSpent) return false
        }
        srdEvent(ctx,"end")
        row.turns=i+1
    }
    if (ctx.key==="contagion") {
        if (!contagionStage(ctx,0)) return false
        for (let i=1;i<=3;i++) {
            state.round=i
            state.turn={sim,state,actor:ctx.target,roller,roundStats}
            srdEvent(state.turn,"start")
            srdEvent(state.turn,"end")
            row.turns++
            if (!contagionStage(ctx,i)) return false
        }
    }
    if (ctx.key==="alter-self") {
        if (!changeAfterAttack(ctx,action)) return false
        row.turns+=2
    }
    if (ctx.key==="mage-hand" && state.events.some(e=>e.type==="door")) return false
    if (ctx.key==="goodberry" || ctx.key==="flame-blade" || ctx.key==="mage-hand") {
        const next=actor.actions.find(a=>ctx.key==="goodberry" ? a.srd?.key==="eat-berry" : a.srd?.follow)
        if (!next || ctx.key==="goodberry" && next.usesRemaining!==10 ||
            ctx.key==="mage-hand" && (next.actionSlot!=="action" || next.srd.key!==ctx.key)) return false
        state.round++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        actor.bonusSpent=false
        srdEvent(ctx,"start")
        if (!sim.resolveTurnAction(state,actor,next,roller,roundStats)) return false
        if (ctx.key==="goodberry" && next.usesRemaining!==9) return false
        srdEvent(ctx,"end")
        row.turns++
    }
    state.turn=null
    return !actor.srdCasting
}

// Count only externally visible consequences. A spent slot, a spell name in
// the log or the caster merely starting to concentrate cannot pass the check.
function plantStep({state,key,target,ally}) {
    const dest=key==="plant-growth" ? target : key==="speak-with-plants" ? ally : null
    if (!dest?.position || !state.world) return
    const walker={id:"probe",position:{...dest.position,x:dest.position.x-1},strength:1,speed:30}
    const path=state.world.path(walker,dest,0,[])
    return path.length===1 ? path[0].cost : undefined
}

function quakeStep({state,target}) {
    const {x,y,levelId,elevation}=target.position
    const walker={id:"walker",speed:30,position:{x:x-2,y,levelId,elevation}}
    const path=state.world.path(walker,{position:{x:x-1,y,levelId,elevation}},0,[])
    return path.length===1 ? path[0].cost : undefined
}

export function snapshot(ctx) {
    const {state}=ctx
    const cost=plantStep(ctx)
    return state.combatants.map((c,i)=>({
        ...(i===0 && cost!=null && {plantStep:cost}),
        ...(ctx.key==="enlarge-reduce" && {size:[c.size.width,c.size.height,c.depth]}),
        ...(i===0 && ctx.key==="earthquake" && {quakeStep:quakeStep(ctx)}),
        ...(i===0 && ctx.key==="tree-stride" && {strideSpent:c.movementSpent??0}),
        hp:c.currentHP,
        defense:[c.AC,c.tempHP,c.tempACBonus],
        condition:[c.lifeState,c.dead,c.conditions.map(x=>[x.id,x.level])],
        movement:[c.position && {...c.position},c.speed,c.movementBonusFeet,c.engaged],
        effect:[c.team,c.srdEffects?.map(e=>e.key) || [],c.activeEffects.map(e=>e.kind)]
    }))
}

function realHand({state,actor,action,sim,target}) {
    const entry=actor.srdEffects?.find(e=>e.key==="arcane-hand" && e.action===action)
    const hand=entry?.hand
    if (!hand || !state.srdHands?.has(entry) || hand.sourceUuid!=="Compendium.dnd5e.monsters.Actor.iHj5Tkm6HRgXuaWP" ||
        !entry.concentrationId || entry.concentrationId!==actor.concentration?.id || entry.follow?.actionSlot!=="bonus" ||
        !actor.actions.includes(entry.follow) || entry.mode!=="fist" || hand.hp!==actor.maxHP || hand.AC!==20 ||
        hand.size?.width!==2 || hand.size.height!==2 || !hand.position || sim.distance(state,hand,target)>5) return false
    return state.events.some(e=>e.type==="spellPosition" && e.id===entry.id && e.mode==="fist" &&
        e.hp===hand.hp && isDeepStrictEqual(e.point,hand.position))
}

export function outcomes(ctx,before,reacted) {
    const after=snapshot(ctx), result=new Set()
    if (after.length>before.length) {
        const group=ctx.state.combatants.slice(before.length)
        if (srdRule(ctx.key)?.family!=="summon" || group.every(t=>t.summonedById===ctx.actor.id &&
            t.summonSource===ctx.key && t.summonProfile && t.srdCommand?.ordered && t.srdCommand.actor===ctx.actor &&
            t.currentHP>0 && !t.dead && t.engaged && Number.isFinite(t.initiative) &&
            t.actions.some(a=>a.executable && !a.disabled))) result.add("summon")
    }
    for(const [i,row] of before.entries()) {
        if (!after[i]) continue
        if (row.hp!==after[i].hp) result.add(row.hp>after[i].hp ? "damage" : "healing")
        for(const key of ["defense","condition","movement","effect"]) if(!isDeepStrictEqual(row[key],after[i][key])) result.add(key)
    }
    if (ctx.key==="arcane-hand" && !realHand(ctx)) result.delete("damage")
    if (ctx.key==="contagion" && !contagionStage(ctx,3)) result.delete("effect")
    if (ctx.key==="alter-self" && !adapted(ctx.actor)) result.delete("effect")
    if (ctx.key==="enlarge-reduce") {
        const cid=ctx.actor.concentration?.id
        const enlarged=ctx.state.combatants.some((t,i)=>t===ctx.ally && t.team===ctx.actor.team && t.srd?.sizeRank===3 &&
            before[i]?.size?.every(n=>n===1) && after[i]?.size?.every(n=>n===2) &&
            t.srdEffects?.some(e=>e.key===ctx.key && !e.reduced && e.actor===ctx.actor && e.concentrationId===cid))
        if (!cid || !enlarged) result.delete("effect")
    }
    if (ctx.key==="tree-stride") {
        const {actor,state}=ctx
        const near=state.world.distance(actor,{position:{x:12,y:5}})
        if (!near || near>5 || actor.treeStrideRound!==state.round || after[0].strideSpent-before[0].strideSpent!==10 ||
            !actor.concentration || !state.world.canPlace(actor,actor.position,state.combatants)) result.delete("movement")
    }
    if (reacted) result.add("reaction")
    if (ctx.key==="earthquake") {
        const fallen=c=>c.conditions.some(row=>row.id==="prone")
        if (before[0]?.quakeStep===5 && after[0]?.quakeStep===10 && !before[1]?.condition[2].some(([id])=>id==="prone") &&
            fallen(ctx.target) && !fallen(ctx.actor) && !fallen(ctx.ally) && ctx.actor.concentration &&
            ctx.state.srdZones?.some(e=>e.key===ctx.key && e.actor===ctx.actor)) result.add("scene")
    } else if (ctx.key==="plant-growth" || ctx.key==="speak-with-plants") {
        if (before[0]?.plantStep===10 && after[0]?.plantStep===(ctx.key==="plant-growth" ? 20 : 5)) result.add("scene")
    } else if (ctx.state.events?.some(e=>e.type==="door" || e.type==="light") ||
        ctx.state.srdZones?.some(e=>e.zone.clearings?.length)) result.add("scene")
    if (ctx.state.events?.some(e=>e.type==="detect")) result.add("detection")
    if (ctx.actor.srdTimeStop) result.add("time")
    return [...result]
}

export function testEncounter(actor,action,key) {
    const ally=participant("ally","party",2,6)
    const target=participant("foe","enemy",3,5)
    // The control wizard is Small. With a Medium ally who strikes twice,
    // verify both the tactical choice and an actual change of footprint.
    if (key==="enlarge-reduce") {
        ally.srd.sizeRank=2
        ally.actions=[new CombatActionModel({...ally.actions[0],attacks:undefined,attackCount:2})]
    }
    target.srd.armored=true
    const combatants=[actor,target,ally]
    const sim=new EncounterSimulator({combatants,options:{showDebugRun:true,useInitiative:false,maxRounds:30}})
    const rng=()=>0.35
    const state=new SimulationState({combatants,options:sim.options,rng})
    state.round=1
    const ctx={sim,state,actor,ally,target,key,action,roller:new DiceRoller(rng),roundStats:sim.createRoundStats(state)}
    scenario(ctx)
    return ctx
}

export function expectedOutcome(key) {
    if (key==="enlarge-reduce" || key==="alter-self" || key==="contagion") return "effect"
    if (key==="plant-growth" || key==="speak-with-plants" || key==="earthquake") return "scene"
    const family=srdRule(key)?.family
    return key==="misty-step" || key==="tree-stride" ? "movement" : key==="false-life" ? "defense" :
        key==="goodberry" || family==="heal" ? "healing" : ["attack","save","missiles"].includes(family) ? "damage" :
        family==="summon" ? "summon" : family==="scene" ? "scene" : family==="pool" ? "condition" : null
}

function runOne(template,spells,source) {
    const {key,uuid,level}=source
    const row={key,uuid,level,triggered:false,issues:[]}
    try {
        const doc=prepare(spells.find(i=>i._id===source.id))
        const before=structuredClone(doc)
        const items=key==="shillelagh" ? template.items.map(i=>i.system.type?.baseItem==="quarterstaff"
            ? {...i,system:{...i.system,equipped:true}} : i) : template.items
        const actor=Adapter.fromActor({...template,items:[...items,doc]},{team:"party"})
        const actions=actor.actions.filter(a=>a.sourceId===doc.id && a.srd?.key===key && a.executable)
        if (actions.length!==1 || doc._stats.compendiumSource!==uuid) throw Error("Несовпадение источника или действия")
        const action=actions[0]
        row.slot=action.actionSlot
        if (action.actionSlot!=="reaction") {
            const clone=actor.cloneForRun(0)
            const candidate=clone.actions.find(a=>a.id===action.id)
            row.ai=observeChoice(testEncounter(clone,candidate,key),[candidate])
        }
        const ctx=testEncounter(actor,action,key)
        const {sim,state}=ctx
        const originalSlots=structuredClone(actor.spellSlots)
        if (level>0) {
            const empty=Object.fromEntries(Object.entries(originalSlots).map(([k,slot])=>[k,{...slot,value:0}]))
            row.deniedWithoutSlots=!sim.isActionAvailable(action,state.options,{...actor,spellSlots:empty})
            if (!row.deniedWithoutSlots) row.issues.push("Доступно без ячеек")
        }
        const kit=doc.system.materials
        const needsKit=kit?.cost>0 || kit?.consumed || key==="project-image"
        const resource="materials:"+doc.id
        if (needsKit) {
            const empty={...actor,pools:{...actor.pools,[resource]:0}}
            if (sim.isActionAvailable(action,state.options,empty)) row.issues.push("Допущено без компонентов")
        }
        const initial=snapshot(ctx)
        row.triggered=!!trigger(ctx,spells,row)
        if (!row.triggered) row.issues.push("Не сработало действие или реакция")
        row.observed=outcomes(ctx,initial,row.triggered && action.actionSlot==="reaction")
        if (!row.observed.length) row.issues.push("Нет наблюдаемого изменения боя")
        const expected=expectedOutcome(key)
        if(expected && !row.observed.includes(expected)) row.issues.push("Нет ожидаемого результата "+expected)
        const spent=Object.entries(originalSlots).map(([k,slot])=>[k,slot.value-actor.spellSlots[k].value]).filter(([,n])=>n!==0)
        row.spent=Object.fromEntries(spent)
        if (level ? spent.length!==1 || spent[0][1]!==1 || Number(spent[0][0])!==level : spent.length) row.issues.push("Расход ячейки")
        if (state.combatants.some(c=>!(c.currentHP>=0 && c.currentHP<=c.maxHP))) row.issues.push("Хиты за пределами диапазона")
        if (needsKit) {
            row.kitSpent=1-actor.pools[resource]
            if (row.kitSpent!==Number(kit.consumed)) row.issues.push("Расход комплекта компонентов")
        }
        if (!isDeepStrictEqual(before,doc)) row.issues.push("Изменился документ заклинания")
    } catch(error) {
        row.issues.push(String(error.message).slice(0,180))
    }
    return row
}

async function classTrial(catalog,source) {
    const {key,uuid,level:tier}=source
    const legal=[...catalog.lists].filter(([id,items])=>catalog.heroes.has(id) &&
        items.some(item=>item.system.identifier===key)).map(([id])=>id).sort()
    if (!legal.length) throw Error("Нет класса для "+key)
    const seed=[...source.id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,0)
    const classId=legal[seed%legal.length]
    const level=["paladin","ranger"].includes(classId)?Math.max(2,tier*4-3):Math.max(1,tier*2-1)
    const options={classId,level,choices:{}}
    const answer=heroChoices(catalog,options).find(d=>/^(known|cantrip|prepared|special)-/.test(d.id) &&
        d.options.some(o=>o.id===uuid))
    if (answer) options.choices[answer.id]=uuid
    if (classId==="wizard" && tier) options.choices["prepared-0"]=uuid
    const hero=await buildHero(catalog,options)
    const item=hero.items.find(i=>i.type==="spell" && i._stats?.compendiumSource===uuid)
    if (!item || !item.system.prepared) throw Error("Нет подготовки "+classId+"/"+level+" "+key)
    const actor=Adapter.fromActor(hero,{team:"party",trial:true})
    const actions=actor.actions.filter(a=>a.sourceId===item.id && a.srd?.key===key && !a.disabled && a.executable)
    if (!actions.length) throw Error("Нет действия "+classId+"/"+level+" "+key)
    const {currentHP,AC}=actor
    const ctx=testEncounter(actor,actions[0],key)
    Object.assign(actor,{currentHP,AC})
    prepareContest(ctx)
    const choice=observeChoice(ctx,actions)
    if (!choice) throw Error("Нет пробы хода "+key)
    return {...choice,classId,level,itemSource:item._stats.compendiumSource}
}
export async function exerciseSpells(catalog,spells,sources) {
    // A controlled level-20 caster isolates the activation path. Actual class
    // lists and choices are exercised separately by the 12 × 20 build matrix.
    const caster=await buildHero(catalog,{classId:"wizard",level:20})
    const template={...caster,items:caster.items.filter(i=>i.type!=="spell" && i.type!=="feat")}
    const trials=[]
    for(const source of sources.filter(combatSpell)) {
        const row=runOne(template,spells,source)
        if (row.ai) {
            try {row.situational=await classTrial(catalog,source)}
            catch(error) {row.issues.push(error.message)}
        }
        trials.push(row)
    }
    return trials
}
