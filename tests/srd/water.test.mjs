import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {adjustDamageForTraits} from "../../scripts/combat/damage-traits.mjs"

const lake=(surface=10,extra={})=>({id:"lake",flags:{"rebreya-gen":{water:{depth:100,surface}}},
    shapes:[{type:"rectangle",x:0,y:0,width:1800,height:1500}],...extra})
function pool(keys=[],options={}) {
    const c=verticalScene(keys,{regions:[lake()],...options})
    c.actor.movementSpent=0
    c.actor.diagonalSteps=0
    return c
}
const cast=({sim,state,actor,action,roller,roundStats})=>sim.resolveTurnAction(state,actor,action,roller,roundStats)

test("water volumes require a surface, respect level, depth, holes and exposure of the head",()=>{
    const {actor,state}=pool()
    const water=()=>state.world.waterAt(actor)
    assert.equal(water().full,true)
    actor.position.elevation=6
    assert.equal(water().full,false)
    actor.position.elevation=10
    assert.ok(!water())
    actor.position.elevation=0
    actor.position.levelId="elsewhere"
    const scene={id:"lake",height:1000,width:1500,grid:{type:1,size:100,units:"m",distance:1.5},
        regions:[lake(null,{levels:["base"],elevation:{top:3},shapes:[...lake().shapes,
        {type:"rectangle",x:300,y:0,width:300,height:500,hole:true}]})]}
    scene.regions[0].flags["rebreya-gen"].water.depth=10
    const world=createSceneRuntime(captureScene(scene))
    assert.ok(!world.waterAt(actor))
    actor.position.levelId="base"
    assert.ok(Math.abs(world.waterAt(actor).surface - 3/.3048)<1e-6)
    actor.position.elevation=-1
    assert.ok(!world.waterAt(actor))
    actor.position.elevation=0
    actor.position.x=3
    assert.ok(!world.waterAt(actor))
    const legacy=pool([],{regions:[lake(null)]})
    assert.ok(!legacy.state.world.waterAt(legacy.actor))
})
test("swimming adds one foot to difficult terrain, with separate swim speed, no stale route after magic",()=>{
    const difficult={type:"dnd5e.difficultTerrain",system:{types:["plants"]}}
    for(const hard of [false,true]){
        const c=pool(["freedom-of-movement"],{regions:[lake(10,{behaviors:hard?[difficult]:[]})]})
        const {actor,target,state}=c
        const path=()=>state.world.path(actor,target,5,state.combatants).reduce((s,step)=>s+step.cost,0)
        assert.equal(path(),hard?45:30)
        actor.movement.swim=30
        assert.equal(path(),hard?30:15)
        delete actor.movement.swim
        assert.ok(cast(c))
        assert.equal(path(),15)
    }
})
test("a water-only creature can use its swim speed without inventing land movement",()=>{
    const c=pool([],{x:12})
    const {actor,state,sim,roller,roundStats}=c
    actor.speed=actor.movement.walk=0
    actor.movement.swim=20
    actor.actionSlotsRemaining=0
    actor.turnActionSpent=true
    sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    assert.equal(actor.position.x,5)
    assert.equal(actor.movementSpent,20)
    assert.equal(actor.speed,0)
})
test("full immersion grants fire resistance only once with live movement out of the water",()=>{
    const {target}=pool()
    const fire=()=>adjustDamageForTraits(21,"fire",target)
    assert.equal(fire(),10)
    target.resistances=["fire"]
    assert.equal(fire(),10)
    target.resistances=[]
    assert.equal(adjustDamageForTraits(21,"cold",target),21)
    target.position.elevation=6
    assert.equal(fire(),21)
})
function strike(c,tags,range=30){
    const {actor,target,state,sim,roller,roundStats}=c
    const action=new CombatActionModel({id:"hit",attackBonus:20,type:"attack",damageFormula:"1",range,tags})
    let mode
    const roll=roller.d20Result.bind(roller)
    roller.d20Result=value=>{mode=value;return roll(value)}
    const hit=sim.resolveAttackDamage(state,actor,target,action,roller,roundStats)
    return {hit,mode}
}
test("underwater attack rolls use Item base type through localization, swimming and freedom of movement",()=>{
    const weapon=(baseItem,kind="mwak")=>{
        const w={id:"copy",name:"Незнакомое имя",type:"weapon",system:{equipped:true,type:{baseItem},
            actionType:kind,activation:{type:"action"},damage:{parts:[["1d6","piercing"]]}}}
        return FoundryActorAdapter.fromActor({id:"npc",type:"npc",items:[w],system:{}}).actions.find(a=>a.sourceId===w.id).tags
    }
    const c=pool(["freedom-of-movement"],{x:2})
    const check=(tags,expected)=>assert.equal(strike(c,tags).mode.disadvantage,expected,tags.join(" "))
    check(weapon("mace"),true)
    for(const id of ["dagger","shortsword","spear","trident","javelin"]) check(weapon(id),false)
    check(["spell","msak","melee"],false)
    c.actor.movement.swim=30
    check(weapon("mace"),false)
    check(weapon("lightcrossbow","rwak"),true) // Point-blank pressure applies even underwater.
    c.target.position.x=3
    check(weapon("longbow","rwak"),true)
    for(const id of ["lightcrossbow","net","dart","spear","trident","javelin"]) check(weapon(id,"rwak"),false)
    c.target.position.x=8
    assert.equal(strike(c,weapon("lightcrossbow","rwak"),30).hit,false)
    c.target.position.x=2
    assert.ok(cast(c))
    check(weapon("longbow","rwak"),true) // The spell removes only the water penalty.
    c.target.position.x=3
    check(weapon("longbow","rwak"),false)
})

import {srdEvent} from "../../scripts/srd/events.mjs"
import {canRegainHP,heal,detach,effect} from "../../scripts/srd/core.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"

function ticks(c,n) {
    for(let i=0;i<n;i++) {
        srdEvent(c,"start")
        srdEvent(c,"end")
        c.state.round++
    }
}
test("breath counts rounds, then suffocation drops to zero without HP damage, healing and stabilization need air",()=>{
    for(const [con,n] of [[-2,6],[0,11],[2,32]]){
        const c=pool([],{enemy:["spare-the-dying"]})
        const {state,actor,target,sim}=c
        actor.abilityMods.con=con
        actor.tempHP=10
        ticks(c,n)
        assert.equal(actor.currentHP,120)
        srdEvent(c,"start")
        assert.equal(actor.currentHP,0)
        assert.equal(actor.tempHP,10)
        assert.equal(actor.damageTaken,0)
        assert.equal(actor.lifeState,"unstable")
        assert.equal(canRegainHP(actor),false)
        heal(c,actor,8)
        assert.equal(actor.currentHP,0)
        actor.deathSuccesses=2
        const roller={d20:()=>20}
        sim.rollDeathSave(state,actor,roller)
        assert.equal(actor.currentHP,0)
        assert.equal(actor.lifeState,"unstable")
        target.team="party"
        const spare=()=>srdTargets({...c,actor:target,action:target.actions.find(a=>a.srd?.key==="spare-the-dying")})
        target.position.x=2
        assert.ok(!spare().includes(actor))
        actor.position.elevation=target.position.elevation=6
        sim.moved(state,actor,c.roller,c.roundStats,6)
        assert.ok(spare().includes(actor))
        heal(c,actor,8)
        assert.equal(actor.currentHP,8)
        assert.equal(actor.lifeState,"active")
        assert.equal(actor.srdBreath,undefined)
    }
})
test("Water Breathing protects allies without granting swim speed, expires and does not affect the original scene",()=>{
    const c=pool(["water-breathing"])
    const {actor,target,state}=c
    target.team="party"
    target.position.x=2
    const snapshot=structuredClone(state.scene)
    assert.ok(cast(c))
    assert.equal(actor.spellSlots[3].value,1)
    assert.equal(effect(target,"water-breathing").remaining,14400)
    assert.ok(!actor.movement.swim)
    ticks(c,34)
    assert.equal(actor.currentHP,120)
    detach(c,effect(actor,"water-breathing"))
    ticks(c,33)
    assert.equal(actor.currentHP,0)
    assert.deepEqual(state.scene,snapshot)
    assert.equal(cast(verticalScene(["water-breathing"])),false)
})
test("Water Walk lifts at most 60 feet in a round, cannot breach ceilings, and resets the breath counter",()=>{
    for (const ceiling of [150,45]){
        const c=pool(["water-walk"],{regions:[lake(90)],ceiling})
        const {actor}=c
        assert.ok(cast(c))
        assert.equal(actor.position.elevation,Math.min(60,ceiling-5))
        assert.equal(actor.movementSpent,0)
        srdEvent(c,"start")
        assert.equal(actor.position.elevation,Math.min(60,ceiling-5))
        c.state.round++
        srdEvent(c,"start")
        assert.equal(actor.position.elevation,Math.min(90,ceiling-5))
        if(ceiling===150) assert.equal(actor.srdBreath,undefined)
    }
})
test("Alter Self chooses aquatic adaptation while immersed, including mobility and breathing until concentration ends",()=>{
    const c=pool(["alter-self"])
    const {actor,state,sim}=c
    assert.ok(cast(c))
    assert.equal(actor.movement.swim,actor.movement.walk)
    assert.ok(!actor.actions.some(a=>a.id.endsWith("-natural")))
    ticks(c,33)
    assert.equal(actor.currentHP,120)
    sim.endConcentration(state,actor)
    assert.ok(!actor.movement.swim)
    ticks(c,33)
    assert.equal(actor.currentHP,0)
})
test("vertical swimming shares the movement budget and seeks air when oxygen is running out",()=>{
    const c=pool([],{regions:[lake(30)],x:2})
    const {actor,state,sim,target,roller,roundStats}=c
    actor.abilityMods.con=-2
    target.position.elevation=20
    sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    assert.equal(actor.position.elevation,15)
    assert.equal(actor.movementSpent,30)
    assert.ok(!actor.flying)
    actor.movementSpent=0
    ticks(c,5)
    target.position.elevation=15
    sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    assert.equal(actor.position.elevation,30)
    assert.equal(actor.srdBreath,undefined)
})

import {srdActionScore} from "../../scripts/srd/targets.mjs"
test("a creature with no ground speed swims around a dry island and never enters the hole",()=>{
    const region=lake()
    region.shapes.push({type:"rectangle",x:300,y:200,width:100,height:100,hole:true})
    const {state,actor,target,sim,roller,roundStats}=pool([],{regions:[region],x:5,diagonals:6})
    actor.speed=actor.movement.walk=0
    actor.movement.swim=30
    const path=state.world.path(actor,target,5,state.combatants)
    assert.ok(path.length)
    assert.ok(path.every(p=>state.world.waterAt(actor,p)))
    sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    assert.ok(state.world.distance(actor,target)<=5)
})
test("a hidden pool on another floor never raises tactical value for a dry fight",()=>{
    for(const key of ["water-breathing","water-walk"]) {
        const far=pool([key],{regions:[lake(10,{levels:["lower"]})]})
        assert.equal(srdActionScore(far),0)
        assert.ok(cast(far),"explicit cast remains legal")
        const wet=pool([key])
        assert.ok(srdActionScore(wet)>0)
    }
})
