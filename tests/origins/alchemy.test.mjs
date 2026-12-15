import test from "node:test"
import assert from "node:assert/strict"

import {equipped,feat,weapon} from "./equipment.mjs"
import {fighter} from "../srd/duel.mjs"
import {DiceRoller} from "../../scripts/combat-simulator.mjs"
import {effect} from "../../scripts/srd/core.mjs"
import {srdActionScore} from "../../scripts/srd/targets.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

export const potion=(id=78,count=3,spent=0,formula="2d4 + 2")=>({
    id:"item"+id,type:"consumable",name:"Склянка",
    flags:{"rebreya-main":{managed:true,sourceType:"alchemyProduct",alchemyProductId:"alchemy-"+id,productType:"Зелье",reagentLevel:id===78?11:6}},
    system:{type:{value:"potion"},quantity:count,uses:{max:"1",spent,autoDestroy:true},
        activities:{act:{_id:"act",type:id===78?"heal":"utility",activation:{type:"action",value:1},
            duration:id===78?{units:"inst"}:{value:1,units:"minute"},
            healing:{custom:{enabled:true,formula}}}}}
})
function laboratory(...extra){
    const c=equipped([weapon(),feat(963),...extra,
        {id:"attacks",type:"feat",name:"Extra Attack",system:{identifier:"extra-attack"}}])
    c.roller=new DiceRoller(()=>.5)
    const buddy=c.buddy=fighter("ally","party",[],{position:{x:1,y:2}})
    c.state.combatants.push(buddy)
    c.start(c.actor)
    c.quick=(item=78,slot="bonus")=>c.actor.actions.find(a=>a.srd?.originKey==="quick-dose" &&
        a.costs[0]?.key==="quantity:item"+item && a.actionSlot===slot)
    return c
}
test("Зелья Ребреи опознаются по Main с реальным остатком, без черты можно лечить только себя",()=>{
    const i=potion(78,4,1,"2d4+4")
    const c=equipped([weapon(),i])
    const a=c.get("item78")
    assert.equal(a?.targetMode,"self")
    assert.equal(a.healingFormula,"2d4+4")
    assert.equal(a.costs[0].remaining,3)
    assert.ok(!c.get("item78","bonus"))
    const stranger=structuredClone(i)
    delete stranger.flags
    for(const item of [stranger,potion(78,1,1),potion(78,0),{...i,disabled:true}]){
        assert.equal(equipped([item]).get("item78"),undefined)
    }
})
test("Быстрая дозировка спасает союзника за БД и делит расход с обычным действием, только один раз в ход",()=>{
    const c=laboratory(potion(78,3,1),potion(71))
    assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
    c.buddy.currentHP=0
    c.buddy.lifeState="unstable"
    const a=c.quick()
    assert.ok(a)
    assert.ok(srdActionScore({...c,action:a},{rescueOnly:true})>0)
    assert.ok(c.resolve(a))
    assert.equal(c.buddy.currentHP,8)
    assert.ok(c.actor.bonusSpent)
    assert.equal(c.actor.actionSlotsRemaining,1)
    assert.equal(c.actor.pools["quantity:item78"],1)
    assert.ok(!c.resolve(c.quick(71,"action")))
    c.actor.currentHP-=20
    c.resolve(c.get("item78"))
    assert.equal(c.actor.pools["quantity:item78"],0)
    assert.equal(c.doc.items[2].system.quantity,3)
})
test("Вместо одной атаки действует зелье, полноценная вторая атака наносит урон без расхода БД",()=>{
    const c=laboratory(potion())
    c.actor.currentHP-=20
    const a=c.quick(78,"action")
    assert.ok(a)
    assert.ok(c.resolve(a))
    assert.equal(c.actor.currentHP,c.actor.maxHP-12)
    assert.ok(c.target.currentHP<c.target.maxHP)
    assert.ok(!c.actor.bonusSpent)
    assert.ok(!c.resolve(c.quick()))
    assert.equal(c.actor.pools["quantity:item78"],2)
})
test("Зелье скорости можно передать союзнику, реагенты и эффект закреплены за получателем, второй приём сверх лимита исключён",()=>{
    const c=laboratory(potion(71),potion(54))
    c.actor.srdEffects=[{key:"haste"}]
    const a=c.quick(71)
    assert.ok(a)
    assert.ok(c.resolve(a))
    assert.ok(effect(c.buddy,"haste"))
    assert.equal(c.buddy.srdEffects.find(e=>e.key==="haste").reagents,6)
    c.start(c.actor)
    c.actor.bonusSpent=false
    c.actor.srdEffects=[]
    c.actor.srdEffects.push({key:"test",reagents:4})
    assert.ok(!c.resolve(c.quick(54)))
    assert.equal(c.actor.pools["quantity:item54"]??c.quick(54).costs[0].remaining,3)
})
