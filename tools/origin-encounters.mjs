// Exercise real character choices on existing maps. Worker messages are
// dispatched serially in this process, without launching a parallel pool.
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {pathToFileURL} from "node:url"
import {exerciseMedium,withMediumPacks} from "./combat-medium.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"
import {buildHero} from "../scripts/heroes/hero-factory.mjs"
import {FoundryActorAdapter as Adapter} from "../scripts/foundry-actor-adapter.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {validResult,expectedParticipants} from "../scripts/combat/run-result.mjs"
import {rebreyaRaces} from "../scripts/origins/rebreya.mjs"
import {featByHeading} from "../scripts/origins/feats.mjs"
import {originDefinition} from "../scripts/origins/registry.mjs"

// The two systems are mixed only at the party level. Each character belongs
// to exactly one rules source, with the same equipment and build at every IQ.
const assignments={
    fighter:["драконорождённые",769],cleric:[297],rogue:["гоблины",1696],wizard:[288],
    barbarian:[302],bard:["кирисан",774],sorcerer:[86],druid:["дроу",677],
    paladin:["орки",779],monk:[299],ranger:[294],warlock:["табакси",671]
}
function choicesFor(classId,level){
    const [code,feat]=assignments[classId]
    if(typeof code==="number")return {originSource:"dndsu",race:"dndsu-"+code}
    return {originSource:"rebreya",race:rebreyaRaces.find(r=>r.mainId===code).id,
        ...level>=4 && {"improvement-4":featByHeading.get(feat).id}}
}
function roster(data,level){
    const origins=[]
    let feats=0
    for(const t of data.combatants.filter(t=>t.team==="party")){
        const expected=choicesFor(t.id,level),profile=t.srd.origins
        assert.equal(profile.id,expected.race)
        assert.equal(profile.source,expected.originSource)
        const feat=expected["improvement-4"]
        if(feat){
            assert.ok(Object.values(profile.rules).flat().some(r=>originDefinition(r.ref)?.root.id===feat),"Отсутствует "+feat)
            feats++
        }
        origins.push(profile.id)
    }
    return {origins,feats}
}
function activations(result){
    return [...new Set(result.party.flatMap(t=>Object.keys(t.resourceUses).filter(k=>k.startsWith("origin:"))))]
}

export function originMeetings(filter=""){
    return exerciseMedium({filter,trial:true,profile:"window",choicesFor,inspect(row,play,snap){
        Object.assign(row,roster(snap,row.level),{activations:activations(play)})
        const copy=readPreset(JSON.stringify({version:2,...snap}),true)
        copy.options.showDebugRun=true
        assert.deepEqual(new EncounterSimulator(copy).runOnce(0),play)
        row.replayed=true
    }})
}

async function goblinSquad(catalog,level){
    const data=JSON.parse(readFileSync(new URL("../docs/combat-five/goblins.json",import.meta.url),"utf8"))
    for(const [i,t] of data.combatants.entries()){
        if(t.team!=="party")continue
        const id=t.id,actor=await buildHero(catalog,{classId:id,level,choices:choicesFor(id,level)})
        const unit=Adapter.fromActor(actor,{team:t.team,tokenId:id,source:{position:t.position},trial:true})
        data.combatants[i]=Object.assign(unit,{id,baseId:id,start:true,hero:true})
        const token=data.scene.tokens.find(t=>t.id===id)
        Object.assign(token,{name:unit.name,senses:unit.senses,size:unit.size})
    }
    return data
}

export async function goblinMeetings(levels=[1,3,5],skills=[0,5,10]){
    const previous=globalThis.self
    try{
        let received
        globalThis.self={postMessage:data=>{received=structuredClone(data)}}
        await import("../scripts/combat/worker.mjs?origins="+(++handler))
        return await withMediumPacks(async catalog=>{
            const rows=[]
            for(const level of levels){
                const data=await goblinSquad(catalog,level)
                const rosterInfo=roster(data,level)
                for(const skill of skills){
                    data.options.partyTacticalIntelligence=skill
                    const source=JSON.stringify(data)
                    const sim=new EncounterSimulator(data)
                    const r=sim.runOnce(0)
                    assert.ok(validResult(r,10,expectedParticipants(sim)))
                    assert.equal(JSON.stringify(data),source)
                    const series=level+"-"+skill
                    const input=readPreset(source,true)
                    self.onmessage({data:{type:"init",series,input:structuredClone(input)}})
                    self.onmessage({data:{type:"run",series,index:0,end:1}})
                    assert.deepEqual(received,{type:"result",series,index:0,result:structuredClone(r)})
                    rows.push({...rosterInfo,level,skill,replayed:true,winner:r.winner,rounds:r.rounds,
                        enemies:r.enemies.length,activations:activations(r),
                        dealt:r.party.reduce((s,t)=>s+t.damageDealt,0)})
                }
            }
            return rows
        })
    }finally{
        if(previous===undefined)delete globalThis.self
        else globalThis.self=previous
    }
}
let handler=0

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const group=process.argv[2]
    assert.ok(["goblins","medium"].includes(group))
    const rows=group==="goblins"?await goblinMeetings():await originMeetings(process.argv[3])
    const errors=rows.filter(r=>r.issues?.length || !r.replayed).map(r=>[r.label,r.issues])
    const timeouts=rows.filter(r=>r.winner==="timeout")
    console.log(JSON.stringify({group,count:rows.length,errors,replayed:rows.filter(r=>r.replayed).length,
        paid:rows.filter(r=>r.activations?.length).length,timeouts:timeouts.length,
        cases:timeouts.map(r=>[r.label??[r.level,r.skill],r.atLimit])}))
    if(errors.length || !rows.length)process.exitCode=1
}
