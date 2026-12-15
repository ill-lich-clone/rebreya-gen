import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { createSceneRuntime, captureScene } from "../../scripts/scene/scene.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { resolveSrdAction, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { effect, has } from "../../scripts/srd/core.mjs"
import { setup, fighter } from "./duel.mjs"

const swing=(range=5,extra={})=>new CombatActionModel({type:"attack",name:"Клинок",range,reach:range,tags:["melee","weaponAttack","str"],
    attackBonus:15,damageFormula:"6",damageType:"slashing",...extra})
const gate=(x,door=1,ds=0)=>({id:"gate",door,ds,move:1,sight:1,sound:1,light:1,c:[100*x,0,100*x,2000]})
function field(key="confusion",spellOptions={},scene={},others=[]) {
    const ctx=setup([key],spellOptions.keys,others)
    const {actor,target,state}=ctx
    actor.position={x:1,y:5}
    target.position={x:7,y:5}
    target.speed=20
    state.srdTurn=1
    state.scene=captureScene({id:"field",width:2500,height:2000,grid:{type:1,size:100,distance:5,units:"ft"},
        environment:{globalLight:{enabled:true,bright:true}},...scene})
    state.world=createSceneRuntime(state.scene)
    for (const c of state.combatants) {
        attachWorld(state,c)
        c.engaged=true
    }
    state.world.setTokens(state.combatants)
    return ctx
}
function turn(ctx,behavior,dir=1,save=2) {
    const {sim,state,target,roundStats}=ctx
    const roller=new DiceRoller(()=>.2)
    roller.die=n=>n===10?behavior:n===8?dir:n===20?save:1
    sim.runTurn(state,target,roller,roundStats)
}
test("Confusion suppresses reactions immediately, restores the budget on a save and never grants an extra one",()=>{
    for(const ready of [true,false]) {
        const ctx=field()
        const {actor,target,sim,state}=ctx
        target.reactionAvailable=ready
        assert.ok(resolveSrdAction(ctx))
        assert.equal(target.reactionAvailable,false)
        sim.endConcentration(state,actor)
        assert.equal(target.reactionAvailable,ready)
    }
    const ctx=field()
    assert.ok(resolveSrdAction(ctx))
    turn(ctx,3,1,20)
    assert.ok(!effect(ctx.target,"confusion") && ctx.target.reactionAvailable)
})
function command(ctx) {
    const action=ctx.actor.actions.find(a=>a.srd?.key==="compulsion" && a.srd.follow)
    assert.ok(action && action.actionSlot==="bonus" && !action.consumesSpellSlot)
    assert.ok(resolveSrdAction({...ctx,action}))
}
test("Compulsion requires sight, hearing and susceptibility to charm",()=>{
    for(const change of [t=>t.conditions=[{id:"deafened"}],t=>t.conditionImmunities=["charmed"],
        t=>t.conditions=[{id:"invisible"}],t=>t.srdSilenced=true]) {
        const ctx=field("compulsion")
        change(ctx.target)
        assert.deepEqual(srdTargets(ctx),[])
        assert.ok(!resolveSrdAction(ctx))
        assert.equal(ctx.actor.spellSlots[4].value,2)
    }
})
test("Compulsion never gives a free push or free save before a direction is designated",()=>{
    const ctx=field("compulsion")
    const {actor,target}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!actor.bonusSpent)
    turn(ctx,10,1,20)
    assert.equal(target.position.x,7)
    assert.ok(effect(target,"compulsion"))
    command(ctx)
    assert.ok(actor.bonusSpent)
    assert.equal(actor.spellSlots[4].value,1)
    turn(ctx,10)
    assert.equal(target.position.x,11)
    assert.equal(target.movementSpent,20)
    turn(ctx,10)
    assert.equal(target.position.x,11)
    assert.ok(effect(target,"compulsion"))
    actor.bonusSpent=false
    command(ctx)
    turn(ctx,10,1,20)
    assert.ok(!actor.concentration && !effect(target,"compulsion"))
    assert.ok(!actor.actions.some(a=>a.srd?.follow))
    assert.equal(actor.spellSlots[4].value,1)
})
test("Compulsion uses one shared direction, does not retarget and the instruction crosses the original range",()=>{
    const second=fighter("second","enemy",[],{position:{x:5,y:6},speed:20})
    const ctx=field("compulsion",{},{},[second])
    second.speed=20
    const {target}=ctx
    assert.ok(resolveSrdAction(ctx))
    target.position.x=10
    command(ctx)
    turn(ctx,10)
    turn({...ctx,target:second},10)
    assert.deepEqual([target.position.x,target.position.y],[14,5])
    assert.deepEqual([second.position.x,second.position.y],[9,6])
})
test("Compulsion permits attacking from the original cell, then provokes attacks on movement",()=>{
    const ctx=field("compulsion")
    const {actor,target}=ctx
    target.position.x=2
    actor.saveBonuses.con=20
    actor.actions.push(swing())
    target.actions=[swing()]
    assert.ok(resolveSrdAction(ctx))
    command(ctx)
    turn(ctx,10)
    assert.equal(actor.currentHP,actor.maxHP-6)
    assert.equal(target.currentHP,target.maxHP-6)
    assert.ok(!actor.reactionAvailable)
    assert.equal(target.position.x,6)
})
test("Compulsion stops before harmful areas and respects a broken concentration or an occupied cell",()=>{
    for(const mode of ["fire","break","occupied","wall"]) {
        const ctx=field("compulsion",{},mode==="wall"?{walls:[gate(9,0)]}:{})
        const {actor,target,state,sim}=ctx
        assert.ok(resolveSrdAction(ctx))
        command(ctx)
        if (mode==="fire") state.srdZones=[{zone:{kind:"fire",radius:5,position:{x:10,y:5}},rule:{damage:"fire"},occupants:new Set()}]
        if (mode==="break") sim.endConcentration(state,actor)
        // The compelled creature is on the enemy side. An opponent blocks
        // the cell, an ally permits transit at additional movement cost.
        if (mode==="occupied") state.combatants.push(fighter("blocker","party",[],{position:{x:9,y:5}}))
        turn(ctx,10)
        assert.equal(target.position.x,mode==="break"?7:8,mode)
    }
})
test("a successful initial save against Compulsion leaves no follow-up or empty concentration",()=>{
    const ctx=field("compulsion")
    ctx.target.saveBonuses.wis=30
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!ctx.actor.concentration && !effect(ctx.target,"compulsion"))
    assert.ok(!ctx.actor.actions.some(a=>a.srd?.follow))
})
test("Confusion 1 spends movement along the rolled direction using doors, terrain and walls",()=>{
    const difficult={id:"rough",shapes:[{type:"rectangle",x:800,y:0,width:100,height:1000}],
        behaviors:[{type:"dnd5e.difficultTerrain",system:{magical:false,types:["plants"]}}]}
    for(const [wall,regions,end,cost] of [[gate(8),[],11,20],[gate(8),[difficult],10,20],[gate(9,0),[],8,5],
        [gate(9,2),[],8,5],[gate(9,1,2),[],8,5]]) {
        const ctx=field("confusion",{},{walls:[wall],regions})
        const {target,state}=ctx
        assert.ok(resolveSrdAction(ctx))
        turn(ctx,1)
        assert.deepEqual([target.position.x,target.position.y,target.movementSpent],[end,5,cost])
        if (end>=10) assert.equal(state.world.doors.get("gate"),true)
        assert.ok(!target.actionUses.Dash && !target.actionUses.Dodge)
    }
})
test("all eight directions use the rolled result and diagonal prices from the scene",()=>{
    const seen=new Set()
    for(let i=1;i<=8;i++) {
        const ctx=field("confusion",{},{grid:{type:1,size:100,distance:5,units:"ft",diagonals:4}})
        const {target}=ctx
        target.speed=15
        assert.ok(resolveSrdAction(ctx))
        turn(ctx,1,i)
        const dx=target.position.x-7,dy=target.position.y-5
        seen.add(Math.sign(dx)+","+Math.sign(dy))
        assert.equal(Math.max(Math.abs(dx),Math.abs(dy)),dx && dy?2:3)
        assert.equal(target.movementSpent,15)
    }
    assert.equal(seen.size,8)
})
test("Confusion 2–6 spends no bonus resource, no movement and no Action Surge",()=>{
    for(let i=2;i<=6;i++) {
        const ctx=field("confusion",{keys:["action-surge","second-wind"]})
        const {target}=ctx
        target.currentHP=1
        target.actions.push(swing())
        const pools=structuredClone(target.pools)
        assert.ok(resolveSrdAction(ctx))
        turn(ctx,i)
        assert.deepEqual(target.pools,pools)
        assert.equal(target.currentHP,1)
        assert.equal(target.movementSpent,0)
        assert.equal(target.reactionAvailable,false)
        assert.ok(!target.actionUses.Dodge)
    }
})
test("Confusion 7–8 picks a random creature within actual reach, attacks once, and stays in place",()=>{
    for(let i=7;i<=8;i++) {
        const ctx=field()
        const {actor,target}=ctx
        target.actions=[swing(10,{attacks:[swing(10),swing(10)]})]
        assert.ok(resolveSrdAction(ctx))
        const ally=fighter("second","enemy",[],{position:{x:9,y:5}})
        ctx.state.combatants.push(ally)
        attachWorld(ctx.state,ally)
        ctx.state.world.setTokens(ctx.state.combatants)
        turn(ctx,i)
        assert.equal(ally.currentHP,ally.maxHP-6)
        assert.equal(actor.currentHP,actor.maxHP)
        assert.equal(target.movementSpent,0)
    }
})
test("Confusion 7 with nobody in reach forfeits the turn and does not approach a target",()=>{
    const ctx=field()
    ctx.target.actions=[swing()]
    assert.ok(resolveSrdAction(ctx))
    turn(ctx,7)
    assert.ok(!ctx.target.actionUses.Dodge && ctx.target.movementSpent===0)
})
test("Confusion 9–10 permits normal actions without unlocking reactions",()=>{
    for (const i of [9,10]) {
        const ctx=field()
        const {target,actor}=ctx
        target.actions=[swing()]
        assert.ok(resolveSrdAction(ctx))
        actor.position.x=6
        actor.saveBonuses.con=20
        turn(ctx,i)
        assert.ok(effect(target,"confusion"))
        assert.equal(actor.currentHP,actor.maxHP-6)
        assert.equal(target.reactionAvailable,false)
    }
})
test("Confusion scales the selected area by 5 ft per higher slot without changing the base activity",()=>{
    for (const slot of [4,5,7]) {
        const ctx=field()
        const {actor,sim,action}=ctx
        actor.spellSlots={[slot]:{value:1,max:1}}
        const choose=sim.chooseTargets.bind(sim)
        let size
        sim.chooseTargets=(state,a,use,opts)=>{size=use.areaSize;return choose(state,a,use,opts)}
        assert.ok(resolveSrdAction(ctx))
        assert.equal(size,10+5*(slot-4))
        assert.equal(action.areaSize,10)
    }
})

test("Compulsion pays for moving through an ally only if it can also reach a free square",()=>{
    for (const speed of [15,20]) {
        const ctx=field("compulsion")
        const {target,state}=ctx
        target.speed=speed
        target.movement.walk=speed
        assert.ok(resolveSrdAction(ctx))
        command(ctx)
        state.combatants.push(fighter("blocker","enemy",[],{position:{x:9,y:5}}))
        turn(ctx,10)
        assert.equal(target.position.x,speed===15?8:10)
        assert.equal(target.movementSpent,speed===15?5:20)
        assert.equal(target.position.y,5)
    }
})
