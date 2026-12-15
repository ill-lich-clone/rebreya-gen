import test from "node:test"
import assert from "node:assert/strict"
import {existsSync,readFileSync} from "node:fs"
import {packDirectory} from "./heroes/srd-fixture.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"
import {makeVariant} from "../tools/party-progression.mjs"

const read=name=>JSON.parse(readFileSync(new URL("../docs/combat-five/"+name+".json",import.meta.url)))
const decode=raw=>readPreset(JSON.stringify(raw),true)
const hero=(raw,id)=>raw.combatants.find(a=>a.id===id)
const skill=(raw,id,key)=>hero(raw,id).actions.find(a=>a.srd?.key===key)

test("player intelligence is the sole change on both original 5 vs 5 scenes",()=>{
    for(const name of ["open","goblins"]){
        const source=read(name)
        for(const iq of [0,5,10]){
            const copy=makeVariant(source,iq)
            assert.equal(copy.options.partyTacticalIntelligence,iq)
            assert.equal(copy.options.enemyTacticalIntelligence,5)
            copy.options.partyTacticalIntelligence=5
            assert.deepEqual(copy,source)
            assert.notEqual(copy.scene,source.scene)
            hero(copy,"cleric").spellSlots[1].value=0
        }
        assert.deepEqual(source,read(name))
    }
})

test("a single omission leaves other actions, allies and starting resources intact through JSON import",()=>{
    const source=read("goblins")
    for(const [id,key] of [["cleric","bless"],["cleric","healing-word"],["wizard","magic-missile"],
        ["fighter","second-wind"],["rogue","sneak-attack"]]){
        const copy=makeVariant(source,7,{id,key})
        const a=hero(source,id)
        for(const raw of [copy,decode(copy)]){
            assert.equal(skill(raw,id,key),undefined)
            assert.equal(hero(raw,id).srd.features[key],undefined)
            assert.equal(hero(raw,id).srd.poolKeys[key],undefined)
            assert.deepEqual(hero(raw,id).pools,a.pools)
            assert.deepEqual(hero(raw,id).spellSlots,a.spellSlots)
            assert.deepEqual(hero(raw,id).actions.map(t=>t.id),a.actions.filter(t=>t.srd?.key!==key).map(t=>t.id))
            const sourceId=skill(source,id,key)?.sourceId
            if(sourceId)assert.ok(!Object.values(hero(raw,id).abilityGroups).flat().some(t=>t.sourceId===sourceId))
        }
        assert.deepEqual(copy.combatants.filter(t=>t.id!==id),source.combatants.filter(t=>t.id!==id))
        assert.deepEqual(copy.scene,source.scene)
    }
    assert.deepEqual(source,read("goblins"))
})

test("reject accidental comparisons against a different team, absent key, unrelated feature or uncontrolled source",()=>{
    const raw=read("open")
    for(const iq of [-1,1.5,"5",11,NaN])assert.throws(()=>makeVariant(raw,iq))
    for(const omit of [{id:"wizard",key:"bless"},{id:"cleric",key:"spellcasting"},
        {id:"cleric",key:""},{id:"x",key:"sneak-attack"},{}]){
        assert.throws(()=>makeVariant(raw,5,omit))
    }
    for(const edit of [x=>x.options.enemyTacticalIntelligence=6,x=>x.options.seed="",
        x=>x.version=1,x=>x.combatants.push(structuredClone(x.combatants[0])),x=>x.scene=null]){
        const changed=structuredClone(raw)
        edit(changed)
        assert.throws(()=>makeVariant(changed,5))
    }
})

import {observeRun,firstChange} from "../tools/party-progression-observer.mjs"

test("actual payment, hit riders and resolved healing agree with the ordinary replay and survive repeated runs",()=>{
    const source=read("open")
    const input=decode(source)
    // Opening 13 has both kinds of slot payment and a real 8 HP heal on the fighter.
    const expected=new EncounterSimulator(input).runOnce(12)
    const sim=new EncounterSimulator(decode(source))
    const run=observeRun(sim)
    const sample=run(12)
    assert.deepEqual(sample,run(12))
    assert.deepEqual(sample.result,expected)
    const events=sample.events
    assert.deepEqual(events.filter(t=>t[2]==="pay" && t[1]==="cleric-0" && t[5]>0),
        [[1,"cleric-0","pay","bless","action",1],[2,"cleric-0","pay","healing-word","bonus",1]])
    assert.ok(events.some(t=>t[2]==="aim" && t[1]==="rogue-0" && t[4].startsWith("npc")))
    assert.ok(events.some(t=>t[2]==="heal" && t[3]==="fighter-0" && t[4]===8))
    assert.equal(events.filter(t=>t[2]==="pay" && t[3]==="magic-missile").length,2)
    assert.deepEqual(source,read("open"))
})

test("announcing an unavailable action cannot be counted as a cast",()=>{
    const sim=new EncounterSimulator(decode(read("open")))
    const original=sim.runTurn
    sim.runTurn=function(state,a,...args){
        this.emit(state,"action",a,{actionId:"fake",name:"Never paid"})
        return original.call(this,state,a,...args)
    }
    const sample=observeRun(sim)(0)
    assert.ok(!JSON.stringify(sample.events).includes("Never paid"))
})

test("omitting a passive really prevents the additional damage trigger and keeps other turns playable",()=>{
    const raw=read("open")
    const off=makeVariant(raw,5,{id:"rogue",key:"sneak-attack"})
    const trials=[raw,off].map(p=>observeRun(new EncounterSimulator(decode(p))))
    const counts=trials.map(run=>[0,1,2,3,5,23].flatMap(i=>run(i).events)
        .filter(t=>t[2]==="rider" && t[3]==="sneak-attack").length)
    assert.equal(counts[0],3)
    assert.equal(counts[1],0)
})

test("only two paid choices in the same slot and identical observed prefix count as a direct substitution",()=>{
    const turn=[1,"cleric-0","turn","same"]
    const cast=[1,"cleric-0","pay","bless","action",1]
    const hit=[1,"cleric-0","pay","guiding-bolt","action",1]
    const heal=[1,"cleric-0","pay","healing-word","bonus",1]
    const aim=[1,"ranger-0","aim","bow","npc0-0"]
    assert.deepEqual(firstChange([turn,cast],[turn,hit]),{index:1,kind:"replacement",left:cast,right:hit})
    assert.equal(firstChange([turn,cast],[turn,heal]).kind,"sequence")
    assert.equal(firstChange([turn,cast],[[1,"cleric-0","turn","other"],hit]).kind,"context")
    assert.equal(firstChange([turn,cast],[turn]).kind,"end")
    assert.equal(firstChange([turn,cast],[turn,cast]),null)
    assert.equal(firstChange([turn,aim],[turn,[...aim.slice(0,4),"npc1-0"]]).kind,"target")
})

import {batch,verifyBlocks,paired} from "../tools/party-progression-runs.mjs"

test("measured batches share the full group, validate all indices and reject altered settings or payloads",()=>{
    const raw=read("open")
    const config={iq:5,omit:[{id:"cleric",key:"bless"}]}
    const one=batch(raw,config,0,1),two=batch(raw,config,1,1)
    assert.equal(one.rows[0].length,2)
    assert.equal(one.rows[0][0].outcome,"E")
    assert.equal(one.rows[0][0].rounds,3)
    const [[victory]]=batch(raw,config,12,1).rows
    assert.equal(victory.outcome,"P")
    assert.equal(victory.rounds,4)
    assert.deepEqual(one.rows[0][0].events,observeRun(new EncounterSimulator(decode(raw)))(0).events)
    assert.ok(!one.rows[0][1].events.some(e=>e[2]==="pay" && e[3]==="bless"))
    assert.deepEqual(batch(raw,config,0,1),one)
    assert.equal(verifyBlocks(raw,config,[one,two],0,2),2)
    assert.throws(()=>verifyBlocks(raw,config,[one,one],0,2))
    assert.throws(()=>verifyBlocks(raw,config,[two],0,2))
    assert.throws(()=>verifyBlocks(raw,config,[one],0,2))
    assert.throws(()=>verifyBlocks(raw,{...config,iq:4},[one],0,1))
    assert.throws(()=>verifyBlocks(raw,{...config,omit:[]},[one],0,1))
    assert.throws(()=>batch(raw,config,-1,1))
    assert.throws(()=>batch(raw,config,0,0))
    assert.throws(()=>batch(raw,{...config,omit:[...config.omit,...config.omit]},0,1))
    const changed=structuredClone(one)
    changed.rows[0][0].rounds++
    assert.throws(()=>verifyBlocks(raw,config,[changed],0,1))
    raw.scene.walls=read("goblins").scene.walls
    assert.throws(()=>verifyBlocks(raw,config,[one],0,1))
})

test("paired party wins retain draws and quiet stops in the denominator and do not claim precision with few switches",()=>{
    assert.deepEqual(paired("PPETPBN","PPEEPPE"),{n:7,gain:0,loss:1,delta:-1/7,interval:null})
    assert.throws(()=>paired("P","EE"))
    assert.throws(()=>paired("F","P"))
    const sample=paired("PPPE".repeat(20),"PEEP".repeat(20))
    assert.equal(sample.gain,40)
    assert.equal(sample.loss,20)
    assert.equal(sample.delta,0.25)
    assert.ok(sample.interval[0]>0 && sample.interval[0]<0.25 && sample.interval[1]>0.25)
})

import {buildProgression} from "../tools/party-progression-scenes.mjs"

test("installed pregens keep class, level, equipment thresholds and can spend Action Surge only when present",{skip:!existsSync(packDirectory)},async()=>{
    const old=read("open")
    const rows=await buildProgression([1,2,3,5,6,10,11,20])
    assert.deepEqual(rows.open,old)
    assert.deepEqual(rows.goblins,read("goblins"))
    for(const level of [2,3,5,6,10,11,20]){
        const p=rows["level-"+level]
        const imported=decode(p)
        assert.equal(imported.combatants.length,imported.scene.tokens.length)
        assert.equal(imported.options.enemyTacticalIntelligence,5)
        assert.equal(imported.options.partyTacticalIntelligence,5)
        for(const a of old.combatants.filter(a=>a.hero)){
            const current=hero(imported,a.id)
            assert.equal(current.level,level)
            assert.deepEqual(current.srd.classes,{[a.id]:level})
            assert.equal(current.name,a.name)
            assert.deepEqual(current.position,a.position)
            assert.ok(current.maxHP>a.maxHP)
            const bonus=level>=11?3:level>=6?2:level>=3?1:0
            const main=a.actions.find(t=>t.type==="attack" && !t.tags.includes("spell"))
            const upgraded=current.actions.find(t=>t.name.startsWith(main.name+(bonus?" +"+bonus:"")))
            assert.ok(upgraded,level+" "+a.id+" "+main.name)
            assert.equal(upgraded.attackBonus-main.attackBonus,
                current.proficiencyBonus-a.proficiencyBonus+bonus+
                current.abilityMods[main.tags.includes("rwak")||a.id==="rogue"||a.id==="ranger"?"dex":"str"]-
                a.abilityMods[main.tags.includes("rwak")||a.id==="rogue"||a.id==="ranger"?"dex":"str"]+
                (a.id==="ranger"?2:0))
        }
        assert.ok(skill(p,"ranger","hunters-mark"))
        assert.equal(!!skill(p,"wizard","fireball"),level>=5)
    }
    const source=rows["level-2"],off={id:"fighter",key:"action-surge"}
    for(const omission of [null,off]){
        const p=makeVariant(source,5,omission)
        const run=observeRun(new EncounterSimulator(decode(p)))
        const pool=hero(source,"fighter").srd.poolKeys[off.key]
        let uses=0
        for(const i of [0,1,2]){
            const {result,events}=run(i)
            const paid=events.filter(t=>t[2]==="pool" && t[3]===off.key).length
            assert.equal(paid,result.party.find(a=>a.baseId==="fighter").resourceUses[pool]??0)
            uses+=paid
        }
        assert.equal(uses>0,!omission)
    }
})

test("Counterspell at 20 loses both the signature use and the normal cast without losing other actions",{skip:!existsSync(packDirectory)},async()=>{
    const raw=(await buildProgression([20]))["level-20"]
    const before=hero(raw,"wizard")
    const after=hero(decode(makeVariant(raw,10,{id:"wizard",key:"counterspell"})),"wizard")
    const spells=before.actions.filter(a=>a.srd?.key==="counterspell")
    assert.equal(spells.length,2)
    assert.ok(spells.some(a=>a.consumesSpellSlot))
    assert.ok(spells.some(a=>a.costs.length>0))
    assert.ok(!after.actions.some(a=>a.srd?.key==="counterspell"))
    assert.deepEqual(after.pools,before.pools)
    assert.deepEqual(after.actions,before.actions.filter(a=>a.srd?.key!=="counterspell"))
})

test("counterfactuals cannot silently remove a second ability sharing the same item",()=>{
    const raw=read("open")
    skill(raw,"cleric","bless").sourceId=skill(raw,"cleric","healing-word").sourceId
    assert.throws(()=>makeVariant(raw,10,{id:"cleric",key:"healing-word"}),/shared/i)
})

import {schedule} from "../tools/party-progression-schedule.mjs"

test("the fixed design covers levels 1–20 with matched indices and a single full control per cell",()=>{
    const jobs=schedule(),done=new Map()
    for(const j of jobs){
        const key=j.preset+"."+j.iq
        assert.equal(j.start,done.get(key)??0)
        assert.equal(j.count%j.step,0)
        done.set(key,j.start+j.count)
        if(!j.start && (j.iq===1 || j.iq===5 || j.iq===10))assert.ok(j.omit.length>=1)
        if(!j.start && ["open","goblins"].includes(j.preset))assert.equal(j.omit.length,5)
    }
    assert.equal(done.size,21*11)
    for(const count of done.values())assert.ok(count>=100)
    assert.equal(done.get("open.5"),2000)
    assert.equal(done.get("goblins.10"),2000)
})
