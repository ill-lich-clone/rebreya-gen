import assert from "node:assert/strict"
import {check} from "./device-fixture.mjs"
import {main,activity,invalid} from "./reaction-fixture.mjs"
import {route,wear,ring,shoes,wall,strip,suppress} from "./mobility-fixture.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"
import {attach,detach,effect} from "../../scripts/srd/core.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {aquaticRespiration,underwater} from "../../scripts/scene/water.mjs"
import {breath} from "../../scripts/srd/underwater.mjs"

const cast=(c,key)=>attach({...c,action:{name:key,tags:["spell"],srd:{key}}},c.actor)

check("water walking ring needs no attunement and only removes the cost of a liquid surface",()=>{
    const actor=wear([ring],{change:(d,[g])=>g.system.attuned=false})
    const c=route([],{x:7,actor,regions:[strip("liquid")]})
    assert.ok(!c.gear)
    assert.equal(c.cost(),25)
    c.move()
    assert.equal(actor.position.x,6)
    assert.equal(actor.movementSpent,25)
    for (const type of ["snow","mud","plants","oil"]) {
        const plain=route([],{x:7,regions:[strip(type)]})
        assert.ok(plain.cost()>25)
        assert.equal(route([ring],{x:7,regions:[strip(type)]}).cost(),plain.cost())
    }
    assert.ok(route([],{x:7,regions:[strip("liquid")]}).cost()>25)
})

check("a submerged wearer still swims, must breathe, and is not raised like a water walk target",()=>{
    const region=strip("liquid")
    region.flags={"rebreya-gen":{water:{depth:100,surface:20}}}
    const c=route([ring],{x:7,regions:[region]})
    assert.equal(c.cost(),route([],{x:7,regions:[region]}).cost())
    assert.ok(underwater(c.actor))
    assert.ok(!aquaticRespiration(c.actor) && !c.actor.movement.swim)
    breath(c,"start")
    assert.equal(c.actor.position.elevation,0)
    assert.ok(c.actor.srdBreath)
})

check("spider slippers use current walking speed, require support, and do not use hands or an action",()=>{
    const c=route([shoes],{walls:[wall(1)],z:20})
    const {actor}=c
    assert.ok(!c.gear && !actor.srd.handsUsed)
    assert.equal(actor.movement.climb,25)
    const boost=cast(c,"longstrider")
    assert.equal(actor.movement.climb,35)
    detach(c,boost)
    assert.equal(c.cost(),15)
    c.move()
    assert.equal(actor.position.elevation,15)
    assert.equal(actor.movementSpent,15)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.ok(actor.srdClimbing && !actor.flying)
    assert.ok(changeDoor(c.sim,c.state,actor,"support",true))
    assert.equal(actor.position.elevation,0)
    assert.ok(actor.currentHP<actor.maxHP)
    assert.equal(c.state.scene.walls[0].ds,0)
    assert.ok(!route([shoes],{z:20}).path().length)
})

check("slippery support rejects shoes while ordinary spider climb still works with the same walls",()=>{
    for (const type of ["ice","oil"]) {
        const c=route([shoes],{walls:[wall()],z:20,regions:[strip(type)]})
        assert.equal(c.path().length,0)
        const e=cast(c,"spider-climb")
        assert.ok(c.path().some(step=>step.climb))
        detach(c,e)
        assert.equal(c.path().length,0)
    }
})

check("antimagic removes support and restores footwear when the field ends, including a moving source",()=>{
    const c=route([shoes],{walls:[wall()],z:20})
    c.move()
    assert.equal(c.actor.position.elevation,15)
    const field=suppress(c)
    assert.equal(c.actor.position.elevation,0)
    // Falling 15 ft puts the wearer back outside the 10-ft field.
    assert.equal(c.actor.movement.climb,25)
    c.target.position.elevation=0
    c.sim.moved(c.state,c.target,c.roller,c.roundStats,20)
    assert.ok(!c.actor.movement.climb)
    c.target.position.x=8
    c.sim.moved(c.state,c.target,c.roller,c.roundStats,30)
    assert.equal(c.actor.movement.climb,25)
    c.target.position.x=2
    c.sim.moved(c.state,c.target,c.roller,c.roundStats,30)
    assert.ok(!c.actor.movement.climb)
    detach(c,field)
    assert.equal(c.actor.movement.climb,25)
})

check("Main sources work, form replacement suspends worn benefits, and bad documents stay inert",()=>{
    for(const [key,flag] of [[shoes,"spiderShoes"],[ring,"waterRing"]]) {
        const actor=wear([key],{change:(d,[g])=>main(g)})
        const c=route([],{actor})
        assert.ok(actor.srd.wards?.[flag])
        const action={id:"p",tags:["spell"],srd:{key:"polymorph",formProfile:"wolf",formTarget:"ally"}}
        assert.ok(transform({...c,action,key:"polymorph",rule:{rounds:10}},actor))
        assert.ok(!actor.srd.wards?.[flag])
        if(key===shoes) assert.ok(!actor.movement.climb)
        detach(c,effect(actor,"polymorph"))
        assert.ok(actor.srd.wards?.[flag])
        if(key===shoes) assert.equal(actor.movement.climb,25)
        for (const off of [...invalid,...(key===shoes?[(i,s)=>s.attuned=false,(i,s,a)=>a.disabled=true]:[])]) {
            const bad=wear([key],{change:(d,[g])=>off(g,g.system,activity(g))})
            assert.ok(!bad.srd.wards?.[flag],off.toString())
        }
    }
})

check("a wolf loses the shoes immediately and cannot hang in midair after Polymorph",()=>{
    const c=route([shoes],{walls:[wall()],z:20})
    const {actor,state}=c
    c.move()
    assert.equal(actor.position.elevation,15)
    assert.ok(actor.srdClimbing)
    const action={id:"p",tags:["spell"],srd:{key:"polymorph",formProfile:"wolf",formTarget:"ally"}}
    assert.ok(transform({...c,action,key:"polymorph",rule:{rounds:10}},actor))
    assert.equal(actor.position.elevation,0)
    assert.ok(!actor.srdClimbing && !state.srdClimbers.has(actor))
    assert.ok(actor.currentHP<actor.maxHP)
    assert.equal(actor.srd.species,"wolf")
    detach(c,effect(actor,"polymorph"))
    assert.equal(actor.position.elevation,0)
    assert.equal(actor.movement.climb,25)
})
