import {createHash} from "node:crypto"
import {mkdirSync,readFileSync,readdirSync,writeFileSync,renameSync,existsSync} from "node:fs"
import {join} from "node:path"
import {pathToFileURL} from "node:url"
import {gzipSync,gunzipSync} from "node:zlib"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"
import {expectedParticipants,validResult} from "../scripts/combat/run-result.mjs"
import {makeVariant} from "./party-progression.mjs"
import {observeRun} from "./party-progression-observer.mjs"

const hash=input=>createHash("sha256").update(JSON.stringify(input)).digest("hex")
const version=JSON.parse(readFileSync(new URL("../module.json",import.meta.url))).version
const outcome=r=>r.winnerReason==="bothSidesOut"?"B":
    ({party:"P",enemy:"E",timeout:"T",noContact:"N"})[r.winner]
function check(value,reason="Corrupt or incompatible progression block"){
    if(!value)throw Error(reason)
}
function runtimeId(){
    const digest=createHash("sha256").update(process.versions.node)
    const scripts=new URL("../scripts/",import.meta.url)
    const names=readdirSync(scripts,{recursive:true}).map(n=>n.replaceAll("\\","/"))
        .filter(n=>n.endsWith(".mjs")).sort()
    for(const name of names)digest.update(name).update(readFileSync(new URL(name,scripts)))
    for(const name of ["party-progression","party-progression-observer","party-progression-runs"])
        digest.update(readFileSync(new URL("./"+name+".mjs",import.meta.url)))
    return digest.digest("hex")
}
const runtime=runtimeId()
function bounds(start,n){
    check(Number.isSafeInteger(start) && start>=0 && Number.isSafeInteger(n) && n>0 &&
        start+n<=100000,"Invalid index range")
}

function prepare(raw,{iq,omit}){
    check(Array.isArray(omit) && new Set(omit.map(({id,key})=>id+"/"+key)).size===omit.length,
        "Expected distinct omissions")
    const variants=[null,...omit].map(off=>makeVariant(raw,iq,off))
    const meta={version,runtime,node:process.versions.node,preset:hash(raw),seed:raw.options.seed,
        iq,enemy:raw.options.enemyTacticalIntelligence,omit,inputs:variants.map(hash)}
    return {meta,variants}
}

function sampler(variant,off){
    const input=readPreset(JSON.stringify(variant),true),before=hash(input)
    const sim=new EncounterSimulator(input)
    const expected=expectedParticipants(sim),run=observeRun(sim)
    return {
        roll(index){
            const {result,events}=run(index)
            check(validResult(result,input.options.maxRounds,expected) && outcome(result),"Invalid fight "+index)
            if(off)check(!events.some(t=>t[1]===off.id+"-0" && ["pay","pool","rider"].includes(t[2]) &&
                t[3]===off.key),"Omitted ability activated")
            const party=result.party.map(a=>[a.baseId,a.turns,a.damageDealt,a.healingDone,a.firstDropRound,
                a.resourcesUsed,a.resourceUses,a.actionUses])
            return {outcome:outcome(result),rounds:result.rounds,party,events}
        },
        verify(){check(hash(input)===before,"Input mutated during fight")}
    }
}

function series(raw,config){
    const {meta,variants}=prepare(raw,config)
    const players=variants.map((v,i)=>sampler(v,config.omit[i-1]))
    return (start,n)=>{
        bounds(start,n)
        const rows=Array.from({length:n},(_,i)=>players.map(p=>p.roll(start+i)))
        players.forEach(p=>p.verify())
        const body={meta,start,rows}
        return {...body,checksum:hash(body)}
    }
}

export function batch(raw,config,start,n){
    bounds(start,n)
    return series(raw,config)(start,n)
}

function validate(block,meta,start){
    const {checksum,...body}=block
    check(body.start===start && body.rows?.length && hash(body.meta)===hash(meta) && hash(body)===checksum)
    for(const group of body.rows)check(group.length===meta.inputs.length)
    return body.rows.length
}

export function verifyBlocks(raw,config,blocks,start,n){
    bounds(start,n)
    const {meta}=prepare(raw,config)
    let next=start
    for(const block of blocks)next+=validate(block,meta,next)
    check(next===start+n)
    return next-start
}

// Win rate of left minus right on matched indices. Limit/other outcomes
// remain in the denominator. With very few switches, show the counts only.
export function paired(left,right,z=1.959964){
    const n=left.length
    check(n && n===right.length && /^[PETBN]+$/.test(left+right),"Invalid outcome vectors")
    let gain=0,loss=0
    for(let i=0;i<n;i++){
        if(left[i]==="P" && right[i]!=="P")gain++
        if(right[i]==="P" && left[i]!=="P")loss++
    }
    const delta=(gain-loss)/n
    let interval=null
    if(gain+loss>=40){
        const spread=z*Math.sqrt(((gain+loss)/n-delta**2)/(n-1))
        interval=[Math.max(-1,delta-spread),Math.min(1,delta+spread)]
    }
    return {n,gain,loss,delta,interval}
}

// Each job has a fixed range and a fixed list of omissions. Store the full
// group only once per index. Resume only after validating every existing row.
export function runJob(folder,{preset,iq,omit,start,count,step}){
    bounds(start,count)
    check(/^[a-z0-9-]+$/.test(preset) && Number.isInteger(step) && step>0 && step<=50,"Invalid job")
    const raw=JSON.parse(readFileSync(join(folder,"inputs",preset+".json")))
    const config={iq,omit},meta=prepare(raw,config).meta
    // Pin the engine before writing even the first block. A previous job
    // may have been interrupted before the launcher received its result.
    const manifest=join(folder,"runtime.json")
    if(existsSync(manifest)){
        const prior=JSON.parse(readFileSync(manifest))
        check(prior?.version===version && prior.runtime===runtime,"Incompatible progression runtime")
    }else writeFileSync(manifest,JSON.stringify({version,runtime})+"\n",{flag:"wx"})
    const dir=join(folder,"runs",preset,"iq"+iq)
    mkdirSync(dir,{recursive:true})
    let run,newRuns=0
    for(let i=start;i<start+count;i+=step){
        const n=Math.min(step,start+count-i),file=join(dir,i+".json.gz")
        if(!existsSync(file)){
            run??=series(raw,config)
            const block=run(i,n)
            writeFileSync(file+".part",gzipSync(JSON.stringify(block),{level:2}))
            renameSync(file+".part",file)
            newRuns+=n*meta.inputs.length
        }
        check(validate(JSON.parse(gunzipSync(readFileSync(file))),meta,i)===n)
    }
    return {newRuns,total:count*meta.inputs.length,version,runtime}
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
    const [folder,index]=process.argv.slice(2)
    const jobs=JSON.parse(readFileSync(join(folder,"jobs.json")))
    console.log(JSON.stringify(runJob(folder,jobs[Number(index)])))
}
