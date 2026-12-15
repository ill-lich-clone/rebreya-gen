import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule} from "./fixture.mjs"
import {fighter} from "../srd/duel.mjs"
import {canReact,has,heal} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {resolveSrdAction,srdTargets} from "../../scripts/srd/effects.mjs"

function trial(enabled=true,trait=true){
    const c=battle(...trait?[rule("conscious-dying")]:[])
    c.sim.options.useDeathSaves=c.state.options.useDeathSaves=enabled
    c.actor.currentHP=4
    c.actor.movement={walk:30}
    c.actor.speed=30
    c.state.turn={actor:c.target}
    c.roll(.6)
    c.save=n=>{c.roller.d20=()=>n;c.sim.rollDeathSave(c.state,c.actor,c.roller)}
    return c
}
test("Реанимированный при нуле остаётся целью, делает спасбросок и может атаковать под замедлением",()=>{
    const c=trial(),{actor,sim,state,target}=c
    const ac=getArmorClass(actor)
    c.hurt(5)
    assert.equal(actor.currentHP,0)
    assert.equal(actor.lifeState,"unstable")
    assert.ok(!has(actor,"unconscious") && sim.canAct(actor))
    assert.ok(!canReact(actor))
    assert.equal(getArmorClass(actor),ac-2)
    assert.equal(actor.speed,15)
    assert.equal(sim.rollActiveSaveBonus(state,actor,"dex",c.roller).total,-2)
    assert.ok(sim.offensiveTargets(state,target,target.actions[0]).includes(actor))
    assert.ok(sim.aliveTeam(state,"party").includes(actor))
    assert.equal(sim.getWinner(state),null)
    const hp=target.currentHP
    assert.ok(sim.runTurn(state,actor,c.roller,c.roundStats))
    assert.equal(actor.deathSuccesses,1)
    assert.ok(target.currentHP<hp)
    assert.equal(sim.getWinner(state),null)
})
test("обычные листы, отключённые спасброски, мгновенная смерть исключают бой при нуле",()=>{
    for(const [enabled,trait,damage] of [[true,false,5],[false,true,5],[true,true,124]]){
        const c=trial(enabled,trait)
        c.hurt(damage)
        assert.ok(!c.sim.canAct(c.actor))
        assert.ok(!c.actor.srdSlowed)
        if(!enabled || damage===124)assert.equal(c.sim.getWinner(c.state),"enemy")
    }
})
test("свои исцеления при нуле дают временные хиты, чужой ход возвращает к жизни",()=>{
    const c=trial()
    c.hurt(4)
    const {actor,state}=c
    state.turn={actor}
    heal(c,actor,11)
    heal(c,actor,5)
    assert.equal(actor.currentHP,0)
    assert.equal(actor.tempHP,11)
    assert.equal(actor.healingDone,0)
    assert.ok(actor.srdSlowed)
    state.turn={actor:c.target}
    heal({...c,actor:c.target},actor,7)
    assert.equal(actor.currentHP,7)
    assert.equal(actor.lifeState,"active")
    assert.ok(!actor.srdSlowed && canReact(actor))
    assert.equal(actor.speed,30)
    assert.equal(getArmorClass(actor),13)
})
test("три успеха лишают сознания и стабилизируют, три провала убивают, натуральная 20 возвращает 1 хит",()=>{
    for(const [rolls,life,hp] of [[[11,11,11],"stable",0],[[1,5],"dead",0],[[20],"active",1]]){
        const c=trial()
        c.hurt(5)
        assert.ok(c.actor.srdSlowed)
        for(const n of rolls)c.save(n)
        assert.equal(c.actor.currentHP,hp)
        assert.equal(c.actor.lifeState,life)
        assert.equal(has(c.actor,"unconscious"),life==="stable")
        assert.equal(!!c.actor.dead,life==="dead")
        assert.ok(!c.actor.srdSlowed)
    }
})
test("осознанно умирающий не является целью Ухода за умирающим",()=>{
    const c=trial()
    c.hurt(5)
    const healer=fighter("helper","party",["spare-the-dying"],{position:{x:1,y:2}})
    c.state.combatants.push(healer)
    const action=healer.actions.find(a=>a.srd?.key==="spare-the-dying")
    assert.ok(action)
    assert.ok(!srdTargets({...c,actor:healer,action}).includes(c.actor))
})
test("превращение приостанавливает замедление, возврат к нулю учитывает только остаток урона",()=>{
    for(const extra of [0,2]){
        const c=trial()
        c.hurt(5)
        const {actor,state}=c
        const druid=fighter("druid","party",["wild-shape"])
        actor.srd.classes.druid=8
        actor.pools={...actor.pools,...druid.pools}
        actor.srd.poolKeys={...actor.srd.poolKeys,...druid.srd.poolKeys}
        const action=druid.actions.find(a=>a.srd?.key==="wild-shape")
        actor.actions.push(action)
        state.turn={actor}
        assert.ok(resolveSrdAction({...c,action}))
        assert.ok(actor.currentHP>0 && !actor.srdSlowed && actor.lifeState==="active")
        state.turn={actor:c.target}
        c.hurt(actor.currentHP+extra)
        assert.equal(actor.currentHP,0)
        assert.equal(actor.deathFailures,extra?1:0)
        assert.ok(actor.srdSlowed && c.sim.canAct(actor))
    }
})

import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
test("враг достаёт Реанимированного на нуле, обычный урон даёт один провал, критический два",()=>{
    for(const world of [false,true]){
        const c=trial(),{state,sim,actor,target}=c
        if(world){
            actor.position={x:1,y:1,elevation:0,levelId:"base"}
            target.position={x:2,y:1,elevation:0,levelId:"base"}
            target.start=true
            startEncounter(sim,state,captureScene({id:"test",width:1400,height:1400,grid:{type:1,size:100,distance:5,units:"ft"},
                levels:[{id:"base",elevation:{bottom:0,top:80}}],environment:{globalLight:{enabled:true,bright:true}}}))
        }
        c.hurt(5)
        assert.ok(sim.runTurn(state,target,c.roller,c.roundStats))
        assert.equal(actor.deathFailures,1)
        c.state.srdTurn++
        c.roll(.99)
        sim.runTurn(state,target,c.roller,c.roundStats)
        assert.equal(actor.deathFailures,3)
        assert.ok(actor.dead && !actor.awakeAtZero)
    }
})
test("действие с лечением себя доступно на нуле, временные хиты не прибавляются к вылеченным",()=>{
    const c=trial()
    c.hurt(5)
    const {actor,state,sim}=c
    state.turn={actor}
    const action=new CombatActionModel({name:"Перевязка",type:"heal",actionSlot:"action",targetMode:"self",healingFormula:"1d6+2"})
    sim.resolveHealing(state,actor,action,c.roller,c.roundStats)
    assert.equal(actor.currentHP,0)
    assert.equal(actor.tempHP,6)
    assert.equal(actor.healingDone,0)
    assert.ok(!actor.actionSlotsRemaining)
})
