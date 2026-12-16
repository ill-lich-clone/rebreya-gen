import test from "node:test"
import assert from "node:assert/strict"
import {arena,attack} from "./antimagic-fixture.mjs"
import {fighter} from "./duel.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {offerTemporaryHP} from "../../scripts/combat/temporary-hp.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
import {impact} from "../../scripts/srd/falling.mjs"
import {immuneToDisease} from "../../scripts/srd/restoration.mjs"

test("Щит, уже наложенный реакцией, возвращается до начала хода без второй ячейки или реакции",()=>{
    const hero=fighter("hero","party",["shield"],{AC:12})
    const c=arena({x:3,hero})
    const start=hero.spellSlots[1].value
    const cast=()=>c.sim.tryShieldReaction(c.state,hero,14,c.roller,c.roundStats)
    assert.ok(cast())
    assert.equal(getArmorClass(hero),17)
    const f=c.field()
    assert.equal(getArmorClass(hero),12)
    assert.equal(c.strike(),4)
    c.move(hero,5)
    assert.equal(getArmorClass(hero),17)
    assert.equal(hero.reactionAvailable,false)
    c.move(hero,3)
    c.sim.refreshStartOfTurnDefenses(hero)
    assert.equal(cast(),false)
    c.remove(f)
    assert.equal(getArmorClass(hero),12)
    assert.equal(hero.spellSlots[1].value,start-1)
})

test("магические временные хиты не поглощают урон в поле, после выхода остаются только неистраченные",()=>{
    const c=arena({x:3}),t=c.hero
    const entry=c.spell("heroism")
    assert.ok(offerTemporaryHP(t,10,entry))
    assert.equal(c.strike(),0)
    assert.equal(t.tempHP,6)
    const f=c.field()
    assert.equal(c.strike(),4)
    c.remove(f)
    assert.equal(c.strike(),0)
    assert.equal(t.tempHP,2)
    c.remove(entry)
    assert.equal(t.tempHP,0)
    offerTemporaryHP(t,5)
    c.field()
    assert.equal(c.strike(),0)
    assert.equal(t.tempHP,1)
})

test("обычные временные хиты, полученные в поле, не снимаются с окончанием прежнего источника",()=>{
    const c=arena({x:3}),t=c.hero
    const entry=c.spell("heroism")
    offerTemporaryHP(t,10,entry)
    const f=c.field()
    assert.ok(offerTemporaryHP(t,4))
    c.remove(f)
    c.remove(entry)
    assert.equal(t.tempHP,4)
})

test("плащ, медальон и защита от болезни не дают преимуществ в поле",()=>{
    const c=arena({x:3}),t=c.hero
    t.srd.wards={cloak:true,health:true,stabilize:true}
    const chance=()=>c.sim.estimatedAttackChance(c.state,c.actor,t,attack,false)
    assert.equal(chance(),.5625)
    assert.ok(immuneToDisease(t))
    const f=c.field()
    assert.equal(chance(),.75)
    assert.equal(!!immuneToDisease(t),false)
    t.currentHP=0
    t.lifeState="unstable"
    srdEvent({...c,actor:t},"start")
    assert.equal(t.lifeState,"unstable")
    c.remove(f)
    srdEvent({...c,actor:t},"start")
    assert.equal(t.lifeState,"stable")
})

test("магическое кольцо падения не отменяет урон от падения в сфере",()=>{
    const c=arena({x:3}),t=c.hero
    t.srd.wards={fall:true}
    const hp=t.currentHP
    impact(c,t,10)
    assert.equal(t.currentHP,hp)
    c.field()
    impact(c,t,10)
    assert.ok(t.currentHP<hp)
})

test("Поглощение стихий не даёт сопротивления до выхода из сферы и не тратит второй слот",async()=>{
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    const {adjustDamageForTraits}=await import("../../scripts/combat/damage-traits.mjs")
    const c=arena({x:3}),t=c.hero
    t.actions.push(new CombatActionModel({name:"Absorb",type:"reaction",actionSlot:"reaction",tags:["spell"],
        reaction:{kind:"absorb-elements"},spellLevel:1,consumesSpellSlot:true}))
    const fire=()=>adjustDamageForTraits(8,"fire",t)
    assert.ok(c.sim.tryAbsorbElements(c.state,t,[{amount:8,type:"fire"}]))
    const paid=t.spellSlots[1].value
    assert.equal(fire(),4)
    const f=c.field()
    assert.equal(fire(),8)
    c.remove(f)
    assert.equal(fire(),4)
    assert.equal(t.spellSlots[1].value,paid)
    c.sim.refreshStartOfTurnDefenses(t)
    assert.equal(fire(),8)
})

test("метка Поглощения стихий остаётся на ожидающем эффекте и не меняет формат урона",async()=>{
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    const c=arena({x:3}),t=c.hero
    t.actions.push(new CombatActionModel({name:"Absorb",type:"reaction",actionSlot:"reaction",tags:["spell"],
        reaction:{kind:"absorb-elements"},spellLevel:1,consumesSpellSlot:true}))
    assert.ok(c.sim.tryAbsorbElements(c.state,t,[{amount:7,type:"fire"}]))
    c.sim.refreshStartOfTurnDefenses(t)
    srdEvent({...c,actor:t},"start")
    assert.equal(t.srdAbsorbReady.magical,true)
    const hit=()=>c.sim.collectOnHitRiders(c.state,t,c.actor,attack,attack.attacks[0])
    const f=c.field()
    assert.deepEqual(hit(),[])
    assert.equal(t.srdAbsorbReady.magical,true)
    c.remove(f)
    assert.deepEqual(hit(),[{formula:"1d6",type:"fire"}])
    assert.deepEqual(hit(),[])
})
