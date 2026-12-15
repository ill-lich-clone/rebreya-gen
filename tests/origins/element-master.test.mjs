import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {effect,has,heal} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"

function study(...types){
    const c=battle(...types.map(damage=>rule("element-master",{damage,uses:3,resource:"origin:element-master"})))
    c.roll(.1)
    c.element=(type,critical=false,extra={})=>{
        const action=strike({id:"bolt",damageType:type,tags:["spell","magical","rsak"],...extra})
        c.sim.applyDamage(c.state,c.actor,c.target,action,6,c.roundStats,{roller:c.roller,critical})
    }
    c.attackBy=who=>c.sim.resolveAttackDamage(c.state,who,c.target,strike({attackBonus:22}),c.roller,c.roundStats)
    c.saveBonus=()=>c.sim.rollActiveSaveBonus(c.state,c.target,"wis",c.roller).total
    c.charges=()=>c.actor.pools["origin:element-master"]
    return c
}
test("Огонь усиливает ровно один следующий удар, а критическая специализация оглушает по спасброску",()=>{
    const c=study("fire")
    const ally=c.ally("ally")
    c.element("fire")
    const hp=c.target.currentHP
    c.roll(.5)
    c.attackBy(ally)
    assert.equal(hp-c.target.currentHP,8)
    c.element("fire")
    c.attackBy(ally)
    assert.equal(hp-c.target.currentHP,8+6+7)
    assert.equal(c.charges(),3)
    c.state.srdTurn++
    c.roll(0)
    c.element("fire",true)
    assert.ok(has(c.target,"stunned"))
    assert.equal(c.charges(),2)
})
test("Звук и кислота расходуют общий запас, обычный крит оружием не подменяет магию",()=>{
    const c=study("thunder","acid")
    const base=getArmorClass(c.target)
    c.element("thunder",true,{tags:["mwak","weaponAttack"]})
    assert.ok(has(c.target,"deafened"))
    assert.equal(c.charges(),3)
    c.state.srdTurn++
    c.element("thunder",true)
    assert.equal(c.charges(),2)
    assert.ok(has(c.target,"paralyzed"))
    c.element("acid",true)
    assert.equal(getArmorClass(c.target),base-2)
    assert.equal(c.charges(),1)
    c.state.srdTurn++
    c.event(c,"end")
    assert.equal(getArmorClass(c.target),base)
})
test("Психический и электрический штрафы действуют на разные броски ровно по разу",()=>{
    const c=study("psychic","lightning")
    c.element("psychic")
    c.element("lightning",true)
    assert.equal(c.target.reactionAvailable,false)
    assert.equal(c.actor.reactionAvailable,false)
    c.roll(.5)
    assert.equal(c.saveBonus(),-3)
    assert.equal(c.saveBonus(),0)
    c.roll(.25)
    const hit=()=>c.sim.resolveAttackDamage(c.state,c.target,c.actor,strike(),c.roller,c.roundStats)
    assert.ok(!hit())
    assert.ok(hit())
})
test("Сила задевает ещё одного противника и сбивает с ног, ослабление 3 уменьшает Силу, исцеление вдвое",()=>{
    const c=study("force","necrotic")
    const e=c.enemy("next"),hp=e.currentHP,t=c.target
    c.element("force",true)
    assert.equal(hp-e.currentHP,c.actor.proficiencyBonus)
    assert.ok(has(t,"prone"))
    const str=t.abilityMods.str
    c.element("necrotic",true)
    assert.equal(t.abilityMods.str,str-2)
    const before=t.currentHP
    heal(c,t,7)
    assert.equal(t.currentHP-before,3)
    c.state.srdTurn++
    c.event({...c,actor:t},"end")
    assert.equal(t.abilityMods.str,str)
    heal(c,t,7)
    assert.equal(t.currentHP-before,10)
})
test("Излучение и холод вызывают реакции на некротическую энергию и огонь",()=>{
    const c=study("radiant","cold"),t=c.target
    const speed=c.sim.fullMovement(t)
    c.element("radiant",true)
    assert.ok(has(t,"blinded"))
    c.roll(.5)
    const hp=t.currentHP
    c.element("necrotic")
    assert.equal(hp-t.currentHP,9)
    c.element("cold",true)
    assert.equal(c.sim.fullMovement(t),speed-10)
    c.element("fire")
    assert.equal(hp-t.currentHP,9+6+6+2)
    c.next()
    assert.equal(c.sim.fullMovement(t),speed)
})
test("Критическая специализация требует провала на 5 или больше и положительного урона",()=>{
    for(const [margin,immune,expected] of [[4,false,3],[5,false,2],[8,true,3]]){
        const c=study("acid")
        const t=c.target
        c.roll(.5)
        const bonus=t.saveBonuses.wis??t.abilityMods.wis
        const a=strike({type:"save",saveAbility:"wis",saveDC:11+bonus+margin,damageType:"acid",tags:["spell"]})
        if(immune)t.immunities.push("acid")
        c.sim.resolveSaveDamage(c.state,c.actor,t,a,c.roller,c.roundStats,[{amount:8,type:"acid",magical:true}])
        assert.equal(c.charges(),expected)
    }
})

import {setup} from "../srd/duel.mjs"
import {add} from "./fixture.mjs"
import {runSrdAction} from "../../scripts/srd/actions.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"

test("Промах снимает метку огня, кислота срабатывает только в свой следующий ход",()=>{
    const c=study("acid","fire")
    c.element("fire")
    c.attempt(c.target,strike({attackBonus:-30}))
    assert.ok(!c.target.fireBrand)
    c.element("acid")
    const hp=c.target.currentHP
    const reply=()=>c.sim.resolveAttackDamage(c.state,c.target,c.actor,strike({attackBonus:-30}),c.roller,c.roundStats)
    reply()
    assert.equal(c.target.currentHP,hp)
    c.state.turn.actor=c.target
    c.state.srdTurn++
    reply()
    reply()
    assert.equal(c.target.currentHP,hp-3)
})
test("Провал спасброска от реального заклинания через SRD тратит заряд только при провале на пять",()=>{
    for(const margin of [4,5]){
        const c=setup(["sacred-flame"])
        add(c.actor,rule("element-master",{damage:"radiant",uses:3}))
        c.actor.actionSlotsRemaining=1
        c.action.saveDC=5+(c.target.saveBonuses.dex??c.target.abilityMods.dex)+margin
        assert.ok(runSrdAction(c,srdEvent))
        assert.ok(c.target.currentHP<120)
        assert.equal(c.actor.pools["origin:element-master"],margin===5?2:3)
    }
})
