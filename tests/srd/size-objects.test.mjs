import assert from "node:assert/strict"
import test from "node:test"
import {verticalScene} from "./vertical-scene.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {canLevitate} from "../../scripts/srd/levitation.mjs"
import {srdTargets} from "../../scripts/srd/targets.mjs"

const key="enlarge-reduce"
function crate(mode,scene={},change={}) {
    const tiles=[{id:"box",x:350,y:200,height:100,width:100,flags:{"rebreya-gen":{object:{name:"Container",weight:160,size:"med",...change}}}}]
    const c=verticalScene([key],{tiles,x:8,...scene})
    const {sim,state,actor,action,roller,roundStats}=c
    actor.actionSlotsRemaining=1
    Object.assign(action.srd,{objectId:"tile:box",sizeMode:mode})
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    return {...c,box:state.srdObjects?.[0],cast}
}

test("a specific loose object changes size, object category and eligibility for Levitate, never the caster or template",()=>{
    for(const mode of ["enlarge","reduce"]){
        const c=crate(mode)
        const {box,state,actor}=c
        assert.ok(box)
        const large=mode==="enlarge"
        const original=structuredClone(state.scene.objects)
        assert.ok(c.cast())
        assert.ok(!effect(actor,key))
        assert.ok(effect(box,key)?.object===box)
        assert.equal(box.weight,large?1280:20)
        assert.equal(box.extentFeet,large?10:2.5)
        assert.equal(box.objectSize,large?"lg":"sm")
        assert.equal(canLevitate(state,box),!large)
        assert.equal(actor.spellSlots[2].value,1)
        c.sim.endConcentration(state,actor)
        assert.equal(box.weight,160)
        assert.equal(box.extentFeet,5)
        assert.equal(box.objectSize,"med")
        assert.deepEqual(state.scene.objects,original)
    }
})
test("a disappeared, held, blocked or invalid object never becomes a free self buff",()=>{
    for(const invalid of ["wall","miss","removed","held","mode","hidden","range","twin"]) {
        const c=crate(invalid==="mode"?"self-reduce":"reduce",invalid==="wall"?{walls:[{id:"wall",c:[300,0,300,800],sight:20,move:20}]}:{})
        if (invalid==="removed") c.state.srdObjects.length=0
        if (invalid==="held") c.box.carried=true
        if (invalid==="miss") c.action.srd.objectId="absent"
        if (invalid==="hidden") c.box.hidden=true
        if (invalid==="range") c.box.position.x=15
        if (invalid==="twin") c.action.srd.metamagic="twinned-spell"
        assert.equal(srdTargets(c).length,0,invalid)
        assert.ok(!c.cast(),invalid)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.actor.spellSlots[2].value,2)
        assert.ok(!c.actor.concentration)
    }
})

test("objects under Antimagic Field cannot be targeted from outside",async()=>{
    const {resolveSrdAction}=await import("../../scripts/srd/effects.mjs")
    const c=crate("reduce",{enemy:["antimagic-field"],x:5})
    const action=c.target.actions.find(a=>a.srd?.key==="antimagic-field")
    c.target.actionSlotsRemaining=1
    assert.ok(resolveSrdAction({...c,actor:c.target,action}))
    c.actor.concentration={id:"keep"}
    assert.ok(c.state.srdAntimagic.size)
    assert.equal(srdTargets(c).length,0)
    assert.ok(!c.cast())
    assert.equal(c.actor.concentration?.id,"keep")
    assert.equal(c.actor.spellSlots[2].value,2)
    assert.equal(c.box.weight,160)
})
