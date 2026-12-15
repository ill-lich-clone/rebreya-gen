import test from "node:test"
import assert from "node:assert/strict"
import { fighter,setup,item } from "./duel.mjs"
import { CombatActionModel,SimulationState } from "../../scripts/combat-simulator.mjs"
import { resolveSrdAction,srdEvent,srdTargets } from "../../scripts/srd/effects.mjs"
import { effect,has,attach,applyCondition,detach,push } from "../../scripts/srd/core.mjs"
import { captureScene } from "../../scripts/scene/scene.mjs"
import { startEncounter,travelStep } from "../../scripts/combat/scene-combat.mjs"

const strike=(attacks=1)=>new CombatActionModel({id:"punch",name:"punch",type:"attack",range:5,
    attackCount:attacks,attackBonus:14,damageFormula:"1d6",damageType:"bludgeoning",
    tags:["melee","weaponAttack","mwak","unarmed",...(attacks>1?["extraAttack"]:[])]})

function grab({count=1,slow=false,miss=false,walls=[]}={}) {
    const ctx=setup(["grappler","extra-attack"])
    const {state,sim,actor,target,roller}=ctx
    actor.srd.grappleBonus=miss?-30:30
    actor.srdSlowed=slow
    actor.speed=30
    actor.actions.push(strike(count))
    target.AC=9
    target.start=true
    actor.position={x:4,y:4}
    target.position={x:4,y:5}
    startEncounter(sim,state,captureScene({width:2400,height:1800,grid:{type:1,size:100,distance:5,units:"ft"},walls}))
    let attacked=0
    const attack=sim.resolveAttackDamage.bind(sim)
    sim.resolveAttackDamage=(...args)=>{attacked++;return attack(...args)}
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction(ctx))
    assert.equal(has(target,"grappled"),!miss)
    return {...ctx,attacked:()=>attacked}
}

test("grappling replaces only one attack, success or failure. Slow and an attempted pin do not grant extra attacks",()=>{
    for(const [miss,slow] of [[false,false],[true,false],[false,true]]){
        const ctx=grab({count:3,miss,slow})
        const {actor,target,attacked}=ctx
        assert.equal(attacked(),slow?0:2)
        assert.equal(actor.actionSlotsRemaining,0)
        if (miss) continue
        actor.actionSlotsRemaining=1
        assert.ok(resolveSrdAction(ctx))
        assert.ok(has(target,"restrained") && has(actor,"restrained"))
        assert.equal(attacked(),slow?0:2)
        assert.equal(actor.actionSlotsRemaining,0)
    }
})

test("a pinned combatant spends its action to escape. Success releases both creatures and failure preserves both",()=>{
    for (const wins of [true,false]) {
        const ctx=grab()
        const {actor,target,sim,state,roller,roundStats}=ctx
        actor.actionSlotsRemaining=1
        assert.ok(resolveSrdAction(ctx))
        assert.ok(has(actor,"restrained"))
        actor.srd.grappleBonus=wins?-30:30
        sim.runTurn(state,target,roller,roundStats)
        assert.equal(target.actionUses.Escape,1)
        assert.equal(has(target,"grappled"),!wins)
        assert.equal(has(actor,"restrained"),!wins)
        assert.equal(has(target,"restrained"),!wins)
        assert.equal(target.actionSlotsRemaining,0)
    }
})

test("a healthy attacker still able to strike its captor prefers attacking to an unnecessary escape",()=>{
    const {sim,state,actor,target,roller,roundStats}=grab()
    target.actions=[strike()]
    sim.runTurn(state,target,roller,roundStats)
    assert.ok(has(target,"grappled"))
    assert.ok(!target.actionUses.Escape)
    assert.ok(actor.damageTaken>0)
})

test("Freedom of Movement releases a nonmagical grapple for five feet and preserves the attack",()=>{
    const ctx=grab()
    const {sim,state,target,actor,roller,roundStats}=ctx
    const spell=new CombatActionModel({id:"freedom",type:"srd",srd:{key:"freedom-of-movement"},tags:["spell"]})
    attach({...ctx,actor:target,action:spell},target)
    target.actions=[strike()]
    sim.runTurn(state,target,roller,roundStats)
    assert.ok(!has(target,"grappled"))
    assert.ok(!actor.srdHold)
    assert.equal(target.movementSpent,5)
    assert.ok(actor.damageTaken>0)
})

test("dragging moves the two footprints together at half speed unless the other creature is two sizes smaller",()=>{
    for (const smaller of [false,true]){
        const {sim,state,target,actor,roller,roundStats}=grab()
        actor.srd.sizeRank=3
        target.srd={...target.srd,sizeRank:smaller?1:2}
        target.movementSpent=3
        sim.moveInDirection(state,actor,roller,roundStats,[1,0])
        assert.equal(actor.position.x,smaller?10:7)
        assert.equal(target.position.x,actor.position.x)
        assert.equal(target.position.y,5)
        assert.equal(target.movementSpent,3)
        assert.ok(has(target,"grappled"))
    }
})

test("the dragged body cannot pass a closed door and never opens one. A forced separation ends the hold",()=>{
    const ctx=grab({walls:[{id:"door",door:1,ds:0,c:[500,500,500,700],move:20,sight:20}]})
    const {actor,target,sim,state,roller,roundStats}=ctx
    travelStep(sim,state,actor,{x:5,y:4,cost:5},roller,roundStats,()=>30)
    assert.equal(state.world.doors.get("door"),false)
    assert.ok(target.position.x<5)
    assert.ok(sim.distance(state,actor,target)<=5)
    push({...ctx,event:srdEvent},target,15)
    assert.ok(!has(target,"grappled"))
    assert.ok(!actor.srdHold)
})

test("a linked familiar replaces a single strike, consumes one reaction, and cannot take an ordinary attack on its own",()=>{
    const bond=item("pact-of-the-chain")
    bond.uuid="Actor.mage.Item.bond"
    const familiar=fighter("pet","party")
    familiar.srd={...familiar.srd,summonOrigin:bond.uuid}
    familiar.actions=[strike(2)]
    const ctx=setup([bond,"extra-attack"],[],[familiar])
    ctx.action=ctx.actor.actions.find(a=>a.srd?.key==="pact-of-the-chain")
    const {sim,state,actor,target,roller,roundStats}=ctx
    actor.actions.push(strike(3))
    assert.equal(sim.chooseAction(state,familiar),null)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.damageTaken,6)
    assert.equal(familiar.damageDealt,2)
    assert.equal(actor.damageDealt,4)
    assert.equal(familiar.reactionAvailable,false)
    assert.equal(actor.actionSlotsRemaining,0)
    assert.equal(srdTargets(ctx).length,0)
    const independent=fighter("other","party")
    independent.actions=[strike()]
    const other=new SimulationState({combatants:[independent,target],options:state.options})
    assert.ok(sim.chooseAction(other,independent))
})

test("losing consciousness or being moved out of reach releases both sides immediately",()=>{
    for (const drop of [true,false]){
        const ctx=grab()
        ctx.actor.actionSlotsRemaining=1
        assert.ok(resolveSrdAction(ctx))
        if (drop) ctx.sim.applyDamage(ctx.state,ctx.target,ctx.actor,strike(),140,ctx.roundStats,{roller:ctx.roller})
        else {
            ctx.actor.position.x=11
            ctx.sim.moved(ctx.state,ctx.actor,ctx.roller,ctx.roundStats,0)
        }
        assert.ok(!has(ctx.target,"grappled") && !has(ctx.target,"restrained") && !has(ctx.actor,"restrained"))
    }
})

test("the captor immediately releases a pinned enemy when a third creature stuns it",()=>{
    const ctx=grab()
    const {actor,target}=ctx
    actor.actionSlotsRemaining=1
    assert.ok(resolveSrdAction(ctx))
    const other=fighter("other","enemy")
    applyCondition({...ctx,actor:other,action:{id:"stun",tags:[]}},actor,"stunned")
    assert.ok(!actor.srdHold && !actor.srdPin)
    assert.ok(!has(target,"grappled") && !has(actor,"restrained") && !has(target,"restrained"))
})

test("a solo grappler exploits advantage instead of pinning itself, allies can justify a pin",()=>{
    const {actor,target,state,sim}=grab()
    actor.actionSlotsRemaining=1
    const solo=sim.chooseAction(state,actor)
    assert.equal(solo?.type,"attack")
    const ally=fighter("ally","party",[],{position:{x:5,y:4}})
    ally.actions=[strike()]
    ally.engaged=true
    state.combatants.push(ally)
    assert.equal(sim.chooseAction(state,actor)?.srd?.key,"grappler")
    ally.currentHP=0
    assert.equal(sim.chooseAction(state,actor)?.type,"attack")
})

test("remaining attacks can retarget and cannot turn into an unrelated multiattack",()=>{
    for (const allowed of [false,true]) {
        const ctx=grab()
        const {sim,state,actor,target,attacked}=ctx
        actor.actions=[strike(3)]
        if (!allowed) actor.actions[0].tags=["melee","weaponAttack","multiattack"]
        const next=fighter("another","enemy",[],{position:{x:3,y:4}})
        next.engaged=true
        state.combatants.push(next)
        target.currentHP=1
        sim.finishAttackAction(ctx,target)
        assert.equal(attacked(),allowed?2:0)
        assert.equal(next.damageTaken,allowed?2:0)
    }
})

test("a blocked dragging step cannot provoke an attack before both footprints fit",()=>{
    const {actor,target,sim,state,roller,roundStats}=grab()
    target.size={width:2,height:2}
    target.position={x:2,y:4}
    const block=fighter("block","party",[],{position:{x:4,y:5}})
    const threat=fighter("threat","enemy",[],{position:{x:3,y:3}})
    threat.actions=[strike()]
    threat.engaged=true
    state.combatants.push(block,threat)
    const prior=actor.currentHP
    let calls=0
    const resolve=sim.resolveOpportunityAttacks.bind(sim)
    sim.resolveOpportunityAttacks=(...args)=>{calls++;return resolve(...args)}
    assert.equal(travelStep(sim,state,actor,{x:5,y:4,cost:5},roller,roundStats,()=>15),false)
    assert.equal(calls,0)
    assert.equal(actor.currentHP,prior)
    assert.ok(threat.reactionAvailable)
    assert.equal(actor.position.x,4)
    assert.equal(target.position.x,2)
})
test("a paid Extra Attack spends an activation once for remaining strikes and never borrows a second action",()=>{
    for (const resource of ["pool","uses","empty"]){
        const ctx=grab()
        const {actor,sim,target,attacked}=ctx
        actor.actionSlotsRemaining=1
        const action=strike(3)
        if(resource==="uses") action.uses=action.usesRemaining=1
        else action.costs=[{key:"charge",cost:1,remaining:resource==="empty"?0:1,label:"charge"}]
        actor.actions=[action]
        sim.finishAttackAction(ctx,target)
        assert.equal(attacked(),resource==="empty"?0:2)
        if(resource==="uses") assert.equal(action.usesRemaining,0)
        if(resource==="pool") assert.equal(actor.pools.charge,0)
        assert.equal(actor.actionSlotsRemaining,1)
    }
})
