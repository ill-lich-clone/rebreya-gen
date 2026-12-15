import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike} from "./fixture.mjs"
import {originTargets} from "../../scripts/origins/actions.mjs"

const armed=()=>strike({tags:["weaponAttack","mwak","melee","str","martial"]})
const fury=()=>rule("orc-fury",{uses:"pb",dice:2})

test("МУ 2 добавляет две кости оружия только при попадании и не меняет КД или сопротивления",()=>{
    const c=battle(fury())
    c.roll(0)
    c.attempt(c.target,armed())
    assert.equal(c.actor.pools["origin:orc-fury"],3)
    c.roll(.5)
    c.attempt(c.target,strike({tags:["weaponAttack","mwak","unarmed"]}))
    assert.equal(c.actor.pools["origin:orc-fury"],3)
    c.attempt(c.target,armed())
    assert.equal(c.target.currentHP,120-7-15)
    assert.equal(c.actor.pools["origin:orc-fury"],2)
    c.actor.pools["origin:orc-fury"]=0
    c.attempt(c.target,armed())
    assert.equal(c.target.currentHP,120-7-15-7)
})
test("Непоколебимая стойкость даёт ответный удар даже без оставшихся МУ",()=>{
    const c=battle(rule("reb-endurance",{uses:1,amount:"2level"}),fury())
    c.actor.pools["origin:orc-fury"]=0
    c.actor.currentHP=4
    c.roll(.5)
    c.hurt(4)
    assert.equal(c.actor.currentHP,10)
    assert.equal(c.target.currentHP,113)
    assert.equal(c.actor.reactionAvailable,false)
})
test("Ярость Йеногу отслеживает четыре попадания именно по одной цели и платит за серию один раз",()=>{
    const c=battle(rule("rampage"))
    c.roll(.5)
    const other=c.enemy("other"),a=c.get("rampage","bite"),b=c.get("rampage","claws")
    assert.equal(a?.damageType,"piercing")
    assert.equal(b?.damageType,"slashing")
    const base=4+c.actor.abilityMods.str
    for(const target of [c.target,c.target,other,c.target])c.attempt(target,a)
    assert.equal(c.target.currentHP,120-base*3)
    c.attempt(c.target,b)
    assert.equal(c.target.currentHP,120-base*4-12)
    for(let i=0;i<4;++i)c.attempt(other,b)
    assert.equal(other.currentHP,120-base*5)
})
test("Неистовство и Мастер большого оружия дают один бонусный удар, не тратят реакцию",()=>{
    for(const key of ["rampage","great-weapon-bonus"]){
        const c=battle(rule(key))
        c.roll(.5)
        c.actor.reactionAvailable=false
        c.target.currentHP=5
        const t=c.enemy("other",{x:c.target.x,y:c.target.y})
        const a=c.get(key,"bonus")
        assert.ok(a)
        assert.deepEqual(originTargets({...c,action:a}),[])
        c.attempt()
        assert.ok(originTargets({...c,action:a}).includes(t))
        c.resolve(key,"bonus")
        assert.equal(c.actor.bonusSpent,true)
        assert.ok(t.currentHP<120)
        assert.deepEqual(originTargets({...c,action:a}),[])
    }
})
test("Мастер большого оружия активен на крите до конца собственного хода, за пределами хода не копится",()=>{
    const c=battle(rule("great-weapon-bonus"))
    const action=c.get("great-weapon-bonus","bonus")
    assert.ok(action)
    c.roll(.99)
    c.attempt()
    assert.ok(originTargets({...c,action}).length)
    c.next()
    assert.deepEqual(originTargets({...c,action}),[])
    c.state.turn.actor=c.target
    c.attempt()
    assert.deepEqual(originTargets({...c,action}),[])
})
test("Плевок стихий использует дальнобойную атаку, платит одно применение даже при промахе",()=>{
    for(const [roll,hp] of [[0,120],[.65,108]]){
        const c=battle(rule("element-spit",{uses:"pb",damage:"cold",range:15,slot:"attack",formula:"2d8"}))
        c.roll(roll)
        assert.equal(c.get("element-spit")?.range,15)
        c.resolve("element-spit")
        assert.equal(c.target.currentHP,hp)
        assert.equal(c.actor.pools["origin:element-spit"],2)
        assert.equal(c.actor.actionSlotsRemaining,0)
    }
})
test("Дампирово превращение усиливает только клыки, укус обходит защиту от немагического оружия",()=>{
    const c=battle(rule("natural-attack",{die:4,ability:"con",type:"piercing",vampire:true,uses:"pb"}),rule("dhampir-strike"))
    const bite=c.get("natural-attack")
    assert.equal(bite.attackBonus,c.actor.proficiencyBonus+c.actor.abilityMods.con+1)
    assert.ok(bite.tags.includes("magicWeapon"))
    c.roll(.5)
    c.attempt(c.target,bite)
    assert.equal(c.target.currentHP,120-3-c.actor.abilityMods.con-1)
})
