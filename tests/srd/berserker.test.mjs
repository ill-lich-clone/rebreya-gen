import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction, srdActionScore, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { directiveFor } from "../../scripts/srd/compulsion.mjs"
import { has } from "../../scripts/srd/core.mjs"
import { fighter, setup } from "./duel.mjs"

const rage = new CombatActionModel({ id:"rage",name:"Ярость",type:"effect",actionSlot:"bonus",tags:["rage"],
    effect:{kind:"rage",durationRounds:2,damageBonus:2,resistances:["bludgeoning","piercing","slashing"]} })
const weapon = (range,damage) => new CombatActionModel({type:"attack",name:"Атака",range,
    tags:["weaponAttack",range>5?"ranged":"melee","str"],attackBonus:10,damageType:"slashing",damageFormula:damage})
function ready({melee=true,exhaustion=0}={}) {
    const ctx=setup(["frenzy","mindless-rage"])
    ctx.roller=new DiceRoller(()=>0.6)
    ctx.actor.actions.unshift(weapon(30,"40"))
    if (melee) ctx.actor.actions.push(weapon(5,"5"))
    if (exhaustion) ctx.actor.conditions.push({id:"exhaustion",level:exhaustion})
    srdEvent(ctx,"start")
    return ctx
}
const start=ctx=>ctx.sim.resolveEffectAction(ctx.state,ctx.actor,rage,ctx.roller)
const expire=ctx=>ctx.sim.expireActiveEffects(ctx.actor,ctx.state,ctx.roller)
const exhaustion=ctx=>ctx.actor.conditions.find(c=>c.id==="exhaustion")?.level
test("Frenzy starts with Rage, grants one melee bonus from the next turn and one exhaustion level on expiry",()=>{
    const ctx=ready({exhaustion:1})
    start(ctx)
    assert.equal(srdActionScore(ctx),0)
    assert.equal(resolveSrdAction(ctx),false)
    expire(ctx)
    srdEvent(ctx,"end")
    ctx.actor.bonusSpent=false
    srdEvent(ctx,"start")
    assert.ok(srdActionScore(ctx)>0)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ctx.target.currentHP,113)
    expire(ctx)
    assert.equal(exhaustion(ctx),2)
    assert.equal(srdActionScore(ctx),0)
    expire(ctx)
    assert.equal(exhaustion(ctx),2)
})
test("Frenzy ends on unconsciousness and is skipped without a melee attack or at high exhaustion",()=>{
    for (const [options,expected] of [[{},1],[{melee:false},undefined],[{exhaustion:3},3]]) {
        const ctx=ready(options)
        start(ctx)
        ctx.actor.bonusSpent=false
        srdEvent(ctx,"start")
        assert.equal(srdActionScore(ctx)>0,expected===1)
        ctx.sim.applyDamage(ctx.state,ctx.target,ctx.actor,{name:"Урон",tags:[]},130,ctx.roundStats,{adjusted:true,roller:ctx.roller})
        assert.equal(exhaustion(ctx),expected)
        assert.ok(!ctx.actor.activeEffects.some(e=>e.kind==="rage"))
    }
})
test("Mindless Rage suppresses existing fear without deleting its duration and blocks generic charm",()=>{
    const ctx=ready()
    const {actor,sim,target,state}=ctx
    actor.conditions=[{id:"frightened",sourceCombatantId:target.id,durationRounds:4,remainingRounds:4}]
    actor.srdEffects=[{condition:"frightened",directive:"fear",actor:target}]
    const charm={id:"charm",tags:[],conditionPayload:{id:"charmed",supported:true}}
    assert.ok(directiveFor(actor))
    start(ctx)
    assert.equal(sim.applyCondition(state,target,actor,charm),false)
    assert.ok(!has(actor,"frightened"))
    assert.ok(!directiveFor(actor))
    expire(ctx)
    expire(ctx)
    assert.ok(directiveFor(actor))
    assert.equal(actor.conditions[0].remainingRounds,2)
    assert.equal(sim.applyCondition(state,target,actor,charm),true)
})
test("Generic conditions respect a conscious allied paladin's aura only in range",()=>{
    for(const [id,feature] of [["charmed","aura-of-devotion"],["frightened","aura-of-courage"]]) {
        const ally=fighter("paladin","enemy",[feature],{position:{x:4,y:1}})
        const ctx=setup([],[],[ally])
        const check=()=>ctx.sim.applyCondition(ctx.state,ctx.actor,ctx.target,{id,tags:[],conditionPayload:{id,supported:true}})
        assert.equal(check(),false)
        ally.position.x++
        assert.equal(check(),true)
        ctx.target.conditions=[]
        ally.position.x--
        ally.currentHP=0
        assert.equal(check(),true)
    }
})
test("Intimidating Presence uses Charisma, requires perception and cannot repeat a successful save",()=>{
    const ctx=setup(["intimidating-presence"])
    assert.equal(ctx.action.saveDC,15)
    ctx.actor.conditions=[{id:"blinded"}]
    assert.deepEqual(srdTargets(ctx),[])
    ctx.actor.conditions=[]
    ctx.target.conditions=[{id:"blinded"},{id:"deafened"}]
    assert.deepEqual(srdTargets(ctx),[])
    ctx.target.conditions.pop()
    ctx.roller=new DiceRoller(()=>0.95)
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!has(ctx.target,"frightened"))
    assert.deepEqual(srdTargets(ctx),[])
})
test("Intimidating Presence lasts through the next turn and can be extended without another save",()=>{
    const ctx=setup(["intimidating-presence"])
    srdEvent(ctx,"start")
    assert.ok(resolveSrdAction(ctx))
    srdEvent(ctx,"end")
    srdEvent(ctx,"start")
    assert.ok(has(ctx.target,"frightened"))
    ctx.roller=new DiceRoller(()=>0.99)
    ctx.target.position.x=10
    assert.ok(resolveSrdAction(ctx))
    srdEvent(ctx,"end")
    assert.ok(has(ctx.target,"frightened"))
    ctx.target.position.x=14
    srdEvent({...ctx,actor:ctx.target},"end")
    assert.ok(!has(ctx.target,"frightened"))
})
