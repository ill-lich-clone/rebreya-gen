import test from "node:test"
import assert from "node:assert/strict"

import {prepare} from "../srd/summon-fixture.mjs"
import {add,rule} from "./fixture.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {canReact} from "../../scripts/srd/core.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {enterGroup} from "../../scripts/combat/summon-turns.mjs"
import {fighter} from "../srd/duel.mjs"
import {magicalAttack} from "../../scripts/combat/damage-traits.mjs"
const boost=rule("summon-boost",{hp:"2level",magical:true})
const master=rule("summon-master",{physical:4,flat:20})
function caller({profile="giant-elk",count=1,level=6,elite=false,cast=true}={}){
    const c=prepare("conjure-animals",{profile,count})
    c.actor.level=level
    add(c.actor,boost,...elite?[master]:[])
    if(cast)assert.ok(c.finish())
    const [unit]=c.party()
    c.hurt=(n,t=unit)=>c.sim.applyDamage(c.state,c.target,t,c.target.actions[0]??{type:"srd",name:"Проверка",tags:[]},n,c.roundStats,
        {roller:c.roller,adjusted:true})
    return {...c,unit}
}
test("Усиливается только одиночный призыв, природное оружие магическое с уровня 6",()=>{
    for(const level of [5,6]){
        const {unit}=caller({level})
        assert.equal(unit.maxHP,42+2*level)
        assert.equal(unit.baseMaxHP,unit.maxHP)
        assert.equal(unit.initialHP,unit.maxHP)
        assert.equal(unit.currentHP,unit.maxHP)
        const ram=unit.actions.find(a=>a.name==="Ram")
        assert.equal(magicalAttack(ram),level>=6)
        assert.equal(magicalAttack(ram.attacks[0]),level>=6)
    }
    const c=caller({profile:"brown-bear",count:2,elite:true})
    assert.equal(c.party().length,2)
    for(const t of c.party()){
        assert.equal(t.maxHP,34)
        assert.equal(t.abilityMods.str,4)
        assert.ok(!magicalAttack(t.actions[0]))
    }
})
test("Возвращение стоит реакции владельца, единожды на существо, без бессмертия и восстановления от распада",()=>{
    for(const unavailable of [false,true]){
        const {actor,unit,hurt,target}=caller()
        actor.reactionAvailable=!unavailable
        hurt(unit.currentHP)
        if(!unavailable){
            assert.equal(unit.currentHP,12)
            assert.equal(actor.healingDone,12)
            assert.equal(unit.lifeState,"active")
            assert.ok(!canReact(actor))
            actor.reactionAvailable=true
            hurt(12)
        }
        assert.ok(unit.dead)
        assert.equal(unit.currentHP,0)
        assert.notEqual(target.currentHP,0)
    }
})
test("Мастер усиливает все физические модификаторы и связанные атаки, четыре кости бурого медведя дают 8 хитов",()=>{
    const c=caller({profile:"brown-bear",elite:true})
    const t=c.unit
    assert.equal(t.maxHP,34+12+8)
    assert.deepEqual([t.abilityMods.str,t.abilityMods.dex,t.abilityMods.con],[6,2,5])
    assert.deepEqual([t.saveBonuses.str,t.saveBonuses.dex,t.saveBonuses.con],[6,2,5])
    assert.equal(t.initiativeBonus,2)
    const hit=t.actions.find(a=>a.name==="Claws")
    assert.equal(hit.attackBonus,8)
    assert.equal(hit.attacks[0].attackBonus,8)
    assert.ok(t.actions[0].components.every(p=>p.attackBonus===8 && magicalAttack(p)))
    const hp=c.target.currentHP
    c.sim.resolveAttackDamage(c.state,t,c.target,hit,c.roller,c.roundStats)
    assert.equal(c.target.currentHP,hp-10)
})
test("Команда жить исправляет только достижимый провал в пределах 30 футов и расходует реакцию",()=>{
    for(const [gap,feet,ok] of [[4,30,true],[5,30,false],[1,35,false]]){
        const c=caller({elite:true})
        c.unit.position={x:c.actor.position.x+feet/5,y:c.actor.position.y}
        const result={total:12}
        const saved=srdEvent({...c,actor:c.unit},"saveFailed",{ability:"wis",mode:{},dc:12+gap,roll:10,bonus:2,result})
        assert.equal(!!saved,ok)
        assert.equal(canReact(c.actor),!ok)
        assert.equal(result.total,ok?16:12)
    }
})
test("Новый призыв отнимает прежние бонусы. Восстановленные хиты остаются в пределах базового максимума",()=>{
    const c=caller({elite:true})
    const old=c.unit
    const construct=fighter("new","party",[])
    construct.summonProfile="object-medium"
    enterGroup(c.sim,c.state,c.actor,c.roller,[construct],{key:"animate-objects",action:c.action,slot:5,count:1})
    assert.equal(old.currentHP,42)
    assert.equal(old.maxHP,42)
    assert.equal(old.abilityMods.str,4)
    assert.equal(old.initiativeBonus,3)
    assert.equal(old.actions[0].attackBonus,6)
    assert.ok(!magicalAttack(old.actions[0]))
    assert.equal(construct.maxHP,120+12+20)
    c.hurt(42)
    assert.ok(old.dead)
})
test("Обработка пакета принимает ровно законное усиление и отвергает подмену хитов и владельца",()=>{
    const c=caller({elite:true,cast:false})
    const sim=new EncounterSimulator({combatants:[c.actor,c.target],options:{seed:"bond",maxRounds:2}})
    sim.runTurn=(s,t,r,stats)=>{
        if(s.round===1 && t.name===c.actor.name)sim.resolveTurnAction(s,t,t.actions.find(a=>a.srd?.key==="conjure-animals"),r,stats)
        return false
    }
    const run=sim.runOnce(1)
    assert.equal(run.summons[0].initialHP,42+12+10)
    const expected=expectedParticipants(sim)
    assert.ok(validResult(run,2,expected))
    for(const hp of [42,54,65]){
        const copy=structuredClone(run)
        copy.summons[0].initialHP=hp
        assert.ok(!validResult(copy,2,expected))
    }
    const original=prepare("conjure-animals",{profile:"giant-elk",count:1})
    assert.ok(!validResult(run,2,expectedParticipants({combatants:[original.actor,original.target]})))
})

import {existsSync,readFileSync} from "node:fs"
import {readPacks,packDirectory} from "../heroes/srd-fixture.mjs"
import * as compile from "../../tools/compile-summons.mjs"

test("Метаданные всех 117 профилей воспроизводятся по размеру костей и типам природного оружия SRD",{
    skip:!existsSync(packDirectory)
},async()=>{
    assert.equal(typeof compile.compileSummonTraits,"function")
    const {monsters}=await readPacks(["monsters"])
    const data=compile.compileSummonTraits(monsters)
    assert.equal(data,readFileSync(new URL("../../scripts/origins/summon-traits.mjs",import.meta.url),"utf8").replaceAll("\r\n","\n"))
    const {summonTraits}=await import("../../scripts/origins/summon-traits.mjs")
    assert.equal(Object.keys(summonTraits).length,117)
    assert.equal(summonTraits["giant-elk"].hd,5)
    assert.equal(summonTraits.satyr.natural.length,1)
})
