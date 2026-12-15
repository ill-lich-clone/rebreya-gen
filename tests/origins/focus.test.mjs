import test from "node:test"
import assert from "node:assert/strict"

import {setup} from "../srd/duel.mjs"
import {runSrdAction} from "../../scripts/srd/actions.mjs"
import {srdActionScore} from "../../scripts/srd/targets.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {attach,counter,effect} from "../../scripts/srd/core.mjs"
import {add,rule} from "./fixture.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"

function protect(key,value,feature=true){
    const c=setup([key,"fly"])
    c.actor.actionSlotsRemaining=1
    c.target.srd.kind="humanoid"
    c.state.turn={actor:c.actor}
    c.state.srdTurn=3
    if(feature)add(c.actor,rule("defer-concentration"))
    c.roller=new DiceRoller(()=>value)
    c.actor.concentration={id:"start",level:3,actionName:"Полёт"}
    c.first=attach({...c,action:c.actor.actions.find(a=>a.srd.key==="fly"),concentrationId:"start"},c.actor)
    c.run=()=>runSrdAction(c,srdEvent)
    return c
}
test("Перетекающие эффекты сохраняют исходную концентрацию и её эффект, ячейка второй попытки расходуется",()=>{
    for(const [key,roll] of [["banishment",.95],["ray-of-enfeeblement",0],["hold-person",.95]]){
        for(const expertise of [false,true]){
            const c=protect(key,roll,expertise)
            const old=c.actor.concentration
            const before=c.actor.spellSlots[c.action.spellLevel].value
            assert.ok(c.run(),key)
            assert.equal(c.actor.spellSlots[c.action.spellLevel].value,before-1)
            assert.equal(c.actor.concentration,expertise?old:null,key)
            assert.equal(!c.first.removed,expertise)
            assert.ok(!effect(c.target,key))
        }
    }
})
test("Попадание или провал спасброска заменяет концентрацию ровно один раз",()=>{
    for(const [key,roll] of [["banishment",0],["ray-of-enfeeblement",.95],["hold-person",0]]){
        const c=protect(key,roll)
        assert.ok(c.run(),key)
        assert.ok(c.first.removed)
        assert.notEqual(c.actor.concentration?.id,"start")
        assert.ok(c.actor.concentration,key)
        assert.equal(effect(c.target,key)?.concentrationId,c.actor.concentration.id,key)
        assert.ok(c.sim.endConcentration(c.state,c.actor))
        assert.ok(!effect(c.target,key))
    }
})
test("ИИ допускает замену короткого эффекта по броску и избегает бесконечной смены одинаковых чар",()=>{
    const c=protect("hold-person",.95)
    c.first.remaining=1
    assert.ok(srdActionScore(c)>0)
    c.actor.concentration.actionName=c.action.name
    assert.equal(srdActionScore(c),0)
    assert.equal(srdActionScore(protect("hold-person",.95,false)),0)
    assert.equal(srdActionScore(protect("barkskin",.95)),0)
})
test("Безобидный шарлатан скрывает один компонент по Обману, не может скрыть материальный и сразу два",()=>{
    for(const [vocal,somatic,material,dice,hidden] of [[1,0,0,.95,true],[0,1,0,.95,true],[1,1,0,.95,false],[0,0,1,.95,false],[0,1,0,0,false]]){
        const c=setup(["fire-bolt"],["counterspell"])
        c.roller=new DiceRoller(()=>dice)
        add(c.actor,rule("hide-components"))
        Object.assign(c.action.srd,{vocal:!!vocal,somatic:!!somatic,material:!!material})
        assert.equal(counter(c,c.action),!hidden)
        assert.equal(c.target.reactionAvailable,hidden)
    }
})

test("Ускорение из основного движка остаётся при успешном спасброске от Изгнания",()=>{
    for(const dice of [0,.95]){
        const c=protect("banishment",dice)
        c.sim.endConcentration(c.state,c.actor)
        const haste={id:"haste",name:"Ускорение",range:30,tags:["spell"],spellLevel:3,
            effect:{kind:"haste",concentration:true,durationRounds:10,targetTeam:"allies",haste:true}}
        c.sim.resolveEffectAction(c.state,c.actor,haste,c.roller,3,[c.actor])
        const old=c.actor.concentration
        assert.ok(c.actor.activeEffects.some(e=>e.concentrationId===old.id))
        assert.ok(c.run())
        assert.equal(c.actor.activeEffects.some(e=>e.concentrationId===old.id),!!dice)
        assert.equal(c.actor.concentration===old,!!dice)
    }
})
