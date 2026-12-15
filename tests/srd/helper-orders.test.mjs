import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {dropObject,recoverObject} from "../../scripts/srd/objects.mjs"

const hand="mage-hand", servant="unseen-servant"
const tile=(x=6,weight=3,id="orb",props={})=>({id,x:x*100,y:200,width:100,height:100,
    flags:{"rebreya-gen":{object:{weight,...props}}}})
const door={id:"gate",door:1,ds:0,move:20,sight:20,c:[500,0,500,1500]}
function trial(key,opts={},id="tile:orb") {
    const c=verticalScene([key],{tiles:[tile()],x:16,...opts})
    const {actor,state,sim,roller,roundStats,action}=c
    actor.speed=0
    if (id!=null) action.srd.objectId=id
    return {...c, cast:(a=action)=>sim.resolveTurnAction(state,actor,a,roller,roundStats),
        play:()=>sim.runTurn(state,actor,roller,roundStats), helper:()=>effect(actor,key),
        next:()=>{
            state.round++
            state.srdTurn++
            actor.actionSlotsRemaining=1
            actor.turnActionSpent=actor.bonusSpent=false
            actor.turnSpellCast={}
            srdEvent(c,"start")
        }}
}

test("Mage Hand creates first, spends an action to bring 10 lb into reach, preserves the tile and the source",()=>{
    const c=trial(hand,{tiles:[tile(7,10)]})
    const {actor,state}=c,scene=structuredClone(state.scene),[orb]=state.srdObjects
    assert.ok(c.cast())
    assert.equal(orb.position.x,7)
    assert.equal(c.helper().position.x,7)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!c.cast(c.helper().follow))
    c.next()
    assert.ok(c.cast(c.helper().follow))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(!actor.bonusSpent)
    assert.equal(orb.position.x,2)
    assert.deepEqual(c.helper().position,orb.position)
    c.next()
    assert.ok(!c.cast(c.helper().follow))
    assert.equal(actor.actionSlotsRemaining,1)
    assert.deepEqual(state.scene,scene)
})
test("Unseen Servant can be commanded on creation and delivers in distinct 15 ft legs without another slot",()=>{
    const c=trial(servant,{tiles:[tile(10,30)]})
    const {actor,state}=c,[orb]=state.srdObjects
    assert.ok(c.cast())
    assert.equal(orb.position.x,10)
    assert.equal(actor.spellSlots[1].value,1)
    const command=c.helper().follow
    for(const x of [7,4,2]) {
        assert.ok(c.cast(command))
        assert.equal(orb.position.x,x)
        assert.equal(c.helper().position.x,x)
        assert.ok(actor.bonusSpent)
        assert.ok(!c.cast(command))
        assert.equal(actor.spellSlots[1].value,1)
        c.next()
    }
    assert.equal(srdActionScore({...c,action:command}),0)
})
test("orders that cannot reach the declared object are refused before opening a different door or spending a slot",()=>{
    for(const key of [hand,servant]) for(const why of ["wall","missing","range","weight","anchored","heated","floating","banished","dark","floor"]) {
        const c=trial(key,{walls:why==="wall" ? [door] : [{...door,c:[0,700,2200,700]}],globalLight:why!=="dark",
            tiles:[tile(why==="range"?14:6,why==="weight"?(key===hand?10.01:30.01):3,why==="missing"?"other":"orb",{anchored:why==="anchored"})]})
        const orb=c.state.srdObjects[0]
        if(why==="heated") orb.heated=true
        if(why==="floating") orb.srdFloating=true
        if(why==="banished") orb.srdBanished=true
        if(why==="floor") orb.position.levelId="loft"
        assert.ok(!c.cast(),key+" "+why)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.actor.spellSlots[1].value,2)
        assert.ok(!c.helper())
        assert.ok(!c.state.world.doors.get("gate"))
    }
})
test("a lost order is not replaced by a different object or door, changing target uses the remaining distance",()=>{
    const c=trial(servant,{tiles:[tile(7),tile(9,1,"key")],walls:[{...door,c:[0,700,2200,700]}]})
    assert.ok(c.cast())
    const order=c.helper().follow,[key]=c.state.srdObjects.slice(1)
    c.state.srdObjects.shift()
    assert.ok(!c.cast(order))
    assert.ok(!c.actor.bonusSpent)
    order.srd.objectId=key.id
    assert.ok(c.cast(order))
    assert.equal(key.position.x,8)
    assert.equal(c.helper().position.x,8)
    assert.ok(!c.state.world.doors.get("gate"))
})
test("automatic turns return a dropped possession without granting a free pick-up or stealing someone else's property",()=>{
    for(const key of [hand,servant]){
        const c=trial(key,{tiles:[tile(4)]},null)
        const {actor,state}=c
        assert.equal(srdActionScore(c),0)
        const own={weight:2,sourceId:"own",name:"gem"}
        actor.srd.heldObjects=[own]
        const dropped=dropObject(c,actor,own,{position:{...actor.position,x:5}})
        assert.ok(srdActionScore(c)>0,key)
        assert.ok(c.play())
        if(key===hand) {
            assert.equal(dropped.position.x,5)
            state.round++
            assert.ok(c.play())
        }
        assert.equal(dropped.position.x,2,key)
        assert.equal(state.srdObjects[0].position.x,4)
        assert.ok(actor.srdDropped.has("own"))
        recoverObject(c)
        assert.equal(actor.srdDropped.size,0)
        assert.equal(actor.srdInteractionTurn,state.srdTurn)
        assert.equal(state.srdObjects.length,1)
    }
})

test("the map is rechecked before an order across a door closed after creation",()=>{
    for(const key of [hand,servant]) {
        const c=trial(key,{walls:[{...door,ds:1}]})
        assert.ok(c.cast())
        c.next()
        assert.ok(c.state.world.door("gate",false,c.actor,c.state.combatants,30))
        assert.ok(!c.cast(c.helper().follow))
        assert.equal(c.state.srdObjects[0].position.x,6)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!c.actor.bonusSpent)
        assert.ok(!c.state.world.doors.get("gate"))
    }
})
test("an occupied starting square or a raised platform allows the floating hand but not a servant",()=>{
    for(const key of [hand,servant]) for(const why of ["occupied","aloft"]) {
        const c=trial(key,{x:why==="occupied"?6:15,tiles:[{...tile(6),elevation:why==="aloft"?5:0}]})
        assert.equal(c.cast(),key===hand,key+" "+why)
    }
})
test("the source of Light follows the same object during delivery but the snapshot and a second run do not",()=>{
    const run=()=>verticalScene([hand,"light"],{tiles:[tile(7)],globalLight:false,x:15})
    const c=run(), other=run()
    const {state,actor,action,sim,roller,roundStats}=c
    const light=actor.actions.find(a=>a.srd?.key==="light")
    action.srd.objectId=light.srd.objectId="tile:orb"
    const next=()=>{
        actor.actionSlotsRemaining=1
        actor.turnSpellCast={}
        actor.turnActionSpent=false
        state.srdTurn++
        state.round++
        srdEvent(c,"start")
    }
    const use=a=>sim.resolveTurnAction(state,actor,a,roller,roundStats)
    const [orb]=state.srdObjects,scene=structuredClone(state.scene)
    actor.position.x=6
    assert.ok(use(light))
    actor.position.x=1
    const zone=state.srdZones.find(e=>e.key==="light")
    assert.equal(zone.zone.position.x,7)
    assert.equal(state.world.illumination(actor),"dim")
    next()
    assert.ok(use(action))
    next()
    assert.ok(use(effect(actor,hand).follow))
    assert.equal(zone.zone.position.x,2)
    assert.equal(state.world.illumination(actor),"bright")
    assert.ok(zone.anchor===orb)
    assert.ok(orb===state.srdObjects[0])
    assert.deepEqual(state.scene,scene)
    assert.equal(other.state.srdObjects[0].position.x,7)
    assert.equal(other.state.world.illumination(other.actor),"dark")
})
test("an automatic order stops reserving the helper after delivery so it can operate a door again",()=>{
    const c=trial(servant,{tiles:[],walls:[{...door,ds:1}]},null)
    const own={weight:2,sourceId:"own",name:"gem"}
    c.actor.srd.heldObjects=[own]
    const dropped=dropObject(c,c.actor,own,{position:{...c.actor.position,x:5}})
    assert.ok(c.cast())
    const order=c.helper().follow
    assert.ok(c.cast(order))
    assert.equal(dropped.position.x,2)
    recoverObject(c)
    c.next()
    assert.ok(c.state.world.door("gate",false,c.actor,c.state.combatants,30))
    assert.ok(c.cast(order))
    assert.ok(c.state.world.doors.get("gate"))
})

test("the floating hand delivers an elevated object to the caster's level in reach, including vertical travel",()=>{
    for(const x of [1,5]) {
        const c=trial(hand,{tiles:[{...tile(x),elevation:20}]})
        assert.ok(c.cast())
        c.next()
        assert.ok(c.cast(c.helper().follow))
        const [orb]=c.state.srdObjects
        assert.ok(c.state.world.distance(c.actor,orb)<=5)
        assert.equal(orb.position.elevation,0)
        assert.deepEqual(c.helper().position,orb.position)
    }
})
test("without a dropped item the AI never searches unrelated objects",()=>{
    for(const key of [hand,servant]) {
        const c=trial(key,{},null)
        c.state.srdObjects=new Proxy(c.state.srdObjects,{get(){throw new Error("unexpected scan")}})
        assert.equal(srdActionScore(c),0,key)
    }
})

test("a straight delivery across five columns and two rows takes a single Mage Hand order",()=>{
    const c=trial(hand,{tiles:[{...tile(),y:400}]})
    assert.ok(c.cast())
    c.next()
    assert.ok(c.cast(c.helper().follow))
    assert.equal(c.state.world.distance(c.actor,c.state.srdObjects[0]),5)
})
test("an automatic fetch started after door duty keeps its object until delivered, even when the gate shuts",()=>{
    for(const lost of [false,true]){
        const c=trial(servant,{walls:[door],tiles:[],x:17},null)
        assert.ok(c.cast())
        const command=c.helper().follow
        assert.ok(c.cast(command))
        assert.ok(c.state.world.doors.get("gate"))
        const item={sourceId:"rod",weight:5,name:"gem"}
        c.actor.srd.heldObjects=[item]
        const dropped=dropObject(c,c.actor,item,{position:{...c.actor.position,x:6}})
        c.next()
        assert.ok(c.cast(command))
        assert.equal(dropped.position.x,5)
        if(lost) {
            c.state.srdObjects.splice(0)
            dropObject(c,c.actor,{...item,sourceId:"other"},{position:{...c.actor.position,x:3}})
        }
        c.next()
        assert.ok(c.state.world.door("gate",false,c.actor,c.state.combatants,30))
        assert.ok(!c.cast(command))
        assert.ok(!c.state.world.doors.get("gate"))
        assert.ok(!c.actor.bonusSpent)
        if(lost) {
            assert.ok(c.state.world.door("gate",true,c.actor,c.state.combatants,30))
            assert.ok(!c.cast(command))
            assert.equal(c.state.srdObjects[0].position.x,3)
        }
    }
})
