import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel } from "../../scripts/combat-simulator.mjs"
import { applyCondition } from "../../scripts/srd/core.mjs"
import { srdEvent } from "../../scripts/srd/effects.mjs"
import { setup } from "./duel.mjs"
import { checkMode } from "../../scripts/srd/checks.mjs"

const attack=(tags=["melee","str"])=>new CombatActionModel({type:"attack",range:5,
    attackBonus:3,tags:["weaponAttack",...tags],damageFormula:"6",damageType:"slashing"})
function fixture(keys=["rage","frenzy"]) {
    const ctx=setup(keys)
    const {actor,state,sim,roller}=ctx
    actor.actions.push(attack())
    state.srdTurn=1
    const rage=new CombatActionModel({type:"effect",actionSlot:"bonus",tags:["rage"],srd:keys.includes("rage")?{key:"rage"}:null,
        effect:{kind:"rage",durationRounds:10,damageBonus:3,resistances:["slashing"]}})
    return {...ctx,rage,start:()=>sim.resolveEffectAction(state,actor,rage,roller),
        end:()=>{srdEvent(ctx,"end");state.srdTurn++},
        active:()=>actor.activeEffects.some(e=>e.kind==="rage")}
}
test("a missed hostile attack maintains SRD rage once, an idle turn ends frenzy only once",()=>{
    const ctx=fixture()
    const {actor,target,sim,state,roundStats,roller}=ctx
    ctx.start()
    target.AC=40
    assert.equal(sim.resolveAttackDamage(state,actor,target,actor.actions[0],roller,roundStats),false)
    ctx.end()
    assert.ok(ctx.active())
    ctx.end()
    assert.ok(!ctx.active())
    ctx.end()
    assert.equal(actor.conditions.find(c=>c.id==="exhaustion")?.level,1)
})
test("a hostile attack before entering rage counts, taking positive damage counts even between turns",()=>{
    const ctx=fixture()
    const {actor,target,sim,state,roundStats,roller}=ctx
    sim.resolveAttackDamage(state,actor,target,attack(),roller,roundStats)
    ctx.start()
    ctx.end()
    assert.ok(ctx.active())
    actor.tempHP=10
    const deal=n=>sim.applyDamage(state,target,actor,attack(),n,roundStats,{adjusted:true,roller})
    deal(3)
    ctx.end()
    assert.ok(ctx.active())
    deal(0)
    ctx.end()
    assert.ok(!ctx.active())
})
test("an automatic damage spell, a friendly attack or a miss cancelled before a roll do not sustain rage",()=>{
    for(const mode of ["spell","friend","cancel"]) {
        const ctx=fixture()
        const {actor,target,sim,state,roundStats,roller}=ctx
        ctx.start()
        if (mode==="spell") sim.applyDamage(state,actor,target,{name:"area",tags:["spell"]},4,roundStats,{adjusted:true,roller})
        else {
            if (mode==="friend") target.team=actor.team
            if (mode==="cancel") target.dead=true
            sim.resolveAttackDamage(state,actor,target,attack(),roller,roundStats)
        }
        ctx.end()
        assert.ok(!ctx.active(),mode)
    }
})
test("SRD rage ends concentration and prevents casting and spell reactions until it ends",()=>{
    const ctx=fixture(["rage","shield","fire-bolt"])
    const {actor,state,sim}=ctx
    const spells=actor.actions.filter(a=>a.tags.includes("spell"))
    assert.equal(spells.length,2)
    actor.concentration={id:"first"}
    ctx.start()
    assert.ok(!actor.concentration)
    assert.ok(spells.every(a=>!sim.isActionAvailable(a,state.options,actor)))
    ctx.end()
    assert.ok(spells.every(a=>sim.isActionAvailable(a,state.options,actor)))
})
test("unconsciousness ends persistent rage immediately and releases the casting restriction",()=>{
    const ctx=fixture(["rage","persistent-rage","fire-bolt"])
    const {actor,target,sim,state}=ctx
    ctx.start()
    assert.ok(applyCondition({...ctx,actor:target},actor,"unconscious",attack()))
    assert.ok(!ctx.active())
    assert.ok(sim.isActionAvailable(actor.actions.find(a=>a.srd?.key==="fire-bolt"),state.options,actor))
})
test("SRD rage improves Strength saves only while active and subject to the advantage option",()=>{
    const ctx=fixture()
    const mode=(ability="str")=>{
        const mode={}
        srdEvent(ctx,"saveMode",{mode,ability})
        return Boolean(mode.advantage)
    }
    assert.ok(!mode())
    ctx.start()
    assert.ok(mode() && !mode("con"))
    ctx.state.options.useAdvantage=false
    assert.ok(!mode())
})
test("a heavy armor wearer gets no SRD rage bonuses, while the spell restriction still applies",()=>{
    const heavy={id:"plate",name:"plate",type:"equipment",system:{equipped:true,type:{value:"heavy",baseItem:"plate"}}}
    const ctx=fixture(["rage","fire-bolt",heavy])
    const {actor,sim,state}=ctx
    ctx.start()
    assert.ok(ctx.active())
    const mode={}
    srdEvent(ctx,"saveMode",{mode,ability:"str"})
    assert.ok(!mode.advantage && !checkMode(ctx,actor,"str").advantage)
    assert.equal(sim.finalizeRolledTypedDamage(state,actor,[{amount:8,type:"slashing"}]).total,8)
    assert.deepEqual(sim.collectActiveDamageParts(actor,attack(),attack(),ctx.target),[])
    assert.ok(!sim.isActionAvailable(actor.actions.find(a=>a.srd?.key==="fire-bolt"),state.options,actor))
})
test("2014 Relentless Rage uses active saving throw bonuses and never saves against massive damage",()=>{
    const ctx=fixture(["rage","relentless-rage"])
    const {actor,sim,state,roller}=ctx
    actor.passiveEffects.push({kind:"relentless-rage",barbarianLevel:11,dc:10})
    ctx.start()
    actor.activeEffects.push({kind:"bless",saveBonusFormula:"3"})
    actor.currentHP=0
    assert.ok(!sim.tryRelentlessRage(state,actor,actor.maxHP+10,10,roller))
    assert.ok(sim.tryRelentlessRage(state,actor,10,10,roller))
    assert.equal(actor.currentHP,1)
    assert.equal(actor.relentlessRageDC,15)
})
test("custom rage retains duration and the original barbarian level recovery rule",()=>{
    const ctx=fixture([])
    const {actor,sim,state,roller}=ctx
    actor.passiveEffects.push({kind:"relentless-rage",barbarianLevel:11,dc:10,restoreFormula:"22"})
    ctx.start()
    ctx.end()
    assert.ok(ctx.active())
    actor.currentHP=0
    roller.die=()=>18
    assert.ok(sim.tryRelentlessRage(state,actor,10,10,roller))
    assert.equal(actor.currentHP,22)
})
test("2014 reckless attacks only give the barbarian advantage during their own turn",()=>{
    const ctx=fixture(["reckless-attack","rage"])
    const {actor,sim,state,target,roller,roundStats}=ctx
    actor.passiveEffects.push({kind:"reckless-attack"})
    const results=[]
    const roll=roller.d20Result.bind(roller)
    roller.d20Result=mode=>{results.push(!!mode.advantage && !mode.disadvantage);return roll(mode)}
    const strike=()=>sim.resolveAttackDamage(state,actor,target,attack(),roller,roundStats)
    state.turn={actor:target}
    strike()
    state.turn={actor}
    strike()
    strike()
    state.turn={actor:target}
    strike()
    sim.resolveAttackDamage(state,target,actor,attack(),roller,roundStats)
    assert.deepEqual(results,[false,true,true,false,true])
})
test("an earlier ranged attack prevents turning on Reckless Attack on the second attack",()=>{
    const {actor,sim,state,target,roller,roundStats}=fixture(["reckless-attack","rage"])
    actor.passiveEffects.push({kind:"reckless-attack"})
    state.turn={actor}
    sim.resolveAttackDamage(state,actor,target,attack(["ranged","dex"]),roller,roundStats)
    sim.resolveAttackDamage(state,actor,target,attack(),roller,roundStats)
    assert.ok(!actor.activeEffects.some(e=>e.kind==="reckless-attack"))
})
