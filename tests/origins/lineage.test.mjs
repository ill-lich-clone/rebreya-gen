import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule} from "./fixture.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {beforeRoll,saveAdvantage} from "../../scripts/origins/rolls.mjs"
import {demonDrop} from "../../scripts/origins/growth.mjs"
import {trainedCapacity,countGrants} from "../../scripts/origins/capacity.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"

test("Злопамятный даёт преимущество в первом раунде против избранного типа и помеху на провоцированную атаку в любом раунде",()=>{
    const c=battle(rule("grudge",{kind:"dragon"}))
    const test=(a,b,o)=>beforeRoll(c.state,a,{},b,c.action,{opportunity:o})
    c.target.srd.kind="undead"
    assert.ok(!test(c.actor,c.target).advantage)
    c.target.srd.kind="dragon"
    assert.ok(test(c.actor,c.target).advantage)
    c.state.round=3
    assert.ok(!test(c.actor,c.target).advantage)
    assert.ok(!test(c.target,c.actor).disadvantage)
    assert.ok(test(c.target,c.actor,true).disadvantage)
    assert.ok(featByHeading.get(2374).choices[0].options.some(o=>o.effects?.[0].kind==="dragon"))
})
test("Отказ от божественности даёт преимущество против небожителей, уменьшает скорость и при успехе, продлевается одним спасброском",()=>{
    for(const success of [false,true]){
        const c=battle(rule("renounce",{range:30,save:"wis",uses:"pb",ability:"class"}))
        c.target.srd.kind="celestial"
        c.target.speed=30
        c.target.movement={walk:30,fly:60}
        c.target.saveBonuses.wis=success?30:-30
        c.roll(.5)
        assert.ok(beforeRoll(c.state,c.actor,{},c.target,c.action,c.action).advantage)
        c.resolve("renounce")
        assert.equal(c.actor.pools["origin:renounce"],2)
        assert.equal(c.actor.bonusSpent,true)
        assert.equal(c.target.movement.walk,15)
        assert.equal(c.target.movement.fly,30)
        assert.ok(!has(c.target,"restrained"))
        assert.equal(effect(c.target,"origin-renounce")?.fear,success?0:2)
        assert.equal(check(c,c.target,"int",16)>=16,success)
        c.target.saveBonuses.wis=30
        c.event({...c,actor:c.target},"end")
        assert.equal(c.target.movement.walk,30)
        assert.equal(c.target.movement.fly,60)
        assert.ok(!effect(c.target,"origin-renounce"))
    }
})
test("Предел крови меняет реальный порог 8 или 20, преимущество получает только Контроль гнева",()=>{
    for(const n of [8,20]){
        const r=rule("blood-limit",{max:n})
        const c=battle(r)
        c.roll(.5)
        c.actor.demonBlood=n-2
        c.target.dead=true
        c.target.srd.kind="humanoid"
        demonDrop(c,c.target)
        assert.equal(c.actor.demonBlood,n-1)
        demonDrop(c,c.target)
        assert.equal(c.actor.demonBlood,0)
        assert.equal(saveAdvantage(c.actor,"con",{srd:{key:"origin-blood"}}),n===20)
        assert.equal(trainedCapacity(rule("demon-form"),6,countGrants([r]))??1,n===8?2:1)
    }
})
test("Демоническое пиршество даёт топот только в форме, один раз, включая союзников, создаёт трудную местность",()=>{
    const c=battle(rule("demon-form",{uses:2}),rule("blood-limit",{max:8}))
    c.actor.srd.sizeRank=2
    c.actor.position={x:4,y:4}
    c.target.position={x:6,y:4}
    const ally=c.ally("friend",{position:{x:4,y:6}})
    for(const t of [ally,c.target])t.saveBonuses.str=-20
    c.roll(.5)
    assert.ok(c.get("blood-limit","bonus"))
    c.resolve("blood-limit","bonus")
    assert.equal(c.actor.bonusSpent,false)
    c.resolve("demon-form","enter")
    c.next()
    c.resolve("blood-limit","bonus")
    for(const t of [ally,c.target])assert.ok(has(t,"prone"))
    assert.equal(c.state.srdZones.filter(e=>e.zone.kind==="difficultTerrain").length,1)
    c.next()
    c.resolve("blood-limit","bonus")
    assert.equal(c.actor.bonusSpent,false)
})
