import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {verticalScene} from "../srd/vertical-scene.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {originActions,originTargets} from "../../scripts/origins/actions.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {located} from "../../scripts/combat/scene-combat.mjs"

test("Наномашины уменьшают до 1 только урон с сопротивлением и расходуют реакцию",()=>{
    const c=battle(rule("nanomachines",{uses:"pb"}))
    c.actor.resistances=["fire"]
    c.hurt(10,strike({damageType:"acid"}))
    assert.equal(c.actor.currentHP,110)
    assert.ok(c.actor.reactionAvailable)
    c.hurt(10,strike({damageType:"fire"}))
    assert.equal(c.actor.currentHP,109)
    assert.equal(c.actor.pools["origin:nanomachines"],2)
    assert.equal(c.actor.reactionAvailable,false)
    c.hurt(10,strike({damageType:"fire"}))
    assert.equal(c.actor.currentHP,104)
    c.actor.reactionAvailable=true
    c.sim.applyDamage(c.state,c.target,c.actor,c.action,12,c.roundStats,{adjusted:true,roller:c.roller,
        parts:[{type:"fire",amount:10,adjusted:5},{type:"cold",amount:7,adjusted:7}]})
    assert.equal(c.actor.currentHP,96)
})
test("Сильное тело расходует БМ только при обычной атаке, без преимущества и без помехи",()=>{
    const c=battle(rule("strong-frame",{uses:"pb"}))
    const modes=[]
    c.roller.d20Result=m=>{modes.push(m);return {value:12,rolls:[12],mode:"normal"}}
    c.attempt()
    assert.ok(modes[0].advantage)
    assert.equal(c.actor.pools["origin:strong-frame"],2)
    c.actor.conditions=[{id:"poisoned"}]
    c.attempt()
    assert.ok(!modes[1].advantage && modes[1].disadvantage)
    assert.equal(c.actor.pools["origin:strong-frame"],2)
    c.actor.conditions=[]
    c.sim.rollInitiative(c.state,c.roller)
    assert.equal(c.actor.pools["origin:strong-frame"],2)
})
test("Излучатель сообщает клетку невидимки и не даёт видеть его. Перемещение и новое укрытие сбрасывают знание",()=>{
    const c=verticalScene([])
    const {actor:a,target:t,state}=c
    t.conditions=[{id:"invisible"}]
    t.sneaking=true
    add(a,rule("scanner",{uses:"pb",range:60}))
    originActions(a,CombatActionModel)
    const action=a.actions.find(s=>s.srd?.originKey==="scanner")
    const ctx={...c,action}
    const bolt=strike({tags:["weaponAttack","rwak"],range:60})
    assert.ok(action)
    assert.ok(!located(state,a,t,bolt))
    assert.ok(resolveSrdAction(ctx))
    assert.ok(a.bonusSpent)
    assert.ok(!state.world.canSee(a,t))
    assert.ok(located(state,a,t,bolt))
    assert.ok(!located(state,a,t,{...bolt,tags:["spell"]}))
    assert.ok(!located(state,a,t))
    t.position={...t.position,x:t.position.x+1}
    c.sim.moved(state,t,c.roller,c.roundStats,5)
    assert.ok(!located(state,a,t,bolt))
    t.hidden=true
    a.bonusSpent=false
    assert.deepEqual(originTargets(ctx),[])
})
