// Independent first-level sequence. The larger study removes one choice
// from the full party. Here each stage restores one choice to the last party.
import assert from "node:assert/strict"
import {readFileSync,writeFileSync,existsSync,mkdirSync} from "node:fs"
import {join} from "node:path"
import {gzipSync,gunzipSync} from "node:zlib"
import {pathToFileURL} from "node:url"
import {readPreset} from "../scripts/combat/preset.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {makeVariant} from "./party-progression.mjs"
import {batch,verifyBlocks} from "./party-progression-runs.mjs"
import {compare,summarize} from "./party-progression-summary.mjs"

const order=[{id:"fighter",key:"second-wind"},{id:"rogue",key:"sneak-attack"},
    {id:"wizard",key:"magic-missile"},{id:"cleric",key:"healing-word"},{id:"cleric",key:"bless"}]

export function chain(raw,iq){
    assert.equal(raw.combatants.find(a=>a.id==="fighter")?.srd.classes.fighter,1)
    let preset=makeVariant(raw,iq)
    preset.options.seed="party-increments:01"
    const steps=[]
    for(const added of order.toReversed()){
        steps.unshift({added,preset})
        preset=makeVariant(preset,iq,added)
    }
    return [{added:null,preset},...steps]
}

function checkReplay(preset,index,row){
    const data=readPreset(JSON.stringify(preset),true)
    data.options.showDebugRun=true
    data.options.showDecisionReasons=true
    const result=new EncounterSimulator(data).runOnce(index)
    const outcome=result.winnerReason==="bothSidesOut"?"B":
        ({party:"P",enemy:"E",timeout:"T",noContact:"N"})[result.winner]
    assert.equal(outcome,row.outcome)
    assert.equal(result.rounds,row.rounds)
    const party=result.party.map(a=>[a.baseId,a.turns,a.damageDealt,a.healingDone,a.firstDropRound,
        a.resourcesUsed,a.resourceUses,a.actionUses])
    assert.deepEqual(JSON.parse(JSON.stringify(party)),row.party)
}
export function studySteps(folder,scene,iq,n=100){
    assert.ok(["open","goblins"].includes(scene) && Number.isInteger(n) && n>=1 && n<=100)
    const input=JSON.parse(readFileSync(join(folder,"inputs",scene+".json")))
    const prefix=scene+"/iq-"+iq
    const out=join(folder,"chain",prefix)
    const config={iq,omit:[]}
    const steps=[]
    let previous
    for(const [k,{preset,added}] of chain(input,iq).entries()){
        const name=k+"-"+(added?.key??"baseline")
        const subdir=join(out,name)
        mkdirSync(subdir,{recursive:true})
        const path=prefix+"/"+name+".json"
        const file=join(folder,"chain",path)
        if(!existsSync(file))writeFileSync(file,JSON.stringify(preset)+"\n",{flag:"wx"})
        const saved=JSON.parse(readFileSync(file))
        assert.deepEqual(saved,preset)
        const rows=[]
        for(let start=0;start<n;start+=20){
            const count=Math.min(20,n-start)
            const f=join(subdir,start+".json.gz")
            if(!existsSync(f)){
                const bytes=JSON.stringify(batch(preset,config,start,count))
                writeFileSync(f,gzipSync(bytes,{level:2}),{flag:"wx"})
            }
            const block=JSON.parse(gunzipSync(readFileSync(f)))
            verifyBlocks(preset,config,[block],start,count)
            rows.push(...block.rows.map(group=>group[0]))
        }
        const info=summarize(rows)
        for(const {id,key} of order.slice(k))assert.ok(!info.uses[id+"/"+key],"Inactive ability was paid")
        const pair=previous?compare(rows,previous,added):null
        if(pair)pair.paired.interval=null
        const index=pair?.examples[0]?.index??0
        checkReplay(saved,index,rows[index])
        if(previous)checkReplay(JSON.parse(readFileSync(join(folder,"chain",steps.at(-1).path))),index,previous[index])
        steps.push({path,added,info,pair,index})
        previous=rows
    }
    return {scene,iq,steps}
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
    const folder=process.argv[2],reports=[]
    for(const name of ["open","goblins"])for(const iq of [0,1,5,10]){
        const run=studySteps(folder,name,iq)
        reports.push(run)
        console.log(name,iq,run.steps.map(r=>r.info.counts.P).join(","))
    }
    writeFileSync(join(folder,"chain.json"),JSON.stringify(reports)+"\n")
}
