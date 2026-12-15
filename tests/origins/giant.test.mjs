import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {applyCondition,effect,has,push} from "../../scripts/srd/core.mjs"
import {prepareGuards} from "../../scripts/srd/guards.mjs"

const legacy=tribe=>rule("giant-legacy",{tribe,...tribe==="hill"?{}:{uses:tribe==="cloud"?2:3}})
test("Холмовой бастион удерживает на месте или на ногах за реакцию",()=>{
    for(const first of ["push","prone"]){
        const c=battle()
        add(c.target,legacy("hill"))
        if(first==="push"){
            push(c,c.target,10)
            assert.equal(c.target.position.x,2)
        }else assert.ok(!applyCondition(c,c.target,"prone"))
        assert.equal(c.target.reactionAvailable,false)
        assert.ok(applyCondition(c,c.target,"prone"))
    }
})
test("Ледяная реакция требует попадания атакой и урона. Снижает скорость до конца следующего хода нападающего",()=>{
    const c=battle(legacy("frost"))
    c.roll(.5)
    c.target.speed=30
    c.target.movement={walk:30}
    c.target.saveBonuses.con=-30
    c.hurt(4,{type:"srd",name:"Ловушка",tags:[],damageType:"fire"})
    assert.equal(c.actor.pools["origin:giant-legacy"],3)
    c.hurt(4)
    assert.equal(c.target.currentHP,112)
    assert.equal(c.actor.pools["origin:giant-legacy"],2)
    assert.equal(c.target.movement.walk,15)
    c.event({...c,actor:c.target},"end")
    assert.equal(c.target.movement.walk,15)
    c.turn(c.target)
    c.event({...c,actor:c.target},"end")
    assert.equal(c.target.movement.walk,30)
})
test("Облачный побег даёт сопротивление к одной атаке и переносит в свободную клетку до 30 футов",()=>{
    const c=battle(legacy("cloud"))
    const from={position:{...c.actor.position}}
    c.hurt(11)
    assert.equal(c.actor.currentHP,115)
    const d=c.sim.distance(c.state,c.actor,from)
    assert.ok(d>0 && d<=30)
    assert.equal(c.actor.reactionAvailable,false)
    assert.equal(c.actor.pools["origin:giant-legacy"],1)
    assert.equal(c.actor.bonusSpent,false)
})
test("Огненный полувеликан вспыхивает вместо удара, слепит при провале, щадит союзников",()=>{
    const c=battle(legacy("fire"))
    const ally=c.ally("ally"),foe=c.enemy("foe")
    c.roll(.5)
    c.target.saveBonuses.dex=-30
    foe.saveBonuses.dex=30
    assert.ok(c.get("giant-legacy","flash"))
    c.resolve("giant-legacy","flash")
    assert.equal(c.target.currentHP,112)
    assert.equal(foe.currentHP,116)
    assert.equal(ally.currentHP,120)
    assert.ok(has(c.target,"blinded"))
    assert.ok(!has(foe,"blinded"))
    c.next()
    assert.ok(!has(c.target,"blinded"))
})
test("Камень зачаровывается за бонус и тратится при отдельной атаке с возможностью сбить противника",()=>{
    const c=battle(legacy("stone"))
    c.roll(.5)
    c.target.saveBonuses.str=-30
    assert.ok(c.get("giant-legacy","throw"))
    c.resolve("giant-legacy","throw")
    assert.equal(c.target.currentHP,120)
    assert.equal(c.actor.actionSlotsRemaining,1)
    c.resolve("giant-legacy","charge")
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.pools["origin:giant-legacy"],2)
    c.resolve("giant-legacy","throw")
    assert.equal(c.target.currentHP,114)
    assert.ok(has(c.target,"prone"))
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.pools["origin:giant-legacy"],2)
})
test("Штормовая аура мешает атакам по носителю и в начале вражеского хода вдвое снижает скорость",()=>{
    const c=battle(legacy("storm"))
    c.target.movement={walk:30}
    c.target.speed=30
    c.target.saveBonuses.str=-30
    assert.ok(c.get("giant-legacy","vortex"))
    c.resolve("giant-legacy","vortex")
    c.turn(c.target)
    assert.equal(c.target.movement.walk,15)
    const mode={reasons:[]}
    c.event({...c,actor:c.target},"attackMode",{target:c.actor,action:c.action,mode})
    assert.equal(mode.disadvantage,true)
    c.next()
    c.turn(c.target)
    assert.equal(c.target.movement.walk,30)
})
test("Телекинетическое возмездие работает и на урон без атаки, но не повторяется без новой реакции",()=>{
    const c=battle(rule("telekinetic-reprisal",{uses:"pb",range:10,damage:"force",formula:"2d8",distance:10,save:"str"}))
    c.roll(.5)
    c.target.saveBonuses.str=-30
    c.hurt(4,{type:"srd",name:"Чары",tags:["spell"],damageType:"fire"})
    assert.equal(c.target.currentHP,110)
    assert.equal(c.target.position.x,4)
    assert.equal(c.actor.pools["origin:telekinetic-reprisal"],2)
    assert.equal(c.actor.reactionAvailable,false)
})
function defend(rule){
    const c=battle()
    c.guard=add(c.enemy("guard",{position:{x:3,y:1}}),rule)
    c.guard.actions=[strike({tags:["martial","mwak","weaponAttack"]})]
    c.roll(.5)
    prepareGuards(c.state,c.sim.distance.bind(c.sim,c.state))
    return c
}
test("Защитные крылья дают БМ к КД соседу только если это меняет попадание на промах",()=>{
    for(const [ac,spent] of [[14,false],[17,true]]){
        const c=defend(rule("wings-guard",{uses:4,amount:"pb",range:5}))
        c.target.AC=ac
        c.attempt()
        assert.equal(c.guard.pools["origin:wings-guard"],4-Number(spent))
        assert.equal(c.target.currentHP,spent?120:113)
    }
})
test("Перехват требует щит либо простое или воинское оружие и поглощает до максимума Костей Хитов",()=>{
    for(const armed of [false,true]){
        const c=defend(rule("interception"))
        if(!armed)c.guard.actions=[]
        c.guard.level=4
        c.attempt()
        assert.equal(c.target.currentHP,armed?117:113)
        assert.equal(c.guard.reactionAvailable,!armed)
    }
})
