import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {expectedParticipants,validResult} from "../../scripts/combat/run-result.mjs"
import {EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {originalTeam,has,detach} from "../../scripts/srd/core.mjs"
import {directiveFor} from "../../scripts/srd/compulsion.mjs"

function animals(cr="1/4"){
    const c=battle(rule("command-beast"),rule("tame",{range:60}))
    c.target.srd.kind="beast"
    c.target.cr=cr
    c.roll(.05)
    return c
}
test("Вожак меняет сторону зверя с меньшим ПО вплоть до вреда со стороны вожака. Изначальная сторона сохраняется в статистике",()=>{
    const c=animals(),{target:t,actor:a,sim,state}=c
    assert.ok(c.get("tame"))
    assert.ok(c.resolve("tame"))
    assert.ok(has(t,"charmed"))
    assert.equal(t.team,a.team)
    assert.equal(originalTeam(t),"enemy")
    assert.equal(t.srdOrder.remaining,4800)
    assert.equal(sim.getWinner(state),"party")
    const other=c.ally("friend")
    sim.applyDamage(state,other,t,c.action,4,c.roundStats,{roller:c.roller})
    assert.ok(has(t,"charmed"))
    c.hit(4)
    assert.ok(!has(t,"charmed"))
    assert.equal(t.team,"enemy")
    assert.ok(!t.srdOrder)
    assert.equal(sim.getWinner(state),null)
})
test("Зверь с большим ПО спасается бегством, успешный спасбросок защищает на сутки. Равный или неизвестный ПО автором не определён",()=>{
    for(const cr of [8,5,"",2]){
        const c=animals(cr),{target:t}=c
        if(cr===2)c.roll(.99)
        if(cr===5 || cr===""){
            assert.ok(!c.resolve("tame"))
            assert.equal(c.actor.actionSlotsRemaining,1)
        }else if(cr===8){
            assert.ok(c.resolve("tame"))
            assert.equal(t.team,"enemy")
            assert.ok(has(t,"frightened"))
            assert.equal(directiveFor(t).directive,"retreat")
        }else{
            assert.ok(c.resolve("tame"))
            c.next()
            c.roll(.05)
            assert.ok(!c.resolve("tame"))
            assert.ok(!has(t,"charmed"))
        }
    }
})
test("Дрессировщик указывает союзному зверю конкретную цель. Глухота, чужой приказ и критическое состояние мешают команде",()=>{
    const c=animals(),{sim,state,actor:a,target:t}=c
    const beast=c.ally("pet")
    beast.srd.kind="beast"
    beast.actions=[strike()]
    beast.conditions.push({id:"deafened"})
    assert.ok(!c.resolve("command-beast"))
    beast.conditions=[]
    beast.currentHP=1
    assert.ok(!c.resolve("command-beast"))
    beast.currentHP=80
    beast.srdOrder={actor:t}
    assert.ok(!c.resolve("command-beast"))
    delete beast.srdOrder
    t.srd.kind="humanoid"
    assert.ok(c.resolve("command-beast"))
    assert.equal(a.bonusSpent,true)
    assert.equal(beast.beastOrder.foe,t)
    const other=c.enemy("other",{AC:1,currentHP:2})
    assert.equal(sim.chooseTargets(state,beast,beast.actions[0])[0],t)
    detach(c,beast.beastOrder)
    assert.ok(!beast.beastOrder)
    assert.ok(sim.chooseTargets(state,beast,beast.actions[0]).includes(other))
})
test("Воркер принимает мирную победу над приручённым зверем, не выдаёт её за убийство и отбрасывает чужой идентификатор",()=>{
    const c=animals(),{actor:a,target:t}=c
    a.actions=[c.get("tame")]
    assert.ok(a.actions[0])
    a.srd.spellDC=a.actions[0].saveDC=35
    a.initiativeBonus=60
    const input={combatants:[a,t],options:{seed:"keeper",maxRounds:3}}
    const expected=expectedParticipants(input)
    const r=new EncounterSimulator(input).runOnce(0)
    assert.equal(r.winner,"party")
    assert.equal(r.rounds,1)
    assert.equal(r.party[0].kills,0)
    const beast=r.enemies[0]
    assert.equal(beast.tamedBy,r.party[0].id)
    assert.ok(!beast.dead && beast.engaged)
    assert.ok(validResult(r,3,expected))
    beast.tamedBy="foreign"
    assert.ok(!validResult(r,3,expected))
})
