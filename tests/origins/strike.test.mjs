import test from "node:test"
import assert from "node:assert/strict"


import {battle} from "./battle.mjs"
import {context,add,rule,strike} from "./fixture.mjs"
import {has,effect,attach} from "../../scripts/srd/core.mjs"
import {getArmorClass} from "../../scripts/srd/armor.mjs"
import {projectOrigins} from "../../scripts/origins/projection.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
const bow=opts=>strike({range:80,tags:["ranged","rwak","dex","weaponAttack"],damageType:"piercing",...opts})
function damageOnAttack(c,action=c.action,f=.55){
    const hp=c.target.currentHP
    c.roll(f)
    c.attempt(c.target,action)
    return hp-c.target.currentHP
}
test("archer is per ranged attack, astral spark is a separate force rider once a turn. Both require a hit",()=>{
    const c=context(rule("archer",{uses:3,amount:"pb"}),rule("astral-spark",{uses:3,amount:"pb",oncePerTurn:true}))
    const attack=bow({damageFormula:"4"})
    assert.equal(damageOnAttack(c,attack,0),0)
    assert.equal(c.actor.pools["origin:archer"],3)
    assert.equal(damageOnAttack(c,attack),10)
    assert.equal(damageOnAttack(c,attack),7)
    c.state.srdTurn++
    c.target.immunities=["force"]
    assert.equal(damageOnAttack(c,attack),7)
    assert.equal(c.actor.pools["origin:archer"],0)
    assert.equal(c.actor.pools["origin:astral-spark"],2)
    c.target.immunities=[]
    assert.equal(damageOnAttack(c,strike({tags:["mwak","weaponAttack","unarmed","melee"],damageFormula:"4"})),4)
})
test("Rebreya grung weapon toxin spends once even on a miss. The unlimited original toxin allows a Con save",()=>{
    const modern=context(rule("poison-skin",{damage:"2d4",ability:"class",uses:2}))
    const piercing=bow({damageFormula:"4"})
    assert.equal(damageOnAttack(modern,piercing,0),0)
    assert.equal(modern.actor.pools["origin:poison-skin"],1)
    assert.equal(damageOnAttack(modern,piercing),10)
    assert.equal(damageOnAttack(modern,piercing),4)
    const original=context(rule("poison-skin",{dc:12,damage:"2d4"}))
    original.target.saveBonuses.con=-5
    assert.equal(damageOnAttack(original,piercing),10)
    original.target.saveBonuses.con=4
    assert.equal(damageOnAttack(original,piercing),4)
})
test("contact poison applies to direct grappling and bare skin, not to anyone merely holding a sword",()=>{
    const c=context()
    add(c.target,rule("poison-skin",{dc:12,damage:"2d4"}))
    c.target.saveBonuses.con=0
    damageOnAttack(c,c.action,.39)
    assert.ok(!has(c.actor,"poisoned"))
    damageOnAttack(c,strike({tags:["mwak","melee","weaponAttack","unarmed"]}),.39)
    assert.ok(has(c.actor,"poisoned"))
    c.roll(.99)
    c.event(c,"end")
    assert.ok(!has(c.actor,"poisoned"))
})
test("fire retaliation works on a melee attempt, Vengeful Assault uses only a real available weapon reaction",()=>{
    const c=context()
    add(c.target,rule("fire-retaliation",{amount:"pb"}),rule("vengeful-assault",{uses:1}))
    c.roll(0)
    const hp=c.actor.currentHP
    c.attempt()
    assert.equal(c.actor.currentHP,hp-4)
    assert.equal(c.target.reactionAvailable,true)
    c.attempt(c.target,bow())
    assert.equal(c.actor.currentHP,hp-4)
    c.roll(.8)
    c.attempt()
    assert.equal(c.target.pools["origin:vengeful-assault"],0)
    assert.equal(c.target.reactionAvailable,false)
    assert.ok(c.actor.currentHP<hp-8)
})
test("Goliath offense pays from Stone's Endurance, never rolls twice for the same resource",()=>{
    const c=context(rule("goliath-hit"),rule("stone-endurance",{die:12,ability:"con",uses:1}))
    const attack=strike({damageFormula:"5"})
    assert.equal(damageOnAttack(c,attack),14)
    assert.equal(c.actor.pools["origin:stone-endurance"],0)
    assert.equal(damageOnAttack(c,attack),5)
})
test("Master Marksman and Great Weapon Master share smart power-attack decisions but preserve eligibility",()=>{
    for(const mode of ["ranged","heavy"]){
        const c=context(rule("power-attack",{mode,penalty:"pb",damage:"2pb"}))
        const attack=mode==="ranged"?bow({damageFormula:"4"}):strike({tags:[...c.action.tags,"heavy"],damageFormula:"4"})
        assert.equal(damageOnAttack(c,attack),10)
        assert.equal(damageOnAttack(c,strike({damageFormula:"4"})),4)
        c.target.AC=26
        assert.equal(damageOnAttack(c,attack,.88),4)
    }
})
test("a spell sniper doubles distance on import and can take ten with a finite precision pool",()=>{
    const c=context(rule("spell-sniper",{uses:1}))
    c.actor.actions=[strike({tags:["spell","rsak","ranged"],range:60,damageFormula:"5"})]
    projectOrigins({},c.actor,null,[],CombatActionModel)
    const [spell]=c.actor.actions
    assert.equal(spell.range,120)
    assert.equal(damageOnAttack(c,spell,0),5)
    assert.equal(c.actor.pools["origin:spell-sniper"],0)
    assert.equal(damageOnAttack(c,spell,0),0)
})
test("close defense protects both AC and saving throws only inside ten feet",()=>{
    const c=context()
    add(c.target,rule("close-defense",{range:10,bonus:1}))
    const attack=strike({damageFormula:"3"})
    assert.equal(damageOnAttack(c,attack,.2),0)
    c.target.position.x=5
    assert.equal(damageOnAttack(c,attack,.2),3)
    const action=strike({type:"save",saveAbility:"wis",saveDC:10,damageFormula:"4",damageType:"cold"})
    c.target.saveBonuses.wis=4
    const hp=c.target.currentHP
    c.target.position.x=2
    c.sim.resolveSaveDamage(c.state,c.actor,c.target,action,c.roller,c.roundStats)
    assert.equal(c.target.currentHP,hp)
})
test("caster's matching elemental dice floor is per die. Resistance is bypassed, immunity remains",()=>{
    const c=context(rule("elemental-adept",{damage:"fire",min:3}))
    c.target.resistances=["fire"]
    const fire=strike({tags:["spell","rsak","ranged"],attackBonus:25,damageFormula:"2d6+2",damageType:"fire"})
    assert.equal(damageOnAttack(c,fire,.08),8)
    assert.equal(damageOnAttack(c,strike({attackBonus:25,damageFormula:"2d6+2",damageType:"fire"}),.08),2)
    c.target.immunities=["fire"]
    assert.equal(damageOnAttack(c,fire,.08),0)
    const p=context(rule("poisoner",{convertAt:10}))
    const venom=bow({damageFormula:"6",damageType:"poison"})
    p.target.resistances=["poison","acid"]
    assert.equal(damageOnAttack(p,venom),6)
    p.target.immunities=["poison"]
    p.actor.level=10
    assert.equal(damageOnAttack(p,venom),6)
})
