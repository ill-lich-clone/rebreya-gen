import assert from "node:assert/strict"
import {check,item} from "./device-fixture.mjs"
import {checkMode} from "../../scripts/srd/checks.mjs"
import {imported,trial,opponent} from "../../tools/combat-origin-context.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter,travelStep,changeDoor,observe} from "../../scripts/combat/scene-combat.mjs"

const boots="boots-of-elvenkind",eyes="eyes-of-the-eagle",bat="cloak-of-the-bat"
const cloak="cloak-of-elvenkind",manta="cloak-of-the-manta-ray"

function read(keys,change=()=>{}) {
    const items=keys.map((k,i)=>({...item(k),id:"item"+i}))
    for (const source of items) change(source)
    const doc={type:"character",id:"pc",name:"Hero",items,system:{details:{level:5},attributes:{
        hp:{value:30,max:35},prof:3,ac:{calc:"default"},movement:{walk:30,units:"ft"}}}}
    const before=JSON.stringify(doc),actor=imported(doc)
    assert.equal(JSON.stringify(doc),before)
    return actor
}
function stage(keys,{change,bright=false,water=false,door=false,wall=false,actor=read(keys,change)}={}) {
    const watch=opponent("watch",4,2)
    const ctx=trial(actor,[watch]),{sim,state,target,roller,roundStats}=ctx
    actor.position={x:1,y:2,levelId:"base",elevation:0}
    actor.srd.features["cunning-action"]=true
    actor.movementSpent=0
    target.position={x:9,y:2,levelId:"base",elevation:0}
    watch.position={x:4,y:2,levelId:"base",elevation:0}
    target.start=true
    const scene=captureScene({id:"watch",width:1200,height:600,levels:[{id:"base",elevation:{bottom:0,top:100}}],
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:bright,bright:true}},
        walls:wall||door?[{id:"entry",move:20,sight:20,sound:20,c:[300,0,300,600],door:door?1:0,ds:0}]:[],
        regions:water?[{id:"pool",flags:{"rebreya-gen":{water:{depth:40,surface:10}}},
            shapes:[{type:"rectangle",x:0,y:0,width:1200,height:600}]}]:[]})
    startEncounter(sim,state,scene)
    const step=()=>travelStep(sim,state,actor,{x:2,y:2,levelId:"base",elevation:0,cost:5},roller,roundStats,()=>30)
    return {...ctx,watch,step}
}

check("elven boots silence real footsteps before a dark watch, keeping combat, signals and a door audible",()=>{
    const plain=stage([])
    assert.ok(!plain.watch.engaged && plain.step() && plain.watch.engaged)
    for(const cause of ["noise","door","signal","forced"]) {
        const c=stage([boots],{door:cause==="door",change:i=>i.system.attuned=false})
        assert.ok(!c.watch.engaged && c.step())
        assert.ok(!c.watch.engaged,cause)
        if (cause==="door") assert.ok(changeDoor(c.sim,c.state,c.actor,"entry",true))
        if (cause==="noise") observe(c.sim,c.state,c.actor,30)
        if (cause==="signal") observe(c.sim,c.state,c.actor,60,true)
        if (cause==="forced") c.sim.moved(c.state,c.actor,c.roller,c.roundStats,5)
        assert.ok(c.watch.engaged,cause)
    }
    const swim=stage([boots],{water:true})
    assert.ok(swim.step() && swim.watch.engaged)
    const lit=stage([boots])
    lit.watch.senses.darkvision=10
    assert.ok(lit.step() && lit.watch.engaged)
})

function hide(c,d20=18) {
    let mode
    c.roller.d20=m=>{mode=m;return d20}
    const hidden=c.sim.tryHide(c.state,c.actor,c.roller)
    return {mode,hidden}
}

check("silently approaching grants a real Hide advantage only when allowed and pays for Cunning Action",()=>{
    const still=stage([boots])
    assert.ok(!hide(still).mode.advantage)
    const seen=stage([boots,bat],{bright:true})
    assert.ok(seen.step())
    assert.ok(!hide(seen).hidden && !seen.actor.bonusSpent)
    for (const variant of ["silence","mail","off","bat"]) {
        const c=stage([variant==="bat"?bat:boots])
        if (variant!=="bat") assert.ok(c.step())
        c.actor.srd.noisyArmor=variant==="mail"
        c.state.options.useAdvantage=variant!=="off"
        const {hidden,mode}=hide(c)
        assert.ok(hidden && c.actor.bonusSpent && c.actor.actionSlotsRemaining===1)
        assert.equal(!!mode.advantage,variant!=="off",variant)
        assert.equal(!!mode.disadvantage,variant==="mail",variant)
        assert.equal(!!checkMode(c,c.actor,"dex",{skill:"acr"}).advantage,false)
        assert.equal(!!checkMode(c,c.actor,"dex",{skill:"ste"}).advantage,variant==="bat")
    }
    const moving=stage([boots])
    moving.target.srd={monster:{keen:{hearing:true}}}
    assert.equal(moving.sim.perception(moving.target,moving.actor),15)
    assert.ok(moving.step())
    assert.equal(moving.sim.perception(moving.target,moving.actor),10)
    moving.target.srd.monster.keen.smell=true
    assert.equal(moving.sim.perception(moving.target,moving.actor),15)
})

check("the eyes of the eagle need actual sight, ignoring blindsight, cover, darkness and unrelated checks",()=>{
    for (const variant of ["light","dark","blind","wall","blindsight","keen","off"]) {
        const c=stage([eyes],{bright:!["dark","blindsight"].includes(variant),wall:variant==="wall"})
        if (variant==="blind") c.actor.conditions.push({id:"blinded"})
        if (variant==="blindsight") c.actor.senses.blindsight=60
        if (variant==="keen") c.actor.srd.monster={keen:{sight:true}}
        c.state.options.useAdvantage=variant!=="off"
        const base=c.actor.passivePerception ?? 10+c.actor.srd.skills.prc.total
        const bonus=variant==="light" || variant==="keen"
        assert.equal(c.sim.perception(c.actor,c.target,c.state.options),base+(bonus?5:0),variant)
        const vision=activity=>checkMode(c,c.actor,"wis",{skill:"prc",activity,subject:c.target})
        assert.equal(!!vision("sight").advantage,bonus,variant)
        assert.ok(!vision("hearing").advantage)
    }
})

const hood=c=>c.actor.actions.find(a=>a.srd?.key==="adjust-hood")
const score=async c=>{
    const {srdActionScore}=await import("../../scripts/srd/effects.mjs")
    return srdActionScore({...c,action:hood(c)})
}
function ready(a) {
    a.actionSlotsRemaining=1
    a.turnActionSpent=false
    a.turnSpellCast={}
    a.bonusSpent=false
}

check("the elven cloak toggles with an action and helps Hide but cannot make a visible creature vanish",async()=>{
    const c=stage([cloak])
    const a=hood(c)
    assert.ok(a)
    assert.equal(a.actionSlot,"action")
    assert.ok((await score(c))>0)
    assert.ok(!hide(c).mode.advantage)
    ready(c.actor)
    c.actor.sneaking=true
    const pools=JSON.stringify(c.actor.pools)
    assert.ok(c.cast(a))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.ok(c.actor.sneaking)
    assert.ok(!c.watch.engaged)
    assert.ok(!c.cast(a))
    assert.equal(await score(c),0)
    assert.ok(hide(c).mode.advantage)
    assert.ok(!checkMode(c,c.actor,"dex",{skill:"ste",activity:"move"}).advantage)
    ready(c.actor)
    assert.ok(c.cast(a))
    assert.ok(!hide(c).mode.advantage)
    assert.equal(JSON.stringify(c.actor.pools),pools)
    const lit=stage([cloak],{bright:true})
    assert.equal(await score(lit),0)
    assert.ok(lit.cast(hood(lit)))
    assert.ok(!hide(lit).hidden)
})

check("camouflage affects only vision, does not stack and is cancelled by the eyes of the eagle",()=>{
    for(const variant of ["normal","eyes","keen","hearing","smell","off","blind","wall"]) {
        const c=stage([cloak],{bright:true,wall:variant==="wall"})
        const {target:t,sim,actor,state}=c
        const read=()=>sim.perception(t,actor,state.options)
        t.passivePerception=12
        t.srd={monster:{keen:{}},wards:{}}
        if (variant==="eyes") t.srd.wards.eagleEyes=true
        if (variant==="keen") t.srd.monster.keen.sight=true
        if (variant==="hearing" || variant==="smell") t.srd.monster.keen[variant]=true
        if (variant==="blind") t.conditions.push({id:"blinded"})
        if (variant==="off") state.options.useAdvantage=false
        assert.ok(c.cast(hood(c)))
        const other=variant==="hearing" || variant==="smell"
        assert.equal(read(),variant==="normal"?7:other?17:12,variant)
        const mode=checkMode(c,t,"wis",{skill:"prc",subject:actor,activity:"sight"})
        assert.equal(!!mode.disadvantage,!["off","wall","blind"].includes(variant))
        assert.ok(!checkMode(c,t,"wis",{skill:"prc",subject:actor,activity:"hearing"}).disadvantage)
    }
})

check("the manta hood grants actual respiration and swim speed, taking one action if it was down, with no cost to restore a prior state",async()=>{
    const {aquaticRespiration,waterSpeed}=await import("../../scripts/scene/water.mjs")
    const {detach,attach}=await import("../../scripts/srd/core.mjs")
    const {transform}=await import("../../scripts/srd/forms.mjs")
    const c=stage([manta],{water:true,change:i=>i.system.attuned=false})
    const {actor,sim,state}=c
    assert.ok(!aquaticRespiration(actor))
    assert.equal(waterSpeed(actor),30)
    assert.equal(await score(stage([manta])),0)
    const action=hood(c)
    actor.srdBreath={left:0,reserve:1}
    state.options.useTacticalVariance=false
    assert.ok(sim.chooseAction(state,actor)===action)
    assert.ok(c.cast(action))
    assert.equal(actor.actionSlotsRemaining,0)
    assert.ok(aquaticRespiration(actor))
    assert.equal(waterSpeed(actor),60)
    assert.ok(!actor.srdBreath)
    assert.equal(await score(c),0)
    const slow=attach({...c,actor:c.target,action:{id:"slow",srd:{key:"slow"},tags:["spell"]}},actor)
    assert.equal(waterSpeed(actor),30)
    const form={...c,key:"polymorph",action:{id:"shape",name:"Shape",tags:["spell"],spellLevel:4,srd:{key:"polymorph"}},rule:{rounds:10}}
    assert.ok(transform(form,actor))
    assert.ok(!actor.srd.wards?.mantaUp)
    assert.ok(!c.cast(action))
    detach(c,actor.srdEffects.find(e=>e.key==="polymorph"))
    assert.ok(aquaticRespiration(actor))
    assert.equal(waterSpeed(actor),30)
    detach(c,slow)
    assert.equal(waterSpeed(actor),60)
    ready(actor)
    assert.ok(c.cast(action))
    assert.equal(waterSpeed(actor),30)
    assert.ok(!aquaticRespiration(actor))
    const fast=stage([manta],{water:true})
    fast.actor.movement.swim=80
    assert.ok(fast.cast(hood(fast)))
    assert.equal(waterSpeed(fast.actor),80)
    ready(fast.actor)
    assert.ok(fast.cast(hood(fast)))
    assert.equal(waterSpeed(fast.actor),80)
})

check("all five sources require actual worn equipment, accept a Main purchase and merge on a body change",async()=>{
    const {detach}=await import("../../scripts/srd/core.mjs")
    const {transform}=await import("../../scripts/srd/forms.mjs")
    for(const [key,flag] of [[boots,"silentSteps"],[eyes,"eagleEyes"],[bat,"batStealth"],[cloak,"elvenHood"],[manta,"mantaHood"]]) {
        const needs=key!==boots && key!==manta
        const withHood=key===cloak || key===manta
        const a=read([key,key],g=>{
            g.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"t",rowId:"r",sourceUuid:g._stats.compendiumSource}},
                "rebreya-gen":{hoodUp:true}}
            g.name="Перевод"
            g.system.identifier="translated"
            g.system.attuned=needs
            delete g._stats
        })
        const actor=a.cloneForRun()
        assert.ok(actor.srd.wards?.[flag],key)
        assert.equal(actor.actions.filter(t=>t.srd?.key==="adjust-hood").length,Number(withHood))
        const up=key===cloak?"elvenUp":"mantaUp"
        if (withHood) {
            assert.ok(actor.srd.wards[up])
            assert.ok(!a.srd.wards[up])
            const copy=a.cloneForRun()
            assert.ok(copy.srd.wards[up])
            const c=trial(copy)
            assert.ok(c.cast(hood(c)))
            assert.ok(!copy.srd.wards[up] && actor.srd.wards[up])
        }
        const c=trial(actor)
        const form={...c,key:"polymorph",action:{id:"shape",name:"Shape",tags:["spell"],spellLevel:4,srd:{key:"polymorph"}},rule:{rounds:10}}
        assert.ok(transform(form,actor))
        assert.ok(!actor.srd.wards?.[flag])
        detach(c,actor.srdEffects.find(e=>e.key==="polymorph"))
        assert.ok(actor.srd.wards?.[flag])
        if (withHood) assert.ok(actor.srd.wards[up])
        for(const off of [g=>delete g._stats,g=>g.system.source.rules="2024",g=>g.system.identified=false,
            g=>g.system.equipped=false,g=>g.system.quantity=0,g=>g.type="loot",
            g=>g.system.magicAvailable=false,g=>g.system.type.value="wand",g=>g._stats.compendiumSource="Item.broken",
            ...(needs?[g=>g.system.attuned=false]:[]),...(withHood?[g=>g.system.activities.dnd5eactivity000.disabled=true,
                g=>g.system.activities.dnd5eactivity000.activation.type="bonus",
                g=>g.system.activities.dnd5eactivity000.consumption.targets.push({type:"itemUses",value:"1"})]:[])]) {
            const actor=read([key],off)
            assert.ok(!actor.srd.wards?.[flag] && !hood({actor}),key+" "+off)
        }
    }
})

check("step advantage expires before the next action and a new quiet step does not silence a dragged companion",async()=>{
    const c=stage([boots])
    assert.ok(c.step())
    const {sim,actor,state,roller,roundStats}=c
    const mode=()=>checkMode(c,actor,"dex",{skill:"ste",activity:"hide"})
    assert.ok(mode().advantage)
    sim.takeTurn=()=>{assert.ok(!mode().advantage);return true}
    assert.ok(sim.runTurn(state,actor,roller,roundStats))
    const moving=stage([boots])
    const carried=opponent("carried",0,2)
    carried.team="party"
    carried.position={x:0,y:2,levelId:"base",elevation:0}
    carried.engaged=true
    moving.state.combatants.push(carried)
    const {attachWorld}=await import("../../scripts/combat/scene-combat.mjs")
    attachWorld(moving.state,carried)
    moving.watch.position={x:2,y:3,levelId:"base",elevation:0}
    moving.state.world.setTokens(moving.state.combatants)
    moving.actor.srdHold={target:carried}
    assert.ok(!moving.watch.engaged && moving.step())
    assert.equal(carried.position.x,1)
    assert.ok(moving.watch.engaged)
})

check("the raised original takes priority among duplicate cloaks even in reverse order",()=>{
    for (const key of [manta,cloak]) for (const up of ["item0","item1"]) {
        const actor=read([key,key],i=>i.flags={"rebreya-gen":{hoodUp:i.id===up}}).cloneForRun()
        assert.ok(actor.srd.wards[key===cloak?"elvenUp":"mantaUp"],key+" "+up)
        assert.equal(hood({actor}).sourceId,up)
        assert.equal(actor.actions.filter(a=>a.srd?.key==="adjust-hood").length,1)
        const invalid=read([key,key],i=>{
            if (i.id===up) {
                i.flags={"rebreya-gen":{hoodUp:true}}
                i.system.activities.dnd5eactivity000.disabled=true
            }
        }).cloneForRun()
        assert.ok(!invalid.srd.wards[key===cloak?"elvenUp":"mantaUp"])
    }
})

check("vision-only Perception without a scene still respects blindness, hidden and invisible creatures and range",()=>{
    const c=trial(read([eyes])),{sim,state,actor,target}=c
    actor.passivePerception=12
    const verify=bonus=>{
        assert.equal(sim.perception(actor,target),12+bonus)
        assert.equal(!!checkMode(c,actor,"wis",{skill:"prc",subject:target,activity:"sight"}).advantage,!!bonus)
    }
    verify(5)
    actor.senses.blindsight=120
    target.invisible=true
    verify(0)
    actor.senses.seeInvisibility=5
    verify(5)
    target.position.x=9
    verify(0)
    target.invisible=false
    actor.sight={visionMode:"blindness"}
    verify(0)
    actor.sight={}
    target.hidden=true
    verify(0)
    assert.ok(!state.world)
})
