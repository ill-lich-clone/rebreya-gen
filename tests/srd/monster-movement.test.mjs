import assert from "node:assert/strict"
import {check} from "./monster-duel.mjs"
import {encounter} from "./monster-duel.mjs";
import {monster} from "./monster-fixture.mjs";
import {verticalScene,attack} from "./vertical-scene.mjs";
async function world(name,x=10,options={}) {
 const c=verticalScene([],{x,...options});const {actor,target,state,sim,roller,roundStats}=c;const m=await monster(name)
 Object.assign(target,m,{id:target.id,position:target.position,engaged:true})
 actor.actions=[attack(5)];state.options.useTacticalVariance=false
 state.turn={sim,state,actor:target,roller,roundStats}
 return {...c,actor:target,target:actor}
}

check("Nimble Escape grants Hide or Disengage, never a bonus Dash",async()=>{
    const c=await world("Goblin",2)
    const {sim,state,actor,target,roller,roundStats}=c
    assert.equal(sim.bonusMovement(actor),false)
    assert.equal(sim.tryHide(state,actor,roller),false)
    assert.ok(!actor.bonusSpent)
    sim.resolveOpportunityAttacks(state,actor,actor.position,{...actor.position,x:4},roller,roundStats)
    assert.equal(target.reactionAvailable,true)
    assert.ok(actor.disengaged)
    assert.equal(actor.bonusSpent,true)
    assert.ok(!actor.turnActionSpent)
    const h=await world("Goblin",6,{globalLight:false})
    h.roller.d20=()=>19
    assert.equal(h.sim.tryHide(h.state,h.actor,h.roller),true)
    assert.equal(h.actor.bonusSpent,true)
    assert.equal(h.sim.bonusMovement(h.actor,true),false)
})
check("visible melee within an orc's movement is compared with the cost of throwing its only javelin",async()=>{
    for(const [x,feet,bonus] of [[6,20,false],[10,40,true],[14,60,true]]) {
        const c=await world("Orc",x)
        const {sim,state,actor,target,roller,roundStats}=c
        const pick=sim.chooseAction(state,actor)
        assert.equal(pick.name,"Greataxe","at "+x)
        assert.ok(!actor.bonusSpent)
        sim.playTurn(state,actor,roller,roundStats)
        assert.equal(actor.movementSpent,feet)
        assert.equal(actor.bonusSpent,bonus)
        assert.equal(actor.actionUses.Greataxe,1)
        assert.equal(actor.actionUses.Dash,undefined)
        assert.equal(actor.actionUses["Агрессивность"]??0,Number(bonus))
        assert.equal(actor.disengaged,false)
        assert.equal(sim.distance(state,actor,target),5)
    }
    const far=await world("Orc",19)
    assert.ok(far.sim.chooseAction(far.state,far.actor).tags.includes("ranged"))
})
check("aggression cannot follow a sound, double-spend a bonus or move away from a foe",async()=>{
    const c=await world("Orc",10)
    const {sim,state,actor,target}=c
    assert.equal(sim.aggressive(state,actor,target,{...actor.position,x:11}),false)
    target.hidden=true
    assert.equal(sim.aggressive(state,actor,target,{...actor.position,x:9}),false)
    target.hidden=false
    actor.bonusSpent=true
    assert.equal(sim.aggressive(state,actor,target,{...actor.position,x:9}),false)
    actor.bonusSpent=false
    actor.srdSlowed=true
    assert.equal(sim.aggressive(state,actor,target,{...actor.position,x:9}),false)
    assert.ok(!actor.bonusSpent)
})
check("the same closing move without a scene preserves the action and spends the bonus",async()=>{
    const c=await encounter("Orc","Greataxe")
    const {sim,state,actor,target,action,roller,roundStats}=c
    actor.position.x=10
    assert.equal(sim.prepareMovementForAction(state,actor,action,roller,roundStats),true)
    assert.ok(sim.distance(state,actor,target)<=5)
    assert.equal(actor.actionUses["Агрессивность"],1)
    assert.equal(actor.actionUses.Dash,undefined)
    assert.ok(!actor.turnActionSpent)
})

check("an NPC archer must pay for the shield change and lose its AC before a single shot",async()=>{
    for(const [name,bow,ac] of [["Goblin","Shortbow",15],["Hobgoblin","Longbow",18]]) {
        const c=await world(name,13)
        const {sim,state,actor,roller,roundStats}=c
        const shot=actor.actions.find(a=>a.name===bow)
        const key=shot.srd.ammunition[0].key
        actor.pools[key]=2
        const turn=()=>sim.playTurn(state,actor,roller,roundStats)
        assert.equal(sim.isActionAvailable(shot,state.options,actor),false)
        assert.equal(actor.AC,ac)
        turn()
        assert.equal(actor.actionUses["Снять щит"],1,name)
        assert.equal(actor.actionUses[bow],undefined)
        assert.equal(actor.srd.carriesShield,false)
        assert.equal(actor.AC,ac-2)
        assert.equal(actor.pools[key],2)
        turn()
        assert.equal(actor.actionUses[bow],1,name)
        assert.equal(actor.pools[key],1)
        turn()
        assert.equal(actor.actionUses[bow],2)
        assert.equal(actor.pools[key],0)
        assert.equal(actor.AC,ac-2)
        turn()
        assert.equal(actor.actionUses["Надеть щит"],1)
        assert.equal(actor.srd.carriesShield,true)
        assert.equal(actor.AC,ac)
        turn()
        assert.equal(actor.actionUses["Снять щит"],1)
        assert.equal(actor.AC,ac)
    }
})
check("no shield swap against nearby, invisible or out-of-range threats or with another usable projectile",async()=>{
    for(const [name,x,hidden] of [["Goblin",5],["Goblin",11,true],["Goblin",20],["Gnoll",10]]){
        const {sim,state,actor,target,roller,roundStats}=await world(name,x)
        const ac=actor.AC
        if (hidden) target.hidden=true
        sim.playTurn(state,actor,roller,roundStats)
        assert.equal(actor.actionUses["Снять щит"],undefined,name+"/"+x)
        assert.equal(actor.srd.carriesShield,true)
        assert.equal(actor.AC,ac)
    }
})

check("temporary loss of sight does not make an archer spend another turn putting its shield back on",async()=>{
    const {actor,target,sim,state,roller,roundStats}=await world("Goblin",12)
    sim.playTurn(state,actor,roller,roundStats)
    assert.equal(actor.srd.carriesShield,false)
    target.hidden=true
    sim.playTurn(state,actor,roller,roundStats)
    assert.equal(actor.srd.carriesShield,false)
    assert.equal(actor.actionUses["Надеть щит"],undefined)
    assert.equal(actor.AC,13)
})
check("aggression may not strand the orc on a friend before a sideways exit",async()=>{
    const {actor,target,sim,state,roller,roundStats}=await world("Orc",10)
    const friend=await monster("Orc",{id:"friend",position:{...actor.position,x:9},engaged:true})
    state.combatants.push(friend)
    state.world.setTokens(state.combatants)
    const exit={...friend.position,y:3}
    state.world.path=()=>[{...friend.position,passageCost:15,cost:10},{...exit,cost:5}]
    actor.movementSpent=30
    const axe=actor.actions.find(x=>x.name==="Greataxe")
    sim.prepareMovementForAction(state,actor,axe,roller,roundStats)
    assert.notDeepEqual(actor.position,friend.position)
    assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
    assert.ok(sim.distance(state,actor,target)>5)
})

check("an orc already using Aggressive checks the forced exit from a friend's square against each preceding step",async()=>{
    const {actor,target,sim,state,roller,roundStats}=await world("Orc",10)
    const friend=await monster("Orc",{id:"friend",position:{...actor.position,x:8},engaged:true})
    const first={...actor.position,x:9}
    state.combatants.push(friend)
    state.world.setTokens(state.combatants)
    state.world.path=()=>[{...first,cost:5},{...friend.position,passageCost:15,cost:10},{...friend.position,y:3,cost:5}]
    actor.movementSpent=30
    const axe=actor.actions.find(x=>x.name==="Greataxe")
    sim.prepareMovementForAction(state,actor,axe,roller,roundStats)
    assert.ok(actor.bonusSpent)
    assert.equal(actor.position.x,first.x)
    assert.ok(state.world.canPlace(actor,actor.position,state.combatants))
    assert.equal(sim.distance(state,actor,target),40)
})

check("the dragon uses breath and multiattack instead of a retreat and a matching Dash every turn",async()=>{
    const {actor,target}=await encounter("Adult Red Dragon","Multiattack")
    target.baseMaxHP=target.maxHP=target.currentHP=999
    const breath=actor.actions.find(t=>t.name.startsWith("Fire Breath"))
    assert.equal(breath.recharge,5)
    assert.ok(breath.rechargeCharged)
    const {EncounterSimulator}=await import("../../scripts/combat-simulator.mjs")
    for (const enabled of [true,false]) {
        breath.disabled=!enabled
        const sim=new EncounterSimulator({combatants:[actor,target],
            options:{maxRounds:3,seed:"presence",showDebugRun:true,useTacticalVariance:false,useRecharge:true}})
        const first=sim.runOnce(0)
        assert.deepEqual(first,sim.runOnce(0))
        const uses=first.enemies[0].actionUses
        assert.equal(uses.Dash,undefined)
        assert.equal(first.rounds,3)
        assert.equal((uses[breath.name]||0)+(uses.Multiattack||0),3)
        if (enabled) {
            assert.ok(uses[breath.name]>=1)
            assert.ok(first.debugLog.some(s=>s.includes("[recharge]") && s.includes(breath.name)))
        } else {
            assert.equal(uses[breath.name],undefined)
            assert.ok(uses["Frightful Presence"]>=1)
            assert.ok(first.events.some(e=>e.type==="action" && e.action==="Frightful Presence"))
        }
        assert.ok(breath.rechargeCharged)
    }
})

check("a directional or self area does not call for ranged escape, an ordinary ranged weapon still does",async()=>{
    const {sim,state,actor,action}=await encounter("Adult Red Dragon","Fire Breath: Exhale Fire")
    for(const [shape,areaOrigin] of [["cone",""],["line",""],["sphere","self"],["cube","source"]]){
        const t={...action,aoeShape:shape,areaOrigin}
        assert.equal(sim.shouldKeepDistance(actor,t,state.options),false,shape)
        assert.equal(sim.isRangedOrCaster({team:actor.team,actions:[t]},state.options),false,shape)
    }
    assert.equal(sim.shouldKeepDistance(actor,{...action,aoeShape:"sphere",range:90,areaSize:15},state.options),true)
    assert.equal(sim.shouldKeepDistance(actor,attack(60),state.options),true)
})

check("short ranged attacks retain their target after a retreat without spending the action to run back",async()=>{
    for (const gap of [1,12,32]) {
        const {sim,state,actor,target,roller,roundStats}=await encounter("Guard","Spear")
        const shot=attack(30)
        actor.actions=[shot]
        actor.speed=60
        actor.position={x:gap,y:1}
        target.position={x:0,y:1}
        actor.actionSlotsRemaining=1
        actor.movementSpent=0
        sim.prepareMovementForAction(state,actor,shot,roller,roundStats)
        if (gap===32) {
            assert.equal(actor.actionUses.Dash,1)
            assert.equal(actor.actionSlotsRemaining,0)
        } else {
            assert.equal(actor.actionUses.Dash,undefined)
            assert.equal(actor.actionSlotsRemaining,1)
            assert.ok(sim.distance(state,actor,target)<=30)
            assert.ok(sim.canActionAffectAnyTarget(state,actor,shot))
            if (gap===1) assert.ok(sim.distance(state,actor,target)>5)
        }
    }
})

check("Misty Step escape can leave a stationary archer one normal-range attack away",async()=>{
    const {actor,target,sim,state}=await encounter("Guard","Spear")
    const {CombatActionModel}=await import("../../scripts/combat-simulator.mjs")
    target.actions=[attack(5)]
    const shot=attack(30)
    const step=new CombatActionModel({name:"Misty Step",type:"effect",effect:{kind:"misty-step"},tags:["spell","misty-step"],
        range:30,actionSlot:"bonus",spellLevel:2,consumesSpellSlot:true,requiresSpellSlot:true})
    actor.actions=[shot,step]
    actor.speed=0
    actor.actionSlotsRemaining=1
    actor.spellSlots[2]={value:1,max:1}
    assert.ok(sim.tryMistyStepEscape(state,actor))
    assert.equal(sim.distance(state,actor,target),30)
    assert.ok(sim.canActionAffectAnyTarget(state,actor,shot))
    assert.equal(actor.spellSlots[2].value,0)
    assert.equal(actor.actionSlotsRemaining,1)
    assert.ok(actor.bonusSpent)
})
