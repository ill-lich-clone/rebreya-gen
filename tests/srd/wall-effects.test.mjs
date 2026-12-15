import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {inside} from "../../scripts/srd/core.mjs"

function scene(key,{config={},before,x=8,cast=true,...options}={}) {
    const c=verticalScene([key],{x,...options})
    const {state,actor,target,action,roller,sim,roundStats}=c
    Object.assign(action.srd,config)
    before?.(c)
    const use=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    if (cast) assert.ok(use(),key)
    const zone=state.srdZones?.find(e=>e.key===key)
    const phase=(name,movedFeet)=>srdEvent({...c,actor:target,movedFeet},name)
    const move=(x,y=2,z=0,feet=5)=>{
        target.position={...target.position,x,y,elevation:z}
        phase("move",feet)
    }
    const at=(x,y=2,z=0)=>({position:{...actor.position,x,y,elevation:z}})
    return {...c,use,zone,phase,move,at}
}
const line={wallPath:[[6,0],[6,10]]}

test("fire occludes sight only across the actual wall, burns on the chosen side, entry and ending there are separate",()=>{
    const {state,actor,at,target,phase,move}=scene("wall-of-fire",{config:{...line,wallSide:"left"}})
    assert.equal(target.currentHP,120)
    assert.ok(!state.world.canSee(actor,target))
    assert.ok(state.world.lineOfEffect(actor,target))
    assert.ok(state.world.canSee(at(7),at(8)))
    assert.ok(state.world.canSee(at(4,2,21),at(8,2,21)))
    assert.ok(state.world.canSee(at(4,12),at(8,12)))
    phase("end")
    assert.equal(target.currentHP,120)
    state.srdTurn++
    move(6)
    assert.equal(target.currentHP,110)
    move(5)
    move(6)
    assert.equal(target.currentHP,110)
    move(4)
    phase("end")
    assert.equal(target.currentHP,100)
    state.srdTurn++
    move(2)
    phase("end")
    assert.equal(target.currentHP,100)
})

test("thin walls catch a complete physical crossing, not a teleport between two clear squares",()=>{
    const {move,target,state}=scene("wall-of-fire",{config:{wallPath:[[6.5,0],[6.5,10]]}})
    move(5,2,0,15)
    assert.equal(target.currentHP,110)
    state.srdTurn++
    move(8,2,0,0)
    assert.equal(target.currentHP,110)
    move(6.5,2,0,0)
    assert.equal(target.currentHP,100)
})

test("a ring has a hollow center, configurable heat, vertical limits and a real boundary",()=>{
    for (const side of ["inside","outside"]) {
        const {target,phase,at,zone,state,move}=scene("wall-of-fire",{config:{wallShape:"ring",wallSide:side}})
        assert.equal(target.currentHP,120)
        assert.ok(!inside(state,zone,target))
        assert.ok(inside(state,zone,at(10)))
        assert.ok(!inside(state,zone,at(10,2,21)))
        assert.ok(state.world.canSee(at(8),at(9)))
        assert.ok(!state.world.canSee(at(8),at(12)))
        phase("end")
        assert.equal(target.currentHP,side==="inside"?110:120)
        state.srdTurn++
        move(11,2,0,0)
        phase("end")
        assert.equal(target.currentHP,110)
    }
})

test("the thorns pierce on cast, then slash, with a narrow band of 4x cost and no line of sight through it",()=>{
    const {actor,target,state,at,phase,move,zone}=scene("wall-of-thorns",{config:line,x:6,before({target}) {
        target.immunities=["piercing"]
    }})
    assert.equal(target.currentHP,120)
    phase("end")
    assert.equal(target.currentHP,106)
    state.srdTurn++
    move(8)
    assert.ok(!state.world.canSee(actor,target))
    assert.ok(!inside(state,zone,at(7)))
    assert.ok(!inside(state,zone,at(6,2,10)))
    const steps=state.world.path(actor,target,5,state.combatants)
    assert.equal(steps.find(p=>p.x===6)?.cost,20)
    assert.equal(steps.find(p=>p.x===5)?.cost,5)
    move(6)
    assert.equal(target.currentHP,92)
})

test("blades give three-quarters cover and difficult terrain, do not block sight or give a bonus against themselves",()=>{
    const {state,actor,at,target,move,phase}=scene("blade-barrier",{config:line,x:6,before({target}) {
        target.saveBonuses.dex=10
    }})
    assert.equal(target.currentHP,120)
    phase("start")
    assert.equal(target.currentHP,102)
    move(8)
    assert.equal(state.world.cover(actor,target),5)
    assert.equal(state.world.cover(at(7),target),0)
    assert.ok(state.world.canSee(actor,target))
    const steps=state.world.path(actor,target,5,state.combatants)
    assert.equal(steps.find(p=>p.x===6)?.cost,10)
    move(6)
    assert.equal(target.currentHP,84)
    phase("end")
    assert.equal(target.currentHP,84)
})

test("oversized rings, walls longer than the spell, or bent blades do not spend a slot",()=>{
    for(const [key,config] of [["wall-of-thorns",{wallShape:"ring",wallRadius:15}],
        ["wall-of-fire",{wallPath:[[2,2],[16,2]]}],["blade-barrier",{wallPath:[[3,1],[4,1],[4,2]]}]]) {
        const {actor,use}=scene(key,{config,cast:false})
        const slots=JSON.stringify(actor.spellSlots)
        assert.ok(!use(),key)
        assert.equal(JSON.stringify(actor.spellSlots),slots)
    }
})

test("a 4x wall in ordinary magical rubble keeps its cost in either order and cannot be jumped as ground debris",()=>{
    const {state,actor,zone,target}=scene("wall-of-thorns",{config:line})
    const hazard={position:zone.zone.position,radius:5,kind:"difficultTerrain",shape:"square",grounded:true}
    for (const reversed of [true,false]) {
        const zones=[hazard,zone.zone]
        state.world.setZones(reversed ? zones.reverse() : zones)
        const steps=state.world.path(actor,target,5,state.combatants)
        assert.equal(steps.find(p=>p.x===6)?.cost,20)
    }
})

test("fire and thorns require a solid origin while blades can hang over a chasm",()=>{
    for (const key of ["wall-of-fire","wall-of-thorns","blade-barrier"]) {
        const regions=[{id:"pit",flags:{"rebreya-gen":{pit:true}},shapes:[
            {type:"rectangle",x:600,y:0,width:100,height:1500}]}]
        const {use}=scene(key,{cast:false,config:line,regions})
        assert.equal(!!use(),key==="blade-barrier")
    }
})

test("the magical wall does not damage someone walking on the opposite plane",()=>{
    const {move,target,phase}=scene("wall-of-fire",{config:line})
    target.etherealPlane=true
    move(6)
    phase("end")
    assert.equal(target.currentHP,120)
})

test("a jumping token still passes through a vertical sheet of fire",()=>{
    const c=scene("wall-of-fire",{config:line})
    c.target.position.x=5
    c.sim.moved(c.state,c.target,c.roller,c.roundStats,0,true)
    assert.equal(c.target.currentHP,110)
})

test("dispel uses the reachable portion of a long line, not a circle around its first vertex",()=>{
    const cast=(config,x,y,range)=>{
        const c=scene("wall-of-fire",{config,enemy:["dispel-magic"]})
        const {target,sim,roller,roundStats,state,zone}=c
        target.position={...target.position,x,y}
        const dispel=target.actions.find(a=>a.srd?.key==="dispel-magic")
        dispel.range=range
        dispel.srd.effectId=zone.id
        state.srdTurn++
        return !!sim.resolveTurnAction(state,target,dispel,roller,roundStats)
    }
    assert.ok(cast(line,8,10,10))
    assert.ok(!cast(line,11,2,10))
})
