import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {attach} from "../../scripts/srd/core.mjs"
import {srdActionScore,srdTargets} from "../../scripts/srd/targets.mjs"

function setup({walls=[],x=18,tiles=[]}={}) {
    const c=verticalScene(["dispel-magic"],{x,enemy:["fog-cloud","levitate","wall-of-force","forcecage","hold-person"],walls,tiles})
    const {target,actor,state,action,sim,roller,roundStats}=c
    const magic=(key,owner=target)=>owner.actions.find(a=>a.srd?.key===key)
    const link=(key,to,props={},level=magic(key)?.spellLevel)=>{
        const m=magic(key)
        return attach({...c,actor:target,action:m,slot:level},to,{key,...props})
    }
    const field=(key,x=8,level,extra={})=>link(key,target,{zone:{kind:key==="fog-cloud"?"fog":"barrier",
        radius:key==="fog-cloud"?20:5,position:{...target.position,x},...extra}},level)
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    return {...c,cast,magic,link,field}
}

test("an independent visible field can be dispelled outside reach of its caster without removing their other magic",()=>{
    const c=setup()
    const {state,target,actor,action,cast,field,link}=c
    const cloud=field("fog-cloud",14)
    const separate=link("levitate",target)
    action.range=50
    assert.ok(srdActionScore(c)>0)
    assert.ok(cast())
    assert.ok(cloud.removed)
    assert.ok(!separate.removed)
    assert.equal(actor.spellSlots[3].value,1)
    assert.equal(state.srdZones.length,0)
})

test("dispelling a creature never strips fields merely stored on their caster",()=>{
    const c=setup()
    const {action,actor,cast,target,field,link}=c
    const mist=field("fog-cloud",3)
    const ward=link("levitate",target)
    action.srd.targetId=target.id
    actor.senses.blindsight=120
    assert.ok(cast())
    assert.ok(!mist.removed)
    assert.ok(ward.removed)
})

test("immune force barriers, hidden effects beyond a room and stale effect ids do not consume a slot",()=>{
    for(const key of ["wall-of-force","forcecage","wall","stale"]) {
        const wall={id:"w",c:[500,0,500,1500],move:20,sight:20}
        const c=setup({walls:key==="wall"?[wall]:[]})
        const {actor,cast,field,action}=c
        const e=field(["wall","stale"].includes(key)?"fog-cloud":key,11)
        action.srd.effectId=key==="stale" ? "absent" : e.id
        assert.equal(srdTargets(c).length,0,key)
        assert.equal(cast(),false)
        assert.ok(!e.removed)
        assert.equal(actor.spellSlots[3].value,2)
    }
})

test("one spell check addresses a chosen effect by id without clearing the rest of the target",()=>{
    for(const succeeds of [false,true]) {
        const c=setup()
        const {target,action,link,cast}=c
        const chosen=link("levitate",target,{},5)
        const other=link("hold-person",target)
        action.srd.effectId=chosen.id
        let calls=0
        c.roller.d20=()=>{calls++;return succeeds?18:1}
        assert.ok(cast())
        assert.equal(calls,1)
        assert.equal(!!chosen.removed,succeeds)
        assert.ok(!other.removed)
    }
})

test("dispel targets a raised object, lowers that instance and keeps scene data intact",()=>{
    const tile={id:"chest",x:800,y:200,width:100,height:100,
        flags:{"rebreya-gen":{object:{weight:40,team:"party"}}}}
    const c=setup({x:12,tiles:[tile]})
    const {sim,state,target,action,roller,roundStats,cast}=c
    const object=state.srdObjects[0], lift=c.magic("levitate")
    lift.srd.objectId=object.id
    assert.ok(sim.resolveTurnAction(state,target,lift,roller,roundStats))
    assert.equal(object.position.elevation,20)
    action.srd.objectId=object.id
    assert.ok(cast())
    assert.equal(object.position.elevation,0)
    assert.ok(!object.srdFloating)
    assert.ok(!target.concentration)
    assert.equal(state.scene.objects[0].position.elevation,0)
})

test("one failure cannot be retried by dispelling another rider of the same spell on that creature",()=>{
    const c=setup()
    const {target,action,link,cast}=c
    target.concentration={id:"origin"}
    const a=link("levitate",target,{concentrationId:"origin"},5)
    const b=link("hold-person",target,{concentrationId:"origin"},5)
    action.srd.targetId=target.id
    let rolls=0
    c.roller.d20=()=>++rolls===1 ? 1 : 20
    assert.ok(cast())
    assert.equal(rolls,1)
    assert.ok(!a.removed && !b.removed)
    assert.ok(target.concentration)
})

test("an explicit object selector never falls through to another target",()=>{
    const c=setup()
    const ward=c.link("levitate",c.target)
    c.action.srd.objectId="missing"
    assert.equal(c.cast(),false)
    assert.ok(!ward.removed)
    assert.equal(c.actor.spellSlots[3].value,2)
})

test("AI frees the ally first and chooses the particular hostile spell if other effects protect that ally",()=>{
    const c=setup()
    const {state,actor,cast,field,link}=c
    const ally={...actor,id:"ally",position:{...actor.position,x:2},srdEffects:[],conditions:[],activeEffects:[]}
    state.combatants.push(ally)
    const mist=field("fog-cloud",16)
    const hold=link("hold-person",ally,{condition:"paralyzed"})
    ally.conditions.push({id:"paralyzed",sourceCombatantId:c.target.id,sourceActionId:hold.action.id})
    const help=attach({...c,action:{id:"hero",tags:["spell"],spellLevel:1}},ally,{key:"heroism"})
    assert.ok(cast())
    assert.ok(hold.removed)
    assert.ok(!help.removed)
    assert.ok(!mist.removed)
})
