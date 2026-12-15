import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"

function sphere({before,cast=true,...opts}={}) {
    const c=verticalScene(["resilient-sphere"],{x:5,...opts})
    const {actor,state,sim,action,roller,roundStats,target}=c
    before?.(c)
    const use=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    if (cast) assert.ok(use())
    const event=(kind,details={},t=target)=>srdEvent({...c,actor:t},kind,details)
    return {...c,use,event,link:effect(target,"resilient-sphere")}
}

test("a sphere cannot target a huge creature, but a willing ally does not waste a Dexterity save",()=>{
    const big=sphere({cast:false})
    big.target.size={width:3,height:3}
    assert.equal(srdTargets(big).length,0)
    assert.equal(big.use(),false)
    assert.equal(big.actor.spellSlots[4].value,2)
    const ally=fighter("pal","party",[],{position:{x:2,y:2,elevation:0,levelId:"base"}})
    ally.saveBonuses.dex=50
    sphere({extra:[ally],before({action}){action.srd.targetId=ally.id}})
    assert.ok(effect(ally,"resilient-sphere"))
})

test("sphere blocks projected damage both ways and normal walking, its occupant can roll up to half speed for an action",()=>{
    const {target,actor,sim,state,roller,roundStats,link,event}=sphere()
    const hit=(a,b)=>sim.applyDamage(state,a,b,{name:"burst",tags:["spell"],damageType:"fire"},12,roundStats,{roller})
    hit(actor,target)
    hit(target,actor)
    assert.equal(target.currentHP,120)
    assert.equal(actor.currentHP,120)
    const position={...target.position,x:12}
    assert.ok(!travelStep(sim,state,target,{...position,x:6,cost:5},roller,roundStats,()=>30))
    assert.ok(event("rollSphere",{position}))
    assert.equal(target.position.x,8)
    assert.equal(link.zone.position.x,8)
    assert.equal(target.actionSlotsRemaining,0)
    assert.equal(event("rollSphere",{position}),false)
    assert.equal(target.position.x,8)
    sim.endConcentration(state,actor)
    assert.ok(!effect(target,"resilient-sphere"))
    hit(actor,target)
    assert.equal(target.currentHP,108)
})

test("AI trapped in a sphere rolls away from danger instead of trying a normal attack",()=>{
    const {state,sim,target,actor,roller,roundStats}=sphere()
    const start=sim.distance(state,actor,target)
    assert.ok(sim.runTurn(state,target,roller,roundStats))
    const end=sim.distance(state,actor,target)
    assert.ok(end>start && end<=start+15)
    assert.equal(target.actionSlotsRemaining,0)
    assert.equal(actor.currentHP,120)
})

test("an adjacent helper can pick the globe up and move it with them, with no move on a blocked route",()=>{
    for(const blocked of [true,false]) {
        const ally=fighter("ally","enemy",[],{position:{x:6,y:2,elevation:0,levelId:"base"}})
        const walls=blocked?[{id:"w",c:[600,0,600,1500],move:20,sight:20}]:[]
        const {state,sim,actor,roller,roundStats,target,event,link}=sphere({extra:[ally],walls})
        assert.equal(event("carrySphere",{target},ally),!blocked)
        assert.ok(travelStep(sim,state,ally,{...ally.position,x:7,cost:5},roller,roundStats,()=>30))
        assert.equal(target.position.x,blocked?5:6)
        assert.equal(link.zone.position.x,target.position.x)
        sim.endConcentration(state,actor)
        assert.ok(!ally.srdCarryingSphere)
    }
})

test("a visible globe can be dispelled or disintegrated without touching the occupant",()=>{
    for(const key of ["dispel-magic","disintegrate"]) {
        const ally=fighter("ally","enemy",[key],{position:{x:8,y:2,elevation:0,levelId:"base"}})
        const {state,actor,target,link,sim,roller,roundStats}=sphere({extra:[ally]})
        const action=ally.actions.find(a=>a.srd.key===key)
        action.srd.effectId=link.id
        ally.spellSlots[3].value=0
        assert.ok(sim.resolveTurnAction(state,ally,action,roller,roundStats))
        assert.equal(target.currentHP,120)
        assert.ok(link.removed)
        assert.ok(!actor.concentration)
    }
})

test("the globe can enclose a loose object and uses the same expiry and private copy",()=>{
    const tiles=[{id:"vase",x:300,y:200,width:100,height:100,flags:{"rebreya-gen":{object:{weight:7}}}}]
    const {state,actor,sim}=sphere({tiles,before({action}){action.srd.objectId="tile:vase"}})
    const vase=state.srdObjects[0]
    assert.ok(effect(vase,"resilient-sphere"))
    assert.ok(!state.scene.objects[0].srdEffects)
    sim.endConcentration(state,actor)
    assert.ok(!effect(vase,"resilient-sphere"))
})
