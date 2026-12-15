import test from "node:test"
import assert from "node:assert/strict"

import {magic} from "./magic.mjs"
import {resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {immuneToDisease} from "../../scripts/srd/restoration.mjs"
import {drainLife} from "../../scripts/srd/monster-control.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/targets.mjs"
import {effect} from "../../scripts/srd/core.mjs"

test("Аура жизни следует за источником, работает в 30 футах, прерывается концентрацией",()=>{
    const c=magic("aura-of-life")
    const a=c.ally("ally",{position:{x:7,y:1}})
    assert.ok(c.spell)
    c.cast()
    assert.equal(resistsDamage(c.actor,"necrotic"),true)
    assert.equal(resistsDamage(a,"necrotic"),true)
    assert.equal(resistsDamage(c.target,"necrotic"),false)
    c.actor.position.x=0
    assert.equal(resistsDamage(a,"necrotic"),false)
    c.actor.position.x=1
    c.state.world={distance:()=>30,lineOfEffect:()=>false}
    assert.equal(resistsDamage(a,"necrotic"),false)
    delete c.state.world
    drainLife({...c,actor:c.target},a,{srd:{drain:"life"}},[],12)
    assert.equal(a.maxHP,120)
    c.end()
    assert.equal(resistsDamage(a,"necrotic"),false)
    drainLife({...c,actor:c.target},a,{srd:{drain:"life"}},[],12)
    assert.equal(a.maxHP,108)
})
test("Аура жизни поднимает живого в начале его хода, мёртвого и врага не поднимает",()=>{
    const c=magic("aura-of-life")
    const a=c.ally("a",{currentHP:0,lifeState:"unstable"})
    const b=c.ally("b",{currentHP:0,lifeState:"dead",dead:true})
    assert.ok(c.spell)
    c.cast()
    c.target.currentHP=0
    assert.equal(a.currentHP,0)
    for(const t of [a,b,c.target])c.step(t)
    assert.equal(a.currentHP,1)
    assert.equal(a.lifeState,"active")
    assert.equal(c.actor.healingDone,1)
    assert.equal(b.currentHP,0)
    assert.equal(c.target.currentHP,0)
})
test("Аура очищения предотвращает болезнь, даёт сопротивление яду и только нужные преимущества",()=>{
    const c=magic("aura-of-purity")
    const a=c.ally("ally")
    assert.ok(c.spell)
    c.cast()
    assert.equal(immuneToDisease(a),true)
    assert.equal(resistsDamage(a,"poison"),true)
    assert.equal(resistsDamage(a,"necrotic"),false)
    for(const id of ["deafened","frightened","blinded","poisoned","charmed","stunned","paralyzed","prone","restrained"]){
        const mode={}
        c.event({...c,actor:a},"saveMode",{mode,action:c.action,ability:"con",repeatCondition:id})
        assert.equal(!!mode.advantage,!["prone","restrained"].includes(id),id)
    }
    c.end()
    assert.ok(!immuneToDisease(a))
    assert.ok(!resistsDamage(a,"poison"))
})
test("Аура живучести лечит только отдельным бонусным действием, умеет спасти союзника",()=>{
    const c=magic("aura-of-vitality")
    const a=c.ally("a",{currentHP:0,lifeState:"unstable"})
    const b=c.ally("b",{currentHP:0,lifeState:"unstable",position:{x:8,y:1}})
    assert.ok(c.spell)
    c.cast()
    assert.equal(a.currentHP,0)
    const follow=effect(c.actor,"aura-of-vitality")?.follow
    assert.equal(follow?.actionSlot,"bonus")
    const ctx={...c,action:follow}
    assert.deepEqual(srdTargets(ctx).map(t=>t.id),["a"])
    assert.ok(srdActionScore(ctx,{rescueOnly:true})>0)
    c.cast(follow)
    assert.equal(a.currentHP,8)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(b.currentHP,0)
    c.step()
    c.cast(follow)
    assert.equal(a.currentHP,16)
    c.end()
    assert.ok(!c.actor.actions.includes(follow))
    assert.equal(srdTargets(ctx).length,0)
})
