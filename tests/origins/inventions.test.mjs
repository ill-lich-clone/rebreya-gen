import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {validResult,expectedParticipants} from "../../scripts/combat/run-result.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {applyCondition,has,save} from "../../scripts/srd/core.mjs"
function device(mode,n=4){
    const c=battle(rule("infusions",{mode,...n&&{uses:n}}))
    c.roll(.5)
    c.state.roller=c.roller
    c.actor.srd.infusion={mode,id:"item"}
    c.actor.abilityMods.int=4
    c.actor.reactionAvailable=true
    c.actor.srd.carriesShield=mode==="repulsion"
    c.left=()=>c.actor.pools["origin:infusions"]
    return c
}
test("Усилитель разума тратит реакцию и заряд только после провала концентрации",()=>{
    const c=device("mind"),{actor:a}=c
    a.concentration={id:"magic"}
    const takes=()=>c.sim.rollConcentration(c.state,a,6,c.roller)
    assert.ok(takes())
    assert.equal(c.left(),4)
    c.roll(.05)
    assert.ok(takes())
    assert.equal(c.left(),3)
    assert.ok(!a.reactionAvailable && a.concentration)
    assert.ok(!takes())
    assert.ok(!a.concentration)
    assert.equal(c.left(),3)
})
test("Доспех магической силы исправляет слабый бросок Силы, защищает от падения и ничего не тратит на безнадёжный бросок",()=>{
    const c=device("strength",6),{actor:a}=c
    assert.equal(check(c,a,"str",13,{total:0}),15)
    assert.equal(c.left(),5)
    assert.equal(check(c,a,"str",18,{total:0}),11)
    assert.equal(c.left(),5)
    assert.ok(save(c,a,"str",14))
    assert.equal(c.left(),4)
    assert.ok(!applyCondition(c,a,"prone"))
    assert.equal(c.left(),3)
    assert.ok(applyCondition(c,a,"prone"))
    assert.equal(c.left(),3)
})
test("Отталкивающий щит работает только против попадания вблизи и только один раз до своего хода",()=>{
    const c=device("repulsion"),{actor:a,target:t}=c
    const receives=action=>c.sim.resolveAttackDamage(c.state,t,a,action,c.roller,c.roundStats)
    assert.ok(receives(strike({tags:["rwak","ranged","weaponAttack"]})))
    assert.equal(c.left(),4)
    assert.ok(receives(strike()))
    assert.equal(c.left(),3)
    assert.equal(c.sim.distance(c.state,a,t),20)
    assert.ok(!a.reactionAvailable)
})
test("Светящееся оружие создаёт подвижный свет, при попадании может ослепить до конца следующего хода атакующего",()=>{
    const c=device("radiant"),{actor:a,target:t}=c
    assert.ok(c.resolve("infusions"))
    assert.equal(c.state.srdZones.at(-1).zone.radius,30)
    assert.equal(c.state.srdZones.at(-1).zone.dimRadius,60)
    assert.equal(c.left(),4)
    t.saveBonuses.con=-4
    assert.ok(c.sim.resolveAttackDamage(c.state,t,a,strike(),c.roller,c.roundStats))
    assert.ok(has(t,"blinded"))
    assert.equal(c.left(),3)
    c.event({...c,actor:t},"start")
    c.event({...c,actor:t},"end")
    assert.ok(!has(t,"blinded"))
})
test("Кольцо не конвертирует старшие ячейки и сохраняет восстановленный слот магии договора",()=>{
    const c=device("ring",1),{actor:a}=c
    a.spellSlots={4:{max:1,value:0}}
    assert.ok(!c.resolve("infusions"))
    a.spellSlots[3]={max:1,value:0,pact:{max:1,value:0}}
    assert.ok(c.resolve("infusions"))
    assert.equal(a.spellSlots[3].value,1)
    assert.equal(a.spellSlots[3].pact.value,1)
    assert.equal(c.left(),0)
    assert.equal(a.spellSlots[4].value,0)
})
test("Сапоги возвращают бонусным действием только на свободную точку из текущего хода",()=>{
    const c=device("boots",0),{actor:a,target:t}=c
    a.position={x:0,y:1}
    t.position={x:4,y:1}
    c.turn(a)
    a.position={x:3,y:1}
    c.sim.moved(c.state,a,c.roller,c.roundStats,15)
    const block=c.enemy("block")
    block.position={x:0,y:1}
    assert.ok(!c.resolve("infusions"))
    block.position={x:9,y:1}
    assert.ok(c.resolve("infusions"))
    assert.equal(a.position.x,0)
    assert.ok(a.bonusSpent)
    c.next()
    assert.ok(!c.resolve("infusions"))
})

test("Подготовленный гомункул действует сразу после владельца и каждый ход снова требует бонусное действие",()=>{
    const c=device("servant",0),{actor:a}=c
    const run=()=>{
        const sim=new c.sim.constructor({combatants:[a,c.target],
            options:{seed:"homunculus",maxRounds:3,showDebugRun:true,useInitiative:false}})
        return sim.runOnce()
    }
    const r=run()
    assert.equal(r.summons?.length,1)
    const [t]=r.summons
    assert.equal(t.summonSource,"infused-servant")
    assert.equal(t.maxHP,5)
    assert.equal(t.initiative,r.party[0].initiative)
    assert.equal(r.events.filter(e=>e.type==="summonOrder" && e.bonus).length,3)
    assert.ok(r.events.some(e=>e.actorId===t.id && e.type==="action"))
    assert.deepEqual(run(),r)
    const expected=expectedParticipants({combatants:[a,c.target]})
    assert.ok(validResult(r,3,expected))
    const fake=structuredClone(r)
    ++fake.summons[0].initialHP
    assert.ok(!validResult(fake,3,expected))
    delete a.srd.infusion
    assert.ok(!run().summons?.length)
})

import {placeServant} from "../../scripts/origins/servant.mjs"
import {companionTurns} from "../../scripts/srd/summon-control.mjs"
test("Гомункул без приказа уклоняется, при недееспособности хозяина атакует, при гибели исчезает",()=>{
    const c=device("servant",0),{actor:a,state,roller,sim,roundStats}=c
    a.bonusSpent=true
    placeServant(sim,state,a,roller)
    placeServant(sim,state,a,roller)
    assert.equal(state.summonedCreatures.length,1)
    const [t]=state.summonedCreatures
    companionTurns(sim,state,a,roller,roundStats)
    assert.ok(t.activeEffects.some(e=>e.kind==="dodge"))
    assert.ok(!t.actionUses["Силовой удар"])
    state.round++
    a.conditions.push({id:"incapacitated",remainingRounds:1})
    companionTurns(sim,state,a,roller,roundStats)
    assert.equal(t.actionUses["Силовой удар"],1)
    sim.finishDeath({...c,actor:c.target},a)
    assert.ok(t.dead && !t.engaged && t.excluded)
})
