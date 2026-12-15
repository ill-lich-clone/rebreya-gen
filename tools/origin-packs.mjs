// Offline compatibility check for the three world compendia used by Main.
// Only an explicitly supplied pack directory is read. No world is opened.
import assert from "node:assert/strict"
import {pathToFileURL} from "node:url"
import {mainSource} from "../scripts/origins/registry.mjs"
import {rebreyaFeatures,rebreyaRaces} from "../scripts/origins/rebreya.mjs"
import {rebreyaFeats} from "../scripts/origins/feats.mjs"
import {EncounterSimulator} from "../scripts/combat-simulator.mjs"
import {readPreset} from "../scripts/combat/preset.mjs"
import {expectedParticipants,validResult} from "../scripts/combat/run-result.mjs"
import {equipped,weapon} from "../tests/origins/equipment.mjs"

const sources=[
    ["rebreya-races","race",rebreyaRaces],
    ["rebreya-race-features","raceFeature",rebreyaFeatures],
    ["rebreya-feats","feat",rebreyaFeats]
]
function verifyReplay({actor,target},rounds,seed){
    const data={version:2,combatants:[actor,target],options:{maxRounds:rounds||3,seed}}
    const before=JSON.stringify(data)
    const preset=readPreset(before,true)
    if(!rounds)return
    const sim=new EncounterSimulator(data)
    const out=sim.runOnce(0)
    assert.ok(validResult(out,rounds,expectedParticipants(sim)),"Недопустимый результат")
    assert.deepEqual(new EncounterSimulator(preset).runOnce(0),out,"Повтор пресета отличается")
    assert.ok(JSON.stringify(data)===before,"Изменён исходный снимок")
}

function verifySpending(actor,rules,items){
    const src=items.at(-1)
    const pools=rules.filter(r=>r.owner===src.id && r.resource && actor.pools[r.resource]>0)
    if(!pools.length)return false
    const item=structuredClone(src)
    let spent=false
    for(const source of [item.system,...Object.values(item.system.activities??{})]){
        if(!source.uses?.max)continue
        Object.assign(source.uses,{spent:99,value:0})
        spent=true
    }
    if(!spent)return false
    const after=equipped([...items.slice(0,-1),item],20).actor
    for(const rule of pools)assert.equal(after.pools[rule.resource],0,"Остаток после расхода · "+rule.key)
    return true
}

export function inspectMainPacks(packs,rounds=3){
    const report={checked:0,replayed:0,spending:0,needsChoice:[],missing:[],errors:[]}
    const parents=new Map()
    for(const [pack,kind,catalog] of sources){
        const expected=new Map(catalog.filter(r=>r.packId).map(r=>[r.packId,r]))
        const seen=new Set()
        for(const doc of packs[pack]??[]){
            const id=doc._id
            const src={...doc,id}
            const row=expected.get(id)
            const error=issue=>report.errors.push({pack,id,issue})
            if(!row){error("unknown");continue}
            if(seen.has(id)){error("duplicate");continue}
            seen.add(id)
            const byFlag=mainSource({type:doc.type,flags:{"rebreya-main":doc.flags?.["rebreya-main"]}})
            const uuid="Compendium.world."+pack+".Item."+id
            const byUUID=mainSource({type:doc.type,_stats:{compendiumSource:uuid}})
            if(byFlag?.kind!==kind || byFlag?.row!==row || byUUID?.row!==row){error("mismatch");continue}
            if(kind==="race")parents.set(row.mainId,src)
            const race=row.raceId??row.requires?.races?.[0]
            // This feat is available on a manually stamped Rebreya dhampir.
            // There is no actor race record for it in the current compendium.
            const parent=race==="дампир"?{id:"manual",type:"race",system:{},
                flags:{"rebreya-main":{sourceType:"race",raceId:race}}}:parents.get(race)
            if(race && !parent){error("parent");continue}
            const items=[weapon(),...(parent?[parent]:[]),src]
            try{
                const fixture=equipped(items,20)
                const {actor}=fixture
                verifyReplay(fixture,rounds,"pack-"+id)
                if(!row.status || row.status==="active"){
                    const rules=actor.srd?.origins?.rules??{}
                    for(const e of row.effects??[])assert.ok(rules[e.key]?.some(r=>r.owner===id),"Нет эффекта · "+e.key)
                    if(actor.warnings.some(w=>w.includes("нужен выбор")))report.needsChoice.push(row.id)
                    if(verifySpending(actor,Object.values(rules).flat(),items))report.spending++
                }
                report.checked++
                if(rounds)report.replayed++
            }catch(exception){error(exception.message.slice(0,160))}
        }
        for(const id of expected.keys())if(!seen.has(id))report.missing.push({pack,id})
    }
    report.ok=!report.missing.length && !report.errors.length
    return report
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const [folder,rounds="3"]=process.argv.slice(2)
    if(!folder)throw new Error("Укажите путь к каталогу паков мира.")
    const {readPacks}=await import("../tests/heroes/srd-fixture.mjs")
    const packs=await readPacks(sources.map(([name])=>name),folder)
    const report=inspectMainPacks(packs,Number(rounds))
    console.log(JSON.stringify({...report,needsChoice:report.needsChoice.length}))
    if(!report.ok)process.exitCode=1
}
