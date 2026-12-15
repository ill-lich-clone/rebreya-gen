import test from "node:test"
import assert from "node:assert/strict"

import {equipped,feat} from "./equipment.mjs"
import {gear} from "./rebreya-gear.mjs"
import {fighter} from "../srd/duel.mjs"
import {poleEntry} from "../../scripts/origins/pole.mjs"
import {srdAllowed,srdCanTarget,detach} from "../../scripts/srd/core.mjs"

function ready(fold=false){
    const doc=gear(["lchReach","rch"],{reachBonus:fold?5:10},"1d8")
    if(fold)doc.system.type.baseItem="tsep-chain"
    const c=equipped([doc,feat(fold?1672:1924)])
    c.start(c.actor)
    c.target.position={x:4,y:1}
    c.roller.die=s=>s===20?16:4
    return c
}
test("Массивная атака поражает только промежуточные клетки одним броском атаки и урона",()=>{
    const c=ready()
    const foes=[2,3,3].map((x,i)=>{
        const t=fighter("t"+i,"enemy")
        t.position={x,y:i===2?2:1}
        return t
    })
    c.state.combatants.push(...foes)
    let dice=0,checks=0
    c.roller.die=s=>s===20?(checks++,15):(dice++,4)
    c.attack(c.get("mtest"))
    assert.deepEqual([c.target,...foes].map(t=>t.maxHP-t.currentHP),[7,7,7,0])
    assert.deepEqual([checks,dice],[2,2])
})
test("Второй бросок по линии остаётся возможным после промаха по исходной цели",()=>{
    const c=ready()
    c.target.AC=35
    const foe=fighter("t","enemy")
    foe.position={x:2,y:1}
    c.state.combatants.push(foe)
    c.attack(c.get("mtest"))
    assert.equal(c.target.currentHP,c.target.maxHP)
    assert.equal(foe.maxHP-foe.currentHP,7)
})
test("Цепляющий удар притягивает одинокого врага к ближайшей свободной клетке",()=>{
    const c=ready()
    const rolls=[16,18,2]
    c.roller.die=s=>s===20?rolls.shift()??1:4
    c.attack(c.get("mtest"))
    assert.equal(c.target.position.x,2)
})
test("Сложенная цепь теряет пять футов и становится тяжёлой, бесплатное раскладывание восстанавливает исходный профиль",()=>{
    const c=ready(true)
    const toggle=c.actor.actions.find(a=>a.srd?.originKey==="chain" && a.actionSlot==="bonus")
    assert.ok(toggle)
    c.resolve(toggle)
    assert.ok(c.actor.bonusSpent)
    const folded=c.get("mtest")
    assert.equal(folded.reach,5)
    assert.ok(folded.tags.includes("heavy") && !folded.tags.includes("reach"))
    assert.match(folded.attacks[0].damageFormula,/2d4/)
    c.target.position.x=3
    const spent=c.actor.movementSpent
    c.sim.prepareMovementForAction(c.state,c.actor,folded,c.roller,c.roundStats)
    assert.equal(c.actor.movementSpent,spent)
    assert.equal(c.get("mtest").reach,10)
    assert.match(c.get("mtest").attacks[0].damageFormula,/1d8/)
})
test("Захват цепью при входе в 10 футов тратит реакцию, блокирует соматику и дальние атаки до освобождения",()=>{
    const c=ready(true)
    c.resolve(c.actor.actions.find(a=>a.srd?.originKey==="chain" && a.actionSlot==="bonus"))
    const previous=c.target.position
    c.target.position={x:3,y:1}
    c.start(c.target)
    poleEntry({...c,actor:c.target},previous)
    const {actor:a,target:t}=c
    assert.ok(!a.reactionAvailable)
    assert.equal(c.get("mtest").reach,10)
    assert.equal(t.chainTether?.reach,10)
    const spell={tags:["spell"],srd:{somatic:true}}
    assert.ok(!srdAllowed(t,spell))
    assert.ok(srdAllowed(t,{tags:["spell"],srd:{vocal:true}}))
    assert.ok(!srdAllowed(t,{tags:["weaponAttack","rwak"]}))
    assert.ok(srdAllowed(t,{tags:["weaponAttack","mwak"]}))
    assert.ok(!srdCanTarget(a,fighter("free","enemy"),c.get("mtest")))
    detach(c,t.chainTether)
    assert.ok(srdAllowed(t,spell))
})
