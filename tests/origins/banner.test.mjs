import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {feat,equipped,weapon} from "./equipment.mjs"
import {prepareGuards} from "../../scripts/srd/guards.mjs"
import {save} from "../../scripts/srd/core.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {freeHand} from "../../scripts/srd/objects.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"
import {captureScene} from "../../scripts/scene/scene.mjs"

const banner=(mode,hand=false)=>rule("banner",{mode,hand})
const upgrade=mode=>rule("advanced-banner",{mode,...mode==="rally"&&{uses:1}})
function setup(mode,second=null,hand=false){
    const c=battle(banner(mode,hand),...second?[upgrade(mode),upgrade(second)]:[])
    if(hand)c.actor.srd.heldObjects=[{sourceId:"swing"}]
    prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
    c.roll(.5)
    return c
}
test("Знамя вдохновения превращает недобор 3 в попадание, расход на существо, простой вариант восстанавливается только спустя 10 минут",()=>{
    const c=setup("inspire")
    c.target.AC=22
    assert.ok(c.attempt())
    assert.ok(!c.attempt())
    c.state.round+=10
    assert.ok(!c.attempt())
    c.state.round+=90
    assert.ok(c.attempt())
})
test("Соседнее знамя помогает также противнику, эффект не складывается и не тратится на натуральную единицу",()=>{
    const c=setup("inspire")
    const near=c.ally("other")
    add(near,banner("inspire"))
    prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
    c.target.AC=23
    assert.ok(!c.attempt())
    c.actor.AC=22
    const respond=()=>c.sim.resolveAttackDamage(c.state,c.target,c.actor,c.action,c.roller,c.roundStats)
    c.roll(0)
    assert.ok(!respond())
    c.roll(.5)
    assert.ok(respond())
    assert.ok(!respond())
})
test("Простое знамя за спиной штрафует Ловкость до установки, в руке занимает свободную руку без штрафа",()=>{
    for(const hand of [false,true]){
        const c=setup("inspire",null,hand)
        assert.equal(save(c,c.actor,"dex",13),hand)
        assert.equal(freeHand(c.actor),!hand)
        assert.ok(c.get("banner"))
        c.resolve("banner")
        assert.equal(c.actor.bonusSpent,true)
        assert.equal(freeHand(c.actor),true)
        assert.ok(save(c,c.actor,"dex",13))
        assert.equal(c.actor.actionSlotsRemaining,1)
    }
})
test("Знамя устрашения меняет только Сл против испуга и проверку Запугивания союзника",()=>{
    const c=setup("dread")
    assert.equal(check(c,c.actor,"cha",16,{skill:"itm"}),16)
    assert.equal(check(c,c.target,"cha",16,{skill:"itm"}),14)
    assert.equal(check(c,c.actor,"cha",16,{skill:"per"}),14)
    assert.ok(save(c,c.target,"wis",15))
    c.action.srd={control:"frightened"}
    assert.equal(save(c,c.target,"wis",15),false)
})
test("Знамя защиты и сопротивления комбинируются и обновляются для каждого через минуту, дальность меняется при установке",()=>{
    const c=setup("defend","resist"),a=c.actor,t=c.target
    assert.ok(save(c,a,"dex",13))
    c.hurt(10)
    c.hurt(10)
    assert.equal(a.currentHP,106)
    assert.ok(save(c,a,"wis",18))
    assert.equal(save(c,a,"wis",18),false)
    t.position.x=4
    assert.equal(save(c,t,"wis",18),false)
    c.resolve("banner")
    assert.ok(save(c,t,"wis",18))
    c.state.round+=10
    c.hurt(10)
    assert.equal(a.currentHP,102)
    assert.ok(save(c,a,"wis",18))
    a.position.x=6
    assert.equal(save(c,a,"wis",18),false)
})
test("Знамя воодушевления даёт временные хиты один раз только выбранным союзникам",()=>{
    const c=setup("defend","rally"),ally=c.ally("ally"),out=c.ally("out",{position:{x:10,y:1}})
    assert.ok(c.get("advanced-banner","bonus"))
    c.resolve("advanced-banner","bonus")
    assert.deepEqual([c.actor,ally,out,c.target].map(t=>t.tempHP),[5,5,0,0])
    assert.equal(c.actor.pools["origin:advanced-banner"],0)
})
test("Идентификаторы Main поднимают обе выбранные эмблемы и сохраняют отмеченную руку",()=>{
    const c=equipped([weapon(),feat(259,{banner:"inspire-hand"}),feat(972,{emblem:"defend",second:"resist"})])
    assert.equal(c.actor.srd.origins.rules.banner[0].hand,true)
    assert.deepEqual(c.actor.srd.origins.rules["advanced-banner"].map(r=>r.mode),["defend","resist"])
    c.sim.applyDamage(c.state,c.target,c.actor,c.get("spear"),10,c.roundStats,{roller:c.roller})
    assert.equal(c.actor.currentHP,81)
})
test("Знамя скорости удешевляет только шаги в установленной области. Пересчёт затрагивает кеш маршрута",()=>{
    const c=setup("speed")
    const {actor:a,target:t,sim,state}=c
    t.position.x=8
    a.start=t.start=true
    state.roller=c.roller
    startEncounter(sim,state,captureScene({id:"map",width:1400,height:500,
        grid:{size:100,distance:5,units:"ft",type:1},environment:{globalLight:{enabled:true,bright:true}}}))
    const path=()=>state.world.path(a,t,5,state.combatants).map(x=>x.cost)
    assert.deepEqual(path(),[5,5,5,5,5,5])
    c.resolve("banner")
    assert.deepEqual(path(),[2.5,2.5,5,5,5,5])
    assert.deepEqual(state.world.path(t,a,5,state.combatants).map(x=>x.cost),[5,5,5,5,5,5])
})
test("На абстрактном поле установка ускоряет выход за ту же цену хода только в радиусе",()=>{
    const c=setup("speed")
    const {actor:a,target:t,sim,state}=c
    a.speed=20
    t.position.x=9
    c.resolve("banner")
    sim.moveTowardTargetRange(state,a,t,5,c.roller,c.roundStats,c.action)
    assert.equal(a.position.x,6)
    assert.equal(a.movementSpent,20)
})

test("Открытие двери после установки знамени не возвращает маршрут со старым состоянием двери",()=>{
    const c=setup("speed")
    const {actor:a,target:t,sim,state}=c
    a.position.x=2
    t.position.x=6
    a.start=t.start=true
    state.roller=c.roller
    startEncounter(sim,state,captureScene({id:"map",width:1000,height:500,
        grid:{size:100,distance:5,units:"ft",type:1},walls:[{id:"gate",c:[300,0,300,500],door:1,ds:0}],
        environment:{globalLight:{enabled:true,bright:true}}}))
    c.resolve("banner")
    const doors=()=>state.world.path(a,t,5,state.combatants).filter(x=>x.doorId).length
    assert.equal(doors(),1)
    assert.ok(state.world.door("gate",true,a))
    assert.equal(doors(),0)
})
