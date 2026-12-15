import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {prepareGuards} from "../../scripts/srd/guards.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"

function rescue(trait,x=3,blocked=null){
    const c=battle()
    const guard=c.enemy("guard",{position:{x,y:1},AC:25,speed:30})
    c.guard=guard
    guard.actions=[strike()]
    guard.reactionAvailable=true
    guard.movementSpent=20
    add(guard,trait)
    c.target.currentHP=6
    c.target.AC=17
    c.actor.AC=14
    c.roll(.5)
    if(blocked!==null){
        c.target.start=guard.start=true
        const grid={type:1,size:100,distance:5,units:"ft",diagonals:0}
        const walls=blocked?[{_id:"wall",c:[300,0,300,400],move:20,sight:20}]:[]
        c.state.roller=c.roller
        startEncounter(c.sim,c.state,captureScene({id:"scene",width:1200,height:400,grid,walls,environment:{globalLight:{enabled:true,bright:true}}}))
    }
    prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
    return c
}
const guard=rule("vigilant-guardian",{range:5,uses:1})
const unity=rule("solidarity",{uses:"pb",range:120,penalty:5})
test("Бдительный страж меняется местами только при попадании и сам получает удар даже с более высоким КД",()=>{
    for(const world of [null,false,true]){
        const c=rescue(guard,3,world)
        c.roll(.1)
        assert.equal(c.attempt(),false)
        assert.equal(c.guard.reactionAvailable,true)
        c.roll(.5)
        assert.equal(c.attempt(),true)
        assert.equal(c.target.position.x,world?2:3)
        assert.equal(c.guard.position.x,world?3:2)
        assert.equal(c.guard.reactionAvailable,!!world)
        assert.equal(c.guard.pools["origin:vigilant-guardian"],world?1:0)
        assert.equal(c.guard.currentHP,world?120:113)
        assert.equal(c.target.currentHP,world?0:6)
    }
})

test("Сплочённость позволяет сблизиться на половину скорости и сбить атаку, сохраняя счётчик своего хода",()=>{
    for(const scene of [false,true]){
        const c=rescue(unity,4,scene?false:null)
        assert.equal(c.attempt(),false)
        assert.equal(c.actor.currentHP,113)
        assert.equal(c.target.currentHP,6)
        assert.equal(c.guard.movementSpent,20)
        assert.equal(c.sim.distance(c.state,c.guard,c.actor),5)
        assert.equal(c.guard.reactionAvailable,false)
        assert.equal(c.guard.pools["origin:solidarity"],3)
        assert.ok(c.attempt())
        assert.equal(c.target.currentHP,0)
    }
})
test("Сплочённость со стены не работает, слишком далёкая цель и промах не дают штрафа",()=>{
    for(const [x,blocked,used] of [[4,true,false],[8,false,false],[3,false,true]]){
        const c=rescue(unity,x,blocked)
        c.actor.AC=30
        assert.equal(c.attempt(),true)
        assert.equal(c.guard.reactionAvailable,!used)
        assert.equal(c.target.currentHP,0)
    }
})
