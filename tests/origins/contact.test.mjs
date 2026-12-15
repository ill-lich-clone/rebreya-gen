import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"
import {attach,detach,has,srdAllowed,applyCondition} from "../../scripts/srd/core.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {srdTargets} from "../../scripts/srd/effects.mjs"

const bite=rule("natural-attack",{die:4,type:"piercing",ability:"con",uses:"pb",vampire:true})

test("Дампир с половиной хитов имеет преимущество только на укус и лечится фактическим уроном",()=>{
    for(const [kind,hp] of [["undead",60],["construct",60],["humanoid",60],["humanoid",61]]){
        const c=battle(bite)
        c.actor.currentHP=hp
        c.target.srd.kind=kind
        c.target.resistances=["piercing"]
        const rolls=[]
        c.roll(.55)
        const roll=c.roller.d20Result
        c.roller.d20Result=function(mode){rolls.push(!!mode?.advantage);return roll.call(this,mode)}
        c.attempt(c.target,c.get("natural-attack"))
        c.attempt()
        assert.deepEqual(rolls,[hp===60,false])
        assert.equal(c.actor.currentHP,hp+(kind==="humanoid"?2:0))
        assert.equal(c.actor.pools["origin:natural-attack"],kind==="humanoid"?2:3)
    }
})

test("При полных хитах усиление укуса идёт ровно в одну следующую атаку или проверку",()=>{
    for(const skill of [true,false]){
        const c=battle(bite)
        c.roll(.55)
        c.attempt(c.target,c.get("natural-attack"))
        assert.equal(c.actor.pools["origin:natural-attack"],2)
        if(skill){
            assert.equal(check(c,c.actor,"str",30),18)
            assert.equal(check(c,c.actor,"str",30),13)
        }else{
            c.target.AC=24
            const hp=c.target.currentHP
            c.attempt()
            assert.ok(c.target.currentHP<hp)
            const hurt=c.target.currentHP
            c.attempt()
            assert.equal(c.target.currentHP,hurt)
        }
    }
})

function grip(c){
    assert.ok(applyCondition(c,c.target,"grappled"))
    const hold=attach(c,c.target,{key:"grapple",condition:"grappled",remaining:Infinity,onDetach(){delete c.actor.srdHold}})
    c.actor.srdHold=hold
    return hold
}
test("Захват активирует ядовитую кожу и спасбросок от неё доступен только после освобождения",()=>{
    const c=battle()
    add(c.target,rule("poison-skin",{dc:12}))
    c.roll(.15)
    const hold=grip(c)
    assert.ok(has(c.actor,"poisoned"))
    c.roll(.95)
    c.event(c,"end")
    assert.ok(has(c.actor,"poisoned"))
    detach(c,hold)
    c.event(c,"end")
    assert.ok(!has(c.actor,"poisoned"))
})
test("Контактный разряд бьёт только в начале хода касающегося, с обеих сторон захвата",()=>{
    for(const reversed of [false,true]){
        const c=battle()
        const [owner,victim]=reversed?[c.actor,c.target]:[c.target,c.actor]
        add(owner,rule("contact-damage",{formula:"1d4",damage:"lightning"}))
        c.roll(.6)
        const hold=grip(c)
        c.turn(owner)
        assert.equal(victim.currentHP,120)
        c.turn(victim)
        assert.equal(victim.currentHP,117)
        detach(c,hold)
        c.turn(victim)
        assert.equal(victim.currentHP,117)
    }
})
test("Хобот позволяет схватить при занятых руках и не мешает двуручной атаке",()=>{
    for(const trunk of [false,true]){
        const c=battle(...trunk?[rule("trunk")]:[])
        c.actor.srd.handsFull=true
        c.action=strike({srd:{key:"grappler"}})
        assert.equal(srdTargets(c).includes(c.target),trunk)
        grip(c)
        assert.equal(srdAllowed(c.actor,strike({tags:["mwak","melee","weaponAttack","twoHanded"]})),trunk)
    }
})
