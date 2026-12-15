import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,strike,add} from "./fixture.mjs"
import {coverLight} from "../../scripts/srd/light-sources.mjs"
import {canEat,takeBerry} from "../../scripts/srd/goodberry.mjs"
import {soundAlert} from "../../scripts/combat/scene-combat.mjs"

test("Умелый боец тратит общие два взаимодействия на ягоду союзника и прикрытие источника света",()=>{
    for(const trained of [false,true]){
        const c=battle(...trained?[rule("interactions",{count:2})]:[])
        const {actor,state}=c
        const ally=c.ally("druid")
        const lamp={anchor:actor,heldId:"lamp",key:"light",follows:true,zone:{kind:"light"}}
        state.srdZones=[lamp]
        state.srdBerries=new Map([[c.action.id,{holder:ally,portion:{usesRemaining:3},expires:10}]])
        actor.currentHP=12
        assert.ok(canEat(c))
        takeBerry(c)
        assert.equal(coverLight(c,{entry:lamp,covered:true}),trained)
        assert.ok(!canEat(c))
        assert.ok(!coverLight(c,{entry:lamp,covered:!trained}))
        state.srdTurn++
        assert.ok(canEat(c))
    }
})
test("Телепат вызывает подмогу в зоне тишины. Общий язык, видимость и дальность 10 × БМ обязательны",()=>{
    const c=battle(rule("telepathy"))
    const {actor,state,sim}=c
    actor.srd.languages=["common"]
    const reserve=(name,feet,language="common")=>{
        const t=c.ally(name,{position:{x:actor.position.x+feet/5,y:1}})
        t.srd.languages=[language]
        t.engaged=false
        return t
    }
    const yes=reserve("fair",30),far=reserve("far",35),behind=reserve("behind",15),other=reserve("other",10,"elvish")
    state.world={canEmitSound:()=>false,canHear:()=>false,canSee:(a,b)=>b!==behind,
        grid:{type:1,feet:5},distance:(a,b)=>5*Math.abs(a.position.x-b.position.x)}
    c.target.engaged=false
    state.reserves=new Set([yes,far,behind,other])
    soundAlert(sim,state,actor)
    assert.ok(actor.alerted)
    assert.equal(yes.engaged,true)
    assert.ok(yes.rally?.alert)
    assert.ok(!yes.memory?.size)
    assert.ok([far,behind,other,c.target].every(t=>!t.engaged))
    assert.equal(state.reserves.size,3)
})
test("Точный удар оруженосца даёт преимущество и МУ 1 без скакуна. Попытка раз за ход, ресурс списывается после попадания",()=>{
    const c=battle(rule("mounted-assist",{uses:"pb"})),a=c.actor,t=c.target
    t.AC=50
    c.roll(.5)
    c.attempt()
    assert.equal(a.pools["origin:mounted-assist"],3)
    t.AC=10
    c.attempt()
    assert.equal(t.currentHP,113)
    c.state.srdTurn++
    c.attempt()
    assert.equal(t.currentHP,102)
    assert.equal(a.pools["origin:mounted-assist"],2)
    c.state.srdTurn++
    t.AC=22
    const rolls=[.2,.8]
    c.roller.rng=()=>rolls.shift()??.5
    c.attempt()
    assert.equal(a.pools["origin:mounted-assist"],1)
})
