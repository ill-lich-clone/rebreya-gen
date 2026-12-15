import test from "node:test"
import assert from "node:assert/strict"

import {fighter,setup} from "../srd/duel.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {has} from "../../scripts/srd/core.mjs"
import {add,rule} from "./fixture.mjs"

function pair(key,other=key,defenses=[]){
    const c=setup([key],defenses)
    const {actor:a,state,sim,target:t}=c
    const b=fighter("b","party",[other],{position:{x:2,y:2}})
    t.position={x:8,y:2}
    t.srd.kind="humanoid"
    t.maxHP=t.currentHP=500
    state.srdTurn=1
    state.combatants.push(b)
    const spell=(f)=>f.actions.find(x=>x.srd?.key===(f===a?key:other))
    for(const f of [a,b]){
        add(f,rule("joint-spells"))
        f.spellSlots={[spell(f).spellLevel]:{value:1,max:1}}
    }
    const roller=state.roller=new DiceRoller(()=>.4)
    const cast=(actor,action=spell(actor))=>{
        state.turn={actor}
        state.srdTurn++
        return sim.resolveTurnAction(state,actor,action,roller,c.roundStats)
    }
    return {...c,roller,a,b,t,cast,spell,left:f=>f.spellSlots[spell(f).spellLevel].value}
}
test("Две ячейки за один Огненный шар, 12к6, +3 к Сл, исходные карточки неизменны",()=>{
    const {a,b,t,cast,left,spell}=pair("fireball")
    t.saveBonuses.dex=8
    const before=JSON.stringify([spell(a),spell(b)])
    assert.ok(cast(a))
    assert.equal(left(a),0)
    assert.ok(a.turnActionSpent && a.concentration)
    assert.equal(t.currentHP,500)
    assert.equal(left(b),1)
    assert.ok(cast(b))
    assert.equal(t.currentHP,500-12*3)
    assert.equal(left(b),0)
    assert.equal(a.actionUses[spell(a).name],1)
    assert.equal(b.actionUses[spell(b).name],1)
    assert.ok(!a.concentration && !b.concentration)
    assert.equal(JSON.stringify([spell(a),spell(b)]),before)
})
test("Совместный Метеоритный дождь усиливает оба типа урона, дальность, но не затрагивает старшего заклинателя",()=>{
    const {a,b,t,cast}=pair("meteor-swarm")
    t.saveBonuses.dex=-10
    t.position.x=1200
    assert.ok(cast(a) && cast(b))
    assert.equal(t.currentHP,500-30*3-30*3)
    assert.equal(a.currentHP,120)
})
test("Заклинание может исходить от любого мага, для атаки берётся лучший бонус +5",()=>{
    for(const first of [true,false]){
        const {a,b,t,cast,spell}=pair("guiding-bolt")
        spell(a).attackBonus=8
        spell(b).attackBonus=1
        a.position.x=first?4:1
        b.position.x=first?1:4
        a.position.y=b.position.y=2
        t.position.x=40
        t.AC=22
        assert.ok(cast(a) && cast(b))
        assert.equal(t.currentHP,500-6*3)
    }
})
test("Оба поддерживают одно Удержание, потеря концентрации любого снимает состояние и освобождает обоих",()=>{
    for(const first of [true,false]){
        const {a,b,t,cast,sim,state}=pair("hold-person")
        t.saveBonuses.wis=9
        assert.ok(cast(a) && cast(b))
        assert.ok(has(t,"paralyzed"))
        assert.ok(a.concentration?.id)
        assert.equal(a.concentration.id,b.concentration?.id)
        sim.endConcentration(state,first?a:b,{reason:"срыв"})
        assert.ok(!a.concentration && !b.concentration && !has(t,"paralyzed"))
    }
})
test("Совместное лечение удваивает итоговые хиты, без увеличения количества кубов лечения",()=>{
    const {a,b,cast}=pair("heal")
    a.currentHP=1
    a.maxHP=300
    assert.ok(cast(a))
    assert.equal(a.currentHP,1)
    assert.ok(cast(b))
    assert.equal(a.currentHP,141)
})
test("При одиночной попытке следующий ход или провал концентрации теряет оплаченную ячейку, второй маг колдует один",()=>{
    for(const damage of [true,false]){
        const c=pair("fireball")
        const {a,b,cast,left,sim,state,t,roller}=c
        assert.ok(cast(a))
        if(damage)sim.rollConcentration(state,a,80,roller)
        else srdEvent({...c,actor:a},"start")
        assert.equal(left(a),0)
        assert.ok(!a.concentration)
        assert.equal(t.currentHP,500)
        assert.ok(cast(b))
        assert.equal(t.currentHP,500-8*3)
    }
})
test("Без общей черты, того же заклинания, ячейки или в 20 футах маг колдует сразу",()=>{
    for(const setup of ["trait","other","slot","distance"]){
        const {a,b,t,cast}=pair("fireball",setup==="other"?"shatter":"fireball")
        if(setup==="trait")delete b.srd.origins
        if(setup==="slot")b.spellSlots[3].value=0
        if(setup==="distance")b.position.x=5
        assert.ok(cast(a))
        assert.equal(t.currentHP,500-8*3)
        assert.ok(!a.concentration)
    }
})
test("Контрзаклинание 3-го круга проверяет совместный шар как заклинание 5-го",()=>{
    for(const bonus of [5,6]){
        const {a,b,t,cast}=pair("fireball","fireball",["counterspell"])
        t.srd.mod=bonus
        t.abilityMods.int=bonus
        t.actions.find(x=>x.srd?.key==="counterspell").srd.castMod=bonus
        t.reactionAvailable=true
        assert.ok(cast(a))
        assert.ok(t.reactionAvailable)
        assert.ok(cast(b))
        assert.ok(!t.reactionAvailable)
        assert.equal(t.currentHP,bonus===5?500-12*3:500)
    }
})

test("Оба ИИ завершают заклинание в одном раунде и его повторяемый результат проходит проверку воркера",()=>{
    const {a,b,t,sim}=pair("guiding-bolt")
    t.position.x=8
    const game=new sim.constructor({combatants:[a,b,t],options:{seed:"pair-turn",maxRounds:1,
        showDebugRun:true,useTacticalVariance:false,useInitiative:false}})
    const r=game.runOnce()
    assert.deepEqual(r,game.runOnce())
    assert.ok(r.party.every(f=>f.resourcesUsed===1))
    assert.ok(r.debugLog.some(x=>x.includes("применяют заклинание вместе")))
    assert.ok(validResult(r,1,expectedParticipants(game)))
})
import {validResult,expectedParticipants} from "../../scripts/combat/run-result.mjs"
test("Снятие последнего связанного состояния без нового заклинания освобождает обоих магов",()=>{
    const {a,b,t,cast,sim,state,roller}=pair("hold-person")
    assert.ok(cast(a) && cast(b))
    assert.ok(has(t,"paralyzed"))
    t.saveBonuses.wis=21
    state.srdTurn++
    srdEvent({sim,state,actor:t,roller,roundStats:sim.createRoundStats(state)},"end")
    assert.ok(!has(t,"paralyzed") && !a.concentration && !b.concentration)
})

test("ИИ не бежит вперёд, когда противник доступен только на совместной дальности",()=>{
    const {a,b,t,sim}=pair("guiding-bolt")
    t.position.x=37
    const game=new sim.constructor({combatants:[a,b,t],options:{seed:"pair-reach",maxRounds:1,
        showDebugRun:true,useTacticalVariance:false,useInitiative:false}})
    const r=game.runOnce()
    assert.ok(r.party.every(f=>f.resourcesUsed===1 && !f.actionUses.Dash))
    assert.ok(r.debugLog.some(x=>x.includes("применяют заклинание вместе")))
})
