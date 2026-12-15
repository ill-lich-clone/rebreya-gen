import test from "node:test"
import assert from "node:assert/strict"
import { CombatActionModel, DiceRoller } from "../../scripts/combat-simulator.mjs"
import { createSceneRuntime, captureScene } from "../../scripts/scene/scene.mjs"
import { attachWorld } from "../../scripts/combat/scene-combat.mjs"
import { resolveSrdAction, srdActionScore, srdEvent, srdTargets } from "../../scripts/srd/effects.mjs"
import { fighter, setup } from "./duel.mjs"
import { applyCondition, attach, inside } from "../../scripts/srd/core.mjs"

function slowedDuel(keys=[]) {
    const ctx=setup(["slow"],keys)
    const {target}=ctx
    target.speed=30
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.speed,15)
    assert.equal(target.AC,11)
    assert.equal(target.reactionAvailable,false)
    assert.equal(srdEvent({...ctx,actor:target},"save",{ability:"dex"}),-2)
    return ctx
}

test("Slow prevents Action Surge and extra attacks, a later save restores AC, speed and reactions",()=>{
    const {sim,state,target,actor,roundStats}=slowedDuel(["action-surge"])
    target.actionSlotsPerTurn=2
    const hit={name:"Triple",type:"attack",range:5,tags:["melee","weaponAttack"],attackBonus:20,damageFormula:"4"}
    target.actions=[new CombatActionModel({...hit,attacks:[hit,hit,hit]})]
    const charges=structuredClone(target.pools)
    sim.runTurn(state,target,new DiceRoller(()=>.7),roundStats)
    assert.equal(target.actionUses.Triple,1)
    assert.equal(actor.currentHP,116)
    assert.deepEqual(target.pools,charges)
    assert.equal(target.speed,30)
    assert.equal(target.AC,13)
    assert.equal(target.reactionAvailable,true)
})

function trapped(key) {
    const ctx=setup([key],["magic-missile"])
    ctx.target.position.x=6
    assert.ok(resolveSrdAction(ctx),key)
    if (key==="web" || key==="black-tentacles") srdEvent({...ctx,actor:ctx.target},"start")
    return ctx
}

for (const key of ["entangle","black-tentacles","web"]) {
    test(key+" escape costs an action and uses a check rather than a free end save",()=>{
        const ctx=trapped(key)
        const {actor,target,state,sim,roundStats}=ctx
        const caught=()=>target.conditions.some(c=>c.id==="restrained")
        assert.ok(caught())
        srdEvent({...ctx,actor:target,roller:new DiceRoller(()=>.99)},"end")
        assert.ok(caught(),"no free end save")
        target.saveBonuses.str=target.saveBonuses.dex=30
        target.abilityMods.str=0
        target.abilityMods.dex=7
        state.round++
        sim.runTurn(state,target,new DiceRoller(()=>.5),roundStats)
        assert.equal(target.actionUses.Escape,1)
        assert.equal(actor.currentHP,120)
        assert.equal(caught(),key!=="black-tentacles")
        if (key!=="black-tentacles") {
            state.round++
            sim.runTurn(state,target,new DiceRoller(()=>.99),roundStats)
            assert.equal(target.actionUses.Escape,2)
            assert.equal(actor.currentHP,120)
            assert.ok(!caught())
        }
        assert.ok(state.srdZones.some(e=>e.zone.kind==="difficultTerrain"))
    })
}

test("Entangle leaves a grounded area even when everyone saves",()=>{
    const ctx=setup(["entangle"])
    ctx.target.position.x=5
    assert.ok(resolveSrdAction({...ctx,roller:new DiceRoller(()=>.99)}))
    assert.ok(!ctx.target.conditions.some(c=>c.id==="restrained"))
    assert.equal(ctx.state.srdZones?.length,1)
    assert.equal(ctx.state.srdZones[0].zone.grounded,true)
    assert.equal(ctx.state.srdZones[0].zone.shape,"square")
    ctx.sim.endConcentration(ctx.state,ctx.actor)
    assert.equal(ctx.state.srdZones.length,0)
})

test("Web releases a creature moved outside and does not snare on someone else's turn",()=>{
    const ctx=trapped("web")
    const {target,state}=ctx
    assert.ok(target.conditions.some(c=>c.id==="restrained"))
    state.turn={actor:ctx.actor}
    target.position.x=20
    srdEvent({...ctx,actor:target},"move")
    assert.ok(!target.conditions.some(c=>c.id==="restrained"))
    state.srdTurn++
    target.position.x=6
    srdEvent({...ctx,actor:target},"move")
    assert.ok(!target.conditions.some(c=>c.id==="restrained"))
    state.turn={actor:target}
    srdEvent({...ctx,actor:target},"start")
    assert.ok(target.conditions.some(c=>c.id==="restrained"))
})

test("Irresistible Dance respects charm immunity, no initial save, then spends an action on a Wisdom save",()=>{
    const ctx=setup(["irresistible-dance"],["magic-missile"])
    const {actor,target,sim,state,roundStats}=ctx
    target.conditionImmunities=["charmed"]
    assert.deepEqual(srdTargets(ctx),[])
    target.conditionImmunities=[]
    const high=new DiceRoller(()=>.99)
    assert.ok(resolveSrdAction({...ctx,roller:high}))
    assert.equal(target.speed,0)
    srdEvent({...ctx,actor:target,roller:high},"end")
    assert.equal(target.speed,0)
    sim.runTurn(state,target,high,roundStats)
    assert.equal(actor.currentHP,120)
    assert.equal(target.actionUses.Escape,1)
    assert.equal(target.speed,30)
})

test("Maze isolates without ending existing concentration, costs an action to escape and ignores creature translation",()=>{
    for(const type of ["minotaur","goristro","human"]) {
        const ctx=setup(["maze"],["magic-missile"])
        const {actor,target,sim,state,roundStats}=ctx
        target.srd.identifier=type
        target.concentration={id:"undisturbed"}
        assert.ok(resolveSrdAction(ctx))
        assert.equal(target.concentration?.id,"undisturbed")
        assert.ok(!target.conditions.some(c=>c.id==="incapacitated"))
        sim.runTurn(state,target,new DiceRoller(()=>.1),roundStats)
        assert.equal(target.actionUses.Escape,1)
        assert.equal(actor.currentHP,120)
        assert.equal(sim.canTarget(state,actor,target,ctx.action),type!=="human")
        if(type==="human"){
            state.round++
            sim.runTurn(state,target,new DiceRoller(()=>.99),roundStats)
            assert.equal(target.actionUses.Escape,2)
            assert.equal(actor.currentHP,120)
            assert.ok(sim.canTarget(state,actor,target,ctx.action))
        }
    }
})

test("Slow limits spell attacks to one even on a miss and disallows another bonus or main action",()=>{
    for(const roll of [.01,.45]) {
        const ctx=slowedDuel(["scorching-ray","healing-word"])
        const {sim,state,actor,target,roundStats}=ctx
        const ray=target.actions.find(a=>a.srd?.key==="scorching-ray")
        const heal=target.actions.find(a=>a.srd?.key==="healing-word")
        const roller=new DiceRoller(()=>roll)
        target.turnSpellCast={}
        state.turn={actor:target}
        const resolve=sim.resolveAttackDamage.bind(sim)
        let attempts=0
        sim.resolveAttackDamage=(...args)=>{attempts++;return resolve(...args)}
        assert.equal(sim.resolveTurnAction(state,target,ray,roller,roundStats),true)
        assert.equal(attempts,1)
        if(roll===.01) assert.equal(actor.currentHP,120)
        assert.equal(sim.isActionAvailable(heal,state.options,target),false)
        assert.equal(sim.isActionAvailable(ray,state.options,target),false)
    }
})

test("Slow allows a bonus spell or a cantrip as an action but not both",()=>{
    const ctx=slowedDuel(["healing-word","fire-bolt"])
    const {sim,state,target,roundStats,roller}=ctx
    target.turnSpellCast={}
    state.turn={actor:target}
    target.currentHP=10
    const heal=target.actions.find(a=>a.srd?.key==="healing-word")
    const bolt=target.actions.find(a=>a.srd?.key==="fire-bolt")
    assert.ok(sim.resolveTurnAction(state,target,heal,roller,roundStats))
    assert.equal(sim.isActionAvailable(bolt,state.options,target),false)
    assert.equal(target.actionSlotsRemaining,0)
})

test("Slow delays one-action spells at exactly 11, pays once and spends the following action even if Slow ended",()=>{
    for(const delay of [false,true]) {
        const {sim,state,target,actor,roundStats}=slowedDuel(["magic-missile"])
        target.spellSlots={1:{value:1,max:1}}
        sim.runTurn(state,target,new DiceRoller(()=>delay ? .5 : .49),roundStats)
        assert.equal(target.spellSlots[1].value,0)
        assert.equal(target.resourcesUsed,1)
        assert.equal(actor.currentHP===120,delay)
        if(!delay) continue
        sim.endConcentration(state,actor,{reason:"test"})
        state.round++
        sim.runTurn(state,target,new DiceRoller(()=>.9),roundStats)
        assert.ok(actor.currentHP<120)
        assert.equal(target.resourcesUsed,1)
        assert.equal(Object.values(target.actionUses).reduce((a,b)=>a+b,0),1)
        assert.equal(target.actionSlotsRemaining,0)
    }
})

test("a delayed spell is wasted if its next turn is lost, and does not trigger a turn later",()=>{
    const {sim,state,target,actor,roundStats}=slowedDuel(["magic-missile"])
    target.spellSlots={1:{value:1,max:1}}
    for(const round of [1,2,3]) {
        state.round=round
        target.conditions=round===2?[{id:"stunned"}]:[]
        sim.runTurn(state,target,new DiceRoller(()=>.5),roundStats)
        assert.equal(actor.currentHP,120)
    }
    assert.equal(target.resourcesUsed,1)
})

test("Slow delays the ordinary effect engine's Bless as well and does not charge again on completion",()=>{
    const {sim,state,target,roundStats}=slowedDuel()
    target.actions=[new CombatActionModel({type:"effect",id:"b",name:"Bless",actionSlot:"action",range:30,
        targetMode:"allies",targetCount:3,spellLevel:1,consumesSpellSlot:true,tags:["spell","effect","bless"],
        effect:{kind:"bless",durationRounds:10,concentration:true,attackBonusFormula:"1d4",saveBonusFormula:"1d4"}})]
    target.spellSlots={1:{value:1,max:1}}
    const roller=new DiceRoller(()=>.55)
    sim.runTurn(state,target,roller,roundStats)
    assert.equal(target.resourcesUsed,1)
    assert.ok(!target.concentration)
    state.round++
    sim.runTurn(state,target,roller,roundStats)
    assert.ok(target.concentration)
    assert.equal(target.actionUses.Bless,1)
    assert.equal(target.resourcesUsed,1)
})

test("Halt consumes the target's next turn and does not incapacitate or break its concentration",()=>{
    const ctx=setup(["command"],["magic-missile"])
    const {sim,state,actor,target,roller,roundStats}=ctx
    target.concentration={id:"keep"}
    assert.ok(resolveSrdAction(ctx))
    assert.equal(target.concentration?.id,"keep")
    assert.ok(!target.conditions.some(c=>c.id==="incapacitated"))
    srdEvent(ctx,"start")
    assert.ok(target.srdEffects.some(e=>e.key==="command"))
    const hp=actor.currentHP
    sim.runTurn(state,target,roller,roundStats)
    assert.equal(actor.currentHP,hp)
    assert.ok(!target.srdEffects.some(e=>e.key==="command"))
    assert.ok(target.reactionAvailable)
    sim.runTurn(state,target,roller,roundStats)
    assert.ok(actor.currentHP<hp)
})

function fearCorridor(key,ds=0,width=2200) {
    const ctx=setup(key.startsWith("channel-divinity-") ? [key,"channel-divinity"] : [key],["magic-missile"])
    const {state,target}=ctx
    target.speed=30
    state.world=createSceneRuntime(captureScene({id:"corridor",width,height:300,
        grid:{type:1,size:100,distance:5,units:"ft"},environment:{globalLight:{enabled:true,bright:true}},
        walls:[{id:"gate",door:1,ds,move:1,sight:1,sound:1,light:1,c:[400,0,400,300]}]}))
    for(const c of state.combatants) {
        c.engaged=true
        attachWorld(state,c)
    }
    state.world.setTokens(state.combatants)
    return ctx
}

test("Maze removes sight, noise and occupancy and returns beside an occupied original space",()=>{
    const ctx=fearCorridor("maze")
    const {state,actor,target,sim}=ctx
    const start={...target.position}
    assert.ok(state.world.canSee(target,actor))
    assert.ok(resolveSrdAction(ctx))
    assert.equal(state.world.canSee(target,actor),false)
    assert.equal(state.world.canSee(actor,target),false)
    assert.equal(state.world.canHear(target,actor,60),false)
    assert.equal(state.world.canPlace(actor,start,state.combatants),true)
    actor.position=start
    sim.endConcentration(state,actor)
    assert.ok(!target.srdIsolated)
    assert.ok(state.world.canSee(actor,target))
    assert.equal(sim.distance(state,actor,target),5)
})

test("Revivify preserves the body as a target but puts the living creature in a free space",()=>{
    const ctx=fearCorridor("revivify",1)
    const {state,actor,target}=ctx
    target.position.x=8
    const ally=fighter("ally","party",[],{position:{...actor.position},currentHP:0,dead:true,lifeState:"dead"})
    ally.deathRound=1
    state.combatants.push(ally)
    attachWorld(state,ally)
    state.world.setTokens(state.combatants)
    assert.ok(resolveSrdAction(ctx))
    assert.equal(ally.currentHP,1)
    assert.equal(ally.dead,false)
    assert.equal(ctx.sim.distance(state,actor,ally),5)
    assert.ok(state.world.canPlace(ally,ally.position,state.combatants))
})

test("a freed target actually leaves Black Tentacles using normal movement and terrain costs",()=>{
    const ctx=fearCorridor("black-tentacles",1)
    const {state,actor,target,sim}=ctx
    target.position.x=8
    assert.ok(resolveSrdAction(ctx))
    const field=state.srdZones[0]
    assert.ok(inside(state,field,target))
    const roller=new DiceRoller(()=>.99)
    const low=new DiceRoller(()=>.01)
    srdEvent({...ctx,actor:target,roller:low},"start")
    assert.ok(target.conditions.some(c=>c.id==="restrained"))
    sim.runTurn(state,target,roller,ctx.roundStats)
    assert.equal(target.actionUses.Escape,1)
    assert.ok(!inside(state,field,target))
    assert.ok(target.movementSpent>10 && target.movementSpent<=30)
    assert.equal(actor.currentHP,120)
    assert.ok(!target.conditions.some(c=>c.id==="restrained"))
})

test("Fear runs through an ordinary door with one Dash, never through a locked door, and saves only out of sight",()=>{
    for(const ds of [0,2]) {
        const ctx=fearCorridor("fear",ds)
        const {sim,state,actor,target,roundStats}=ctx
        assert.ok(resolveSrdAction(ctx))
        assert.ok(target.conditions.some(c=>c.id==="frightened"))
        assert.equal(target.reactionAvailable,true)
        sim.runTurn(state,target,new DiceRoller(()=>.99),roundStats)
        assert.equal(target.actionUses.Dash,1)
        assert.equal(actor.currentHP,actor.maxHP)
        assert.equal(target.position.x,ds===2?3:14)
        assert.equal(state.world.doors.get("gate"),ds===0)
        assert.ok(target.movementSpent<=60)
        assert.ok(target.conditions.some(c=>c.id==="frightened"))
        sim.endConcentration(state,actor,{reason:"test"})
        assert.ok(!target.conditions.some(c=>c.id==="frightened"))
    }
})

test("a hit restraining a fleeing creature interrupts the pending step before it opens a door",()=>{
    const ctx=fearCorridor("fear")
    const {actor,target,state,sim,roundStats}=ctx
    actor.actions.push(new CombatActionModel({id:"hold",type:"attack",name:"Hold",range:5,tags:["melee"],
        attackBonus:20,damageFormula:"1",conditionPayload:{id:"restrained",durationRounds:2}}))
    assert.ok(resolveSrdAction(ctx))
    sim.runTurn(state,target,new DiceRoller(()=>.6),roundStats)
    assert.equal(target.position.x,2)
    assert.equal(target.movementSpent,0)
    assert.equal(state.world.doors.get("gate"),false)
    assert.equal(target.currentHP,target.maxHP-1)
    assert.equal(target.actionUses.Dash,1)
})

test("Fear permits another save when its source is out of sight at turn end",()=>{
    const ctx=fearCorridor("fear")
    assert.ok(resolveSrdAction(ctx))
    ctx.target.conditions.push({id:"blinded"})
    ctx.sim.runTurn(ctx.state,ctx.target,new DiceRoller(()=>.99),ctx.roundStats)
    assert.ok(!ctx.target.conditions.some(c=>c.id==="frightened"))
})

test("turning checks what each nearby creature can see or hear, including allied undead",()=>{
    for(const key of ["channel-divinity-turn-undead","channel-divinity-turn-the-unholy"]) {
        const kin=fighter("allied","party")
        const ctx=setup([key,"channel-divinity"],[],[kin])
        kin.srd.kind="undead"
        ctx.target.srd.kind=key.endsWith("unholy")?"fiend":"undead"
        ctx.target.conditions.push({id:"deafened"},{id:"blinded"})
        assert.deepEqual(srdTargets(ctx).map(t=>t.id),[kin.id])
        assert.equal(srdActionScore(ctx),0)
        ctx.target.conditions.shift()
        assert.equal(srdTargets(ctx).length,2)
        ctx.target.conditions=[{id:"deafened"}]
        assert.equal(srdTargets(ctx).length,2)
        kin.position.x=12
        assert.deepEqual(srdTargets(ctx).map(t=>t.id),[ctx.target.id])
        assert.ok(srdActionScore(ctx)>0)
        assert.ok(resolveSrdAction(ctx))
        assert.equal(ctx.actor.resourcesUsed,1)
        assert.equal(ctx.target.reactionAvailable,false)
        assert.equal(kin.reactionAvailable,true)
    }
})

test("turning undead is not the frightened condition, prevents reactions, ends on damage and permits Dodge when cornered",()=>{
    const ctx=fearCorridor("channel-divinity-turn-undead",2,400)
    const {sim,state,actor,target,roller,roundStats}=ctx
    target.srd.kind="undead"
    target.conditionImmunities.push("frightened")
    target.position.x=3
    assert.ok(resolveSrdAction(ctx))
    assert.ok(!target.conditions.some(c=>c.id==="frightened"))
    assert.equal(target.reactionAvailable,false)
    sim.runTurn(state,target,roller,roundStats)
    assert.equal(target.actionUses.Dodge,1)
    assert.equal(target.actionUses.Dash,undefined)
    assert.equal(actor.currentHP,actor.maxHP)
    srdEvent(ctx,"afterDamage",{target,action:ctx.action,damage:1})
    assert.equal(target.reactionAvailable,true)
    assert.ok(!target.srdEffects.some(e=>e.key==="channel-divinity-turn-undead"))
})

test("a turned creature spends its action escaping a hold and only moves its ordinary speed on success",()=>{
    for(const key of ["channel-divinity-turn-undead","channel-divinity-turn-the-unholy"]) for(const win of [true,false]) {
        const ctx=fearCorridor(key,1)
        const {sim,state,target,actor,roller,roundStats}=ctx
        target.srd.kind=key.endsWith("undead") ? "undead":"fiend"
        const action=new CombatActionModel({id:"hold",tags:["feature"]})
        applyCondition({...ctx,action},target,"grappled")
        attach({...ctx,action},target,{key:"grapple",condition:"grappled",remaining:Infinity})
        target.srd.escapeBonus=win?5:1
        actor.srd.grappleBonus=2
        assert.ok(resolveSrdAction(ctx))
        const start=target.position.x
        sim.runTurn(state,target,roller,roundStats)
        assert.equal(target.actionUses.Escape,1)
        assert.ok(!target.actionUses.Dash && !target.actionUses.Dodge)
        assert.equal(target.conditions.some(c=>c.id==="grappled"),!win)
        assert.equal(target.position.x>start,win)
        assert.ok(target.position.x<=start+6)
    }
})
