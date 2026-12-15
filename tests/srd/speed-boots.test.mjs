import assert from "node:assert/strict"
import {check} from "./device-fixture.mjs"
import {activity,invalid,invalidReaction,main} from "./reaction-fixture.mjs"
import {route,wear,speed,shoes,suppress} from "./mobility-fixture.mjs"
import {attack} from "./vertical-scene.mjs"
import {attach,detach,effect} from "../../scripts/srd/core.mjs"
import {srdEvent} from "../../scripts/srd/events.mjs"

const pool="uses:gear0"
const click=c=>{
    assert.equal(c.gear?.srd?.key,speed)
    assert.equal(c.gear.actionSlot,"bonus")
    assert.ok(c.cast(c.gear))
}
const start=c=>{c.next();srdEvent(c,"start")}

check("speed boots double walking only, keep spent movement and do not compound effects or replace flight",()=>{
    const c=route([],{actor:wear([speed],{swim:30,fly:40})})
    const {actor,sim}=c
    actor.movementSpent=10
    actor.concentration={id:"held"}
    click(c)
    assert.equal(actor.movement.walk,50)
    assert.equal(actor.movement.swim,30)
    assert.equal(actor.movement.fly,40)
    assert.equal(actor.speed,50)
    assert.equal(sim.availableMovement(actor),40)
    assert.equal(actor.bonusSpent,true)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.equal(actor.concentration?.id,"held")
    assert.equal(actor.pools[pool],0)
    assert.equal(actor.resourcesUsed,1)
    assert.ok(!c.cast(c.gear))
    const bonus=attach({...c,action:{srd:{key:"longstrider"}}},actor)
    assert.equal(actor.movement.walk,70)
    assert.equal(actor.movement.fly,50)
    const slow=attach({...c,action:{srd:{key:"slow"}}},actor)
    assert.equal(actor.movement.walk,35)
    detach(c,slow)
    detach(c,bonus)
    assert.equal(actor.movement.walk,50)
    start(c)
    click(c)
    assert.equal(actor.movement.walk,25)
    assert.equal(actor.speed,40)
    assert.ok(!effect(actor,speed))
    assert.equal(actor.resourcesUsed,1)
})

check("reusing a paid click spends a bonus and the remaining time, never another charge or a fresh timer",()=>{
    const c=route([speed,shoes])
    const {actor}=c
    click(c)
    assert.equal(actor.movement.climb,50)
    assert.equal(effect(actor,speed)?.remaining,100)
    start(c)
    start(c)
    click(c)
    start(c)
    click(c)
    assert.equal(effect(actor,speed)?.remaining,98)
    assert.equal(actor.resourcesUsed,1)
    assert.equal(actor.bonusSpent,true)
    effect(actor,speed).remaining=1
    start(c)
    assert.equal(actor.movement.walk,25)
    assert.ok(!c.cast(c.gear))
    assert.ok(!actor.bonusSpent)
})

check("an opportunity attack against the moving wearer rolls with disadvantage, an ordinary swing does not",()=>{
    for (const mode of ["active","inactive","normal","no-advantage"]) {
        const c=route([speed])
        const {actor,state,target,roller,roundStats,sim}=c
        const a=attack(5)
        target.actions=[a]
        click(c)
        if(mode==="inactive"){start(c);click(c)}
        if(mode==="no-advantage") state.options.useAdvantage=false
        const observed=[]
        const roll=roller.d20Result.bind(roller)
        roller.d20Result=m=>{observed.push(!!m?.disadvantage);return roll(m)}
        if(mode==="normal") sim.resolveAttackDamage(state,target,actor,a,roller,roundStats,a)
        else {
            sim.resolveOpportunityAttacks(state,actor,actor.position,{...actor.position,x:0},roller,roundStats)
            assert.equal(target.reactionAvailable,false)
        }
        assert.deepEqual(observed,[mode==="active"],mode)
    }
})

check("AI uses speed to land its melee attack before paying Dash and keeps the bonus at short range",()=>{
    for (const [x,activate] of [[2,false],[7,false],[10,true]]) {
        const c=route([],{x,actor:wear([speed]).cloneForRun()})
        const {actor,sim,state,roller,target,roundStats}=c
        target.AC=1
        assert.ok(sim.runTurn(state,actor,roller,roundStats))
        assert.equal(actor.bonusSpent,activate,String(x))
        assert.equal(actor.pools[pool],activate?0:1)
        assert.ok(!actor.actionUses.Dash)
        assert.equal(target.currentHP,target.maxHP-5)
        if (activate) assert.equal(actor.movementSpent,40)
    }
})

check("a verified charge follows Main, field suppression, body ownership, and isolated run copies",()=>{
    const original=wear([speed],{change:(d,[g])=>main(g)})
    const c=route([],{actor:original.cloneForRun()})
    const field=suppress(c)
    assert.ok(!c.cast(c.gear))
    assert.equal(c.actor.pools[pool],1)
    detach(c,field)
    click(c)
    const other=suppress(c)
    assert.equal(c.actor.movement.walk,25)
    detach(c,other)
    assert.equal(c.actor.movement.walk,50)
    const spare=original.cloneForRun()
    assert.equal(spare.movement.walk,25)
    assert.equal(spare.pools[pool],1)
    for(const off of [...invalid,...invalidReaction,(i,s)=>s.attuned=false,(i,s)=>s.uses.spent=1,
        (i,s,a)=>a.duration.value=15,(i,s,a)=>a.consumption.targets[0].value="0"]) {
        const a=wear([speed],{change:(d,[g])=>off(g,g.system,activity(g))})
        assert.ok(!a.actions.some(a=>a.srd?.key===speed),off.toString())
    }
})
