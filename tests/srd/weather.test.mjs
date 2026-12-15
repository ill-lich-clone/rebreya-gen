import test from "node:test"
import assert from "node:assert/strict"
import {fighter} from "./duel.mjs"
import {verticalScene,attack} from "./vertical-scene.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"
import {effect,inside} from "../../scripts/srd/core.mjs"
import {srdActionScore} from "../../scripts/srd/targets.mjs"

function scene(key,{mph=0,...extra}={}) {
    const c=verticalScene([key],{flags:{"rebreya-gen":{wind:{mph}}},x:8,...extra})
    const {actor,target,state,sim,action,roller,roundStats}=c
    const cast=()=>sim.resolveTurnAction(state,actor,action,roller,roundStats)
    const phase=(phase="start",t=actor)=>srdEvent({...c,actor:t},phase)
    const zone=()=>state.srdZones?.find(e=>e.key===key)
    return {...c,cast,phase,zone}
}

test("moderate wind disperses Fog Cloud and Incendiary Cloud, Cloudkill needs strong wind",()=>{
    for (const [key,threshold] of [["fog-cloud",10],["incendiary-cloud",10],["cloudkill",20]]) {
        for(const mph of [threshold-1,threshold]) {
            const c=scene(key,{mph})
            assert.equal(c.state.scene.windMph,mph)
            if(mph===threshold && key!=="incendiary-cloud") assert.equal(srdActionScore(c),0)
            assert.ok(c.cast())
            assert.equal(!!c.zone(),mph<threshold)
            assert.equal(!!c.actor.concentration,mph<threshold)
            if (key==="incendiary-cloud") assert.ok(c.target.currentHP<120)
        }
    }
})
test("Stinking Cloud disperses at four rounds in a moderate wind, one round in strong wind",()=>{
    for(const [mph,turns] of [[10,4],[20,1]]) {
        const c=scene("stinking-cloud",{mph})
        assert.ok(c.cast())
        for(let i=0;i<turns;i++){
            assert.ok(c.zone())
            c.state.round++
            c.phase()
        }
        assert.ok(!c.zone())
        assert.ok(!c.actor.concentration)
    }
})
test("clouds drift ten feet away from the caster on their turns, not other turns or through a sealed wall",()=>{
    for(const key of ["cloudkill","incendiary-cloud"]) {
        for(const sealed of [true,false]) {
            const walls=sealed?[{id:"wall",c:[900,0,900,1500],move:20,sight:20}]:[]
            const c=scene(key,{walls})
            assert.ok(c.cast())
            const {state,target,phase,zone}=c
            const hp=target.currentHP
            phase("start",target)
            assert.equal(zone().zone.position.x,8)
            if(key==="cloudkill") assert.ok(target.currentHP<hp)
            state.round++
            phase()
            assert.equal(zone().zone.position.x,sealed?8:10)
            assert.equal(zone().zone.position.y,2)
            assert.equal(state.scene.walls.length,walls.length)
        }
    }
})
test("Stinking Cloud needs complete immersion and exempts poison immunity and breathless bodies",()=>{
    for (const property of ["normal","undead","unusual","immune","edge","aquatic"]) {
        const c=scene("stinking-cloud")
        const t=c.target
        assert.ok(c.cast())
        if(property==="edge")t.position.x+=4
        if(property==="undead")t.srd.kind="undead"
        if(property==="unusual")t.srd.noBreath=true
        if(property==="immune")t.immunities=["poison"]
        if(property==="aquatic")t.srd.aquatic=true
        c.phase("start",t)
        assert.equal(t.actionSlotsRemaining,["normal","aquatic"].includes(property)?0:1,property)
    }
})
test("Sleet Storm is a 20-foot cylinder with icy ground, exposed flames and a separate concentration save",()=>{
    const c=scene("sleet-storm",{x:10,lights:[
        {id:"flame",x:1050,y:250,config:{bright:10,dim:20,animation:{type:"torch"}}},
        {id:"crystal",x:1050,y:250,config:{bright:10,dim:20,animation:{type:"pulse"}}}]})
    const {target,actor,state,zone}=c
    target.saveBonuses={dex:100,con:0}
    target.concentration={id:"focused"}
    assert.ok(c.cast())
    assert.ok(state.world.extinguished.has("flame"))
    assert.ok(!state.world.extinguished.has("crystal"))
    assert.ok(state.world.path(target,actor,5,state.combatants)[0].cost>5)
    c.phase("start",target)
    assert.ok(!target.conditions.some(x=>x.id==="prone"))
    assert.ok(!target.concentration)
    target.position.elevation=25
    assert.ok(!inside(state,zone(),target))
    actor.position.elevation=25
    assert.ok(state.world.canSee(actor,target))
})
test("Insect Plague is lightly obscured, only sight-based perception suffers",()=>{
    const c=scene("insect-plague")
    const {actor,target,state,sim}=c
    actor.passivePerception=16
    assert.ok(c.cast())
    assert.ok(state.world.canSee(actor,target))
    assert.equal(sim.perception(actor,target),11)
    actor.senses.blindsight=60
    assert.equal(sim.perception(actor,target),16)
})
test("Spirit Guardians halves speed only in the aura and spares creatures chosen on cast",()=>{
    const c=scene("spirit-guardians",{x:4})
    const {actor,target,state,sim,roller,roundStats}=c
    assert.ok(c.cast())
    const go=()=>sim.prepareMovementForAction(state,target,attack(5),roller,roundStats)
    target.movementSpent=15
    target.actionSlotsRemaining=0
    target.turnActionSpent=true
    go()
    assert.equal(target.position.x,4)
    target.team="party"
    const hp=target.currentHP
    c.phase("start",target)
    assert.ok(target.currentHP<hp)
    actor.position.x=12
    sim.moved(state,actor,roller,roundStats)
    target.team="enemy"
    go()
    assert.equal(target.position.x,7)
})

test("Cloudkill sinks at a changeLevel opening and never invents a path between floors",()=>{
    for(const open of [false,true]) {
        const regions=open ? [{id:"pit",levels:["base","cellar"],shapes:[{type:"rectangle",x:1000,y:200,width:100,height:100}],
            behaviors:[{type:"changeLevel",system:{movementActions:["climb"]}}]}] : []
        const c=scene("cloudkill",{regions,levels:[{id:"base",elevation:{bottom:0}},{id:"cellar",elevation:{bottom:-10,top:0}}]})
        assert.ok(c.cast())
        c.state.round++
        c.phase()
        const p=c.zone().zone.position
        assert.equal(p.levelId,open?"cellar":"base")
        assert.equal(p.elevation,open?-10:0)
    }
})

test("Gust turns for one bonus action, keeps its slot and concentration, and respects height",()=>{
    const c=scene("gust-of-wind")
    const {actor,target,state,sim,roller,roundStats,zone}=c
    assert.ok(c.cast())
    const follow=actor.actions.find(a=>a.srd?.follow)
    assert.equal(follow?.actionSlot,"bonus")
    const left=actor.spellSlots[2].value, focus=actor.concentration
    assert.equal(srdActionScore({...c,action:follow}),0)
    target.position.x=1
    target.position.y=10
    assert.ok(srdActionScore({...c,action:follow})>0)
    const turn=()=>sim.resolveTurnAction(state,actor,follow,roller,roundStats)
    assert.ok(turn())
    assert.equal(zone().zone.dy,1)
    assert.equal(turn(),false)
    assert.equal(actor.spellSlots[2].value,left)
    assert.equal(actor.concentration,focus)
    target.position.elevation=25
    c.phase("start",target)
    assert.equal(target.position.y,10)
    target.position.elevation=0
    c.phase("start",target)
    assert.equal(target.position.y,13)
    sim.endConcentration(state,actor)
    assert.ok(!actor.actions.includes(follow))
})

test("a shielded lantern rolls once on entry, not each movement in a gust",()=>{
    const flame=(id,x)=>({id,x,y:250,config:{bright:10,animation:{type:"torch"}},flags:{"rebreya-gen":{protectedFlame:true}}})
    const c=scene("gust-of-wind",{lights:[flame("low",350),flame("high",450)]})
    let n=0
    c.roller.rng=()=>n++ ? 0.9 : 0.1
    assert.ok(c.cast())
    assert.ok(c.state.world.extinguished.has("low"))
    assert.ok(!c.state.world.extinguished.has("high"))
    c.actor.position.x+=1
    c.phase("move")
    assert.equal(n,2)
    assert.equal(c.state.scene.lights[1].protectedFlame,true)
})

test("winds disperse a new cloud that intersects the beam and end its concentration but leave fire alone",()=>{
    for (const key of ["fog-cloud","wall-of-fire"]) {
        const c=scene("gust-of-wind",{enemy:[key]})
        assert.ok(c.cast())
        const {state,target,actor,sim,roller,roundStats}=c
        actor.immunities=["fire"]
        const action=target.actions.find(a=>a.srd?.key===key)
        assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
        assert.equal(!!target.concentration,key==="wall-of-fire",key)
        assert.ok(actor.concentration)
        assert.equal(!!state.srdZones.find(e=>e.key===key),key==="wall-of-fire")
    }
})

test("gas spreads around corners but a continuous wall protects the next room from damage and obscuration",()=>{
    for (const sealed of [true,false]) {
        const walls=[{id:"w",c:[900,0,900,sealed?1500:300],move:20,sight:20}]
        const c=scene("cloudkill",{walls})
        assert.ok(c.cast())
        const {target,state}=c
        target.position.x=10
        const v={...c.actor,position:{...target.position,x:11}}
        assert.equal(inside(state,c.zone(),target),!sealed)
        assert.equal(state.world.canSee(v,target),sealed)
        const hp=target.currentHP
        c.phase("start",target)
        assert.equal(target.currentHP===hp,sealed)
    }
})

test("destroy water removes damage in the cleared cube only, not an adjacent fire wall",()=>{
    const c=scene("cloudkill",{enemy:["create-or-destroy-water"]})
    const {state,target,sim,roller,roundStats}=c
    assert.ok(c.cast())
    const action=target.actions.find(a=>a.srd?.key==="create-or-destroy-water")
    assert.ok(sim.resolveTurnAction(state,target,action,roller,roundStats))
    assert.equal(inside(state,c.zone(),target),false)
    target.position.x+=4
    assert.equal(inside(state,c.zone(),target),true)
})

test("a protected lantern survives sleet, a fallen torch does not",()=>{
    const c=scene("sleet-storm",{x:10,lights:[{id:"lamp",x:1050,y:250,flags:{"rebreya-gen":{protectedFlame:true}},
        config:{bright:10,animation:{type:"flame"}}}]})
    assert.ok(c.cast())
    assert.ok(!c.state.world.extinguished.has("lamp"))
    c.target.light={flame:true,bright:10}
    c.phase("move",c.target)
    assert.ok(c.state.world.extinguished.has(c.target.id))
})

test("a stinking cloud takes one ordinary action, not every action or bonus",()=>{
    const c=scene("stinking-cloud")
    c.target.actionSlotsRemaining=2
    assert.ok(c.cast())
    c.phase("start",c.target)
    assert.equal(c.target.actionSlotsRemaining,1)
    assert.ok(!c.target.bonusSpent)
})

test("the first entry and end of a turn are different triggers, a second entry is not",()=>{
    const c=scene("insect-plague")
    const {target,phase}=c
    assert.ok(c.cast())
    const hp=target.currentHP
    const step=x=>{target.position.x=x;phase("move",target)}
    step(13)
    step(8)
    const hit=hp-target.currentHP
    assert.ok(hit>0)
    step(14)
    step(8)
    assert.equal(target.currentHP,hp-hit)
    phase("end",target)
    assert.equal(target.currentHP,hp-2*hit)
})

test("same-name guardian fields never stack damage, the stronger slot wins",()=>{
    const other=fighter("ally","party",["spirit-guardians"],{position:{x:2,y:3,elevation:0,levelId:"base"}})
    const c=scene("spirit-guardians",{x:4,extra:[other]})
    const {state,sim,target,roller,roundStats}=c
    assert.ok(c.cast())
    const action=other.actions.find(a=>a.srd?.key==="spirit-guardians")
    other.spellSlots[3].value=0
    assert.ok(sim.resolveTurnAction(state,other,action,roller,roundStats))
    assert.equal(state.srdZones.length,2)
    assert.equal(state.srdZones[1].level,4)
    const hp=target.currentHP
    c.phase("start",target)
    assert.equal(hp-target.currentHP,8)
    sim.endConcentration(state,other)
    c.phase("start",target)
    assert.equal(hp-target.currentHP,14)
})

test("guardians choose visible allies at cast and use necrotic damage for evil casters",()=>{
    const allies=[2,3].map(x=>fighter("ally"+x,"party",[],{position:{x,y:3,elevation:0,levelId:"base"}}))
    allies[1].hidden=true
    const c=scene("spirit-guardians",{x:4,extra:allies})
    c.actor.srd.evil=true
    c.target.immunities=["necrotic"]
    assert.ok(c.cast())
    allies[1].hidden=false
    for(const t of [...allies,c.target]) c.phase("start",t)
    assert.equal(allies[0].currentHP,120)
    assert.ok(allies[1].currentHP<120)
    assert.equal(c.target.currentHP,120)
})
