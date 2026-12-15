import test from "node:test"
import assert from "node:assert/strict"

import {battle} from "./battle.mjs"
import {rule,add,strike} from "./fixture.mjs"

const order=rule("initiative-swap",{distance:3}),swift=rule("swift-action",{cost:10})
function duel(difference,options=[order,swift]){
    const c=battle(...options)
    c.actor.initiativeBonus=difference
    c.target.initiativeBonus=0
    c.roll(.5)
    c.sim.rollInitiative(c.state,c.roller)
    c.state.turnQueue={order:c.sim.getTurnOrder(c.state,true),index:0}
    return c
}
test("Сдвиг инициативы на 3 оплачивается бонусным действием, очередь меняется в следующем раунде",()=>{
    const c=duel(-2,[order]),{sim,state,actor:a,target:t}=c
    const before=a.initiative
    assert.equal(state.turnQueue.order[0],t)
    assert.ok(c.get("initiative-swap","up"))
    c.resolve("initiative-swap","up")
    assert.ok(a.bonusSpent)
    assert.equal(a.initiative,before)
    assert.equal(sim.initiativeOrder(state)[0],t)
    state.round++
    assert.equal(sim.getTurnOrder(state)[0],a)
    assert.equal(a.initiative,before+3)
    assert.equal(sim.initiativeOrder(state)[0],a)
    assert.equal(state.turnQueue.order[0],t)
    c.turn(a)
    a.bonusSpent=false
    c.resolve("initiative-swap","down")
    state.round++
    assert.equal(sim.getTurnOrder(state)[0],t)
    assert.equal(a.initiative,before)
})
test("Стремительное действие даёт первую в очереди дополнительную атаку один раз. Только она критическая при лидерстве после -10",()=>{
    for(const [gap,hp] of [[12,102],[3,106],[-1,113]]){
        const c=duel(gap)
        const {sim,state,actor:a,target:t}=c
        const initial=a.initiative
        c.turn(a)
        sim.resolveTurnAction(state,a,c.action,c.roller,c.roundStats)
        assert.equal(t.currentHP,hp)
        assert.equal(a.initiative,initial)
        a.actionSlotsRemaining=1
        sim.resolveTurnAction(state,a,c.action,c.roller,c.roundStats)
        assert.equal(t.currentHP,hp-7)
        state.round++
        assert.equal(sim.getTurnOrder(state)[0],gap===12?a:t)
        assert.equal(a.initiative,initial-(gap>0?10:0))
    }
})
test("При выключенной инициативе и при замедлении нет дополнительной атаки и списания",()=>{
    for(const mode of ["slow","fixed"]){
        const c=duel(12)
        if(mode==="slow")c.actor.srdSlowed=true
        else c.state.options.useInitiative=false
        c.turn(c.actor)
        const n=c.actor.initiative
        c.sim.resolveTurnAction(c.state,c.actor,c.action,c.roller,c.roundStats)
        assert.equal(c.target.currentHP,113)
        c.state.round++
        c.sim.getTurnOrder(c.state)
        assert.equal(c.actor.initiative,n)
    }
})
test("Добровольный союзник на первом месте уступает его обладателю Стремительного действия, резерв не участвует",()=>{
    const c=battle(order,swift)
    c.actor.initiativeBonus=-1
    const ally=c.ally("ally",{initiativeBonus:9})
    const reserve=c.ally("reserve",{initiativeBonus:20})
    reserve.engaged=false
    c.roll(.5)
    c.sim.rollInitiative(c.state,c.roller)
    assert.equal(c.actor.initiative,20)
    assert.equal(ally.initiative,10)
    assert.equal(reserve.initiative,31)
    assert.equal(c.sim.getTurnOrder(c.state)[0],c.actor)
})
