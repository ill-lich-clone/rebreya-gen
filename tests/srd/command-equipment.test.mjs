import assert from "node:assert/strict"
import test from "node:test"
import { setup,fighter } from "./duel.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { srdTargets,srdEvent,resolveSrdAction } from "../../scripts/srd/effects.mjs"
import { effect,has } from "../../scripts/srd/core.mjs"
import { captureScene } from "../../scripts/scene/capture.mjs"
import { startEncounter } from "../../scripts/combat/scene-combat.mjs"

const weapon={id:"staff",type:"weapon",name:"staff",system:{equipped:true,type:{value:"simpleM",baseItem:"quarterstaff"},weight:4}}
const wand={id:"rod",type:"equipment",name:"rod",system:{equipped:true,type:{value:"rod"},weight:3}}
const shield={id:"shield",type:"equipment",system:{equipped:true,type:{value:"shield"},weight:6}}
function make(key="command",{gear=[],targets=[],x=5,width=24,regions=[]}={}) {
    const ctx=setup([key],gear,targets)
    const {actor,target,sim,state}=ctx
    actor.position={x:1,y:1}
    target.position={x,y:1}
    target.speed=30
    target.start=true
    for(const t of targets) t.start=true
    for(const i of gear) target.actions.push(new CombatActionModel({
        id:i.id,sourceId:i.id,name:i.id,type:"attack",tags:["weaponAttack","melee"],attackBonus:8,damageFormula:"1d6"
    }))
    startEncounter(sim,state,captureScene({id:"order",width:width*100,height:300,grid:{type:1,size:100,distance:5,units:"ft"},regions,
        environment:{globalLight:{enabled:true,bright:true}}}))
    return ctx
}
const turn=ctx=>ctx.sim.runTurn(ctx.state,ctx.target,ctx.roller,ctx.roundStats)
const hazard=x=>({id:"pit",flags:{"rebreya-gen":{hazard:true}},shapes:[{type:"rectangle",x:x*100,y:0,width:100,height:300}]})

test("the automatic Drop command waits for the affected turn and releases only held equipment",()=>{
    const ctx=make("command",{gear:[weapon,wand,shield]})
    const {target,state}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.equal(effect(target,"command").directive,"drop")
    assert.ok(!state.srdObjects?.length)
    turn(ctx)
    assert.deepEqual(state.srdObjects.map(o=>o.sourceId).sort(),["rod","staff"])
    assert.ok(target.actions.some(a=>a.sourceId==="shield"))
    assert.ok(!target.srd.handsFull)
    assert.ok(!effect(target,"command"))
    state.round++
    srdEvent({...ctx,actor:target},"start")
    assert.equal(state.srdObjects.length,1)
})

test("Fear immediately drops equipment and keeps the frightened owner from picking it up to flee",()=>{
    const ctx=make("fear",{gear:[weapon,wand,shield],x:3})
    assert.ok(resolveSrdAction(ctx))
    assert.ok(has(ctx.target,"frightened"))
    assert.deepEqual(ctx.state.srdObjects.map(o=>o.sourceId).sort(),["rod","staff"])
    turn(ctx)
    assert.ok(ctx.target.position.x>3)
    assert.equal(ctx.state.srdObjects.length,2)
    assert.equal(ctx.target.actionUses.Dash,1)
})

test("a single upcast Command uses one word and every pair of targets is at most 30 feet apart",()=>{
    const a=fighter("left","enemy",[],{position:{x:2,y:1}})
    const b=fighter("right","enemy",[],{position:{x:11,y:1}})
    const ctx=make("command",{x:6,targets:[a,b],gear:[weapon]})
    ctx.target.currentHP=55
    ctx.actor.spellSlots[1].value=0
    ctx.actor.spellSlots[2].value=0
    assert.ok(resolveSrdAction(ctx))
    const entries=[ctx.target,a,b].map(c=>effect(c,"command")).filter(Boolean)
    assert.equal(entries.length,2)
    assert.equal(entries[0].directive,entries[1].directive)
    assert.ok(ctx.sim.distance(ctx.state,entries[0].target,entries[1].target)<=30)
})

test("the five standard commands are distinct and expire after one turn without removing reactions",()=>{
    for (const directive of ["approach","drop","grovel","flee","halt"]) {
        const ctx=make("command",{gear:[weapon],x:10})
        const {actor,target,action,state,sim}=ctx
        action.srd.commandWord=directive
        assert.ok(resolveSrdAction(ctx))
        assert.equal(effect(target,"command").directive,directive)
        turn(ctx)
        assert.equal(has(target,"prone"),directive==="grovel")
        assert.equal(!!state.srdObjects?.length,directive==="drop")
        if (directive==="approach") {
            assert.equal(sim.distance(state,actor,target),5)
            assert.equal(target.actionUses.Dash,1)
        } else if (directive==="flee") assert.ok(target.position.x>10)
        else assert.equal(target.position.x,10)
        assert.ok(target.reactionAvailable && !effect(target,"command"))
    }
})

test("an explicitly marked deadly region blocks a compelled path and Fear does not cross the pit",()=>{
    for (const key of ["command","fear","compulsion"]){
        const ctx=make(key,{x:4,regions:[hazard(key==="command"?3:6)]})
        const {actor,target,state,action,sim}=ctx
        if (key==="command") action.srd.commandWord="approach"
        assert.ok(resolveSrdAction(ctx))
        if (key==="compulsion") {
            const direction=actor.actions.find(a=>a.srd?.follow)
            assert.ok(resolveSrdAction({...ctx,action:direction}))
        }
        turn(ctx)
        if (key==="command") assert.ok(target.position.x>=4)
        else assert.ok(target.position.x<6)
        assert.ok(!target.dead)
    }
})
test("a command that depends on an absent common language still cannot be prepared",()=>{
    const ctx=make("command",{gear:[weapon]})
    ctx.actor.srd.languages=["common"]
    ctx.target.srd.languages=["elvish"]
    assert.equal(srdTargets(ctx).length,0)
})
