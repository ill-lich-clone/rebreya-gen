import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule} from "./fixture.mjs"
import {check,contest,importChecks} from "../../scripts/srd/checks.mjs"
import {has} from "../../scripts/srd/core.mjs"

test("Уверенный атлет заменяет только выгодный бросок целиком без прибавок и без расхода",()=>{
    const c=battle(rule("steady-athlete"))
    let dice=0
    c.roller.d20=()=>{dice++;return 1}
    const a=c.actor,b=c.target
    assert.equal(check(c,a,"str",13,{skill:"ath",total:6}),13)
    assert.equal(dice,0)
    assert.equal(check(c,a,"str",14,{skill:"ath",total:6}),7)
    assert.equal(check(c,a,"str",12,{skill:"acr",total:6}),7)
    const margin={}
    assert.ok(contest(c,{actor:a,skill:"ath",ability:"str",total:-1},{actor:b,ability:"dex",total:10},margin))
    assert.equal(margin.margin,2)
    assert.equal(dice,3)
})
test("Угрожающий прибавляет Силу вместо Харизмы, сохраняя мастерство Запугивания",()=>{
    const c=battle(rule("strength-intimidation"))
    c.actor.abilityMods.str=4
    c.actor.abilityMods.cha=-1
    c.roll(0)
    importChecks(c.actor,{skills:{itm:{value:2,total:5}}},true)
    assert.equal(check(c,c.actor,"cha",10,{skill:"itm"}),11)
    assert.equal(check(c,c.actor,"cha",10),0)
    c.actor.abilityMods.str=-2
    assert.equal(check(c,c.actor,"cha",10,{skill:"itm"}),6)
})
test("Пугающий заменяет атаку и действует до конца хода гуманоида, рык расширяет выбор",()=>{
    for(const [intelligence,kind,mass,works] of [[2,"humanoid",false,true],[3,"dragon",false,false],
        [2,"dragon",true,false],[3,"dragon",true,true]]){
        const c=battle(rule("strength-intimidation"),...mass?[rule("mass-threat",{uses:3})]:[])
        Object.assign(c.target.srd,{intelligence,kind})
        c.roll(.9)
        assert.ok(c.get("strength-intimidation"))
        assert.equal(!!c.resolve("strength-intimidation"),works)
        assert.equal(c.actor.actionSlotsRemaining,works?0:1)
        assert.equal(c.actor.bonusSpent,false)
        assert.equal(has(c.target,"frightened"),works)
        if(works){
            assert.equal(c.target.conditions.at(-1).fearValue,2)
            c.state.srdTurn++
            c.event({...c,actor:c.target},"end")
            assert.ok(!has(c.target,"frightened"))
        }
    }
})
test("Устрашающий рык за БМ применений затрагивает союзников, успех смягчает эффект, иммунитет спасает",()=>{
    const c=battle(rule("mass-threat",{uses:3,ability:"class"}))
    const ally=c.ally("near"),b=c.enemy("immune"),far=c.enemy("far",{position:{x:10,y:0}})
    b.conditionImmunities.push("frightened")
    c.roll(.99)
    assert.ok(c.get("mass-threat"))
    assert.ok(c.resolve("mass-threat"))
    assert.equal(c.actor.pools["origin:mass-threat"],2)
    assert.equal(c.target.conditions.at(-1).fearValue,1)
    assert.equal(ally.conditions.at(-1).fearValue,1)
    assert.ok(![c.actor,b,far].some(t=>has(t,"frightened")))
})

test("Отталкивающий возглас отпускает на 5 или 10 футов, полная версия путает неподвижную цель",()=>{
    for(const [v,immobile,distance] of [["weak",false,5],["strong",false,10],["strong",true,0],["weak",true,0]]){
        const c=battle(rule("push-voice",{ability:"class"}))
        c.roll(0)
        const {actor,target,sim,state}=c
        actor.position={x:2,y:2}
        target.position={x:3,y:2}
        actor.reactionAvailable=false
        target.movementSpent=15
        if(immobile)target.conditions.push({id:"grappled"})
        assert.ok(c.get("push-voice",v))
        assert.ok(c.resolve("push-voice",v))
        assert.equal(sim.distance(state,actor,target),5+distance)
        assert.equal(!!target.originDazed,immobile && v==="strong")
        assert.equal(target.movementSpent,15)
        assert.equal(actor.bonusSpent,v==="weak")
        assert.equal(target.reactionAvailable,true)
    }
})
