import assert from "node:assert/strict"
import { observeChoice, prepareContest } from "./combat-observations.mjs"
import { CombatantModel,DiceRoller,EncounterSimulator,SimulationState } from "../scripts/combat-simulator.mjs"
import { isDeepStrictEqual } from "node:util"
import { FoundryActorAdapter as Adapter } from "../scripts/foundry-actor-adapter.mjs"
import { wonderResults } from "../scripts/srd/wonder.mjs"
import { inventoryProbe } from "./combat-readiness.mjs"
import { expectedOutcome, outcomes, snapshot, testEncounter, trigger } from "./combat-spell-checks.mjs"

function prepare(doc,uuid,victory=false) {
    const item=inventoryProbe(doc)
    item.id=item._id
    item._stats={...item._stats,compendiumSource:uuid}
    Object.assign(item.system,{equipped:true,attuned:true,identified:true,quantity:1})
    if (item.system.identifier==="amulet-of-the-planes")
        item.flags={...item.flags,"rebreya-gen":{planarDestination:{plane:"fire",name:"City of Brass"}}}
    if (victory) item.flags={...item.flags,"rebreya-gen":{elementalVictory:true}}
    return item
}

function importUse(template,item,cast) {
    const actor=Adapter.fromActor({...template,items:[...template.items,item]},{team:"party"})
    const actions=actor.actions.filter(a=>a.sourceId===item.id && a.tags.includes("magicItem") && a.executable && !a.disabled)
    const action=actions.find(a=>cast.category==="rolled" ? a.srd?.key==="wand-of-wonder" :
        a.id===item.id+"-"+cast.id && (a.srd?.grantedSpell ?? a.srd?.key)===cast.spellKey)
    return {actor,action}
}

function configure(ctx,cast,row) {
    const {action,actor,target,roller,sim,state}=ctx
    if (row.item==="amulet-of-the-planes") roller.d20=()=>17
    if (cast.category==="rolled") {
        const spell=action.srd.spells[row.key]
        assert.equal(spell.id,row.id)
        assert.equal(spell.uuid,row.spell)
        const roll=wonderResults.find(([,key])=>key===row.key)?.[0]
        assert.ok(roll)
        row.roll=roll
        const die=roller.die.bind(roller)
        roller.die=n=>n===100?roll:die(n)
    }
    if (action.srd.swimmingBeast) target.srd.swim=30
    if (action.srd.simpleBeasts) {
        target.srd.kind="beast"
        target.srd.intelligence=2
    }
    if (row.key==="dominate-monster" && action.srd.element) {
        target.srd.kind="elemental"
        target.srd.elementalKind=action.srd.element
    }
    assert.ok(sim.isActionAvailable(action,state.options,actor),"Невозможно запустить предмет")
}

function checkCost(ctx,row,activity) {
    const {action,actor,sim,state}=ctx
    const targets=activity.consumption?.targets ?? []
    const expected=row.roll || row.item==="oil-of-slipperiness" ? 1 :
        targets.reduce((n,t)=>n+Number(t.value),0)
    // The amulet's Cast is the special result of passing the item's DC 15
    // check. Activating the amulet itself requires an action.
    const correctSlot=row.item==="necklace-of-prayer-beads" ? "bonus" :
        row.item==="amulet-of-the-planes" ? "action" : activity.activation?.type || "action"
    assert.equal(action.actionSlot,correctSlot)
    assert.equal(action.consumesSpellSlot,false)
    assert.equal(action.costs.reduce((n,c)=>n+c.cost,0),expected,"Цена расходится с паком")
    // Limit the private pool to the advertised base price, so an optional
    // increase cannot mask an incorrect base cost or a broken exhaustion check.
    for (const c of action.costs) {
        assert.ok(c.cost>0 && c.remaining>=c.cost && !c.error,"Недостаточно свежих зарядов")
        actor.pools[c.key]=c.cost-1
        assert.ok(!sim.isActionAvailable(action,state.options,actor),"Доступно при нехватке зарядов")
        actor.pools[c.key]=c.cost
    }
    assert.ok(sim.isActionAvailable(action,state.options,actor))
    row.cost=expected
    row.slot=action.actionSlot
}

function scaledTrial(template,item,cast) {
    const {actor,action}=importUse(template,item,cast)
    const hp=cast.spellKey==="magic-missile"?17:35
    const target=new CombatantModel({id:"foe",team:"enemy",maxHP:hp,position:{x:8,y:0},actions:[]})
    const combatants=[actor,target]
    const sim=new EncounterSimulator({combatants,options:{useTacticalVariance:false}})
    const state=new SimulationState({combatants,options:sim.options})
    state.round=1
    const cost=action.costs[0]
    const slots=structuredClone(actor.spellSlots)
    assert.ok(action.srd.chargeScaling)
    assert.equal(sim.chooseAction(state,actor)?.id,action.id,"ИИ не выбрал палочку")
    assert.ok(sim.resolveTurnAction(state,actor,action,new DiceRoller(()=>.5),sim.createRoundStats(state)))
    const remaining=actor.pools[cost.key], damage=hp-target.currentHP
    const charges=cost.remaining-remaining
    assert.equal(charges,3,"Цена усиленного применения")
    assert.equal(damage,hp,"Усиленное применение не достигло расчётного урона")
    assert.equal(cost.cost,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.deepEqual(actor.spellSlots,slots)
    return {charges,remaining,damage,verified:true}
}

function one(cast,descriptor,doc,spells,template,classId,fullBuild) {
    const {uuid}=descriptor
    const row={uuid,id:cast.id,spell:cast.spell,key:cast.spellKey,item:descriptor.key,classId,triggered:false,issues:[]}
    try {
        const item=prepare(doc,uuid,cast.category==="conditional")
        const activity=Object.values(item.system.activities).find(a=>a._id===cast.id)
        assert.equal(activity?.spell?.uuid,cast.spell)
        const before=structuredClone(item)
        const {actor,action}=importUse(template,item,cast)
        assert.ok(action,"Нет действия на штатном носителе")
        const ctx=testEncounter(actor,action,row.key)
        if (cast.category==="conditional") {
            const locked=importUse(template,prepare(doc,uuid),cast)
            assert.ok(locked.action && !ctx.sim.isActionAvailable(locked.action,ctx.state.options,locked.actor),"Нет блокировки до победы")
        }
        if (item.system.attunement==="required") {
            const invalid=prepare(doc,uuid,true)
            invalid.system.attuned=false
            assert.ok(!importUse(template,invalid,cast).action,"Срабатывает без настройки")
        }
        configure(ctx,cast,row)
        const probe=importUse(template,item,cast)
        const trial=testEncounter(probe.actor,probe.action,row.key)
        configure(trial,cast,{...row})
        row.ai=observeChoice(trial,[probe.action])
        if (row.ai && fullBuild) {
            const worn=importUse(fullBuild,item,cast)
            assert.ok(worn.action,"Предмет пропал в полной сборке")
            const {currentHP,AC}=worn.actor
            const situation=testEncounter(worn.actor,worn.action,row.key)
            Object.assign(worn.actor,{currentHP,AC})
            prepareContest(situation)
            configure(situation,cast,{...row})
            row.situational=observeChoice(situation,[worn.action])
        }
        if (cast.scalable) row.scaling=scaledTrial(template,item,cast)
        checkCost(ctx,row,activity)
        const slots=structuredClone(actor.spellSlots)
        const pools=structuredClone(actor.pools)
        const initial=snapshot(ctx)
        row.triggered=!!trigger(ctx,spells,row)
        assert.ok(row.triggered,"Действие не выполнено")
        row.observed=outcomes(ctx,initial,false)
        const expected=expectedOutcome(row.key)
        assert.ok(row.observed.length,"Нет наблюдаемого эффекта")
        if (expected) assert.ok(row.observed.includes(expected),"Нет ожидаемого эффекта "+expected)
        if (row.item==="amulet-of-the-planes") {
            assert.equal(actor.srdDeparture?.plane,"fire")
            assert.ok(!ctx.target.srdBanished && ctx.ally.srdBanished)
            for (const roll of [60,61]) {
                const again=importUse(template,item,cast)
                const attempt=testEncounter(again.actor,again.action,row.key)
                attempt.roller.d20=()=>1
                attempt.roller.die=n=>n===100 ? roll : 1
                assert.ok(trigger(attempt,spells,{}))
                assert.equal(attempt.actor.srdDeparture?.roll,roll)
                assert.equal(attempt.actor.srdDeparture?.plane,roll===60 ? "fire" : null)
                assert.ok(attempt.target.srdBanished && attempt.ally.srdBanished)
                assert.equal(attempt.actor.actionSlotsRemaining,0)
                assert.deepEqual(attempt.actor.spellSlots,slots)
            }
            row.observed.push("destination")
        }
        if (row.item==="ring-of-telekinesis") {
            assert.ok(ctx.state.srdObjects?.length===1 && ctx.state.events.some(e=>e.type==="moveObject"))
            assert.ok(!isDeepStrictEqual(ctx.state.srdObjects[0].position,ctx.state.scene.objects[0].position))
            assert.deepEqual(snapshot(ctx).slice(1),initial.slice(1),"Кольцо затронуло существо")
            row.observed.push("object")
        }
        if (row.roll) assert.ok(ctx.state.events?.some(e=>e.type==="wonder" && e.roll===row.roll && e.key===row.key))
        assert.ok(isDeepStrictEqual(actor.spellSlots,slots),"Изменены ячейки заклинателя")
        assert.equal(actor.actionSlotsRemaining,Number(row.slot==="bonus"))
        assert.equal(!!actor.bonusSpent,row.slot==="bonus")
        row.slotVerified=true
        for (const c of action.costs) pools[c.key]-=c.cost
        const body=actor.srdForm
        if (body?.action===action && body.key==="polymorph") {
            assert.equal(actor.concentration?.id,body.concentrationId)
            assert.ok(!actor.actions.includes(action),"Палочка недоступна в облике зверя")
            assert.deepEqual(body.original.pools,pools,"Неверная цена превращения до возвращения")
            ctx.sim.endConcentration(ctx.state,actor)
            assert.ok(!actor.srdForm && actor.actions.includes(action),"Действие не вернулось вместе с владельцем")
        }
        assert.deepEqual(actor.pools,pools,"Списан неверный ресурс или неверная цена")
        if (action.costs.length) {
            actor.bonusSpent=false
            actor.turnSpellCast=null
            actor.actionSlotsRemaining=1
            assert.ok(!ctx.sim.isActionAvailable(action,ctx.state.options,actor),"Повтор без ресурса")
        }
        row.costVerified=true
        assert.ok(isDeepStrictEqual(before,item),"Изменился исходный предмет")
        row.sourceIntact=true
    } catch(error) {
        row.issues.push(String(error.message).replaceAll(/\s+/g," ").slice(0,180))
    }
    return row
}

export function exerciseCasts(items,data,templates) {
    const documents=new Map(data.items.map(d=>["Compendium.dnd5e.items.Item."+d._id,d]))
    const results=[]
    const wearers=new Map()
    for (const descriptor of items) {
        if (!descriptor.casts.some(c=>c.imported)) continue
        const classId=["staff-of-healing","staff-of-the-woodlands","necklace-of-prayer-beads"].includes(descriptor.key) ? "druid" : "wizard"
        if (!wearers.has(classId)) {
            const hero=templates.get(classId)
            wearers.set(classId,{...hero,items:hero.items.filter(i=>i.type==="class")})
        }
        const wearer=wearers.get(classId)
        for (const cast of descriptor.casts) if (cast.imported)
            results.push(one(cast,descriptor,documents.get(descriptor.uuid),data.spells,wearer,classId,templates.get(classId)))
    }
    return results
}
