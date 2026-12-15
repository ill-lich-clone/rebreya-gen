import test from "node:test"
import assert from "node:assert/strict"

import {fighter} from "../srd/duel.mjs"
import {verticalScene} from "../srd/vertical-scene.mjs"
import {add,rule,strike} from "./fixture.mjs"

function crossing(steps=3,power=true,extra=[]){
    const c=verticalScene(["cunning-action"],{extra,x:steps+2,globalLight:false,lights:[{id:"gap",x:150+steps*50,y:250,
        config:{bright:steps*2.5-1,dim:90}}]})
    const {actor:a,target:t,sim,state,roller}=c
    a.actions=[strike()]
    a.movementSpent=a.diagonalSteps=0
    a.speed=a.movement.walk=30
    t.senses.darkvision=0
    add(a,rule("skulker"))
    if(power)add(a,rule("stealth-move",{distance:15}))
    a.stealth=18
    assert.equal(state.world.illumination(a.position),"dim")
    assert.equal(state.world.illumination({...a.position,x:2}),"bright")
    assert.ok(sim.tryHide(state,a,roller))
    const moved=sim.moved.bind(sim)
    c.seen=[]
    sim.moved=(...args)=>{
        c.seen.push(state.world.canSee(t,a))
        return moved(...args)
    }
    c.go=()=>sim.prepareMovementForAction(state,a,a.actions[0],roller,c.roundStats)
    return c
}
test("Скрытный пересекает 15 футов света до следующего укрытия, без черты засада сразу теряется",()=>{
    for(const power of [true,false]){
        const c=crossing(3,power)
        c.go()
        assert.equal(c.actor.position.x,4)
        assert.deepEqual(c.seen,[!power,!power,!power])
        assert.equal(c.actor.sneaking,power)
        assert.ok(!c.actor.turnActionSpent)
    }
})

test("На 20 футов требуется новая проверка с -5 и доступное действие",()=>{
    for(const [spent,total,hidden] of [[false,20,true],[false,10,false],[true,20,false]]){
        const c=crossing(4)
        c.actor.turnActionSpent=spent
        c.actor.actionSlotsRemaining=spent?0:1
        c.actor.stealth=total
        c.actor.bonusSpent=true
        c.roller.die=()=>4
        c.go()
        assert.equal(c.actor.position.x,5)
        assert.equal(c.actor.sneaking,hidden)
        assert.ok(c.actor.turnActionSpent)
    }
})

test("Если проход прервался на свету, скрытность сразу снимается",()=>{
    const c=crossing()
    const old=c.sim.moved.bind(c.sim)
    c.sim.moved=(...args)=>{old(...args);c.actor.movementSpent=100}
    c.go()
    assert.equal(c.actor.position.x,2)
    assert.ok(!c.actor.sneaking)
    assert.ok(c.state.world.canSee(c.target,c.actor))
})

test("Открытая полоса проверяется раздельно для двух наблюдателей с разным зрением",()=>{
    const watcher=fighter("night","enemy")
    watcher.position={x:7,y:5,elevation:0,levelId:"base"}
    watcher.senses.darkvision=0
    const c=crossing(3,true,[watcher])
    watcher.senses.darkvision=60
    assert.ok(c.actor.sneakingFrom.has(watcher.id))
    c.go()
    assert.ok(c.state.world.canSee(watcher,c.actor))
    assert.ok(!c.state.world.canSee(c.target,c.actor))
    assert.deepEqual([...c.actor.sneakingFrom],[c.target.id])
})
