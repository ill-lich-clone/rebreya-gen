import test from "node:test"
import assert from "node:assert/strict"
import {prepare} from "./summon-fixture.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/targets.mjs"
import {extraplanar,kind} from "../../scripts/srd/core.mjs"
import {profileFor} from "../../scripts/srd/summon-catalog.mjs"
import {dismissible} from "../../scripts/srd/planes.mjs"
import {recognizedBy,detectionSpell} from "../../scripts/scene/detection.mjs"

const animals="conjure-animals", woods="conjure-woodland-beings", minor="conjure-minor-elementals"
const elemental="conjure-elemental", fey="conjure-fey", celestial="conjure-celestial"
const limits={1:2,2:1,4:.5,8:.25}

test("every legal group size scales with the slot and every body has real independent traits and identifiers",()=>{
    for(const [key,base,choices] of [
        [animals,3,["giant-elk","brown-bear","black-bear","wolf"]],
        [woods,4,["sea-hag","dryad","satyr","blink-dog"]],
        [minor,4,["gargoyle","magmin","ice-mephit","steam-mephit"]]
    ]) for(const slot of [base,base+1,base+2,8,9]) for(const [i,count] of [1,2,4,8].entries()) {
        const profile=choices[i]
        const c=prepare(key,{profile,count,slot})
        const label=[key,slot,profile].join(" ")
        assert.ok(c.finish(),label)
        const group=c.party()
        assert.equal(group.length,count*(1+Math.floor((slot-base)/2)),label)
        assert.equal(new Set(group.map(t=>t.id)).size,group.length)
        assert.equal(new Set(group.map(t=>t.actions[0])).size,group.length)
        assert.equal(new Set(group.map(t=>t.srd)).size,group.length)
        assert.ok(group.every(t=>t.summonProfile===profile && t.srd.identifier===profile && t.baseId===t.id && t.createdById===c.actor.id),label)
        assert.equal(c.actor.spellSlots[slot].value,0)
        assert.ok(group.every(t=>profileFor(t.summonProfile).cr<=limits[count]))
        if(key===animals) assert.ok(group.every(t=>extraplanar(t) && kind(t)==="beast" && dismissible(t) && recognizedBy(detectionSpell,t)))
    }
})

test("group decisions and profile draws vary by run index and are reproducible without consuming RNG on preview",()=>{
    const results=new Set(),sizes=new Set()
    for(let i=0;i<24;i++) {
        const signature=()=>{
            const c=prepare(animals,{seed:"season",runIndex:i})
            assert.ok(c.finish())
            const group=c.party()
            sizes.add(group.length)
            assert.ok([1,2,4,8].includes(group.length))
            const key=group[0].summonProfile
            assert.ok(group.every(t=>t.summonProfile===key))
            assert.ok(profileFor(key).cr<=limits[group.length])
            assert.ok(!profileFor(key).waterOnly)
            return [key,group.map(t=>[t.id,t.initiative,t.position])]
        }
        const first=signature()
        assert.deepEqual(first,signature())
        results.add(first[0])
    }
    assert.ok(results.size>4)
    assert.ok(sizes.size>=3)
    let draws=0
    const c=prepare(animals,{scene:{},rng:()=>{++draws;return .4}})
    for(let i=0;i<12;i++) {
        assert.ok(srdActionScore(c)>0)
        assert.ok(srdTargets(c).length)
    }
    assert.equal(draws,0)
    assert.ok(c.finish())
    assert.ok(draws>0)
})

test("unsupported combinations do not silently substitute a wolf, break concentration, reveal the mage or charge a slot",()=>{
    for(const [key,profile,count,slot] of [
        [animals,"brown-bear",8,3],[animals,"satyr",1,3],[animals,"swarm-of-spiders",1,3],
        [animals,"wolf",3,3],[woods,"wolf",1,4],[minor,"fire-elemental",1,4],
        [celestial,"unicorn",1,8],[elemental,"invisible-stalker",1,5],
        [fey,"tyrannosaurus-rex",1,7],[animals,"unknown",1,3]
    ]){
        const c=prepare(key,{profile,count,slot,scene:{}})
        c.actor.hidden=true
        c.actor.concentration={id:"old"}
        assert.deepEqual(srdTargets(c),[],profile)
        assert.equal(srdActionScore(c),0)
        assert.ok(!c.cast())
        assert.equal(c.actor.spellSlots[slot].value,1)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.actor.concentration.id,"old")
        assert.ok(c.actor.hidden)
        assert.equal(c.party().length,0)
    }
})

test("a one-minute summons commits exactly once on completion, never on interruption or on a preview",()=>{
    for(const [key,profile,slot,kindName] of [
        [celestial,"unicorn",9,"celestial"],[fey,"giant-ape",7,"fey"],
        [fey,"green-hag",6,"fey"],[elemental,"invisible-stalker",6,"elemental"]
    ]){
        const c=prepare(key,{profile,slot})
        assert.equal(c.action.srd.castTurns,10)
        for(let i=0;i<9;i++){
            assert.ok(c.cast())
            assert.ok(!c.cast())
            assert.equal(c.party().length,0)
            assert.equal(c.actor.spellSlots[slot].value,1)
            c.next()
        }
        assert.ok(c.cast())
        assert.equal(c.party().length,1)
        assert.equal(kind(c.party()[0]),kindName)
        assert.equal(c.party()[0].summonProfile,profile)
        assert.equal(c.actor.spellSlots[slot].value,0)
        const d=prepare(key,{profile,slot})
        assert.ok(d.cast())
        d.sim.endConcentration(d.state,d.actor)
        assert.equal(d.actor.spellSlots[slot].value,1)
        assert.equal(d.actor.srdCasting,undefined)
        assert.equal(d.party().length,0)
    }
})

test("impossible footprints and water-only species are rejected before choice, including low ceilings",()=>{
    for(const [profile,scene] of [["giant-elk",{ceiling:5}],["reef-shark",{}]]) {
        const c=prepare(animals,{profile,scene,count:1})
        assert.equal(srdTargets(c).length,0,profile)
        assert.ok(!c.cast())
        assert.equal(c.actor.spellSlots[3].value,2)
    }
    const wet=prepare(animals,{profile:"reef-shark",scene:{regions:[{id:"ocean",flags:{"rebreya-gen":{water:{depth:20,surface:15}}},
        shapes:[{type:"rectangle",x:400,y:0,width:1000,height:1000}]}]},count:1})
    assert.ok(wet.cast())
    assert.ok(wet.state.world.waterAt(wet.party()[0]))
    const c=prepare(animals,{scene:{},count:1,rng:()=>.9})
    const original=c.state.world.placement
    c.state.world.placement=(t,...args)=>t.size.width<=1?original(t,...args):()=>false
    assert.ok(c.cast())
    assert.equal(c.party().length,1)
    assert.ok(c.party()[0].size.width<=1)
})

test("an elemental needs an appropriate 10-foot source and an unoccupied nearby space, not an invented bonfire",()=>{
    const c=prepare(elemental,{scene:{},element:"fire",profile:"fire-elemental"})
    assert.equal(srdTargets(c).length,0)
    const source=(width,top)=>({id:"heat",elevation:{bottom:0,top},flags:{"rebreya-gen":{element:"fire"}},
        shapes:[{type:"rectangle",x:300,y:300,width,height:200}]})
    for (const [width,top] of [[100,10],[200,5]]) {
        const r=prepare(elemental,{scene:{regions:[source(width,top)]},element:"fire",profile:"fire-elemental"})
        assert.ok(!r.cast())
    }
    const d=prepare(elemental,{scene:{regions:[source(200,10)]},element:"fire",profile:"fire-elemental"})
    assert.ok(d.finish())
    const summoned=d.party()[0]
    assert.equal(summoned.srd.elementalKind,"fire")
    assert.ok(d.state.world.distance(summoned,{position:{x:3,y:3,levelId:"base"},size:{width:2,height:2}})<=10)
    const no=prepare(elemental,{scene:{ceiling:5},element:"air"})
    assert.ok(!no.cast())
    const open=prepare(elemental,{scene:{},element:"air"})
    assert.ok(open.finish())
    assert.equal(open.party()[0].srd.elementalKind,"air")
})

test("range limits the place, not the opposing creature, even while a minute-long cast is in progress",()=>{
    const c=prepare(animals,{scene:{x:14},profile:"wolf",count:8})
    assert.ok(c.sim.distance(c.state,c.actor,c.target)>60)
    assert.ok(c.cast())
    for (const t of c.party()) assert.ok(c.sim.distance(c.state,c.actor,t)<=60)
    const d=prepare(elemental,{scene:{x:11},element:"air"})
    assert.ok(d.cast())
    d.target.position.x=22
    for (let n=1;n<10;n++) {d.next();assert.ok(d.cast(),String(n))}
    assert.equal(d.party().length,1)
    assert.equal(d.actor.spellSlots[5].value,1)
})
test("a watery centre alone cannot fit a Huge aquatic creature",()=>{
    const regions=[{id:"pool",flags:{"rebreya-gen":{water:{depth:20,surface:20}}},
        shapes:[{type:"rectangle",x:500,y:0,width:100,height:1200}]}]
    const c=prepare(fey,{profile:"giant-shark",scene:{regions}})
    assert.ok(!c.cast())
    assert.equal(c.actor.spellSlots[6].value,1+1)
    const full=structuredClone(regions)
    full[0].shapes[0].width=300
    const d=prepare(fey,{profile:"giant-shark",scene:{regions:full}})
    assert.ok(d.finish())
    assert.equal(d.party()[0].position.x,5)
})
test("a blocked near patch of fire does not rule out the visible part of the same volume",()=>{
    const regions=[{id:"flames",elevation:{bottom:0,top:10},flags:{"rebreya-gen":{element:"fire"}},
        shapes:[{type:"rectangle",x:300,y:200,width:200,height:1000}]}]
    const walls=[{id:"near",move:20,sight:20,c:[300,0,300,450]}]
    const c=prepare(elemental,{profile:"fire-elemental",element:"fire",scene:{regions,walls}})
    c.target.position.y=11
    assert.ok(c.state.world.canSee(c.actor,c.target))
    assert.ok(c.finish())
    assert.equal(c.party().length,1)
    assert.ok(c.party()[0].position.y>=4)
})

test("Minions of Chaos uses its own daily grant and one pact slot after ten actions",async()=>{
    const {setup}=await import("./duel.mjs")
    const c=setup(["minions-of-chaos"])
    const {actor,action,sim,state}=c
    const remaining=()=>actor.pools["uses:minions-of-chaos"]
    assert.equal(action.srd.key,"conjure-elemental")
    action.srd.summonProfile="air-elemental"
    actor.spellSlots[5].pact={max:2,value:2}
    for (let i=1;i<=10;i++) {
        state.round=state.srdTurn=i
        actor.actionSlotsRemaining=1
        actor.turnSpellCast={}
        actor.turnActionSpent=false
        assert.ok(sim.resolveTurnAction(state,actor,action,c.roller,c.roundStats))
        assert.equal(remaining(),i===10?0:1)
        assert.equal(actor.spellSlots[5].pact.value,i===10?1:2)
        assert.equal(state.combatants.length,i===10?3:2)
    }
    assert.equal(state.combatants[2].summonProfile,"air-elemental")
    assert.equal(sim.isActionAvailable(action,state.options,actor),false)
})

test("a flooded room needs a full ten feet of air above water, even when spell range reaches the floor",()=>{
    const regions=[{id:"flood",flags:{"rebreya-gen":{water:{depth:20,surface:20}}},
        shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]
    for (const ceiling of [20,29]) {
        const c=prepare(elemental,{scene:{regions,ceiling},element:"air",profile:"air-elemental"})
        const slot=c.actor.spellSlots[5].value
        assert.ok(!c.cast())
        assert.equal(c.actor.spellSlots[5].value,slot)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.ok(!c.actor.concentration && !c.actor.srdCasting)
    }
    const open=prepare(elemental,{scene:{regions,ceiling:30},element:"air",profile:"air-elemental"})
    assert.ok(open.finish())
    const [air]=open.party()
    assert.equal(air.position.elevation,20)
    assert.ok(air.flying && !open.state.world.waterAt(air))
    const wet=prepare(elemental,{scene:{regions,ceiling:20},profile:"water-elemental"})
    assert.ok(wet.finish())
    assert.ok(wet.state.world.waterAt(wet.party()[0]).full)
})

test("water across only part of the required cube still rules out that part of a low room",()=>{
    const regions=[{id:"pool",flags:{"rebreya-gen":{water:{depth:5,surface:5}}},
        shapes:[{type:"rectangle",x:0,y:0,width:1500,height:1500}]}]
    const c=prepare(elemental,{scene:{regions,ceiling:10},element:"air",profile:"air-elemental"})
    assert.ok(c.finish())
    assert.ok(c.party()[0].position.x>=15)
})

test("a surface marked as water without a water behaviour still occupies the full source volume",()=>{
    const regions=[{id:"deep",elevation:{bottom:0,top:20},flags:{"rebreya-gen":{element:"water"}},
        shapes:[{type:"rectangle",x:0,y:0,width:2400,height:1500}]}]
    const c=prepare(elemental,{scene:{regions,ceiling:20},element:"air",profile:"air-elemental"})
    assert.ok(!c.cast())
})

test("readiness describes the implemented summon mechanics while keeping creature-card gaps separate",async()=>{
    const {srdSources,describeSrdItem}=await import("../../scripts/srd/effects.mjs")
    for (const key of ["conjure-animals","conjure-fey","conjure-minor-elementals","conjure-woodland-beings",
        "conjure-elemental","conjure-celestial","animate-objects","animate-dead","minions-of-chaos"]) {
        const info=describeSrdItem(srdSources.find(s=>s.key===key))
        assert.equal(info.status,"active",key)
        assert.doesNotMatch(info.reason,/заранее выбранные|один зомби|нет повторного|упрощения/i)
    }
})

test("only usable immediate damage displaces a long summon for a caster with no attacks",async()=>{
    const {fighter}=await import("./duel.mjs")
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    const c=prepare(celestial,{profile:"unicorn",slot:9})
    c.state.options.maxRounds=10
    const ranked=alt=>{
        c.actor.actions=[c.action,alt]
        return srdActionScore(c)
    }
    const spells=fighter("source","party",["sacred-flame","cure-wounds","magic-missile"]).actions
    const spell=k=>spells.find(a=>a.srd?.key===k)
    const raw=type=>new CombatActionModel({type,name:type,saveDC:15,damageFormula:"8",range:60})
    for(const a of [raw("save"),raw("damage"),spell("sacred-flame")]){
        assert.ok(a.executable)
        assert.equal(ranked(a),0,a.name)
        a.disabled=true
        assert.ok(ranked(a)>0,a.name)
        a.disabled=false
        a.actionSlot="bonus"
        assert.ok(ranked(a)>0,a.name)
    }
    assert.ok(ranked(spell("cure-wounds"))>0)
    assert.ok(ranked(c.action.clone())>0)
    const none=new CombatActionModel({type:"save",condition:"prone",range:60})
    assert.ok(none.executable)
    assert.equal(none.averageDamage,0)
    assert.ok(ranked(none)>0)
    const missile=spell("magic-missile")
    assert.equal(ranked(missile),0)
    missile.costs=[{key:"missing",cost:1,remaining:0}]
    assert.ok(ranked(missile)>0)
})
