import test from "node:test"
import assert from "node:assert/strict"

import {equipped,weapon,feat} from "./equipment.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"

function dive(height,wall=false){
    const race={id:"bird",name:"Ааракокры",type:"race",system:{},
        flags:{"rebreya-main":{managed:true,sourceType:"race",raceId:"ааракокры"}}}
    const c=equipped([weapon(),feat(2577),race],3)
    const {actor,target,state,sim}=c
    actor.position={x:1,y:2,elevation:height,levelId:"base"}
    target.position={x:wall?5:2,y:2,elevation:0,levelId:"base"}
    actor.flying=true
    actor.srdFlightFloor=0
    actor.movement.fly=actor.speed=50
    actor.movementSpent=actor.movementBonusFeet=0
    target.start=true
    startEncounter(sim,state,captureScene({id:"scene",width:1400,height:1400,
        grid:{type:1,size:100,distance:5,units:"ft"},levels:[{id:"base",elevation:{bottom:0,top:100}}],
        walls:wall?[{id:"door",door:1,ds:2,move:20,sight:20,c:[350,0,350,1400]}]:[],
        environment:{globalLight:{enabled:true,bright:true}}}))
    c.start(actor)
    c.hit=c.get("spear")
    c.roller.die=s=>s===20?10:3
    c.go=()=>sim.prepareMovementForAction(state,actor,c.hit,c.roller,c.roundStats)
    return c
}

test("Обычное пикирование с высоты 20 футов экономит движение и даёт +2 и одну кость ровно на один удар",()=>{
    const c=dive(20),{actor,target,hit}=c
    target.AC=hit.attacks[0].attackBonus+12
    const before=target.currentHP
    assert.ok(c.go())
    assert.equal(actor.movementSpent,7.5)
    c.attack(hit)
    assert.equal(before-target.currentHP,9)
    c.attack(hit)
    assert.equal(before-target.currentHP,9)
    assert.equal(actor.pools["origin:feat2577"],2)
    assert.ok(!actor.turnActionSpent)
    const low=dive(15)
    low.go()
    assert.equal(low.actor.movementSpent,10)
    assert.ok(!low.actor.diving)
})

test("Особое пикирование за Рывок тратит действие и заряд, утраивает кости и защищает от атаки только поражённой цели",()=>{
    const c=dive(35),{actor,target}=c
    let advantage=false
    const old=c.roller.d20Result.bind(c.roller)
    c.roller.d20Result=mode=>{advantage ||= !!mode.advantage;return old(mode)}
    const before=target.currentHP
    assert.ok(c.go())
    assert.equal(actor.actionUses.Dash,1)
    assert.equal(actor.pools["origin:feat2577"],1)
    assert.ok(actor.turnActionSpent)
    assert.equal(actor.movementSpent,15)
    assert.equal(before-target.currentHP,12)
    assert.ok(advantage)
    assert.equal(actor.diveEscape,target)
    assert.ok(!actor.disengaged)
    c.event(c,"end")
    assert.ok(!actor.diveEscape)
})

test("Преграда блокирует пикирование, при отсутствии зарядов остаётся обычное снижение",()=>{
    const w=dive(35,true),before=w.target.currentHP
    w.go()
    assert.equal(w.actor.pools["origin:feat2577"],2)
    assert.ok(!w.actor.diving && !w.actor.diveEscape)
    assert.equal(w.target.currentHP,before)
    const c=dive(35)
    c.actor.pools["origin:feat2577"]=0
    c.go()
    assert.ok(!c.actor.actionUses.Dash)
    assert.equal(c.actor.movementSpent,15)
    assert.equal(c.target.currentHP,before)
})

test("Полный ход ИИ при пикировании не добавляет поверх Рывка бесплатную атаку",()=>{
    const {sim,state,actor,target,hit,roller,roundStats}=dive(35)
    actor.actions=[hit]
    const hp=target.currentHP
    sim.runTurn(state,actor,roller,roundStats)
    assert.equal(actor.actionUses.Dash,1)
    assert.equal(hp-target.currentHP,12)
})

test("Промах особого пикирования расходует заряд и сохраняет возможность ответной атаки",()=>{
    const c=dive(35)
    c.target.AC=35
    c.go()
    assert.equal(c.actor.pools["origin:feat2577"],1)
    assert.ok(!c.actor.diveEscape)
})
