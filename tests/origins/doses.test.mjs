import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {projectOrigins} from "../../scripts/origins/projection.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {has} from "../../scripts/srd/core.mjs"
import {resistsDamage} from "../../scripts/combat/damage-traits.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"

const quick=rule("quick-poison"),master=rule("poisoner",{convertAt:10})
function dose(rules,quantity=1,crafted=false){
    const c=battle(...rules)
    const i={_id:"sample",type:"consumable",system:{type:{value:"poison",subtype:"injury"},
        uses:{max:crafted?1:3,spent:0},quantity}}
    if(crafted)i.flags={"rebreya-gen":{originDose:"poisoner"}}
    else i._stats={compendiumSource:"Compendium.dnd5e.items.Item.eVbPkYjpl29RE2uW"}
    const a=c.action=strike({damageType:"piercing",sourceId:"test"})
    c.actor.actions=[a]
    projectOrigins({},c.actor,null,[i],CombatActionModel)
    c.target.saveBonuses.con=-16
    c.roll(.5)
    c.hit=()=>{
        const hp=c.target.currentHP
        c.attempt(c.target,a)
        return hp-c.target.currentHP
    }
    return c
}
test("Дроу не получает бесплатный запас и тратит бонусное действие лишь при наличии расходника",()=>{
    const empty=dose([quick],0)
    assert.ok(!empty.get("quick-poison","basic"))
    const c=dose([quick])
    assert.equal(c.get("quick-poison","basic")?.actionSlot,"bonus")
    c.resolve("quick-poison","basic")
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.pools["dose:basic"],0)
    assert.equal(c.hit(),10)
    assert.equal(c.hit(),10)
    for(let i=0;i<10;i++)c.next()
    assert.equal(c.hit(),7)
})
test("Отравитель срабатывает один раз при попадании, повторный спасбросок не расходует дозу",()=>{
    const c=dose([master],1,true)
    assert.equal(c.get("poisoner","poisoner")?.actionSlot,"bonus")
    c.resolve("poisoner","poisoner")
    c.roll(0)
    assert.equal(c.hit(),0)
    c.roll(.5)
    assert.equal(c.hit(),17)
    assert.ok(has(c.target,"poisoned"))
    c.turn(c.target)
    c.event({...c,actor:c.target},"end")
    assert.ok(!has(c.target,"poisoned"))
    assert.equal(c.hit(),7)
})
test("Дроу-отравитель наносит одну дозу частью атаки и не тратит бонусное действие",()=>{
    const c=dose([master,quick],2,true)
    assert.ok(!c.get("quick-poison","poisoner"))
    assert.ok(!c.get("poisoner","poisoner"))
    assert.equal(c.hit(),17)
    assert.equal(c.hit(),7)
    assert.equal(c.actor.bonusSpent,false)
    assert.equal(c.actor.pools["dose:poisoner"],1)
    c.next()
    c.target.saveBonuses.con=22
    assert.equal(c.hit(),7)
    assert.equal(c.actor.pools["dose:poisoner"],0)
})
test("Безумная зараза меняет защиту при половине хитов и усиливает только первую попытку хода",()=>{
    const c=dose([rule("branch-infection")],0)
    assert.equal(resistsDamage(c.actor,"poison"),true)
    assert.equal(getArmorClass(c.actor),c.actor.AC)
    c.actor.currentHP=c.actor.maxHP/2
    assert.equal(resistsDamage(c.actor,"poison"),false)
    assert.equal(getArmorClass(c.actor),c.actor.AC+1)
    assert.equal(c.hit(),11)
    assert.equal(c.hit(),7)
    c.next()
    c.roll(0)
    c.hit()
    c.roll(.5)
    assert.equal(c.hit(),7)
})
