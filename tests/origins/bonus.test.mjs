import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"

function limit(...ids){
    const c=battle(rule("bonus-limit",{uses:1}))
    const {actor,sim,state,roundStats}=c
    c.roll(.6)
    const attacks=ids.map((id,i)=>strike({id:"action-"+i,sourceId:id,name:id,actionSlot:"bonus",damageFormula:"4"}))
    actor.actions.push(...attacks)
    c.resolveAction=i=>sim.resolveTurnAction(state,actor,attacks[i],c.roller,roundStats)
    c.extra=()=>actor.pools["origin:bonus-limit"]
    c.ai=()=>sim.runTurn(state,actor,c.roller,roundStats)
    return c
}
test("Два разных бонусных действия за ход, без повторов одной способности с другим ID",()=>{
    const c=limit("Рывок А","Рывок А","Рывок Б","Рывок В")
    c.resolveAction(0)
    assert.equal(c.extra(),1)
    assert.equal(c.resolveAction(1),false)
    assert.equal(c.extra(),1)
    c.resolveAction(2)
    assert.equal(c.extra(),0)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.target.currentHP,112)
    c.resolveAction(3)
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.target.currentHP,108)
    assert.equal(c.resolveAction(3),false)
    c.next()
    c.resolveAction(0)
    c.resolveAction(2)
    assert.equal(c.target.currentHP,100)
    assert.equal(c.actor.actionSlotsRemaining,0)
})
test("ИИ использует две разные бонусные атаки, сохраняет обычную и не тратит ресурс при отсутствии второго выбора",()=>{
    for(const second of ["A","B"]){
        const c=limit("A",second)
        c.ai()
        const two=second==="B"
        assert.equal(c.actor.actionUses.A,1)
        assert.equal(c.actor.actionUses.B??0,Number(two))
        assert.equal(c.actor.actionUses["Удар"],1)
        assert.equal(c.extra(),two?0:1)
        c.ai()
        assert.equal((c.actor.actionUses.A??0)+(c.actor.actionUses.B??0),two?3:2)
    }
})
test("Замедление и недоступная цель не дают бесплатно обойти бюджет",()=>{
    const c=limit("a","b")
    c.resolveAction(0)
    c.actor.srdSlowed=true
    assert.equal(c.resolveAction(1),false)
    assert.equal(c.extra(),1)
    c.actor.srdSlowed=false
    c.target.position.x=10
    c.resolveAction(1)
    assert.equal(c.extra(),1)
    assert.equal(c.actor.actionSlotsRemaining,1)
})

test("Дополнительный слот действия не снимает ограничение на заклинание за БД",()=>{
    const c=limit("обычная","ещё")
    const {state,sim,actor,roller,roundStats}=c
    const cast=(id)=>sim.resolveTurnAction(state,actor,strike({id,name:id,sourceId:id,spellLevel:1,actionSlot:"bonus",
        tags:["spell","msak","melee"],consumesSpellSlot:true}),roller,roundStats)
    actor.turnSpellCast={}
    cast("первая")
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(cast("вторая"),false)
    assert.equal(actor.spellSlots[1].value,1)
    assert.equal(c.extra(),1)
    c.resolveAction(0)
    assert.equal(c.extra(),0)
    assert.equal(actor.actionSlotsRemaining,1)
})
