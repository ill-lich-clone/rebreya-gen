import test from "node:test"
import assert from "node:assert/strict"
import { setup,fighter } from "./duel.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { push } from "../../scripts/srd/core.mjs"
import { captureScene } from "../../scripts/scene/scene.mjs"
import { startEncounter } from "../../scripts/combat/scene-combat.mjs"

function battlefield({grid={},walls=[],extra=[],keys=[]}={}) {
    const ctx=setup(keys,[],extra)
    ctx.state.scene=captureScene({width:3600,height:2400,grid:{type:1,size:100,distance:5,units:"ft",...grid},walls})
    ctx.actor.position={x:1,y:4}
    ctx.target.position={x:4,y:4}
    ctx.target.start=true
    startEncounter(ctx.sim,ctx.state,ctx.state.scene)
    ctx.event=srdEvent
    return ctx
}

test("a forced displacement uses scene feet, costs no movement and never draws opportunity attacks",()=>{
    for(const [distance,expected] of [[2.5,8],[5,6],[10,5],[15,4]]) {
        const ctx=battlefield({grid:{distance}})
        const {target,sim}=ctx
        target.movementSpent=12
        sim.resolveOpportunityAttacks=()=>assert.fail("opportunity on forced move")
        push(ctx,target,10)
        assert.equal(target.position.x,expected)
        assert.equal(target.movementSpent,12)
        assert.equal(target.position.y,4)
    }
})

test("forced movement stops at a closed door, a directionally blocking movement wall, another body and map bounds",()=>{
    const segment={id:"gate",c:[600,0,600,1600],move:20,sight:0,light:0}
    for(const [wall,expected] of [[segment,5],[{...segment,door:1,ds:0},5],[{...segment,door:1,ds:1},6],[{...segment,move:0,sight:20},6]]) {
        const ctx=battlefield({walls:[wall]})
        const doors=Array.from(ctx.state.world.doors)
        push(ctx,ctx.target,10)
        assert.equal(ctx.target.position.x,expected)
        assert.deepEqual(Array.from(ctx.state.world.doors),doors)
    }
    const other=fighter("other","enemy",[],{position:{x:6,y:4}})
    const ctx=battlefield({extra:[other]})
    push(ctx,ctx.target,20)
    assert.equal(ctx.target.position.x,5)
    ctx.target.position.x=35
    push(ctx,ctx.target,10)
    assert.equal(ctx.target.position.x,35)
})

test("a shallow ray follows the nearest legal grid direction, with gridless continuous displacement",()=>{
    for (const type of [0,1]){
        const ctx=battlefield({grid:{type}})
        ctx.target.position.y=5
        push(ctx,ctx.target,10)
        const {x,y}=ctx.target.position
        if(type) assert.deepEqual([x,y],[6,5])
        else {
            assert.ok(Math.abs(Math.hypot(x-4,y-5)-2)<1e-6)
            assert.ok(Math.abs((x-4)/(y-5)-3)<1e-6)
        }
    }
})

test("diagonal meters and hexes use their real cost instead of a free diagonal",()=>{
    for (const [grid,x,y] of [[{diagonals:1},5,5],[{diagonals:4},5,5],[{diagonals:0},6,6],
        [{type:2},5,4+Math.sqrt(3)],[{type:4},4+Math.sqrt(3),5]]) {
        const ctx=battlefield({grid})
        ctx.actor.position={x:2,y:2}
        push(ctx,ctx.target,10)
        assert.ok(Math.abs(ctx.target.position.x-x)<1e-6,JSON.stringify(grid))
        assert.ok(Math.abs(ctx.target.position.y-y)<1e-6,JSON.stringify(grid))
    }
})

test("Repelling Blast checks every hit, retargets after a kill and leaves a miss in place",()=>{
    const second=fighter("second","enemy",[],{position:{x:5,y:7},maxHP:100,AC:7})
    const ctx=battlefield({keys:["eldritch-blast","repelling-blast"],extra:[second]})
    const {target,roller}=ctx
    target.AC=7
    target.currentHP=1
    const hits=[12,1,12]
    roller.d20Result=()=>({value:hits.shift(),rolls:[12]})
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.currentHP,0)
    assert.equal(second.position.x,7)
    assert.equal(second.position.y,9)
    assert.equal(hits.length,0)
})

test("the optional push stops before moving a hostile melee attacker onto a wounded ally",()=>{
    const ally=fighter("ally","party",[],{position:{x:7,y:4},currentHP:2})
    const ctx=battlefield({extra:[ally],keys:["eldritch-blast","repelling-blast"]})
    ctx.target.AC=7
    ctx.target.actions=[new CombatActionModel({name:"claw",type:"attack",tags:["melee"],range:5,damageFormula:"1d6"})]
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.position.x,5)
    push(ctx,ctx.target,5)
    assert.equal(ctx.target.position.x,6)
})

test("Spike Growth counts actual five-foot increments through every forced step. A teleport inside it costs none",()=>{
    for(const distance of [2.5,5,10]){
        const ctx=battlefield({grid:{distance},keys:["spike-growth"]})
        assert.ok(resolveSrdAction(ctx))
        push(ctx,ctx.target,10)
        assert.equal(ctx.target.currentHP,116,distance+" ft")
        ctx.target.position={x:4,y:4}
        ctx.sim.moved(ctx.state,ctx.target,ctx.roller,ctx.roundStats,0)
        assert.equal(ctx.target.currentHP,116)
    }
})
