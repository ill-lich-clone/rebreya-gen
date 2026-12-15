import test from "node:test"
import assert from "node:assert/strict"

import {feat,equipped,weapon} from "./equipment.mjs"
import {waterAttack} from "../../scripts/scene/water.mjs"
import {has} from "../../scripts/srd/core.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
const fisher=(fishingWeapon="mace")=>equipped([feat(509,{fishingWeapon}),weapon("mace"),weapon("flail")])
test("Рыболов снимает подводные штрафы с одного оружия. Учитывается сохранённый выбор, без него льготы нет",()=>{
    for(const id of ["mace","flail","missing"]){
        const c=fisher(id),a=c.actor
        a.srdWhelm=true
        for(const weapon of ["mace","flail"]){
            const w=c.get(weapon)
            assert.equal(!!waterAttack(a,w,w.attacks[0])?.disadvantage,weapon!==id,weapon)
        }
        assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    }
})
test("Опрокидывающее разрешает Толчок при попадании раз в минуту и не расходует дополнительное действие",()=>{
    const c=fisher(),a=c.actor
    a.srd.grappleBonus=15
    c.target.AC=10
    const strike=id=>{
        c.attack(c.get(id))
        return has(c.target,"prone")
    }
    const fresh=()=>{c.target.srdEffects=[];c.target.conditions=[]}
    assert.ok(!strike("flail"))
    const slots=a.actionSlotsRemaining
    assert.ok(strike("mace"))
    assert.equal(a.actionSlotsRemaining,slots)
    fresh()
    c.state.round+=9
    assert.ok(!strike("mace"))
    c.state.round++
    assert.ok(strike("mace"))
})
test("Опрокидывающее требует попадания и победы в состязании",()=>{
    const c=fisher()
    c.actor.srd.grappleBonus=15
    c.target.AC=38
    c.attack(c.get("mace"))
    assert.ok(!has(c.target,"prone"))
    c.target.AC=10
    c.actor.srd.grappleBonus=-8
    c.attack(c.get("mace"))
    assert.ok(!has(c.target,"prone"))
})

test("Нет владения оружием или цель слишком крупная — Толчок недоступен",()=>{
    const no=equipped([feat(509,{fishingWeapon:"mace"}),weapon("mace","1d6",[],{proficient:0})])
    no.actor.srdWhelm=true
    assert.ok(waterAttack(no.actor,no.get("mace"))?.disadvantage)
    const c=fisher()
    c.actor.srd.grappleBonus=20
    c.target.srd.sizeRank=5
    c.actor.srd.sizeRank=2
    c.attack(c.get("mace"))
    assert.ok(!has(c.target,"prone"))
    const raw=JSON.parse(JSON.stringify(c.actor))
    raw.srd.origins.fishingWeapon="absent"
    assert.throws(()=>readPreset(JSON.stringify({combatants:[raw]}),true))
})
