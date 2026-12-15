import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {fighter} from "./duel.mjs"
import {resolveSrdAction,srdEvent,srdTargets} from "../../scripts/srd/effects.mjs"
import {detach,effect} from "../../scripts/srd/core.mjs"

const position=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const hidden=(x,id,magicallyHidden=true)=>({id,c:[100*x,0,100*x,1400],move:20,sight:20,door:2,ds:0,flags:{"rebreya-gen":{magicallyHidden}}})
function seen(sense="true-seeing",opts={}) {
    const changeling=fighter("shifter","enemy")
    changeling.position=position(6,3)
    const c=verticalScene(["moonbeam",sense],{extra:[changeling],x:3,...opts})
    c.state.options.showDebugRun=true
    changeling.engaged=true
    changeling.srd.kind="beast"
    changeling.srdEffects=[{id:"change",key:"polymorph",form:true,original:{srd:{shapechanger:true,kind:"humanoid",species:"elf"}}}]
    const cast=()=>resolveSrdAction({...c,action:c.actor.actions.find(a=>a.srd?.key===sense)})
    const form=()=>c.state.world.trueForm(c.actor,changeling)
    return {...c,changeling,form,cast}
}
test("an observer aims Moonbeam at a recognized shapechanger, without changing the real form or sharing knowledge",()=>{
    for(const sense of ["true-seeing","witch-sight"]) {
        const c=seen(sense)
        const {state,actor,target,changeling,cast,form}=c
        if (sense==="true-seeing") {
            assert.equal(srdTargets(c)[0],target)
            assert.ok(cast())
        }
        srdEvent(c,"start")
        assert.equal(srdTargets(c)[0],changeling)
        assert.equal(form().kind,"humanoid")
        assert.equal(form().species,"elf")
        assert.ok(form().shapechanger)
        assert.equal(changeling.srd.kind,"beast")
        assert.ok(!state.world.trueForm(target,changeling))
        assert.ok(state.events.some(e=>e.type==="recognize" && e.actorId===actor.id && e.targetId===changeling.id))
        if (sense==="true-seeing") detach(c,effect(actor,sense))
        else changeling.position=position(8)
        assert.ok(!form())
        assert.equal(srdTargets(c)[0],target)
    }
})
test("blindness, fog and opaque walls block identification even when another sense locates the target",()=>{
    for (const kind of ["fog","blind","wall"]) {
        const {form,actor,state}=seen("witch-sight",{walls:kind==="wall"?[hidden(4,"barrier")]:[]})
        actor.senses.blindsight=60
        if (kind==="blind") actor.conditions.push({id:"blinded"})
        if (kind==="fog") state.world.setZones([{kind:"fog",position:position(4),radius:15}])
        assert.ok(!form(),kind)
    }
})
test("True Seeing notices only magically hidden doors on a clear ray and never grants access to them",()=>{
    const c=seen("true-seeing",{walls:[hidden(2,"near"),hidden(8,"far"),{...hidden(1,"mundane",false),c:[0,0,0,1300]}]})
    const {actor,cast,state}=c
    const world=state.world
    const before=structuredClone(state.scene.walls)
    actor.senses.truesight=120
    assert.deepEqual(world.secretDoors(actor),[])
    assert.ok(cast())
    assert.deepEqual(world.secretDoors(actor),["near"])
    assert.ok(!world.nearbyDoors(actor).includes("near"))
    assert.ok(!world.door("near",true,actor,state.combatants))
    assert.ok(state.events.some(e=>e.type==="noticeDoor" && e.doorId==="near"))
    detach(c,effect(actor,"true-seeing"))
    assert.deepEqual(world.secretDoors(actor),[])
    assert.deepEqual(state.scene.walls,before)
})
