import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {feat,equipped,weapon} from "./equipment.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
import {applyGrants} from "../../scripts/origins/grants.mjs"

const dessert=a=>a.actions.find(w=>w.srd?.originKey==="treat")
const prepared=()=>battle(rule("chef",{uses:"pb"}))
test("Черта даёт поварские принадлежности или компетентность при повторе. Приготовление — отдельное решение",()=>{
    for(const prior of [0,1,2]){
        const tools={cook:{value:prior}}
        const root=featByHeading.get(1279)
        applyGrants({actor:{system:{tools,traits:{languages:{value:[]}},abilities:{},skills:{}}}},root,"chef")
        assert.equal(tools.cook.value,Math.min(2,prior+1))
        assert.equal(root.choices?.[0].options[0].id,"no")
    }
})
test("Сладости не меняют хиты до траты бонусного действия. Каждая достаётся только одному бойцу в группе",()=>{
    const c=prepared(),a=c.actor,t=c.ally("near"),second=c.ally("other"),out=c.ally("far",{position:{x:20,y:1}}),r=c.ally("reserve")
    r.engaged=false
    c.sim.rollInitiative(c.state,c.roller)
    for(const x of [a,t,second])assert.ok(dessert(x))
    for(const x of [r,out,c.target])assert.ok(!dessert(x))
    assert.equal(t.tempHP,0)
    assert.equal(a.pools["origin:chef"],0)
    t.actionSlotsRemaining=1
    c.state.turn={actor:t}
    c.sim.resolveTurnAction(c.state,t,dessert(t),c.roller,c.roundStats)
    assert.equal(t.tempHP,3)
    assert.ok(t.bonusSpent)
    assert.equal(t.actionSlotsRemaining,1)
    assert.equal(a.tempHP,0)
    t.bonusSpent=false
    t.tempHP=0
    c.sim.resolveTurnAction(c.state,t,dessert(t),c.roller,c.roundStats)
    assert.equal(t.tempHP,0)
    assert.equal(t.bonusSpent,false)
})
test("ИИ ест сладость при наличии хода, более высокий запас временных хитов сохраняется",()=>{
    const c=prepared(),a=c.actor
    c.sim.rollInitiative(c.state,c.roller)
    const sweet=dessert(a)
    assert.ok(sweet)
    a.tempHP=8
    c.sim.resolveTurnAction(c.state,a,sweet,c.roller,c.roundStats)
    assert.equal(a.tempHP,8)
    assert.equal(a.bonusSpent,false)
    a.tempHP=0
    c.sim.runTurn(c.state,a,c.roller,c.roundStats)
    assert.equal(a.tempHP,3)
})
test("Отмеченная готовая партия на листе Main сохраняет расход и не дописывает действия до запуска боя",()=>{
    const f=feat(1279,{treats:"yes"})
    f.system.uses={max:"4",spent:2}
    const c=equipped([weapon(),f])
    const a=c.actor
    assert.equal(a.pools["origin:feat1279"],2)
    assert.equal(dessert(a),undefined)
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    c.sim.rollInitiative(c.state,c.roller)
    assert.ok(dessert(a))
    assert.equal(dessert(a).costs[0].remaining,2)
    assert.equal(f.system.uses.spent,2)
})

test("Гурман начиная с четвёртого уровня отдаёт ровно одно приготовленное блюдо союзнику без расхода действий",()=>{
    const c=battle(rule("gourmet",{recipient:"ally"})),ally=c.ally("ally"),other=c.ally("other")
    c.state.options.useInitiative=false
    ally.saveBonuses.con=5
    other.saveBonuses.con=-1
    const summoned=c.ally("summoned",{saveBonuses:{con:-3}})
    summoned.summonedById=ally.id
    c.sim.rollInitiative(c.state,c.roller)
    const advantage=(actor,ability)=>{
        const mode={}
        c.event({...c,actor},"saveMode",{mode,ability,action:{},caster:c.target})
        const model=c.sim.saveRollMode(actor,ability,c.state)
        assert.equal(!!model.advantage,!!mode.advantage)
        return !!mode.advantage
    }
    assert.equal([c.actor,c.target,ally,other].filter(t=>advantage(t,"con")).length,1)
    assert.equal(advantage(c.actor,"con"),false)
    assert.equal(advantage(c.target,"con"),false)
    assert.ok(!advantage(summoned,"con"))
    assert.ok(advantage(other,"con"))
    const fed=other
    assert.equal(advantage(fed,"str"),false)
    assert.ok(!fed.bonusSpent && !fed.turnActionSpent)
    c.state.options.useAdvantage=false
    assert.equal(advantage(fed,"con"),false)
})
test("Трапеза требует подготовки. У Гурмана бонус не переходит на следующее существо при отсутствии союзников",()=>{
    for(const [level,meal,expected] of [[4,"self",true],[3,"self",false],[5,"ally",false],[5,undefined,false]]){
        const c=equipped([weapon(),feat(163,meal?{meal}:{})],level)
        const data=JSON.stringify({combatants:[c.actor]})
        const copy=readPreset(data,true).combatants[0]
        c.sim.rollInitiative(c.state,c.roller)
        assert.equal(!!c.sim.saveRollMode(c.actor,"con",c.state).advantage,expected,level+" "+meal)
        assert.equal(!!c.sim.saveRollMode(copy,"con",c.state).advantage,false)
    }
})
