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

function rareDose(rules,creature="undead",id="undead",ranged=false){
    const c=battle(rule("rare-poison"),...rules)
    const i={_id:"rare",type:"consumable",system:{type:{value:"poison",subtype:"injury"},
        uses:{max:1,spent:0},quantity:1},flags:{"rebreya-gen":{originDose:"rare-"+id}}}
    c.action=strike({damageType:"piercing",sourceId:"main",...ranged && {tags:["weaponAttack","rwak","ranged"]}})
    c.actor.actions=[c.action]
    projectOrigins({},c.actor,null,[i],CombatActionModel)
    c.target.srd.kind=creature
    c.target.immunities=["poison"]
    c.target.saveBonuses.con=-16
    c.roll(.5)
    c.use=()=>c.resolve("rare-poison",id)
    c.hit=()=>{
        const hp=c.target.currentHP
        c.attempt()
        return hp-c.target.currentHP
    }
    return c
}
test("Особый яд учитывает тип существа, спасбросок и ровно одно попадание после промаха",()=>{
    for(const [kind,save,damage] of [["undead",-10,47],["undead",16,27],["elemental",-10,7]]){
        const c=rareDose([],kind)
        assert.ok(c.use())
        assert.equal(c.actor.actionSlotsRemaining,0)
        assert.ok(!c.actor.bonusSpent)
        c.next()
        c.roll(0)
        assert.equal(c.hit(),0)
        c.roll(.5)
        c.target.saveBonuses.con=save
        assert.equal(c.hit(),damage)
        assert.equal(c.hit(),7)
        assert.ok(!c.use())
    }
})
test("Все 14 рецептов имеют фиксированные параметры и работают только из фактического запаса",()=>{
    for(const [type,n] of Object.entries({aberration:6,giant:4,humanoid:7,dragon:8,beast:4,fiend:15,construct:12,
        monstrosity:7,celestial:8,undead:10,plant:4,ooze:4,fey:5,elemental:6})){
        const c=rareDose([master],type,type)
        assert.ok(c.use(),type)
        assert.ok(c.actor.bonusSpent)
        assert.equal(c.hit(),7+4*n,type)
    }
    assert.ok(!rareDose([],"undead","invalid").get("rare-poison"))
})
test("Одна доза покрывает три боеприпаса, промах тратит боеприпас, но не добавляет урона",()=>{
    const c=rareDose([quick],"undead","undead",true)
    c.target.maxHP=c.target.currentHP=500
    assert.ok(c.use())
    c.roll(0)
    assert.equal(c.hit(),0)
    c.roll(.5)
    for(const expected of [47,47,7])assert.equal(c.hit(),expected)
})
