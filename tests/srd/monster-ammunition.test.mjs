import assert from "node:assert/strict"
import {check,encounter} from "./monster-duel.mjs"
import {monster,rawMonster} from "./monster-fixture.mjs"
import {FoundryActorAdapter} from "../../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator,SimulationState} from "../../scripts/combat-simulator.mjs"
import {shotsLeft} from "../../scripts/srd/weapon-skills.mjs"
import {fighter} from "./duel.mjs"

const shot=a=>a.actions.find(x=>x.type==="attack" && x.tags.includes("ranged") && !x.components.length)
const ammo=(a,action=shot(a))=>shotsLeft(a,action)
function stock(a,ammoRng) {
    return new SimulationState({combatants:[a],ammoRng,rng:()=>assert.fail("боевые кости не трогать")})
}
check("NPC projectile stocks use exactly 1d6+2 or 2d8+4 on raw 2014 items",async()=>{
    for(const [name,min,max,count] of [
        ["Orc",3,8,1],["Hill Giant",3,8,1],["Giant Ape",3,8,1],["Deep Gnome",3,8,1],
        ["Kobold",3,8,1],["Scout",6,20,2],["Skeleton",6,20,2],["Veteran",6,20,2],["Drow",6,20,2]
    ]){
        const original=await monster(name)
        for(const [roll,expected] of [[0,min],[.99999,max],[.5,count===1?6:14]]) {
            const a=original.cloneForRun()
            let calls=0
            stock(a,()=>{calls++;return roll})
            assert.equal(ammo(a),expected,name)
            assert.equal(calls,count,name)
        }
    }
})
check("one stock per kind per monster, separate for copies, deterministic across runs without changing source documents",async()=>{
    const doc=await rawMonster("Orc")
    const extras=(await rawMonster("Scout")).items.filter(i=>i.system.identifier==="longbow")
    doc.items.push(...extras,...(await rawMonster("Skeleton")).items.filter(i=>i.system.identifier==="shortbow"))
    const original=structuredClone(doc)
    const a=FoundryActorAdapter.fromActor(doc,{team:"enemy",quantity:2})
    const b=a.cloneForRun()
    const rolls=[0,0,0,.9999,.9999,.9999]
    const c=a.cloneForRun(1)
    new SimulationState({combatants:[b,c],ammoRng:()=>rolls.shift()})
    assert.equal(rolls.length,0)
    for (const [actor,arrows,thrown] of [[b,6,3],[c,20,8]]) {
        const bows=actor.actions.filter(x=>["Shortbow","Longbow"].includes(x.name))
        assert.equal(bows.length,2)
        for(const bow of bows) assert.equal(ammo(actor,bow),arrows)
        assert.equal(ammo(actor,actor.actions.find(x=>x.srd?.thrownPool)),thrown)
    }
    a.position={x:5,y:2}
    const hero=fighter("pc","party")
    const sim=new EncounterSimulator({combatants:[hero,a],options:{seed:"проверка запасов",maxRounds:1,showDebugRun:true}})
    const before=JSON.stringify(sim.combatants)
    const r=sim.runOnce(0)
    assert.deepEqual(sim.runOnce(0),r)
    assert.equal(r.enemies.length,2)
    assert.ok(r.enemies.every(row=>row.ammunition?.thrown?.initial>=3 && row.ammunition?.arrows?.initial>=6))
    assert.notDeepEqual(sim.runOnce(1).enemies.map(e=>e.ammunition),r.enemies.map(e=>e.ammunition))
    assert.ok(r.debugLog.some(line=>line.includes("Боезапас")))
    assert.equal(JSON.stringify(sim.combatants),before)
    assert.deepEqual(doc,original)
})
check("a ranged multiattack with one arrow left rolls exactly one shot and falls back to melee",async()=>{
    const c=await encounter("Scout","Longbow")
    c.action=c.actor.actions.find(a=>a.components?.[0]?.name==="Longbow")
    const bow=shot(c.actor)
    assert.ok(bow.srd?.ammunition)
    const key=bow.srd.ammunition[0].key
    c.actor.pools[key]=1
    c.state.options.useTacticalVariance=false
    c.target.position.x=6
    assert.ok(c.sim.immediateAction(c.state,c.actor))
    assert.equal(c.actor.pools[key],1)
    c.attack(1,1)
    assert.equal(c.modes.length,1)
    assert.equal(c.actor.resourcesUsed,1)
    assert.equal(c.actor.pools[key],0)
    assert.equal(c.sim.isActionAvailable(bow,c.state.options,c.actor),false)
    assert.equal(c.sim.isActionAvailable(c.action,c.state.options,c.actor),false)
    c.target.position.x=1
    assert.equal(c.sim.immediateAction(c.state,c.actor).components[0].name,"Shortsword")
})
check("an orc can attack in melee for free, then actually throw every stocked javelin on misses",async()=>{
    const c=await encounter("Orc","Javelin")
    const initial=ammo(c.actor)
    assert.ok(initial>=3 && initial<=8)
    c.attack(1)
    assert.equal(ammo(c.actor),initial)
    c.action=shot(c.actor)
    c.target.position.x=5
    for(let i=1;i<=initial;i++){
        c.attack(1)
        assert.equal(ammo(c.actor,c.action),initial-i)
    }
    assert.equal(c.actor.resourcesUsed,initial)
    assert.equal(c.sim.isActionAvailable(c.action,c.state.options,c.actor),false)
    assert.ok(c.actor.actions.some(a=>a.name==="Greataxe"))
})
check("an assassin's poison remains available for every hit, independently of bolts",async()=>{
    const c=await encounter("Assassin","Light Crossbow")
    const n=ammo(c.actor,c.action)
    assert.ok(n>=6 && n<=20)
    c.target.currentHP=c.target.maxHP=2000
    for(let i=0;i<n;i++){
        const damage=c.attack(17,2)
        assert.ok(damage>10)
        assert.equal(c.modes.length,2*(i+1))
    }
    assert.equal(c.actor.resourcesUsed,n)
    c.action=c.actor.actions.find(a=>a.name==="Shortsword")
    for(let i=0;i<5;i++) assert.ok(c.attack(17,2)>10)
    assert.equal(c.actor.resourcesUsed,n)
})

check("authored stacks, poison and independent charges do not double-charge or mix with PC inventories",async()=>{
    const doc=await rawMonster("Scout")
    const bow=doc.items.find(i=>i.system.identifier==="longbow")
    bow.system.ammunition={type:"arrow"}
    const attack=Object.values(bow.system.activities).find(a=>a.type==="attack")
    attack.consumption.targets=[
        {type:"ammo",target:"arrows",value:"1"},{type:"quantity",target:"poison",value:"1"},
        {type:"itemUses",target:"magic",value:"1"}]
    doc.items.push(...[["arrows","ammo",2],["poison","poison",1],["magic","trinket",1]].map(([id,value,quantity])=>
        ({id,_id:id,type:"consumable",name:id,system:{quantity,type:{value,subtype:"arrow"},uses:{max:4,spent:1}}})))
    const original=structuredClone(doc)
    const npc=FoundryActorAdapter.fromActor(doc,{team:"party"})
    stock(npc,()=>0)
    assert.equal(ammo(npc),6)
    assert.deepEqual(shot(npc).costs.map(c=>c.key),["uses:magic"])
    assert.equal(npc.pools["uses:magic"],3)
    assert.deepEqual(doc,original)
    doc.type="character"
    const pc=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    stock(pc,()=>assert.fail("у героя должен остаться инвентарь"))
    assert.equal(ammo(pc),2)
    assert.deepEqual(shot(pc).costs.map(c=>c.key),["quantity:poison","uses:magic"])
})

check("captain and gladiator may throw twice but never obtain a third shot or spend beyond the stock",async()=>{
    for(const name of ["Bandit Captain","Gladiator"]){
        const c=await encounter(name,"Multiattack")
        const single=shot(c.actor)
        const key=single.srd.thrownPool
        c.target.position.x=5
        c.state.options.useTacticalVariance=false
        c.actor.pools[key]=3
        c.action=c.sim.immediateAction(c.state,c.actor)
        assert.equal(c.action.components.length,2,name)
        assert.ok(c.action.components.every(a=>a.componentActionId===single.id))
        c.attack(1,1)
        assert.equal(c.actor.pools[key],1)
        assert.equal(c.actor.resourcesUsed,2)
        c.attack(1,1)
        assert.equal(c.modes.length,3)
        assert.equal(c.actor.pools[key],0)
        assert.equal(c.actor.resourcesUsed,3)
        assert.equal(c.sim.isActionAvailable(c.action,c.state.options,c.actor),false)
    }
})

check("an extra bonus, reaction or legendary shot uses the same stock",async()=>{
    const doc=await rawMonster("Scout")
    const bow=doc.items.find(i=>i.system.identifier==="longbow")
    const a=Object.values(bow.system.activities).find(a=>a.type==="attack")
    for(const type of ["bonus","reaction","legendary"]){
        const item=structuredClone(a)
        item.id=item._id=type
        item.name=type
        item.activation.type=type
        item.activation.override=true
        bow.system.activities[type]=item
    }
    const actor=FoundryActorAdapter.fromActor(doc,{team:"enemy"})
    const state=stock(actor,()=>0)
    const sim=new EncounterSimulator({combatants:[actor]})
    const choices=actor.actions.filter(x=>x.sourceId===bow.id && x.type==="attack")
    assert.equal(choices.length,4)
    for(const x of choices) assert.equal(ammo(actor,x),6,x.actionSlot)
    actor.pools[choices[0].srd.ammunition[0].key]=0
    for(const x of choices) assert.ok(!sim.isActionAvailable(x,state.options,actor))
})

check("the guard can still make one basic strike after throwing his last spear, not another throw",async()=>{
    const c=await encounter("Guard","Spear")
    const a=c.actor
    c.target.position.x=8
    c.action=shot(a)
    const pool=c.action.srd.thrownPool
    a.pools[pool]=1
    c.attack(1)
    assert.equal(a.pools[pool],0)
    assert.equal(a.actions.filter(x=>x.srd?.unarmedFallback).length,1)
    c.target.position.x=1
    const strike=c.sim.immediateAction(c.state,a)
    assert.ok(strike?.tags.includes("unarmed"))
    assert.equal(strike.attackCount,1)
    c.action=strike
    assert.equal(c.attack(17),1+a.abilityMods.str)
    assert.equal(a.pools[pool],0)
    assert.equal(a.resourcesUsed,1)
})
check("per-kind series counts come from each copy, include misses and work for allied NPCs",async()=>{
    const scout=await monster("Scout",{position:{x:5,y:1},quantity:2,team:"party"})
    const guard=await monster("Guard",{position:{x:1,y:1},speed:0,movement:{walk:0}})
    const sim=new EncounterSimulator({combatants:[scout,guard],options:{seed:"стрелы",maxRounds:2}})
    const runs=[0,1].map(i=>sim.runOnce(i))
    assert.ok(runs.some(r=>r.enemies[0].turns===0))
    const summary=sim.runMany({iterations:2})
    for (const [rows,actual,kind,n] of [
        [runs.flatMap(r=>r.party),summary.partyStats[0],"arrows",4],
        [runs.flatMap(r=>r.enemies),summary.enemyStats[0],"thrown",2]
    ]) {
        assert.equal(rows.length,n)
        const stocks=rows.map(row=>row.ammunition[kind])
        const mean=key=>stocks.reduce((sum,s)=>sum+s[key],0)/n
        assert.ok(mean("fired")>0)
        assert.equal(mean("fired"),mean("initial")-mean("remaining"))
        assert.deepEqual(actual.ammunition?.[kind],{
            label:stocks[0].label,formula:stocks[0].formula,samples:n,
            averageInitial:mean("initial"),averageFired:mean("fired"),averageRemaining:mean("remaining"),
            emptyRate:stocks.filter(s=>s.remaining===0).length/n*100
        })
    }
    const stats=sim.createStats(2)
    stats.add(runs[1],1)
    stats.add(runs[0],0)
    assert.deepEqual(stats.summary().partyStats,summary.partyStats)
})

check("the collector rejects an absent, wrong or inconsistent NPC stock before merging worker samples",async()=>{
    const {validResult,expectedParticipants}=await import("../../scripts/combat/run-result.mjs")
    const scout=await monster("Scout",{position:{x:10,y:2}})
    const hero=fighter("pc","party")
    const sim=new EncounterSimulator({combatants:[hero,scout],options:{maxRounds:1,seed:"stock"}})
    const expected=expectedParticipants(sim)
    const run=sim.runOnce(0)
    const valid=result=>validResult(result,1,expected)
    assert.ok(valid(run))
    for(const patch of [s=>{delete s.arrows},s=>s.bad={...s.arrows},s=>s.arrows.remaining=-1,
        s=>s.arrows.initial=21,s=>s.arrows.fired++,s=>s.arrows.label="<script>",s=>s.arrows.formula="any"]) {
        const bad=structuredClone(run)
        patch(bad.enemies[0].ammunition)
        assert.equal(valid(bad),false,String(patch))
    }
    const missing=structuredClone(run)
    delete missing.enemies[0].ammunition
    assert.equal(valid(missing),false)
})
