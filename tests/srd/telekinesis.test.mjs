import assert from "node:assert/strict"
import test from "node:test"
import { setup,fighter } from "./duel.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { srdTargets,resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { effect,has } from "../../scripts/srd/core.mjs"
import { captureScene } from "../../scripts/scene/scene.mjs"
import { startEncounter } from "../../scripts/combat/scene-combat.mjs"

function scene({enemy=[],extra=[],walls=[],tiles=[],ceiling=100}={}) {
    const ctx=setup(["telekinesis"],enemy,extra)
    const {actor,target,sim,state}=ctx
    const snapshot=captureScene({id:"field",width:2400,height:1500,grid:{type:1,size:100,distance:5,units:"ft"},
        levels:[{id:"base",elevation:{bottom:0,top:ceiling}}],walls,tiles})
    actor.position={x:1,y:2,elevation:0,levelId:"base"}
    target.position={x:5,y:2,elevation:0,levelId:"base"}
    target.start=true
    for (const t of extra) t.start=true
    startEncounter(sim,state,snapshot)
    state.srdTurn=1
    actor.actionSlotsRemaining=1
    return ctx
}
function following(ctx) {
    ctx.state.round++
    ctx.actor.actionSlotsRemaining=1
    srdEvent(ctx,"start")
    return {...ctx,action:ctx.actor.actions.find(a=>a.srd?.follow)}
}
test("Telekinesis lifts a victim, suspends it through the next turn, drops it on expiry, and never spends another slot",()=>{
    const ctx=scene()
    const {actor,target}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.ok(has(target,"restrained"))
    assert.equal(target.position.elevation,30)
    assert.equal(target.currentHP,120)
    srdEvent(ctx,"end")
    assert.ok(has(target,"restrained"))
    const next=following(ctx)
    assert.ok(has(target,"restrained"))
    assert.equal(next.action.actionSlot,"action")
    assert.ok(resolveSrdAction(next))
    assert.equal(target.position.elevation,60)
    assert.equal(actor.spellSlots[5].value,1)
    srdEvent(next,"end")
    following(ctx)
    srdEvent(ctx,"end")
    assert.ok(!has(target,"restrained") && has(target,"prone"))
    assert.equal(target.currentHP,108)
    assert.equal(target.position.elevation,0)
    assert.ok(actor.concentration)
})
test("the previous grip ends immediately when focus switches, even if the new contest is lost",()=>{
    const other=fighter("other","enemy",[],{position:{x:8,y:3,elevation:0,levelId:"base"}})
    const ctx=scene({extra:[other]})
    ctx.target.currentHP=90
    assert.ok(resolveSrdAction(ctx))
    assert.ok(has(ctx.target,"restrained"))
    const next=following(ctx)
    other.currentHP=40
    other.abilityMods.str=30
    assert.ok(resolveSrdAction(next))
    assert.ok(!has(ctx.target,"restrained"))
    assert.equal(ctx.target.position.elevation,0)
    assert.equal(ctx.target.currentHP,84)
    assert.ok(!has(other,"restrained"))
    assert.ok(ctx.actor.concentration)
})
test("Telekinesis cannot lift through a ceiling and losing concentration permits Feather Fall",()=>{
    const ctx=scene({enemy:["feather-fall"],ceiling:25})
    const {sim,state,actor,target}=ctx
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.position.elevation,20)
    sim.endConcentration(state,actor)
    assert.equal(target.position.elevation,0)
    assert.equal(target.currentHP,120)
    assert.ok(!target.reactionAvailable)
    assert.equal(target.spellSlots[1].value,1)
    assert.ok(!has(target,"restrained") && !has(target,"prone"))
})
test("a creature larger than Huge, invisible to the caster or behind a wall cannot be selected",()=>{
    for (const kind of ["size","sight","wall"]){
        const ctx=scene({walls:kind==="wall"?[{c:[300,0,300,1000],sight:20,move:20}]:[]})
        if(kind==="size") ctx.target.srd.sizeRank=5
        if(kind==="sight") ctx.target.hidden=true
        assert.equal(srdTargets(ctx).length,0)
        assert.ok(!resolveSrdAction(ctx))
        assert.equal(ctx.actor.spellSlots[5].value,2)
    }
})
test("a held object must be within its weight limit and the carrier can contest being disarmed",()=>{
    for (const [weight,strong] of [[10,false],[10,true],[1001,false]]){
        const gear={id:"gear",name:"gear",type:"weapon",system:{equipped:true,weight:{value:weight,units:"lb"},type:{value:"simpleM",baseItem:"club"}}}
        const ctx=scene({enemy:[gear]})
        const {actor,state,target}=ctx
        target.srd.sizeRank=5
        if (strong) target.abilityMods.str=20
        const a=new CombatActionModel({id:"swing",type:"attack",sourceId:"gear",tags:["melee","weaponAttack"],damageFormula:"1d4"})
        target.actions.push(a)
        assert.equal(resolveSrdAction(ctx),weight<=1000)
        assert.ok(!has(target,"restrained"))
        const dropped=state.srdObjects?.find(o=>o.sourceId==="gear")
        assert.equal(Boolean(dropped),weight<=1000 && !strong)
        assert.equal(target.actions.includes(a),!dropped)
        if (dropped) {
            assert.ok(dropped.position.x<target.position.x)
            assert.ok(state.world.distance(actor,dropped)<=60 && state.world.distance(target,dropped)<=30)
        }
    }
})
test("a freely movable object is an alternative for the spell and does not cost a contested roll",()=>{
    const ctx=scene({tiles:[{id:"key",x:600,y:600,width:100,height:100,flags:{"rebreya-gen":{object:{weight:1}}}}]})
    ctx.target.srd.sizeRank=5
    ctx.roller.d20=()=>assert.fail("no contest")
    assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.state.srdObjects[0].position.x<6)
    assert.ok(!has(ctx.target,"restrained"))
})

test("Extended doubles concentration duration but each grip still ends on the following turn",()=>{
    const ctx=scene()
    ctx.action.srd.metamagic="extended-spell"
    assert.ok(resolveSrdAction(ctx))
    assert.equal(effect(ctx.actor,"telekinesis").remaining,200)
    assert.equal(effect(ctx.target,"telekinetic-hold").remaining,1)
    following(ctx)
    srdEvent(ctx,"end")
    assert.equal(ctx.target.position.elevation,0)
    assert.ok(!has(ctx.target,"restrained"))
})

test("the vertical sweep cannot lift a target through another creature's occupied space",()=>{
    const above=fighter("above","enemy",[],{position:{x:5,y:2,elevation:10,levelId:"base"}})
    const ctx=scene({extra:[above]})
    ctx.target.currentHP=50
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.position.elevation,5)
    assert.equal(above.position.elevation,10)
})

test("telekinetic movement stops before sight of the new position is lost",()=>{
    const ctx=scene()
    const original=ctx.state.world.canSee
    ctx.state.world.canSee=(a,t)=>t.position.elevation<=10 && original(a,t)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.position.elevation,10)
})

test("a caster who has departed cannot freeze a grip forever. Travelers on the same plane never take the local fall",async()=>{
    const {travelPlane}=await import("../../scripts/srd/planes.mjs")
    for (const both of [false,true]) {
        const traveler=fighter("traveler","party",[],{position:{x:3,y:4,elevation:both?15:0,levelId:"base"}})
        const present=fighter("present","party",[],{position:{x:12,y:3,elevation:0,levelId:"base"}})
        const ctx=scene({extra:[traveler,present]})
        const {actor,target,state,sim,roller,roundStats}=ctx
        assert.ok(resolveSrdAction(ctx))
        travelPlane({...ctx,actor:traveler,action:{srd:{destination:{name:"City",plane:"air"}}}},true)
        assert.ok(actor.srdBanished)
        assert.equal(!!target.srdBanished,both)
        state.round++
        if (sim.getTurnOrder(state,true).includes(actor)) sim.runTurn(state,actor,roller,roundStats)
        assert.equal(target.currentHP,both?120:114)
        if (!both) assert.ok(!has(target,"restrained"))
        assert.equal(actor.turns,0)
    }
})
