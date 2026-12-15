import test from "node:test"
import assert from "node:assert/strict"

import {equipped,weapon,feat,shield} from "./equipment.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
const pole=(technique="butt",poleReaction="enter")=>feat(1480,{technique,poleReaction})
test("Две независимые части Мастера древкового оружия и бонусный удар другой стороной",()=>{
    const c=equipped([pole(),weapon()])
    const {actor}=c
    const spear=c.get("spear"),butt=c.get("spear","bonus")
    assert.deepEqual(actor.srd.origins.rules["polearm-master"].map(r=>r.mode),["butt","enter"])
    assert.ok(butt)
    assert.equal(butt.attackBonus,spear.attackBonus)
    assert.match(butt.damageFormula,/1d4\+3/)
    assert.equal(butt.damageParts[0].type,"bludgeoning")
    assert.ok(!c.ready(butt))
    c.resolve(spear)
    assert.ok(c.ready(butt))
    c.resolve(butt)
    assert.ok(actor.bonusSpent)
    assert.equal(c.target.currentHP,107)
    c.start(actor)
    assert.ok(!c.ready(butt))
})
test("Увеличение кости и досягаемости только для короткого древка, не для алебарды или меча",()=>{
    const c=equipped([pole("reach","guard"),weapon(),weapon("halberd","1d10",["two","rch"]),weapon("shortsword","1d6",["lgt"])])
    const a=c.get("spear")
    assert.equal(a.attacks[0].reach,10)
    assert.match(a.damageFormula,/1d8/)
    assert.match(c.get("halberd").damageFormula,/1d10/)
    assert.match(c.get("shortsword").damageFormula,/1d6/)
    assert.ok(!c.get("spear","bonus"))
    assert.ok(readPreset(JSON.stringify({combatants:[c.actor]}),true))
})
test("Универсальный урон в одной руке не требует снять щит и не повышает другую кость",()=>{
    const c=equipped([feat(1947),weapon(),shield,weapon("rapier","1d8",["fin"])])
    assert.match(c.get("spear").damageFormula,/1d8/)
    assert.match(c.get("rapier").damageFormula,/1d8/)
    assert.equal(c.actor.AC,16)
})
test("Стойка древка требует бонуса и первый ход рядом провоцирует одну атаку с МУ 1",()=>{
    const c=equipped([pole("butt","guard"),weapon()])
    c.start(c.target)
    assert.equal(c.target.currentHP,120)
    c.start(c.actor)
    const stance=c.actor.actions.find(a=>a.srd?.originKey==="polearm-master")
    assert.equal(stance?.actionSlot,"bonus")
    c.resolve(stance)
    assert.ok(c.actor.bonusSpent)
    c.start(c.target)
    assert.equal(c.target.currentHP,109)
    assert.ok(!c.actor.reactionAvailable)
})

import {verticalScene} from "../srd/vertical-scene.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {travelStep} from "../../scripts/combat/scene-combat.mjs"
test("Реакция на вход проверяется после шага по снимку, не при телепортации или Отходе",()=>{
    for(const mode of ["step","disengage","teleport","forced"]){
        const c=verticalScene([],{x:3})
        const {actor:a,target:t,state,sim,roller,roundStats}=c
        const data=equipped([pole(),weapon()]).actor
        a.actions=data.actions
        a.srd.origins=data.srd.origins
        rememberDefenders(state,a)
        state.turn={actor:t}
        t.disengaged=mode==="disengage"
        const step={...t.position,x:2,cost:5,teleport:mode==="teleport"}
        assert.ok(travelStep(sim,state,t,step,roller,roundStats,()=>30,t,mode!=="forced"))
        assert.equal(a.reactionAvailable,mode!=="step",mode)
        assert.equal(t.position.x,2)
    }
})
