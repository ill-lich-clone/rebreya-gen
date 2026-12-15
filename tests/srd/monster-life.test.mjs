import assert from "node:assert/strict"
import {CombatActionModel,EncounterSimulator} from "../../scripts/combat-simulator.mjs"
import {fighter} from "./duel.mjs"
import {check,encounter} from "./monster-duel.mjs"

async function subject(name) {
    const c=await encounter(name,"Bite")
    c.actor.currentHP=6
    c.rolls=0
    c.roller.d20=()=>{c.rolls++;return c.d20??10}
    c.damage=(n,type="slashing",critical=false,parts=null)=>c.sim.applyDamage(
        c.state,c.target,c.actor,{name:"Урон",type:"damage",damageType:type,tags:[]},
        n,c.roundStats,{roller:c.roller,critical,parts,adjusted:!!parts})
    c.turn=()=>{
        c.sim.takeTurn=()=>true
        return c.sim.playTurn(c.state,c.actor,c.roller,c.roundStats)
    }
    return c
}
check("undead fortitude takes the whole damage into account, not just remaining hit points",async()=>{
    const c=await subject("Zombie")
    c.damage(8)
    assert.equal(c.rolls,1)
    assert.equal(c.actor.currentHP,1)
    assert.equal(c.actor.fellToZero,false)
    assert.equal(c.actor.dead,false)
    assert.equal(c.target.kills,0)
    c.damage(9)
    assert.equal(c.rolls,2)
    assert.ok(c.actor.dead)
    assert.equal(c.target.kills,1)
})
check("no endurance roll on a critical or radiant component, including a mixed attack",async()=>{
    for(const args of [[6,"slashing",true],[6,"radiant"],[6,"piercing",false,[{type:"piercing",adjusted:5},{type:"radiant",adjusted:1}]]]) {
        const c=await subject("Ogre Zombie")
        c.damage(...args)
        assert.ok(c.actor.dead)
        assert.equal(c.rolls,0)
    }
    const saved=await subject("Zombie")
    saved.damage(6,"slashing",false,[{type:"slashing",adjusted:6},{type:"radiant",adjusted:0}])
    assert.equal(saved.actor.currentHP,1)
})
check("a troll at zero keeps its initiative until regeneration actually succeeds or fails",async()=>{
    const c=await subject("Troll")
    const {sim,state,actor,target}=c
    c.damage(9)
    assert.equal(sim.getWinner(state),null)
    assert.equal(sim.canAct(actor),false)
    assert.equal(target.kills,0)
    assert.equal(actor.currentHP,0)
    c.turn()
    assert.equal(actor.currentHP,10)
    assert.equal(actor.healingDone,10)
    assert.equal(actor.lifeState,"active")
    assert.equal(sim.canAct(actor),true)
    c.damage(10,"fire")
    assert.equal(sim.getWinner(state),null)
    c.turn()
    assert.equal(actor.dead,true)
    assert.equal(sim.getWinner(state),"party")
    assert.equal(target.kills,1)
    c.turn()
    assert.equal(target.kills,1)
})
check("acid suppresses just one troll turn, other regeneration needs a living creature",async()=>{
    const c=await subject("Troll")
    c.damage(1,"acid")
    c.turn()
    assert.equal(c.actor.currentHP,5)
    c.turn()
    assert.equal(c.actor.currentHP,15)
    c.damage(1,"fire",false,[{type:"fire",adjusted:0},{type:"cold",adjusted:1}])
    c.turn()
    assert.equal(c.actor.currentHP,24)
    for (const name of ["Shield Guardian","Oni"]) {
        const d=await subject(name)
        d.turn()
        assert.equal(d.actor.currentHP,16)
        d.damage(16)
        assert.ok(d.actor.dead)
        assert.equal(d.sim.getWinner(d.state),"party")
    }
})
check("when healing is blocked a fallen troll dies without phantom healing",async()=>{
    const c=await subject("Troll")
    c.damage(6)
    c.actor.srdEffects=[{key:"chill-touch",actor:c.target,action:{id:"touch"},remaining:2}]
    c.turn()
    assert.equal(c.actor.healingDone,0)
    assert.ok(c.actor.dead)
})

function strike(type,value) {
    return new CombatActionModel({id:type,name:type,type:"attack",attackBonus:100,damageFormula:String(value),damageType:type,tags:["mwak","melee"]})
}
check("until the troll can die the simulator must keep taking turns",async()=>{
    const c=await subject("Troll")
    c.target.initiativeBonus=20
    c.target.AC=30
    for(const type of ["fire","bludgeoning"]) {
        c.target.actions=[strike(type,80)]
        const sim=new EncounterSimulator({combatants:[c.actor,c.target],options:{maxRounds:4,seed:"test",useInitiative:false}})
        const r=sim.runOnce(0)
        assert.equal(r.winner,type==="fire"?"party":"timeout")
        assert.equal(r.rounds,type==="fire"?1:4)
        assert.equal(c.actor.currentHP,6)
        assert.equal(c.actor.dead,false)
    }
})
check("fire and acid are worth more against regeneration only when they can prevent healing",async()=>{
    const c=await subject("Troll")
    c.actor.currentHP=60
    c.state.options.useTacticalVariance=false
    const pick=()=>c.sim.chooseAction(c.state,c.target).name
    c.target.actions=[strike("cold",8),strike("acid",7)]
    assert.equal(pick(),"acid")
    c.actor.immunities.push("acid")
    assert.equal(pick(),"cold")
    c.actor.immunities=[]
    c.damage(1,"fire")
    assert.equal(pick(),"cold")
    c.turn()
    assert.equal(pick(),"acid")
    const wizard=fighter("wizard","party",["ray-of-frost","fire-bolt"],{position:c.target.position})
    c.state.combatants[1]=wizard
    c.target=wizard
    c.actor.currentHP=11
    c.actor.AC=11
    assert.equal(c.sim.chooseAction(c.state,wizard)?.srd?.key,"fire-bolt")
})

check("a second adventurer can prevent a fallen troll's regeneration but cannot farm further damage",async()=>{
    for(const useSpell of [false,true]) {
        const c=await subject("Troll")
        const mage=fighter("mage","party",useSpell?["fire-bolt","ray-of-frost"]:[],{position:{x:2,y:2}})
        if (!useSpell) mage.actions=[strike("cold",8),strike("fire",7)]
        c.state.combatants.push(mage)
        c.state.options.useTacticalVariance=false
        c.damage(10)
        const fire=mage.actions.find(a=>useSpell?a.srd?.key==="fire-bolt":a.damageType==="fire")
        const cold=mage.actions.find(a=>a!==fire)
        const {sim,state,roller,roundStats}=c
        assert.equal(sim.canActionAffectAnyTarget(state,mage,cold),false)
        assert.equal(sim.canActionAffectAnyTarget(state,mage,fire),true)
        assert.equal(sim.immediateAction(state,mage),fire)
        roller.d20Result=()=>({value:19,rolls:[19],mode:"normal"})
        sim.playTurn(state,mage,roller,roundStats)
        assert.ok(c.actor.srdRegenBlocked)
        assert.equal(sim.canActionAffectAnyTarget(state,mage,fire),false)
        c.turn()
        assert.equal(sim.getWinner(state),"party")
        assert.equal(c.actor.currentHP,0)
        assert.equal(c.target.kills+mage.kills,1)
    }
})

check("Chill Touch can deny a fallen troll's next regeneration on a hit, including through necrotic immunity",async()=>{
    for (const [roll,immune] of [[19,false],[19,true],[1,false]]) {
        const c=await subject("Troll")
        const {sim,state,actor,roller,roundStats}=c
        const mage=fighter("mage","party",["chill-touch","ray-of-frost"],{position:{x:5,y:1}})
        state.combatants.push(mage)
        state.options.useTacticalVariance=false
        if (immune) actor.immunities.push("necrotic")
        c.damage(9)
        const [touch,cold]=["chill-touch","ray-of-frost"].map(key=>mage.actions.find(a=>a.srd?.key===key))
        assert.ok(touch && cold)
        assert.equal(sim.canActionAffectAnyTarget(state,mage,cold),false)
        assert.equal(sim.canActionAffectAnyTarget(state,mage,touch),true)
        assert.equal(sim.immediateAction(state,mage),touch)
        roller.d20Result=()=>({value:roll,rolls:[roll],mode:"normal"})
        const slots=structuredClone(mage.spellSlots)
        sim.playTurn(state,mage,roller,roundStats)
        assert.deepEqual(mage.spellSlots,slots)
        assert.equal(mage.actionUses[touch.name],1)
        // The ledger counts the actual hit even at zero; denying healing
        // does not create another damage packet or reduce HP below zero.
        assert.equal(mage.damageDealt,roll===1 || immune ? 0 : 6)
        assert.equal(actor.currentHP,0)
        assert.equal(actor.damageTaken,9+mage.damageDealt)
        assert.equal(sim.getWinner(state),null)
        assert.equal(sim.canActionAffectAnyTarget(state,mage,touch),roll===1)
        c.turn()
        assert.equal(actor.currentHP,roll===1?10:0)
        assert.equal(actor.dead,roll!==1)
        assert.equal(c.target.kills+mage.kills,roll===1?0:1)
        if(actor.dead) assert.equal(sim.canActionAffectAnyTarget(state,mage,touch),false)
    }
})

check("disabling damage defenses also enables a fire finisher against an immune regenerating troll",async()=>{
    for(const spell of [true,false]) {
        const c=await subject("Troll")
        const {sim,state,actor,roller,roundStats}=c
        const mage=fighter("mage","party",spell?["fire-bolt"]:[],{position:{x:2,y:2}})
        if(!spell) mage.actions=[strike("fire",7)]
        const fire=mage.actions[0]
        state.combatants.push(mage)
        actor.immunities.push("fire")
        c.damage(8)
        assert.equal(sim.canActionAffectAnyTarget(state,mage,fire),false)
        state.options.useResistances=false
        assert.equal(sim.canActionAffectAnyTarget(state,mage,fire),true)
        roller.d20Result=()=>({value:19,rolls:[19],mode:"normal"})
        sim.playTurn(state,mage,roller,roundStats)
        assert.equal(actor.srdRegenBlocked,true)
        c.turn()
        assert.equal(actor.dead,true)
    }
})
