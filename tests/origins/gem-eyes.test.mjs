import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {check} from "../../scripts/srd/checks.mjs"
import {detach,save} from "../../scripts/srd/core.mjs"
import {equipped,feat,weapon} from "./equipment.mjs"
const gem=(gem,...others)=>battle(rule("gem-eyes",{gem,uses:1,recovery:"sr"}),...others)

test("Аметист поглощает половину только от заклинаний на одну минуту, два сопротивления не делят урон повторно",()=>{
    const c=gem("amethyst"),a=c.actor
    assert.ok(c.get("gem-eyes"))
    c.resolve("gem-eyes")
    assert.equal(a.bonusSpent,true)
    assert.equal(a.pools["origin:gem-eyes"],0)
    const spell=strike({damageType:"cold",tags:["spell","rsak"]})
    c.hurt(10,spell)
    c.hurt(10,strike({tags:["magicWeapon"]}))
    assert.equal(a.currentHP,105)
    a.resistances=["cold"]
    const result=c.sim.finalizeRolledTypedDamage(c.state,a,[{type:"fire",amount:9},{type:"cold",amount:9}],{action:spell})
    assert.equal(result.total,8)
    c.state.options.useResistances=false
    c.hurt(10,spell)
    assert.equal(a.currentHP,95)
    a.resistances=[]
    c.state.options.useResistances=true
    const entry=a.srdEffects.find(e=>e.key==="gem-eyes")
    assert.equal(entry.remaining,10)
    detach(c,entry)
    c.hurt(10,spell)
    assert.equal(a.currentHP,85)
})
test("Топаз добавляет 30 футов темновидения и даёт преимущество Восприятию на 100 раундов",()=>{
    const c=equipped([weapon(),feat(1110,{gem:"topaz"})])
    const {actor:a,target:t,sim,state}=c
    assert.equal(a.senses.darkvision,30)
    const before=sim.perception(a,t,state.options)
    c.resolve(c.get("feat1110","bonus"))
    assert.equal(sim.perception(a,t,state.options),before+5)
    let mode
    c.roller.d20=m=>(mode=m,11)
    check(c,a,"wis",15,{skill:"prc"})
    assert.ok(mode.advantage)
    assert.equal(a.srdEffects.find(e=>e.key==="gem-eyes").remaining,100)
})
test("Алмаз даёт поглощение 2 и временное владение одним новым спасброском, не удваивает выученное",()=>{
    const c=equipped([weapon(),feat(1110,{gem:"diamond"})])
    const {actor:a}=c
    assert.equal(a.srd.origins.rules.absorb[0].amount,2)
    c.doc.system.abilities.str.proficient=1
    const d=gem("diamond")
    d.actor.saveBonuses={dex:2,wis:4,str:4}
    d.actor.srd.origins.saveTraining=["str"]
    const power=d.get("gem-eyes","wis")
    assert.ok(power)
    d.roll(.5)
    assert.equal(save(d,d.actor,"wis",18),false)
    d.resolve("gem-eyes","wis")
    assert.equal(save(d,d.actor,"wis",18),true)
    assert.equal(save(d,d.actor,"dex",15),false)
    const entry=d.actor.srdEffects.find(e=>e.key==="gem-eyes")
    detach(d,entry)
    assert.equal(save(d,d.actor,"wis",18),false)
    const other=gem("diamond")
    other.actor.srd.origins.saveTraining=["str"]
    other.resolve("gem-eyes","str")
    assert.equal(other.actor.bonusSpent,false)
    assert.equal(other.actor.pools["origin:gem-eyes"],1)
})
test("Рубин лечит на уровень действием в 30 футах или бонусом в 5, общий расход",()=>{
    for(const mode of ["heal","quick-heal"]){
        const c=gem("ruby"),ally=c.ally("ally",{currentHP:9,position:{x:5,y:1}})
        assert.ok(c.get("gem-eyes",mode))
        if(mode==="quick-heal"){
            c.resolve("gem-eyes",mode)
            assert.equal(ally.currentHP,9)
            assert.equal(c.actor.pools["origin:gem-eyes"],1)
            ally.position.x=2
        }
        c.resolve("gem-eyes",mode)
        assert.equal(ally.currentHP,14)
        assert.equal(c.actor.bonusSpent,mode==="quick-heal")
        assert.equal(c.actor.pools["origin:gem-eyes"],0)
        c.next()
        c.resolve("gem-eyes","heal")
        assert.equal(ally.currentHP,14)
    }
})
test("Стабилизация рубином доступна и без заряда. Проверка Медицины требуется только для бонусного действия",()=>{
    for(const mode of ["stabilize","quick-stabilize"]){
        const c=gem("ruby"),a=c.actor,t=c.ally("ally")
        t.currentHP=0
        t.lifeState="unstable"
        t.deathFailures=2
        a.pools["origin:gem-eyes"]=0
        c.roll(.05)
        assert.ok(c.get("gem-eyes",mode))
        c.resolve("gem-eyes",mode)
        if(mode==="quick-stabilize"){
            assert.equal(a.bonusSpent,true)
            assert.equal(t.lifeState,"unstable")
            c.next()
            c.roll(.8)
            c.resolve("gem-eyes",mode)
        }
        assert.equal(t.lifeState,"stable")
        assert.equal(t.currentHP,0)
        assert.equal(t.deathFailures,0)
    }
})
