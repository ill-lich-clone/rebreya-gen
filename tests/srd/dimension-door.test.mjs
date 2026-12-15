import test from "node:test"
import assert from "node:assert/strict"
import {fighter,setup} from "./duel.mjs"
import {verticalScene} from "./vertical-scene.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/targets.mjs"

const spell="dimension-door"
const point=(x,y=2)=>({x,y,levelId:"base",elevation:0})
const friend=(id="ally",x=2,y=2)=>fighter(id,"party",[],{position:point(x,y),currentHP:10})
function room({ally=friend(),others=[],walls=[],x=4}={}) {
    const c=verticalScene([spell],{walls,x,extra:[...(ally?[ally]:[]),...others]})
    c.actor.actionSlotsRemaining=1
    if (ally) ally.engaged=true
    const start=()=>c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats)
    return {...c,ally,start}
}

test("a healthy caster can rescue one endangered willing ally, both arrive before movement triggers",()=>{
    const second=friend("second",1,3)
    second.currentHP=20
    const c=room({others:[second]})
    assert.ok(srdActionScore(c)>0)
    const moved=[]
    const before=structuredClone(c.state.scene)
    const check=c.sim.moved.bind(c.sim)
    c.sim.moved=(...args)=>{
        assert.notDeepEqual(c.actor.position,point(1))
        assert.notDeepEqual(c.ally.position,point(2))
        moved.push(args[1].id)
        return check(...args)
    }
    assert.ok(c.start())
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.spellSlots[4].value,1)
    assert.equal(c.ally.spellSlots[4].value,2)
    assert.deepEqual(moved,[c.actor.id,c.ally.id])
    assert.deepEqual(second.position,point(1,3))
    assert.ok(c.sim.distance(c.state,c.actor,c.ally)<=5)
    assert.notDeepEqual(c.actor.position,c.ally.position)
    assert.deepEqual(c.state.scene,before)
})
test("teleportation reaches 500 feet without sight across a wall and rejects points outside spell range",()=>{
    const c=setup([spell])
    c.actor.position=point(1)
    c.target.position=point(4)
    c.target.start=true
    startEncounter(c.sim,c.state,captureScene({id:"long",width:12000,height:700,
        grid:{type:1,size:100,distance:5,units:"ft"},levels:[{id:"base",elevation:{bottom:0,top:50}}],
        walls:[{id:"wall",c:[650,0,650,700],move:1,sight:1}],
        environment:{globalLight:{enabled:true,bright:true}}}))
    c.actor.actionSlotsRemaining=1
    const cast=()=>c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats)
    c.action.srd.destination=point(102)
    assert.ok(!cast())
    assert.equal(c.actor.spellSlots[4].value,2)
    c.action.srd.destination=point(101)
    assert.ok(!c.state.world.canSee(c.actor,{position:point(101)}))
    assert.ok(cast())
    assert.deepEqual(c.actor.position,point(101))
    assert.equal(c.actor.spellSlots[4].value,1)
})
test("ineligible passengers remain behind, including allies separated by a wall or a level",()=>{
    for (const edit of [a=>a.position.x=3,a=>a.position.levelId="below",a=>a.currentHP=0,
        a=>a.conditions.push({id:"unconscious"}),a=>a.srd.sizeRank=3,a=>a.srd.overCapacity=true,
        a=>a.engaged=false,a=>a.srdOrder={team:"enemy"},a=>a.hidden=true]) {
        const c=room()
        edit(c.ally)
        const before={...c.ally.position}
        c.actor.currentHP=20
        assert.ok(c.start(),String(edit))
        assert.deepEqual(c.ally.position,before,String(edit))
    }
    const c=room({walls:[{id:"wall",c:[200,0,200,700],sight:1,move:1}]})
    c.action.srd.destination=point(10)
    assert.ok(c.start())
    assert.equal(c.ally.position.x,2)
})
test("an undetected occupant cannot leak into destination choice and a collision costs one spell, hitting both",()=>{
    const plain=room()
    plain.actor.currentHP=30
    assert.ok(plain.start())
    const position=plain.actor.position
    const stranger=fighter("hidden","enemy",[],{position,hidden:true})
    const c=room({others:[stranger]})
    c.actor.currentHP=30
    c.ally.resistances.push("force")
    const before=structuredClone(c.actor.spellSlots)
    assert.equal(srdTargets(c).length,1)
    assert.deepEqual(c.transferPlan.destination,position)
    assert.deepEqual(c.actor.spellSlots,before)
    const roll=c.roller.roll.bind(c.roller)
    c.roller.roll=(formula,...args)=>formula==="4d6"?12:roll(formula,...args)
    assert.ok(c.start())
    assert.deepEqual(c.actor.position,point(1))
    assert.deepEqual(c.ally.position,point(2))
    assert.equal(c.actor.currentHP,18)
    assert.equal(c.ally.currentHP,4)
    assert.equal(c.actor.spellSlots[4].value,1)
    assert.equal(stranger.currentHP,stranger.maxHP)
})
test("occupied explicit destinations fail after payment, free destinations honour the actual grid and border",()=>{
    const c=room()
    c.action.srd.destination=point(12,8)
    c.state.srdObjects=[{id:"boulder",position:point(12,8),size:{width:1,height:1}}]
    assert.ok(c.start())
    assert.deepEqual(c.actor.position,point(1))
    assert.ok(c.actor.currentHP<c.actor.maxHP)
    assert.equal(c.actor.spellSlots[4].value,1)
    for (const position of [point(-1,8),point(25),{...point(2),levelId:"gone"},{...point(20),elevation:155}]) {
        const r=room()
        r.action.srd.destination=position
        assert.ok(!r.start(),JSON.stringify(position))
        assert.equal(r.actor.spellSlots[4].value,2)
    }
})
test("on a tiny map without a better point no movement or cost is invented, and safe parties keep their slot",()=>{
    const c=room()
    c.ally.currentHP=c.ally.maxHP
    assert.equal(srdActionScore(c),0)
    c.state.world.placement=()=>()=>false
    c.actor.currentHP=20
    assert.equal(srdActionScore(c),0)
    assert.ok(!c.start())
    assert.equal(c.actor.spellSlots[4].value,2)
})

test("each traveler must clear the cage after payment, an unclaimed seat cannot cause collision damage",()=>{
    for(const [self,other] of [[false,true],[true,false],[true,true]]) {
        const ally=fighter("passenger","enemy",[],{position:point(10),currentHP:30})
        const c=verticalScene(["forcecage"],{enemy:[spell],extra:[ally],x:9})
        // Aim the 10-foot box at the left of the pair so it contains both travelers.
        c.target.currentHP=20
        c.action.srd.forceMode="box"
        assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats))
        const caster=c.target
        ally.engaged=true
        const action=caster.actions.find(a=>a.srd?.key===spell)
        action.srd.destination=point(16)
        action.srd.passengerId=ally.id
        caster.saveBonuses.cha=self?30:-10
        ally.saveBonuses.cha=other?30:-10
        const ctx={...c,actor:caster,action}
        assert.deepEqual(srdTargets(ctx),[caster])
        const seat=ctx.transferPlan.seat
        if(!self || !other) {
            const hidden=fighter("occupied","party",[],{position:seat,hidden:true})
            c.state.combatants.push(hidden)
        }
        assert.ok(c.sim.resolveTurnAction(c.state,caster,action,c.roller,c.roundStats))
        assert.equal(caster.spellSlots[4].value,1)
        assert.equal(caster.currentHP,20)
        assert.equal(ally.currentHP,30)
        assert.deepEqual(caster.position,self?point(16):point(9))
        assert.deepEqual(ally.position,self&&other?seat:point(10))
    }
})

test("a blocked inner area does not cap an AI rescue at 60 feet or cause a full grid scan",()=>{
    const c=room()
    const base=c.state.world.placement
    let probes=0
    c.state.world.placement=(...args)=>{
        const canPlace=base(...args)
        return p=>{++probes;return p.x>=14 && canPlace(p)}
    }
    assert.ok(srdActionScore(c)>0)
    assert.ok(c.transferPlan.destination.x>=14 && c.transferPlan.seat.x>=14)
    assert.ok(probes<100)
    assert.ok(c.start())
    assert.deepEqual(c.actor.position,c.transferPlan.destination)
    assert.deepEqual(c.ally.position,c.transferPlan.seat)
})
test("no passenger is added after declaration even if noise draws them into combat",()=>{
    const c=room()
    c.ally.engaged=false
    c.actor.currentHP=10
    const observe=c.sim.observeSpell.bind(c.sim)
    c.sim.observeSpell=(...args)=>{
        c.ally.engaged=true
        observe(...args)
    }
    assert.ok(c.start())
    assert.ok(c.ally.engaged)
    assert.deepEqual(c.ally.position,point(2))
    assert.notDeepEqual(c.actor.position,point(1))
})

test("AI avoids hazards on either seat and does not re-enter an ongoing damaging area",()=>{
    const first=room()
    srdTargets(first)
    const {destination,seat}=first.transferPlan
    const same=(a,b)=>a.x===b.x && a.y===b.y
    for (const position of [destination,seat]) {
        const c=room()
        c.state.world.hazards=[{contains:p=>same({x:p.x-p.w,y:p.y-p.h},position)}]
        assert.ok(srdActionScore(c)>0)
        assert.ok(!same(position,c.transferPlan.destination))
        assert.ok(!same(position,c.transferPlan.seat))
    }
    const r=room()
    r.state.srdZones=[{key:"cloudkill",rule:{damage:"5d8"},zone:{position:destination,radius:5}}]
    assert.ok(srdActionScore(r)>0)
    for(const p of [r.transferPlan.seat,r.transferPlan.destination])
        assert.ok(r.sim.distance(r.state,{position:p},{position:destination})>5)
    r.action.srd.destination=destination
    assert.equal(srdTargets(r).length,1)
    assert.deepEqual(r.transferPlan.destination,destination)
})
test("AI can escape into a small offset room between the main rays, with bounded work",()=>{
    const c=room({x:2,ally:null})
    c.actor.currentHP=20
    let probes=0
    const base=c.state.world.placement
    c.state.world.placement=(...args)=>{
        const canPlace=base(...args)
        return p=>{++probes;return p.x===5 && p.y===4 && canPlace(p)}
    }
    assert.ok(srdActionScore(c)>0)
    assert.deepEqual(c.transferPlan.destination,point(5,4))
    assert.ok(probes<240)
})

test("evacuation can leave a damaging field even when already far from the visible enemy",()=>{
    const c=room({x:20})
    c.state.srdZones=[{actor:c.target,key:"cloudkill",rule:{damage:"5d8"},zone:{position:point(1),radius:20}}]
    assert.ok(srdActionScore(c)>0)
    for (const p of [c.transferPlan.destination,c.transferPlan.seat])
        assert.ok(c.sim.distance(c.state,{position:p},c.actor)>20)
})
test("adjacent passengers keep distinct places on gridless and staggered grids",()=>{
    for(const type of [0,2,3,4,5]) {
        const ally=friend("p",type>=4?1:2,type>=4?3:2)
        const c=setup([spell],[],[ally])
        c.actor.position=point(1)
        c.target.position=point(5)
        c.target.start=true
        startEncounter(c.sim,c.state,captureScene({id:"alt",width:2600,height:2000,
            grid:{type,size:100,distance:5,units:"ft"},levels:[{id:"base",elevation:{bottom:0,top:50}}],
            environment:{globalLight:{enabled:true,bright:true}}}))
        ally.engaged=true
        c.action.srd.passengerId=ally.id
        assert.ok(c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats),String(type))
        assert.notDeepEqual(c.actor.position,point(1))
        assert.equal(c.sim.distance(c.state,c.actor,ally),5)
        assert.equal(ally.currentHP,10)
        assert.ok(c.state.world.canPlace(ally,ally.position,c.state.combatants))
    }
})
