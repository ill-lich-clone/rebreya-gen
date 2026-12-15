import assert from "node:assert/strict"
import { check,item,owner,trial,devices } from "./device-fixture.mjs"
import { srdTargets,resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { fighter } from "./duel.mjs"
import { captureScene } from "../../scripts/scene/scene.mjs"
import { startEncounter } from "../../scripts/combat/scene-combat.mjs"

function tile(id,x,weight,extra={}) {
    return {id,x:x*100,y:400,width:100,height:100,flags:{"rebreya-gen":{object:{weight,name:id}}},...extra}
}
function scene(tiles,walls=[]) {
    return captureScene({id:"scene",width:3100,height:2000,grid:{type:1,size:100,distance:5,units:"ft"},tiles,walls})
}
function ring(snapshot) {
    const actor=owner([item("ring-of-telekinesis")],"wizard")
    const enemy=fighter("enemy","enemy",[],{position:{x:10,y:3},start:true})
    actor.position={x:2,y:4}
    actor.actionSlotsRemaining=1
    const ctx=trial(actor,enemy)
    startEncounter(ctx.sim,ctx.state,snapshot)
    return {...ctx,action:devices(actor).find(a=>a.sourceId==="ring-of-telekinesis"),enemy}
}
check("only identified loose objects with legal weight and position can be moved. They are private to the run",()=>{
    const foundry=[tile("hidden",5,1,{hidden:true}),tile("background",7,1,{flags:{}}),tile("heavy",6,1001),
        tile("unknown",8,0),tile("far",22,5),tile("token",12,1000)]
    const before=structuredClone(foundry), snapshot=scene(foundry), copy=structuredClone(snapshot)
    const ctx=ring(snapshot)
    const {state,action,actor,enemy,sim}=ctx
    assert.ok(action && !action.consumesSpellSlot && action.srd.grantedSpell==="telekinesis")
    assert.ok(!srdTargets(ctx).includes(enemy))
    const obj=state.srdObjects.find(o=>o.sourceId==="token")
    assert.equal(obj.position.x,12)
    assert.equal(sim.chooseAction(state,actor)?.id,action.id)
    assert.ok(sim.resolveTurnAction(state,actor,action,ctx.roller,ctx.roundStats))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(obj.position.x,6)
    assert.ok(actor.concentration)
    assert.ok(!enemy.conditions.length)
    assert.deepEqual(foundry,before)
    assert.deepEqual(snapshot,copy)
    assert.equal(ring(snapshot).state.srdObjects.find(o=>o.sourceId==="token").position.x,12)
    const repeat=actor.actions.find(a=>a.srd?.follow)
    assert.equal(repeat.actionSlot,"action")
    actor.actionSlotsRemaining=1
    state.round++
    srdEvent(ctx,"start")
    assert.ok(resolveSrdAction({...ctx,action:repeat}))
    assert.equal(obj.position.x,3)
    sim.endConcentration(state,actor)
    assert.ok(!actor.actions.includes(repeat))
})
check("a ring does not target creatures, held items, overly heavy tiles, scenery or objects beyond solid walls",()=>{
    for (const snapshot of [
        scene([]),scene([tile("heavy",4,1001)]),scene([tile("far",17,3)]),
        scene([tile("hidden",4,2,{hidden:true})]),scene([tile("floor",4,2,{flags:{}})]),
        scene([tile("sealed",6,1)],[{c:[500,0,500,1500],sight:20,move:20}])
    ]){
        const ctx=ring(snapshot)
        assert.ok(ctx.action)
        assert.equal(srdTargets(ctx).length,0)
        assert.ok(!resolveSrdAction(ctx))
        assert.equal(ctx.actor.actionSlotsRemaining,1)
        assert.equal(ctx.enemy.currentHP,120)
    }
})
check("object displacement respects physical walls even when they do not obstruct sight",()=>{
    const ctx=ring(scene([tile("key",9,1)],[{id:"glass",c:[600,0,600,1500],sight:0,move:20}]))
    assert.ok(ctx.action)
    if (srdTargets(ctx).length) assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.state.srdObjects[0].position.x>=6)
})
check("fine manipulation opens a distant ordinary door, leaving secret and locked doors alone",()=>{
    for (const [door,ds] of [[1,0],[1,2],[2,0]]) {
        const ctx=ring(scene([],[{id:"door",door,ds,c:[600,0,600,1500],sight:20,move:20}]))
        const ordinary=door===1 && ds===0
        assert.ok(ctx.action)
        assert.equal(resolveSrdAction(ctx),ordinary)
        assert.equal(!!ctx.state.world.doors.get("door"),ordinary)
        assert.equal(ctx.state.scene.walls[0].ds,ds)
    }
})
check("the ring cannot operate while unattuned, and does not duplicate a separately prepared spell",()=>{
    const device=item("ring-of-telekinesis")
    device.system.attuned=false
    assert.equal(devices(owner([device])).length,0)
    device.system.attuned=true
    const actor=owner([device,item("telekinesis","spells")],"wizard")
    assert.equal(actor.actions.filter(a=>a.srd?.key==="telekinesis").length,1)
    assert.equal(devices(actor).filter(a=>a.srd?.grantedSpell==="telekinesis").length,1)
})
