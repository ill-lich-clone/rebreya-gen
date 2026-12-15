import test from "node:test"
import assert from "node:assert/strict"
import {verticalScene} from "./vertical-scene.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {fighter,setup} from "./duel.mjs"
import {srdEvent,srdTargets,srdActionScore,resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {changeDoor} from "../../scripts/combat/scene-combat.mjs"

const key="earthquake"
const point=(x,y=2,elevation=0)=>({x,y,elevation,levelId:"base"})
const wall=(x,extra={})=>({id:"wall",c:[x*100,0,x*100,1500],move:20,sight:20,...extra})
const extra=(id,x,y,team="enemy",props={})=>fighter(id,team,[],{position:point(x,y),...props})
function fight({center,people=[],...options}={}) {
    const c=verticalScene([key],{x:4,extra:people,...options})
    for(const t of people) t.engaged=true
    const {actor,state,sim,action,target,roller,roundStats}=c
    if (center!==undefined) action.srd.quakePoint=center
    actor.actionSlotsRemaining=1
    actor.saveBonuses.dex=target.saveBonuses.dex=-8
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const area=()=>effect(actor,key)?.zone
    const step=(t=actor,phase="end")=>srdEvent({...c,actor:t},phase)
    const costs=t=>state.world.insideTerrain(area(),t)
    return {...c,cast,area,step,costs}
}
function refuse(c) {
    const {actor}=c,slots=structuredClone(actor.spellSlots)
    const before=actor.concentration={id:"old"}
    actor.hidden=true
    assert.equal(srdTargets(c).length,0)
    assert.ok(!c.cast())
    assert.ok(actor.hidden && actor.concentration===before)
    assert.deepEqual(actor.spellSlots,slots)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(c.area(),undefined)
}
const stand=t=>{t.conditions=t.conditions.filter(c=>c.id!=="prone")}

test("declaration and actual saves use the same 100-foot ground circle as terrain, including the edge",()=>{
    const outside=extra("outside",22,12)
    const edge=extra("edge",20,14)
    const inside=extra("inside",20,13)
    const f=extra("air",6,2)
    const high=extra("bridge",6,3)
    const c=fight({center:point(4),people:[outside,edge,inside,f,high]})
    f.flying=true
    high.position=point(6,3,15)
    const source=structuredClone(c.state.scene)
    const before=c.actor.spellSlots[8].value
    assert.ok(c.cast())
    assert.equal(c.actor.spellSlots[8].value,before-1)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.area().radius,100)
    for (const t of [inside,edge,outside,f,high]) {
        const hit=t===inside || t===edge
        assert.equal(!!has(t,"prone"),hit,t.id)
        assert.equal(c.costs(t),hit,t.id)
    }
    assert.deepEqual(c.state.scene,source)
})
test("an explicit empty spot is legal, stays fixed and does not chase the initial target",()=>{
    const c=fight({center:point(23),x:3})
    assert.ok(c.cast())
    assert.equal(c.area().position.x,23)
    assert.ok(!has(c.actor,"prone"))
    assert.ok(has(c.target,"prone"))
    stand(c.target)
    c.target.position=point(1,10)
    c.step()
    assert.equal(c.area().position.x,23)
    assert.ok(!has(c.target,"prone"))
    c.target.position=point(15)
    c.step(c.target)
    assert.ok(!has(c.target,"prone"))
    c.step()
    assert.ok(has(c.target,"prone"))
    assert.ok(c.costs(c.target))
    c.sim.endConcentration(c.state,c.actor)
    stand(c.target)
    c.step()
    assert.ok(!has(c.target,"prone"))
    assert.ok(!c.area())
})
test("invalid declared points are refused before spending a slot even if a regular opponent is in reach",()=>{
    for (const center of [point(-1),point(24),point(NaN),{x:5},point(8,2,10),{...point(6),levelId:"wrong"},point(6,2,-1)])
        refuse(fight({center}))
    refuse(fight({center:point(10),walls:[wall(7)]}))
    const short=fight({center:point(10)})
    short.action.range=30
    refuse(short)
    const blind=fight({center:point(6)})
    blind.actor.conditions.push({id:"blinded"})
    refuse(blind)
})
test("the AI skips airborne, nonparticipating and hidden targets, but actual tremors reach hidden bystanders",()=>{
    for (const patch of [{hidden:true},{dead:true},{engaged:false},{flying:true},{srdIsolated:true}]) {
        const c=fight()
        Object.assign(c.target,patch)
        assert.equal(srdActionScore(c),0)
        refuse(c)
    }
    const unaware=extra("waiting",9,3)
    const c=fight({people:[unaware]})
    unaware.hidden=true
    unaware.engaged=false
    assert.equal(srdActionScore(c),0)
    assert.ok(c.cast())
    assert.ok(has(unaware,"prone"))
})
test("the automatic center avoids the caster and allies, with no benefit from hidden creatures",()=>{
    const ally=extra("ally",1,3,"party")
    const distant=extra("enemy2",23,7)
    const c=fight({people:[ally,distant]})
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.cast())
    assert.ok(c.area().position.x>20)
    assert.ok(!has(c.actor,"prone") && !has(ally,"prone"))
    assert.ok(has(c.target,"prone") && has(distant,"prone"))
    const hidden=extra("secret",23,7)
    const d=fight({people:[hidden]})
    hidden.hidden=true
    assert.equal(srdActionScore(d),0)
    assert.ok(d.cast())
    assert.equal(d.area().position.x,d.target.position.x)
})
test("a closed door shelters a creature until opened, and magical terrain follows the same line",()=>{
    const t=extra("behind",9,2)
    const c=fight({center:point(4),people:[t],walls:[wall(7,{door:1,ds:0})]})
    assert.ok(c.cast())
    assert.ok(!has(t,"prone") && !c.costs(t))
    assert.ok(changeDoor(c.sim,c.state,c.target,"wall",true,30))
    c.step()
    assert.ok(has(t,"prone") && c.costs(t))
    stand(t)
    assert.ok(changeDoor(c.sim,c.state,c.target,"wall",false,30))
    c.step()
    assert.ok(!has(t,"prone") && !c.costs(t))
})
test("old concentrations save once at creation, new ones are not checked on repeated tremors",()=>{
    const other=extra("safe",8,3)
    const c=fight({center:point(4),people:[other]})
    c.target.concentration={id:"quake-target"}
    other.concentration={id:"safe"}
    c.target.saveBonuses.con=-12
    other.saveBonuses.con=80
    assert.ok(c.cast())
    assert.ok(!c.target.concentration && other.concentration?.id==="safe" && c.actor.concentration)
    c.target.concentration={id:"later"}
    other.saveBonuses.con=-12
    c.step()
    assert.equal(c.target.concentration?.id,"later")
    assert.equal(other.concentration?.id,"safe")
    assert.ok(c.actor.concentration)
})
test("a mobile field suppresses the ground effect inside its radius and denies direct placement",()=>{
    const field="antimagic-field"
    const c=fight({x:12,enemy:[field],center:point(4)})
    const action=c.target.actions.find(a=>a.srd?.key===field)
    assert.ok(resolveSrdAction({...c,actor:c.target,action}))
    c.action.srd.quakePoint=point(11)
    refuse(c)
    c.actor.hidden=false
    c.actor.concentration=null
    c.action.srd.quakePoint=point(4)
    assert.ok(c.cast())
    assert.ok(!has(c.target,"prone") && !c.costs(c.target))
    c.sim.endConcentration(c.state,c.target)
    c.step()
    assert.ok(has(c.target,"prone") && c.costs(c.target))
})

test("a real trial requires both a knockdown and the additional movement cost, not just placing the marker",async()=>{
    const {testEncounter,snapshot,outcomes,expectedOutcome}=await import("../../tools/combat-spell-checks.mjs")
    const {actor,action}=fight()
    const c=testEncounter(actor,action,key)
    const before=snapshot(c)
    assert.equal(expectedOutcome(key),"scene")
    assert.ok(srdActionScore(c)>0)
    assert.ok(resolveSrdAction(c))
    assert.ok(outcomes(c,before).includes("scene"))
    assert.ok(!has(actor,"prone") && !has(c.ally,"prone"))
    stand(c.target)
    assert.ok(!outcomes(c,before).includes("scene"))
    c.target.conditions.push({id:"prone"})
    c.sim.endConcentration(c.state,actor)
    assert.ok(!outcomes(c,before).includes("scene"))
})

test("an encounter without a scene uses the token base center and the same antimagic rule",()=>{
    for (const reason of ["size","ward"]) {
        const field="antimagic-field"
        const c=setup([key],[field])
        c.action.srd.quakePoint={x:0,y:0}
        c.target.position={x:reason==="size"?20:12,y:0}
        if (reason==="size") c.target.size={width:2,height:2}
        else {
            const action=c.target.actions.find(a=>a.srd?.key===field)
            assert.ok(resolveSrdAction({...c,actor:c.target,action}))
        }
        assert.ok(resolveSrdAction(c))
        assert.ok(!has(c.target,"prone"),reason)
        if (reason==="size") c.target.position.x=19
        else c.sim.endConcentration(c.state,c.target)
        srdEvent(c,"end")
        assert.ok(has(c.target,"prone"))
    }
})
