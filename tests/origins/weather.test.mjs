import test from "node:test"
import assert from "node:assert/strict"

import {magic} from "./magic.mjs"
import {damageSection} from "../../scripts/srd/structures.mjs"
import {strike} from "./fixture.mjs"
import {canHear,has,attach,effect} from "../../scripts/srd/core.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

function lane(c,width=12,height=1){
    c.state.scene=captureScene({id:"lane",width:100*width,height:100*height,
        grid:{size:100,distance:5,type:1,units:"ft",diagonals:0},environment:{globalLight:{enabled:true,bright:true}}})
    c.state.world=createSceneRuntime(c.state.scene)
    c.actor.position={x:5,y:0}
    c.target.position={x:0,y:0}
    c.actor.strength=c.target.strength=1
    return c.state.world
}
function ranged(c,a,b,spell=false){
    const mode={}
    const action=strike({tags:spell?["spell","rsak","ranged"]:["weaponAttack","rwak","ranged"],range:90,reach:0})
    c.event({...c,actor:a,action},"attackMode",{mode,target:b,action})
    return !!mode.disadvantage
}

test("Защитный ветер следует за заклинателем, затрудняет путь только другим и глушит слух",()=>{
    const c=magic("warding-wind")
    const w=lane(c),a=c.actor,t=c.target
    const path=(a,b)=>w.path(a,b,5,[a,b]).map(s=>s.cost)
    assert.ok(c.spell)
    c.cast()
    assert.ok(has(a,"deafened"))
    assert.ok(!canHear(c,a,t,60))
    assert.ok(canHear(c,t,a,60))
    assert.deepEqual(path(t,a),[5,5,10,10])
    assert.deepEqual(path(a,t),[5,5,5,5])
    assert.ok(ranged(c,t,a))
    assert.ok(ranged(c,a,t))
    assert.ok(!ranged(c,t,a,true))
    a.position.x=2
    c.sim.moved(c.state,a,c.roller,c.roundStats,15)
    assert.ok(!w.canHear(t,a,60))
    assert.ok(has(t,"deafened"))
    c.end()
    assert.ok(w.canHear(t,a,60))
    assert.ok(!has(a,"deafened"))
    assert.ok(!ranged(c,t,a))
    assert.deepEqual(path(t,a),[5])
})
test("Защитный ветер гасит факел, сохраняет закрытый огонь и рассеивает туман",()=>{
    const c=magic("warding-wind")
    const w=lane(c)
    c.actor.light={flame:true,bright:20,dim:40}
    const t=c.ally("near",{position:{x:6,y:0}})
    t.light={flame:true,protectedFlame:true,bright:10}
    const fog=attach({...c,actor:c.target},c.target,{key:"fog-cloud",zone:{kind:"fog",radius:20,position:{x:7,y:0}}})
    assert.ok(c.spell)
    c.cast()
    assert.equal(w.extinguished.has(c.actor.id),true)
    assert.equal(w.extinguished.has(t.id),false)
    assert.ok(fog.removed)
    c.end()
    assert.ok(w.extinguished.has(c.actor.id))
})

test("Водяная стена не блокирует зрение, замедляет проход, даёт помеху только снарядам и уменьшает огонь",()=>{
    const c=magic("wall-of-water")
    const w=lane(c),a=c.actor,t=c.target
    const path=()=>w.path(t,a,5,[a,t]).map(s=>s.cost)
    assert.ok(c.spell)
    c.cast()
    const wall=effect(a,"wall-of-water")
    assert.ok(wall)
    assert.equal(wall.zone.sections.length,12)
    assert.ok(w.lineOfEffect(a,t))
    assert.ok(path().includes(10))
    assert.ok(ranged(c,a,t))
    assert.ok(!ranged(c,t,a,true))
    const fire=strike({damageType:"fire",tags:["spell"]})
    c.hit(11,fire)
    assert.equal(t.currentHP,115)
    c.hit(10)
    assert.equal(t.currentHP,105)
    t.position={x:4,y:0}
    assert.ok(!ranged(c,t,a))
    c.hit(11,fire)
    assert.equal(t.currentHP,94)
    c.end()
    t.position.x=0
    assert.deepEqual(path(),[5,5,5,5])
    assert.ok(!ranged(c,a,t))
})
test("Холод заклинания замораживает отдельную секцию, разбитый лёд оставляет брешь",()=>{
    const c=magic("wall-of-water")
    const w=lane(c),a=c.actor,t=c.target
    assert.ok(c.spell)
    c.cast()
    const wall=effect(a,"wall-of-water")
    c.hit(4,strike({damageType:"cold"}))
    assert.ok(w.lineOfEffect(a,t))
    c.hit(4,strike({damageType:"cold",tags:["spell"]}))
    const frozen=wall.zone.sections.filter(s=>s.hp>0)
    assert.equal(frozen.length,1)
    assert.equal(frozen[0].hp,15)
    assert.equal(frozen[0].ac,5)
    assert.ok(!w.lineOfEffect(a,t,true))
    assert.equal(w.cover(a,t),2)
    damageSection(c,wall,frozen[0],[{amount:15,type:"bludgeoning"}])
    assert.ok(w.lineOfEffect(a,t,true))
    assert.equal(w.cover(a,t),0)
    assert.ok(w.lineOfEffect(a,t))
    assert.ok(!ranged(c,a,t))
    c.hit(8,strike({damageType:"cold",tags:["spell"]}))
    assert.equal(frozen[0].hp,0)
    t.position.elevation=30
    assert.ok(!ranged(c,a,t))
    c.end()
    assert.ok(!c.state.waterWalls?.size)
})

test("При обстреле с двух сторон водяное кольцо прикрывает оба направления и не мешает внутри",()=>{
    const c=magic("wall-of-water")
    lane(c,12,10)
    c.actor.position={x:5,y:5}
    c.target.position={x:0,y:5}
    const behind=c.enemy("flank",{position:{x:10,y:5}})
    const inside=c.ally("a",{position:{x:6,y:5}})
    c.cast()
    const wall=effect(c.actor,"wall-of-water")
    assert.equal(wall.zone.ring,true)
    assert.ok(ranged(c,c.target,c.actor))
    assert.ok(ranged(c,behind,c.actor))
    assert.ok(!ranged(c,inside,c.actor))
})
