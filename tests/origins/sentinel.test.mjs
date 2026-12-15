import test from "node:test"
import assert from "node:assert/strict"

import {rule,strike,add} from "./fixture.mjs"
import {battle} from "./battle.mjs"
import {prepareGuards} from "../../scripts/srd/guards.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter,travelStep} from "../../scripts/combat/scene-combat.mjs"
import {has} from "../../scripts/srd/core.mjs"

const guard=rule("sentinel")
function line(scene=false){
    const c=battle(guard)
    c.actor.srd.spellDC=15
    c.state.turn.actor=c.target
    c.roll(.5)
    c.prepareGuard=()=>prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
    c.prepareGuard()
    if(scene){
        c.state.scene=captureScene({width:2200,height:1500,grid:{type:1,size:100,distance:5,units:"ft"}})
        c.target.start=true
        startEncounter(c.sim,c.state,c.state.scene)
    }
    c.step=()=>{
        const {sim,state,target:t,roller,roundStats}=c
        const next={...t.position,x:t.position.x+1,cost:5}
        if(scene)return travelStep(sim,state,t,next,roller,roundStats,()=>sim.availableMovement(t))
        return sim.resolveOpportunityAttacks(state,t,t.position,next,roller,roundStats)
    }
    return c
}
test("Страж останавливает отход и пролёт при попадании даже на сцене. Скорость возвращается в конце хода",()=>{
    for(const scene of [false,true])for(const mode of ["ordinary","disengage","flyby","mobile"]){
        const c=line(scene),{target:t}=c
        if(mode==="disengage")t.disengaged=true
        if(mode==="flyby"){t.flying=true;t.srd.monster={flyby:true}}
        if(mode==="mobile"){t.mobileTargets=new Map([[c.actor,t.id]]);t.mobileTurn=c.state.srdTurn}
        const before={...t.position}
        assert.equal(c.step(),false,mode)
        assert.equal(t.currentHP,113)
        assert.equal(c.actor.reactionAvailable,false)
        assert.equal(c.sim.fullMovement(t),0)
        assert.deepEqual(t.position,before)
        c.event({...c,actor:t},"end")
        assert.ok(c.sim.fullMovement(t)>0)
    }
})
test("Дополнительный союзник не тратит реакцию против Отхода. Промах Стража не останавливает цель",()=>{
    const c=line(true)
    const other=c.ally("ally",{position:{x:1,y:2}})
    other.actions=[strike()]
    c.target.disengaged=true
    c.roll(0)
    c.step()
    assert.equal(c.target.position.x,3)
    assert.equal(c.target.currentHP,120)
    assert.equal(c.actor.reactionAvailable,false)
    assert.equal(other.reactionAvailable,true)
})
test("При успехе легендарная цель Сдержана до начала хода Стража. При провале скорость просто ноль",()=>{
    for(const success of [false,true]){
        const c=line(),t=c.target
        t.legendaryActionsMax=3
        t.saveBonuses.con=success?6:0
        assert.equal(c.step(),false)
        assert.equal(has(t,"restrained"),success)
        c.event({...c,actor:t},"end")
        assert.equal(c.sim.fullMovement(t)===0,success)
        c.turn(c.actor)
        assert.ok(!has(t,"restrained"))
        assert.ok(c.sim.fullMovement(t)>0)
    }
})
test("Защитник отвечает на атаку по другому союзнику без обнуления скорости. По второму Стражу не отвечает",()=>{
    for(const sentinel of [false,true]){
        const c=line(),t=c.target
        const ally=c.ally("protected",{position:{x:2,y:2}})
        if(sentinel)add(ally,guard)
        c.prepareGuard()
        c.sim.resolveAttackDamage(c.state,t,ally,t.actions[0],c.roller,c.roundStats)
        assert.equal(t.currentHP,sentinel?120:113)
        assert.equal(c.actor.reactionAvailable,sentinel)
        assert.ok(c.sim.fullMovement(t)>0)
        assert.equal(ally.currentHP,113)
    }
})
