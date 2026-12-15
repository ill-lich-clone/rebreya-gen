import test from "node:test"
import assert from "node:assert/strict"

import {feat,equipped,weapon} from "./equipment.mjs"
import {srdAllowed,canSpeakCommand,canHear} from "../../scripts/srd/core.mjs"
import {originRule} from "../../scripts/origins/rules.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"

const race=key=>({id:"r",type:"race",name:"Дампир",system:{},flags:{"rebreya-main":{sourceType:"race",raceId:key}}})
const sample=(key="дампир",spent=0)=>{
    const f=feat(2695,{fangs:"teeth"})
    f.system.uses={spent}
    const items=[...key?[race(key)]:[],f,weapon("teeth","1d4",[]),weapon("mace")]
    const before=JSON.stringify(items),c=equipped(items)
    assert.equal(JSON.stringify(items),before)
    return c
}
test("Дампирово превращение на готовом листе требует точной расовой метки Ребреи. Бонус только у клыков",()=>{
    const c=sample(),w=c.get("teeth"),normal=sample("гоблины")
    const v=w=>c.roller.roll(w.damageParts[0].formula)
    assert.ok(originRule(c.actor,"dhampir-strike"))
    assert.ok(c.actor.resistances.includes("necrotic"))
    assert.equal(v(w),v(normal.get("teeth"))+1)
    assert.equal(w.attackBonus,normal.get("teeth").attackBonus+1)
    assert.ok(w.tags.includes("magicWeapon") && w.attacks.every(p=>p.tags.includes("magicWeapon")))
    assert.equal(v(c.get("mace")),v(normal.get("mace")))
    assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
    for(const key of ["","гоблины","dndsu-193","dhampir"]){
        const d=sample(key)
        assert.ok(!originRule(d.actor,"dhampir-strike"))
        assert.ok(!d.actor.resistances.includes("necrotic"))
    }
})
test("Действие превращает в крошечную мышь без речи и возвращает размер, скорости и голос. Часы расходуются по раундам",()=>{
    const c=sample(),{actor:a}=c
    const ability=v=>a.actions.find(w=>w.srd?.originKey==="dhampir-strike" && w.srd.originVariant===v)
    const before=[a.srd.sizeRank,a.speed,a.movement.walk,a.movement.fly,a.AC,a.currentHP]
    a.actionSlotsRemaining=1
    assert.ok(c.resolve(ability("bat")))
    assert.equal(a.actionSlotsRemaining,0)
    assert.equal(a.srd.sizeRank,0)
    assert.equal(a.movement.walk,5)
    assert.equal(a.movement.fly,30)
    assert.equal(a.originBat.remaining,a.proficiencyBonus*600)
    assert.ok(!canSpeakCommand(a))
    assert.ok(!canHear(c,c.target,a,10))
    assert.ok(!srdAllowed(a,{tags:["spell"],srd:{vocal:true}}))
    assert.ok(srdAllowed(a,{tags:["spell"],srd:{vocal:false}}))
    c.state.round++
    a.turnActionSpent=false
    a.actionSlotsRemaining=1
    a.originBat.remaining-=1
    assert.ok(c.resolve(ability("return")))
    assert.ok(!a.originBat)
    assert.deepEqual([a.srd.sizeRank,a.speed,a.movement.walk,a.movement.fly,a.AC,a.currentHP],before)
    assert.ok(canSpeakCommand(a))
    a.turnActionSpent=false
    a.actionSlotsRemaining=1
    assert.ok(c.resolve(ability("bat")))
    assert.equal(a.originBat.remaining,a.proficiencyBonus*600-1)
    a.dead=true
    c.event(c,"drop")
    assert.ok(!a.originBat)
    assert.equal(a.srd.sizeRank,before[0])
})
test("Исчерпанный запас часов не отменяет сопротивление и не даёт перейти в облик мыши",()=>{
    const c=sample("дампир",4)
    const bat=c.actor.actions.find(w=>w.srd?.originVariant==="bat")
    assert.ok(bat)
    assert.ok(!c.resolve(bat))
    assert.ok(c.actor.resistances.includes("necrotic"))
})
