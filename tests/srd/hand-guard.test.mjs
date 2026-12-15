import test from "node:test"
import assert from "node:assert/strict"
import {hand} from "./arcane-hand-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {body,rayHitsBody} from "../../scripts/scene/geometry.mjs"

const corridor=[200,400].map(y=>({id:"w"+y,c:[0,y,2400,y],move:20,sight:20}))
function guard({str=26,scene={walls:corridor}}={}){
    const c=hand({mode:"guard",scene})
    if (!scene)c.target.position={x:7,y:1}
    c.target.srd.strength=str
    c.actor.AC=17
    assert.ok(c.cast())
    return c
}
function move(c,t,x,y=2) {
    t.position={...t.position,x,y}
    c.sim.moved(c.state,t,c.roller,c.roundStats,5)
}
function between(c) {
    const grid=c.state.world.grid
    return rayHitsBody(body(grid,c.actor),body(grid,c.target),body(grid,c.object()))
}

test("interposition grants only half cover against the designated foe, also for attack chance and actual attacks",()=>{
    for(const scene of [{},null]){
        const c=guard({scene})
        const {state,sim,target,actor,roundStats,roller}=c
        const other={...target,position:{...target.position,x:6},id:"different"}
        const arrow=attack()
        arrow.attackBonus=4
        if (scene) {
            assert.equal(state.world.cover(target,actor),2)
            assert.equal(state.world.cover(other,actor),0)
            assert.equal(state.world.cover(actor,target),0)
        }
        assert.equal(target.currentHP,300)
        const chance=t=>sim.estimatedAttackChance(state,t,actor,arrow,true,()=>false)
        assert.ok(Math.abs(chance(other)-chance(target)-.10)<1e-6)
        const initial=actor.currentHP
        sim.resolveAttackDamage(state,target,actor,arrow,roller,roundStats)
        assert.equal(actor.currentHP,initial)
        sim.resolveAttackDamage(state,other,actor,arrow,roller,roundStats)
        assert.equal(actor.currentHP,initial-5)
    }
})

test("Str 26 cannot cross, 27 pays for two difficult cells, other tokens follow normal paths",()=>{
    for(const str of [26,27]){
        const c=guard({str}),w=c.state.world
        assert.ok(between(c))
        const other={...c.target,id:"other"}
        const path=t=>w.path(t,c.actor,5,[])
        const steps=path(c.target)
        assert.equal(steps.length,str===26?0:5)
        assert.deepEqual(steps.map(s=>s.cost),str===26?[]:[10,10,5,5,5])
        assert.equal(w.canStep(c.target,{...c.target.position,x:6},[]),str===27)
        assert.equal(w.canStep(other,{...other.position,x:6},[]),true)
        assert.deepEqual(path(other).map(s=>s.cost),[5,5,5,5,5])
        c.next()
        assert.ok(c.command("fist"))
        assert.equal(w.cover(c.target,c.actor),0)
        assert.deepEqual(path(c.target).map(s=>s.cost),[5,5,5,5,5])
    }
})

test("follow both sides, without crossing a wall or opening a closed door",()=>{
    const c=guard({scene:{}})
    const at=c.object().position
    move(c,c.target,7,10)
    assert.notDeepEqual(c.object().position,at)
    assert.ok(between(c))
    const later=c.object().position
    move(c,c.actor,16,9)
    assert.notDeepEqual(c.object().position,later)
    assert.ok(between(c))
    const d=guard({scene:{walls:[{id:"door",door:1,ds:0,c:[0,500,2400,500],move:20,sight:20}]}})
    move(d,d.target,7,10)
    move(d,d.actor,14,8)
    assert.ok(d.object().position.y<=3)
    assert.equal(d.state.world.doors.get("door"),false)
    assert.equal(d.state.world.cover(d.target,d.actor),0)
})

test("concentration or death removes the blockage and cover on the very same scene",()=>{
    for(const death of [false,true]){
        const c=guard(),w=c.state.world
        assert.equal(w.cover(c.target,c.actor),2)
        assert.equal(w.path(c.target,c.actor,5,[]).length,0)
        if(death){
            c.target.dead=true
            srdEvent({...c,actor:c.target},"drop")
        } else c.sim.endConcentration(c.state,c.actor)
        assert.equal(w.cover(c.target,c.actor),0)
        assert.equal(w.path(c.target,c.actor,5,[]).length,5)
        assert.ok(!c.target.srdGuards?.size)
    }
})

test("movement on the abstract grid cannot skip the hand or bypass its added cost",()=>{
    for(const str of [26,27]){
        const c=guard({str,scene:null})
        const {actor,target,state,sim,roller,roundStats}=c
        const p=sim.chooseMovementPosition(state,target,actor,5,6,attack(5))
        assert.ok(p.x>2)
        sim.moveTowardTargetRange(state,target,actor,5,roller,roundStats,attack(5))
        assert.ok(target.position.x>2 && (target.movementSpent??0)<=30)
        if(str===27) {
            assert.equal(target.position.x,3)
            assert.equal(target.movementSpent,30)
        }
    }
})
