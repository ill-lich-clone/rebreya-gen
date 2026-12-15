import test from "node:test"
import assert from "node:assert/strict"
import {CombatantModel, EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {SeriesController} from "../scripts/combat/series.mjs"
import {validResult} from "../scripts/combat/run-result.mjs"

const actors=["party","party","enemy","enemy"].map((team,i)=>({
    id:"body"+i,name:"Twin",team,maxHP:25,currentHP:23,position:{x:i,y:2}
}))
const options={maxRounds:2,seed:"distinct"}
test("old presets, programmatic rows and repeated references get distinct stable IDs, quantities still aggregate",()=>{
    const same=new CombatantModel({...actors[0],quantity:2})
    const twin=new CombatantModel({...actors[0],id:"body0~2",baseId:same.id})
    const entries=[same,same,twin,actors[2]]
    const simulator=new EncounterSimulator({combatants:entries,options})
    const runs=simulator.expandCombatants()
    assert.equal(new Set(runs.map(c=>c.id)).size,6)
    assert.equal(new Set(runs.map(c=>c.baseId)).size,4)
    assert.equal(simulator.combatants[2].id,"body0~2")
    assert.equal(same.id,"body0")
    assert.equal(twin.baseId,"body0")
    const first=simulator.runOnce()
    const c=new SeriesController({simulator,workerCount:0,iterations:1})
    assert.deepEqual(c.simulator.runOnce(),first)
    const {partyStats}=simulator.aggregateResults([first])
    assert.equal(partyStats.length,3)
    assert.deepEqual(partyStats.map(r=>r.samples).sort(),[1,2,2])
})
test("the sample denominator is actual participation, including a late reinforcement",()=>{
    const sim=new EncounterSimulator({combatants:actors,options})
    const one=sim.runOnce()
    const two=structuredClone(one)
    two.enemies.pop()
    const {enemyStats}=sim.aggregateResults([one,two])
    assert.deepEqual(enemyStats.map(e=>e.samples).sort(),[1,2])
})
test("worker validation checks identities, faction, hit points, winner and all scheduled copies",()=>{
    const simulator=new EncounterSimulator({combatants:[{...actors[0],quantity:2},...actors.slice(1)],options})
    const controller=new SeriesController({simulator,workerCount:0,iterations:1})
    const check=r=>validResult(r,2,controller.expected??controller.minParty)
    const run=simulator.runOnce()
    assert.equal(check(run),true)
    for(const corrupt of [
        r=>r.party[1]=r.party[0],
        r=>r.party[0].id="bogus",
        r=>r.party[0].baseId="wrong",
        r=>r.party[0].currentHP=r.party[0].maxHP+1,
        r=>r.party[1].dead=true,
        r=>r.party.pop(),
        r=>r.enemies.pop(),
        r=>r.enemies.push(r.enemies[0]),
        r=>Object.assign(r,{winner:"enemy",timeout:false,enemies:[]}),
        r=>Object.assign(r,{winner:"party",timeout:false}),
        r=>r.tpk=true
    ]){
        const r=structuredClone(run)
        corrupt(r)
        assert.equal(check(r),false,String(corrupt))
    }
})
test("scene validation permits uninvolved enemies, neutral allies and traceable summons",()=>{
    const combatants=actors.map(a=>({...a}))
    const wand={id:"wonder",type:"srd",name:"Wand of Wonder",actionSlot:"action",executable:true,
        range:120,saveDC:15,tags:["magicItem"],srd:{key:"wand-of-wonder",level:0,spells:{}},
        costs:[{key:"uses:wand",label:"wand",cost:1,remaining:1}]}
    combatants[2].actions=[wand]
    const simulator=new EncounterSimulator({combatants:[...combatants,{...actors[2],id:"bystander",team:"neutral"}],options})
    const turn=simulator.runTurn.bind(simulator)
    simulator.runTurn=(state,actor,roller,stats)=>{
        if (actor.baseId!=="body2" || state.round!==1) return turn(state,actor,roller,stats)
        const die=roller.die.bind(roller)
        roller.die=n=>n===100?35:die(n)
        const outcome=turn(state,actor,roller,stats)
        roller.die=die
        const animal=state.combatants.find(t=>t.createdKind==="wand-of-wonder")
        assert.equal(animal.team,"neutral")
        animal.team="enemy"
        animal.engaged=true
        return outcome
    }
    const run=simulator.runOnce()
    simulator.scene={id:"test"}
    const controller=new SeriesController({simulator,workerCount:0,iterations:1})
    const check=r=>validResult(r,2,controller.expected??controller.minParty)
    run.enemies=run.enemies.filter(row=>row.baseId!=="body3")
    run.party.push({...run.party[0],id:"bystander-0",baseId:"bystander"})
    const animal=run.enemies.find(t=>t.createdKind==="wand-of-wonder")
    assert.equal(animal.createdById,run.enemies[0].id)
    assert.equal(run.enemies[0].resourceUses.wand,1)
    assert.equal(check(run),true)
    delete animal.createdKind
    assert.equal(check(run),false,"claiming any member as a creator is not proof of a summon")
    animal.createdKind="wand-of-wonder"
    assert.equal(check(run),true)
    animal.createdById=run.party[0].id
    assert.equal(check(run),false,"a present actor without that source cannot create this animal")
    animal.createdById="wrong"
    assert.equal(check(run),false)
})

test("participants leaving the plane retain HP, costs and damage, validate locally, and no longer block victory",async()=>{
    const {leavePlane}=await import("../scripts/srd/planes.mjs")
    for (const side of ["enemy","party"]) {
        const simulator=new EncounterSimulator({combatants:[actors[0],actors[2]],options})
        const series=new SeriesController({simulator,workerCount:0,iterations:1})
        series.simulator.playTurn=function(state,actor,roller,roundStats) {
            const victim=state.combatants.find(c=>c.team===side)
            victim.resourceUses={spell:1}
            victim.resourcesUsed=1
            victim.damageDealt=7
            leavePlane({sim:this,state,actor,key:"banishment",roller,roundStats},victim)
            return true
        }
        const run=series.simulator.runOnce()
        assert.equal(run.winner,side==="enemy"?"party":"enemy")
        assert.equal(run.tpk,false)
        const who=side==="enemy"?run.enemies[0]:run.party[0]
        assert.ok(who,side)
        assert.equal(who.currentHP,23)
        assert.ok(who.banished && who.survived && !who.dead && !who.engaged)
        assert.ok(validResult(run,2,series.expected))
        const spoof=structuredClone(run)
        spoof.winner=side
        assert.equal(validResult(spoof,2,series.expected),false)
        const {summary}=await series.start()
        const stats=side==="enemy"?summary.enemyStats[0]:summary.partyStats[0]
        assert.equal(stats.averageDamageDealt,7)
        assert.equal(stats.averageResourcesUsed,1)
    }
})
test("invalid local output fails before mutating the accumulator",async()=>{
    const simulator=new EncounterSimulator({combatants:actors,options})
    const series=new SeriesController({simulator,workerCount:0,iterations:1})
    series.simulator.steps=function*(){
        const result=simulator.runOnce()
        result.enemies.pop()
        return result
    }
    await assert.rejects(series.start(),/результат/u)
    assert.equal(series.completed,0)
    assert.equal(series.received[0],0)
})
test("temporary possession cannot rewrite the original side of the host on the results sheet",()=>{
    const simulator=new EncounterSimulator({combatants:[actors[0],actors[2],actors[3]],options})
    const controller=new SeriesController({simulator,workerCount:0,iterations:1})
    simulator.playTurn=function(state){
        const host=state.combatants[1]
        host.srdEffects=[{key:"possessed",original:{team:"enemy"}}]
        host.team="party"
        return true
    }
    const result=simulator.runOnce()
    assert.equal(result.party.length,1)
    assert.equal(result.enemies.length,2)
    assert.ok(validResult(result,2,controller.expected))
})
