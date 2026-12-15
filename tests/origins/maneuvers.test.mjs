import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {heal,effect,applyCondition} from "../../scripts/srd/core.mjs"
const cut=()=>strike({damageType:"slashing",tags:["weaponAttack","mwak","melee","finesse","dex"]})

test("Точный разрез снижает точность, замедляет до первого лечения и разрешает шаг за счёт танца",()=>{
    const c=battle(rule("hamstring"))
    const {actor:a,target:t,sim,state}=c
    const speed=sim.fullMovement(t)
    t.srd.kind="humanoid"
    c.roll(.25)
    assert.ok(!c.attempt(t,cut()))
    assert.equal(sim.fullMovement(t),speed)
    c.roll(.5)
    a.movementSpent=10
    assert.ok(c.attempt(t,cut()))
    assert.equal(sim.fullMovement(t),speed/2)
    assert.equal(sim.distance(state,a,t),10)
    assert.equal(a.movementSpent,10)
    assert.equal(t.reactionAvailable,true)
    heal(c,t,1)
    assert.equal(sim.fullMovement(t),speed)
})
test("Разрез пропускает цели без ног и не ставит второй штраф уже замедленной цели",()=>{
    for(const kind of ["ooze","humanoid"]){
        const c=battle(rule("hamstring"))
        c.target.srd.kind=kind
        c.roll(.5)
        assert.ok(c.attempt(c.target,cut()))
        assert.equal(!!c.target.tendonWound,kind==="humanoid")
        c.roll(.25)
        assert.ok(c.attempt(c.target,cut()))
    }
})
test("Плут вместо штрафа жертвует 2к6 скрытой атаки и не возвращает её в этом ходу",()=>{
    const c=battle(rule("hamstring"))
    const {actor:a,target:t}=c
    t.srd.kind="humanoid"
    a.srd.features["sneak-attack"]=true
    a.srd.classes.rogue=5
    c.ally("friend")
    c.roll(.25)
    const hp=t.currentHP
    assert.ok(c.attempt(t,cut()))
    assert.ok(t.tendonWound)
    assert.equal(hp-t.currentHP,7)
    assert.equal(a.turnRiderUses["sneak-attack"],"srd-1")
})
test("Мастер клинков может отойти на последней атаке Мечом один раз за ход",()=>{
    const c=battle(rule("blade-master",{mode:"step"}))
    const {actor:a,target:t,sim,state}=c
    c.roll(0)
    const sword=strike({srd:{mastery:"sword"}})
    const first=()=>sim.resolveAttackDamage(state,a,t,sword,c.roller,c.roundStats,sword,null,null,false)
    a.movementSpent=10
    first()
    assert.equal(sim.distance(state,a,t),5)
    c.attempt(t,sword)
    assert.equal(sim.distance(state,a,t),10)
    assert.equal(a.movementSpent,10)
    a.position={x:1,y:1}
    c.attempt(t,sword)
    assert.equal(sim.distance(state,a,t),5)
})
test("Буйство Дикого драчуна платит БМ применений, даёт временные хиты и выключается при недееспособности",()=>{
    const c=battle(rule("wild-brawler",{uses:3}))
    const {actor:a,target:t}=c
    const fist=strike({attackBonus:15,tags:["weaponAttack","mwak","melee","unarmed"]})
    a.actions=[...a.actions,fist]
    assert.ok(c.get("wild-brawler","bonus"))
    assert.ok(c.resolve("wild-brawler","bonus"))
    assert.equal(a.pools["origin:wild-brawler"],2)
    assert.ok(a.bonusSpent)
    c.next()
    assert.equal(a.tempHP,2)
    c.roll(.5)
    const hp=t.currentHP
    assert.ok(c.attempt(t,fist))
    assert.equal(hp-t.currentHP,11)
    assert.ok(applyCondition({...c,actor:t},a,"incapacitated"))
    assert.ok(!effect(a,"wild-brawler"))
})

test("Разрез можно снять проверкой Медицины Сл 15, один раз потратив действие при отсутствии цели",()=>{
    const c=battle(rule("hamstring"))
    const {actor:a,target:t,sim,state,roundStats}=c
    t.srd.kind="humanoid"
    c.roll(.95)
    c.attempt(t,cut())
    assert.ok(t.tendonWound)
    state.turn={actor:t}
    t.actionSlotsRemaining=1
    t.actions=[]
    sim.takeTurn(state,t,c.roller,roundStats)
    assert.ok(!t.tendonWound)
    assert.equal(t.actionSlotsRemaining,0)
})
