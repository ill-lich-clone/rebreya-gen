import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {spaceCanTarget} from "../../scripts/scene/space-guards.mjs"

function wind({tiles=[],...opts}={}) {
    const c=verticalScene(["wind-wall"],{x:8,tiles,...opts})
    const {actor,target,action,state,roller,roundStats,sim}=c
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    target.position.x=13
    return c
}

test("Wind Wall deflects an ordinary sling bullet or thrown hatchet, not spell attacks, siege effects or giant rocks",()=>{
    const {actor,target}=wind()
    const shot=(damageType,tags,range=60)=>spaceCanTarget(actor,target,{type:"attack",tags,range,damageType})
    assert.equal(shot("bludgeoning",["ranged","weaponAttack"]),false)
    assert.equal(shot("slashing",["thrown","weaponAttack"]),false)
    assert.ok(shot("piercing",["ranged","siegeProjectile"]))
    assert.ok(shot("piercing",["spell","ranged"]))
    assert.ok(shot("piercing",["weaponAttack","melee","reach"],15))
    assert.equal(shot("bludgeoning",["weaponAttack","ranged","rock"]),false)
    actor.srd.sizeRank=4
    assert.ok(shot("bludgeoning",["weaponAttack","ranged","rock"]))
})

test("the interpolated height of a shot at the wall matters more than the lower endpoint",()=>{
    const {actor,target}=wind()
    const crosses=()=>spaceCanTarget(actor,target,{type:"attack",tags:["ranged"],range:120,damageType:"piercing"})
    actor.position.elevation=50
    assert.equal(crosses(),true)
    actor.position.elevation=25
    assert.equal(crosses(),false)
})

test("small flying creatures on a normal tile and gas cannot cross the wind, normal walkers and medium flyers can",()=>{
    const {target,state}=wind()
    const cross=()=>state.world.forcedMovement(target,[])({...target.position,x:6})
    target.srd.sizeRank=1
    assert.ok(cross())
    target.flying=true
    assert.ok(!cross())
    target.srd.sizeRank=2
    assert.ok(cross())
    target.srdEffects=[{key:"gaseous-form"}]
    assert.ok(!cross())
    target.position.elevation=16
    assert.ok(cross())
})

test("only loose lightweight objects are carried up by wind, and return on concentration loss",()=>{
    const tile=(id,x,object={})=>({id,x:x*100,y:200,width:100,height:100,
        flags:{"rebreya-gen":{object:{weight:1,lightweight:true,...object}}}})
    const tiles=[tile("paper",8),tile("pin",8,{anchored:true}),tile("rock",8,{lightweight:false}),tile("other",10)]
    const {sim,actor,state}=wind({tiles})
    const levels=()=>state.srdObjects.map(o=>o.position.elevation)
    assert.deepEqual(levels(),[15,0,0,0])
    assert.equal(state.scene.objects[0].position.elevation,0)
    sim.endConcentration(state,actor)
    assert.deepEqual(levels(),[0,0,0,0])
})

test("a bent wind wall deflects crossings on both sides and does not extend beyond its corners",()=>{
    const c=verticalScene(["wind-wall"],{x:9})
    const {sim,actor,action,roller,state,roundStats,target}=c
    action.srd.wallPath=[[8,0],[8,2],[10,2]]
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    const aim=(from,to)=>{
        Object.assign(actor.position,{x:from[0],y:from[1]})
        Object.assign(target.position,{x:to[0],y:to[1]})
        return spaceCanTarget(actor,target,{type:"attack",range:120,tags:["ranged"],damageType:"piercing"})
    }
    assert.equal(aim([9,1],[9,3]),false)
    assert.equal(aim([7,1],[9,1]),false)
    assert.equal(aim([7,3],[11,3]),true)
})

test("a long return leg of a bent wind wall disperses a cloud even if the first leg misses",()=>{
    const c=verticalScene(["wind-wall"],{x:9,enemy:["fog-cloud"]})
    const {sim,actor,action,roller,state,roundStats,target}=c
    action.srd.wallPath=[[8,9],[7,9],[7,1]]
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    actor.position.x=5
    const cloud=target.actions.find(a=>a.srd.key==="fog-cloud")
    assert.ok(sim.resolveTurnAction(state,target,cloud,roller,roundStats))
    assert.ok(!target.concentration)
})
