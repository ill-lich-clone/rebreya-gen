import assert from "node:assert/strict"
import test from "node:test"
import { setup } from "./duel.mjs"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction,srdEvent } from "../../scripts/srd/effects.mjs"
import { effect } from "../../scripts/srd/core.mjs"

const spell=ctx=>ctx.actor.actions.find(a=>a.srd?.key==="time-stop")
function clock(d4=2,extras=[]) {
    const ctx=setup(["time-stop",...extras])
    const {actor,roller,state}=ctx
    actor.spellSlots[9]={max:1,value:1}
    const roll=roller.die.bind(roller)
    roller.die=sides=>sides===4 ? d4:roll(sides)
    state.srdTurn=0
    return ctx
}
function script(ctx,fn) {
    const {actor,target,sim,state,roller,roundStats}=ctx
    const original=sim.takeTurn.bind(sim)
    let i=0
    sim.takeTurn=()=>{
        if (i++===0) {
            assert.ok(sim.resolveTurnAction(state,actor,spell(ctx),roller,roundStats))
            return true
        }
        return fn(i-1,()=>original(state,actor,roller,roundStats))
    }
    const run=()=>sim.runTurn(state,actor,roller,roundStats)
    return {run,turns:()=>i-1,released:()=>{
        assert.ok(!actor.srdTimeStop && !state.srdTimeStop && sim.canAct(target))
        assert.equal(actor.spellSlots[9].value,0)
        assert.equal(state.turn,null)
    }}
}
test("Time Stop adds 1d4 + 1 separate turns and each gets its own movement, action, bonus, reaction and spell limit",()=>{
    for(const d4 of [1,2,3,4]){
        const ctx=clock(d4)
        const {actor,target,sim,state}=ctx
        const sequence=script(ctx,()=>{
            assert.ok(!sim.canAct(target))
            assert.equal(actor.actionSlotsRemaining,1)
            assert.equal(actor.movementSpent,0)
            assert.equal(actor.bonusSpent,false)
            assert.equal(actor.reactionAvailable,true)
            assert.equal(actor.turnSpellCast.bonusSpell,false)
            actor.actionSlotsRemaining=0
            actor.bonusSpent=actor.turnSpellCast.bonusSpell=true
            actor.movementSpent=30
            actor.reactionAvailable=false
            return true
        })
        sequence.run()
        assert.equal(sequence.turns(),1+d4)
        assert.equal(state.srdTurn,2+d4)
        assert.equal(state.round,1)
        assert.equal(target.turns,0)
        sequence.released()
    }
})

test("Time Stop never grants more actions inside the turn that cast it",()=>{
    const ctx=clock(4)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.actor.actionSlotsRemaining,0)
    assert.equal(ctx.actor.srdTimeStop.remaining,5)
    assert.ok(!ctx.sim.canAct(ctx.target))
})

test("moving exactly 1000 feet keeps time stopped and moving farther releases it immediately",()=>{
    const ctx=clock(4)
    const seq=script(ctx,i=>{
        ctx.actor.position={x:200+i,y:1}
        srdEvent(ctx,"move")
        assert.equal(ctx.sim.canAct(ctx.target),i===2)
        return true
    })
    seq.run()
    assert.equal(seq.turns(),2)
    seq.released()
})

test("affecting another participant ends the stopped time, acting on yourself does not",()=>{
    for(const mode of ["damage","condition","action"]){
        const ctx=clock(4,["magic-missile"])
        const {sim,actor,target,state,roller,roundStats}=ctx
        const seq=script(ctx,i=>{
            const recipient=i===1 ? actor:target
            if (mode==="damage") sim.applyDamage(state,actor,recipient,{id:"test",name:"test"},2,roundStats,{roller})
            if (mode==="condition") sim.applyCondition(state,actor,recipient,{id:"test",name:"test",conditionPayload:{id:"prone",supported:true}})
            if (mode==="action" && i===2) assert.ok(sim.resolveTurnAction(state,actor,actor.actions.find(a=>a.srd?.key==="magic-missile"),roller,roundStats))
            return true
        })
        seq.run()
        assert.equal(seq.turns(),2,mode)
        seq.released()
    }
})

test("AI uses self buffs between turns, moves and attacks only when ready",()=>{
    const ctx=clock(2,["mirror-image","false-life"])
    const {actor,target,sim}=ctx
    target.position={x:15,y:1}
    actor.actions.push(new CombatActionModel({type:"attack",name:"test hit",id:"att",tags:["weaponAttack","str","melee"],
        damageType:"slashing",range:5,damageFormula:"7",attackBonus:50}))
    const turns=[]
    const seq=script(ctx,(_,play)=>{
        const result=play()
        turns.push({position:actor.position.x,hp:target.currentHP})
        return result
    })
    seq.run()
    assert.equal(turns.length,3)
    assert.ok(effect(actor,"mirror-image"))
    assert.ok(actor.tempHP>0)
    assert.ok(turns[0].position>1)
    assert.deepEqual(turns.map(t=>t.hp),[120,120,113])
    assert.equal(actor.spellSlots[2].value,1)
    assert.equal(actor.spellSlots[1].value,1)
    seq.released()
})

test("a failed turn and the defeat of the last enemy both release frozen participants",()=>{
    for(const thrown of [true,false]){
        const ctx=clock()
        const seq=script(ctx,()=>{
            if (thrown) throw Error("interrupted")
            ctx.target.dead=true
            return true
        })
        if (thrown) assert.throws(seq.run,/interrupted/)
        else seq.run()
        assert.equal(seq.turns(),1)
        ctx.target.dead=false
        seq.released()
    }
})
