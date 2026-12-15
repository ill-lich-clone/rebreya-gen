import test from "node:test"
import assert from "node:assert/strict"
import {power,dice} from "./monster-powers-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {canSee,has} from "../../scripts/srd/core.mjs"

test("Relentless saves a boar once, even on a crit, with a threshold per species and per copy",()=>{
    for (const [key,limit] of [["boar",7],["giant-boar",10]]) {
        const fight=()=>{
            const c=power(key,"",{x:3})
            const {actor,target,sim,state,roundStats}=c
            actor.currentHP=2
            const hit=n=>sim.applyDamage(state,target,actor,attack(5),n,roundStats,{critical:true,roller:c.roller})
            return {actor,hit}
        }
        const a=fight(),b=fight()
        a.hit(limit)
        assert.equal(a.actor.currentHP,1,key)
        assert.equal(a.actor.resourceUses.relentless,1)
        a.hit(1)
        assert.equal(a.actor.currentHP,0)
        b.hit(limit+1)
        assert.equal(b.actor.currentHP,0)
        assert.ok(!b.actor.resourceUses.relentless)
    }
})

test("a sure-footed beast has advantage only against a Strength or Dexterity save to fall prone",()=>{
    for (const key of ["goat","giant-goat","mule"]) {
        const {actor,sim,state}=power(key,"")
        const mode=(ability,options)=>sim.saveRollMode(actor,ability,state,options).advantage
        assert.equal(mode("str",{knockProne:true}),true,key)
        assert.equal(mode("dex",{action:{conditionPayload:{id:"prone"}}}),true)
        assert.ok(!mode("str",{}))
        assert.ok(!mode("wis",{knockProne:true}))
        state.options.useAdvantage=false
        assert.ok(!mode("str",{knockProne:true}))
    }
})

test("blood frenzy improves a melee attack against a wounded enemy only",()=>{
    const {actor,target,sim,state}=power("giant-shark","",{x:5})
    const a=actor.actions.find(a=>a.type==="attack"),other=attack()
    target.AC=17
    const chance=()=>sim.estimatedAttackChance(state,actor,target,a,false)
    const normal=chance(),ranged=sim.estimatedAttackChance(state,actor,target,other,true)
    target.currentHP--
    assert.ok(chance()>normal)
    assert.equal(sim.estimatedAttackChance(state,actor,target,other,true),ranged)
    state.options.useAdvantage=false
    assert.equal(chance(),normal)
})

test("Flyby avoids the reaction only for an owl that leaves reach flying",()=>{
    const leave=flying=>{
        const {actor,target,sim,state,roundStats}=power("owl","",{x:2})
        actor.flying=flying
        target.actions=[attack(5)]
        sim.resolveOpportunityAttacks(state,actor,actor.position,{...actor.position,x:0},dice(.8),roundStats)
        return target.reactionUsed || target.reactionSpent || Object.keys(target.actionUses).length
    }
    assert.ok(leave(false))
    assert.ok(!leave(true))
})

test("hearing, scent and sight affect passive Perception once and cannot hear through Silence",()=>{
    const c=power("owl","",{x:4})
    const {sim,actor,target}=c
    const base=10+actor.srd.skills.prc.total
    assert.equal(sim.perception(actor,target),base+5)
    actor.conditions.push({id:"blinded"})
    assert.equal(sim.perception(actor,target),base+5)
    actor.srdSilenced=true
    assert.equal(sim.perception(actor,target),base)
    const w=power("wolf","")
    w.actor.conditions.push({id:"deafened"})
    assert.equal(w.sim.perception(w.actor,w.target),15+w.actor.srd.skills.prc.total)
})

test("a bat loses echolocation while deafened or in Silence, an invisible stalker stays unseen after an attack",()=>{
    const c=power("bat","",{globalLight:false})
    const {actor,target,state}=c
    assert.ok(canSee(c,actor,target))
    actor.conditions.push({id:"deafened"})
    assert.ok(!canSee(c,actor,target))
    actor.conditions=[]
    actor.srdSilenced=true
    assert.ok(!canSee(c,actor,target))
    actor.srdSilenced=false
    assert.ok(state.world.canSee(actor,target))
    const s=power("invisible-stalker","",{x:3})
    const a=s.actor.actions.find(a=>a.type==="attack" && !a.components.length)
    assert.ok(!s.state.world.canSee(s.target,s.actor))
    s.sim.resolveAttackDamage(s.state,s.actor,s.target,a,dice(.65),s.roundStats)
    assert.ok(!s.state.world.canSee(s.target,s.actor))
    s.target.senses={truesight:30}
    assert.ok(s.state.world.canSee(s.target,s.actor))
})

test("a fire elemental, azer and giant fire beetle light up their own squares and follow the token",()=>{
    for (const [name,r] of [["fire-elemental",30],["azer-sentinel",10],["giant-fire-beetle",10]]) {
        const {actor,state}=power(name,"",{x:10,globalLight:false})
        const at=x=>state.world.illumination({position:{...actor.position,x},size:actor.size})
        assert.equal(at(1),"bright",name)
        assert.equal(at(1+r/5),"bright")
        assert.equal(at(2+r/5),"dim")
        assert.equal(at(2+2*r/5),"dark")
        actor.position.x=16
        assert.equal(at(1),"dark")
        actor.excluded=actor.dead=true
        assert.equal(at(16),"dark")
        assert.equal(state.scene.lights?.length||0,0)
    }
})

test("the dexterity save in Grease and Sleet Storm uses Sure-Footed",async()=>{
    const {zoneTrigger}=await import("../../scripts/srd/actions.mjs")
    for (const key of ["grease","sleet-storm"]) {
        const c=power("goat","")
        let advantage=false
        const roller=dice(.6)
        roller.d20=mode=>{advantage=mode.advantage;return 18}
        const action={name:key,srd:{key},tags:["spell"],saveDC:14}
        zoneTrigger({...c,actor:c.target,key,action,rule:{ability:"dex"},roller,event:()=>0},{key,action,zone:{position:c.target.position}},c.actor,"start")
        assert.ok(advantage)
    }
})

test("Web Sense pinpoints an invisible creature on the same intact web, without granting sight",async()=>{
    const {webShape,webCell}=await import("../../scripts/scene/web.mjs")
    const {body}=await import("../../scripts/scene/geometry.mjs")
    const {actor,target,state}=power("spider","",{x:4})
    const {world}=state
    const web=(x,radius=10)=>{
        const zone={kind:"difficultTerrain",position:{...actor.position,x},radius}
        zone.web=webShape(state,zone)
        return zone
    }
    const common=web(3)
    target.invisible=true
    const sense=()=>world.canSense(actor,target)
    assert.ok(actor.srd.monster.webSense && !sense())
    world.setZones([web(1,5),web(4,5)])
    assert.ok(!sense())
    world.setZones([common])
    assert.ok(sense() && !world.canSee(actor,target))
    target.hidden=true
    assert.ok(!sense())
    target.hidden=false
    target.position.elevation=10
    assert.ok(!sense())
    target.position.elevation=0
    const cell=webCell(common.web,body(world.grid,target))
    assert.ok(cell>=0 && sense())
    common.web.holes[cell]=true
    assert.ok(!sense())
    common.web.holes[cell]=false
    assert.ok(sense())
    world.setZones([])
    assert.ok(!sense())
})

test("the invisible stalker's natural condition is identical on a raw Actor, a summoned copy and a battle clone",async t=>{
    const {existsSync}=await import("node:fs")
    const {packDirectory}=await import("../heroes/srd-fixture.mjs")
    if (!existsSync(packDirectory)) return t.skip("No dnd5e packs")
    const {monster}=await import("./monster-fixture.mjs")
    const raw=await monster("Invisible Stalker")
    const c=power("invisible-stalker","")
    assert.ok(raw.conditions.some(c=>c.id==="invisible" && c.innate))
    assert.deepEqual(c.actor.conditions,raw.conditions)
    assert.deepEqual(c.actor.cloneForRun().conditions,raw.conditions)
})

test("Web Sense loses contact across a completely burnt strip, not across a single hole",async()=>{
    const {webShape,burnWebCell}=await import("../../scripts/scene/web.mjs")
    const {actor,target,state}=power("spider","",{x:4})
    const zone={kind:"difficultTerrain",position:{...actor.position,x:3},radius:10}
    const web=zone.web=webShape(state,zone)
    target.invisible=true
    state.world.setZones([zone])
    const sense=()=>state.world.canSense(actor,target)
    assert.ok(sense())
    burnWebCell(web,1)
    assert.ok(sense())
    for(let i=1;i<web.size;i++) burnWebCell(web,1+web.size*i)
    assert.ok(!sense())
})

test("a vertical web has no layer behind the actual wall through which to reconnect",async()=>{
    const {sameWeb,webCell,burnWebCell}=await import("../../scripts/scene/web.mjs")
    const anchor={x:0,y:0,elevation:10,levelId:"base"}
    const web={size:4,feet:5,anchor,wall:{range:5,dx:5,dy:0},holes:[]}
    const a={...anchor,x:1,y:-1},b={...a,y:1}
    assert.ok(sameWeb(web,a,b))
    for (const elevation of [5,10,15,0]) {
        assert.ok(sameWeb(web,a,b))
        burnWebCell(web,webCell(web,{...a,y:0,elevation}))
    }
    assert.ok(!sameWeb(web,a,b))
})
