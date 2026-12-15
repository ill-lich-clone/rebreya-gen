import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {beforeRoll} from "../../scripts/origins/rolls.mjs"
const ink=(n=2)=>battle(rule("ink",{uses:n}))
const remaining=c=>c.actor.pools["origin:ink"]
const mode=(c,ctx={})=>beforeRoll(c.state,c.actor,ctx,c.target,c.action)
test("Готовая татуировка сгорает на первой атаке, не тратит действий и не складывается с преимуществом",()=>{
    const c=ink()
    assert.ok(mode(c,{advantage:true}).advantage)
    assert.equal(remaining(c),2)
    assert.ok(mode(c).advantage)
    assert.equal(remaining(c),1)
    assert.ok(!mode(c).advantage)
    assert.ok(!c.actor.bonusSpent)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.state.srdTurn++
    assert.ok(mode(c,{disadvantage:true}).advantage)
    assert.equal(remaining(c),0)
    c.state.srdTurn++
    assert.ok(!mode(c).advantage)
})
test("Бонус к проверке характеристики и следующая атака используют общие чернила, не более одного раза в ход",()=>{
    const c=ink()
    c.roll(.5)
    const attempt=()=>check(c,c.actor,"int",14,{skill:"inv"})
    const n=attempt()
    assert.equal(remaining(c),1)
    assert.equal(n,attempt()+3)
    assert.ok(!mode(c).advantage)
    c.state.srdTurn++
    assert.ok(mode(c).advantage)
    assert.equal(remaining(c),0)
})
test("Татуировка не расходуется на спасбросок или атаку при запрете преимущества",()=>{
    const c=ink()
    c.event(c,"saveFailed",{ability:"wis",mode:{},roll:8,bonus:0,dc:10})
    c.state.options.useAdvantage=false
    assert.ok(!mode(c).advantage)
    assert.equal(remaining(c),2)
})
test("Десять дополнительных футов позволяют достать цель в тот же ход. При обычном сближении расхода нет",()=>{
    for(const [gap,uses] of [[35,2],[45,1]]){
        const c=ink()
        c.target.position={x:c.actor.position.x+gap/5,y:c.actor.position.y}
        c.actor.speed=30
        c.sim.moveTowardTargetRange(c.state,c.actor,c.target,5,c.roller,c.roundStats,c.action)
        assert.equal(c.sim.distance(c.state,c.actor,c.target),5)
        assert.equal(remaining(c),uses)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!c.actor.bonusSpent)
    }
})
test("Татуировка защищает от провоцированных атак только на десяти футах перемещения",()=>{
    const c=ink(1)
    c.actor.speed=30
    c.actor.position={x:1,y:1}
    c.target.position={x:2,y:1}
    const leave=()=>c.sim.resolveOpportunityAttacks(c.state,c.actor,{x:1,y:1},{x:0,y:1},c.roller,c.roundStats,true)
    const hp=c.actor.currentHP
    c.roll(.55)
    leave()
    assert.equal(remaining(c),0)
    assert.equal(c.actor.currentHP,hp)
    assert.ok(c.target.reactionAvailable)
    assert.ok(!c.actor.disengaged)
    c.actor.movementSpent=10
    c.actor.turnActionSpent=true
    c.actor.actionSlotsRemaining=0
    leave()
    assert.ok(c.actor.currentHP<hp)
    assert.ok(!c.target.reactionAvailable)
})

import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
test("На сцене 40 футов до удара преодолеваются без Рывка. Преграда не съедает татуировку",()=>{
    for(const blocked of [false,true]){
        const c=ink()
        const {actor:a,target:t,state}=c
        state.world=createSceneRuntime(captureScene({id:"lane",width:1200,height:100,
            grid:{size:100,distance:5,type:1,units:"ft",diagonals:0},environment:{globalLight:{enabled:true,bright:true}},
            walls:blocked?[{id:"wall",c:[700,0,700,100],move:1,sight:1}]:[]}))
        a.position={x:0,y:0}
        a.speed=30
        t.position={x:9,y:0}
        c.sim.prepareMovementForAction(state,a,c.action,c.roller,c.roundStats)
        assert.equal(remaining(c),blocked?2:1)
        assert.equal(a.actionSlotsRemaining,1)
        assert.ok(!a.bonusSpent)
        if(!blocked)assert.equal(a.position.x,8)
    }
})
