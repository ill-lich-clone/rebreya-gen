import test from "node:test"
import assert from "node:assert/strict"
import { setup,fighter } from "./duel.mjs"
import { CombatActionModel, SimulationState } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction,srdEvent,srdTargets } from "../../scripts/srd/effects.mjs"
import { effect } from "../../scripts/srd/core.mjs"
import { checkMode } from "../../scripts/srd/checks.mjs"

const worn=(id,material="metal")=>({id,name:id,type:"equipment",system:{equipped:true,material,type:{value:"medium",baseItem:"chainshirt"}}})
const tool=(id,material="steel",equipped=true)=>({id,name:id,type:"weapon",system:{equipped,material,
    weight:{value:4,units:"lb"},type:{value:"simpleM",baseItem:"mace"},properties:[]}})
const strike=id=>new CombatActionModel({id:"attack-"+id,sourceId:id,name:id,type:"attack",
    damageFormula:"1d6+2",tags:["melee","weaponAttack"]})
function heat(items,success=false,extra=[]) {
    const ctx=setup(["heat-metal"],items,extra)
    for (const i of items) if (i.type==="weapon") ctx.target.actions.push(strike(i.id))
    ctx.roller.d20=()=>success?20:1
    return ctx
}
function penalties(ctx,expected) {
    const state={...ctx,actor:ctx.target}
    const mode={}
    srdEvent(state,"attackMode",{action:strike("a"),target:ctx.actor,mode})
    assert.equal(!!mode.disadvantage,expected)
    assert.equal(checkMode(state,ctx.target,"dex").disadvantage,expected)
    const save={}
    srdEvent(state,"saveMode",{ability:"dex",mode:save})
    assert.ok(!save.disadvantage)
}

test("an armor wearer cannot drop the armor, even on a failure. A new bonus action is only legal next turn",()=>{
    const ctx=heat([worn("mail"),tool("held")])
    const {actor,target,state}=ctx
    assert.ok(resolveSrdAction(ctx))
    const repeat=actor.actions.find(a=>a.srd?.follow)
    assert.equal(target.currentHP,116)
    assert.ok(target.actions.some(a=>a.sourceId==="held"))
    assert.equal(srdTargets({...ctx,action:repeat}).length,0)
    penalties(ctx,true)
    state.round++
    srdEvent(ctx,"start")
    penalties(ctx,false)
    target.position.x=40
    assert.ok(resolveSrdAction({...ctx,action:repeat}))
    assert.equal(target.currentHP,112)
    assert.equal(actor.spellSlots[2].value,1)
    assert.equal(actor.bonusSpent,true)
    penalties(ctx,true)
})

test("a failed save drops only the selected metal object. The other source and unmodified documents survive",()=>{
    const items=[tool("main"),tool("other","wood")]
    const original=structuredClone(items)
    const extra=fighter("reserve","enemy",[worn("mail")])
    extra.position.x=3
    const ctx=heat(items,false,[extra])
    const {target,actor,state,sim}=ctx
    target.currentHP=100
    const first=target.actions.find(a=>a.sourceId==="main")
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.currentHP,96)
    assert.equal(extra.currentHP,120)
    assert.ok(!sim.isActionAvailable(first,state.options,target))
    assert.ok(target.actions.some(a=>a.sourceId==="other"))
    const object=state.srdObjects.find(o=>o.sourceId==="main")
    assert.deepEqual(object.position,target.position)
    assert.equal(object.weight,4)
    assert.ok(!new SimulationState({combatants:[]}).srdObjects?.length)
    penalties(ctx,false)
    const follow=actor.actions.find(a=>a.srd?.follow)
    state.round++
    srdEvent({...ctx,actor:target},"start")
    assert.ok(!sim.isActionAvailable(first,state.options,target))
    assert.equal(srdTargets({...ctx,action:follow}).length,0)
    sim.endConcentration(state,actor)
    srdEvent({...ctx,actor:target},"start")
    assert.ok(sim.isActionAvailable(first,state.options,target))
    assert.ok(target.actions.includes(first))
    assert.ok(!state.srdObjects.length)
    assert.deepEqual(items,original)
})

test("a successful save retains the item with disadvantage until the start of the caster's turn. Zero damage needs no save",()=>{
    for (const immune of [false,true]){
        const ctx=heat([tool("main")],true)
        if (immune) ctx.target.immunities.push("fire")
        let saves=0
        ctx.roller.d20=()=>{saves++;return 20}
        assert.ok(resolveSrdAction(ctx))
        assert.equal(saves,Number(!immune))
        assert.ok(!ctx.state.srdObjects?.length)
        penalties(ctx,!immune)
        ctx.sim.endConcentration(ctx.state,ctx.actor)
        penalties(ctx,!immune)
        srdEvent(ctx,"start")
        penalties(ctx,false)
    }
})

test("material and current equipment matter, with no spell slot spent on an unavailable target",()=>{
    for(const items of [[tool("stored","iron",false)],[worn("hide","leather")],[tool("wood","wood")]]){
        const ctx=heat(items)
        assert.equal(srdTargets(ctx).length,0)
        assert.ok(!resolveSrdAction(ctx))
        assert.equal(ctx.actor.spellSlots[2].value,2)
    }
})

test("unremovable armor wastes no saving throw resources and Extended does not prolong the penalty",()=>{
    const ctx=heat([worn("mail")])
    ctx.action.srd.metamagic="extended-spell"
    const {actor,target}=ctx
    let rolls=0
    ctx.roller.d20=()=>{rolls++;return 1}
    assert.ok(resolveSrdAction(ctx))
    assert.equal(rolls,0)
    assert.equal(effect(actor,"heat-metal").remaining,20)
    assert.equal(effect(target,"hot-metal").remaining,1)
    srdEvent(ctx,"start")
    penalties(ctx,false)
})

test("the one-turn penalty expires even after the caster leaves the plane",async()=>{
    const {leavePlane}=await import("../../scripts/srd/planes.mjs")
    const ctx=heat([worn("mail")])
    const {actor,state,sim,roller,roundStats}=ctx
    assert.ok(resolveSrdAction(ctx))
    penalties(ctx,true)
    leavePlane(ctx,actor)
    state.round++
    if (sim.getTurnOrder(state,true).includes(actor)) sim.runTurn(state,actor,roller,roundStats)
    penalties(ctx,false)
})
