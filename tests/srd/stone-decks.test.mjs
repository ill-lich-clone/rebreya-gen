import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
import {damageSection} from "../../scripts/srd/structures.mjs"

function setup({material="stone",shape="bridge",end=8,x=end+1,exit=0,exitId,walls=[],levels,before}={}) {
    const regions=[{id:"pit",flags:{"rebreya-gen":{pit:true}},shapes:[
        {type:"rectangle",x:300,y:0,width:(end-3)*100,height:1500}]}]
    const ctx=verticalScene(["wall-of-stone"],{x,regions,walls,levels,flags:{"rebreya-gen":{material}}})
    const {actor,state,sim,action,target,roller,roundStats}=ctx
    actor.srd.str=1
    target.position.elevation=exit
    if (exitId) target.position.levelId=exitId
    Object.assign(action.srd,{wallShape:shape,wallPath:[[2,2],[end,2]],exitElevation:exit,exitLevelId:exitId})
    before?.(ctx)
    const use=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const route=()=>state.world.path(actor,target,5,state.combatants)
    return {...ctx,route,use}
}

test("a stone deck permits walking over a chasm without turning into cover, and a breach invalidates the path",()=>{
    const ctx=setup()
    const {actor,target,state,route,use}=ctx
    assert.deepEqual(route(),[])
    assert.ok(use())
    const entry=state.srdZones[0]
    assert.ok(state.world.lineOfEffect(actor,target))
    assert.equal(route().reduce((n,s)=>n+s.cost,0),35)
    assert.ok(route().every(s=>!s.jump))
    assert.equal(entry.zone.sections.length,6)
    for (const section of entry.zone.sections.slice(1,5))
        damageSection(ctx,entry,section,[{amount:180,type:"force"}])
    assert.deepEqual(route(),[])
})

test("a supported span is limited to 50 feet, a missing foundation or invalid exit costs nothing",()=>{
    for(const opts of [{end:14},{material:"sand"},{shape:"ramp",exit:10,exitId:"missing"},{shape:"ramp",exit:160},
        {shape:"bridge",exit:10},{shape:"ramp",exit:0}]) {
        const {actor,use}=setup(opts)
        const slots=JSON.stringify(actor.spellSlots)
        assert.ok(!use(),JSON.stringify(opts))
        assert.equal(JSON.stringify(actor.spellSlots),slots)
        assert.ok(!actor.concentration)
    }
    const {use,state}=setup({end:12})
    assert.ok(use())
    assert.equal(state.srdZones[0].zone.sections.length,10)
})

test("a short span needs no supports and vanishes at loss of concentration",()=>{
    const {actor,sim,state,route,use}=setup({end:6})
    assert.ok(use())
    assert.equal(state.srdZones[0].zone.sections.length,2)
    assert.equal(route().at(-1).x,6)
    sim.endConcentration(state,actor,{reason:"test"})
    assert.ok(!state.srdZones.length)
})

test("a ramp between floors uses physical steps in both directions and stops at solid walls",()=>{
    const levels=[{id:"base",elevation:{bottom:0,top:15}},{id:"top",elevation:{bottom:15,top:45}}]
    const opts={levels,exit:15,exitId:"top",shape:"ramp",end:6}
    const {actor,state,target,route,use,roller,roundStats,sim}=setup(opts)
    assert.ok(use())
    const steps=route()
    assert.equal(steps.at(-1)?.levelId,"top")
    assert.ok(steps.some(s=>s.elevation>0 && s.elevation<15))
    assert.ok(steps.every(s=>!s.teleport && s.cost>0))
    assert.equal(steps.reduce((n,s)=>n+s.cost,0),30)
    assert.equal(state.world.path(target,actor,5,state.combatants).at(-1)?.levelId,"base")
    for(const step of steps) assert.ok(travelStep(sim,state,actor,step,roller,roundStats,()=>30-actor.movementSpent))
    assert.equal(actor.position.levelId,"top")
    assert.equal(actor.movementSpent,30)
    const blocked=setup({...opts,walls:[{id:"across",c:[450,0,450,1500],move:1}]})
    assert.ok(blocked.use())
    assert.deepEqual(blocked.route(),[])
})

test("a deck above water costs normal movement and leaves the original water in the scene",()=>{
    const regions=[{id:"river",flags:{"rebreya-gen":{water:{depth:25,surface:0}}},
        shapes:[{type:"rectangle",x:300,y:0,width:500,height:1500}]}]
    const {actor,sim,state,action,target,roller,roundStats}=verticalScene(["wall-of-stone"],
        {x:9,regions,flags:{"rebreya-gen":{material:"stone"}}})
    Object.assign(action.srd,{wallShape:"bridge",wallPath:[[2,2],[8,2]]})
    const crossing={...actor.position,x:4}, submerged={...crossing,elevation:-5}
    assert.ok(state.world.waterAt(actor,submerged))
    assert.ok(sim.resolveTurnAction(state,actor,action,roller,roundStats))
    assert.ok(!state.world.waterAt(actor,crossing))
    assert.ok(state.world.waterAt(actor,submerged))
    assert.equal(state.world.path(actor,target,5,state.combatants).reduce((n,s)=>n+s.cost,0),35)
    sim.endConcentration(state,actor,{reason:"test"})
    assert.ok(state.world.waterAt(actor,submerged))
})
