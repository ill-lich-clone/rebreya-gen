import test from "node:test"
import assert from "node:assert/strict"

import {setup,fighter} from "../srd/duel.mjs"
import {add,rule} from "./fixture.mjs"
import {srdTargets,srdActionScore} from "../../scripts/srd/targets.mjs"

function mechanical(keys){
    const who=fighter("autognome","party",[],{currentHP:0})
    add(who,rule("healing-machine"))
    const other=fighter("golem","party",[],{currentHP:0})
    for(const t of [who,other]){
        t.srd.kind="construct"
        t.lifeState="unstable"
        t.pools["hd:d8"]=1
    }
    const c=setup(keys,[],[who,other])
    c.state.turn={actor:c.actor}
    const find=key=>c.actor.actions.find(a=>a.srd?.key===key)
    const targets=key=>srdTargets({...c,action:find(key)})
    const cast=()=>{
        c.actor.actionSlotsRemaining=1
        c.actor.turnActionSpent=false
        return c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats)
    }
    return {...c,who,other,targets,cast}
}
test("Лечащая машина разрешает ровно пять исключений для исцеляющей магии против Конструктов",()=>{
    const keys=["cure-wounds","healing-word","mass-cure-wounds","mass-healing-word","spare-the-dying"]
    const c=mechanical([...keys,"heal","mass-heal","regenerate"])
    for(const key of keys)assert.deepEqual(c.targets(key).map(t=>t.id),["autognome"],key)
    for(const key of ["heal","mass-heal","regenerate"])assert.deepEqual(c.targets(key),[],key)
    c.cast()
    assert.ok(c.who.currentHP>0)
    assert.equal(c.other.currentHP,0)
})
test("Починка автогнома требует десяти действий и его собственной Кости Хитов",()=>{
    const c=mechanical(["mending"])
    assert.equal(c.action?.srd.castTurns,10)
    assert.deepEqual(c.targets("mending").map(t=>t.id),["autognome"])
    assert.equal(srdActionScore(c,{rescueOnly:true}),0)
    for(let i=0;i<9;i++){
        assert.ok(c.cast())
        c.state.round++
    }
    assert.equal(c.who.currentHP,0)
    assert.equal(c.who.pools["hd:d8"],1)
    assert.ok(c.cast())
    assert.equal(c.who.currentHP,4)
    assert.equal(c.who.pools["hd:d8"],0)
    assert.equal(c.other.pools["hd:d8"],1)
    assert.deepEqual(c.targets("mending"),[])
})
test("При потере концентрации Починка не тратит кость и следующий отсчёт начинается заново",()=>{
    const c=mechanical(["mending"])
    assert.ok(c.action)
    c.cast()
    assert.equal(c.actor.srdCasting.progress,1)
    c.sim.endConcentration(c.state,c.actor,{reason:"test"})
    c.state.round++
    c.cast()
    assert.equal(c.actor.srdCasting.progress,1)
    assert.equal(c.who.currentHP,0)
    assert.equal(c.who.pools["hd:d8"],1)
})

import {testEncounter,trigger,snapshot,outcomes} from "../../tools/combat-spell-checks.mjs"

test("Общий аудит Починки проверяет лечение автогнома и трату его кости после десяти действий",()=>{
    const {actor,action}=mechanical(["mending"])
    const c=testEncounter(actor,action,"mending")
    const initial=snapshot(c),hp=c.ally.currentHP,row={}
    assert.equal(c.ally.pools["hd:d8"],1)
    assert.ok(trigger(c,[],row))
    assert.equal(row.turns,10)
    assert.ok(outcomes(c,initial,false).includes("healing"))
    assert.ok(c.ally.currentHP>hp)
    assert.equal(c.ally.pools["hd:d8"],0)
})
