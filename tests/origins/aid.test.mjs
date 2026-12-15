import test from "node:test"
import assert from "node:assert/strict"

import {setup,fighter} from "../srd/duel.mjs"
import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {readPacks} from "../heroes/srd-fixture.mjs"
import {CombatActionModel,DiceRoller} from "../../scripts/combat-simulator.mjs"
import {originActions,originTargets} from "../../scripts/origins/actions.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {demonDrop} from "../../scripts/origins/growth.mjs"

const {items}=await readPacks(["items"])
function kit(spent,i){
    const doc=structuredClone(items.find(i=>i.system.identifier==="healers-kit"))
    doc._stats={...doc._stats,compendiumSource:"Compendium.dnd5e.items.Item."+doc._id}
    doc.id=doc._id="medicKit"+i
    doc.system.quantity=1
    doc.system.uses.spent=spent
    return doc
}
function prepare(left=[10],extras=[rule("battle-medicine"),rule("stabilize-heal",{amount:1})]){
    const ally=fighter("friend","party",[],{currentHP:0,deathFailures:2,lifeState:"unstable"})
    const c=setup(left.map((n,i)=>kit(10-n,i)),[],[ally])
    c.actor.level=4
    c.actor.srd.skills.med={proficient:true,total:4,ability:"wis"}
    c.actor.actionSlotsRemaining=1
    c.state.turn={actor:c.actor}
    c.roller=new DiceRoller(()=>.5)
    add(c.actor,...extras)
    originActions(c.actor,CombatActionModel)
    c.ally=ally
    c.use=action=>resolveSrdAction({...c,action})
    c.kits=c.actor.actions.filter(a=>a.srd?.key==="healers-kit")
    c.aids=c.actor.actions.filter(a=>a.srd?.originKey==="battle-medicine")
    return c
}
test("Стабилизация с чертой Лекарь расходует ровно одно применение и возвращает 1 хит",()=>{
    const c=prepare()
    assert.ok(c.use(c.kits[0]))
    assert.equal(c.ally.currentHP,1)
    assert.equal(c.ally.lifeState,"active")
    assert.equal(c.actor.pools["object:medicKit0"],9)
    assert.ok(!c.sim.isActionAvailable(c.aids[0],c.state.options,c.actor))
})
test("Боевая медицина требует целого комплекта, помнит провалы смерти и иммунитет цели к повторным перевязкам",()=>{
    for(const [roll,hp] of [[.50,20],[.25,6],[.20,0]]){
        const c=prepare([10,10])
        c.roller=new DiceRoller(()=>roll)
        assert.equal(c.aids.length,2)
        assert.equal(c.aids[0].costs[0].cost,10)
        c.use(c.aids[0])
        assert.equal(c.ally.currentHP,hp)
        assert.equal(c.ally.deathFailures,2)
        assert.equal(c.actor.pools["object:medicKit0"],0)
        c.actor.actionSlotsRemaining=1
        assert.equal(c.actor.pools["object:medicKit1"]??c.aids[1].costs[0].remaining,10)
        assert.ok(c.sim.isActionAvailable(c.aids[1],c.state.options,c.actor))
        assert.ok(!c.sim.isActionAvailable(c.aids[0],c.state.options,c.actor))
        assert.deepEqual(originTargets({...c,action:c.aids[1]}),[])
    }
    const c=prepare([6,4])
    assert.ok(!c.aids.some(a=>c.sim.isActionAvailable(a,c.state.options,c.actor)))
})
test("Медицина на 5/11/17 уровнях позволяет повысить Сл ради дополнительного лечения",()=>{
    for(const [level,bonus] of [[4,0],[5,10],[11,30],[17,50]]){
        const c=prepare()
        c.actor.level=level
        c.actor.srd.skills.med.total=30
        assert.ok(c.aids.length)
        c.use(c.aids[0])
        assert.equal(c.ally.currentHP,20+bonus)
    }
})
test("Провал перевязки на 5 наносит 1к8 чистого колющего урона даже через иммунитет и поглощение",()=>{
    const c=prepare()
    c.ally.lifeState="active"
    c.ally.currentHP=60
    c.ally.immunities=["piercing"]
    add(c.ally,rule("absorb",{amount:10}))
    c.roller=new DiceRoller(()=>0)
    assert.ok(c.aids.length)
    c.use(c.aids[0])
    assert.equal(c.ally.currentHP,59)
})
test("Благословение Маиши поднимает на 1 хит только при проверке Медицины Сл 20",()=>{
    for(const [bonus,hp] of [[8,0],[9,1]]){
        const c=prepare([1],[rule("holy-path",{god:"life"})])
        c.actor.srd.skills.med.total=bonus
        c.use(c.kits[0])
        assert.equal(c.ally.currentHP,hp)
    }
})
test("Крепкий дух использует бонусное действие ровно на половине хитов и не тратит его при меньших хитах",()=>{
    for(const start of [59,60]){
        const c=battle(rule("combat-hardening",{uses:1,amount:"cond4"}))
        c.actor.currentHP=start
        c.roll(.5)
        c.next()
        if(start===60){
            assert.equal(c.actor.currentHP,60)
            assert.ok(c.get("combat-hardening"))
            c.resolve("combat-hardening")
        }
        assert.equal(c.actor.currentHP,start+6)
        assert.equal(c.actor.bonusSpent,start===60)
        assert.equal(c.actor.actionSlotsRemaining,1)
        assert.equal(c.actor.pools["origin:combat-hardening"],0)
    }
})
test("Демоническое наследие наносит именно чистый урон даже при иммунитете к некротической энергии",()=>{
    const c=battle(rule("absorb",{amount:4}))
    c.actor.immunities=["necrotic"]
    c.actor.demonBlood=11
    c.target.dead=true
    c.target.srd.kind="humanoid"
    c.roll(.5)
    demonDrop(c,c.target)
    assert.equal(c.actor.currentHP,110)
})
