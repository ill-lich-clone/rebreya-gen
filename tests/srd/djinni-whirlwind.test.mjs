import test from "node:test"
import assert from "node:assert/strict"
import {power,dice} from "./monster-powers-fixture.mjs"
import {fighter} from "./duel.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"
import {has,effect,detach} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"

const key="djinni-whirlwind"
const at=(x,y=2,elevation=0)=>({x,y,elevation,levelId:"base"})
function setup(opts={}) {
    const c=power("djinni",key,{x:9,...opts})
    const {actor,target,sim,state,action,roundStats}=c
    target.saveBonuses.str=-100
    const cast=(x=6,y=2)=>{
        if (!action) return false
        action.srd.whirlwindPoint=at(x,y)
        return c.use()
    }
    const walk=(x,y=2,z=0)=>{
        target.position=at(x,y,z)
        sim.moved(state,target,dice(.4),roundStats,5)
    }
    const move=(x,y=2,z=0)=>{
        const a=actor.actions.find(a=>a.srd?.key===key && a.srd.follow)
        if (!a) return false
        a.srd.whirlwindPoint=at(x,y,z)
        return sim.resolveTurnAction(state,actor,a,dice(.6),roundStats)
    }
    return {...c,cast,walk,move}
}

test("an actual entry into a djinni's cylinder requires Strength, failed save restrains until escape",()=>{
    const c=setup()
    const {actor,state,target}=c
    assert.ok(c.available() && c.cast())
    assert.ok(actor.concentration && effect(actor,key))
    assert.equal(c.action.saveDC,18)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(state.srdZones.find(e=>e.key===key).zone.height,30)
    c.walk(6,2,35)
    assert.ok(!has(target,"restrained"))
    c.walk(7)
    assert.ok(has(target,"restrained"))
    target.abilityMods.str=-50
    const escape=()=>srdEvent({...c,actor:target,roller:dice(.4)},"escape")
    assert.ok(escape())
    assert.ok(has(target,"restrained"))
    target.abilityMods.str=40
    assert.ok(escape())
    assert.ok(!has(target,"restrained"))
    assert.ok(!c.state.world.insideTerrain(effect(actor,key).zone,target))
    assert.equal(target.actionUses.Escape,2)
    target.saveBonuses.str=40
    c.walk(6)
    assert.ok(!has(target,"restrained"))
})

test("creating or moving the area over a creature is not that creature entering it",()=>{
    const c=setup()
    const {actor,target,state}=c
    assert.ok(c.cast(9))
    assert.ok(!has(target,"restrained"))
    c.walk(8)
    assert.ok(!has(target,"restrained"))
    c.walk(7)
    c.walk(8)
    assert.ok(has(target,"restrained"))
    c.next()
    assert.ok(c.move(13))
    assert.deepEqual(target.position,at(12))
    assert.ok(has(target,"restrained"))
    assert.equal(actor.actionSlotsRemaining,0)
    const root=effect(actor,key)
    assert.equal(root.zone.position.x,13)
    assert.equal(root.concentrationId,actor.concentration.id)
    c.next()
    assert.ok(!c.move(-1))
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(target.position.x,12)
    c.sim.endConcentration(state,actor)
    assert.ok(!has(target,"restrained"))
    assert.ok(!actor.actions.some(a=>a.srd?.follow && a.srd.key===key))
    const b=setup()
    assert.ok(b.cast(5))
    b.next()
    assert.ok(b.move(9))
    assert.ok(!has(b.target,"restrained"))
    b.walk(8)
    assert.ok(!has(b.target,"restrained"))
})

test("a closed door ends the whirlwind, and an opaque wall cannot be a destination",()=>{
    const wall={id:"gate",c:[350,0,350,1500],move:1,light:1,sight:1,sound:1}
    assert.ok(!setup({walls:[wall]}).cast())
    const c=setup({walls:[{...wall,door:1,ds:1}]})
    const {sim,state,actor,target}=c
    assert.ok(c.cast())
    c.walk(6)
    assert.ok(has(target,"restrained"))
    c.next()
    assert.ok(c.move(6,2,30))
    assert.ok(changeDoor(sim,state,actor,"gate",false,15))
    assert.equal(target.position.elevation,0)
    assert.ok(has(target,"prone") && target.currentHP<target.maxHP)
    assert.ok(!has(target,"restrained") && !actor.concentration)
    assert.ok(!effect(actor,key))
})

test("a friend can pull a victim free, and concentration ends immediately when the owner is blinded",()=>{
    const friend=fighter("aid","enemy")
    friend.position=at(8)
    friend.abilityMods.str=40
    const c=setup({extra:[friend]})
    const {actor,sim,target,state,roundStats}=c
    assert.ok(c.cast())
    c.walk(7)
    assert.ok(has(target,"restrained"))
    sim.runTurn(state,friend,dice(.8),roundStats)
    assert.ok(!has(target,"restrained"))
    assert.equal(friend.actionUses.Escape,1)
    assert.equal(friend.actionSlotsRemaining,0)
    c.walk(6)
    assert.ok(has(target,"restrained"))
    c.next()
    assert.ok(c.move(6,2,30))
    sim.applyCondition(state,target,actor,{id:"a",name:"blind",conditionPayload:{id:"blinded",supported:true}})
    assert.equal(target.position.elevation,0)
    assert.ok(has(target,"prone") && target.currentHP<target.maxHP)
    assert.ok(!actor.concentration && !has(target,"restrained"))
})

test("the AI can set an intercepting whirlwind at range and uses attacks in melee",()=>{
    const far=setup({x:20})
    assert.ok(far.action && far.score()>0)
    assert.ok(far.use())
    assert.ok(effect(far.actor,key).zone.position.x<far.target.position.x)
    const close=setup({x:3})
    assert.equal(close.score(),0)
    const twin=setup()
    assert.ok(twin.cast())
    assert.ok(twin.actor.concentration)
    detach(far,effect(far.actor,key))
    assert.ok(!far.actor.concentration && twin.actor.concentration)
})

test("lifting a captive and losing concentration drops it to its own starting floor",()=>{
    const c=setup()
    assert.ok(c.cast())
    c.walk(6,2,5)
    const hp=c.target.currentHP
    c.next()
    assert.ok(c.move(6,2,30))
    assert.equal(c.target.position.elevation,35)
    c.sim.endConcentration(c.state,c.actor)
    assert.equal(c.target.position.elevation,5)
    const damage=hp-c.target.currentHP
    assert.ok(damage>=3 && damage<=18 && has(c.target,"prone"))
})

test("escape while held above ground also triggers falling, while a hoverer stays up",()=>{
    for (const hovering of [false,true]) {
        const c=setup()
        assert.ok(c.cast())
        c.walk(6)
        c.next()
        assert.ok(c.move(6,2,20))
        if (hovering) Object.assign(c.target,{flying:true,movement:{fly:30}})
        c.target.abilityMods.str=30
        assert.ok(srdEvent({...c,actor:c.target,roller:dice(.5)},"escape"))
        assert.ok(!has(c.target,"restrained"))
        assert.equal(c.target.position.elevation,hovering ? 20 : 0)
        assert.equal(has(c.target,"prone"),!hovering)
    }
})

test("an unrelated restraint neither blocks the save nor removes the whirlwind link",()=>{
    const c=setup()
    assert.ok(c.cast())
    const other={id:"restrained",sourceCombatantId:"friend",sourceActionId:"net"}
    c.target.conditions.push(other)
    c.walk(6)
    assert.equal(c.target.conditions.filter(e=>e.id==="restrained").length,2)
    c.target.conditions=c.target.conditions.filter(e=>e!==other)
    assert.ok(has(c.target,"restrained"))
    c.sim.endConcentration(c.state,c.actor)
    assert.ok(!has(c.target,"restrained"))
})

test("the AI brings a distant captive to an ally once without manual coordinates",()=>{
    const ally=fighter("ally","party")
    ally.position=at(6)
    ally.engaged=true
    const c=setup({extra:[ally],x:19})
    assert.ok(c.cast(16))
    c.walk(16)
    const follow=c.actor.actions.find(a=>a.srd?.follow && a.srd.key===key)
    assert.ok(follow && !follow.srd.whirlwindPoint)
    c.next()
    const {sim,state,actor,roundStats,target}=c
    actor.conditions.push({id:"grappled"}) // movement blocked, normal action list
    sim.runTurn(state,actor,dice(.4),roundStats)
    assert.ok(has(target,"restrained"))
    assert.equal(sim.distance(state,target,ally),5)
    assert.equal(actor.actionUses[follow.name],1)
    c.next()
    assert.ok(!sim.resolveTurnAction(state,actor,follow,dice(.5),roundStats))
})
