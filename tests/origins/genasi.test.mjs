import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {magic} from "./magic.mjs"
import {rule} from "./fixture.mjs"
import {effect,has} from "../../scripts/srd/core.mjs"
import {impact} from "../../scripts/srd/falling.mjs"
import {coverBetween} from "../../scripts/scene/interposition.mjs"
const burst=(element,uses=3)=>rule("element-burst",{uses,element})
test("Пылевой вихрь занимает свободное место, не обжигает при входе, толкает от себя только в конце хода",()=>{
    const c=magic("dust-devil",{slots:false})
    c.target.position={x:6,y:1}
    c.cast()
    const e=effect(c.actor,"dust-devil")
    assert.ok(e?.zone)
    assert.notDeepEqual(e.zone.position,c.target.position)
    assert.equal(e.zone.light,undefined)
    assert.equal(e.follow.actionSlot,"bonus")
    assert.equal(c.target.currentHP,120)
    c.step(c.target)
    assert.equal(c.target.currentHP,120)
    const d=()=>c.sim.distance(c.state,e.zone,c.target)
    const prev=d()
    c.step(c.target,"end")
    assert.equal(c.target.currentHP,115)
    assert.equal(d(),prev+10)
    c.sim.endConcentration(c.state,c.actor,{reason:"проверка"})
    assert.ok(!effect(c.actor,"dust-devil"))
})
test("Пылевой вихрь можно переместить бонусом. Перемещение не наносит урон и не воспламеняет цель",()=>{
    const c=magic("dust-devil",{slots:false})
    c.target.position={x:6,y:1}
    c.cast()
    const e=effect(c.actor,"dust-devil")
    assert.ok(e?.follow)
    const start={...e.zone.position}
    c.target.position={x:12,y:1}
    c.step()
    c.cast(e.follow)
    const distance=c.sim.distance(c.state,{position:start},e.zone)
    assert.ok(distance>0 && distance<=30)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.target.currentHP,120)
    c.target.saveBonuses.str=50
    c.step(c.target)
    c.step(c.target,"end")
    assert.equal(c.target.currentHP,118)
    assert.equal(c.target.position.x,12)
})
test("Водный плевок делит применения между перемещением и реакцией на падение",()=>{
    const c=battle(burst("water",1))
    c.roll(.5)
    assert.equal(c.get("element-burst")?.range,15)
    impact(c,c.actor,30)
    assert.equal(c.actor.currentHP,116)
    assert.equal(c.actor.pools["origin:element-burst"],0)
    assert.equal(c.actor.reactionAvailable,false)
    assert.ok(!c.sim.isActionAvailable(c.get("element-burst"),c.state.options,c.actor))
})
test("Гении воздуха отбрасывают всех соседей и могут заплатить за удвоение дистанции",()=>{
    for(const twice of [false,true]){
        const c=battle(burst("air"))
        c.actor.position={x:4,y:4}
        c.target.position={x:5,y:4}
        const ally=c.ally("ally",{position:{x:3,y:4}})
        for(const t of [ally,c.target])t.saveBonuses.str=-20
        const v=twice?"strong":"bonus"
        assert.equal(c.get("element-burst",v)?.actionSlot,"bonus")
        c.resolve("element-burst",v)
        assert.equal(c.actor.pools["origin:element-burst"],twice?1:2)
        assert.equal(c.target.position.x,twice?7:6)
        assert.equal(ally.position.x,twice?1:2)
    }
})
test("Сфера ила обеспечивает укрытие и сохраняет зрение создателя до его хода",()=>{
    const c=battle(burst("earth"))
    assert.ok(c.get("element-burst"))
    c.resolve("element-burst")
    const zone=c.state.srdZones[0]?.zone
    assert.equal(zone?.kind,"fog")
    assert.deepEqual(zone?.clearFor,[c.actor.id])
    assert.equal(coverBetween(c.state,c.target,c.actor),2)
    assert.equal(coverBetween(c.state,c.actor,c.target),2)
    c.next()
    assert.equal(coverBetween(c.state,c.target,c.actor),0)
})
test("Взрыв огненного гения заменяет одну атаку либо стоит бонус, расходует общий запас и задевает союзников",()=>{
    const c=battle(burst("fire",2))
    c.roll(.5)
    c.target.saveBonuses.dex=-20
    const ally=c.ally("friend",{position:{x:1,y:3}})
    ally.saveBonuses.dex=20
    assert.equal(c.get("element-burst","bonus")?.saveDC,15)
    c.resolve("element-burst","bonus")
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.target.currentHP,111)
    assert.equal(ally.currentHP,116)
    c.resolve("element-burst","exchange")
    assert.equal(c.target.currentHP,102)
    assert.equal(c.actor.pools["origin:element-burst"],0)
})

test("Водный плевок переносит на 15 футов без траты ячейки или основного действия",()=>{
    const c=battle(burst("water"))
    const move=c.get("element-burst")
    const jet=x=>c.sim.teleport(c.state,c.actor,{x,y:1},move)
    assert.equal(jet(6),false)
    assert.ok(jet(4))
    assert.equal(c.actor.pools["origin:element-burst"],2)
    assert.equal(c.actor.bonusSpent,true)
    assert.equal(c.actor.actionSlotsRemaining,1)
})
test("Безоружный удар пирогения можно перевести в огонь при иммунитете к обычному урону, огненный иммунитет смену не навязывает",()=>{
    for(const immunity of ["fire","slashing"]){
        const c=battle(rule("element-blood",{element:"fire"}),rule("natural-attack",{type:"slashing",die:6}))
        c.target.immunities=[immunity]
        c.roll(.5)
        const a=c.get("natural-attack")
        c.attempt(c.target,a)
        assert.equal(c.target.currentHP,115)
        assert.equal(a.damageType,"slashing")
    }
})
