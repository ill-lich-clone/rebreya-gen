import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {resolveSrdAction,srdActionScore} from "../../scripts/srd/effects.mjs"

const pos=(x,y=2,elevation=0)=>({x,y,elevation,levelId:"base"})
const points=(...xs)=>xs.map(x=>pos(x))
function setup(opts={}) {
    const c=verticalScene(["dancing-lights"],{globalLight:false,x:17,...opts})
    const {state,actor,sim,action}=c
    actor.senses={darkvision:120}
    const cast=(ps,shape,a=action)=>{
        Object.assign(a.srd,{lightPoints:ps,lightShape:shape})
        return resolveSrdAction({...c,action:a})
    }
    const move=(x,z=0)=>{
        actor.position=pos(x,2,z)
        sim.moved(state,actor,c.roller,c.roundStats,5)
    }
    const field=()=>state.srdZones?.find(e=>e.key==="dancing-lights")
    const light=(x,y,z)=>state.world.illumination({position:pos(x,y,z)})
    return {...c,cast,move,field,light}
}
test("four separate dim sources move with one bonus action without repeating the spell or its cost",()=>{
    const {actor,cast,state,sim,field,light,roller,roundStats}=setup()
    assert.ok(cast(points(1,5,13,17)))
    const entry=field()
    for(const x of [1,5,13,17]) assert.equal(light(x),"dim")
    assert.equal(light(9),"dark")
    assert.equal(entry.zone.points.length,4)
    const id=actor.concentration.id
    const follow=entry.follow
    assert.equal(follow.actionSlot,"bonus")
    state.srdTurn++
    follow.srd.lightPoints=points(7,9,19,21)
    actor.bonusSpent=false
    assert.ok(sim.resolveTurnAction(state,actor,follow,roller,roundStats))
    assert.equal(light(1),"dark")
    assert.equal(light(9),"dim")
    assert.equal(actor.concentration.id,id)
    assert.equal(actor.bonusSpent,true)
    assert.ok(!state.srdZones.some(e=>e!==entry))
    sim.endConcentration(state,actor,{})
    assert.equal(light(9),"dark")
    assert.ok(!actor.actions.includes(follow))
    assert.ok(!cast(points(8,9,20,21),undefined,follow))
})
test("a group beyond the caster's range goes out permanently without extinguishing valid groups",()=>{
    const {cast,field,move,light,state,actor}=setup()
    move(1,25)
    assert.ok(cast([pos(2),pos(3),pos(1,2,130),pos(1,2,140)]))
    const {follow}=field()
    move(1,125)
    assert.equal(field().zone.points.length,2)
    assert.equal(light(2),"dark")
    assert.equal(light(1,2,140),"dim")
    state.srdTurn++
    assert.ok(!cast([pos(2,2,50),pos(3,2,50),pos(1,2,100),pos(1,2,110)],undefined,follow))
    move(1,25)
    assert.equal(light(2),"dark")
    move(1,0)
    assert.ok(!field())
    assert.ok(!actor.concentration)
})
test("invalid number, obstruction, separation, range, ceiling and excessive bonus displacement are rejected",()=>{
    for(const group of [[],points(1),points(1,6),points(1,2,3,4,5),[pos(2,2,125),pos(3,2,125)],
        [pos(1,2,55),pos(2,2,55)],points(2,3,8,9)]) {
        const {cast,actor}=setup({ceiling:50,walls:[{id:"w",c:[700,0,700,1500],move:20,sight:20,light:20}]})
        assert.ok(!cast(group),JSON.stringify(group))
        assert.ok(!actor.concentration)
    }
    const {cast,field,state}=setup()
    assert.ok(cast(points(1,2)))
    state.srdTurn++
    assert.ok(!cast(points(14,15),undefined,field().follow))
    assert.deepEqual(field().zone.points,points(1,2))
})
test("a combined humanoid is dim and one distant light suffices for Darkness to end the entire spell",()=>{
    const h=setup()
    assert.ok(h.cast(points(4),"humanoid"))
    assert.equal(h.light(4),"dim")
    assert.equal(h.light(7),"dark")
    assert.equal(h.field().zone.points.length,1)
    const c=setup({enemy:["darkness"]})
    assert.ok(c.cast(points(1,2,14,16)))
    const action=c.target.actions.find(a=>a.srd?.key==="darkness")
    action.srd.lightPoint=pos(19)
    assert.ok(resolveSrdAction({...c,actor:c.target,action}))
    assert.ok(!c.field())
    assert.equal(c.light(1),"dark")
    assert.equal(c.light(16),"magicalDarkness")
})
test("AI chooses several reachable lights, without spending another bonus action to keep them stationary",()=>{
    const c=setup()
    assert.ok(c.cast())
    assert.equal(c.field().zone.points.length,4)
    assert.equal(c.light(17),"dim")
    c.state.srdTurn++
    assert.equal(srdActionScore({...c,action:c.field().follow}),0)
})
