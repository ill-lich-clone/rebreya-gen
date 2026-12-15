import test from "node:test"
import assert from "node:assert/strict"

import {verticalScene} from "../srd/vertical-scene.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"

function dusk(){
    const c=verticalScene(["cunning-action"],{globalLight:false,lights:[{id:"lamp",x:250,y:250,config:{bright:0,dim:50}}]})
    const {actor:a,state,target:t}=c
    assert.equal(state.world.illumination(a.position),"dim")
    a.srd.skills.ste.total=15
    t.senses.darkvision=0
    a.bonusSpent=false
    a.turnActionSpent=false
    c.roller=new DiceRoller(()=>.6)
    c.shot=strike({tags:["rwak","ranged","weaponAttack"],range:60})
    return c
}
test("Проныра прячется в тусклом свете от обычного зрения, но не от тёмного или слепого",()=>{
    for(const sight of ["normal","darkvision","blindsight"]){
        const c=dusk(),{sim,state,actor:a,target:t}=c
        if(sight!=="normal")t.senses[sight]=30
        assert.ok(!sim.tryHide(state,a,c.roller))
        add(a,rule("skulker"))
        assert.equal(sim.tryHide(state,a,c.roller),sight==="normal")
    }
})
test("Проныра при промахе дальнобойным оружием сохраняет засаду, попадание и атака заклинанием раскрывают позицию",()=>{
    for(const [roll,magic,hidden] of [[0,false,true],[.7,false,false],[0,true,false]]){
        const c=dusk()
        add(c.actor,rule("skulker"))
        c.actor.sneaking=true
        c.actor.sneakingFrom=new Set([c.target.id])
        if(magic)c.shot=strike({range:60,tags:["spell","rsak","ranged"]})
        c.sim.resolveAttackDamage(c.state,c.actor,c.target,c.shot,new DiceRoller(()=>roll),c.roundStats)
        assert.equal(c.actor.sneaking,hidden)
        assert.equal(!!c.actor.sneakingFrom?.has(c.target.id),hidden)
    }
})
test("Проныра воспринимает тусклый свет без помехи и без потери пассивной Внимательности",()=>{
    const c=dusk(),{sim,state,actor:a,target:t}=c
    const passive=()=>sim.perception(t,a,state.options)
    const mode=()=>checkMode(c,t,"wis",{skill:"prc",activity:"sight",subject:a})
    const impaired=passive()
    assert.ok(mode().disadvantage)
    add(t,rule("skulker"))
    assert.ok(!mode().disadvantage)
    assert.equal(passive(),impaired+5)
    assert.ok(checkMode(c,t,"wis",{skill:"prc",activity:"sight",subject:a,disadvantage:true}).disadvantage)
})
