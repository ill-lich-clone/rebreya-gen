import assert from "node:assert/strict"
import test from "node:test"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"

const growth="plant-growth", talk="speak-with-plants"
const pos=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
const rect=(x,width=1)=>({type:"rectangle",x:x*100,y:200,width:width*100,height:100})
const field=(id,x,width=1,types=null,magical=false)=>({id,shapes:[rect(x,width)],
    ...(types ? {behaviors:[{type:"dnd5e.difficultTerrain",system:{types,magical}}]} :
        {flags:{"rebreya-gen":{plants:true}}})})
const edges=[2,3].map(y=>({id:"edge"+y,c:[0,y*100,2400,y*100],move:20,sight:20}))
const gate={id:"gate",door:1,ds:0,c:[500,0,500,1500],move:20,sight:20}
function meadow(key=growth,{keys=[],extra=[],walls=[],...opts}={}) {
    const c=verticalScene([key,...keys],{regions:[field("grass",3,6)],x:8,extra,walls:[...edges,...walls],...opts})
    const {actor,state,sim,roller,roundStats}=c
    const action=(k=key)=>actor.actions.find(a=>a.srd?.key===k)
    const cast=(data={},k=key)=>{
        const a=action(k)
        Object.assign(a.srd,data)
        return sim.resolveTurnAction(state,actor,a,roller,roundStats)
    }
    const next=()=>{
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
        actor.turnSpellCast={}
        state.srdTurn++
        state.round++
        srdEvent(c,"start")
    }
    const costs=(changes={},start=1,end=9)=>{
        const walker={id:"walk",position:pos(start),strength:1,speed:30,...changes}
        const dest={id:"end",position:pos(end)}
        return state.world.path(walker,dest,5,[walker,dest]).map(p=>p.cost).filter(v=>v>0)
    }
    return {...c,cast,next,costs,spell:action,zone:()=>state.srdZones?.find(e=>e.key===key)}
}

test("a point on normal annotated grass costs one slot and four feet per foot only on plants outside an excluded region",()=>{
    const c=meadow(growth,{regions:[field("meadow",3,5),{id:"lane",shapes:[rect(4,2)]}],keys:["dispel-magic"]})
    const before=structuredClone(c.state.scene)
    assert.deepEqual(c.costs(),[5,5,5,5,5,5,5])
    assert.ok(c.cast({plantPoint:pos(4),excludeRegions:["lane"]}))
    assert.deepEqual(c.costs(),[5,20,5,5,20,20,5])
    assert.equal(c.actor.spellSlots[3].value,1)
    assert.deepEqual(c.zone().zone.position,pos(4))
    assert.equal(c.zone().remaining,Infinity)
    assert.equal(c.zone().permanent,true)
    assert.ok(!c.actor.concentration)
    c.next()
    assert.ok(!c.cast())
    assert.ok(!c.cast({effectId:c.zone().id},"dispel-magic"))
    assert.equal(c.actor.spellSlots[3].value,1)
    c.actor.currentHP=0
    c.actor.dead=true
    srdEvent(c,"death")
    assert.deepEqual(c.costs(),[5,20,5,5,20,20,5])
    assert.deepEqual(c.state.scene,before)
})
test("explicit points and plant exclusions fail before action, sound or cost when invalid or wholly ineffective",()=>{
    for(const reason of ["dry","off-map","other-level","beyond","wall","hole","magic","no-id","excluded","invalid-array","height"]) {
        const field1=field("grass",6,1,["plants"],reason==="magic")
        if (reason==="height") field1.elevation={bottom:120,top:130}
        if (reason==="hole") field1.shapes.push({...rect(6),hole:true})
        const c=meadow(growth,{regions:reason==="dry"?[]:[field1],walls:reason==="wall"?[gate]:[]})
        const point=reason==="other-level"?{...pos(6),levelId:"upper"}:reason==="off-map"?pos(-1):pos(6)
        if (reason==="beyond") c.action.range=20
        const excludeRegions=reason==="excluded"?["grass"]:reason==="no-id"?["missing"]:reason==="invalid-array"?"grass":[]
        c.state.options.showDebugRun=true
        assert.ok(!c.cast({plantPoint:point,excludeRegions}),reason)
        assert.equal(c.actor.spellSlots[3].value,2)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!c.state.events?.length)
    }
})
test("the initial footprint does not spread through a door opened later and remains after an open doorway shuts",()=>{
    for (const open of [false,true]) {
        const c=meadow(growth,{walls:[{...gate,ds:Number(open)}]})
        assert.ok(c.cast({plantPoint:pos(3)}))
        assert.ok(c.state.world.door("gate",!open,c.actor,c.state.combatants,30))
        const pay=c.costs({},5,9)
        assert.deepEqual(pay,open?[20,20,20]:[5,5,5])
        c.state.world.setZones(c.state.srdZones.map(e=>e.zone))
        assert.deepEqual(c.costs({},5,9),pay)
    }
})
test("instant overgrowth respects Land's Stride and flight, and does not erase unrelated difficult terrain",()=>{
    const c=meadow(growth,{regions:[field("thicket",3,4,["plants"]),field("mud",5,3,["mud"],true)]})
    assert.ok(c.cast({plantPoint:pos(5)}))
    assert.deepEqual(c.costs(),[5,20,20,20,20,10,5])
    assert.deepEqual(c.costs({srd:{features:{"lands-stride":true}}}),[5,5,5,10,10,10,5])
    assert.deepEqual(c.costs({ignoredTerrain:["plants"]}),[5,5,5,10,10,10,5])
    assert.deepEqual(c.costs({flying:true}),[5,5,5,5,5,5,5])
})
test("the AI checks the local opportunity, not a plant on the far side of the map, and never pays twice",()=>{
    for (const why of ["remote","air","hidden","immune","useful"]) {
        const c=meadow(growth,{regions:[field("weeds",why==="remote"?22:7,2,["plants"])]})
        c.target.flying=why==="air"
        c.target.hidden=why==="hidden"
        if (why==="immune") c.target.srd.features["lands-stride"]=true
        assert.equal(srdActionScore(c)>0,why==="useful",why)
        if (why!=="useful") continue
        assert.ok(c.cast())
        c.next()
        assert.equal(srdActionScore(c),0)
        assert.ok(!c.cast())
        assert.equal(c.actor.spellSlots[3].value,1)
    }
})

test("Speak with Plants clears only actual plant costs and restores them after 100 rounds",()=>{
    const c=meadow(talk,{regions:[field("thicket",3,5,["plants"]),field("dirty",4,1,["plants","mud"]),
        field("other",6,1,["plants"],true),field("far",8,1,["plants"])]})
    const original=c.costs()
    assert.deepEqual(original,[5,10,10,10,10,10,10])
    assert.ok(c.cast({plantMode:"clear"}))
    const path=[5,5,10,5,10,5,10]
    assert.deepEqual(c.costs(),path)
    assert.equal(c.zone().remaining,100)
    c.actor.position.x=4
    for(let i=0;i<99;i++)c.next()
    assert.deepEqual(c.costs(),path)
    c.next()
    assert.deepEqual(c.costs(),original)
})
test("a temporary path through overgrown grass does not remove the instant growth when dispelled",()=>{
    const c=meadow(growth,{keys:[talk,"dispel-magic"]})
    assert.ok(c.cast({plantPoint:pos(3)}))
    const overgrown=c.costs()
    c.next()
    assert.ok(c.cast({plantMode:"clear"},talk))
    assert.deepEqual(c.costs(),[5,5,5,5,5,5,20])
    c.next()
    const e=effect(c.actor,talk)
    assert.ok(c.cast({effectId:e.id},"dispel-magic"))
    assert.deepEqual(c.costs(),overgrown)
})
test("a living hedge slows a Land druid but not a flyer, and expires without changing any tiles",()=>{
    const c=meadow(talk,{x:6})
    const before=structuredClone(c.state.scene)
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.cast())
    const slow=[5,10,10,10,10,10,5]
    assert.deepEqual(c.costs(),slow)
    assert.deepEqual(c.costs({srd:{features:{"lands-stride":true}}}),slow)
    assert.deepEqual(c.costs({flying:true}),[5,5,5,5,5,5,5])
    c.next()
    assert.equal(srdActionScore(c),0)
    assert.ok(!c.cast())
    detach(c,c.zone())
    assert.deepEqual(c.costs(),[5,5,5,5,5,5,5])
    assert.deepEqual(c.state.scene,before)
})
test("Speak with Plants checks mode and can free an ally from Entangle even without existing vegetation",()=>{
    const ally=fighter("friend","party",[],{position:pos(3)})
    const c=meadow(talk,{x:7,extra:[ally],enemy:["entangle"],regions:[]})
    const {target,actor,state,sim,roller,roundStats}=c
    const hold=target.actions.find(a=>a.srd?.key==="entangle")
    roller.d20=()=>1
    assert.ok(sim.resolveTurnAction(state,target,hold,roller,roundStats))
    assert.ok(effect(ally,"entangle"))
    const original=target.concentration.id
    ally.conditions.push({id:"restrained",sourceCombatantId:"other",sourceActionId:"web"})
    assert.ok(srdActionScore(c)>0)
    assert.ok(!c.cast({plantMode:"release",targetId:"missing"}))
    assert.equal(actor.spellSlots[3].value,2)
    assert.ok(c.cast({targetId:ally.id}))
    assert.equal(actor.spellSlots[3].value,1)
    assert.ok(!effect(ally,"entangle"))
    assert.ok(effect(actor,"entangle"))
    assert.ok(ally.conditions.some(a=>a.sourceActionId==="web"))
    assert.ok(state.srdZones.some(e=>e.key==="entangle-field"))
    assert.equal(target.concentration.id,original)
    c.next()
    assert.ok(!c.cast())
})
test("Land's Stride grants advantage against Entangle only when the advantage setting is active",()=>{
    const c=meadow()
    const mode=key=>{
        const mode={}
        srdEvent(c,"saveMode",{caster:c.target,ability:"str",mode,action:{srd:{key},tags:["spell"]}})
        return !!mode.advantage
    }
    assert.ok(!mode("entangle"))
    c.actor.srd.features["lands-stride"]=true
    assert.ok(mode("entangle"))
    assert.ok(!mode("web"))
    c.state.options.useAdvantage=false
    assert.ok(!mode("entangle"))
})
test("a worthless or illegal instruction never borrows the other mode",()=>{
    for (const [type,mode] of [["plants","release"],["plants","fake"],["plants","hinder"],["grass","clear"],["mud","clear"]]) {
        const c=meadow(talk,{regions:[field("place",4,1,type==="grass"?null:[type])]})
        assert.ok(!c.cast({plantMode:mode}),type+" "+mode)
        assert.equal(c.actor.spellSlots[3].value,2)
    }
})

test("an automatic local growth leaves allied squares free without granting permanent immunity",()=>{
    const ally=fighter("friend","party",[],{position:pos(4)})
    const c=meadow(growth,{extra:[ally],regions:[field("grass",1,10)]})
    assert.ok(c.cast())
    const path=c.costs()
    assert.deepEqual(path,[20,20,5,20,20,20,20])
    ally.position.x=6
    assert.deepEqual(c.costs(),path)
    assert.ok(!c.state.scene.regions[0].plantClearings)
})
test("plants outside the marked area do not appear on the other side of the level or at a higher layer",()=>{
    const c=meadow(growth,{regions:[field("floor",3,2),{...field("roof",5,1),elevation:{bottom:25}},
        {...field("loft",6,2),levels:["upper"]}]})
    assert.ok(c.cast({plantPoint:pos(3)}))
    assert.deepEqual(c.costs(),[5,20,20,5,5,5,5])
})
test("a visible but fully excluded target never makes the AI pay for an unrelated patch of grass",()=>{
    const c=meadow(growth,{regions:[field("spare",4,2),field("excluded",7,3)]})
    c.action.srd.excludeRegions=["excluded"]
    assert.equal(srdActionScore(c),0)
    assert.ok(!c.cast())
})
test("a held plant instruction may not affect targets through a closed wall even when vegetation spans the wall",()=>{
    const c=meadow(talk,{x:6,walls:[gate]})
    assert.ok(!c.cast())
    assert.ok(c.cast({plantMode:"hinder"}))
    assert.ok(c.state.world.door("gate",true,c.actor,c.state.combatants,30))
    assert.deepEqual(c.costs(),[5,10,10,5,5,5,5])
})

test("a diagonal enemy in grid range but outside the actual 30-foot circle is no reason to cast",()=>{
    const c=verticalScene([talk],{x:7,regions:[{...field("patch",7),shapes:[{...rect(7),y:800}]}]})
    c.target.position.y=8
    assert.equal(c.state.world.distance(c.actor,c.target),30)
    assert.equal(srdActionScore(c),0)
    assert.ok(!c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
})
test("the AI clears only where the ally actually saves movement and never substitutes a cosmetic effect",()=>{
    for (const reason of ["plant","stride","water","overlap","freedom","ignore","mud"]) {
        const ally=fighter("friend","party",[],{position:pos(4)})
        const thicket=field("patch",4,1,reason==="water"?["plants","liquid"]:["plants"])
        const regions=[thicket]
        if (reason==="overlap") regions.push(field("mud",4,1,["mud"]))
        if (reason==="mud") regions.push(field("mud",4,1,["mud"],true))
        const c=meadow(talk,{regions,extra:[ally]})
        if (reason==="stride") ally.srd.features["lands-stride"]=true
        if (reason==="ignore") ally.ignoredTerrain=["plants"]
        if (reason==="freedom") ally.ignoredTerrain=["all"]
        assert.equal(srdActionScore(c)>0,reason==="plant",reason)
        assert.equal(c.cast(),reason==="plant",reason)
        if (reason==="plant") assert.equal(c.costs()[2],5)
    }
})
test("the effect reaches plants on a lower surface inside the actual radius",()=>{
    for (const key of [growth,talk]) {
        const c=meadow(key,{regions:[{...field("grass",3,3),elevation:{bottom:0,top:5}}]})
        if (key===talk) {c.actor.flying=true;c.actor.position.elevation=10}
        assert.ok(c.cast(key===growth?{plantPoint:{...pos(4),elevation:10}}:{plantMode:"hinder"}),key)
        assert.equal(c.costs()[2],key===growth?20:10)
    }
})

test("area queries agree with marked plants, clearings and fixed door boundaries used by routing",()=>{
    const c=meadow(growth,{regions:[field("grove",3,5),{id:"lane",shapes:[rect(4)]}],walls:[gate]})
    assert.ok(c.cast({plantPoint:pos(3),excludeRegions:["lane"]}))
    const touched=(x,data={})=>c.state.world.insideTerrain(c.zone().zone,{position:pos(x),...data})
    assert.ok(touched(3))
    assert.ok(!touched(2))
    assert.ok(!touched(4))
    assert.ok(!touched(3,{flying:true}))
    assert.ok(!touched(3,{srdEffects:[{key:"levitate"}]}))
    c.state.world.doors.set("gate",1)
    assert.ok(!touched(5))
})

test("a verification scene must measure a real change in foot travel for each plant spell",async()=>{
    const {snapshot,outcomes,expectedOutcome}=await import("../../tools/combat-spell-checks.mjs")
    for (const key of [growth,talk]) {
        const c=meadow(key,{regions:[field("grove",3,6,["plants"])]})
        c.key=key
        c.ally={position:pos(4)}
        const before=snapshot(c)
        assert.equal(expectedOutcome(key),"scene")
        assert.ok(!outcomes(c,before,false).includes("scene"))
        assert.ok(c.cast(key===growth?{}:{plantMode:"clear"}))
        assert.ok(outcomes(c,before,false).includes("scene"))
    }
})

test("natural growth never cancels a magical hedge for a Land druid, in either casting order",()=>{
    for (const first of [growth,talk]) for (const explicit of [false,true]) {
        const c=meadow(first,{keys:[first===growth?talk:growth],x:6})
        const druid={srd:{features:{"lands-stride":true}}}
        Object.assign(c.target.srd.features,druid.srd.features)
        assert.ok(c.cast(first===growth?{plantPoint:pos(5)}:{plantMode:"hinder"}))
        c.next()
        if (first===talk) {
            assert.ok(!c.cast({},growth))
            assert.ok(c.cast({plantPoint:pos(5)},growth))
        } else assert.ok(c.cast(explicit?{plantMode:"hinder"}:{},talk))
        assert.deepEqual(c.costs(),[5,20,20,20,20,20,20])
        assert.deepEqual(c.costs(druid),[5,10,10,10,10,10,5])
        assert.deepEqual(c.costs({ignoredTerrain:["magical"]}),c.costs())
        detach(c,effect(c.actor,talk))
        assert.deepEqual(c.costs(druid),[5,5,5,5,5,5,5])
    }
})
