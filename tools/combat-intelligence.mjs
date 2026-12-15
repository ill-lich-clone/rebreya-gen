// Diagnostic only. No live documents, workers, changes to the dice or scripted moves.
import {isDeepStrictEqual} from "node:util"
import {pathToFileURL} from "node:url"
import {createHash} from "node:crypto"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {readFileSync,readdirSync} from "node:fs"
import {join} from "node:path"
import {gzipSync,gunzipSync} from "node:zlib"

const moves=new Set(["action","door","move","shield","aggressive","dash","dodge","hide","disengage","counter"])
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex")

export function traceDecisions(snapshot,team,level,variance,index=0) {
    if (!snapshot.options.seed) throw Error("A shared seed is required")
    const options={...snapshot.options,[team+"TacticalIntelligence"]:level,useTacticalVariance:variance,
        showDebugRun:true,showDecisionReasons:false}
    const sim=new EncounterSimulator({...snapshot,options})
    const trace=[],emit=sim.emit
    let comparisons=0
    const choose=sim.chooseAction
    sim.chooseAction=function(...args) {
        comparisons++
        return choose.apply(this,args)
    }
    const targetChoice=(state,actor,action,targetId)=>{
        trace.push({team:actor.team,event:{type:"target",round:state.round,actorId:actor.id,
            name:action.name,actionId:action.id,targetId}})
    }
    let healing
    const heal=sim.resolveHealing
    sim.resolveHealing=function(state,actor,action,...args) {
        const previous=healing
        healing=action
        try {return heal.call(this,state,actor,action,...args)}
        finally {healing=previous}
    }
    sim.emit=function(s,type,actor,data){
        const event=emit.call(this,s,type,actor,data)
        // Area spells finish writing their actual target after reactions.
        if(moves.has(type))trace.push({team:actor?.team,event})
        if(healing && type==="heal")targetChoice(s,actor,healing,event.targetId)
        return event
    }
    const effects=sim.chooseEffectTargets
    sim.chooseEffectTargets=function(state,actor,action,...args) {
        const targets=effects.call(this,state,actor,action,...args)
        for(const target of targets)targetChoice(state,actor,action,target.id)
        return targets
    }
    // Replay damage alone misses both failed attacks and saves for no damage.
    for (const method of ["resolveAttackDamage","resolveSaveDamage","applyDamage"]) {
        const resolve=sim[method]
        sim[method]=function(state,actor,target,action,...args) {
            if(method!=="applyDamage" || action?.type==="damage")targetChoice(state,actor,action,target.id)
            return resolve.call(this,state,actor,target,action,...args)
        }
    }
    const r=sim.runOnce(index)
    const hp=t=>[t.id,t.currentHP]
    return {winner:r.winner,rounds:r.rounds,comparisons,health:[...r.party.map(hp),...r.enemies.map(hp)],
        decisions:trace.map(({team,event:e})=>{
            const row={round:e.round,team,actorId:e.actorId,type:e.type}
            if(e.type==="move")row.position=[e.position?.x,e.position?.y,e.position?.elevation,e.position?.levelId]
            else if(e.type==="door")Object.assign(row,{doorId:e.doorId,open:e.open})
            else Object.assign(row,{name:e.name??e.action,actionId:e.actionId,targetId:e.targetId,slot:e.slot})
            return row
        })}
}

export function firstDecisionDifference(a,b,team) {
    const left=a.decisions,right=b.decisions
    for(let i=0;i<Math.max(left.length,right.length);i++) {
        const before=left[i],after=right[i]
        if(isDeepStrictEqual(before,after)) continue
        // Conservative attribution. A different actor appearing first can
        // result from a skipped move; do not count it as a better decision.
        const direct=before?.team===team && after?.team===team && before.actorId===after.actorId &&
            before.round===after.round
        return {direct,before,after}
    }
    return null
}

// Keep the pack reader out of the measurement loop. A directory of
// unmodified medium presets also works when Foundry is not installed.
export async function mediumInputs(directory,filter,wide) {
    const rows=[]
    const include=label=>label.startsWith(filter) && (wide || filter || /\/(0\/open|1\/door|2\/dark)$/.test(label))
    if(directory) {
        const seen=new Set()
        for(const file of readdirSync(directory).sort()) {
            const parts=/^(.+)-lvl\d+-group([1-9]\d*)-(open|dark|door)\.json$/.exec(file)
            if(!parts)continue
            const label=[parts[1],Number(parts[2])-1,parts[3]].join("/")
            if(!include(label))continue
            if(seen.has(label))throw Error("Duplicate medium preset "+label)
            seen.add(label)
            rows.push({label,load:()=>JSON.parse(readFileSync(join(directory,file),"utf8"))})
        }
    } else {
        const {exerciseMedium,mediumPreset}=await import("./combat-medium.mjs")
        const results=await exerciseMedium({profile:"window",trial:true,filter,inspect:(row,_initial,snapshot)=>{
            if(!include(row.label))return
            const data=gzipSync(JSON.stringify(mediumPreset(row,snapshot)),{level:1})
            rows.push({label:row.label,load:()=>JSON.parse(gunzipSync(data).toString())})
        }})
        const failed=results.filter(r=>r.issues.length).map(r=>[r.label,r.issues])
        if(failed.length)throw Error("Invalid examples "+JSON.stringify(failed.slice(0,5)))
    }
    if(!rows.length)throw Error("No matching medium presets for "+filter)
    return rows
}

export async function auditIntelligence({wide=false,repeats=1,filter="",directory}={}) {
    if(!Number.isInteger(repeats) || repeats<1 || repeats>20)throw Error("Expected 1 to 20 runs per position")
    const groups=[],examples=[]
    let cases=0,ms=0,comparisons=0,positions=0
    for(const team of ["party","enemy"])for(const variance of [false,true]) {
        const pairs=Array.from({length:11},(_,i)=>({from:i===10?0:i,to:i===10?10:i+1,direct:0,other:0,results:0,winners:0,wonBefore:0,wonAfter:0,unexplained:0}))
        groups.push({team,variance,pairs})
    }
    for (const {label,load} of await mediumInputs(directory,filter,wide)) {
        const snapshot=load()
        if(snapshot.options?.seed!=="medium:"+label+":1")throw Error("Unexpected seed for "+label)
        const original=digest(snapshot)
        for(let index=0;index<repeats;index++) {
            positions++
            for(const {team,variance,pairs} of groups) {
                const began=performance.now()
                const series=[]
                for(let level=0;level<=10;level++) {
                    const run=traceDecisions(snapshot,team,level,variance,index)
                    comparisons+=run.comparisons
                    series.push(run)
                    cases++
                }
                ms+=performance.now()-began
                for(const pair of pairs) {
                    const {from,to}=pair
                    const a=series[from],b=series[to]
                    const diff=firstDecisionDifference(a,b,team)
                    if(diff) {
                        pair[diff.direct?"direct":"other"]++
                        if(diff.direct)examples.push({label,index,team,variance,from,to,...diff})
                    }
                    if(a.winner===team)pair.wonBefore++
                    if(b.winner===team)pair.wonAfter++
                    if(a.winner!==b.winner)pair.winners++
                    if(a.rounds!==b.rounds || a.winner!==b.winner || !isDeepStrictEqual(a.health,b.health)) {
                        pair.results++
                        if(!diff)pair.unexplained++
                    }
                }
            }
        }
        if(original!==digest(snapshot))throw Error("Mutated snapshot "+label)
    }
    return {cases,positions,ms:Math.round(ms),comparisons,groups,examples}
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [subset="sample",repeats="1",directory]=process.argv.slice(2)
    const report=await auditIntelligence({directory,wide:subset==="all",repeats:Number(repeats),
        filter:subset==="sample" || subset==="all" ? "" : subset})
    console.log(JSON.stringify(report))
}
