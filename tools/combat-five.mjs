// Reproduce the intelligence comparison using the exact same decoded preset and
// run indices as the simulation window. The CLI never starts a worker or a world.
import {createHash} from "node:crypto"
import {readFileSync,appendFileSync,readdirSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"
import {expectedParticipants,validResult} from "../scripts/combat/run-result.mjs"

const version=JSON.parse(readFileSync(new URL("../module.json",import.meta.url))).version
const hash=input=>createHash("sha256").update(JSON.stringify(input)).digest("hex")
// Version numbers alone cannot detect edits between two local batches.
let cachedRuntime
function runtimeId() {
    if(cachedRuntime)return cachedRuntime
    const scripts=new URL("../scripts/",import.meta.url)
    const digest=createHash("sha256").update(process.versions.node).update(readFileSync(new URL(import.meta.url)))
    const names=readdirSync(scripts,{recursive:true})
        .map(s=>s.replaceAll("\\","/")).filter(s=>s.endsWith(".mjs")).sort()
    for(const name of names)digest.update(name).update(readFileSync(new URL(name,scripts)))
    return cachedRuntime=digest.digest("hex")
}

const positive=n=>Number.isSafeInteger(n) && n>0
function ensure(condition,note="Incompatible or damaged comparison block"){
    if(!condition)throw new Error(note)
}

export function readFive(text) {
    const {combatants,scene,options}=readPreset(text,true)
    ensure(scene?.tokens.length===10 && combatants.length===10 && options?.seed &&
        options.partyTacticalIntelligence===5 && options.enemyTacticalIntelligence===5 &&
        combatants.every(t=>!t.excluded && t.tokenId && t.start && t.currentHP>0 && (t.team==="party"?t.hero:t.team==="enemy")) &&
        combatants.filter(t=>t.team==="party").length===5,"Expected an active 5 vs 5 scene, seed and levels 5/5")
    return {combatants,scene,options}
}

function observe(sim,row) {
    let opened=false,lastActive=0
    const resolve=sim.resolveAttackDamage
    sim.resolveAttackDamage=function(state,actor,target,...args) {
        lastActive=state.round
        // Count aimed attacks, including misses. Neither damage rolls nor
        // action previews identify who the archer decided to shoot.
        if(actor.team==="enemy" && target.team==="party"){
            row.attacks++
            if(args[0]?.tags?.includes("rwak"))row.ranged++
            if(target.currentHP<target.maxHP)row.injured++
            if(!opened){
                const id=target.baseId
                row.first[id]=(row.first[id]??0)+1
                opened=true
            }
        } else if(actor.team==="party" && target.team==="enemy"){
            const cover=state.world.cover(actor,target)
            if(cover>0 && Number.isFinite(cover)) row.covered++
        }
        return resolve.call(this,state,actor,target,...args)
    }
    const emit=sim.emit
    sim.emit=function(state,type,actor,data){
        if(type==="move" || type==="action" || type==="damage" || type==="shot" || type==="heal")lastActive=state.round
        if(actor?.team==="enemy"){
            if(type==="hide")row.hides++
            if(type==="move" && state.turn?.actor===actor && !data?.teleport){
                if(state.turn.shot)row.afterShot++
                else if(state.turn.aimedShot)row.aimSteps++
            }
            if(type==="disengage")row.escapes++
        }
        return emit.call(this,state,type,actor,data)
    }
    return ()=>{
        const last=lastActive
        lastActive=0
        opened=false
        return last
    }
}

const counters=["rounds","attacks","injured","hides","escapes","covered","afterShot","aimSteps","ranged","quietLimit"]
function fresh(){
    return {first:{},...Object.fromEntries(counters.map(k=>[k,0]))}
}
const outcome=r=>r.winnerReason==="bothSidesOut" ? "B" :
    ({party:"P",enemy:"E",timeout:"T",noContact:"N"})[r.winner]

export function measure(p,start,n) {
    ensure(Number.isSafeInteger(start) && start>=0 && positive(n) && start+n<=100000,"Invalid index range")
    const preset=hash(p),seed=p.options.seed
    const rows=Array.from({length:11},(_,level)=>{
        const options={...p.options,enemyTacticalIntelligence:level,showDebugRun:false,showDecisionReasons:false}
        const sim=new EncounterSimulator({...p,options})
        const expected=expectedParticipants(sim)
        const row={...fresh(),outcomes:"",lengths:[]}
        const endRun=observe(sim,row)
        for(let i=start;i<start+n;i++){
            const result=sim.runOnce(i)
            const last=endRun()
            ensure(validResult(result,options.maxRounds??sim.options.maxRounds,expected),"Invalid result at "+level+"/"+i)
            const code=outcome(result)
            row.outcomes+=code
            row.lengths.push(result.rounds)
            if(code==="T" && result.rounds-last>=3)row.quietLimit++
            row.rounds+=result.rounds
        }
        return row
    })
    ensure(preset===hash(p),"Source preset changed")
    const block={version,runtime:runtimeId(),preset,seed,start,rows}
    return {...block,checksum:hash(block)}
}

// Wilson interval for a win rate. Paired changes below have a separate SE.
function interval(wins,n){
    const z=1.959964,p=wins/n,a=z*z/n
    const spread=z*Math.sqrt((p*(1-p)+a/4)/n)
    return [(p+a/2-spread)/(1+a),(p+a/2+spread)/(1+a)]
}

export function summarize(blocks) {
    ensure(blocks.length>0)
    const ref=blocks[0]
    let next=ref.start
    const totals=Array.from({length:11},(_,level)=>({level,...fresh(),durations:{},n:0,enemy:0,party:0,limit:0,both:0,noContact:0,gain:0,loss:0}))
    for(const block of blocks) {
        const {checksum,...payload}=block
        ensure(checksum===hash(payload),"Damaged comparison block")
        const n=block.rows?.[0]?.outcomes?.length
        ensure(positive(n) && Number.isSafeInteger(next) && next>=0 && next===block.start && next+n<=100000 &&
            ref.runtime && ref.runtime===block.runtime && ref.version && ref.version===block.version && ref.preset && ref.preset===block.preset &&
            ref.seed && ref.seed===block.seed && block.rows.length===11)
        next+=n
        for(const [level,row] of block.rows.entries()){
            const prev=block.rows[level-1]?.outcomes,total=totals[level]
            ensure(typeof row.outcomes==="string" && row.outcomes.length===n && !/[^EPTBN]/.test(row.outcomes))
            total.n+=n
            for(const field of counters){
                ensure(Number.isSafeInteger(row[field]) && row[field]>=0)
                total[field]+=row[field]
            }
            ensure(Array.isArray(row.lengths) && row.lengths.length===n && row.ranged<=row.attacks)
            ensure(row.injured<=row.attacks && Object.values(row.first).reduce((a,b)=>a+b,0)<=Math.min(n,row.attacks))
            for(const [key,value] of Object.entries(row.first)){
                ensure(positive(value) && !Object.hasOwn(Object.prototype,key))
                total.first[key]=(total.first[key]??0)+value
            }
            let rounds=0,possibleQuiet=0
            for(let i=0;i<n;i++){
                const code=row.outcomes[i],length=row.lengths[i]
                ensure(Number.isSafeInteger(length) && length>=0)
                rounds+=length
                if(code==="T" && length>=3)possibleQuiet++
                total.durations[length]=(total.durations[length]??0)+1
                total[({E:"enemy",P:"party",T:"limit",B:"both",N:"noContact"})[code]]++
                if(!prev)continue
                if(code==="E" && prev[i]!=="E")total.gain++
                if(code!=="E" && prev[i]==="E")total.loss++
            }
            ensure(rounds===row.rounds && row.quietLimit<=possibleQuiet)
        }
    }
    for(const r of totals){
        const {n}=r
        r.interval=interval(r.enemy,n)
        r.partyInterval=interval(r.party,n)
        if(r.level)pairedChange(r,2.807034)
    }
    return totals
}

// Differences in paired win indicators are -1, 0 or 1. Normal
// approximation with a two-sided Bonferroni correction per family.
function pairedChange(r,z) {
    const {n,gain,loss}=r
    r.delta=(gain-loss)/n
    const se=Math.sqrt(Math.max(0,(gain+loss)/n-r.delta**2)/Math.max(1,n-1))
    const width=gain+loss>=40 && se>0 ? z*se : 2
    r.low=Math.max(-1,r.delta-width)
    r.high=Math.min(1,r.delta+width)
    r.confirmed=r.low>0
    return r
}

// Same battle indices, identical seed. Pair across scenes rather than
// between levels. Different block boundaries never break a matched pair.
export function wallEffects(walls,control) {
    const rows=summarize(walls),bare=summarize(control)
    const a=walls[0],b=control[0]
    ensure(a.start===b.start && rows[0].n===bare[0].n && a.seed===b.seed &&
        a.runtime===b.runtime && a.version===b.version && a.preset!==b.preset)
    return rows.map(({level,n})=>{
        const results=blocks=>blocks.map(t=>t.rows[level].outcomes).join("")
        const x=results(walls),y=results(control)
        let gain=0,loss=0
        for(let i=0;i<n;i++){
            if(x[i]==="E" && y[i]!=="E")gain++
            if(x[i]!=="E" && y[i]==="E")loss++
        }
        return pairedChange({level,n,gain,loss},2.837597)
    })
}

// A paired difference is only attributable to walls after verifying
// both decoded snapshots and binding each run file to its own input.
export function reportFive(samples) {
    const {open,goblins,control}=samples
    const camp=goblins.p
    const stripped={...camp,scene:{...camp.scene,name:control.p.scene.name,walls:[]}}
    ensure(camp.scene.walls.length>0 && hash(stripped)===hash(control.p),"Control differs by more than walls")
    const party=p=>p.combatants.filter(t=>t.team==="party")
    ensure(hash(party(open.p))===hash(party(camp)) && hash(open.p.options)===hash(camp.options),
        "The heroes or settings differ")
    const runtime=runtimeId(),scenes={}
    for (const [name,{p,blocks}] of Object.entries(samples)){
        const rows=summarize(blocks),first=blocks[0]
        ensure(first.start===0 && first.preset===hash(p) && first.runtime===runtime &&
            first.version===version && first.seed===p.options.seed,"Run file does not match "+name)
        scenes[name]={preset:first.preset,rows}
    }
    return {version,node:process.versions.node,runtime,seed:camp.options.seed,scenes,
        walls:wallEffects(goblins.blocks,control.blocks)}
}

function readBlocks(path) {
    return readFileSync(path,"utf8").trim().split("\n").map(line=>JSON.parse(line))
}

function reportCLI(inputs,results) {
    ensure(inputs && results,"Usage: combat-five.mjs --report input-directory results-directory")
    const samples={}
    for(const name of ["open","goblins","control"]) samples[name]={
        p:readFive(readFileSync(join(inputs,name+".json"),"utf8")),
        blocks:readBlocks(join(results,name+".ndjson"))
    }
    const report=reportFive(samples)
    writeFileSync(join(results,"results.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"})
    for(const [name,{rows}] of Object.entries(report.scenes)) {
        const {n,enemy,party,limit}=rows[5]
        console.log(name,n,enemy,party,limit,"confirmed",rows.filter(row=>row.confirmed).length)
    }
}

function runCLI(input,dest,count,step="100") {
    if(input==="--report")return reportCLI(dest,count)
    ensure(input && dest && positive(+count) && +count<=100000 && positive(+step),"Usage: combat-five.mjs preset.json output.ndjson N [blockSize]")
    const p=readFive(readFileSync(input,"utf8"))
    let blocks=[]
    try { blocks=readBlocks(dest) }
    catch(e) { if(e.code!=="ENOENT")throw e }
    const done=blocks.length ? summarize(blocks)[0].n : 0
    if(done) ensure(blocks[0].start===0 && done<=+count && blocks[0].version===version && blocks[0].runtime===runtimeId() &&
        blocks[0].preset===hash(p) && blocks[0].seed===p.options.seed,"Different benchmark, use a fresh output")
    for(let start=done;start<+count;start+=+step){
        const block=measure(p,start,Math.min(+step,count-start))
        appendFileSync(dest,JSON.stringify(block)+"\n")
        blocks.push(block)
    }
    const percent=x=>(x*100).toFixed(2)
    for(const r of summarize(blocks))console.log(r.level,r.enemy+"/"+r.n,percent(r.enemy/r.n)+"%",
        "limits",r.limit,"mean rounds",(r.rounds/r.n).toFixed(2),r.level ?
        "change "+percent(r.delta)+" ["+percent(r.low)+", "+percent(r.high)+"]":"")
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)runCLI(...process.argv.slice(2))
