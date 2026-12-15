import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {attach,detach,save} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/effects.mjs"
function duel(mode="hinder"){
    const c=battle(rule("stone-endurance",{uses:1,die:12,ability:"con"}),rule("goliath-hit",{mode}))
    c.target.speed=c.target.movement.walk=40
    c.roll(.5)
    return c
}
test("При нескольких эффектах Сдержанный берётся сильнейший отдельно для каждой скорости, снятие восстанавливает прошлый",()=>{
    const c=duel(),t=c.target
    t.movement.climb=20
    const cold=attach(c,t,{key:"origin-chill",speedChange:-10})
    const water=attach(c,t,{key:"hinder",speedChange:-5})
    const bolt=attach(c,t,{key:"ammo-frost",speedChange:-15})
    assert.equal(t.speed,25)
    const cut=attach(c,t,{key:"origin-tendon"})
    assert.deepEqual([t.speed,t.movement.climb],[20,5])
    detach(c,cut)
    assert.equal(t.speed,25)
    detach(c,bolt)
    assert.equal(t.speed,30)
    const song=attach(c,t,{key:"origin-song-movement",speedChange:-5})
    assert.equal(t.speed,25)
    for(const e of [song,water,cold])detach(c,e)
    assert.equal(t.speed,40)
})
test("Сильный удар голиафа заменяет, а не добавляет урон. Замедление до конца хода цели",()=>{
    const c=duel()
    c.attempt()
    assert.equal(c.target.currentHP,113)
    assert.equal(c.target.speed,30)
    assert.equal(c.actor.pools["origin:stone-endurance"],0)
    c.state.srdTurn++
    srdEvent({...c,actor:c.target},"end")
    assert.equal(c.target.speed,40)
})
test("Сильный удар может ослабить следующую атаку противника либо усилить следующую атаку по нему",()=>{
    for(const mode of ["disrupt","opening"]){
        const c=duel(mode)
        c.attempt()
        const [x,y]=mode==="disrupt"?[c.target,c.actor]:[c.actor,c.target]
        y.AC=mode==="disrupt"?18:22
        const check=()=>!!c.sim.resolveAttackDamage(c.state,x,y,c.action,c.roller,c.roundStats)
        assert.equal(check(),mode==="opening")
        assert.equal(check(),mode==="disrupt")
    }
})
test("Сильный удар даёт помеху одному реальному спасброску. Прогноз её не расходует",()=>{
    const c=duel("save")
    c.attempt()
    const modes=[]
    c.roller.d20=m=>(modes.push(m.disadvantage===true),12)
    c.sim.saveRollMode(c.target,"dex",c.state,{action:c.action})
    save(c,c.target,"dex",15)
    save(c,c.target,"dex",15)
    assert.deepEqual(modes,[true,false])
})
test("Главное условие Сильного удара сохраняется. Ловкость и дальняя атака не тратят Выносливость камня",()=>{
    const c=duel()
    for(const tags of [["weaponAttack","mwak","dex"],["weaponAttack","rwak","str"]])
        c.attempt(c.target,strike({tags}))
    assert.equal(c.actor.pools["origin:stone-endurance"],1)
    assert.equal(c.target.speed,40)
})
