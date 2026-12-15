import assert from "node:assert/strict"
import {check} from "./device-fixture.mjs"
import {activity,invalid,main} from "./reaction-fixture.mjs"
import {route,wear,winged,wings,speed,suppress} from "./mobility-fixture.mjs"
import {attach,detach,effect} from "../../scripts/srd/core.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {checkFlight} from "../../scripts/srd/flight.mjs"

check("winged boots passively follow walking speed, reach an elevated target and keep height on recalculation",()=>{
    const c=route([winged],{z:30})
    const {actor}=c
    assert.ok(!c.gear)
    assert.equal(actor.movement.fly,25)
    c.move()
    assert.equal(actor.position.elevation,25)
    assert.equal(actor.movementSpent,25)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(actor.resourcesUsed,0)
    assert.equal(actor.flying,true)
    const extra=attach({...c,action:{srd:{key:"longstrider"}}},actor)
    assert.equal(actor.movement.fly,35)
    detach(c,extra)
    assert.ok(actor.flying)
    actor.conditions.push({id:"prone"})
    checkFlight(c,actor)
    assert.equal(actor.position.elevation,25)
    assert.equal(actor.currentHP,actor.maxHP)
    const fast=route([speed,winged])
    assert.ok(fast.cast(fast.gear))
    assert.equal(fast.actor.movement.fly,50)
})

check("wings use one charge, a spoken command and one action each way, with an actual fall on dismissal",()=>{
    const c=route([wings],{z:40})
    const {actor,gear}=c
    actor.concentration={id:"prior"}
    assert.equal(gear?.srd.key,wings)
    actor.srdSilenced=true
    assert.ok(!c.cast(gear))
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(actor.resourcesUsed,0)
    delete actor.srdSilenced
    assert.ok(c.cast(gear))
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.pools["uses:gear0"],0)
    assert.equal(actor.movement.fly,60)
    assert.equal(effect(actor,wings)?.remaining,600)
    assert.equal(actor.concentration?.id,"prior")
    assert.ok(!c.cast(gear))
    c.move()
    assert.equal(actor.position.elevation,35)
    assert.equal(actor.movementSpent,35)
    c.next()
    actor.srdSilenced=true
    assert.ok(!c.cast(gear))
    delete actor.srdSilenced
    assert.ok(c.cast(gear))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.position.elevation,0)
    assert.ok(actor.currentHP<actor.maxHP)
    assert.ok(!actor.movement.fly)
    c.next()
    assert.ok(!c.cast(gear))
    assert.equal(actor.actionSlotsRemaining,1)
})

check("wings respect stronger natural flight and an existing airborne wearer never drops on fold",()=>{
    for(const fly of [20,70]) {
        const c=route([],{actor:wear([wings],{fly}),z:20})
        assert.ok(c.cast(c.gear))
        assert.equal(c.actor.movement.fly,Math.max(60,fly))
        c.move()
        c.next()
        assert.ok(c.cast(c.gear))
        assert.equal(c.actor.movement.fly,fly)
        assert.equal(c.actor.position.elevation,15)
        assert.equal(c.actor.currentHP,c.actor.maxHP)
    }
})

check("the AI needs wings for a high visible target, saves them on flat ground and attacks from the air",()=>{
    for (const [key,z,use] of [[wings,40,true],[wings,0,false],[winged,30,false]]) {
        const actor=wear([key]).cloneForRun()
        const c=route([],{actor,z})
        const {sim,state,target,roller,roundStats}=c
        target.AC=1
        assert.ok(sim.runTurn(state,actor,roller,roundStats))
        assert.equal(actor.resourcesUsed,+use)
        if (use) {
            assert.ok(effect(actor,key))
            assert.equal(target.currentHP,target.maxHP)
            c.next()
            assert.ok(sim.runTurn(state,actor,roller,roundStats))
        }
        assert.equal(target.currentHP,target.maxHP-5)
        assert.equal(actor.position.elevation,Math.max(0,z-5))
        assert.equal(actor.resourcesUsed,+use)
    }
})

check("antimagic and beast shapes remove equipment flight, ending either restores the existing benefit",()=>{
    for (const key of [winged,wings]) {
        const c=route([key],{z:15})
        const {actor}=c
        if (key===wings) assert.ok(c.cast(c.gear))
        const speed=actor.movement.fly
        assert.ok(speed)
        c.move()
        assert.equal(actor.position.elevation,10)
        c.target.position.elevation=5
        const field=suppress(c)
        assert.ok(!actor.movement.fly)
        assert.equal(actor.position.elevation,0)
        detach(c,field)
        assert.equal(actor.movement.fly,speed)
        const action={id:"p",tags:["spell"],srd:{key:"polymorph",formProfile:"wolf",formTarget:"ally"}}
        assert.ok(transform({...c,action,key:"polymorph",rule:{rounds:10}},actor))
        assert.ok(!actor.movement.fly)
        detach(c,effect(actor,"polymorph"))
        assert.equal(actor.movement.fly,speed)
    }
})

check("Main gear respects attunement, exact utility and source, activation and resource",()=>{
    for (const key of [wings,winged]) {
        const sample=change=>route([],{actor:wear([key],{change:(d,[g])=>change(g,g.system,activity(g))})})
        const good=sample(main)
        if(key===wings) assert.ok(good.cast(good.gear))
        assert.ok(good.actor.movement.fly)
        const limits=key===wings?[(g,s)=>s.uses.spent=1,(g,s,a)=>a.consumption.targets[0].type="activityUses"]:[]
        for (const change of [...invalid,(g,s)=>s.attuned=false,(g,s,a)=>a.disabled=true,(g,s,a)=>a.activation.type="bonus",
            (g,s,a)=>a._id="bad",(g,s,a)=>a.duration.value=0,...limits]) {
            const c=sample(change)
            assert.ok(!c.gear && !c.actor.movement.fly,change.toString())
        }
    }
})

check("doubled walking speed does not extend a horizontal flight or a swim",()=>{
    const c=route([],{actor:wear([speed],{fly:40,swim:30}),z:25})
    assert.ok(c.cast(c.gear))
    c.move()
    assert.equal(c.actor.position.elevation,20)
    assert.ok(c.actor.flying)
    c.next()
    c.target.position={...c.target.position,x:11,elevation:20}
    c.state.world.setTokens(c.state.combatants)
    c.actor.actionSlotsRemaining=0
    c.move()
    assert.equal(c.actor.movementSpent,40)
    assert.equal(c.actor.position.x,9)
    assert.equal(c.actor.position.elevation,20)
    assert.ok(!c.actor.actionUses.Dash)
    const water={id:"pool",shapes:[{type:"rectangle",x:0,y:0,width:1800,height:1400}],behaviors:[],
        flags:{"rebreya-gen":{water:{surface:15,depth:20}}}}
    const swimmer=route([],{actor:wear([speed],{fly:40,swim:30}),regions:[water],x:11})
    assert.ok(swimmer.cast(swimmer.gear))
    swimmer.actor.actionSlotsRemaining=0
    swimmer.move()
    assert.equal(swimmer.actor.movementSpent,30)
    assert.equal(swimmer.actor.position.x,7)
})
