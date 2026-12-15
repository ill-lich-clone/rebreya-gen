import test from "node:test"
import assert from "node:assert/strict"

import {equipped,weapon,feat} from "./equipment.mjs"
import {has,srdCanTarget} from "../../scripts/srd/core.mjs"
import {fighter} from "../srd/duel.mjs"

function sample(){
    const c=equipped([weapon(),feat(1889)])
    c.target.position={x:2,y:1}
    c.start(c.actor)
    return c
}

test("Лозы увеличивают досягаемость и скорость лазания, выбирают дистанцию либо точность до броска",()=>{
    const c=sample(),{actor,target,sim,state}=c
    const hit=c.get("spear")
    assert.equal(hit.attacks[0].reach,10)
    assert.ok(actor.movement.climb>0 && actor.movement.climb===actor.movement.walk)
    const pool="origin:vine-precision"
    assert.equal(actor.pools[pool],4)
    c.roller.die=s=>s===20?9:3
    target.AC=hit.attacks[0].attackBonus+11
    const before=target.currentHP
    c.attack(hit)
    assert.equal(before-target.currentHP,8)
    target.position.x=4
    assert.equal(sim.distance(state,actor,target),15)
    assert.ok(sim.canTarget(state,actor,target,hit))
    c.attack(hit)
    assert.equal(before-target.currentHP,8)
    assert.equal(actor.pools[pool],2)
    assert.equal(actor.pools["origin:feat1889"],1)
    actor.pools[pool]=0
    assert.ok(!sim.canTarget(state,actor,target,hit))
    target.position.x=3
    assert.ok(sim.canTarget(state,actor,target,hit))
})

test("Скрученный лозами в десяти футах получает яд только на старте своего хода и может освободиться",()=>{
    const c=sample(),{actor,target}=c
    target.position.x=3
    const action=actor.actions.find(a=>a.srd?.originKey==="infection-control")
    assert.ok(action)
    assert.deepEqual(action.costs,[])
    const rolls=[19,1]
    c.roller.die=()=>rolls.shift()??1
    c.resolve(action)
    assert.ok(actor.chainHold && target.chainTether===actor.chainHold)
    assert.ok(!has(target,"grappled"))
    assert.ok(srdCanTarget(actor,fighter("other2","enemy"),c.get("spear")))
    const before=target.currentHP
    c.event({...c,actor:target},"move")
    assert.equal(target.currentHP,before)
    c.start(target)
    assert.equal(before-target.currentHP,9)
    rolls.push(20,1)
    assert.ok(c.event({...c,actor:target},"escape"))
    assert.ok(!actor.chainHold && !target.chainTether)
    c.start(target)
    assert.equal(before-target.currentHP,9)
})

test("Скрученного можно освободить действием соседнего союзника, который достаёт до цели",()=>{
    const c=sample(),{actor,target,state}=c
    const friend=fighter("helper","enemy")
    friend.position={x:4,y:1}
    state.combatants.push(friend)
    const rolls=[20,1,20,1]
    c.roller.die=()=>rolls.shift()??1
    c.resolve(actor.actions.find(a=>a.srd?.originKey==="infection-control"))
    assert.ok(target.chainTether)
    target.currentHP=4
    c.start(friend)
    const ctx={...c,actor:friend}
    assert.ok(!c.event(ctx,"escape"))
    friend.position.x=3
    assert.ok(c.event(ctx,"escape"))
    assert.equal(friend.actionUses.Escape,1)
    assert.ok(!target.chainTether && !actor.chainHold)
    assert.ok(!state.originTethers?.size)
})
