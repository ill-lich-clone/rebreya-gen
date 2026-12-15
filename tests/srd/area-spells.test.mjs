import test from "node:test"
import assert from "node:assert/strict"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { captureScene,createSceneRuntime } from "../../scripts/scene/scene.mjs"
import {srdActionScore} from "../../scripts/srd/targets.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {has} from "../../scripts/srd/core.mjs"
import { resolveSrdAction } from "../../scripts/srd/effects.mjs"
import { fighter,setup } from "./duel.mjs"

function area(key,points,walls=[]) {
    const other=points.slice(1).map(([x,y],i)=>fighter("enemy"+i,"enemy",[],{position:{x,y}}))
    const ctx=setup([key],[],other)
    const {state,actor,target}=ctx
    actor.position={x:1,y:5}
    target.position={x:points[0][0],y:points[0][1]}
    state.scene=captureScene({id:"map",width:16000,height:2000,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},walls})
    state.world=createSceneRuntime(state.scene)
    for (const c of state.combatants) {
        c.engaged=true
        attachWorld(state,c)
    }
    state.world.setTokens(state.combatants)
    return {...ctx,targets:[target,...other]}
}
const wall=(y1,y2)=>({id:"wall",move:20,sight:20,light:20,sound:20,c:[800,y1,800,y2]})

test("Fireball spreads around a short corner within its area, never through a sealed room or past the scene edge",()=>{
    for(const [barrier,hit] of [[wall(400,700),true],[wall(0,2000),false],[wall(0,1100),false]]) {
        const ctx=area("fireball",[[6,5],[9,5],[12,5]],[barrier])
        assert.equal(ctx.state.world.lineOfEffect(ctx.target,ctx.targets[1]),false)
        assert.ok(resolveSrdAction(ctx))
        assert.deepEqual(ctx.targets.map(t=>t.currentHP),[104,hit?104:120,120])
    }
})
test("Meteor Swarm uses at most four distinct visible centres and overlapping hits only damage once",()=>{
    const ctx=area("meteor-swarm",[[15,5],[19,5],[23,5],[44,5],[65,5],[86,5],[107,5]])
    let placement
    const targets=ctx.sim.chooseTargets(ctx.state,ctx.actor,ctx.action,{onPlacement:p=>placement=p})
    assert.equal(targets.length,6)
    assert.equal(placement.centers.length,4)
    assert.equal(new Set(targets).size,targets.length)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.targets.filter(t=>t.currentHP===40).length,6)
    assert.equal(ctx.targets.filter(t=>t.currentHP===120).length,1)
})
test("Fire Storm joins at most ten ten-foot cubes by faces, uses empty links and cannot jump to a distant group",()=>{
    const ctx=area("fire-storm",[[5,5],[7,5],[11,5],[13,7],[13,10],[30,5]])
    let placement
    const targets=ctx.sim.chooseTargets(ctx.state,ctx.actor,ctx.action,{onPlacement:p=>placement=p})
    assert.equal(targets.length,5)
    const centers=placement.centers
    assert.ok(centers.length>5 && centers.length<=10)
    assert.equal(new Set(centers.map(p=>p.x+"/"+p.y)).size,centers.length)
    for(const [i,p] of centers.entries()) {
        if (!i) continue
        assert.ok(centers.slice(0,i).some(q=>Math.abs(q.x-p.x)+Math.abs(q.y-p.y)===2 && (q.x===p.x || q.y===p.y)))
    }
    assert.ok(resolveSrdAction(ctx))
    // With the fixed roll of .2 each d10 gives 3, once per creature.
    assert.deepEqual(ctx.targets.map(t=>t.currentHP),[99,99,99,99,99,120])
})
test("Fire Storm avoids planning a cube on the far side of a solid wall",()=>{
    const ctx=area("fire-storm",[[5,5],[6,5],[9,5],[11,5]],[wall(0,2000)])
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(ctx.targets.map(t=>t.currentHP),[99,99,120,120])
})

test("area damage cannot reintroduce outside-plane creatures, even around a corner",()=>{
    for(const away of [{srdIsolated:true},{srdEffects:[{key:"maze"}]},{srdEffects:[{key:"blink",away:true}]}]){
        const ctx=area("fireball",[[6,5],[7,5],[8,5]])
        const absent=Object.assign(ctx.targets[1],away)
        assert.ok(resolveSrdAction(ctx))
        assert.equal(absent.currentHP,120,JSON.stringify(away))
        assert.ok(ctx.target.currentHP<120)
        assert.ok(ctx.targets[2].currentHP<120)
    }
})

test("centred and directional templates take elevation into account and can aim above the caster",()=>{
    for(const key of ["fireball","shatter","hypnotic-pattern","lightning-bolt","burning-hands"]) {
        const ctx=area(key,[[3,5],[3,5]])
        const {state,actor,target,sim,action,targets:[,other]}=ctx
        other.position.elevation=70
        other.engaged=false
        assert.deepEqual(sim.chooseTargets(state,actor,action).map(c=>c.id).filter(id=>id!==actor.id),[target.id],key)
        if(key==="burning-hands" || key==="shatter") continue
        other.engaged=true
        target.engaged=false
        const chosen=sim.chooseTargets(state,actor,action)
        assert.ok(chosen.includes(other),key)
        assert.ok(!chosen.includes(target),key)
    }
})

test("a high point reduces the horizontal cross-section, and tall creatures occupy multiple layers",()=>{
    const ctx=area("fireball",[[7,5],[10,5],[10,6],[7,6]])
    const {sim,actor,state,action,targets}=ctx
    targets[0].position.elevation=18
    for (const other of targets.slice(1)) other.engaged=false
    targets[2].depth=4
    const hits=sim.chooseTargets(state,actor,action)
    assert.ok(!hits.includes(targets[1]))
    assert.ok(hits.includes(targets[2]))
    assert.ok(hits.includes(targets[3]))
})

test("a forty-foot cylinder on the floor cannot strike a flier above the volume",()=>{
    for(const key of ["flame-strike","ice-storm"]) {
        const ctx=area(key,[[7,5],[7,5],[7,5]])
        ctx.targets[1].position.elevation=35
        ctx.targets[2].position.elevation=45
        ctx.targets[1].engaged=ctx.targets[2].engaged=false
        assert.ok(resolveSrdAction(ctx))
        assert.ok(ctx.targets[1].currentHP<120,key)
        assert.equal(ctx.targets[2].currentHP,120,key)
    }
})

test("a blast on an upper floor is heard from its exact point, not the default floor or caster",()=>{
    const ctx=area("fireball",[[18,5],[29,5],[29,5]])
    const {state,actor,target,targets:[,above,below]}=ctx
    for(const t of [actor,target,above]) Object.assign(t.position,{levelId:"upper",elevation:35})
    actor.hidden=true
    Object.assign(below.position,{levelId:"lower",elevation:0})
    const snapshot=captureScene({id:"stack",width:4200,height:2000,grid:{type:1,size:100,distance:5,units:"ft"},
        levels:[{id:"lower",elevation:{bottom:0,top:30}},{id:"upper",elevation:{bottom:30,top:100}}],
        environment:{globalLight:{enabled:true,bright:true}}})
    state.scene=snapshot
    state.world=createSceneRuntime(snapshot)
    for (const c of state.combatants) attachWorld(state,c)
    state.world.setTokens(state.combatants)
    above.engaged=below.engaged=false
    const sources=[], hear=state.world.canHear
    state.world.canHear=(listener,source,radius)=>{
        if(source!==actor && listener===above) sources.push({...source.position})
        return hear(listener,source,radius)
    }
    assert.ok(resolveSrdAction(ctx))
    assert.deepEqual(sources.at(-1),target.position)
    assert.equal(above.engaged,true)
    assert.equal(below.engaged,false)
})

test("Thunderwave starts at a face of a single cube and never damages the caster or both flanks",()=>{
    const ctx=area("thunderwave",[[3,5],[0,5],[4,5]])
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.currentHP,120)
    assert.ok(ctx.target.currentHP<120)
    assert.ok(ctx.targets[2].currentHP<120)
    assert.equal(ctx.targets[1].currentHP,120)
})

test("Fire Storm joins vertically separated cubes through their faces on the current level",()=>{
    const ctx=area("fire-storm",[[6,5],[6,5],[6,5]])
    ctx.targets[1].position.elevation=30
    ctx.targets[2].position.elevation=125
    let placement
    const affected=ctx.sim.chooseTargets(ctx.state,ctx.actor,ctx.action,{onPlacement:p=>placement=p})
    assert.ok(affected.includes(ctx.target))
    assert.ok(affected.includes(ctx.targets[1]))
    assert.ok(!affected.includes(ctx.targets[2]))
    assert.deepEqual(placement.centers.map(p=>p.elevation).sort((a,b)=>a-b),[0,10,20,30])
})

test("areas cannot hit through a ward when a second target still permits the spell",()=>{
    const ctx=area("fireball",[[6,5],[7,5]])
    ctx.targets[1].srdEffects=[{key:"resilient-sphere"}]
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.targets[1].currentHP,120)
    assert.ok(ctx.target.currentHP<120)
})

test("a sealed off-grid wall cannot leak through the near corners of a fictitious cell",()=>{
    for (const x of [801,810,849,850,899]) {
        const c=area("fireball",[[6,5],[9,5]],[{...wall(0,2000),c:[x,0,x,2000]}])
        assert.ok(resolveSrdAction(c))
        assert.equal(c.target.currentHP,104)
        assert.equal(c.targets[1].currentHP,120,"wall "+x)
    }
})
test("hidden or unengaged opponents cannot inform the choice of area or action, but still take damage",()=>{
    function choice(points,mask) {
        const c=area("fireball",points)
        if(mask) Object.assign(c.targets.at(-1),mask)
        let center
        c.sim.chooseTargets(c.state,c.actor,c.action,{onPlacement:p=>center=p.center})
        return {center,score:srdActionScore(c),c}
    }
    const visible=[[10,5],[19,5]]
    const baseline=choice(visible)
    for (const mask of [{hidden:true},{engaged:false}]) {
        const other=choice([...visible,[20,5]],mask)
        assert.deepEqual(other.center,baseline.center)
        assert.equal(other.score,baseline.score)
        const near=choice([...visible,[11,5]],mask)
        assert.equal(near.score,baseline.score)
        assert.ok(resolveSrdAction(near.c))
        assert.equal(near.c.targets[2].currentHP,104)
    }
})
test("an ongoing Dexterity save originates in the field after its caster leaves the room",()=>{
    for (const key of ["web","black-tentacles","grease","sleet-storm","flaming-sphere"]) {
        const c=area(key,[[6,5]],[wall(0,2000)])
        const {state,actor,target}=c
        actor.position.x=3
        assert.ok(resolveSrdAction(c),key)
        actor.position.x=10
        target.conditions=[]
        assert.equal(state.world.cover(actor,target),Infinity)
        srdEvent({...c,actor:target},key==="grease" || key==="flaming-sphere" ? "end" : "start")
        if (key==="flaming-sphere") assert.equal(target.currentHP,116,key)
        else assert.ok(has(target,key==="web" || key==="black-tentacles"?"restrained":"prone"),key)
    }
})
