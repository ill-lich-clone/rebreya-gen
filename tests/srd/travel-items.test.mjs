import assert from "node:assert/strict"
import {check} from "./device-fixture.mjs"
import {wear} from "./mobility-fixture.mjs"
import {jumpProfile} from "../../scripts/scene/jump.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {aquaticRespiration,waterAttack} from "../../scripts/scene/water.mjs"
import {swimForAction} from "../../scripts/srd/underwater.mjs"
import {applyCondition,attach,detach,effect,has} from "../../scripts/srd/core.mjs"
import {check as roll} from "../../scripts/srd/checks.mjs"
import {transform} from "../../scripts/srd/forms.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {attack} from "./vertical-scene.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"

const boots="boots-of-striding-and-springing",gloves="gloves-of-swimming-and-climbing",ring="ring-of-free-action"
const rough={type:"dnd5e.difficultTerrain",system:{types:["plants"]}}
const spell=key=>({id:key,name:key,tags:["spell"],spellLevel:4,srd:{key}})

function lane(keys,{behaviors=[rough],water=false,actor=wear(keys),x=5,surface=10}={}) {
    const c=trial(actor),{state,target,sim}=c
    const region={id:"strip",behaviors,shapes:[{type:"rectangle",x:water?0:200,y:0,width:water?1100:200,height:500}]}
    if (water) region.flags={"rebreya-gen":{water:{depth:100,surface}}}
    const s=captureScene({id:"terrain",width:1100,height:500,grid:{type:1,size:100,distance:5,units:"ft"},
        regions:[region],levels:[{id:"base",elevation:{bottom:0,top:150}}],environment:{globalLight:{enabled:true,bright:true}}})
    actor.position={x:1,y:2,elevation:0,levelId:"base"}
    target.position={x,y:2,elevation:0,levelId:"base"}
    target.start=true
    startEncounter(sim,state,s)
    actor.movementSpent=actor.diagonalSteps=0
    const path=()=>state.world.path(actor,target,5,state.combatants)
    const cost=()=>path().reduce((n,step)=>n+step.cost,0)
    return {...c,cost,path}
}

function alter(c,key) {
    return attach({...c,actor:c.target,action:spell(key)},c.actor)
}

check("striding boots restore only the walking floor and give real paid standing and running jumps",()=>{
    for (const [walk,expected] of [[0,0],[20,30],[25,30],[35,35]]) {
        const a=wear([boots,boots],{walk,fly:40})
        assert.equal(a.movement.walk,expected)
        assert.equal(a.speed,40)
    }
    const a=wear([boots])
    assert.equal(a.speed,30)
    const p=jumpProfile(a,false)
    assert.deepEqual([p.standing,p.long,p.high,p.vertical],[15,30,9,4.5])
    assert.equal(jumpProfile(a,true).standing,45)
    const c=lane([boots]),{actor,sim,state,roller,roundStats}=c
    assert.equal(lane([]).cost(),25)
    assert.equal(c.cost(),15)
    const step=()=>sim.prepareMovementForAction(state,actor,attack(5),roller,roundStats)
    actor.actionSlotsRemaining=0
    actor.turnActionSpent=true
    actor.movementSpent=20
    step()
    assert.equal(actor.position.x,1)
    actor.movementSpent=15
    step()
    assert.equal(actor.position.x,4)
    assert.equal(actor.movementSpent,30)
    const slow=alter(c,"slow")
    assert.equal(actor.speed,15)
    detach(c,slow)
    assert.equal(actor.speed,30)
})

check("boots use known base speeds for encumbrance but keep unrelated limits",()=>{
    for(const [status,walk,raw,expected] of [["encumbered",25,35,35],["heavilyEncumbered",20,40,40],
        ["exceedingCarryingCapacity",5,40,5],["encumbered",0,0,0],["",40,35,40]]) {
        const a=wear([boots],{walk,change:d=>{
            d._source={system:{attributes:{movement:{speeds:{walk:raw}}}}}
            d.statuses=new Set([status])
        }})
        assert.equal(a.speed,expected,status)
    }
    const c=trial(wear([boots]))
    c.actor.conditions.push({id:"grappled"})
    assert.ok(has(c.actor,"grappled"))
})

check("swimming and climbing gloves remove only extra movement on landings and in water, not underwater penalties",()=>{
    for(const hard of [false,true]){
        const opts={water:true,behaviors:hard?[rough]:[]}
        assert.equal(lane([],opts).cost(),hard?45:30)
        const c=lane([gloves],opts)
        assert.equal(c.cost(),hard?30:15)
        assert.equal(aquaticRespiration(c.actor),false)
        assert.ok(waterAttack(c.actor,attack(5))?.disadvantage)
        assert.ok(!c.actor.movement.swim && !c.actor.movement.climb)
        c.actor.srdBreath={left:0,reserve:0}
        assert.ok(swimForAction(c,null,0,{left:()=>10,allowedStep:()=>true}))
        assert.equal(c.actor.position.elevation,10)
        assert.equal(c.actor.movementSpent,10)
    }
    const ledge={id:"rise",levels:["base","upper"],shapes:[{type:"rectangle",x:300,y:0,width:100,height:100}],
        behaviors:[{type:"changeLevel",system:{movementActions:["climb"]}}]}
    const world=createSceneRuntime(captureScene({width:1000,height:100,grid:{type:1,size:100,distance:5,units:"ft"},regions:[ledge],
        levels:[{id:"base",elevation:{bottom:0}},{id:"upper",elevation:{bottom:10}}]}))
    for(const gear of [[],[gloves]]){
        const a=wear(gear),b={id:"b",position:{x:4,y:0,levelId:"upper",elevation:10}}
        a.position={x:0,y:0,levelId:"base"}
        assert.equal(world.path(a,b,5,[a,b]).at(-1).cost,gear.length?10:20)
    }
})

function athletics(a,base) {
    const c=trial(a)
    c.roller.d20=()=>10
    for(const activity of ["swim","climb","shove","grapple",undefined])
        assert.equal(roll(c,a,"str",30,{skill:"ath",activity}),10+base+(["swim","climb"].includes(activity)?5:0),activity)
    assert.equal(roll(c,a,"str",30,{}),10)
    assert.equal(a.srd.skills.ath.total,base)
}

check("gloves keep their Athletics bonus conditional for actual rolls, prepared skills, natural swimmers and duplicates",()=>{
    athletics(wear([gloves,gloves]),3)
    const a=wear([gloves],{swim:25,change:(d,g,s)=>{
        d._source={system:{skills:{ath:{roll:{bonus:"2"}}},attributes:{movement:{speeds:{walk:25,swim:15,climb:0}}}}}
        d.overrides={system:{skills:{ath:{roll:{bonus:"2 + 5"}}},attributes:{movement:{speeds:{swim:"@attributes.movement.walk",climb:"@attributes.movement.walk"}}}}}
        Object.assign(s.skills.ath,{total:10,bonus:7,roll:{bonus:"2 + 5"}})
        s.attributes.movement.speeds.climb=25
    }})
    athletics(a,5)
    assert.equal(a.movement.swim,15)
    assert.ok(!a.movement.climb)
    assert.equal(a.srd.swim,15)
    const other=wear([gloves],{swim:35,change:(d,g,s)=>s.skills.ath.total=9})
    athletics(other,9)
    assert.equal(other.movement.swim,35)
})

check("a ring of free action removes difficult terrain, keeping obstacles, ordinary swimming costs and underwater attacks",()=>{
    for (const magical of [true,false]) {
        const c=lane([ring],{behaviors:[{...rough,system:{magical}}]})
        assert.equal(c.cost(),15)
        const zone=attach({...c,actor:c.target,action:spell("web")},c.target,{zone:{
            kind:"difficultTerrain",radius:30,position:{x:2,y:2,levelId:"base",elevation:0}}})
        assert.equal(c.cost(),15)
        assert.ok(!zone.removed)
    }
    const blocked=lane([ring],{behaviors:[{type:"modifyMovementCost",system:{difficulties:{walk:null}}}]})
    assert.ok(!blocked.path().some(step=>step.x>=2))
    const c=lane([ring],{water:true})
    assert.equal(c.cost(),30)
    assert.ok(waterAttack(c.actor,attack(5))?.disadvantage)
    const free=alter(c,"freedom-of-movement")
    assert.equal(c.cost(),15)
    detach(c,free)
    assert.equal(c.cost(),30)
    assert.equal(lane([ring,gloves],{water:true}).cost(),15)
})

check("free action blocks magical slowing, restraint and paralysis, preserving other consequences of Slow",async()=>{
    const {resolveSrdAction,srdTargets}=await import("../../scripts/srd/effects.mjs")
    const {fighter}=await import("./duel.mjs")
    const c=trial(wear([ring]))
    const mage=fighter("foe","enemy",["slow","ray-of-frost","hold-person"])
    mage.position={x:3,y:2}
    c.state.combatants[1]=mage
    c.actor.srd.kind="humanoid"
    const source=key=>({...c,actor:mage,target:c.actor,action:mage.actions.find(a=>a.srd?.key===key)})
    assert.ok(resolveSrdAction(source("slow")))
    assert.equal(c.actor.speed,25)
    assert.ok(c.actor.srdSlowed)
    assert.equal(c.actor.reactionAvailable,false)
    mage.actionSlotsRemaining=1
    mage.turnActionSpent=false
    mage.turnSpellCast={}
    c.roller.d20=()=>18
    assert.ok(resolveSrdAction(source("ray-of-frost")))
    assert.ok(c.actor.damageTaken>0)
    assert.equal(c.actor.speed,25)
    const ctx=source("hold-person")
    assert.ok(!srdTargets(ctx).includes(c.actor))
    assert.equal(applyCondition(ctx,c.actor,"paralyzed"),false)
    assert.equal(applyCondition(ctx,c.actor,"restrained"),false)
    c.actor.conditions.push({id:"restrained",magical:true})
    assert.equal(has(c.actor,"restrained"),false)
    assert.ok(applyCondition(ctx,c.actor,"restrained",{id:"net",tags:[]}))
    assert.ok(applyCondition(ctx,c.actor,"grappled",{id:"grip",tags:[]}))
    srdEvent(c,"start")
    assert.ok(has(c.actor,"grappled") && has(c.actor,"restrained"))
    assert.equal(c.actor.movementSpent||0,0)
    assert.ok(applyCondition(ctx,c.actor,"paralyzed",{id:"venom",tags:[]}))
    assert.ok(!c.sim.canAct(c.actor))
})

check("Main, suppression, missing provenance and merged gear use the same eligibility for all three movement benefits",()=>{
    for(const [key,flag] of [[gloves,"climbingGloves"],[boots,"striding"],[ring,"freeAction"]]) {
        const actor=wear([key],{change:(d,[g])=>{
            g.flags={"rebreya-main":{purchaseBasketTransaction:{version:1,transactionId:"t",rowId:"r",sourceUuid:g._stats.compendiumSource}}}
            g.name="Перевод"
            g.system.identifier="translated"
            delete g._stats
        }})
        assert.ok(actor.srd.wards?.[flag],key)
        const c=trial(actor)
        const form={...c,key:"polymorph",action:spell("polymorph"),rule:{rounds:10}}
        assert.ok(transform(form,actor))
        assert.ok(!actor.srd.wards?.[flag])
        detach(c,effect(actor,"polymorph"))
        assert.ok(actor.srd.wards?.[flag],key)
        for(const off of [g=>delete g._stats,g=>g.system.source.rules="2024",g=>g.system.identified=false,
            g=>g.system.equipped=false,g=>g.system.quantity=0,g=>g.system.attuned=false,g=>g.type="loot",
            g=>g.system.magicAvailable=false,g=>g.system.type.value="wand",g=>g._stats.compendiumSource="Item.broken",
            ...(key===ring?[]:[g=>g.effects[0].disabled=true,g=>g.effects[0].isSuppressed=true])]) {
            assert.ok(!wear([key],{change:(d,[g])=>off(g)}).srd.wards?.[flag],key+" "+off)
        }
    }
})

check("a prepared Actor with heavy armor uses the actual Strength requirement without a status token",()=>{
    for (const [ignore,str,expected] of [[false,10,35],[true,10,30],[false,15,30]]) {
        const a=wear([boots],{walk:25,change:(d,g,s)=>{
            d._source={system:{attributes:{movement:{speeds:{walk:35}}}}}
            s.attributes.ac.equippedArmor={system:{type:{value:"heavy"},strength:15}}
            s.abilities.str.value=str
            d.flags={dnd5e:{ignoreArmorSpeedReduction:ignore}}
        }})
        assert.equal(a.speed,expected)
    }
})

check("a transferred glove bonus is removed from grapple totals even alongside unrelated effects",()=>{
    for(const [base,override,total,expected] of [["","2 + 5",10,5],["","5 + 2",10,5],["1","1 + 2 + 5",11,6],
        ["5","5 + 2",10,10],["","2 + 15",20,20],["","2 + 5 * 2",15,15],["","(2 + 5) * 2",17,17],
        ["","(@prof) + (5)",11,6],["","2 + (5) + 7",17,12]]) {
        const a=wear([gloves],{change:(d,g,s)=>{
            d._source={system:{skills:{ath:{roll:{bonus:base}}}}}
            d.overrides={system:{skills:{ath:{roll:{bonus:override}}}}}
            Object.assign(s.skills.ath,{total,roll:{bonus:override}})
        }})
        assert.equal(a.srd.grappleBonus,expected,override)
        athletics(a,expected)
    }
})
