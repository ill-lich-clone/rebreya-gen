import test from "node:test"
import assert from "node:assert/strict"

import {srdEvent} from "../../scripts/srd/effects.mjs"
import {verticalScene} from "../srd/vertical-scene.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"

const wall=(x=2,ds,through=false)=>({id:"side",c:through?[x*100,0,x*100,1500]:[x*100+5,200,(x+1)*100-5,200],
    ...ds!=null && {door:1,ds},move:20,sight:20})
function lane(width,keys,walls=[]){
    const region={id:"brush",shapes:[{type:"rectangle",x:200,y:0,width:width*100,height:1500}],
        behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]}
    const c=verticalScene([],{regions:[region],x:width+3,walls})
    const {state,actor,target}=c
    actor.abilityMods.str=0
    actor.strength=10
    actor.movementSpent=actor.diagonalSteps=0
    actor.srd.origins={rules:Object.fromEntries(keys.map(key=>[key,[{key}]]))}
    c.route=()=>state.world.path(actor,target,5,state.combatants)
    c.first=()=>c.route().find(s=>s.jump)
    return c
}
test("Отталкивание от воздуха требует полной оплаты двух прыжков до точки приземления",()=>{
    assert.ok(!lane(1,[]).first())
    const c=lane(1,["air-jump"])
    const {sim,state,actor,roller,roundStats,target}=c,step=c.first()
    assert.equal(step?.x,3)
    assert.equal(step.cost,10)
    assert.ok(!travelStep(sim,state,actor,step,roller,roundStats,()=>5,target,true))
    assert.equal(actor.position.x,1)
    assert.ok(travelStep(sim,state,actor,step,roller,roundStats,()=>10,target,true))
    assert.equal(actor.movementSpent,10)
    assert.deepEqual(lane(2,["air-jump"]).route().map(s=>[s.cost,!!s.jump]),[[10,false],[10,true]])
    assert.ok(!lane(1,["air-jump"],[wall(3,2,true)]).first())
})

test("Силовой трюкач упирается только в физическую стену и расходует один прыжок за ход",()=>{
    assert.ok(!lane(1,["wall-jump"]).first())
    assert.ok(!lane(1,["wall-jump"],[wall(2,1)]).first())
    const c=lane(1,["wall-jump"],[wall()])
    const {sim,state,actor,roller,roundStats,target}=c
    const step=c.first(),from=actor.position
    assert.ok(step?.wallJump)
    assert.ok(travelStep(sim,state,actor,step,roller,roundStats,()=>10,target,true))
    actor.position=from
    assert.ok(!c.first())
    srdEvent(c,"start")
    assert.ok(c.first())
})

test("По стене можно продолжить прыжок и в конце оттолкнуться от воздуха ровно раз",()=>{
    const keys=["wall-jump","air-jump"]
    assert.equal(lane(2,keys,[wall()]).first()?.x,4)
    assert.deepEqual(lane(3,keys,[wall()]).route().map(s=>[s.cost,!!s.jump]),[[10,false],[10,false],[10,true]])
    assert.equal(lane(3,keys,[wall(),{...wall(3),id:"next"}]).first()?.x,5)
})
