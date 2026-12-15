import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {check,checkMode} from "../../scripts/srd/checks.mjs"
import {canReact,detach} from "../../scripts/srd/core.mjs"
import {attackEffectMode} from "../../scripts/srd/events.mjs"

function cast(stat){
    const c=battle(...stat?[rule("hex-master",{stat})]:[])
    const hex=new CombatActionModel({id:"hex",name:"Сглаз",actionSlot:"bonus",type:"effect",tags:["spell"],
        spellLevel:1,range:90,targetMode:"enemy",effect:{kind:"hex",concentration:true,durationRounds:100,
            targetTeam:"enemy",applyToCaster:true,attackDamageParts:[{formula:"1d6",type:"necrotic"}]}})
    c.sim.resolveEffectAction(c.state,c.actor,hex,c.roller,1,[c.target])
    c.actor.bonusSpent=true
    c.roll(.88)
    c.damage=(who=c.target)=>{
        const hp=who.currentHP
        assert.ok(c.attempt(who))
        return hp-who.currentHP
    }
    c.drop=()=>{c.target.currentHP=0;c.event({...c,actor:c.target},"drop")}
    c.release=()=>c.sim.endConcentration(c.state,c.actor)
    return c
}
test("Сглаз учитывает только атаки по своей цели, обычный к6 и к8 Мастера. Телосложение даёт ещё к8 один раз за цель",()=>{
    const c=cast("con")
    const other=c.enemy("other")
    assert.equal(c.damage(other),9)
    assert.equal(c.damage(),25)
    assert.equal(c.damage(),17)
    assert.equal(c.actor.activeEffects[0].remainingRounds,600)
    assert.ok(checkMode(c,c.target,"con").disadvantage)
    assert.ok(!checkMode(c,c.target,"dex").disadvantage)
    c.release()
    assert.ok(!checkMode(c,c.target,"con").disadvantage)
    assert.equal(c.damage(),9)
    assert.equal(cast().damage(),15)
})
test("Перенос Сглаза не тратит ячеек. Без углубления Телосложения ждёт следующего хода и требует БД",()=>{
    for(const stat of ["con","dex",null]){
        const c=cast(stat),other=c.enemy("second")
        const slot=c.actor.spellSlots[1].value
        c.drop()
        assert.equal(c.damage(other),stat==="con"?25:9)
        if(stat!=="con"){
            c.next()
            const a=c.sim.chooseAction(c.state,c.actor,{slot:"bonus"})
            assert.ok(a?.transferHex)
            assert.ok(c.sim.resolveTurnAction(c.state,c.actor,a,c.roller,c.roundStats))
            assert.ok(c.actor.bonusSpent)
            assert.ok(!c.sim.resolveTurnAction(c.state,c.actor,a,c.roller,c.roundStats))
            assert.equal(c.damage(other),stat?17:15)
        }
        assert.equal(c.actor.spellSlots[1].value,slot)
    }
})
test("Сила даёт одно преимущество после восьмёрки, Ловкость исключает только провоцированные атаки по заклинателю",()=>{
    const c=cast("str")
    const next=()=>{
        const mode={}
        attackEffectMode(c,c.target,mode,{consume:detach})
        return !!mode.advantage
    }
    assert.equal(c.damage(),17)
    assert.ok(next())
    assert.equal(c.damage(),17)
    assert.ok(!next())
    const d=cast("dex")
    assert.ok(!d.sim.reactionAttack(d.state,d.target,d.actor,{position:{x:8,y:1}}))
    assert.ok(d.sim.meleeStrike(d.state,d.target,d.actor))
    d.release()
    assert.ok(d.sim.reactionAttack(d.state,d.target,d.actor))
})
test("Интеллект наказывает за провал проверки и на восьмёрке блокирует реакции",()=>{
    const c=cast("int")
    const t=c.target
    check(c,t,"str",0)
    assert.equal(t.currentHP,120)
    check(c,t,"str",40)
    assert.equal(t.currentHP,112)
    assert.ok(!canReact(t))
    c.state.srdTurn++
    c.event({...c,actor:t},"end")
    assert.ok(canReact(t))
})
test("Мудрость уменьшает пассивное Восприятие, Харизма замедляет, оба эффекта снимаются с концентрацией",()=>{
    const c=cast("wis")
    const perception=()=>c.sim.perception(c.target,c.actor,c.state.options)
    const p=perception()
    c.release()
    assert.equal(perception()-p,3)
    const d=cast("cha")
    const speed=d.sim.fullMovement(d.target)
    d.release()
    assert.equal(d.sim.fullMovement(d.target)-speed,10)
})

import {liftHex} from "../../scripts/origins/hex.mjs"
test("Снятие проклятия прекращает только обычный Сглаз. Концентрация с переносом убирает наблюдение за обеими целями",()=>{
    for(const stat of ["cha",null]){
        const c=cast(stat)
        const other=c.enemy("other")
        liftHex(c,c.target)
        if(!stat){
            assert.ok(!c.target.hexes)
            assert.ok(!c.actor.concentration)
        }else{
            assert.ok(c.target.hexes)
            const full=c.sim.fullMovement(other)
            c.drop()
            c.next()
            const a=c.sim.chooseAction(c.state,c.actor,{slot:"bonus"})
            assert.ok(c.sim.resolveTurnAction(c.state,c.actor,a,c.roller,c.roundStats))
            assert.ok(!c.target.hexes)
            assert.equal(c.sim.fullMovement(c.target),full)
            assert.equal(c.sim.fullMovement(other),full-10)
            c.release()
            assert.ok(!other.hexes)
            assert.equal(c.sim.fullMovement(other),full)
        }
        assert.equal(c.state.huntersMarks.size,0)
    }
})
