import assert from "node:assert/strict"
import {check,item,owner} from "./device-fixture.mjs"
import {wear,ring,plate,main,invalid,invalidReaction} from "./reaction-fixture.mjs"
import {trial} from "../../tools/combat-origin-context.mjs"
import {CombatActionModel} from "../../scripts/combat-simulator.mjs"
import {save,attach,push} from "../../scripts/srd/core.mjs"
import {check as abilityCheck} from "../../scripts/srd/checks.mjs"
import {resolveSrdAction} from "../../scripts/srd/effects.mjs"
import {captureScene,createSceneRuntime} from "../../scripts/scene/scene.mjs"
import {attachWorld} from "../../scripts/combat/scene-combat.mjs"

const pool="uses:worn"
const saving=(c,ability="dex",dc=40)=>save({...c,actor:c.target,action:{name:"trap",tags:[]}},c.actor,ability,dc)
const anti=(c,actor=c.actor)=>{c.state.srdAntimagic=new Set([{actor,zone:{radius:10}}])}

check("Ring of Evasion uses only actual remaining charges on failed Dex saves, before rerolls and legendary resistance",()=>{
    const original=wear(ring,main)
    for (const actor of [original.cloneForRun(0),original.cloneForRun(1)]) {
        const c=trial(actor)
        c.state.options.showDebugRun=true
        assert.equal(actor.pools[pool],3)
        assert.ok(saving(c,"dex",1))
        assert.ok(!saving(c,"wis"))
        assert.ok(!saving(c,"death"))
        assert.ok(abilityCheck(c,actor,"dex",40)<40)
        assert.equal(actor.pools[pool],3)
        assert.ok(actor.reactionAvailable)
        for(let i=1;i<=3;i++){
            c.sim.refreshStartOfTurnDefenses(actor)
            assert.ok(saving(c))
            assert.ok(!actor.reactionAvailable)
            assert.equal(actor.pools[pool],3-i)
            assert.equal(actor.resourceUses[pool],i)
            assert.equal(actor.resourcesUsed,i)
            assert.equal(actor.actionSlotsRemaining,1)
            assert.ok(!saving(c))
            assert.equal(actor.pools[pool],3-i)
        }
        c.sim.refreshStartOfTurnDefenses(actor)
        assert.ok(!saving(c))
        assert.ok(actor.reactionAvailable)
        assert.equal(c.state.events.filter(e=>e.name==="Кольцо уклонения").length,3)
    }
    assert.equal(original.pools[pool],3)
})

check("existing successes and shared reaction locks are respected including impossible or automatic saves",()=>{
    const c=trial(wear(ring,(i,s)=>s.uses.spent=2))
    const {actor,target}=c
    assert.equal(actor.pools[pool],1)
    actor.reactionAvailable=false
    assert.ok(!saving(c))
    actor.reactionAvailable=true
    actor.srdReactionLeader=target
    target.reactionAvailable=false
    assert.ok(!saving(c))
    target.reactionAvailable=true
    actor.conditions.push({id:"stunned"})
    assert.ok(!saving(c))
    actor.conditions=[]
    anti(c)
    assert.ok(!saving(c))
    c.state.srdAntimagic.clear()
    assert.ok(actor.reactionAvailable)
    assert.equal(actor.pools[pool],1)
    const entry=attach({...c,action:{id:"buff",srd:{key:"resistance"},tags:["spell"]}},actor)
    c.roller.d20=()=>10
    c.roller.die=()=>4
    assert.ok(saving(c,"dex",13+(actor.saveBonuses.dex??1)))
    assert.ok(entry.removed && actor.reactionAvailable)
    actor.srd.features.indomitable=true
    actor.srd.poolKeys.indomitable="extra"
    actor.pools.extra=1
    assert.ok(saving(c,"dex",18))
    assert.equal(actor.pools.extra,1)
    assert.ok(!target.reactionAvailable)
    assert.equal(actor.pools[pool],0)
})

check("a saved NPC effect uses the real success for both damage and condition and for a rogue's Evasion",()=>{
    for (const evasion of [true,false]){
        const c=trial(wear(ring)),{actor,target,state,sim,roller,roundStats}=c
        actor.srd.evasion=evasion
        const breath=new CombatActionModel({id:"fire",name:"breath",type:"save",saveDC:30,saveAbility:"dex",
            tags:["saveHalf"],damageType:"fire",damageFormula:"20",conditionPayload:{id:"prone",level:1,supported:true}})
        sim.resolveSaveDamage(state,target,actor,breath,roller,roundStats)
        assert.equal(actor.currentHP,68-(evasion?0:10))
        assert.ok(!actor.conditions.some(x=>x.id==="prone"))
        assert.equal(actor.pools[pool],2)
        assert.ok(!actor.reactionAvailable)
    }
})

check("unattuned, unavailable, exhausted and edited ring activities give no free save",()=>{
    for(const change of [...invalid,...invalidReaction,(i,s)=>s.attuned=false,(i,s)=>s.uses.spent=3,
        (i,s)=>s.uses.max=7,(i,s,a)=>a.consumption.targets[0].value=0,
        (i,s,a)=>a.consumption.targets[0].target="other",(i,s,a)=>a.consumption.targets=[]]){
        const c=trial(wear(ring,change))
        assert.ok(!saving(c),String(change))
        assert.ok(c.actor.reactionAvailable)
        assert.equal(c.actor.resourcesUsed,0)
    }
})

check("a spell uses the ring once before legendary resistance and does not double the saving throw",()=>{
    const a=wear(ring)
    const c=trial(a)
    a.srd.monster={legendaryResistance:true}
    a.pools["legendary-resistance"]=1
    let rolls=0
    c.roller.d20=()=>{rolls++;return 3}
    assert.ok(saving(c,"dex",35))
    assert.equal(rolls,1)
    assert.equal(a.pools[pool],2)
    assert.equal(a.pools["legendary-resistance"],1)
    assert.ok(saving(c,"dex",35))
    assert.equal(rolls,2)
    assert.equal(a.pools["legendary-resistance"],0)
})

function shoved({change=()=>{},wall,free=false,gear=wear(plate,change)}={}) {
    const c=trial(gear)
    c.state.options.showDebugRun=true
    const {actor,target,state}=c
    target.position={x:1,y:2}
    actor.position={x:2,y:2}
    if(wall || free){
        state.scene=captureScene({id:"lane",width:2000,height:700,grid:{type:free?0:1,size:100,distance:5,units:"ft"},
            walls:wall?[{id:"w",c:[wall*100,0,wall*100,700],move:20,sight:20}]:[]})
        state.world=createSceneRuntime(state.scene)
        for(const t of state.combatants) attachWorld(state,t)
        state.world.setTokens(state.combatants)
    }
    let steps=0
    const moved=c.sim.moved.bind(c.sim)
    c.sim.moved=(...args)=>{steps++;return moved(...args)}
    const go=feet=>push({...c,actor:target},actor,feet)
    return {...c,go,steps:()=>steps}
}

check("Dwarven Plate retains +2 AC once and removes up to ten feet from the reachable forced distance",()=>{
    const prepared=wear(plate,(i,s,a,doc)=>{
        s.armor.value=20
        s.magicAvailable=true
        doc.system.attributes.ac.value=20
    })
    assert.equal(prepared.AC,20)
    for (const [feet,wall,remaining] of [[5,null,0],[10,null,0],[15,null,5],[30,null,20],[30,4,0],[30,6,5],[30,8,15]]){
        const c=shoved({wall,change:main})
        assert.equal(c.actor.AC,20)
        c.go(feet)
        assert.equal(c.actor.position.x,2+remaining/5,[feet,wall].join(","))
        assert.equal(c.steps(),remaining/5)
        assert.equal(c.actor.reactionAvailable,false)
        assert.equal(c.actor.resourcesUsed,0)
        assert.equal(c.state.events.filter(e=>e.name==="Латы дварфов").length,1)
        if (!wall){
            c.go(10)
            assert.equal(c.actor.position.x,4+remaining/5)
        }
    }
    const c=shoved({wall:3})
    c.go(15)
    assert.ok(c.actor.reactionAvailable)
    assert.equal(c.actor.position.x,2)
    const f=shoved({free:true})
    f.go(12)
    assert.ok(Math.abs(f.actor.position.x-2.4)<1e-6)
    assert.equal(f.steps(),1)
})

check("Dwarven Plate is a grounded reaction separate from AC and never works for forged sources or in the air",()=>{
    for(const change of [...invalid,...invalidReaction,(i,s)=>s.type.baseItem="chainmail",
        (i,s,a)=>a.consumption.targets=[{type:"itemUses",value:1}]]){
        const c=shoved({change})
        c.go(15)
        assert.equal(c.actor.position.x,5,String(change))
        assert.ok(c.actor.reactionAvailable)
    }
    for(const patch of [c=>c.actor.flying=true,c=>c.actor.conditions.push({id:"incapacitated"}),anti,
        c=>c.actor.srdSuppressed=true,c=>c.actor.reactionAvailable=false,c=>c.actor.srdClimbing=true]){
        const c=shoved()
        patch(c)
        c.go(15)
        assert.equal(c.actor.position.x,5,String(patch))
    }
})

check("Dwarven Plate shortens a real forceful hand for both participants without executing the preview on the scene",async()=>{
    const {hand}=await import("./arcane-hand-fixture.mjs")
    const c=hand({mode:"push"})
    const {target}=c
    const t=wear(plate)
    target.srd.wards=t.srd.wards
    target.srd.armored=true
    target.reactionAvailable=true
    assert.ok(c.cast())
    assert.equal(target.position.x,11)
    assert.equal(c.object().position.x,9)
    assert.ok(!target.reactionAvailable)
})

check("an actual 2014 Fireball applies the saved half damage after the ring, keeping the enemy slot cost",()=>{
    const mage=owner([item("fireball","spells")],"wizard")
    mage.id="mage"
    mage.team="enemy"
    mage.position={x:12,y:2}
    mage.spellSlots={3:{max:1,value:1}}
    const c=trial(wear(ring),[mage])
    const fireball=mage.actions.find(a=>a.srd?.key==="fireball")
    assert.ok(fireball)
    c.roller.die=n=>n===20?2:4
    c.target.position={x:12,y:1}
    assert.ok(c.sim.resolveTurnAction(c.state,mage,fireball,c.roller,c.roundStats))
    assert.equal(mage.spellSlots[3].value,0)
    assert.equal(c.actor.pools[pool],2)
    assert.equal(c.actor.currentHP,52)
    assert.equal(c.actor.actionSlotsRemaining,1)
})
