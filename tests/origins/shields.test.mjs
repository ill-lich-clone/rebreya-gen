import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {save} from "../../scripts/srd/core.mjs"
import {setup} from "../srd/duel.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {prepareGuards} from "../../scripts/srd/guards.mjs"
import {coverBetween} from "../../scripts/scene/interposition.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
const equipped=(a,n=2)=>Object.assign(a.srd,{carriesShield:true,shieldBonus:n})
const shield=rule("shield-master")
test("Щит добавляет базовые 2 к Ловкости или заменяет модификатор полным КД щита, если это выгодно",()=>{
    for(const [mode,dex,expected] of [["base",2,4],["replace",1,5],["replace",6,6]]){
        const c=battle(shield,rule("shield-save",{mode}))
        const a=c.actor
        a.abilityMods.dex=dex
        a.saveBonuses.dex=dex+3
        equipped(a,5)
        c.roll(.5)
        const total=()=>{const result={};save(c,a,"dex",30,{result});return result.total}
        assert.equal(total(),11+expected+3)
        assert.ok(a.reactionAvailable)
        a.srd.carriesShield=false
        assert.equal(total(),11+dex+3)
    }
})
test("Поднять щит объявляется до броска, как у Уклонения, только на Ловкость с половинным уроном",()=>{
    for(const [half,ab,dc,dmg,taken] of [[true,"dex",10,0,true],[true,"dex",20,10,true],[false,"dex",20,20,false],[true,"con",20,20,false]]){
        const c=battle(shield)
        equipped(c.actor)
        const breath=new CombatActionModel({id:"flame",name:"Пламя",type:"save",actionSlot:"action",damageType:"fire",
            damageFormula:"20",saveDC:dc,saveAbility:ab,tags:half?["saveHalf"]:[]})
        c.roll(.5)
        c.roller.d20=()=>{assert.equal(c.actor.reactionAvailable,!taken);return 11}
        c.sim.resolveSaveDamage(c.state,c.target,c.actor,breath,c.roller,c.roundStats)
        assert.equal(c.actor.currentHP,120-dmg)
        assert.equal(c.actor.reactionAvailable,!taken)
    }
})
test("Огненный шар и Вариант Уклонение не получают две реакции от одного щита",()=>{
    for(const evasion of [false,true]){
        const c=setup(["fireball"])
        add(c.target,shield)
        c.target.srd.evasion=evasion
        equipped(c.target)
        c.roller=new DiceRoller(()=>.5)
        c.action.saveDC=18
        c.state.turn={actor:c.actor}
        assert.ok(resolveSrdAction(c))
        assert.equal(c.target.currentHP,104)
        assert.equal(c.target.reactionAvailable,evasion)
    }
})
test("Стиль Защита даёт половинное укрытие ровно одному союзнику подходящего размера и не пробивает стену",()=>{
    const c=battle(rule("shield-cover",{range:5}))
    equipped(c.actor)
    const a=c.ally("light",{position:{x:0,y:1},AC:12}),b=c.ally("other",{position:{x:1,y:2},AC:16})
    const big=c.ally("big",{position:{x:1,y:0},AC:8})
    big.srd.sizeRank=4
    prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
    const cover=t=>coverBetween(c.state,c.target,t)
    assert.equal(cover(a),2)
    assert.equal(cover(b),0)
    assert.equal(cover(big),0)
    c.state.world={cover:()=>5}
    assert.equal(cover(a),5)
    c.state.world={cover:()=>0,lineOfEffect:()=>false}
    assert.equal(cover(a),0)
    delete c.state.world
    a.position.x=-3
    assert.equal(cover(a),0)
    c.actor.srd.carriesShield=false
    assert.equal(cover(b),0)
})

import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {originTargets} from "../../scripts/origins/actions.mjs"
const shove=rule("shove",{distance:10}),strong=rule("strong-shove",{margin:5}),extra=rule("reactive-shove",{uses:1})
function bash(...rules){
    const c=battle(...rules)
    c.actor.srd.grappleBonus=11
    c.target.srd.escapeBonus=3
    c.roll(.5)
    return c
}
test("Толчок щитом возможен после атаки, даже при промахе. Без щита и до атаки недоступен",()=>{
    const c=bash(shield)
    const a=c.get("shield-master")
    assert.ok(a)
    const ready=()=>originTargets({...c,action:a}).length
    equipped(c.actor)
    assert.equal(ready(),0)
    c.roll(0)
    c.attempt()
    assert.equal(ready(),1)
    c.actor.srd.carriesShield=false
    assert.equal(ready(),0)
    equipped(c.actor)
    c.roll(.5)
    c.resolve("shield-master")
    assert.equal(c.target.position.x,3)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.next()
    c.target.position={x:2,y:1}
    assert.equal(ready(),0)
})
test("Сильный толчок даёт 10 футов, Вышибала при перевесе на 5 даёт 20, равенство не сдвигает",()=>{
    for(const [margin,x] of [[0,2],[1,4],[4,4],[5,6]]){
        const c=bash(shove,strong)
        c.target.srd.escapeBonus=11-margin
        assert.ok(c.get("shove"))
        c.resolve("shove")
        assert.equal(c.target.position.x,x)
        assert.equal(c.actor.actionSlotsRemaining,0)
    }
})
test("Закрытая дверь прерывает толчок и даёт урон за столкновение. Открытая пропускает",()=>{
    for(const [ds,x,hp] of [[0,3,104],[1,6,120]]){
        const c=bash(shove,strong)
        c.state.scene=captureScene({width:1700,height:1100,grid:{type:1,size:100,distance:5,units:"ft"},
            walls:[{id:"gate",c:[400,0,400,900],move:20,sight:20,light:20,door:1,ds}]})
        c.target.start=true
        startEncounter(c.sim,c.state,c.state.scene)
        const before=Array.from(c.state.world.doors)
        assert.ok(c.get("shove"))
        c.resolve("shove")
        assert.equal(c.target.position.x,x)
        assert.equal(c.target.currentHP,hp)
        assert.deepEqual(Array.from(c.state.world.doors),before)
    }
})
test("Заряженный толчок не тратит обычное действие и только Реактивный провокатор вызывает провоцированную атаку",()=>{
    for(const charged of [false,true]){
        const c=bash(shove,strong,...charged?[extra]:[])
        const friend=c.ally("warrior",{position:{x:2,y:2}})
        friend.actions=[strike()]
        assert.ok(c.get("shove"))
        c.resolve("shove")
        assert.equal(c.actor.actionSlotsRemaining,Number(charged))
        assert.equal(c.actor.bonusSpent,false)
        // Both the shover and the ally are in reach when the enemy leaves.
        assert.equal(c.target.currentHP,charged?106:120)
        assert.equal(c.actor.reactionAvailable,!charged)
        assert.equal(friend.reactionAvailable,!charged)
        if(charged)assert.equal(c.actor.pools["origin:reactive-shove"],0)
    }
})

test("Существо на пути толчка может отскочить реакцией или получить такой же урон от столкновения",()=>{
    for(const success of [false,true]){
        const c=bash(shove,strong)
        const another=c.enemy("other",{position:{x:4,y:1}})
        another.saveBonuses.dex=success?10:-10
        c.state.scene=captureScene({width:1700,height:1100,grid:{type:1,size:100,distance:5,units:"ft"}})
        c.target.start=another.start=true
        startEncounter(c.sim,c.state,c.state.scene)
        c.resolve("shove")
        assert.equal(another.reactionAvailable,false)
        assert.equal(c.target.position.x,success?6:3)
        assert.equal(c.target.currentHP,success?120:104)
        assert.equal(another.currentHP,c.target.currentHP)
    }
})
