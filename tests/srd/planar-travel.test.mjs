import assert from "node:assert/strict"
import { check,item,owner,trial,devices } from "./device-fixture.mjs"
import { srdTargets,resolveSrdAction,srdActionScore } from "../../scripts/srd/effects.mjs"
import { fighter,setup } from "./duel.mjs"
import { captureScene } from "../../scripts/scene/capture.mjs"
import { startEncounter } from "../../scripts/combat/scene-combat.mjs"

function scenario({int=15,d100=15,name="City",plane="fire",known=true,distant=false}={}) {
    const device=item("amulet-of-the-planes")
    if (known) device.flags={"rebreya-gen":{planarDestination:{name,plane}}}
    const initial=structuredClone(device)
    const actor=owner([device],"wizard")
    actor.position={x:4,y:4}
    actor.actionSlotsRemaining=1
    actor.turnSpellCast={actionLeveled:false}
    actor.abilityMods.int=0
    const ally=fighter("near","party",[],{position:{x:4,y:5}})
    const remote=fighter("remote","party",[],{position:{x:2,y:3}})
    const foe=fighter("foe","enemy",[],{position:{x:distant?10:6,y:4},start:true})
    const ctx=trial(actor,ally,remote,foe)
    ctx.state.options.showDebugRun=true
    const scene=captureScene({width:2100,height:1400,grid:{type:1,size:100,distance:5,units:"ft"},
        tiles:[{id:"box",x:400,y:600,width:100,height:100,flags:{"rebreya-gen":{object:{weight:5}}}}]})
    startEncounter(ctx.sim,ctx.state,scene)
    ctx.roller.d20=()=>int
    ctx.roller.die=n=>n===100?d100:int
    return {...ctx,foe,ally,remote,device,initial,action:devices(actor).find(a=>a.srd?.grantedSpell==="plane-shift")}
}

check("a valid known location is required for the amulet. The item never targets an enemy as Plane Shift",()=>{
    for(const args of [{known:false},{plane:"MATERIAL"},{plane:"  "},{name:"  "}]){
        const ctx=scenario(args)
        assert.ok(ctx.action)
        assert.deepEqual(srdTargets(ctx),[])
        assert.ok(!resolveSrdAction(ctx))
        assert.equal(ctx.actor.actionSlotsRemaining,1)
        assert.ok(!ctx.foe.srdBanished)
    }
})
check("the DC 15 Intelligence check transfers only the consenting circle, spending an action, not a slot",()=>{
    const ctx=scenario()
    const {actor,ally,foe,remote,action,state}=ctx
    const slots=structuredClone(actor.spellSlots)
    assert.equal(action?.actionSlot,"action")
    assert.ok(srdActionScore(ctx)===0)
    actor.currentHP=1
    assert.ok(srdActionScore(ctx)>0)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.turnSpellCast.actionLeveled,true)
    assert.ok(actor.srdBanished && ally.srdBanished)
    assert.ok(!foe.srdBanished && !remote.srdBanished)
    assert.ok(!state.srdObjects[0].srdBanished)
    assert.deepEqual(actor.spellSlots,slots)
    assert.equal(actor.srdDeparture.plane,"fire")
    assert.equal(actor.srdDeparture.name,"City")
    assert.deepEqual(ctx.device,ctx.initial)
})

check("a failed check shifts everyone and every loose object in 15 feet. The d100 boundary is 60/61",()=>{
    for (const [roll,distant] of [[1,true],[60,false],[61,false],[100,true]]){
        const ctx=scenario({int:14,d100:roll,distant})
        const {actor,ally,remote,foe,state,sim}=ctx
        assert.ok(resolveSrdAction(ctx))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.equal(actor.turnSpellCast.actionLeveled,false)
        assert.ok(actor.srdBanished && ally.srdBanished && remote.srdBanished)
        assert.equal(!!foe.srdBanished,!distant)
        assert.equal(actor.srdDeparture.roll,roll)
        assert.equal(actor.srdDeparture.plane,roll<=60?"fire":null)
        assert.equal(actor.srdDeparture.name,null)
        assert.ok(state.srdObjects[0].srdBanished)
        assert.ok(!state.scene.objects[0].srdBanished)
        assert.ok(!actor.dead && !ally.dead && !foe.dead)
        assert.equal(sim.getWinner(state),distant?"enemy":"timeout")
        assert.deepEqual(ctx.device,ctx.initial)
    }
})

check("a normal spell can take a threatened party to a known plane, retaining the hostile touch without a destination",()=>{
    const ctx=setup(["plane-shift"],[],[fighter("friend","party")])
    ctx.actor.currentHP=1
    assert.ok(srdTargets(ctx)[0]===ctx.target)
    ctx.actor.srd.planarDestination={plane:"air",name:"Refuge"}
    assert.ok(srdTargets(ctx)[0]===ctx.actor)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.spellSlots[7].value,1)
    assert.ok(ctx.actor.srdBanished && !ctx.target.srdBanished)
    assert.equal(ctx.sim.getWinner(ctx.state),"enemy")
})

check("a remaining owner cannot pick up an object that departed in a planar mishap",async()=>{
    const {dropObject}=await import("../../scripts/srd/objects.mjs")
    const {srdEvent}=await import("../../scripts/srd/effects.mjs")
    const ctx=scenario({int:14,d100:61,distant:true})
    ctx.foe.position.x=8
    const loose=dropObject(ctx,ctx.foe,{sourceId:"lost",weight:1,name:"lost"})
    loose.position.x=7
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!ctx.foe.srdBanished && loose.srdBanished)
    srdEvent({...ctx,actor:ctx.foe},"start")
    assert.ok(ctx.foe.srdDropped.has("lost"))
    assert.ok(ctx.state.srdObjects.includes(loose))
})

check("forming the circle checks the wearer's and companions' hands even without special feats",()=>{
    const shield={id:"shield",type:"equipment",system:{equipped:true,type:{value:"shield"}}}
    const staff={id:"staff",type:"weapon",system:{equipped:true,type:{value:"simpleM",baseItem:"quarterstaff"}}}
    for (const carrier of [true,false]) {
        const ctx=scenario()
        const friend=fighter("friend","party",[shield,staff],{position:{x:5,y:5}})
        assert.ok(friend.srd.handsFull)
        ctx.state.combatants.push(friend)
        if (carrier) ctx.actor.srd.handsFull=true
        assert.ok(resolveSrdAction(ctx))
        assert.ok(ctx.actor.srdBanished)
        assert.equal(!!ctx.ally.srdBanished,!carrier)
        assert.ok(!friend.srdBanished)
    }
})
