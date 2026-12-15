import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {batch} from "../tools/party-progression-runs.mjs"
import {summarize,compare} from "../tools/party-progression-summary.mjs"

const skill={id:"cleric",key:"bless"}
const turn=[1,"cleric-0","turn","opening"]
const cast=(key,slot="action")=>[1,"cleric-0","pay",key,slot,1]
const use=cast("bless"),hit=cast("guiding-bolt")
const fight=(outcome,events)=>({outcome,events,party:[],rounds:1})

test("separate actual uses, earlier divergences, targeting and paid substitutions from later differences",()=>{
    const full=[fight("P",[turn,use]),fight("T",[turn,use]),fight("E",[turn]),fight("N",[turn,hit])]
    const off=[fight("T",[turn,hit]),fight("P",[turn,[1,"cleric-0","move",1,2],hit]),
        fight("E",[turn]),fight("B",[turn,cast("healing-word","bonus")])]
    const result=compare(full,off,skill)
    assert.deepEqual(result.paired,{n:4,gain:1,loss:1,delta:0,interval:null})
    assert.equal(result.used,2)
    assert.equal(result.uses,2)
    assert.equal(result.roundOne,2)
    assert.equal(result.different,3)
    assert.deepEqual(result.replacements,{"guiding-bolt":1})
    assert.equal(result.direct,1)
    assert.equal(result.examples[0].index,0)
    assert.deepEqual(result.before.counts,{P:1,T:1,E:1,N:1,B:0})
    assert.deepEqual(result.after.counts,{P:1,T:1,E:1,N:0,B:1})
    assert.throws(()=>compare(full,full,skill))
    assert.throws(()=>compare(full,off.slice(1),skill))
})

test("a landed passive is distinct from a choice and a second target is not another cast",()=>{
    const aim=[1,"rogue-0","aim","Rapier","npc0-0"]
    const rider=[1,"rogue-0","rider","sneak-attack","npc0-0"]
    const a=[fight("P",[aim,rider])],b=[fight("E",[[...aim.slice(0,-1),"npc1-0"]])]
    const pair=compare(a,b,{id:"rogue",key:"sneak-attack"})
    assert.equal(pair.uses,1)
    assert.equal(pair.direct,0)
    assert.equal(pair.first.target,1)
    const summary=summarize([fight("P",[turn,use,aim,aim])])
    assert.equal(summary.uses["cleric/bless"],1)
    assert.equal(summary.slots["cleric/1"],1)
    assert.equal(summary.aims["rogue/npc0-0"],2)
})

test("a level-one replay tracks actual HP, slot use, attempts and the alternative on the first turn",()=>{
    const raw=JSON.parse(readFileSync(new URL("../docs/combat-five/open.json",import.meta.url)))
    const block=batch(raw,{iq:5,omit:[skill]},12,1)
    const [[a,b]]=block.rows
    const info=summarize([a])
    assert.equal(info.counts.P,1)
    assert.equal(info.rounds,4)
    assert.equal(info.slots["cleric/1"],2)
    assert.equal(info.uses["cleric/bless"],1)
    assert.equal(info.uses["cleric/healing-word"],1)
    assert.equal(info.heals["cleric/fighter-0"],8)
    assert.equal(info.heroes.cleric.healed,8)
    assert.equal(info.heroes.fighter.drops,0)
    const [[loss]]=batch(raw,{iq:5,omit:[]},0,1).rows
    assert.equal(summarize([loss]).heroes.fighter.drops,1)
    assert.equal(info.firstRound["wizard/magic-missile"],1)
    const pair=compare([a],[b],skill)
    assert.equal(pair.used,1)
    assert.equal(pair.uses,1)
    assert.equal(pair.examples[0].index,0)
})

test("each step of the level-one sequence restores exactly one ability without a change of scene, IQ or slots",async()=>{
    const {chain}=await import("../tools/party-progression-chain.mjs")
    const {makeVariant}=await import("../tools/party-progression.mjs")
    const raw=JSON.parse(readFileSync(new URL("../docs/combat-five/goblins.json",import.meta.url)))
    const variants=chain(raw,5)
    assert.deepEqual(variants.map(v=>v.added?.key??null),
        [null,"second-wind","sneak-attack","magic-missile","healing-word","bless"])
    for(const [i,row] of variants.entries()){
        if(!i)continue
        assert.deepEqual(makeVariant(row.preset,5,row.added),variants[i-1].preset)
        assert.deepEqual(row.preset.scene,raw.scene)
        assert.deepEqual(row.preset.combatants.map(a=>a.spellSlots),raw.combatants.map(a=>a.spellSlots))
        assert.equal(row.preset.options.seed,"party-increments:01")
    }
    assert.notEqual(raw.options.seed,"party-increments:01")
})

test("the cumulative study rejects missing levels, verifies every stored index, and replays a pair",async t=>{
    const {studySteps}=await import("../tools/party-progression-chain.mjs")
    const {mkdtempDisposableSync,writeFileSync,readFileSync,mkdirSync}=await import("node:fs")
    const {join}=await import("node:path")
    const {tmpdir}=await import("node:os")
    const temp=mkdtempDisposableSync(join(tmpdir(),"rebreya-steps-"))
    t.after(()=>temp.remove())
    const dir=temp.path
    mkdirSync(join(dir,"inputs"))
    const raw=JSON.parse(readFileSync(new URL("../docs/combat-five/open.json",import.meta.url)))
    const save=()=>writeFileSync(join(dir,"inputs","open.json"),JSON.stringify(raw))
    save()
    assert.throws(()=>studySteps(dir,"open",1,0))
    const first=studySteps(dir,"open",1,2)
    assert.equal(first.steps.length,6)
    assert.ok(first.steps.every(a=>a.info.n===2))
    assert.equal(first.steps[0].pair,null)
    for(const [i,item]of first.steps.entries()){
        if(i===0)continue
        assert.equal(item.pair.paired.n,2)
        assert.equal(item.pair.paired.interval,null)
        assert.deepEqual(item.pair.before.counts,item.info.counts)
        assert.deepEqual(item.pair.after.counts,first.steps[i-1].info.counts)
        const p=JSON.parse(readFileSync(join(dir,"chain",item.path)))
        assert.equal(p.options.seed,"party-increments:01")
    }
    assert.deepEqual(studySteps(dir,"open",1,2),first)
    raw.combatants[0].maxHP++
    save()
    assert.throws(()=>studySteps(dir,"open",1,2))
})

test("a changed runtime cannot leave a newly computed block in a partial study",async t=>{
    const {runJob}=await import("../tools/party-progression-runs.mjs")
    const {mkdtempDisposableSync,writeFileSync,mkdirSync,existsSync}=await import("node:fs")
    const {join}=await import("node:path")
    const {tmpdir}=await import("node:os")
    const temp=mkdtempDisposableSync(join(tmpdir(),"rebreya-resume-"))
    t.after(()=>temp.remove())
    const dir=temp.path
    mkdirSync(join(dir,"inputs"))
    writeFileSync(join(dir,"inputs","open.json"),readFileSync(new URL("../docs/combat-five/open.json",import.meta.url)))
    const task={preset:"open",iq:5,omit:[],start:0,count:1,step:1}
    const {version,runtime}=runJob(dir,task)
    const manifest=join(dir,"runtime.json")
    assert.deepEqual(JSON.parse(readFileSync(manifest)),{version,runtime})
    const prior=readFileSync(join(dir,"runs","open","iq5","0.json.gz"))
    for(const wrong of [{version:"older",runtime},{version,runtime:"older"}]){
        writeFileSync(manifest,JSON.stringify(wrong))
        assert.throws(()=>runJob(dir,{...task,iq:4}),/runtime/i)
        assert.equal(existsSync(join(dir,"runs","open","iq4")),false)
        assert.deepEqual(readFileSync(join(dir,"runs","open","iq5","0.json.gz")),prior)
    }
    writeFileSync(manifest,JSON.stringify({version,runtime}))
    assert.equal(runJob(dir,task).newRuns,0)
    assert.equal(runJob(dir,{...task,iq:4}).newRuns,1)
})
