import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdEvent,resolveSrdAction,srdActionScore} from "../../scripts/srd/effects.mjs"
import {detach} from "../../scripts/srd/core.mjs"
import {observe,changeDoor,takeTurnSight} from "../../scripts/combat/scene-combat.mjs"
import {fighter} from "./duel.mjs"
const pos=(x,y=2,elevation=0)=>({x,y,levelId:"base",elevation})
function setup(key,opts={}) {
    const c=verticalScene([key],{x:10,...opts})
    const {state,sim,actor,target,action,roller,roundStats}=c
    state.options.showDebugRun=true
    const images=()=>state.srdZones?.filter(e=>e.zone.kind==="illusion") ?? []
    const cast=(mods={},a=action)=>{
        Object.assign(a.srd,mods)
        return resolveSrdAction({...c,action:a})
    }
    const move=(t,p)=>{
        t.position=p
        sim.moved(state,t,roller,roundStats,5)
    }
    const start=(t=target,count=1)=>{
        t.actionSlotsRemaining=count
        t.turnActionSpent=false
        srdEvent({...c,actor:t},"start")
    }
    const touch=(t=target)=>srdEvent({...c,actor:t},"touchImage",{entry:images()[0]})
    return {...c,images,cast,move,start,touch,visible:()=>state.world.canSee(target,actor)}
}
test("Minor Illusion fills a five-foot cube only for viewers who have not seen through it",()=>{
    const {cast,actor,target,visible,images,state,move}=setup("minor-illusion")
    assert.ok(cast({imagePoint:pos(5)}))
    assert.ok(!visible())
    assert.ok(state.world.canSee(actor,target))
    assert.ok(state.world.lineOfEffect(target,actor))
    assert.ok(state.world.canPlace(target,pos(5),state.combatants))
    const [e]=images()
    assert.equal(e.zone.side,5)
    move(target,pos(5))
    assert.ok(e.zone.clearFor.includes(target.id))
    assert.ok(visible())
})
test("the actor studies only a visible obstruction and must spend an available action",()=>{
    for (const mode of ["off-path","normal","no-action","blind","truesight","failed"]) {
        const c=setup("silent-image")
        const {cast,target,images,start,roller}=c
        if (mode==="blind") target.conditions.push({id:"blinded"})
        if (mode==="truesight") target.senses.truesight=90
        roller.d20=()=>mode==="failed"?1:20
        assert.ok(cast({imagePoint:pos(5,mode==="off-path"?9:2)}))
        start(target,mode==="no-action"?0:1)
        const paid=mode==="normal" || mode==="failed"
        assert.equal(!!target.turnActionSpent,paid,mode)
        if (mode!=="truesight") assert.equal(images()[0].zone.clearFor.includes(target.id),mode==="normal",mode)
        if (mode==="normal" || mode==="truesight") assert.ok(c.visible(),mode)
    }
})
test("physical examination is local, recasting and dismissal of a minor illusion each end the prior image",()=>{
    const {target,actor,state,images,cast,move,touch,sim,roller,roundStats}=setup("minor-illusion")
    assert.ok(cast({imagePoint:pos(5)}))
    assert.ok(!touch())
    move(target,pos(6))
    assert.ok(touch())
    const first=images()[0]
    assert.equal(target.actionSlotsRemaining,1)
    state.srdTurn++
    assert.ok(cast({imagePoint:pos(7)}))
    assert.ok(first.removed)
    assert.equal(images().length,1)
    assert.ok(!cast({},first.follow))
    state.srdTurn++
    actor.actionSlotsRemaining=1
    const end=images()[0].follow
    assert.equal(srdActionScore({state,actor,sim,action:end}),0)
    assert.ok(sim.resolveTurnAction(state,actor,end,roller,roundStats))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(images().length,0)
})
test("moving Silent Image, at-will Misty Visions and Major Image costs one action and no additional slot",()=>{
    for(const key of ["silent-image","misty-visions","major-image"]) {
        const {actor,cast,images,state,sim,roller,roundStats,visible}=setup(key)
        assert.ok(cast({imagePoint:pos(5)}),key)
        assert.ok(!visible())
        const entry=images()[0], slots=structuredClone(actor.spellSlots)
        if (key==="misty-visions") assert.ok(Object.values(slots).every(s=>s.value===s.max))
        state.srdTurn++
        actor.actionSlotsRemaining=1
        entry.follow.srd.imagePoint=pos(6,10)
        assert.ok(sim.resolveTurnAction(state,actor,entry.follow,roller,roundStats))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.deepEqual(actor.spellSlots,slots)
        assert.ok(visible())
        assert.equal(images()[0],entry)
        sim.endConcentration(state,actor,{})
        assert.ok(!images().length && !actor.actions.includes(entry.follow))
    }
})
test("sixth-level Major Image persists until dispelled and leaves existing concentration intact",()=>{
    const {cast,actor,images,state,move}=setup("major-image")
    for(const n of [3,4,5]) actor.spellSlots[n].value=0
    const other={id:"prior",actionName:"other"}
    actor.concentration=other
    assert.ok(cast({imagePoint:pos(5)}))
    assert.equal(actor.concentration,other)
    const [entry]=images()
    assert.equal(entry.level,6)
    assert.equal(entry.remaining,Infinity)
    assert.ok(!entry.concentrationId)
    move(actor,pos(2,2,130))
    state.srdTurn++
    assert.ok(!cast({imagePoint:pos(3,2,120)},entry.follow))
})
test("image size, caster sight, point and barrier failures precede paying for the spell",()=>{
    for(const kind of ["oversize","blind","far","wall"]) {
        const {actor,cast}=setup("major-image",{walls:kind==="wall"?[{id:"w",c:[300,0,300,1500],sight:20,move:20}]:[]})
        if (kind==="blind") actor.conditions.push({id:"blinded"})
        assert.ok(!cast({imagePoint:pos(4,2,kind==="far"?130:0),imageSize:kind==="oversize"?21:20}),kind)
        assert.equal(actor.spellSlots[3].value,2)
        assert.equal(actor.concentration,null)
    }
})
test("an audible illusion alerts a listener from its point while an intervening sound wall stops it",()=>{
    for(const blocked of [false,true]) {
        const walls=blocked?[{id:"w",c:[700,0,700,1500],sound:20,sight:20,move:20}]:[]
        const {cast,visible,target,images}=setup("minor-illusion",{walls})
        target.engaged=false
        target.conditions.push({id:"blinded"})
        assert.ok(cast({imagePoint:pos(5),imageMode:"sound",soundFeet:30}))
        assert.equal(target.engaged,!blocked)
        assert.equal(images()[0].zone.soundOnly,true)
        target.conditions=[]
        assert.equal(visible(),!blocked)
    }
})
test("Programmed Illusion waits for a matching visual trigger, plays, goes dormant for ten minutes and rearms",()=>{
    const c=setup("programmed-illusion",{x:18})
    const {actor,target,images,move,start,cast}=c
    assert.ok(cast({imagePoint:pos(5),imageTrigger:{type:"sight",targetId:target.id,range:20},imageRounds:2}))
    const [entry]=images()
    assert.ok(entry.zone.dormant)
    move(target,pos(10))
    assert.ok(entry.zone.dormant)
    move(target,pos(9))
    assert.ok(!entry.zone.dormant)
    start(actor)
    assert.ok(!entry.zone.dormant)
    start(actor)
    assert.ok(entry.zone.dormant)
    for(let i=0;i<99;i++) start(actor)
    assert.ok(entry.zone.dormant)
    start(actor)
    assert.ok(!entry.zone.dormant)
    detach(c,entry)
    assert.equal(c.state.srdPrograms?.size,0)
})
test("an audible trigger ignores a silent visitor and activates only within hearing of its location",()=>{
    const {actor,target,state,sim,cast,images}=setup("programmed-illusion")
    assert.ok(cast({imagePoint:pos(5),imageTrigger:{type:"sound",team:target.team},soundFeet:30}))
    assert.ok(images()[0].zone.dormant)
    target.srdSilenced=true
    observe(sim,state,target,30)
    assert.ok(images()[0].zone.dormant)
    target.srdSilenced=false
    observe(sim,state,target,30)
    assert.ok(!images()[0].zone.dormant)
    assert.ok(actor.id!==target.id)
})

test("a sound can continue from the same point and a caster may also trigger a prepared script",()=>{
    const c=setup("minor-illusion")
    const {actor,state,target,cast,start}=c
    target.conditions.push({id:"blinded"})
    assert.ok(cast({imagePoint:pos(5),imageMode:"sound",soundFeet:30}))
    target.engaged=false
    start(actor)
    assert.ok(target.engaged)
    assert.ok(state.events.some(e=>e.type==="join"))
    const p=setup("programmed-illusion")
    assert.ok(p.cast({imagePoint:pos(4),imageTrigger:{type:"sound",targetId:p.actor.id}}))
    observe(p.sim,p.state,p.actor,40)
    assert.ok(!p.images()[0].zone.dormant)
})

test("an ally can study a friendly illusion hiding its last contact, without new information or free sight",()=>{
    for (const mode of ["success","failed","no-action","truesight","unknown","moved","door","other","off-path","sound"]) {
        const ally=fighter("ally","party",[],{position:pos(2),engaged:true})
        const extra=[ally]
        if(mode==="other") extra.push(fighter("guard","enemy",[],{position:pos(2,4),engaged:true,start:true}))
        const walls=mode==="door"?[{id:"shutter",c:[300,0,300,1500],door:1,ds:1,move:1,sight:1}]:[]
        const {target,sim,state,cast,images,start,roller}=setup("minor-illusion",{extra,walls})
        if (mode==="truesight") ally.senses.truesight=60
        takeTurnSight(sim,state,ally)
        assert.ok(ally.memory.has(target.id))
        if (mode==="unknown") ally.memory.clear()
        assert.ok(cast({imagePoint:pos(5,mode==="off-path"?5:2),imageMode:mode==="sound"?"sound":"object"}))
        if (mode==="door") assert.ok(changeDoor(sim,state,ally,"shutter",false))
        if (mode==="moved") {
            target.position=pos(11,7)
            target.hidden=true
        }
        const zone=images()[0].zone
        assert.ok(!zone.clearFor.includes(ally.id))
        roller.d20=()=>mode==="failed"?1:20
        start(ally,mode==="no-action"?0:1)
        const check=["success","failed","moved"].includes(mode)
        assert.equal(!!ally.turnActionSpent,check,mode)
        assert.equal(zone.clearFor.includes(ally.id),check && mode!=="failed",mode)
        if (mode==="moved") {
            assert.equal(ally.memory.get(target.id).position.x,10)
            assert.equal(state.world.canSee(ally,target),false)
        }
        if (mode==="success") assert.equal(state.world.canSee(ally,target),true)
    }
})

test("starting in the projected object is physical contact for the occupant only",()=>{
    for (const sound of [false,true]) {
        const ally=fighter("ally","party",[],{position:pos(5,3),engaged:true})
        const {target,cast,images,start,roller}=setup("minor-illusion",{x:5,extra:[ally]})
        assert.ok(cast({imagePoint:pos(5),imageMode:sound?"sound":"object"}))
        roller.d20=()=>1
        start(target)
        const zone=images()[0].zone
        assert.equal(zone.clearFor.includes(target.id),!sound)
        assert.ok(!zone.clearFor.includes(ally.id))
        if (!sound) assert.ok(!target.turnActionSpent && target.actionSlotsRemaining===1)
    }
})

test("a wall prevents touching a nearby minor illusion through it",()=>{
    const wall={id:"b",c:[600,0,600,1500],sight:0,move:1}
    const {cast,touch}=setup("minor-illusion",{x:6,walls:[wall]})
    assert.ok(cast({imagePoint:pos(5)}))
    assert.equal(touch(),false)
})
