import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {resolveSrdAction,srdEvent,srdActionScore} from "../../scripts/srd/effects.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"

function setup(key,meta="heightened",props={}) {
    const other=fighter("other","enemy",[],{position:{x:8,y:3,levelId:"base",elevation:0}})
    const ally=fighter("ally","party",[],{position:{x:8,y:4,levelId:"base",elevation:0}})
    const c=verticalScene([key,"font-of-magic",meta+"-spell"],{extra:[other,ally],x:8})
    const {actor,state,target,roller}=c
    const action=actor.actions.find(a=>a.srd?.key===key && a.srd.metamagic===meta+"-spell")
    if (action) Object.assign(action.srd,props)
    const input={...c,action}
    const cast=()=>resolveSrdAction(input)
    const score=()=>srdActionScore(input)
    const phase=(actor,name="start")=>srdEvent({...c,actor},name)
    const rolls=[]
    roller.d20=mode=>{rolls.push(!!mode?.disadvantage);return 5}
    return {...input,other,ally,cast,score,phase,rolls}
}

test("Heightened targets one chosen occupant of the web even when a different foe was aimed at",()=>{
    const {other,target,cast,rolls,actor,phase}=setup("web","heightened",{savingTargetId:"other"})
    assert.ok(cast())
    phase(target)
    phase(other)
    assert.deepEqual(rolls,[false,true])
    assert.equal(actor.pools["uses:font-of-magic"],8)
    assert.ok(has(other,"restrained"))
})

test("Heightened is carried into a recurring gust and spent exactly once on the first save",()=>{
    const {action,cast,phase,other,actor,target,rolls}=setup("gust-of-wind")
    assert.ok(action)
    assert.ok(cast())
    assert.equal(rolls.length,0)
    phase(target)
    phase(other)
    assert.deepEqual(rolls.slice(0,2),[true,false])
    assert.equal(actor.pools["uses:font-of-magic"],8)
})

test("a delayed action to escape the dance consumes the first-save penalty without a second payment",()=>{
    const {action,target,cast,actor,rolls,phase}=setup("irresistible-dance")
    assert.ok(action)
    assert.ok(!cast(),"out of range")
    target.position.x=7
    assert.ok(cast())
    assert.ok(effect(target,"irresistible-dance"))
    assert.equal(rolls.length,0)
    target.actionSlotsRemaining=1
    phase(target,"escape")
    target.actionSlotsRemaining=1
    phase(target,"escape")
    assert.deepEqual(rolls,[true,false])
    assert.equal(actor.pools["uses:font-of-magic"],8)
})

test("Earthquake saves are protected only on the turn of casting and the cost does not recur",()=>{
    const {action,actor,cast,score,state,ally,target,phase}=setup("earthquake","careful",{protectIds:["ally"]})
    assert.ok(action)
    assert.ok(score()>0)
    assert.ok(cast())
    assert.equal(actor.pools["uses:font-of-magic"],10)
    assert.ok(!has(ally,"prone"))
    assert.ok(has(target,"prone"))
    phase(actor,"end")
    assert.ok(!has(ally,"prone"))
    phase(actor,"start")
    phase(actor,"end")
    assert.ok(has(ally,"prone"))
    assert.equal(actor.pools["uses:font-of-magic"],10)
})

test("Reverse Gravity prices only creatures that can actually grab something",()=>{
    const {actor,action,ally,target,cast,score}=setup("reverse-gravity","careful")
    assert.ok(action)
    assert.equal(score(),0)
    target.handhold=true
    ally.handhold=true
    assert.ok(score()>0)
    assert.ok(cast())
    assert.equal(ally.position.elevation,0)
    assert.ok(target.position.elevation>0)
    assert.equal(actor.pools["uses:font-of-magic"],10)
})

test("choosing a nonparticipant cannot silently retarget Heightened or charge points",()=>{
    const {other,actor,cast,score}=setup("web","heightened",{savingTargetId:"other"})
    other.position.y=13
    assert.equal(score(),0)
    assert.ok(!cast())
    assert.equal(actor.pools["uses:font-of-magic"],11)
    assert.equal(actor.spellSlots[2].value,2)
})

test("lack of handholds makes Reverse Gravity more useful but never buys a penalty on an absent save",()=>{
    const {state,actor,score,ally,sim,roller,roundStats}=setup("reverse-gravity")
    ally.position.x=21
    actor.position.x=21
    actor.position.y=10
    const action=actor.actions.find(a=>a.srd?.key==="reverse-gravity" && !a.srd.metamagic)
    assert.ok(srdActionScore({state,actor,action,sim,roller,roundStats})>0)
    assert.equal(score(),0)
})

test("Sculpt Spells protects a visible ally in the blade wall from a delayed save, not a late arrival",()=>{
    const late=fighter("late","party",[],{position:{x:3,y:6,levelId:"base"}})
    const ally=fighter("ally","party",[],{position:{x:8,y:4,levelId:"base"}})
    const c=verticalScene(["blade-barrier","sculpt-spells"],{extra:[ally,late],x:8})
    c.action.srd.school="evo"
    c.action.srd.wallPath=[[8,0],[8,10]]
    assert.ok(resolveSrdAction(c))
    late.position.x=8
    for (const actor of [ally,late]) srdEvent({...c,actor},"start")
    assert.equal(ally.currentHP,120)
    assert.equal(late.currentHP,102)
})

test("a cage retains the chosen penalty until the first attempt to escape via teleportation",()=>{
    const {state,target,action,cast,rolls,sim,roller,roundStats}=setup("forcecage")
    assert.ok(action)
    assert.ok(cast())
    const point={...target.position,x:16}
    const out=()=>srdEvent({actor:target,state,sim,roller,roundStats},"teleport",{position:point})
    assert.equal(out(),false)
    assert.equal(out(),false)
    assert.deepEqual(rolls,[true,false])
})

test("enclosure by a stone wall protects the chosen ally independently of the bodies struck by panels",()=>{
    const ally=fighter("ally","party",[],{position:{x:9,y:3,levelId:"base"}})
    const c=verticalScene(["wall-of-stone","font-of-magic","careful-spell"],{x:9,extra:[ally],
        flags:{"rebreya-gen":{material:"stone"}}})
    c.action=c.actor.actions.find(a=>a.srd?.metamagic==="careful-spell")
    assert.ok(c.action)
    c.action.srd.wallPath=[[8,1],[10,1],[10,5],[8,5],[8,1]]
    c.action.srd.protectIds=["ally"]
    c.roller.d20=()=>1
    assert.ok(resolveSrdAction(c))
    assert.equal(ally.reactionAvailable,false)
    assert.ok(ally.position.x<8 || ally.position.x>10 || ally.position.y<1 || ally.position.y>5)
    assert.equal(c.target.reactionAvailable,true)
    assert.equal(c.actor.pools["uses:font-of-magic"],10)
})
