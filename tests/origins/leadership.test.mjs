import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"

import {save} from "../../scripts/srd/core.mjs"
import {check} from "../../scripts/srd/checks.mjs"
import {rememberDefenders} from "../../scripts/origins/intervention.mjs"
import {featByHeading} from "../../scripts/origins/feats.mjs"
const leader=rule("inspire-prep",{uses:"pb",minutes:10})
const commands=["initiative","cry","word"].map(mode=>rule("field-command",{mode,uses:1}))
function start(c){
    c.roll(.5)
    c.sim.rollInitiative(c.state,c.roller)
}
test("До боя надо явно выделить 10 минут. Без выбора и отметки на листе речь не произнесена",()=>{
    const f=featByHeading.get(726)
    assert.equal(f.effects?.some(e=>e.key===leader.key)??false,false)
    assert.equal(f.choices[0].options[1].effects[0].key,leader.key)
    const tactics=featByHeading.get(1377).choices[0].options[0].effects
    assert.deepEqual(tactics.map(e=>e.mode).sort(),["cry","initiative","word"])
    assert.equal(new Set(tactics.map(e=>e.activity)).size,3)
})
test("Речь охватывает максимум шестерых, исключает чужих, далёких и не понимающих, сохраняет лучшие временные хиты",()=>{
    const c=battle(leader),a=c.actor
    a.srd.languages=["common"]
    const out=c.ally("out",{position:{x:9,y:1}}),old=c.ally("old",{tempHP:15}),other=c.ally("elf")
    other.srd.languages=["elvish"]
    const friends=[a,...Array.from({length:8},(_,i)=>c.ally("ally"+i))]
    c.state.options.useInitiative=false
    start(c)
    assert.equal(friends.filter(t=>t.tempHP===8).length,6)
    assert.deepEqual([c.target.tempHP,out.tempHP,other.tempHP,old.tempHP],[0,0,0,15])
    assert.equal(a.pools["origin:inspire-prep"],2)
})
test("Подготовка не расходуется повторно и не запускается у резерва",()=>{
    for(const reason of ["reserve","spent","hp"]){
        const c=battle(leader),a=c.actor
        if(reason==="reserve")a.engaged=false
        if(reason==="spent")a.pools["origin:inspire-prep"]=0
        if(reason==="hp")a.tempHP=10
        start(c)
        assert.equal(a.tempHP,reason==="hp"?10:0)
        assert.equal(a.pools["origin:inspire-prep"],reason==="spent"?0:3)
    }
})
test("Ликвидация тратит реакцию и даёт преимущество по одной видимой цели до конца первого раунда",()=>{
    const c=battle(rule("commander")),a=c.actor,t=c.target
    const ally=c.ally("soldier"),reserve=c.enemy("reserve"),hidden=c.enemy("hidden")
    reserve.engaged=false
    hidden.hidden=true
    start(c)
    assert.equal(a.reactionAvailable,false)
    const attack=(owner,target)=>{
        let mode,roll=c.roller.d20Result.bind(c.roller)
        c.roller.d20Result=m=>{mode=m;return roll(m)}
        c.sim.resolveAttackDamage(c.state,owner,target,c.action,c.roller,c.roundStats)
        c.roller.d20Result=roll
        return mode?.advantage
    }
    assert.equal(attack(a,t),true)
    assert.equal(attack(ally,t),true)
    assert.equal(attack(ally,c.enemy("another")),false)
    c.state.options.useAdvantage=false
    assert.equal(attack(ally,t),false)
    c.state.options.useAdvantage=true
    c.state.round++
    assert.equal(attack(a,t),false)
})
test("Ликвидация не объявляется без видимых целей, при немоте или фиксированной инициативе",()=>{
    for(const reason of ["invisible","silenced","fixed","distant"]){
        const c=battle(rule("commander"))
        if(reason==="invisible")c.target.invisible=true
        if(reason==="silenced")c.actor.srdSilenced=true
        if(reason==="fixed")c.state.options.useInitiative=false
        if(reason==="distant")c.target.position.x=27
        start(c)
        assert.equal(c.actor.reactionAvailable,true)
    }
})
test("Внезапная атака повышает инициативу командира и одного союзника в 60 футах на БМ командира",()=>{
    const c=battle(commands[0]),ally=c.ally("ally"),out=c.ally("out",{position:{x:15,y:1}}),reserve=c.ally("reserve")
    reserve.engaged=false
    start(c)
    for(const x of [c.actor,ally,out,reserve,c.target])
        assert.equal(x.initiative,11+x.initiativeBonus+([c.actor,ally].includes(x)?3:0))
    assert.equal(c.actor.pools["origin:field-command"],0)
})
test("Сплочающий клич восстанавливает провал проверки или спасброска один раз при достаточном БМ и доступной реакции",()=>{
    for(const kind of ["check","save"]){
        const c=battle(commands[1]),t=c.ally("ally")
        rememberDefenders(c.state,c.actor)
        c.roll(.5)
        const roll=dc=>kind==="check"?check(c,t,"wis",dc)>=dc:save(c,t,"wis",dc)
        assert.equal(roll(20),false)
        assert.equal(c.actor.reactionAvailable,true)
        assert.equal(roll(17),true)
        assert.equal(c.actor.reactionAvailable,false)
        c.actor.reactionAvailable=true
        assert.equal(roll(17),false)
    }
})
test("Вдохновляющее слово исцеляет себя и одного спутника общим броском 1к10+БМ",()=>{
    const c=battle(commands[2]),ally=c.ally("ally"),other=c.ally("other")
    c.actor.currentHP=80
    ally.currentHP=50
    other.currentHP=90
    c.roll(.5)
    assert.ok(c.get("field-command"))
    c.resolve("field-command")
    assert.deepEqual([c.actor.currentHP,ally.currentHP,other.currentHP],[89,59,90])
    assert.equal(c.actor.actionSlotsRemaining,0)
    assert.equal(c.actor.pools["origin:field-command"],0)
})

import {feat,weapon,equipped} from "./equipment.mjs"
import {readPreset} from "../../scripts/combat/preset.mjs"
test("У листа Main выбор тактики и остатки трёх отдельных ресурсов переживают сохранение пресета",()=>{
    const orders=feat(1377,{orders:"tactics"})
    orders.system.activities={genFieldCommand1:{uses:{spent:1,max:"1"}}}
    const c=equipped([orders,feat(726,{speech:"yes"}),weapon()])
    const a=c.actor
    assert.equal(a.srd.origins.rules["field-command"].length,3)
    assert.deepEqual(["word","cry","initiative"].map(mode=>a.pools["origin:field-command-"+mode]),[1,0,1])
    assert.equal(a.srd.origins.rules["inspire-prep"].length,1)
    assert.ok(readPreset(JSON.stringify({combatants:[a]}),true))
    const blank=equipped([feat(1377,{orders:"strategy"}),feat(726),weapon()])
    for(const key of ["field-command","inspire-prep"])assert.equal(blank.actor.srd.origins.rules[key],undefined)
})
test("Анализ противника допускает повтор после провала, сравнивает КД только один раз по каждой видимой цели",()=>{
    const c=battle(rule("analyze")),a=c.actor
    c.roll(.05)
    c.attempt()
    assert.equal(a.examined?.size??0,0)
    a.srd.skills.inv.total=10
    c.target.AC=11
    c.roll(.5)
    c.attempt()
    assert.equal(a.examined?.get(c.target.id),-1)
    c.target.AC=19
    c.attempt()
    assert.equal(a.examined.get(c.target.id),-1)
    c.attempt(c.enemy("plate",{AC:18}))
    assert.equal(a.examined.get("plate"),1)
    c.attempt(c.enemy("hidden",{conditions:[{id:"invisible"}]}))
    c.attempt(c.enemy("mage"),strike({tags:["spell","msak"]}))
    assert.equal(a.examined.size,2)
})
