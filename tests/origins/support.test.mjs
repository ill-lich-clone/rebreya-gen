import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {effect,canReact,detach} from "../../scripts/srd/core.mjs"
import {check} from "../../scripts/srd/checks.mjs"

const ace=(key,fields={})=>rule(key,{uses:3,range:30,...fields})
test("Командный клич расходует бонус и реакцию союзника, даёт ровно одну атаку с МУ 1",()=>{
    const c=battle(ace("order-attack"))
    const friend=c.ally("pal",{position:{x:2,y:2}})
    friend.actions=[strike()]
    c.roll(.5)
    assert.ok(c.resolve("order-attack","bonus"))
    assert.equal(c.target.currentHP,109)
    assert.ok(c.actor.bonusSpent && !canReact(friend))
    assert.equal(c.actor.pools["origin:order-attack"],2)
    c.next()
    assert.ok(!c.resolve("order-attack","bonus"))
    assert.equal(c.actor.pools["origin:order-attack"],2)
})
test("Поддерживающий клич применяет выбранную характеристику, к4 при получении 10 временных хитов",()=>{
    const c=battle(ace("supporting-cry",{attribute:"str"}))
    const friend=c.ally("pal",{currentHP:12,position:{x:2,y:2}})
    c.actor.abilityMods.str=2
    c.roll(.5)
    assert.ok(c.resolve("supporting-cry","bonus"))
    assert.equal(friend.tempHP,10)
    const ctx={...c,actor:friend}
    assert.equal(c.event(ctx,"attackBonus",{target:c.target,action:c.action,d20:12,margin:3}),3)
    assert.equal(check(ctx,friend,"wis",10,{total:0}),14)
    assert.equal(c.sim.rollActiveSaveBonus(c.state,friend,"wis",c.roller).total,0)
    c.state.srdTurn++
    c.event(ctx,"end")
    assert.equal(c.event(ctx,"attackBonus",{target:c.target,action:c.action,d20:12,margin:3}),0)
    assert.equal(friend.tempHP,10)
})
test("Парный тактик помогает двоим действием и одному бонусом против противника в 10 футах",()=>{
    const c=battle(rule("tandem-help",{range:10}))
    const a=c.ally("a"),b=c.ally("b")
    c.target.position.x=3
    assert.ok(c.resolve("tandem-help","bonus"))
    assert.ok(effect(a,"fey-help") && !effect(b,"fey-help"))
    c.next()
    assert.ok(c.resolve("tandem-help","encourage"))
    assert.ok(effect(a,"fey-help") && effect(b,"fey-help"))
    const action=strike()
    a.actions=[action]
    a.position.x=2
    c.sim.resolveAttackDamage(c.state,a,c.target,action,c.roller,c.roundStats)
    assert.ok(!effect(a,"fey-help") && effect(b,"fey-help"))
})
test("После получения урона Прижатый к стенке даёт +1 атакам и спасброскам, без повторной траты",()=>{
    const c=battle(rule("cornered",{uses:1,bonus:1}))
    const value=()=>c.event(c,"attackBonus",{action:c.action,target:c.target,d20:12,margin:3})
    assert.equal(value(),0)
    c.hurt(60)
    assert.equal(value(),1)
    assert.equal(c.sim.rollActiveSaveBonus(c.state,c.actor,"cha",c.roller).total,1)
    assert.equal(c.actor.pools["origin:cornered"],0)
    for(let i=0;i<10;i++)c.next()
    assert.equal(value(),0)
    c.hurt(1)
    assert.equal(value(),0)
})
test("Команда жить с 11 уровня достигает 20 футов и проверяет перерыв отдельно у цели",()=>{
    const c=battle(rule("living-command"))
    const t=c.ally("other",{position:{x:5,y:1}})
    rememberDefenders(c.state,c.actor)
    const testSave=()=>c.event({...c,actor:t},"saveFailed",{ability:"dex",dc:15,roll:12,bonus:0,mode:{}})
    assert.ok(!testSave())
    c.actor.level=11
    assert.ok(testSave())
    assert.ok(!canReact(c.actor))
    c.actor.reactionAvailable=true
    assert.ok(!testSave())
    assert.ok(canReact(c.actor))
})

test("Провокация слышна в 10 футах и действует с начала хода противника до начала хода провокатора",()=>{
    const c=battle(rule("provoke"))
    const deaf=c.enemy("deaf",{conditions:[{id:"deafened"}]})
    const far=c.enemy("far",{position:{x:4,y:1}})
    const friend=c.ally("near")
    c.target.position.x=3
    c.roll(.9)
    const bonus=t=>c.event({...c,actor:c.target},"attackBonus",{action:c.action,target:t,d20:13,margin:5})
    assert.ok(c.resolve("provoke","bonus"))
    assert.equal(bonus(c.actor),0)
    assert.ok(!c.resolve("provoke","attack"))
    c.state.srdTurn++
    c.state.turn={actor:c.target}
    c.turn(c.target)
    assert.equal(bonus(c.actor),2)
    assert.equal(bonus(friend),-3)
    assert.ok(!deaf.provoked && !far.provoked)
    c.next()
    assert.equal(bonus(c.actor),0)
})
test("три боевых клича влияют на конкретный итоговый показатель, не усиливают глухого и заканчиваются",()=>{
    for(const v of ["speed","str","con"]){
        const c=battle(ace("battle-cry",{uses:1}))
        const t=c.ally("pal"),deaf=c.ally("deaf",{conditions:[{id:"deafened"}]})
        t.srd.strength=t.strength=13
        t.srd.constitution=15
        t.actions=[strike()]
        const speed=t.speed,hp=t.maxHP,atk=t.actions[0].attackBonus
        assert.ok(c.resolve("battle-cry",v))
        assert.equal(t.speed,speed+(v==="speed"?10:0))
        assert.equal(t.maxHP,hp+(v==="con"?t.level:0))
        assert.equal(t.abilityMods.con,v==="con"?3:2)
        assert.equal(t.actions[0].attackBonus,atk+(v==="str"?1:0))
        assert.equal(t.strength,v==="str"?14:13)
        assert.ok(!effect(deaf,"battle-cry"))
        detach(c,effect(t,"battle-cry"))
        assert.equal(t.speed,speed)
        assert.equal(t.maxHP,hp)
        assert.equal(t.currentHP,hp)
        assert.equal(t.abilityMods.con,2)
        assert.equal(t.strength,13)
        assert.equal(t.actions[0].attackBonus,atk)
    }
})
