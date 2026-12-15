import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {checkMode,check} from "../../scripts/srd/checks.mjs"
import {attach,applyCondition,has,detach} from "../../scripts/srd/core.mjs"

const skill=(a,k,total,ability)=>{(a.srd.skills??={})[k]={total,ability}}
const mode=(c,t=c.target)=>{const mode={};c.event(c,"attackMode",{target:t,action:c.action,mode});return mode}
function talk(...keys){
    const c=battle(...keys.map(k=>typeof k==="string"?rule(k):k))
    const {actor:a,target:t}=c
    t.srd.kind="humanoid"
    skill(a,"ins",9,"wis")
    skill(a,"dec",9,"cha")
    skill(a,"prf",9,"cha")
    skill(t,"ins",0,"wis")
    skill(t,"dec",0,"cha")
    c.roll(.5)
    return c
}
test("Сладкие слова на ход защищают от провоцированных атак только обманувшего, дают +1 к атаке и не повторяются другой ценой",()=>{
    const c=talk("sweet-words"),{actor:a,target:t,state,sim}=c
    const ally=c.ally("ally")
    assert.ok(sim.reactionAttack(state,t,a))
    assert.ok(c.get("sweet-words","bonus"))
    assert.ok(c.resolve("sweet-words","bonus"))
    assert.equal(a.bonusSpent,true)
    assert.ok(!sim.reactionAttack(state,t,a))
    assert.ok(sim.reactionAttack(state,t,ally))
    assert.ok(!c.resolve("sweet-words","replace"))
    t.AC=20
    c.attempt()
    assert.equal(t.currentHP,113)
    c.event(c,"end")
    assert.ok(sim.reactionAttack(state,t,a))
    c.attempt()
    assert.equal(t.currentHP,113)
})
test("Эмпат читает только видимого гуманоида и получает преимущество против него до конца своего следующего хода",()=>{
    const c=talk("empathy"),{actor:a,target:t,state}=c
    t.hidden=true
    assert.ok(!c.resolve("empathy","bonus"))
    t.hidden=false;t.srd.kind="dragon"
    assert.ok(!c.resolve("empathy","bonus"))
    t.srd.kind="humanoid"
    assert.ok(c.resolve("empathy","replace"))
    assert.equal(a.actionSlotsRemaining,0)
    assert.equal(a.bonusSpent,false)
    assert.ok(mode(c).advantage)
    assert.ok(checkMode(c,a,"str",{opponent:t}).advantage)
    assert.ok(!checkMode(c,a,"str",{opponent:c.enemy("other")}).advantage)
    state.options.useAdvantage=false
    assert.ok(!checkMode(c,a,"str",{opponent:t}).advantage)
    state.options.useAdvantage=true
    c.event(c,"end")
    assert.ok(mode(c).advantage)
    state.srdTurn++
    c.next()
    c.event(c,"end")
    assert.ok(!mode(c).advantage)
})
test("Великий обманщик воздействует на дракона на минуту и реакцией превращает попадание по спутнику в промах",()=>{
    const c=talk("sweet-words","deception"),{actor:a,target:t,sim,state}=c
    t.srd.kind="dragon"
    assert.ok(c.resolve("sweet-words","bonus"))
    c.event(c,"end")
    assert.ok(!sim.reactionAttack(state,t,a))
    const b=c.ally("ally",{AC:18})
    const hit=()=>sim.resolveAttackDamage(state,t,b,t.actions[0],c.roller,c.roundStats)
    hit()
    assert.equal(a.reactionAvailable,false)
    assert.equal(b.currentHP,120)
    hit()
    assert.equal(b.currentHP,113)
    for(let i=0;i<10;i++){state.srdTurn++;c.next()}
    assert.ok(sim.reactionAttack(state,t,a))
})
test("Полевой пропагандист выбирает слабость единожды на весь удар до сопротивлений, а защитный вариант даёт поглощение",()=>{
    for(const protect of [false,true]){
        const c=talk("sweet-words","deception",rule("propaganda",{protect}))
        assert.ok(c.resolve("sweet-words","bonus"))
        const victim=protect?c.actor:c.target
        victim.resistances.push("bludgeoning")
        const raw=()=>c.sim.finalizeRolledTypedDamage(c.state,victim,[{type:"bludgeoning",amount:5},{type:"bludgeoning",amount:5}],{action:c.action}).total
        assert.equal(raw(),protect?4:6)
        const hp=victim.currentHP
        if(protect)c.hurt(10)
        else c.hit(10)
        assert.equal(hp-victim.currentHP,protect?4:6)
        const e=c.target.srdEffects.find(e=>e.key.startsWith("duped-"))
        detach(c,e)
        assert.equal(raw(),5)
    }
})
test("Патологический лжец платит за новую проверку обмана реакцией. Повтор повышает Сл на три",()=>{
    for(const die of [.6,.65]){
        const c=talk("sweet-lie")
        skill(c.actor,"dec",0,"cha")
        const seq=[.05,die]
        c.roller.rng=()=>seq.shift()??0
        const roll=check(c,c.actor,"cha",11,{skill:"dec"})
        assert.equal(c.actor.reactionAvailable,false)
        assert.equal(roll>=11,die===.65)
    }
})
test("Уверенный дипломат сравнивает одно Выступление с каждой Сл страха строго выше. Глухих и неизвестную Сл пропускает",()=>{
    const c=talk(rule("convince",{uses:1})),{actor:a,target:t}=c
    const b=c.ally("first"),d=c.ally("deaf"),e=c.ally("unknown")
    d.conditions.push({id:"deafened"})
    for(const [ally,dc] of [[a,20],[b,19],[d,15],[e,undefined]]){
        const source={...c,actor:t,action:{id:"fear",name:"Страх",saveDC:dc,srd:{key:"fear"}}}
        applyCondition(source,ally,"frightened")
        attach(source,ally,{condition:"frightened",remaining:6})
    }
    assert.ok(c.resolve("convince","bonus"))
    assert.equal(a.pools["origin:convince"],0)
    assert.deepEqual([a,b,d,e].map(t=>has(t,"frightened")),[true,false,true,true])
    assert.ok(!b.srdEffects.length)
})
