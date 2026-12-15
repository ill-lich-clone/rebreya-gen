import test from "node:test"
import {existsSync} from "node:fs"
import {createHash} from "node:crypto"
import {packDirectory} from "./heroes/srd-fixture.mjs"
import assert from "node:assert/strict"
import {summarize,measure,readFive} from "../tools/combat-five.mjs"
import {captureScene} from "../scripts/scene/scene.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"

function duel() {
    const combatants=Array.from({length:10},(_,i)=>{
        const x=i<5?1:7,y=(i%5)*2+1,id="a"+i
        return {id,baseId:id,tokenId:id,name:id,start:true,team:i<5?"party":"enemy",hero:i<5,
            position:{x,y,elevation:0,levelId:"base"},AC:13,maxHP:7,currentHP:7,speed:30,
            actions:[{id:"bolt",type:"attack",name:"bolt",damageFormula:"1d8+2",attackBonus:5,range:70,tags:["ranged","rwak"]}]}
    })
    const scene=captureScene({id:"trial",width:1000,height:1200,grid:{size:100,type:1,distance:5,units:"ft"},
        levels:[{id:"base",elevation:{bottom:0,top:20}}],environment:{globalLight:{enabled:true,bright:true}},
        tokens:combatants.map(t=>({id:t.id,x:100*t.position.x,y:100*t.position.y,width:1,height:1}))})
    return JSON.stringify({version:2,combatants,scene,options:{seed:"sample",partyTacticalIntelligence:5,enemyTacticalIntelligence:5}})
}

const mock=outcomes=>({outcomes,rounds:outcomes.length*3,lengths:Array(outcomes.length).fill(3),
    first:{},attacks:0,injured:0,hides:0,escapes:0,covered:0,afterShot:0,aimSteps:0,ranged:0,quietLimit:0})
const seal=({checksum,...b})=>({...b,checksum:createHash("sha256").update(JSON.stringify(b)).digest("hex")})
const block=(start,first,second)=>seal({start,seed:"same",preset:"x",version:"a",runtime:"r",rows:Array.from({length:11},(_,i)=>mock(i?second:first))})

test("matched improvements keep limits, mutual losses and no-contact runs in both denominators",()=>{
    const a=block(0,"EPPPTBNP","PEEPTBNE")
    const rows=summarize([a])
    assert.equal(rows.length,11)
    assert.equal(rows[0].n,8)
    assert.equal(rows[0].enemy,1)
    assert.equal(rows[0].party,4)
    assert.equal(rows[0].limit,1)
    assert.equal(rows[0].both,1)
    assert.equal(rows[0].noContact,1)
    assert.equal(rows[1].gain,3)
    assert.equal(rows[1].loss,1)
    assert.equal(rows[1].delta,.25)
    assert.ok(rows[1].low<0 && rows[1].high>.25)
    assert.equal(rows[2].delta,0)
    assert.equal(rows[2].confirmed,false)
    const many=summarize([block(0,"P".repeat(500),"E".repeat(100)+"P".repeat(400))])
    assert.ok(many[1].confirmed && many[1].low>0)
    assert.ok(many[1].interval[0]<.2 && many[1].interval[1]>.2)
})

test("wall effect pairs the same runs even if batches have different sizes",async()=>{
    const {wallEffects}=await import("../tools/combat-five.mjs")
    const withWall=[block(0,"EETP","EPTN"), block(4,"EPPP","EETP")]
    const bare=[seal({...block(0,"PTNPEPPE","EPNEPEPP"),preset:"y"})]
    const rows=wallEffects(withWall,bare)
    assert.equal(rows.length,11)
    assert.equal(rows[0].n,8)
    assert.equal(rows[0].gain,2)
    assert.equal(rows[0].loss,1)
    assert.equal(rows[0].delta,.125)
    assert.equal(rows[1].delta,0)
    assert.throws(()=>wallEffects(withWall,[seal({...bare[0],seed:"wrong"})]))
    assert.throws(()=>wallEffects(withWall,[seal({...bare[0],runtime:"other"})]))
    assert.throws(()=>wallEffects([withWall[0]],bare))
    assert.throws(()=>wallEffects(withWall,[seal({...bare[0],start:1})]))
})

test("comparison rejects repeated, missing, mismatched or corrupted series",()=>{
    const a=block(0,"EP","PE"),b=block(2,"EE","PE")
    assert.equal(summarize([a,b])[0].n,4)
    for(const bad of [a,{...b,start:3},{...b,seed:"different"},{...b,preset:"different"},{...b,version:"different"},{...b,runtime:"different"},
        {...b,rows:b.rows.slice(1)},block(2,"EE","EPV"),block(2,"EE","PX")])
        assert.throws(()=>summarize([a,seal(bad)]))
})

test("the five-on-five runner uses the panel import, the same run index, a fixed party and real outcomes",()=>{
    const raw=duel(),p=readFive(raw),before=JSON.stringify(p)
    const first=measure(p,0,2)
    const second=measure(p,2,1)
    assert.equal(JSON.stringify(p),before)
    assert.match(first.runtime,/^[0-9a-f]{64}$/)
    assert.equal(first.runtime,second.runtime)
    assert.match(first.checksum,/^[0-9a-f]{64}$/)
    const changed=structuredClone(first)
    changed.rows[0].outcomes=first.rows[0].outcomes==="PP"?"EE":"PP"
    assert.throws(()=>summarize([changed]))
    const inconsistent=structuredClone(first)
    inconsistent.rows[0].injured=inconsistent.rows[0].attacks+1
    assert.throws(()=>summarize([seal(inconsistent)]))
    assert.deepEqual(summarize([first,second]),summarize([measure(readFive(raw),0,3)]))
    for(const level of [0,5,10]){
        const sim=new EncounterSimulator({...p,options:{...p.options,enemyTacticalIntelligence:level}})
        const ref=sim.runOnce(2)
        assert.equal(second.rows[level].outcomes,ref.winner==="party"?"P":ref.winner==="enemy"?"E":"T")
        assert.equal(second.rows[level].rounds,ref.rounds)
        assert.ok(first.rows[level].attacks>0)
        assert.equal(first.rows[level].afterShot,0)
    }
    const invalid=JSON.parse(raw)
    const missing=JSON.parse(raw)
    missing.combatants[3].start=false
    assert.throws(()=>readFive(JSON.stringify(missing)))
    const dead=JSON.parse(raw)
    dead.combatants[9].currentHP=0
    assert.throws(()=>readFive(JSON.stringify(dead)))
    invalid.combatants.pop()
    assert.throws(()=>readFive(JSON.stringify(invalid)))
    assert.throws(()=>measure(p,-2,3))
    assert.throws(()=>measure(p,0,0))
})

test("both teams import five real sheets, cover isolates a wall-only comparison and the bows cost shield AC",
    {skip:!existsSync(packDirectory)},async()=>{
    const {fiveScenes}=await import("../tools/combat-five-scenes.mjs")
    const {open,goblins,control}=await fiveScenes()
    for(const sample of [open,goblins,control]){
        const p=readFive(JSON.stringify(sample))
        assert.deepEqual(p.combatants.filter(t=>t.team==="party").map(t=>t.level),[1,1,1,1,1])
        assert.equal(p.options.maxRounds,10)
        assert.equal(p.options.useDeathSaves,false)
        assert.equal(p.options.useTacticalVariance,true)
        assert.equal(p.options.useInitiative,true)
        const sim=new EncounterSimulator(p)
        const run=sim.runOnce(0)
        assert.equal(run.party.length,5)
        assert.equal(run.enemies.length,5)
        assert.ok(["party","enemy","timeout"].includes(run.winner))
    }
    assert.deepEqual(open.combatants.filter(t=>t.team==="enemy").map(t=>t.name),["Scout","Scout","Scout","Bandit","Bandit"])
    assert.ok(goblins.scene.walls.length>=3 && goblins.scene.lights.length>0)
    // The short central screen leaves half the square open.
    assert.deepEqual(goblins.scene.walls.map(w=>w.c),[[16,2,16,4],[16,6.5,16,7],[16,11,16,13],[13,5,13,6],[13,9,13,10]])
    const camp=goblins.combatants.filter(t=>t.team==="enemy")
    assert.deepEqual(camp.map(t=>[t.position.x,t.position.y]),[[15,7],[18,4],[16,10],[17,5],[17,9]])
    for (const t of camp)assert.deepEqual(t.position,goblins.scene.tokens.find(e=>e.id===t.id).position)
    const heroes=data=>data.combatants.filter(t=>t.team==="party")
    const fingerprint=data=>createHash("sha256").update(JSON.stringify(heroes(data))).digest("hex")
    assert.equal(fingerprint(goblins),fingerprint(open),"same party including gear and positions")
    assert.ok(goblins.combatants.every(t=>t.senses.darkvision>0 || t.team==="party"))
    assert.equal(control.scene.walls.length,0)
    const withoutWalls=structuredClone(goblins)
    withoutWalls.scene.walls=[]
    withoutWalls.scene.name=control.scene.name
    assert.deepEqual(withoutWalls,control)
    const sim=new EncounterSimulator(readFive(JSON.stringify(goblins)))
    for(const t of sim.combatants.filter(t=>t.team==="enemy")){
        assert.equal(t.name,"Goblin")
        assert.equal(t.AC,13)
        assert.equal(t.maxHP,7)
        assert.equal(t.srd.carriesShield,false)
        assert.equal(t.srd.shieldBonus,0)
        assert.ok(t.srd.monster.nimbleEscape)
        const shot=t.actions.find(a=>a.name==="Shortbow")
        assert.ok(sim.isActionAvailable(shot,sim.options,t))
    }
})

test("a comparison can only attribute the difference to walls for matching sheets, terrain and runs",async()=>{
    const {reportFive}=await import("../tools/combat-five.mjs")
    const open=readFive(duel()),control=structuredClone(open)
    control.scene.name="no walls"
    const goblins=structuredClone(control)
    goblins.scene.name="walls"
    goblins.scene.walls=[{id:"near",c:[350,200,350,400],sight:20,move:20,door:0,ds:0,levels:["base"]}]
    const run=p=>({p,blocks:[measure(p,0,1)]})
    const samples={open:run(open),goblins:run(goblins),control:run(control)}
    const data=reportFive(samples)
    assert.equal(data.scenes.open.rows[5].n,1)
    assert.equal(data.walls.length,11)
    assert.equal(data.scenes.goblins.rows[9].n,data.scenes.control.rows[9].n)
    assert.throws(()=>reportFive({...samples,goblins:{p:goblins,blocks:samples.control.blocks}}))
    assert.throws(()=>reportFive({...samples,control:{p:control,blocks:[measure(control,1,1)]}}))
    const other=structuredClone(control)
    other.combatants[5].AC+=2
    assert.throws(()=>reportFive({...samples,control:run(other)}))
})

test("durations retain unresolved fights and distinguish quiet endings from active timeouts",()=>{
    const quiet=JSON.parse(duel())
    quiet.options.maxRounds=4
    quiet.scene.walls=[{id:"divide",c:[4,0,4,12],move:20,sight:20,light:20,sound:20,door:0,ds:0,levels:["base"]}]
    const sample=readFive(JSON.stringify(quiet))
    const a=measure(sample,0,2)
    for(const r of summarize([a])){
        assert.equal(r.limit,2)
        assert.equal(r.quietLimit,2)
        assert.equal(r.aimSteps,0)
        assert.deepEqual(r.durations,{"4":2})
    }
    const b=structuredClone(a)
    b.rows[1].lengths[0]=3
    assert.throws(()=>summarize([seal(b)]))
    b.rows[1].lengths[0]=4
    b.rows[1].quietLimit=3
    assert.throws(()=>summarize([seal(b)]))
    const open=JSON.parse(duel())
    open.options.maxRounds=4
    for(const t of open.combatants) t.maxHP=t.currentHP=500
    const visible=readFive(JSON.stringify(open))
    const c=measure(visible,0,1),d=measure(visible,1,1)
    for(const r of summarize([c,d])){
        assert.equal(r.limit,2)
        assert.equal(r.quietLimit,0)
        assert.deepEqual(r.durations,{"4":2})
        assert.equal(r.ranged,r.attacks)
        assert.ok(r.ranged>0)
    }
})
