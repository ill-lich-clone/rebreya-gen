import test from "node:test"
import assert from "node:assert/strict"


import {battle} from "./battle.mjs"
import {add,rule,strike} from "./fixture.mjs"
import {impact} from "../../scripts/srd/falling.mjs"
import {canSee,attach,effect,has} from "../../scripts/srd/core.mjs"
import {check,checkMode} from "../../scripts/srd/checks.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
const world=(options={})=>createSceneRuntime(captureScene({id:"lane",width:1200,height:100,
    grid:{size:100,distance:5,type:1,units:"ft",diagonals:0},environment:{globalLight:{enabled:true,bright:true}},...options}))
const region=(x,type,magical=false)=>({id:String(x),shapes:[{type:"rectangle",x,y:0,width:100,height:100}],
    behaviors:[{type:"dnd5e.difficultTerrain",system:{magical,types:[type]}}]})
test("terrain exceptions work on Foundry regions and remain specific to the right book and ground material",()=>{
    const w=world({regions:[region(100,"stone"),region(200,"plants"),region(300,"plants",true)]})
    for(const [id,r,cost] of [["dndsu-102","earth-walk",[5,10,10]],["dndsu-291","earth-walk",[5,5,5]],
        ["dndsu-80","timberwalk",[10,5,10]],["other","mobile",[10,10,10]]]){
        const {actor,target}=battle(rule(r,id==="dndsu-102"?{ground:["earth","stone"]}:{}))
        actor.srd.origins.id=id
        actor.position={x:0,y:0}
        actor.strength=1
        target.position={x:4,y:0}
        const route=()=>w.path(actor,target,5,[actor,target]).map(step=>step.cost)
        assert.deepEqual(route(),cost)
        actor.originDashed=true
        if(r==="mobile")assert.deepEqual(route(),[5,5,5])
    }
})
test("agile movement only traverses an occupied square after dash or disengage and cannot end there",()=>{
    const c=battle(rule("agile-movement"))
    const w=world()
    const {actor,target}=c
    actor.position={x:0,y:0}
    target.position={x:3,y:0}
    const blocked=c.enemy("guard",{position:{x:1,y:0}})
    const occupants=[actor,target,blocked]
    assert.deepEqual(w.path(actor,target,5,occupants),[])
    actor.disengaged=true
    assert.deepEqual(w.path(actor,target,5,occupants).map(p=>p.cost),[5,5])
    assert.equal(w.canPlace(actor,{x:1,y:0},occupants),false)
})
test("a golem's blindsight does not silently add ordinary vision beyond thirty feet",()=>{
    const c=battle(rule("blind-beyond",{distance:30}))
    c.actor.position={x:0,y:0}
    c.actor.senses.blindsight=30
    c.target.position={x:7,y:0}
    for(const w of [undefined,world()]){
        c.state.world=w
        c.target.position.x=7
        assert.equal(canSee(c,c.actor,c.target),false)
        c.target.position.x=5
        assert.equal(canSee(c,c.actor,c.target),true)
    }
})
test("Simic wings subtract only 100 ft, hadozee must have a reaction, incapacitated creatures fall normally",()=>{
    for(const [reaction,enabled,inactive,loss] of [[false,true,false,1],[true,true,false,0],[true,false,false,11],[false,true,true,11]]){
        const c=battle(rule("glide",{reaction}))
        c.roll(0)
        c.actor.reactionAvailable=enabled
        if(inactive)c.actor.conditions=[{id:"incapacitated"}]
        impact(c,c.actor,110)
        assert.equal(c.actor.currentHP,c.actor.maxHP-loss)
        assert.equal(c.actor.reactionAvailable,enabled && !reaction)
    }
})
test("adaptive checks use the actual skill and activity and cannot turn a bare d20 into a skill check",()=>{
    const c=battle(rule("past-life",{uses:1,die:6}),rule("amorphous"),rule("keen-smell"),
        rule("forceful-presence",{skills:["per","itm"],uses:1}))
    assert.ok(checkMode(c,c.actor,"wis",{skill:"prc",activity:"smell"}).advantage)
    assert.ok(!checkMode(c,c.actor,"wis",{skill:"prc",activity:"sight"}).advantage)
    assert.ok(checkMode(c,c.actor,"dex",{skill:"acr",activity:"escape"}).advantage)
    c.roll(.5)
    assert.equal(check(c,c.actor,"int",15,{total:0}),11)
    assert.equal(check(c,c.actor,"int",22,{skill:"arc",total:0}),11)
    assert.equal(check(c,c.actor,"int",15,{skill:"arc",total:0}),15)
    assert.equal(c.actor.pools["origin:past-life"],0)
    check(c,c.actor,"cha",14,{skill:"per",total:0})
    assert.equal(c.actor.pools["origin:forceful-presence"],0)
})
test("a geogenie trades all remaining movement to defend, and the hydro effect reduces speed once until the next turn",()=>{
    const c=battle(rule("stone-guard",{ac:2}),rule("hinder",{distance:5}))
    const ac=getArmorClass(c.actor),speed=c.target.speed
    c.hit(4)
    c.hit(6)
    assert.equal(c.target.speed,speed-5)
    c.event(c,"end")
    assert.equal(getArmorClass(c.actor),ac+2)
    assert.equal(c.actor.movementSpent,c.actor.speed)
    c.next()
    assert.equal(getArmorClass(c.actor),ac)
    assert.equal(c.target.speed,speed)
    c.actor.movementSpent=5
    c.event(c,"end")
    assert.equal(getArmorClass(c.actor),ac)
})
test("a Targul's flame starts on an Attack even when its first strike missed, and affects only melee damage",()=>{
    const c=battle(rule("flame-trail",{amount:"pb",uses:1}))
    c.actor.actions=[strike({damageFormula:"4"})]
    const [swing]=c.actor.actions
    c.roll(0)
    c.attempt(c.target,swing)
    assert.equal(c.actor.pools["origin:flame-trail"],0)
    c.roll(.6)
    c.attempt(c.target,swing)
    assert.equal(c.target.maxHP-c.target.currentHP,7)
    c.attempt(c.target,strike({damageFormula:"4",tags:["ranged","weaponAttack","dex","rwak"]}))
    assert.equal(c.target.maxHP-c.target.currentHP,11)
})

test("Эшарцы получают 10 футов скорости только при ходьбе по песку без отмены трудной местности",async()=>{
    const {linkWorld}=await import("../../scripts/scene/world-link.mjs")
    const c=battle(rule("terrain-speed",{terrain:"sand",bonus:10}))
    const w=world({regions:[region(100,"sand"),region(200,"stone")]})
    c.actor.position={x:0,y:0}
    c.target.position={x:4,y:0}
    c.actor.strength=1
    linkWorld(c.actor,w)
    const speed=c.sim.fullMovement(c.actor)
    assert.deepEqual(w.path(c.actor,c.target,5,[c.actor,c.target]).map(step=>step.cost),[10,10,5])
    c.actor.position.x=1
    assert.equal(c.sim.fullMovement(c.actor),speed+10)
    c.actor.flying=true
    assert.equal(c.sim.fullMovement(c.actor),speed)
    c.actor.flying=false
    c.actor.position.x=2
    assert.equal(c.sim.fullMovement(c.actor),speed)
})
test("Гном Ребреи ускоряется только на своём ходу по пути к цели с подтверждённым более высоким рангом",()=>{
    function advance(a,t,ownTurn=true){
        const c=battle(rule("pursue-rank",{distance:10}))
        c.actor.srd.rank=a
        c.target.srd.rank=t
        c.actor.position={x:1,y:1}
        c.target.position={x:18,y:1}
        c.state.turn.actor=ownTurn?c.actor:c.target
        const speed=c.sim.fullMovement(c.actor)
        c.sim.moveTowardTargetRange(c.state,c.actor,c.target,5,c.roller,c.roundStats)
        return c.actor.movementSpent-speed
    }
    assert.equal(advance(1,2),10)
    assert.equal(advance(2,2),0)
    assert.equal(advance(3,2),0)
    assert.equal(advance(undefined,3),0)
    assert.equal(advance(1,2,false),0)
})

test("Пирогений проходит сквозь врага только при Отходе, обжигает за ход один раз и не заканчивает путь внутри",()=>{
    const c=battle(rule("element-blood",{element:"fire"}))
    const w=c.state.world=world()
    const {actor,target}=c
    actor.position={x:0,y:0}
    target.position={x:3,y:0}
    const guard=c.enemy("guard",{position:{x:1,y:0}})
    const route=()=>w.path(actor,target,5,c.state.combatants)
    actor.originDashed=true
    assert.deepEqual(route(),[])
    actor.disengaged=true
    assert.ok(route().length)
    assert.ok(!w.canPlace(actor,guard.position,c.state.combatants))
    actor.position={...guard.position}
    c.sim.moved(c.state,actor,c.roller,c.roundStats,5)
    assert.equal(guard.currentHP,117)
    c.sim.moved(c.state,actor,c.roller,c.roundStats,5)
    assert.equal(guard.currentHP,117)
})
