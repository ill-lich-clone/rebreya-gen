import test from "node:test"
import assert from "node:assert/strict"

import {route,strip} from "../srd/mobility-fixture.mjs"
import {add,rule} from "./fixture.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"

const wall={id:"support",c:[100,0,100,1400],door:0,ds:0,move:20,sight:20}
function start(c,{level=0,shield=false}={}){
    if(level){
        c.actor.srd.features["unarmored-movement"]=true
        c.actor.srd.classes.monk=level
    }else add(c.actor,rule("monk-movement"))
    if(shield)c.actor.srd.carriesShield=true
    c.state.turn={actor:c.actor}
    srdEvent(c,"start")
    return c
}
test("движение монаха по стене заканчивается падением в конце хода",()=>{
    const c=start(route([],{walls:[wall],z:20}))
    const hp=c.actor.currentHP
    c.move()
    assert.equal(c.actor.position.elevation,15)
    assert.equal(c.actor.movementSpent,15)
    assert.ok(c.actor.srdClimbing && !c.actor.flying)
    srdEvent(c,"end")
    assert.equal(c.actor.position.elevation,0)
    assert.ok(!c.actor.srdClimbing && c.actor.currentHP<hp)
})
test("нет зацепа на потолке, в пустом пространстве и со щитом",()=>{
    for(const [walls,shield,x] of [[[],false,2],[[wall],true,2],[[wall],false,5]]){
        const c=start(route([],{walls,z:15,x,ceiling:20}),{shield})
        assert.ok(c.path().every(p=>!p.climb))
    }
})
test("монах с 9 уровня и мастер ци пробегают по поверхности воды в свой ход",()=>{
    for(const level of [0,8,9]){
        const c=route([],{x:7,regions:[strip("liquid")]})
        assert.ok(c.cost()>25)
        start(c,{level})
        assert.equal(c.cost()===25,level!==8)
        srdEvent(c,"end")
        assert.ok(c.cost()>25)
    }
    const region=strip("liquid")
    region.flags={"rebreya-gen":{water:{depth:100,surface:20}}}
    assert.ok(start(route([],{x:7,regions:[region]})).cost()>25)
})

test("Паучье лазание дампира удерживает его на стене и потолке, обычная скорость лазания не удерживает",()=>{
    for(const [x,walls,z,ceiling] of [[2,[wall],20,60],[4,[wall],15,20]]){
        const c=route([],{walls,z,x,ceiling})
        c.actor.movement.climb=c.actor.movement.walk
        assert.ok(c.path().every(p=>!p.climb))
        add(c.actor,rule("spider-grip"))
        c.state.turn={actor:c.actor}
        srdEvent(c,"start")
        assert.ok(c.path().some(p=>p.climb))
        c.move()
        const before=c.actor.position.elevation
        assert.ok(before>0 && c.actor.srdClimbing,JSON.stringify({x,position:c.actor.position,steps:c.path().length}))
        srdEvent(c,"end")
        assert.equal(c.actor.position.elevation,before)
    }
})
