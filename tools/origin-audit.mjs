import {existsSync} from "node:fs"
import {pathToFileURL} from "node:url"
import {dndsuRaces} from "../scripts/origins/dndsu.mjs"
import {rebreyaRaces,rebreyaFeatures} from "../scripts/origins/rebreya.mjs"
import {rebreyaFeats} from "../scripts/origins/feats.mjs"
import {effectStatus,spellStatus,sheetFacts} from "../scripts/origins/coverage.mjs"
import {evidence} from "./origin-evidence.mjs"

const counts=rows=>rows.reduce((out,k)=>{out[k]=(out[k]??0)+1;return out},{})
const aliases={"tensers-floating-disk":"floating-disk","bigbys-hand":"arcane-hand"}
const exists=new Map()
function hasTest(path){
    if(!exists.has(path))exists.set(path,existsSync(new URL("../"+path,import.meta.url)))
    return exists.get(path)
}
export function auditOrigins({dndsu=dndsuRaces,rebreya=rebreyaRaces,feats=rebreyaFeats}={}){
    const unaccounted=[],effects=Object.create(null),spells=Object.create(null),records=[]
    const catalog={
        dndsu:dndsu.length,rebreya:rebreya.length,mythic:rebreya.filter(x=>x.mythic).length,
        rebreyaFeatures:rebreyaFeatures.length,feats:counts(feats.map(f=>f.status)),
        packedFeats:new Set(feats.filter(x=>x.packId).map(x=>x.packId)).size
    }
    for(const [source,nodes] of Object.entries({dndsu,rebreya,feats})){
        for(const n of nodes){
            if(source==="feats" && n.status!=="active")continue
            const row={source,id:n.id,name:n.name,effects:[],spells:[],notes:[],sheet:[]}
            records.push(row)
            function visit(p){
                for(const {key} of p.effects??[]){
                    if(row.effects.includes(key))continue
                    row.effects.push(key)
                    const info=effectStatus(key)
                    const paths=evidence.get(key)??[]
                    const entry=effects[key]??={...info,evidence:paths,from:[]}
                    if(!info || !paths.length || !paths.every(hasTest) || info.status!=="combat" && !info.limit){
                        unaccounted.push({source,id:n.id,key,missing:!info?"handler":!paths.length||!paths.every(hasTest)?"evidence":"limit"})
                    }
                    entry.from.push(n.id)
                }
                for(const g of p.spells??[]){
                    const key=aliases[g.id]??g.id
                    if(row.spells.includes(key))continue
                    row.spells.push(key)
                    const info=spellStatus(key)
                    if(!info)unaccounted.push({source,id:n.id,key,missing:"spell"})
                    const entry=spells[key]??={...info,from:[]}
                    entry.from.push(n.id)
                }
                if(p.note)row.notes.push(p.note)
                row.sheet.push(...sheetFacts(p))
                for(const list of [p.features,p.choices,p.options,p.enhanced])for(const child of list??[])visit(child)
            }
            visit(n)
            row.status=[...new Set([...row.effects.map(k=>effects[k].status),...row.spells.map(k=>spells[k].status)])]
            if(row.notes.length && !row.status.includes("manual"))row.status.push("manual")
            if((row.sheet.length||!row.status.length) && !row.status.includes("sheet"))row.status.push("sheet")
        }
    }
    const hb=dndsu.filter(d=>/\b(?:HB|UA|PS[A-Z]*)\b/i.test(d.book)||d.hb).length
    return {catalog,hb,unaccounted,distribution:counts(Object.values(effects).map(e=>e.status)),
        spellDistribution:counts(Object.values(spells).map(e=>e.status)),effects,spells,records}
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const report=auditOrigins()
    const {catalog,hb,distribution,spellDistribution,unaccounted}=report
    console.log(JSON.stringify(process.argv.includes("--json")?report:{catalog,hb,distribution,spellDistribution,unaccounted}))
    if(hb||unaccounted.length)process.exitCode=1
}
