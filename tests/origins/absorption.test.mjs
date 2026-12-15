import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

const absorb=(amount,damage,opts)=>rule("absorb",{amount,damage,...opts})
const fire={type:"fire",amount:28,magical:true}
function resolve(c,parts,params){
    const initial=structuredClone(parts)
    const result=c.sim.finalizeRolledTypedDamage(c.state,c.actor,parts,params)
    assert.deepEqual(parts,initial)
    return result
}
test("БЕТА, § Поглощение урона. 28 огня → 14 после спасброска → 9 после поглощения 5 → 4 при сопротивлении",()=>{
    const c=battle(absorb(5,"fire"))
    c.actor.resistances=["fire"]
    const result=resolve(c,[fire],{multiplier:.5})
    assert.equal(result.total,4)
    assert.equal(result.adjustedParts[0].amount,14)
    c.sim.applyDamage(c.state,c.target,c.actor,strike({damageType:"fire"}),result.total,c.roundStats,
        {adjusted:true,roller:c.roller,parts:result.adjustedParts})
    assert.equal(c.actor.currentHP,116)
})
test("Поглощение не обнуляет урон, но последующие сопротивление или иммунитет могут",()=>{
    const c=battle(absorb(10))
    c.hurt(1)
    c.hurt(5)
    c.hurt(0)
    assert.equal(c.actor.currentHP,118)
    c.actor.resistances=["bludgeoning"]
    c.hurt(5)
    assert.equal(c.actor.currentHP,118)
    assert.equal(resolve(c,[{type:"bludgeoning",amount:6}]).total,0)
    assert.equal(resolve(c,[{...fire,amount:1}],{multiplier:.5}).total,0)
    c.actor.immunities=["fire"]
    assert.equal(resolve(c,[fire]).total,0)
})
test("Складываются все подходящие поглощения, они применяются только к одному типу и до уязвимости",()=>{
    const c=battle(absorb(2),absorb(3,"fire"),absorb(4,"cold"))
    const parts=[{...fire,amount:6},{type:"cold",amount:8},{...fire,amount:5}]
    c.actor.vulnerabilities=["fire"]
    const result=resolve(c,parts)
    assert.equal(result.total,20)
    assert.equal(result.adjustedParts[1].adjusted,8)
    assert.equal(result.adjustedParts[0].adjusted+result.adjustedParts[2].adjusted,12)
    c.hurt(11,strike({damageType:"fire"}))
    assert.equal(c.actor.currentHP,108)
})
test("При иммунитете расходуется доступное поглощение другого типа, настройка сопротивлений не отключает поглощение",()=>{
    const c=battle(absorb(5,"fire"),absorb(2,"cold"))
    c.actor.immunities=["fire"]
    const parts=[fire,{type:"cold",amount:12}]
    assert.equal(resolve(c,parts).total,10)
    c.state.options.useResistances=false
    assert.equal(resolve(c,parts).total,35)
    assert.equal(resolve(c,[{...fire,ignoreAbsorption:true}]).total,28)
})
test("Учитываются дальнобойный источник и броня. Ограничение не превращается во всеобщую защиту",()=>{
    const c=battle(absorb(2,"piercing",{ranged:true}),absorb(3,["bludgeoning","piercing"],{armor:"heavy"}))
    const act=tags=>strike({damageType:"piercing",damageFormula:"11",tags})
    const shoot=tags=>c.sim.resolveAttackDamage(c.state,c.target,c.actor,act(tags),c.roller,c.roundStats)
    c.roll(.5)
    shoot(["weaponAttack","mwak","melee"])
    assert.equal(c.actor.currentHP,109)
    shoot(["weaponAttack","rwak","ranged"])
    assert.equal(c.actor.currentHP,100)
    c.actor.srd.origins.armor="heavy"
    shoot(["weaponAttack","rwak","ranged"])
    assert.equal(c.actor.currentHP,94)
})
