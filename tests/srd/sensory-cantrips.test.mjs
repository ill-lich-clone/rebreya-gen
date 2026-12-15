import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdActionScore,srdEvent} from "../../scripts/srd/effects.mjs"
import {frameLabel} from "../../scripts/combat/replay-labels.mjs"

const point=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const wall=(x,data={})=>({id:"wall",c:[x*100,0,x*100,1500],...data})
const flame=(id="flame",x=3,props={})=>({id,x:x*100+50,y:250,config:{bright:10,dim:25,animation:{type:"torch"},...props}})
const thaum="thaumaturgy"
function setup(key=thaum,{keys=[],...opts}={}) {
    const c=verticalScene([key,...keys],{x:9,globalLight:false,...opts})
    const {actor,state,sim,action,roundStats,roller}=c
    state.options.showDebugRun=true
    const cast=(args={},a=action)=>{Object.assign(a.srd,args)
        return sim.resolveTurnAction(state,actor,a,roller,roundStats)}
    const next=()=>{
        state.round++
        state.srdTurn++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=actor.bonusSpent=false
        actor.turnSpellCast={}
        srdEvent(c,"start")
    }
    const light=x=>state.world.illumination({position:point(x)})
    const events=type=>state.events?.filter(e=>e.type===type)??[]
    return {...c,cast,next,events,light}
}
test("a declared sound is heard from its own position once, without revealing a silent caster",()=>{
    for (const [key,x,feet] of [[thaum,7,60],["druidcraft",7,15],["prestidigitation",3,15]]) {
        const c=setup(key,{x:x+feet/5})
        const {target,actor,state}=c
        target.engaged=false
        target.conditions.push({id:"blinded"})
        const before=structuredClone(state.scene)
        assert.equal(srdActionScore(c),0)
        assert.ok(c.cast({soundPoint:point(x),vocal:false}))
        assert.ok(target.engaged,key)
        assert.ok(target.rally)
        assert.ok(!target.memory?.has(actor.id))
        assert.equal(actor.actionSlotsRemaining,0)
        const [event]=c.events("sound")
        assert.equal(event.feet,feet)
        assert.deepEqual(event.position,point(x))
        assert.match(frameLabel(event),/звук/i)
        c.next()
        assert.equal(c.events("sound").length,1)
        assert.ok(!actor.srdEffects?.some(e=>e.key===key))
        assert.deepEqual(state.scene,before)
    }
})
test("only listeners within reach and across a clear acoustic path can hear, the verbal component is separate",()=>{
    for(const mode of ["deaf","blocked","silence","distant","voice","audible"]) {
        const c=setup(thaum,{x:9,walls:mode==="blocked"?[wall(8,{sound:20})]:[]})
        const {target,state}=c
        target.engaged=false
        target.conditions.push({id:"blinded"})
        if(mode==="deaf") target.conditions.push({id:"deafened"})
        if(mode==="silence") state.world.setZones([{position:point(8),kind:"silence",radius:2}])
        assert.ok(c.cast({soundPoint:point(7),soundFeet:mode==="distant"||mode==="voice"?5:10,vocal:mode==="voice"}))
        assert.equal(target.engaged,["audible","voice"].includes(mode),mode)
    }
})
test("illegal sensory choices do not pay, reveal, make noise, or fall back to fire or a door",()=>{
    for(const key of [thaum,"druidcraft","prestidigitation"]) for(const args of [
        {soundPoint:point(15)}, {soundPoint:point(-1)}, {soundPoint:{...point(3),levelId:"loft"}},
        {soundPoint:point(3),soundFeet:0}, {soundPoint:point(3),soundFeet:key===thaum?61:16},
        {soundPoint:point(3),lightId:"flame"}, {soundPoint:point(3),doorId:"gate"},
        {soundPoint:point(3),ignite:false},{soundFeet:10},{soundPoint:point(6)}
    ]) {
        const c=setup(key,{lights:[flame()],walls:[wall(5,{id:"gate",door:1,ds:0,sight:20,move:20})]})
        c.actor.hidden=true
        assert.ok(!c.cast(args),key+JSON.stringify(args))
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.state.world.extinguished.size,0)
        assert.ok(!c.state.world.doors.get("gate"))
        assert.ok(c.actor.hidden)
        assert.equal(c.events("action").length,0)
    }
})

test("a quiet cantrip can trip a sound-triggered illusion even though the remote point is not the caster",()=>{
    const c=setup(thaum,{keys:["programmed-illusion"],x:15})
    const program=c.actor.actions.find(a=>a.srd?.key==="programmed-illusion")
    assert.ok(c.cast({imagePoint:point(6),imageTrigger:{type:"sound",range:5}},program))
    const entry=[...c.state.srdPrograms][0]
    assert.ok(entry.zone.dormant)
    c.next()
    assert.ok(c.cast({soundPoint:point(5),soundFeet:5}))
    assert.ok(!entry.zone.dormant)
})

import {sceneFrame} from "../../scripts/combat/controls.mjs"
import {fighter} from "./duel.mjs"
const adjust=(mode,id="flame")=>({flameMode:mode,lightId:id})
const effects=actor=>actor.srdEffects?.filter(e=>e.flame)??[]
test("Thaumaturgy changes brightness inside the source radius for ten rounds, with stable replay frames",()=>{
    for(const mode of ["bright","dim"]) {
        const c=setup(thaum,{x:7,lights:[flame()]})
        const scene=structuredClone(c.state.scene)
        assert.equal(c.light(3),"bright")
        assert.equal(c.light(7),"dim")
        assert.ok(c.cast(adjust(mode)))
        assert.equal(c.light(3),mode)
        assert.equal(c.light(7),mode)
        assert.equal(c.light(9),"dark")
        const [changed]=c.events("flame")
        assert.equal(changed.flames.flame,mode)
        assert.ok(Object.isFrozen(changed.flames))
        assert.equal(changed.tokens.find(t=>t.id===c.target.id).illumination,mode)
        assert.ok(sceneFrame(scene,changed).includes(mode==="dim"?"#cea157":"#fff5c0"))
        assert.equal(c.actor.actionSlotsRemaining,0)
        const [entry]=effects(c.actor)
        assert.equal(entry.remaining,10)
        for(let i=0;i<9;i++) c.next()
        assert.equal(c.light(3),mode)
        assert.equal(c.light(7),mode)
        c.next()
        assert.equal(c.light(3),"bright")
        assert.equal(c.light(7),"dim")
        assert.equal(effects(c.actor).length,0)
        assert.equal(changed.flames.flame,mode)
        assert.equal(c.events("flame").at(-1).flames,undefined)
        assert.deepEqual(c.state.scene,scene)
    }
})
test("an extinguished flame stays dark, a relit flame retains brightness until cancelled, and other lights still contribute",()=>{
    const c=setup(thaum,{lights:[flame(),flame("lamp",4,{bright:5,dim:5,animation:{type:"none"}})],keys:["druidcraft"]})
    const natural=c.actor.actions.find(a=>a.srd?.key==="druidcraft")
    assert.ok(c.cast(adjust("dim")))
    assert.equal(c.light(1),"dim")
    assert.equal(c.light(4),"bright")
    const [e]=effects(c.actor)
    c.next()
    assert.ok(c.cast({lightId:"flame",ignite:false},natural))
    assert.equal(c.light(1),"dark")
    c.next()
    c.actor.senses={darkvision:60}
    assert.ok(c.cast({ignite:true},natural))
    assert.equal(c.light(1),"dim")
    c.next()
    c.actor.srdSilenced=true
    assert.equal(srdActionScore({...c,action:e.follow}),0)
    assert.ok(c.cast({},e.follow))
    assert.equal(c.light(1),"bright")
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.ok(!c.actor.actions.includes(e.follow))
    c.next()
    assert.ok(!c.cast({},e.follow))
})
test("a token's flame keeps moving, can be dispelled at its position, and has no effect in a parallel snapshot",()=>{
    const c=setup(thaum,{x:5,keys:["dispel-magic"]})
    const {target,state,actor}=c
    target.light={bright:10,dim:25,flame:true,angle:360}
    state.world.setTokens(state.combatants)
    const dispel=actor.actions.find(a=>a.srd?.key==="dispel-magic")
    assert.ok(c.cast(adjust("dim",target.id)))
    assert.equal(c.light(5),"dim")
    target.position.x=12
    c.sim.moved(state,target,c.roller,c.roundStats,35)
    assert.equal(c.light(5),"dark")
    assert.equal(c.light(12),"dim")
    c.next()
    const [entry]=effects(actor)
    dispel.range=30
    assert.ok(!c.cast({effectId:entry.id},dispel))
    dispel.range=120
    assert.ok(c.cast({},dispel))
    assert.equal(c.light(12),"bright")
    assert.equal(effects(actor).length,0)
    assert.equal(target.light.bright,10)
})
test("three effects may coexist, duplicates and fourth choices are declined while the same caster can still use sound",()=>{
    const c=setup(thaum,{lights:[1,2,3,4].map(i=>flame(String(i),i+1))})
    for(let i=1;i<=3;i++){
        assert.ok(c.cast(adjust("dim",String(i))))
        c.next()
    }
    assert.equal(effects(c.actor).length,3)
    assert.ok(!c.cast(adjust("dim","2")))
    assert.ok(!c.cast(adjust("bright","4")))
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.ok(c.cast({lightId:undefined,flameMode:undefined,soundPoint:point(2)}))
    c.next()
    assert.ok(c.cast({...adjust("bright","2"),soundPoint:undefined}))
    assert.equal(effects(c.actor).length,3)
    assert.equal(c.light(1),"bright")
    c.next()
    assert.ok(c.cast({},effects(c.actor)[0].follow))
    c.next()
    assert.ok(c.cast(adjust("dim","4")))
    assert.equal(effects(c.actor).length,3)
})
test("the last caster's effect takes precedence, cancelling it restores a still-active earlier effect",()=>{
    const other=fighter("second","party",[thaum],{position:point(4,3)})
    const c=setup(thaum,{lights:[flame()],extra:[other]})
    assert.ok(c.cast(adjust("dim")))
    const use=a=>c.sim.resolveTurnAction(c.state,other,a,c.roller,c.roundStats)
    const second=other.actions.find(a=>a.srd?.key===thaum)
    Object.assign(second.srd,adjust("bright"))
    assert.ok(use(second))
    assert.equal(c.light(3),"bright")
    assert.equal(c.light(7),"bright")
    other.actionSlotsRemaining=1
    other.turnActionSpent=false
    assert.ok(use(effects(other)[0].follow))
    assert.equal(c.light(3),"dim")
    assert.equal(c.light(7),"dim")
    assert.equal(effects(c.actor).length,1)
})
test("explicit intensity neither opens a door nor lights a cold, unrelated, invisible or inaccessible lamp",()=>{
    for(const why of ["wall","range","none","negative","cold","no-radius","no-id","bad-mode","door","other-spell"]) {
        const c=setup(why==="other-spell"?"druidcraft":thaum,{
            walls:[wall(5,{door:1,move:20,sight:20,ds:0})],
            lights:[flame("flame",why==="wall"?6:why==="range"?12:3,{
                negative:why==="negative",animation:{type:why==="none"?"none":"torch"},
                bright:why==="no-radius"?0:10,dim:why==="no-radius"?0:25
            })]
        })
        if (why==="cold") c.state.world.setFlame("flame",false)
        const args=adjust(why==="bad-mode"?"off":"bright")
        if (why==="no-id") delete args.lightId
        if (why==="door") args.doorId="wall"
        assert.ok(!c.cast(args),why)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!c.state.world.doors.get("wall"))
        assert.equal(effects(c.actor).length,0)
    }
})

test("a shared scene has independent brightness maps, respects the light wall and keeps a dark source dominant",()=>{
    const opts={lights:[flame(),flame("shadow",6,{negative:true,priority:5,bright:5,dim:5,animation:{type:"none"}})],
        walls:[wall(7,{light:20})]}
    const first=setup(thaum,opts)
    const second=setup(thaum,opts)
    assert.ok(first.cast(adjust("bright")))
    assert.equal(first.light(6),"magicalDarkness")
    assert.equal(first.light(8),"dark")
    first.next()
    assert.ok(first.cast(adjust("dim")))
    assert.equal(first.light(3),"dim")
    assert.equal(second.light(3),"bright")
    assert.equal(first.light(6),"magicalDarkness")
    assert.equal(first.light(8),"dark")
    assert.equal(second.state.world.flameFrame,undefined)
})
test("an active brightness effect does not prevent a later ordinary door action, nor is it a spell on the caster",()=>{
    const c=setup(thaum,{x:15,lights:[flame()],walls:[wall(5,{door:1,ds:0,move:20,sight:20})],keys:["dispel-magic"]})
    assert.ok(c.cast(adjust("dim")))
    c.next()
    assert.ok(c.cast({flameMode:undefined,lightId:undefined,doorId:"wall",open:true}))
    assert.ok(c.state.world.doors.get("wall"))
    assert.equal(c.light(3),"dim")
    c.next()
    const dispel=c.actor.actions.find(a=>a.srd?.key==="dispel-magic")
    assert.ok(!c.cast({targetId:c.actor.id},dispel))
    assert.equal(effects(c.actor).length,1)
})

test("an ethereal source cannot be heard from the material plane",()=>{
    const c=setup(thaum,{x:8})
    c.actor.etherealPlane=true
    c.target.engaged=false
    c.target.conditions.push({id:"blinded"})
    assert.ok(c.cast({soundPoint:point(6),vocal:false}))
    assert.ok(!c.target.engaged)
})
test("a caster outside an antimagic field cannot change a flame within it",()=>{
    for (const key of [thaum,"druidcraft","prestidigitation"]) {
        const field=fighter("field","enemy",["antimagic-field"],{position:point(5)})
        const c=setup(key,{lights:[flame()],extra:[field]})
        const aura=field.actions.find(a=>a.srd?.key==="antimagic-field")
        assert.ok(c.sim.resolveTurnAction(c.state,field,aura,c.roller,c.roundStats))
        assert.ok(!c.cast(key===thaum?adjust("dim"):{lightId:"flame",ignite:false}),key)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.light(3),"bright")
    }
})
