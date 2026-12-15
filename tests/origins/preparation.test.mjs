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
