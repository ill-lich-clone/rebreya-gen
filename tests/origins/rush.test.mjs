import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule} from "./fixture.mjs"
import {chargeStep} from "../../scripts/combat/monster-charge.mjs"

const hooves=rule("natural-attack",{die:6,type:"bludgeoning"})
const horns=rule("natural-attack",{die:6,type:"piercing"})

function lane(n,...rules){
    const c=battle(...rules)
    c.actor.speed=40
    c.target.position={x:n/5+2,y:1}
    c.roll(.60)
    c.target.AC=5
    c.target.abilityMods.str=-3
    c.go=()=>c.sim.prepareMovementForAction(c.state,c.actor,c.action,c.roller,c.roundStats)
    return c
}

test("Разбег кентавра даёт ровно один удар копытами с 30 футов к той же цели",()=>{
    for(const [n,spent,extra] of [[30,false,true],[25,false,false],[30,true,false]]){
        const c=lane(n,hooves,rule("charge",{distance:30}))
        c.actor.bonusSpent=spent
        c.go()
        c.attempt()
        assert.equal(c.actor.bonusSpent,spent||extra)
        assert.equal(c.target.currentHP,120-7-(extra?5:0))
        c.attempt()
        assert.equal(c.target.currentHP,120-14-(extra?5:0))
    }
})

test("Направление, выбранная цель, контакт и происхождение атаки ограничивают Разбег",()=>{
    for(const [dx,dy,other,opportunity] of [[0,3,false,false],[3,0,true,false],[3,0,false,true]]){
        const c=lane(30,hooves,rule("charge",{distance:30}))
        const p={x:4,y:1},q={x:7,y:1}
        const aim=other?c.enemy("other"):c.target
        chargeStep(c.state,c.actor,{x:p.x-dx,y:p.y-dy},p,15,aim)
        chargeStep(c.state,c.actor,p,q,15,aim)
        c.actor.position=q
        c.sim.resolveAttackDamage(c.state,c.actor,c.target,c.action,c.roller,c.roundStats,{...c.action,opportunity})
        assert.equal(c.actor.bonusSpent,false)
    }
})

test("Пронзающий натиск бьёт один раз после Рывка, без Рывка бонус не расходуется",()=>{
    for(const [n,extra] of [[45,true],[30,false],[90,false]]){
        const c=lane(n,horns,rule("goring-rush"))
        c.go()
        assert.equal(c.actor.bonusSpent,extra)
        assert.equal(c.target.currentHP,extra?115:120)
        if(extra)assert.equal(c.actor.actionSlotsRemaining,0)
    }
})

test("Сокрушительные рога расходуют бонус, толкают на 10 футов только после провала и учитывают размер",()=>{
    for(const [rank,str,shift,spent] of [[2,-2,2,true],[2,12,0,true],[5,-2,0,false]]){
        const c=lane(0,horns,rule("hammering-horns",{distance:10}))
        c.actor.srd.origins.source="dndsu"
        c.target.srd.sizeRank=rank
        c.target.abilityMods.str=str
        c.target.saveBonuses.str=str
        c.attempt()
        assert.equal(c.actor.bonusSpent,spent)
        assert.equal(c.target.position.x,2+shift)
    }
})

import {captureScene} from "../../scripts/scene/scene.mjs"
import {startEncounter} from "../../scripts/combat/scene-combat.mjs"

test("Маршрут на снимке сцены сохраняет натиск по прямой, сплошная стена блокирует обе атаки",()=>{
    for(const blocked of [false,true])for(const goring of [false,true]){
        const c=goring?lane(45,horns,rule("goring-rush")):lane(30,hooves,rule("charge",{distance:30}))
        c.target.start=true
        c.state.roller=c.roller
        const grid={type:1,size:100,units:"ft",distance:5,diagonals:0}
        const walls=blocked?[{_id:"barrier",c:[500,0,500,400],move:20,sight:20}]:[]
        startEncounter(c.sim,c.state,captureScene({id:"scene",width:1600,height:400,grid,walls,environment:{globalLight:{enabled:true,bright:true}}}))
        c.go()
        if(!goring && c.sim.canTarget(c.state,c.actor,c.target,c.action))c.attempt()
        assert.equal(c.actor.bonusSpent,!blocked,"натиск "+goring+" стена "+blocked)
        assert.equal(c.target.currentHP,blocked?120:goring?115:108)
    }
})
test("Ребрея разрешает сопротивляться толчку Акробатикой",()=>{
    const c=lane(0,horns,rule("hammering-horns",{distance:10}))
    c.target.abilityMods.dex=10
    c.target.saveBonuses.str=-10
    c.attempt()
    assert.ok(c.actor.bonusSpent)
    assert.equal(c.target.position.x,2)
})

test("Налётчик берёт Рывок до прямого пробега в 15+ футов. МУ 1 только на первую рукопашную атаку",()=>{
    for(const scene of [false,true])for(const [feet,spent,ok] of [[10,false,false],[15,false,true],[15,true,false],[50,false,true]]){
        const c=lane(feet,rule("charger",{distance:15}))
        if(scene){
            c.target.start=true
            c.state.roller=c.roller
            const grid={type:1,size:100,units:"ft",distance:5,diagonals:0}
            startEncounter(c.sim,c.state,captureScene({id:"scene",width:1800,height:400,grid,environment:{globalLight:{enabled:true,bright:true}}}))
        }
        c.actor.bonusSpent=spent
        c.go()
        assert.ok(c.sim.canTarget(c.state,c.actor,c.target,c.action))
        const label=scene+"/"+feet+"/"+spent
        assert.equal(c.actor.bonusSpent,spent||ok,label)
        assert.equal(c.actor.actionSlotsRemaining,1,label)
        c.attempt()
        assert.equal(c.target.currentHP,ok?109:113,label)
        c.attempt()
        assert.equal(c.target.currentHP,ok?102:106,label)
    }
})
test("Промах расходует возможность Налётчика, поворот сбрасывает прямой отрезок",()=>{
    for(const miss of [false,true]){
        const c=lane(15,rule("charger",{distance:15}))
        c.go()
        if(miss){
            c.target.AC=32
            c.attempt()
            c.target.AC=5
        }else{
            const p=c.actor.position
            chargeStep(c.state,c.actor,{...p,y:p.y-1},p,5,c.target)
        }
        c.attempt()
        assert.equal(c.target.currentHP,113)
    }
})
