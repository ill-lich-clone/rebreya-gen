import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"

function prepare(c,a=c.action){
    const {state,actor,sim,roller,roundStats}=c
    return sim.prepareMovementForAction(state,actor,a,roller,roundStats)
}
test("Граничащий потенциал тратит весь ходьбовый запас и меняет только первую рукопашную атаку",()=>{
    const c=battle(rule("border-step",{distance:5,reach:5}))
    const {actor,target,sim,state}=c
    target.position.x=4
    const twin=strike({attacks:[c.action.attacks[0],c.action.attacks[0]]})
    prepare(c,twin)
    assert.equal(actor.position.x,2)
    assert.equal(sim.availableMovement(actor),0)
    actor.movementBonusFeet=30
    assert.equal(sim.availableMovement(actor),0)
    assert.ok(sim.canTarget(state,actor,target,twin))
    const modes=[]
    c.roller.d20Result=mode=>{modes.push(mode);return {value:12,rolls:[12]}}
    sim.resolveOffense(state,actor,twin,c.roller,c.roundStats)
    assert.equal(modes.length,1)
    assert.ok(modes[0].advantage)
    assert.equal(twin.attacks[0].reach,5)
    assert.ok(!sim.canTarget(state,actor,target,twin))
    c.next()
    actor.movementSpent=actor.movementBonusFeet=0
    assert.ok(sim.availableMovement(actor)>5)
})
test("Пятифутовый шаг недоступен после движения, всего с 5 футами и на трудной клетке",()=>{
    for(const scene of ["prior","limit","plants","clear"]){
        const c=battle(rule("border-step",{distance:5,reach:5}))
        const {actor:a,target:t,sim,state}=c
        a.engaged=t.engaged=true
        a.position={x:0,y:0}
        t.position={x:3,y:0}
        if(scene==="prior")a.movementSpent=5
        if(scene==="limit")a.movementSpent=sim.fullMovement(a)-5
        if(["plants","clear"].includes(scene)){
            a.strength=1
            state.world=createSceneRuntime(captureScene({width:800,height:100,grid:{size:100,distance:5,type:1,units:"ft"},
                environment:{globalLight:{enabled:true,bright:true}},regions:scene==="clear"?[]:[
                {id:"soil",shapes:[{type:"rectangle",x:100,y:0,width:100,height:100}],
                    behaviors:[{type:"dnd5e.difficultTerrain",system:{types:["plants"]}}]}]}))
        }
        prepare(c)
        assert.equal(!!a.originStep,scene==="clear",scene)
    }
})
test("Мастер выпадов остаётся в десяти футах, теряет защиту до начала следующего хода",()=>{
    const c=battle(rule("lunge",{reach:5}))
    const {actor:a,target:t,sim,state,action}=c
    t.position.x=3
    const base=getArmorClass(a)
    prepare(c)
    assert.equal(a.position.x,1)
    assert.ok(sim.canTarget(state,a,t,action))
    assert.equal(getArmorClass(a),base-2)
    assert.equal(sim.rollActiveSaveBonus(state,a,"dex",c.roller).total,-2)
    assert.equal(sim.rollActiveSaveBonus(state,a,"str",c.roller).total,0)
    c.event(c,"end")
    assert.ok(!sim.canTarget(state,a,t,action))
    assert.equal(getArmorClass(a),base-2)
    c.next()
    assert.equal(getArmorClass(a),base)
})
test("Глухая оборона на низких хитах обменивает точность всех атак на КД вплоть до 5",()=>{
    const c=battle(rule("defensive-stance",{ability:"str",cap:5}))
    const {actor:a}=c,base=getArmorClass(a)
    a.abilityMods.str=7
    a.currentHP=10
    c.roll(.25)
    assert.ok(!c.attempt())
    assert.equal(getArmorClass(a),base+5)
    assert.ok(!c.attempt())
    assert.equal(getArmorClass(a),base+5)
    c.next()
    assert.equal(getArmorClass(a),base)
})
