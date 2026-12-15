import test from "node:test"
import assert from "node:assert/strict"
import {power,dice} from "./monster-powers-fixture.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {attack} from "./vertical-scene.mjs"

function body(name="fire-elemental",opts={}) {
    const c=power(name,"",{x:3,...opts})
    const {sim,state,actor,target,roundStats}=c
    const step=(x,{who=actor,teleport=false,cost=5}={})=>travelStep(sim,state,who,{...who.position,x,cost,teleport},dice(.6),roundStats,()=>100)
    const start=()=>srdEvent({...c,actor:target,roller:dice(.6)},"start")
    const touch=()=>{
        const a=actor.actions.find(a=>a.name==="Touch")
        return sim.resolveAttackDamage(state,actor,target,a,dice(.7),roundStats)
    }
    return {...c,step,start,touch}
}

test("only mobile elemental bodies may walk into enemy space, never spawn or teleport there",()=>{
    for (const key of ["air-elemental","water-elemental","fire-elemental","earth-elemental","giant-boar"]) {
        const {actor,state,target,step}=body(key)
        const allowed=["fire-elemental","air-elemental","water-elemental"].includes(key)
        const p={...actor.position,x:2}
        assert.equal(state.world.canPlace(actor,p,state.combatants),false,key)
        assert.ok(!step(2,{teleport:true}))
        assert.equal(!!state.world.path(actor,target,0,state.combatants).length,allowed,key)
        assert.equal(!!step(2),allowed,key)
        if (allowed) {
            assert.ok(step(4,{who:target}),"the opponent may walk out")
            assert.equal(actor.movementSpent,5)
        }
    }
    const wall=body("water-elemental",{x:4,walls:[{id:"wall",c:[300,0,300,1500],move:1,sight:0}]})
    assert.equal(wall.state.world.path(wall.actor,wall.target,0,wall.state.combatants).length,0)
    const ally=body()
    ally.target.team="party"
    assert.ok(!ally.step(2))
})

test("fire form ignites once per target per turn even on re-entry, and burns once on the victim's turn",()=>{
    const {actor,target,state,step,start}=body()
    assert.ok(step(2))
    assert.equal(120-target.currentHP,7)
    assert.ok(step(1) && step(2))
    assert.equal(120-target.currentHP,7)
    assert.ok(effect(target,"on-fire"))
    start()
    assert.equal(120-target.currentHP,14)
    state.turn={actor}
    state.srdTurn++
    assert.ok(step(1) && step(2))
    assert.equal(120-target.currentHP,21)
    start()
    assert.equal(120-target.currentHP,28)
})

test("the two Touch profiles keep separate dice, cannot stack and permit dousing with a real action",()=>{
    for (const [name,n] of [["fire-elemental",7],["magmin",4]]) {
        const {sim,state,actor,target,roundStats,start,touch}=body(name,{x:name==="magmin"?2:3})
        assert.ok(touch() && touch())
        const before=target.currentHP
        start()
        assert.equal(before-target.currentHP,n)
        target.actions=[attack(5)]
        target.currentHP=12
        const hp=actor.currentHP
        sim.runTurn(state,target,dice(.6),roundStats)
        assert.ok(!effect(target,"on-fire"))
        assert.equal(actor.currentHP,hp)
        assert.equal(target.actionUses["Потушить огонь"],1)
        assert.equal(target.actionSlotsRemaining,0)
    }
})

test("water uses actual travel distance instead of movement cost and puts out a burning creature",()=>{
    const regions=[{id:"sea",flags:{"rebreya-gen":{water:{depth:20,surface:15}}},
        shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]
    const {actor,step,state,target,touch}=body("fire-elemental",{x:4,regions})
    const hp=actor.currentHP
    assert.ok(state.world.waterAt(actor))
    assert.ok(step(2,{cost:10}))
    assert.equal(hp-actor.currentHP,1)
    assert.ok(touch())
    assert.ok(!effect(target,"on-fire"))
    assert.ok(step(6,{teleport:true}))
    assert.equal(hp-actor.currentHP,1)
})

test("a summoned fire elemental takes an open route into contact without gaining extra attacks",()=>{
    const {actor,target,state,sim,roundStats}=body("fire-elemental",{x:8})
    sim.runTurn(state,actor,dice(.6),roundStats)
    assert.equal(sim.distance(state,actor,target),0)
    assert.ok(effect(target,"on-fire"))
    assert.equal(120-target.currentHP,29)
})

for(const key of ["fire-elemental","magmin"]) test(key+" can set an unconscious hero on fire",()=>{
    const c=body(key)
    c.state.options.useDeathSaves=true
    c.actor.team="enemy"
    c.target.team="party"
    c.target.currentHP=2
    if (key==="magmin") c.touch()
    else assert.ok(c.step(2))
    assert.ok(!c.target.dead && c.target.currentHP===0)
    assert.ok(c.target.srdBurn)
    c.start()
    assert.equal(c.target.deathFailures,1)
})
