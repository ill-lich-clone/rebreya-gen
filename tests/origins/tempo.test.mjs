import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {canReact} from "../../scripts/srd/core.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"

function defense(trained=true){
    const c=battle(...trained?[rule("safe-attack")]:[])
    c.target.actions.push(new CombatActionModel({id:"shield",name:"Щит",type:"reaction",actionSlot:"reaction",tags:["spell"],
        spellLevel:1,consumesSpellSlot:true,requiresSpellSlot:true,srd:{key:"shield"},reaction:{kind:"shield",acBonus:5}}))
    c.target.srd.features.shield=true
    return c
}
test("Стремительнейшая атака отказывается от БМ до к20 против готового Щита, реакции сохраняются после удара",()=>{
    const ordinary=defense(false)
    ordinary.roll(.36)
    assert.equal(ordinary.attempt(),false)
    assert.equal(ordinary.target.reactionAvailable,false)
    const c=defense()
    c.roll(.36)
    assert.ok(c.attempt()) // 8+8-3=13
    assert.equal(c.target.spellSlots[1].value,2)
    assert.ok(canReact(c.target))
    c.roll(.31)
    assert.ok(!c.attempt()) // 7+8-3=12
    assert.ok(canReact(c.target))
    c.target.reactionAvailable=false
    assert.ok(c.attempt()) // Простая атака 7+8
    assert.ok(!canReact(c.target))
})
test("Запрет реакций действует также на стороннего защитника и снимается даже при ошибке броска",()=>{
    const c=defense()
    const guardian=c.enemy("defender")
    const ally=c.ally("ally")
    c.roll(.5)
    const marker=new Error("прерванный бросок")
    c.roller.d20Result=()=>{
        for(const a of [guardian,c.target,ally])assert.ok(!canReact(a))
        throw marker
    }
    assert.throws(()=>c.attempt(),e=>e===marker)
    for(const a of [guardian,c.target,ally])assert.ok(canReact(a))
})
test("Ожидающий удваивает обычную атаку вне своего хода с Дополнительной атакой ровно до двух",()=>{
    for(const [feat,extra,own,expected] of [[true,true,false,2],[true,false,false,1],[false,true,false,1],[true,true,true,1]]){
        const c=battle(...feat?[rule("readied")]:[])
        c.roll(.5)
        if(extra)c.actor.srd.features["extra-attack"]=true
        if(!own)c.state.turn.actor=c.target
        c.sim.consumeAttackReaction(c.actor,c.action,"контратака")
        c.attempt()
        assert.equal(120-c.target.currentHP,expected*7)
        assert.ok(!canReact(c.actor))
        assert.equal(c.actor.actionUses["контратака"],1)
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})
test("Провоцированная атака не тратит вторую реакцию, а отдалившуюся цель не достаёт",()=>{
    for(const moved of [false,true]){
        const c=battle(rule("readied"),rule("extra-attack"))
        c.state.turn.actor=c.target
        c.roll(.5)
        const hit=c.sim.applyDamage.bind(c.sim)
        let n=0
        c.sim.applyDamage=(...args)=>{
            hit(...args)
            n++
            if(moved)c.target.position={x:25,y:20}
        }
        c.sim.resolveAttackDamage(c.state,c.actor,c.target,c.action,c.roller,c.roundStats,{...c.action,opportunity:true})
        assert.equal(n,moved?1:2)
    }
})
