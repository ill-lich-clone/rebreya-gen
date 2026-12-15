// Exercise one legal route to every selectable option. Repeated slots count
// separately because their prerequisites and the saved paths differ.
import {pathToFileURL} from "node:url"
import assert from "node:assert/strict"
import {originById} from "../scripts/origins/selection.mjs"
import {featByHeading,rebreyaFeats} from "../scripts/origins/feats.mjs"
import {originReference} from "../scripts/origins/registry.mjs"
import {trialEnvironment} from "./origin-trials.mjs"
import {buildExample} from "./origin-builds.mjs"

function* visit(root,current,path,parents){
    for(const child of current.features??[])yield* visit(root,child,path+"-"+child.id,parents)
    for(const choice of current.choices??[]){
        const id=path+"-"+choice.id
        for(const enhanced of choice.enhanced?[false,true]:[false]){
            for(const part of enhanced?choice.enhanced:choice.options){
                const key=root.id+id+"-"+part.id+(enhanced?"-enhanced":"")
                yield {root,current,path,parents,choice,enhanced,part,key}
                yield* visit(root,part,id+"-"+part.id,{...parents,...preceding(current,path,choice,part),[id]:part.id})
            }
        }
    }
}

export function* variantTrials(){
    for(const root of originById.values())yield* visit(root,root,"",{})
    for(const root of rebreyaFeats)if(root.status==="active")yield* visit(root,root,"",{})
}

function preceding(current,path,choice,part){
    const prior={}
    const used=new Set([part.id])
    for(const earlier of current.choices){
        if(earlier===choice)break
        if(choice.distinctFrom===earlier.id || choice.distinct && earlier.shared===choice.shared){
            const other=earlier.options.find(o=>o.id!=="none" && !used.has(o.id))
            prior[path+"-"+earlier.id]=other.id
            used.add(other.id)
        }
    }
    return prior
}

function route(options,variant,routes){
    const {root,current,path,parents,choice,part,enhanced}=variant
    const feat=enhanced?featByHeading.get(2702):root.ix?root:undefined
    if(feat && !routes.has(feat))routes.set(feat,buildExample(options,feat))
    const opts=feat?structuredClone(routes.get(feat)):{classId:"fighter",level:20,choices:{
        race:root.id,originSource:root.book?"dndsu":"rebreya",...root.mythic&&{mythic:"yes"}}}
    const {choices}=opts
    let prefix=root.id
    if(root.ix){
        let slot=Object.keys(choices).find(key=>choices[key]===root.id)
        if(choice.mainOnly && slot.startsWith("minor-")){
            delete choices[slot]
            slot="improvement-4"
            choices[slot]=root.id
        }
        if(root.nextArmor)opts.classId={lgt:"wizard",med:"rogue",hvy:"ranger"}[part.armor[0]]
        prefix=slot+"-"+root.id
    }
    for(const [key,value] of Object.entries({...parents,...preceding(current,path,choice,part)}))choices[prefix+key]=value
    if(choice.inherited){
        const race=originById.get(choices.race)
        const parent=race.features.find(p=>p.choices?.some(c=>c.id===choice.id))
        choices[race.id+(parent?"-"+parent.id:"")+"-"+choice.id]=part.id
        return opts
    }
    choices[prefix+path+"-"+choice.id]=part.id
    return opts
}

export async function runVariants(rounds=3,filter=""){
    const {trial,options}=await trialEnvironment()
    const routes=new Map()
    const report={rounds,passed:0,checked:0,errors:[]}
    for(const v of variantTrials()){
        const group=v.root.book?"dndsu":v.root.ix?v.root.section:"rebreya"
        if(filter && (filter.startsWith("@") ? filter!=="@"+group && !(filter==="@feat" && v.root.ix) : !v.key.includes(filter)))continue
        try{
            const {hero}=await trial(route(options,v,routes),rounds)
            for(const [i,rule] of (v.part.effects??[]).entries()){
                const ref=originReference(v.part,i,v.root)
                assert.ok(ref && hero.srd.origins.rules[rule.key]?.some(r=>r.ref===ref),"Нет эффекта "+rule.key)
                report.checked++
            }
            report.passed++
        }catch(error){
            report.errors.push({key:v.key,reason:error.message.slice(0,175)})
        }
    }
    return report
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const [rounds="3",filter]=process.argv.slice(2)
    const report=await runVariants(Number(rounds),filter)
    console.log(JSON.stringify(report))
    if(report.errors.length || !report.passed)process.exitCode=1
}
