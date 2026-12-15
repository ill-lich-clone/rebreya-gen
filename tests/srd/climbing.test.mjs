import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"

const wall=(end=1400,door=0)=>({id:"support",c:[100,0,100,end],door,ds:0,move:20,sight:20})
function scene({walls=[wall()],x=2,z=20,ceiling=80}={}) {
    const c=verticalScene(["spider-climb"],{walls,x,ceiling})
    const {actor,sim,state,target,action,roller,roundStats}=c
    target.position.elevation=z
    actor.movementSpent=actor.diagonalSteps=0
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    const move=()=>sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    const path=()=>state.world.path(actor,target,5,state.combatants)
    const end=()=>detach({...c,event:srdEvent},effect(actor,"spider-climb"))
    return {...c,move,path,end}
}
test("climbing reaches a higher target on a wall, costs movement, and losing the spell causes a fall",()=>{
    const {actor,move,path,end}=scene()
    assert.equal(path().reduce((s,p)=>s+p.cost,0),15)
    move()
    assert.equal(actor.position.elevation,15)
    assert.equal(actor.movementSpent,15)
    assert.ok(!actor.flying)
    const hp=actor.currentHP
    end()
    assert.equal(actor.position.elevation,0)
    assert.ok(actor.currentHP<hp)
    assert.ok(!actor.movement.climb)
})
test("a wall can lead onto the ceiling but does not grant horizontal flight",()=>{
    const c=scene({x:4,z:15,ceiling:20})
    c.move()
    assert.equal(c.actor.position.elevation,15)
    assert.equal(c.actor.position.x,3)
    assert.equal(c.actor.movementSpent,25)
    const open=scene({x:4,z:15,ceiling:40})
    assert.equal(open.path().length,0)
    const empty=scene({walls:[],x:2,z:15,ceiling:20})
    assert.equal(empty.path().length,0)
})
test("opening the supporting door releases only the climber, and the snapshot stays unchanged",()=>{
    const c=scene({walls:[wall(1400,1)]})
    c.move()
    assert.equal(c.actor.position.elevation,15)
    assert.ok(changeDoor(c.sim,c.state,c.actor,"support",true))
    assert.equal(c.actor.position.elevation,0)
    assert.equal(c.state.scene.walls[0].ds,0)
    assert.equal(c.target.position.elevation,20)
})
test("a climber can descend a wall with the same budget, no damage and no remaining fall on expiry",()=>{
    const c=scene()
    c.move()
    assert.equal(c.actor.position.elevation,15)
    const hp=c.actor.currentHP
    c.target.position.elevation=0
    c.move()
    assert.ok(c.actor.position.elevation<=5)
    assert.ok(c.actor.movementSpent>=25)
    c.end()
    assert.equal(c.actor.currentHP,hp)
    assert.equal(c.actor.position.elevation,0)
})
