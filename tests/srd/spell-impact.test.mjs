import test from "node:test"
import assert from "node:assert/strict"
import { DiceRoller } from "../../scripts/combat-simulator.mjs"
import { applyCondition, attach, detach, effect } from "../../scripts/srd/core.mjs"
import { resolveSrdAction, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { item, setup } from "./duel.mjs"

function equip(baseItem,material) {
    return {id:"armor",type:"equipment",system:{type:{value:"medium",baseItem},equipped:true,material}}
}
test("Shocking Grasp recognizes metal on equipped armor and a hit prevents reactions before the damage event",()=>{
    for(const [armor,metal] of [[equip("chainshirt"),true],[equip("hide"),false],
        [equip("breastplate","wood"),false],[equip("custom","metal"),true]]) {
        const ctx=setup(["shocking-grasp","heat-metal"],[armor,"hellish-rebuke"])
        const {actor,target}=ctx
        const mode={reasons:[]}
        srdEvent(ctx,"attackMode",{action:ctx.action,target,mode})
        assert.equal(!!mode.advantage,metal)
        assert.equal(srdTargets({...ctx,action:actor.actions.find(a=>a.srd.key==="heat-metal")}).length,Number(metal))
        ctx.roller=new DiceRoller(()=>0.65)
        srdEvent(ctx,"start")
        assert.ok(resolveSrdAction(ctx))
        assert.ok(target.currentHP<120)
        assert.equal(actor.currentHP,120)
        assert.equal(target.spellSlots[1].value,2)
        assert.equal(target.reactionAvailable,false)
        target.reactionAvailable=true
        srdEvent({...ctx,actor:target},"start")
        assert.equal(target.reactionAvailable,true)
        assert.ok(!effect(target,"shocking-grasp"))
    }
})
test("Harm reduces the maximum only on a failed save, cannot kill, and Greater Restoration or a disease cure ends the loss",()=>{
    for (const [hp,save,immune,amount,loss] of [[120,false,false,28,28],[7,false,false,6,6],
        [120,true,false,14,0],[120,false,true,28,0]]) {
        const ctx=setup(["harm"],["lesser-restoration","greater-restoration",...(immune?["divine-health"]:[])])
        ctx.target.currentHP=hp
        if(save) ctx.target.saveBonuses.con=30
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.target.currentHP,hp-amount)
        assert.equal(ctx.target.maxHP,120-loss)
        ctx.sim.expireActiveEffects(ctx.target,ctx.state,ctx.roller)
        assert.equal(ctx.target.maxHP,120-loss)
        if (!loss) continue
        const cure=ctx.target.actions.find(a=>a.srd.key===(hp<10?"greater-restoration":"lesser-restoration"))
        assert.ok(resolveSrdAction({...ctx,actor:ctx.target,action:cure}))
        assert.equal(ctx.target.maxHP,120)
        assert.equal(ctx.target.currentHP,hp-amount)
    }
})
test("no extra damage for higher slots on fixed damage spells, including a repeated Sunbeam",()=>{
    for(const [key,hp] of [["harm",92],["sunbeam",108],["finger-of-death",76],["sunburst",96]]) {
        const ctx=setup([key])
        for(let i=1;i<9;i++) ctx.actor.spellSlots[i].value=0
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.target.currentHP,hp,key)
        assert.equal(ctx.actor.spellSlots[9].value,1)
        if(key==="sunbeam") {
            const next=ctx.actor.actions.find(a=>a.srd.follow)
            assert.ok(resolveSrdAction({...ctx,action:next}))
            assert.equal(ctx.target.currentHP,96)
            assert.equal(ctx.actor.spellSlots[9].value,1)
        }
    }
})
test("Finger of Death raises just the slain humanoid on the caster's next start, respecting averted death",()=>{
    for(const [kind,ward,raises] of [["humanoid",false,true],["humanoid",true,false],["beast",false,false]]) {
        const ctx=setup(["finger-of-death"],ward?["death-ward"]:[])
        const {actor,target,state}=ctx
        target.srd.kind=kind
        target.currentHP=5
        if(ward) assert.ok(resolveSrdAction({...ctx,actor:target,action:target.actions[0]}))
        srdEvent(ctx,"start")
        assert.ok(resolveSrdAction(ctx))
        assert.equal(state.combatants.length,2)
        srdEvent(ctx,"end")
        srdEvent({...ctx,actor:target},"start")
        assert.equal(state.combatants.length,2)
        srdEvent(ctx,"start")
        assert.equal(state.combatants.length,raises?3:2)
        if(raises) {
            const zombie=state.combatants[2]
            assert.equal(zombie.team,actor.team)
            assert.equal(zombie.creatureType,"undead")
            assert.equal(zombie.currentHP,22)
            assert.deepEqual(zombie.position,target.position)
            assert.ok(target.srdAnimated)
        }
        srdEvent(ctx,"start")
        assert.equal(state.combatants.length,raises?3:2)
    }
})
test("Sunburst removes overlapping spell darkness but preserves distant areas without stopping another caster's spell",()=>{
    const ctx=setup(["sunburst"])
    const spell={id:"night",tags:["spell"],spellLevel:2,srd:{key:"darkness"}}
    const dark=(target,x)=>attach({...ctx,actor:target,action:spell},target,
        {zone:{kind:"darkness",position:{x,y:1},radius:15}})
    const near=dark(ctx.target,10), far=dark(ctx.actor,22)
    assert.ok(resolveSrdAction(ctx))
    assert.ok(near.removed)
    assert.ok(!far.removed)
    assert.deepEqual(ctx.state.srdZones,[far])
    detach(ctx,far)
})
