// Offline, serial comparison. These settings affect the measurement only.
import {pathToFileURL} from "node:url"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {replayPace} from "../scripts/combat/tempo.mjs"
import {mediumInputs} from "./combat-intelligence.mjs"

const range=(number,max,min=1)=>Number.isInteger(number) && number>=min && number<=max
const distinct=values=>Array.isArray(values) && values.length>0 && new Set(values).size===values.length

export async function auditTempo({directory,filter="",levels=[1,2,3,4,5,6,8,10],modes=["both","enemy"],limit=30,repeats=1}={}) {
    if (!range(repeats,20) || !range(limit,100) || !distinct(levels) || !levels.every(n=>range(n,10,0)) ||
        !distinct(modes) || !modes.every(key=>["both","party","enemy"].includes(key))) throw Error("Invalid tempo comparison")
    const inputs=await mediumInputs(directory,filter,true)
    const groups=modes.flatMap(mode=>levels.map(level=>({mode,level,cases:0,turns:0,rounds:0,
        resolvedInThreeOrFour:0,beyondTen:0,timeouts:0,bothSidesOut:0,noContact:0,partyWins:0,enemyWins:0,
        pauses:0,dodge:0,dash:0,damagingRounds:0,histogram:Array(limit+1).fill(0)})))
    const exceptions=[]
    const start=performance.now()
    for (const {label,load} of inputs) {
        const snapshot=load()
        if (!snapshot.options.seed) throw Error("Missing seed for "+label)
        for (const g of groups) {
            const options={...snapshot.options,partyTacticalIntelligence:g.mode==="enemy"?6:g.level,
                enemyTacticalIntelligence:g.mode==="party"?6:g.level,
                maxRounds:limit,useDeathSaves:false,useTacticalVariance:true,showDebugRun:true,showDecisionReasons:false}
            const sim=new EncounterSimulator({...snapshot,options})
            for (let index=0;index<repeats;index++) {
                const r=sim.runOnce(index)
                const pace=replayPace(r)
                g.cases++
                g.rounds+=r.rounds
                g.histogram[r.rounds]++
                if (r.winner==="party" || r.winner==="enemy") {
                    g[r.winner+"Wins"]++
                    if (r.rounds===3 || r.rounds===4) g.resolvedInThreeOrFour++
                } else if (r.winnerReason==="bothSidesOut") g.bothSidesOut++
                else if (r.timeout) g.timeouts++
                else if (r.winner==="noContact") g.noContact++
                else throw Error("Unrecognized outcome "+r.winner)
                if (r.rounds>10) g.beyondTen++
                if (pace.gap>=3) g.pauses++
                g.dodge+=pace.dodge
                g.dash+=pace.dash
                g.damagingRounds+=pace.damagingRounds
                g.turns+=pace.turns
                if (r.rounds>10 || pace.gap>=3 || r.timeout || r.winner==="noContact") {
                    exceptions.push({label,index,mode:g.mode,level:g.level,winner:r.winner,reason:r.winnerReason,rounds:r.rounds,...pace})
                }
            }
        }
    }
    for (const g of groups) {
        const nth=k=>g.histogram.findIndex(n=>(k-=n)<0)
        g.median=(nth(Math.floor((g.cases-1)/2))+nth(Math.floor(g.cases/2)))/2
        g.mean=g.rounds/g.cases
    }
    return {positions:inputs.length,repeats,limit,cases:groups.length*inputs.length*repeats,
        ms:Math.round(performance.now()-start),groups,exceptions}
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
    const [directory,repeats="1",filter=""]=process.argv.slice(2)
    console.log(JSON.stringify(await auditTempo({directory,filter,repeats:Number(repeats)})))
}
