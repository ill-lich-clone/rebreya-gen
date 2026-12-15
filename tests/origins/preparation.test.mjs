import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {check} from "../../scripts/srd/checks.mjs"
import {save,has,effect} from "../../scripts/srd/core.mjs"
import {maximumUses} from "../../scripts/origins/documents.mjs"
test("Коренная магия — одна проверка для двух мешочков, бонус только к провалу, один на носителя",()=>{
    for(const success of [true,false]){
        const c=battle(rule("root-magic",{uses:2})),{actor:a,state,sim}=c
        a.level=11
        const b=c.ally("friend")
        const d=c.ally("third")
        a.srd.skills.rel={ability:"int",total:success?9:8,proficient:true}
        c.roll(.5)
        sim.rollInitiative(state,c.roller)
        assert.equal(a.rootPouch?.die,success?5:3)
        assert.equal([b,d].filter(t=>t.rootPouch).length,1)
        const ally=b.rootPouch?b:d
        assert.ok(save(c,ally,"cha",5))
        assert.ok(!save(c,ally,"cha",30))
        assert.ok(ally.rootPouch)
        ally.saveBonuses.cha=0
        assert.equal(save(c,ally,"cha",14),success)
        assert.ok(!ally.rootPouch)
        assert.equal(a.pools["origin:root-magic"],1)
        assert.ok(!save(c,ally,"cha",14))
        assert.ok(a.rootPouch)
        assert.equal(maximumUses(rule("root-magic",{uses:1}),11,{}),2)
        assert.equal(maximumUses(rule("root-magic",{uses:1}),10,{}),1)
    }
})
test("Словарный запас сравнивает полные показатели Интеллекта и учитывает память только при разговоре",()=>{
    const c=battle(rule("vocabulary")),{actor:a,target:t}=c
    a.srd.intScore=15
    t.srd.intScore=14
    c.roll(.5)
    const talk=()=>check(c,a,"cha",10,{skill:"dec",total:0,opponent:t})
    assert.equal(talk(),13)
    add(a,rule("memory"))
    assert.equal(talk(),14)
    t.srd.intScore=15
    assert.equal(talk(),9)
    assert.equal(check(c,a,"cha",10,{opponent:t,total:0}),11)
})
test("Совет историка тратит действие, даёт половину БМ или весь БМ к следующей проверке, не к спасброску",()=>{
    for(const success of [false,true]){
        const c=battle(rule("historic-help")),{actor:a}=c
        const friend=c.ally("friend",{position:{x:2,y:2}})
        c.roll(.5)
        a.srd.skills.his={ability:"int",total:success?9:8,proficient:true}
        assert.ok(c.resolve("historic-help"))
        assert.ok(a.turnActionSpent && effect(friend,"historic-help"))
        assert.ok(save(c,friend,"wis",5))
        assert.equal(check(c,friend,"str",15,{total:0}),success?14:12)
        assert.equal(check(c,friend,"str",15,{total:0}),11)
    }
})

import {understands} from "../../scripts/srd/monster-support.mjs"
import {feat,weapon,equipped} from "./equipment.mjs"
test("Друг морских обитателей позволяет объясняться с пловцом, временная скорость плавания не даёт общего языка",()=>{
    const {actor:a,target:b}=battle(rule("sea-talk"))
    a.srd.languages=["elvish"]
    b.srd.languages=[]
    b.movement.swim=30
    assert.ok(!understands(a,b))
    b.srd.swim=30
    assert.ok(understands(a,b))
    assert.ok(understands(b,a))
    delete a.srd.origins
    assert.ok(!understands(a,b))
})
test("Ваяние времени на листе Main даёт ровно три хода с преимуществом и разрешает бить в каждом",()=>{
    const c=equipped([feat(2323),weapon()],18)
    const {actor:a,target:t,sim,roller,state,roundStats}=c
    const action=a.actions.find(a=>a.srd?.originKey==="sculpt-time")
    assert.ok(action)
    const original=sim.takeTurn.bind(sim)
    let turns=0
    sim.takeTurn=()=>{
        if(!turns++)return sim.resolveTurnAction(state,a,action,roller,roundStats)
        assert.ok(!sim.canAct(t))
        assert.equal(check(c,a,"cha",1,{total:0}),11)
        return original(state,a,roller,roundStats)
    }
    const flags=[]
    const roll=roller.d20Result.bind(roller)
    roller.d20Result=(mode)=>{flags.push(mode.advantage);return roll(mode)}
    state.turn=null
    assert.ok(sim.runTurn(state,a,roller,roundStats))
    assert.equal(turns,4)
    assert.equal(a.actionUses.spear,3)
    assert.ok(flags.length>=6 && flags.every(Boolean))
    assert.ok(sim.canAct(t) && !state.srdTimeStop)
    assert.equal(a.pools[action.costs[0].key],0)
})
