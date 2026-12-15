import test from "node:test"
import assert from "node:assert/strict"
import { resolveSrdAction, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { effect } from "../../scripts/srd/core.mjs"
import { captureScene, createSceneRuntime } from "../../scripts/scene/scene.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { setup, fighter } from "./duel.mjs"

function hall(key,doors=[],extra=[]) {
    const ctx=setup([key],[],extra)
    const {state}=ctx
    state.world=createSceneRuntime(captureScene({id:"hall",width:4500,height:600,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:false}},
        walls:doors.map(x=>({id:"door",door:1,ds:0,move:20,light:20,sight:20,sound:20,c:[x*100,0,x*100,600]}))}))
    for(const c of state.combatants) {
        c.engaged=true
        c.senses.darkvision=220
        attachWorld(state,c)
    }
    state.world.setTokens(state.combatants)
    ctx.roller.d20Result=()=>({value:17,rolls:[17],mode:"normal"})
    return ctx
}
function repeat(ctx) {
    const action=ctx.actor.actions.find(a=>a.srd?.follow)
    ctx.actor.bonusSpent=false
    ctx.actor.turnSpellCast={}
    ctx.actor.actionSlotsRemaining=1
    ctx.state.round++
    srdEvent(ctx,"start")
    assert.ok(action)
    return {...ctx,action}
}
for(const key of ["spiritual-weapon","arcane-sword"]) {
    test(key+" moves at most 20 feet per bonus action, including a turn without an attack",()=>{
        const ctx=hall(key)
        const {target,actor,action}=ctx
        assert.ok(resolveSrdAction(ctx))
        const entry=effect(actor,key)
        const start=entry.position?.x
        assert.ok(Number.isFinite(start))
        const after=target.currentHP
        assert.ok(after<120)
        target.position.x=start+10
        actor.position.x=7
        const slot=actor.spellSlots[action.spellLevel].value
        for(const delta of [4,8]) {
            const next=repeat(ctx)
            assert.equal(next.action.actionSlot,"bonus")
            assert.ok(resolveSrdAction(next))
            assert.equal(entry.position.x,start+delta)
            assert.equal(target.currentHP,after)
        }
        assert.ok(resolveSrdAction(repeat(ctx)))
        assert.ok(target.currentHP<after)
        assert.equal(actor.spellSlots[action.spellLevel].value,slot)
        assert.equal(actor.actionSlotsRemaining,1)
        assert.ok(actor.bonusSpent)
    })
    test(key+" follows an opponent beyond initial cast range without moving its caster",()=>{
        const ctx=hall(key)
        ctx.target.position.x=13
        assert.ok(resolveSrdAction(ctx))
        const after=ctx.target.currentHP
        ctx.target.position.x=16
        const next=repeat(ctx)
        assert.ok(resolveSrdAction(next))
        assert.ok(ctx.target.currentHP<after)
        assert.equal(ctx.actor.position.x,1)
    })
    test(key+" cannot open a closed door on its own even when the caster sees the new target",()=>{
        const ctx=hall(key,[5])
        assert.ok(resolveSrdAction(ctx))
        const after=ctx.target.currentHP
        ctx.actor.position.x=7
        ctx.target.position.x=6
        const next=repeat(ctx)
        resolveSrdAction(next)
        assert.equal(ctx.target.currentHP,after)
        assert.ok(effect(ctx.actor,key).position.x<5)
        ctx.actor.position.x=5
        assert.equal(ctx.state.world.door("door",true,ctx.actor),true)
        assert.ok(resolveSrdAction(repeat(ctx)))
        assert.ok(ctx.target.currentHP<after)
    })
}
test("the next attack favors a living target within reach over an ineligible wounded opponent",()=>{
    const other=fighter("other","enemy",[],{position:{x:3,y:1}})
    const ctx=hall("spiritual-weapon",[],[other])
    ctx.target.currentHP=1
    assert.ok(resolveSrdAction(ctx))
    assert.ok(ctx.target.dead)
    ctx.target.dead=false
    ctx.target.currentHP=1
    ctx.target.position.x=12
    assert.ok(resolveSrdAction(repeat(ctx)))
    assert.ok(other.currentHP<120)
    assert.equal(ctx.target.currentHP,1)
})
test("a recast leaves one new follow-up, losing concentration removes it, a stale action cannot be used",()=>{
    const ctx=hall("arcane-sword")
    assert.ok(resolveSrdAction(ctx))
    const stale=repeat(ctx)
    assert.ok(resolveSrdAction(ctx))
    const actions=ctx.actor.actions.filter(a=>a.srd.follow)
    assert.equal(actions.length,1)
    assert.notEqual(actions[0],stale.action)
    assert.equal(srdTargets(stale).length,0)
    ctx.sim.endConcentration(ctx.state,ctx.actor)
    assert.ok(!ctx.actor.actions.some(a=>a.srd.follow))
    assert.equal(resolveSrdAction({...ctx,action:actions[0]}),false)
})
test("Produce Flame supplies light in darkness until thrown as a later action, retaining cantrip scaling",()=>{
    const ctx=hall("produce-flame")
    const {state,actor,target}=ctx
    actor.senses.darkvision=0
    target.position.x=9
    const light=x=>state.world.illumination({position:{x,y:1}})
    assert.equal(light(1),"dark")
    assert.ok(resolveSrdAction(ctx))
    assert.equal(light(3),"bright")
    assert.equal(light(5),"dim")
    assert.equal(light(6),"dark")
    actor.position.x=7
    srdEvent(ctx,"move")
    assert.equal(light(1),"dark")
    assert.equal(light(9),"bright")
    const next=repeat(ctx)
    assert.equal(next.action.actionSlot,"action")
    assert.ok(resolveSrdAction(next))
    assert.equal(target.currentHP,114)
    assert.equal(light(9),"dark")
    assert.ok(!effect(actor,"produce-flame"))
    assert.ok(!actor.actions.some(a=>a.srd.follow))
})
