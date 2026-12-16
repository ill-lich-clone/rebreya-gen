import test from "node:test"
import assert from "node:assert/strict"
import {arena,attack} from "./antimagic-fixture.mjs"
import {fighter} from "./duel.mjs"
import {inside,effect} from "../../scripts/srd/core.mjs"
import {resolveSrdAction,srdEvent} from "../../scripts/srd/effects.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {spaceCanTarget,spaceAllowed} from "../../scripts/scene/space-guards.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"

test("приближение поля убирает Длинный шаг и Полёт, уход восстанавливает только оставшиеся чары",()=>{
    const c=arena(),t=c.hero
    const step=c.spell("longstrider")
    c.spell("fly")
    const read=()=>[t.speed,t.movement.walk,t.movement.fly || 0]
    assert.deepEqual(read(),[70,40,70])
    const field=c.field()
    c.move(c.actor,5)
    assert.deepEqual(read(),[30,30,0])
    c.remove(step)
    assert.deepEqual(read(),[30,30,0])
    c.move(c.actor,2)
    assert.deepEqual(read(),[60,30,60])
    c.move(t,3)
    assert.deepEqual(read(),[30,30,0])
    c.remove(field)
    assert.deepEqual(read(),[60,30,60])
})

test("Замедление при смене поля меняет скорость, КД, спасбросок и запрет реакции без её возврата после расхода",()=>{
    for (const unspent of [true,false]) {
        const mage=fighter("mage2","enemy",["slow"],{position:{x:6,y:3}})
        const c=arena({x:4,extra:[mage]}),t=c.hero
        t.reactionAvailable=unspent
        assert.ok(resolveSrdAction({...c,actor:mage,action:mage.actions.find(a=>a.srd?.key==="slow")}))
        const slow=effect(t,"slow")
        const read=()=>[t.speed,getArmorClass(t),!!t.srdSlowed,t.reactionAvailable,
            srdEvent({...c,actor:t},"save",{ability:"dex"}) || 0]
        const held=[15,10,true,false,-2], free=[30,12,false,unspent,0]
        assert.deepEqual(read(),held)
        const field=c.field()
        assert.deepEqual(read(),free)
        c.move(c.actor,1)
        assert.deepEqual(read(),held)
        c.move(c.actor,2)
        assert.deepEqual(read(),free)
        c.remove(slow)
        c.remove(field)
        assert.deepEqual(read(),free)
    }
})

test("действие с тегом магии блокируется до расхода, а физический удар с магическим состоянием остаётся",()=>{
    const c=arena({x:3}),t=c.hero
    const field=c.field()
    const action=new CombatActionModel({name:"Blind",id:"mark",type:"save",saveDC:17,saveAbility:"wis",
        tags:["magical"],conditionPayload:{id:"blinded",supported:true}})
    const rider={...attack,conditionPayload:{id:"blinded",magical:true,supported:true}}
    assert.equal(spaceAllowed(c.actor,action),false)
    assert.equal(spaceCanTarget(c.actor,t,action),false)
    assert.ok(spaceAllowed(c.actor,rider))
    assert.equal(c.sim.applyCondition(c.state,c.actor,t,rider),false)
    assert.equal(c.strike(),4)
    c.remove(field)
    assert.equal(t.conditions.length,0)
    assert.ok(spaceAllowed(c.actor,action))
    assert.ok(c.sim.applyCondition(c.state,c.actor,t,rider))
})

test("Тишина и магическая Тьма продолжаются за пределами поля и возвращаются при снятии",()=>{
    const remote=fighter("singer","party",[],{position:{x:7,y:3}})
    const c=arena({x:3,extra:[remote]}),t=c.hero
    const zone={radius:30,position:{...t.position}}
    const silence=c.spell("silence",{zone:{kind:"silence",...zone}})
    c.spell("darkness",{zone:{kind:"darkness",...zone}})
    const w=c.state.world
    const read=a=>[inside(c.state,silence,a),a.srdSilenced,w.canEmitSound(a),w.illumination(a.position)==="magicalDarkness"]
    const muted=[true,true,false,true],free=[false,false,true,false]
    assert.deepEqual(read(t),muted)
    const field=c.field()
    assert.deepEqual(read(t),free)
    assert.equal(w.canHear(c.actor,t,30),true)
    assert.deepEqual(read(remote),muted)
    c.move(c.actor,8)
    assert.deepEqual(read(t),muted)
    assert.deepEqual(read(remote),free)
    c.remove(field)
    assert.deepEqual(read(remote),muted)
})

test("магическая зона затруднённой местности подавляется только в части, занятой полем",()=>{
    const c=arena({x:3})
    const entry=c.spell("spike-growth",{zone:{kind:"difficultTerrain",position:{x:5,y:3},radius:20}})
    const check=()=>c.state.world.insideTerrain(entry.zone,c.hero)
    assert.ok(check())
    const field=c.field()
    assert.equal(check(),false)
    c.move(c.hero,7)
    assert.ok(check())
    c.move(c.hero,3)
    c.remove(field)
    assert.ok(check())
})
