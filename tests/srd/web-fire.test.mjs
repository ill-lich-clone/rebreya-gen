import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {inside,effect} from "../../scripts/srd/core.mjs"
import {fighter} from "./duel.mjs"

function field({key="web",altitude=0,...opts}={}) {
    const c=verticalScene([key,"fire-bolt","fireball"],{x:8,...opts})
    const {state,sim,actor,action,target,roller,roundStats}=c
    target.position.elevation=altitude
    const use=a=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    assert.ok(use(action))
    const entry=state.srdZones.find(e=>e.key===key)
    const phase=(t,phase="start")=>srdEvent({...c,actor:t},phase)
    const next=()=>{
        state.round++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        state.turn.actor=actor
        phase(actor)
    }
    return {...c,entry,use,next,phase}
}

test("Web on a floor is five feet deep, while an unsupported web at altitude collapses on the next turn",()=>{
    for (const altitude of [0,30]) {
        const c=field({altitude})
        const {target,entry,state,next}=c
        assert.ok(inside(state,entry,target))
        target.position.elevation+=5
        assert.equal(inside(state,entry,target),altitude>0)
        next()
        assert.equal(!!entry.removed,altitude>0)
        assert.equal(!!c.actor.concentration,altitude===0)
    }
})

test("Web spans a pair of walls in the air and layers a single wall or ceiling without filling the room",()=>{
    const wall=(id,y)=>({id,c:[0,y,2400,y],move:20,sight:20})
    for(const where of ["walls","wall","ceiling"]) {
        const walls=where==="walls" ? [wall("a",100),wall("b",400)] : where==="wall" ? [wall("a",200)] : []
        const c=field({altitude:30,ceiling:where==="ceiling"?35:150,walls})
        c.next()
        assert.ok(!c.entry.removed,where)
        assert.ok(inside(c.state,c.entry,c.target))
        const other=where==="wall"?{y:3}:{elevation:c.target.position.elevation-5}
        const visitor={...c.target,position:{...c.target.position,...other}}
        assert.equal(inside(c.state,c.entry,visitor),where==="walls")
    }
})

test("a fire hit burns a five-foot cube for one round, then releases only its occupant",()=>{
    const friend=fighter("other","enemy",[],{position:{x:9,y:2,elevation:0,levelId:"base"}})
    const c=field({extra:[friend]})
    const {actor,state,next,target,entry,phase,roller,use}=c
    next()
    target.AC=0
    assert.ok(use(actor.actions.find(a=>a.srd?.key==="fire-bolt")))
    const hp=target.currentHP
    assert.ok(hp<120)
    phase(target)
    phase(friend)
    assert.equal(hp-target.currentHP,2)
    assert.equal(friend.currentHP,120)
    assert.ok(effect(target,"web-caught"))
    assert.ok(effect(friend,"web-caught"))
    next()
    assert.equal(inside(state,entry,target),false)
    assert.ok(!effect(target,"web-caught"))
    assert.ok(!target.conditions.some(c=>c.id==="restrained"))
    assert.ok(inside(state,entry,friend))
    assert.ok(effect(friend,"web-caught"))
    assert.ok(actor.concentration)
})

const tile=(id,x,flammable)=>({id,x:x*100,y:200,width:100,height:100,
    flags:{"rebreya-gen":{object:{weight:3,flammable}}}})
test("Flaming Sphere lights only flammable loose objects it touches in that battle",()=>{
    const tiles=[tile("straw",7,true),tile("metal",7,false),tile("remote",14,true)]
    const {state}=field({key:"flaming-sphere",tiles})
    assert.deepEqual(state.srdObjects.map(t=>!!t.burning),[true,false,false])
    assert.ok(state.scene.objects.every(t=>!t.burning))
    assert.ok(tiles.every(t=>!t.flags["rebreya-gen"].object.burning))
})

test("the actual fireball footprint ignites all covered Web cells and objects even off the target",()=>{
    const c=field({tiles:[tile("straw",9,true),tile("remote",22,true)]})
    const {actor,state,target,use,next,entry}=c
    next()
    assert.ok(use(actor.actions.find(a=>a.srd?.key==="fireball")))
    assert.ok(state.srdObjects[0].burning)
    assert.ok(!state.srdObjects[1].burning)
    next()
    assert.ok(entry.removed || !inside(state,entry,{...target,position:{...target.position,x:9}}))
})

test("a second caster's incendiary cloud can burn the web even with no creature in that square",()=>{
    const mage=fighter("mage","party",["incendiary-cloud"],{position:{x:2,y:4,elevation:0,levelId:"base"}})
    const {target,state,sim,roller,roundStats,entry,phase}=field({extra:[mage]})
    const action=mage.actions.find(a=>a.srd?.key==="incendiary-cloud")
    state.turn.actor=mage
    assert.ok(sim.resolveTurnAction(state,mage,action,roller,roundStats))
    const other={...target,position:{...target.position,x:9}}
    assert.ok(inside(state,entry,other))
    state.round++
    phase(mage)
    assert.ok(entry.removed || !inside(state,entry,other))
})

test("a web walker ignores the cost of webs but remains vulnerable to the fire",()=>{
    const {target,actor,state,use,next,phase}=field()
    target.srd.webWalker=true
    assert.equal(state.world.path(target,actor,5,state.combatants)[0].cost,5)
    next()
    target.AC=0
    assert.ok(use(actor.actions.find(a=>a.srd?.key==="fire-bolt")))
    const hp=target.currentHP
    phase(target)
    assert.equal(hp-target.currentHP,2)
    assert.ok(!effect(target,"web-caught"))
})
