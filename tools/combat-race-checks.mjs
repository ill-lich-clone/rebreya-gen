import assert from "node:assert/strict"
import {buildHero} from "../scripts/heroes/hero-factory.mjs"
import {racialFeature} from "../scripts/srd/racial-traits.mjs"
import {checkMode} from "../scripts/srd/checks.mjs"
import {sleepEligible} from "../scripts/srd/hit-point-pool.mjs"
import {imported,opponent,record,sourceOf,trial} from "./combat-origin-context.mjs"

const outside=new Set(["tinker","artificers-lore","stonecunning","trance"])
const levels=[1,6,11,16]
const breath={
    black:["acid","line"],blue:["lightning","line"],brass:["fire","line"],bronze:["lightning","line"],
    copper:["acid","line"],gold:["fire","cone"],green:["poison","cone"],red:["fire","cone"],
    silver:["cold","cone"],white:["cold","cone"]
}
const raceId=id=>"Compendium.dnd5e.races.Item."+id

function saveMode(ctx,ability,action) {
    const mode={}
    ctx.event(ctx,"saveMode",{mode,action,ability,caster:ctx.target})
    return !!mode.advantage
}

const normalize=uuid=>uuid.replace(/^(Compendium\.dnd5e\.\w+)\.(\w+)$/,"$1.Item.$2")

function verifyTraits(doc,race,t,starter,level,cls) {
    const prev=starter?.items.find(i=>i.type==="race")
    const native=prev && normalize(sourceOf(prev))===sourceOf(race)
    const answers=Object.values(race.system.advancement)
    const {skills,traits,abilities,tools}=t.system
    const find=(a,list=answers)=>list.find(b=>b._id===a._id)?.value
    for (const a of Object.values(doc.system.advancement)) {
        if (a.type!=="Trait" || a.level>level) continue
        const {grants,choices}=a.configuration
        const chosen=find(a)?.chosen
        assert.ok(Array.isArray(chosen),"Нет владений "+a._id)
        if (native) assert.deepEqual(chosen,find(a,Object.values(prev.system.advancement)).chosen)
        else {
            assert.equal(new Set(chosen).size,grants.length+choices.reduce((n,c)=>n+c.count,0),"Количество владений")
            for (const key of grants) {
                if (key.startsWith("skills:") && skills[key.slice(7)].value>=1) continue
                assert.ok(chosen.includes(key),"Потеряно владение "+key)
            }
        }
        for (const id of chosen) {
            const key=id.split(":").at(-1), kind=id.split(":")[0]
            const value=kind==="skills" ? skills[key]?.value>=1 : kind==="tool" ? tools[key]?.value>=1 :
                traits[kind==="weapon"?"weaponProf":kind]?.value.includes(key)
            assert.ok(value,"Потеряно владение "+id)
        }
    }
    const step=Object.values(doc.system.advancement).find(a=>a.type==="AbilityScoreImprovement")
    const asi=find(step)
    const fixed=step.configuration.fixed
    if (native) assert.deepEqual(asi,find(step,Object.values(prev.system.advancement)))
    else {
        const plus=asi.assignments
        let n=0
        for (const k of Object.keys(abilities)) {
            if (fixed[k]) assert.equal(plus[k],fixed[k],"Расовая прибавка "+k)
            else if (plus[k]) { assert.equal(plus[k],1); n++ }
        }
        assert.equal(n,step.configuration.points,"Свободные прибавки")
    }
    const upgrades=Object.values(cls.system.advancement).filter(a=>a.type==="AbilityScoreImprovement" && a.level<=level)
    const adjusted=Object.entries(abilities).map(([k,stat])=>{
        let base=stat.value
        if (cls.system.identifier==="barbarian" && level===20 && ["str","con"].includes(k)) base-=4
        for (const a of upgrades) base-=a.value.assignments?.[k] ?? 0
        if (native) assert.equal(base,starter.system.abilities[k].value,"Характеристика шаблона "+k)
        return base-(asi.assignments?.[k] ?? 0)
    })
    if (!native) assert.deepEqual(adjusted.sort((a,b)=>b-a),[15,14,13,12,10,8],"Базовые характеристики")
}

export function verifyRaceBuild(doc,hero,template,level,starter) {
    assert.equal(hero.level,level)
    const {senses,movement}=doc.system
    assert.equal(hero.senses.darkvision,Number((senses.ranges ?? senses).darkvision || 0))
    assert.equal(hero.srd.sizeRank,["rock-gnome","lightfoot-halfling"].includes(doc.system.identifier) ? 1 : 2)
    const cls=template.items.find(i=>i.type==="class")
    const speedBonus=cls.system.identifier==="barbarian" && level>=5 ? 10 :
        cls.system.identifier==="monk" && level>=2 ? 10+5*[6,10,14,18].filter(n=>level>=n).length : 0
    assert.equal(hero.speed,Number((movement.speeds ?? movement).walk)+speedBonus,"Скорость с учётом класса")
    const sight=template.prototypeToken.sight
    assert.equal(sight.visionMode,hero.senses.darkvision?"darkvision":"basic")
    if (hero.senses.darkvision) assert.equal(sight.range,hero.senses.darkvision)
    const roots=template.items.filter(i=>i.type==="race")
    assert.equal(roots.length,1,"Лишняя или отсутствующая раса")
    const [race]=roots
    assert.equal(template.system.details.race,race._id,"Устаревшая ссылка на расу")
    assert.equal(sourceOf(race),raceId(doc._id))
    assert.equal(race.system.identifier,doc.system.identifier)
    verifyTraits(doc,race,template,starter,level,cls)
    const grants=new Map()
    for (const step of Object.values(doc.system.advancement)) {
        if (step.level>level || !["ItemGrant","ItemChoice"].includes(step.type)) continue
        const answer=Object.values(race.system.advancement).find(a=>a._id===step._id)
        const choice=step.type==="ItemChoice"
        const entries=Object.entries((choice ? answer.value.added[0] : answer.value.added) ?? {})
        if (choice) assert.equal(entries.length,1,"Выбор расы "+step._id)
        else for (const i of step.configuration.items) if (!i.optional)
            assert.equal(entries.filter(([,uuid])=>normalize(uuid)===normalize(i.uuid)).length,1,"Выдача "+i.uuid)
        for (const [id,uuid] of entries) {
            const item=template.items.find(i=>i._id===id)
            assert.ok(item && sourceOf(item)===normalize(uuid),"Источник "+uuid)
            assert.equal(item.flags?.dnd5e?.advancementOrigin,race._id+"."+step._id)
            assert.ok(hero.srd.features[item.system.identifier],"Нет импорта "+item.system.identifier)
            if (choice && step.configuration.type==="feat")
                assert.ok(step.configuration.pool.some(i=>normalize(i.uuid)===normalize(uuid)))
            if (choice && step.configuration.type==="spell") assert.equal(item.system.level,0)
            grants.set(id,uuid)
        }
    }
    for (const item of template.items) {
        if (item.flags?.dnd5e?.advancementOrigin?.startsWith(race._id+".") ||
            item.type==="feat" && sourceOf(item)?.startsWith("Compendium.dnd5e.races."))
            assert.ok(grants.has(item._id),"Лишняя расовая выдача "+item.name)
    }
    return "progression"
}

// Evaluate one temporary Actor at a time. Keep only the result of each boundary check.
export async function exerciseRaceChoices(catalog,docs) {
    const checks=[]
    for (const doc of docs) {
        if (doc.type!=="race" || doc.system.source?.rules==="2024") continue
        const uuid=raceId(doc._id), key=doc.system.identifier
        for (const {id} of catalog.classes) {
            const source=catalog.heroes.get(id)
            const before=JSON.stringify([source,catalog.get(uuid)])
            const rows=[]
            for (const level of [1,20]) {
                const row={id,level,key,uuid,issues:[]}
                rows.push(row)
                try {
                    assert.ok(catalog.races.some(o=>o.id===uuid),"Нет выбора расы")
                    const t=await buildHero(catalog,{classId:id,level,choices:{race:uuid}})
                    const hero=imported(t)
                    assert.equal(hero.srd.classes[id],level)
                    assert.ok(hero.maxHP>0)
                    verifyRaceBuild(doc,hero,t,level,source)
                    row.verified=true
                } catch (error) { record(row,error) }
            }
            const intact=JSON.stringify([source,catalog.get(uuid)])===before
            for (const row of rows) {
                row.sourceIntact=intact
                if (!intact) row.issues.push("Изменился исходный герой или раса")
                checks.push(row)
            }
        }
    }
    return checks
}

export async function exhale(catalog,uuid,key) {
    const [type,shape]=breath[key.slice(14)]
    for (const [tier,level] of levels.entries()) {
        const doc=await buildHero(catalog,{classId:"cleric",level,choices:{dragonbornAncestry:uuid}})
        const actor=imported(doc)
        const feat=doc.items.find(i=>sourceOf(i)===uuid)
        const action=actor.actions.find(a=>a.sourceId===feat?.id)
        assert.ok(feat && action && actor.srd.features[key],"Происхождение не выдало выдох")
        assert.ok(actor.resistances.includes(type))
        assert.equal(action.damageType,type)
        assert.equal(action.damageFormula,(2+tier)+"d6")
        assert.equal(action.actionSlot,"action")
        assert.equal(action.aoeShape,shape)
        assert.equal(action.areaSize,shape==="line"?30:15)
        if (shape==="line") assert.equal(action.areaWidth,5)
        assert.equal(action.saveDC,8+actor.proficiencyBonus+actor.abilityMods.con)
        assert.equal(action.saveAbility,["poison","cold"].includes(type)?"con":"dex")
        const second=opponent("second",4)
        const {sim,state,cast,target,roller,start}=trial(actor,[second])
        start()
        let saves=0
        roller.d20=()=>++saves===1 ? 1 : 20
        roller.die=()=>3
        const pool=action.costs[0]?.key
        const slots=structuredClone(actor.spellSlots)
        assert.equal(actor.pools[pool],1)
        assert.ok(cast(action),"ИИ не смог выполнить выдох")
        const full=3*(2+tier)
        assert.deepEqual([target,second].map(t=>t.maxHP-t.currentHP).sort((a,b)=>a-b),[Math.floor(full/2),full],key)
        assert.equal(actor.currentHP,actor.maxHP)
        assert.equal(actor.pools[pool],0)
        assert.deepEqual(actor.spellSlots,slots)
        actor.actionSlotsRemaining=1
        assert.equal(sim.isActionAvailable(action,state.options,actor),false)
    }
    return "damage"
}

async function legacy(catalog) {
    for (const level of [1,3,5]) {
        const doc=await buildHero(catalog,{classId:"sorcerer",level})
        const actor=imported(doc)
        const race=doc.items.find(i=>i.type==="race")
        const grants=new Map(doc.items.filter(i=>i.type==="spell" && i.flags?.dnd5e?.advancementOrigin?.startsWith(race._id+"."))
            .map(i=>[i.system.identifier,i.id]))
        assert.ok(grants.has("thaumaturgy"))
        assert.equal(grants.has("hellish-rebuke"),level>=3)
        assert.equal(grants.has("darkness"),level>=5)
        if (level<3) continue
        const {hit,target,cast,start,roller}=trial(actor)
        const find=key=>actor.actions.find(a=>a.sourceId===grants.get(key) && !a.srd?.metamagic)
        const slot=structuredClone(actor.spellSlots)
        const reply=find("hellish-rebuke")
        assert.equal(reply.spellLevel,2)
        assert.equal(reply.srd.castAbility,"cha")
        roller.d20=()=>1
        roller.die=()=>3
        start()
        target.team=actor.team
        hit(1)
        assert.equal(actor.reactionAvailable,true)
        assert.equal(actor.pools[reply.costs[0].key],1)
        assert.equal(target.currentHP,target.maxHP)
        target.team="enemy"
        hit(1)
        assert.equal(target.maxHP-target.currentHP,9,"Урон Адского возмездия")
        assert.equal(actor.reactionAvailable,false)
        assert.equal(actor.pools[reply.costs[0].key],0)
        if (level>=5) {
            const dark=find("darkness")
            assert.equal(actor.pools[dark.costs[0].key],1)
            actor.turnSpellCast={}
            assert.ok(cast(dark))
            assert.ok(actor.concentration)
            assert.equal(actor.pools[dark.costs[0].key],0)
        }
        assert.deepEqual(actor.spellSlots,slot)
    }
    return "reaction"
}

function effectCheck(ctx,key,feat) {
    const {actor,hit,state,roller,target,event,start}=ctx
    assert.ok(actor.srd.features[key],"Нет свойства после импорта")
    switch(key) {
        case "fey-ancestry":
            assert.equal(sleepEligible(actor),false)
            assert.ok(saveMode(ctx,"wis",{conditionPayload:{id:"charmed"}}))
            break
        case "lucky": {
            const dice=[1,12]
            roller.die=()=>dice.shift()
            assert.equal(roller.d20(checkMode(ctx,actor,"dex")),12)
            return "check"
        }
        case "brave":
            assert.ok(saveMode(ctx,"wis",{conditionPayload:{id:"frightened"}}))
            break
        case "gnome-cunning":
            for (const ability of ["int","wis","cha"]) assert.ok(saveMode(ctx,ability,{tags:["spell"]}))
            assert.equal(saveMode(ctx,"str",{tags:["spell"]}),false)
            break
        case "dwarven-resilience":
        case "hellish-resistance": {
            const type=key==="dwarven-resilience"?"poison":"fire"
            if (type==="poison") assert.ok(saveMode(ctx,"con",{damageType:type}))
            hit(11,type,"save")
            assert.equal(actor.maxHP-actor.currentHP,5,"Сопротивление при получении урона")
            if (actor.srd.features["uncanny-dodge"]) {
                assert.ok(actor.reactionAvailable)
                hit(11,type)
                assert.equal(actor.maxHP-actor.currentHP,7,"Сопротивление и Невероятное уклонение")
                assert.ok(!actor.reactionAvailable)
            }
            break
        }
        case "dwarven-toughness":
            assert.equal(actor.maxHP,8+5*(actor.level-1)+(actor.abilityMods.con+1)*actor.level)
            return "progression"
        case "savage-attacks": {
            const melee={type:"attack",tags:["melee","weaponAttack"],damageType:"slashing",damageFormula:"2d6",
                damageParts:[{type:"slashing",formula:"2d6"}]}
            const parts=event(ctx,"attack",{action:melee,target,critical:true})
            assert.ok(parts.some(p=>p.formula==="2" && p.type==="slashing"))
            return "damage"
        }
        case "relentless-endurance": {
            assert.ok(!actor.actions.some(a=>a.sourceId===feat.id && a.type==="heal"))
            const pool=actor.srd.poolKeys[key]
            assert.equal(actor.pools[pool],1)
            hit(actor.maxHP)
            assert.equal(actor.currentHP,1)
            assert.equal(actor.pools[pool],0)
            hit(2)
            assert.equal(actor.currentHP,0)
            break
        }
        case "naturally-stealthy": {
            const blocker=opponent("cover",4)
            blocker.team=actor.team
            state.combatants.push(blocker)
            target.position.x=6
            target.passivePerception=10
            const world=start()
            roller.die=()=>16
            assert.ok(world.canSee(target,actor))
            assert.ok(ctx.sim.tryHide(state,actor,roller,true))
            assert.equal(actor.actionSlotsRemaining,0)
            assert.ok(!world.canSee(target,actor))
            blocker.position.y++
            assert.ok(world.canSee(target,actor))
            blocker.position.y--
            assert.ok(world.canSee(target,actor))
            return "detection"
        }
        case "halfling-nimbleness": {
            const world=start()
            const foe=opponent("foe",6)
            const path=world.path(actor,foe,5,[actor,target,foe],null,null,b=>Math.abs(b.y-2.5)>.05)
            assert.equal(path[0]?.cost,10)
            assert.ok(path[0].passageCost>10)
            return "movement"
        }
        default: assert.fail("Не проверено срабатывание в бою")
    }
    return "defense"
}

export async function exerciseRaces(catalog,docs,templates,select=()=>true) {
    const races=[],raceChecks=[],byOrigin=new Map()
    for (const [classId,t] of templates) for (const i of t.items) {
        if (!["race","feat"].includes(i.type)) continue
        const uuid=sourceOf(i)
        if (uuid?.startsWith("Compendium.dnd5e.races.Item.")) byOrigin.set(uuid,{classId,t,i})
    }
    for (const doc of docs) {
        if (!["race","feat"].includes(doc.type) || doc.system.source?.rules==="2024") continue
        const uuid=raceId(doc._id), key=doc.system.identifier, type=doc.type
        const source=byOrigin.get(uuid)
        const recognized=type==="race" ? source?.i.system.identifier===key : racialFeature({type,uuid})===key
        const status=outside.has(key) ? "noncombat" : "combat"
        races.push({uuid,key,type,status,recognized})
        if (status==="noncombat" || !select(key)) continue
        const row={uuid,key,issues:[],observed:[],classId:source?.classId ?? "cleric"}
        raceChecks.push(row)
        const original=JSON.stringify(source?.i ?? doc)
        try {
            assert.ok(recognized,"Источник не распознан")
            let observation
            if (key.startsWith("breath-weapon-")) observation=await exhale(catalog,uuid,key)
            else {
                assert.ok(source,"Нет выдачи из пака в шаблоне")
                const hero=imported(source.t)
                if (type==="race") observation=verifyRaceBuild(doc,hero,source.t,20,catalog.heroes.get(source.classId))
                else if (key==="infernal-legacy") observation=await legacy(catalog)
                else observation=effectCheck(trial(hero),key,source.i)
            }
            row.sourceIntact=original===JSON.stringify(source?.i ?? doc)
            assert.ok(row.sourceIntact,"Исходные данные изменились")
            row.observed.push(observation)
            row.triggered=true
        } catch (error) { record(row,error) }
    }
    return {races,raceChecks}
}
