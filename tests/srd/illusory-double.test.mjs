import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {srdEvent,resolveSrdAction,srdActionScore} from "../../scripts/srd/effects.mjs"
import {has,canSee,canHear} from "../../scripts/srd/core.mjs"

const at=(x,y=2)=>({x,y,elevation:0,levelId:"base"})
const wall={id:"partition",c:[500,0,500,1500],move:20,sight:20,light:20,sound:20}
function setup(key="mislead",opts={}) {
    const c=verticalScene([key,"magic-missile"],{x:9,...opts})
    const {actor,target,sim,action,state,roller,roundStats}=c
    state.options.showDebugRun=true
    const use=(a=action,data={})=>{
        Object.assign(a.srd,data)
        return sim.resolveTurnAction(state,actor,a,roller,roundStats)
    }
    const turn=()=>{
        state.srdTurn++
        actor.actionSlotsRemaining=1
        actor.turnActionSpent=false
        actor.bonusSpent=false
    }
    const double=()=>state.srdZones?.find(e=>e.key===key)
    const strike=()=>srdEvent(c,"attackMode",{target,action:attack(),mode:{advantage:false,disadvantage:false}})
    return {...c,turn,use,double,strike}
}
test("Mislead spawns at the body and loses only invisibility on attack or casting another spell",()=>{
    for(const hit of [false,true]) {
        const c=setup()
        const {actor,use,turn,state,double,strike}=c
        assert.ok(use())
        const link=double()
        assert.ok(link)
        assert.deepEqual(link.zone.position,actor.position)
        assert.ok(has(actor,"invisible"))
        assert.ok(actor.concentration)
        turn()
        if (hit) strike()
        else assert.ok(use(actor.actions.find(a=>a.srd?.key==="magic-missile")))
        assert.ok(!has(actor,"invisible"))
        assert.equal(double(),link)
        assert.equal(actor.concentration.id,link.concentrationId)
        assert.ok(state.combatants.length===2)
    }
})
test("both doubles move at most twice the caster speed as an action and switch senses for a bonus action",()=>{
    for(const key of ["mislead","project-image"]) {
        const c=setup(key,{walls:[wall]})
        const {actor,target,action,use,sim,state,turn,double}=c
        const memory=structuredClone(actor.position)
        if(key==="project-image") actor.memory=new Map([[target.id,{id:target.id,position:at(9)}]])
        assert.ok(use(action,key==="project-image"?{imagePoint:at(9)}:{}))
        const e=double(), move=e.follow,toggle=e.senses
        assert.equal(move.actionSlot,"action")
        assert.equal(toggle.actionSlot,"bonus")
        turn()
        const slots=structuredClone(actor.spellSlots)
        assert.ok(!use(move,{imagePoint:at(key==="mislead"?17:22)}))
        assert.equal(actor.actionSlotsRemaining,1)
        assert.ok(use(move,{imagePoint:at(8)}))
        assert.equal(actor.actionSlotsRemaining,0)
        assert.deepEqual(actor.position,memory)
        assert.ok(!canSee(c,actor,target))
        assert.ok(!canHear(c,actor,target,15))
        assert.ok(srdActionScore({...c,action:toggle})>0)
        assert.ok(use(toggle))
        assert.ok(actor.bonusSpent)
        assert.ok(canSee(c,actor,target))
        assert.ok(canHear(c,actor,target,15))
        assert.ok(!state.world.canHear(actor,{position:at(2)},30))
        assert.ok(!sim.canTarget(state,actor,target,attack()))
        assert.ok(!sim.canTarget(state,actor,target,actor.actions.find(a=>a.srd?.key==="magic-missile")))
        assert.deepEqual(actor.spellSlots,slots)
        turn()
        assert.ok(use(toggle))
        assert.ok(!canSee(c,actor,target))
        turn()
        assert.ok(use(toggle))
        sim.endConcentration(state,actor,{})
        assert.ok(!canSee(c,actor,target))
        assert.ok(!actor.actions.includes(move) && !actor.actions.includes(toggle))
        assert.ok(!resolveSrdAction({...c,action:toggle}))
    }
})
test("Project Image requires a seen destination, survives a successful investigation but ends on damage",()=>{
    const bad=setup("project-image",{walls:[wall]})
    assert.ok(!bad.use(bad.action,{imagePoint:at(7)}))
    assert.equal(bad.actor.spellSlots[7].value,2)
    const c=setup("project-image")
    const {use,target,action,double,roller,state}=c
    assert.ok(use(action,{imagePoint:at(8)}))
    const e=double()
    roller.d20=()=>20
    target.actionSlotsRemaining=1
    assert.ok(srdEvent({...c,actor:target},"investigateImage",{entry:e}))
    assert.ok(e.zone.clearFor.includes(target.id))
    assert.equal(target.actionSlotsRemaining,0)
    assert.ok(double())
    assert.ok(!srdEvent(c,"damageImage",{entry:e,amount:0}))
    assert.ok(srdEvent(c,"damageImage",{entry:e,amount:1}))
    assert.ok(!double())
    assert.ok(!c.actor.concentration)
    assert.equal(state.combatants.length,2)
})
test("a damaging burst can end Project Image without targeting the projection as a living creature",()=>{
    const c=setup("project-image",{enemy:["shatter"],x:5})
    const {actor,target,action,use,double}=c
    assert.ok(use(action,{imagePoint:at(1,3)}))
    const link=double()
    actor.srd.features["war-caster"]=true
    c.roller.d20=()=>20
    assert.ok(resolveSrdAction({...c,actor:target,action:target.actions.find(a=>a.srd?.key==="shatter")}))
    assert.ok(link.removed)
    assert.ok(!actor.concentration)
})
