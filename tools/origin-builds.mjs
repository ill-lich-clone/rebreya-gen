// Build a witness through the same descriptors that the Foundry window uses.
// No item or rule injection. These recipes are examples, not eligibility policy.
import {pathToFileURL} from "node:url"
import assert from "node:assert/strict"
import {trialEnvironment} from "./origin-trials.mjs"
import {rebreyaRaces} from "../scripts/origins/rebreya.mjs"
import {featByHeading,rebreyaFeats} from "../scripts/origins/feats.mjs"

export function sourceGap(f,races){
    const r=f.requires
    if(r?.races && !r.races.some(id=>races.some(v=>v.mainId===id)))return "Нет описанной расы · "+r.races.join(", ")
    const missing=r?.feats?.filter(ix=>featByHeading.get(ix)?.status!=="active")
    if(missing?.length)return "Предыдущие черты пока в черновике · "+missing.map(ix=>featByHeading.get(ix)?.name).join(", ")
}

const via=new Map([[787,193],[819,337],[891,1078],[1234,564],[1560,598],[1643,408],[1911,2004]])
function required(target){
    const route=new Set()
    function step(f){
        for(const ix of f.requires?.feats??[])step(featByHeading.get(ix))
        if(via.has(f.ix))step(featByHeading.get(via.get(f.ix)))
        route.add(f)
    }
    step(target)
    return [...route]
}
const chosen=(pool,value)=>pool.options.some(o=>o.id===value)
const positions=/^(?:culture-1|style-\d+|background-feat|minor-\d+|improvement-\d+)$/
function profile(feat,route){
    const req=route.map(x=>x.requires??{})
    const r=feat.requires
    const native=r?.races?.[0]??(r?.flight?"ааракокры":r?.naturalWeapon?"людоящеры":"гоблины")
    const race=rebreyaRaces.find(r=>r.mainId===native)
    const choices={originSource:"rebreya",race:race.id,...race.mythic&&{mythic:"yes"},
        ...r?.countries&&{country:r.countries[0]},...req.some(r=>r.gm||r.died)&&{gmFeats:"yes"},
        ...r?.died&&{died:"yes"},...req.some(r=>r.firearm)&&{firearm:"yes"}}
    const magic=req.some(q=>q.magic||q.prepares||q.spellcasting||q.summon||q.school||q.classes?.includes("wizard"))
    const classId=[442,1707].includes(feat.ix)?"rogue":[497,612,1538].includes(feat.ix)?"cleric":
        magic || [241,248,290,330,1796].includes(feat.ix)?"wizard":"fighter"
    const stats=new Set()
    for(const q of req){
        for(const key of Object.keys(q.abilities??{}))stats.add(key)
        if(q.anyAbility)stats.add(Object.keys(q.anyAbility)[0])
    }
    if(stats.size){
        choices["score-order"]="custom"
        for(const [i,s] of [...stats].entries())choices["score-"+(15-i)]=s
    }
    return {level:20,classId,choices}
}
export function buildExample(options,feat){
    const route=required(feat),opts=profile(feat,route)
    const {choices}=opts
    if(feat.ix===144){
        const kit=options(opts).find(o=>chosen(o,"forg"))
        choices[kit.id]="forg"
    }
    let last=-1
    for(const f of route){
        const rows=options(opts)
        // Inserting an earlier prerequisite after a later one could displace
        // a score increase and invalidate the choice already made.
        const slots=rows.filter(row=>positions.test(row.id))
        const pools=slots.filter((row,i)=>i>last && !choices[row.id] && chosen(row,f.id))
        const pick=pools.find(row=>row.id.startsWith("minor-"))??pools[0]
        assert.ok(pick,"Нет допустимого выбора · "+f.ix+" "+f.name)
        last=slots.indexOf(pick)
        choices[pick.id]=f.id
        if(f.ix===1078){
            const key=pick.id+"-"+f.id
            choices[key+"-faction"]=feat.requires?.faction??"black"
            if(feat.ix===891)choices[key+"-spell-1"]="hex"
        }
    }
    return opts
}
export async function runBuilds(rounds=3,selected){
    const env=await trialEnvironment()
    const report={rounds,passed:[],manual:[],errors:[]}
    for(const feat of rebreyaFeats){
        if(feat.status!=="active" || selected && !selected.includes(feat.ix))continue
        const gap=sourceGap(feat,rebreyaRaces)
        if(gap){
            report.manual.push({ix:feat.ix,name:feat.name,reason:gap})
            continue
        }
        try{
            const opts=buildExample(env.options,feat)
            const {sheet,hero}=await env.trial(opts,rounds)
            const item=sheet.items.find(i=>i.flags?.["rebreya-gen"]?.origin?.featId===feat.id)
            assert.ok(item,"Нет Item у персонажа")
            assert.ok(item.system.description.value,"Нет сведений о поддержке")
            const keys=[]
            for(const [key,list] of Object.entries(hero.srd.origins.rules)){
                if(list.some(v=>v.owner===item._id))keys.push(key)
            }
            for(const rule of feat.effects??[])assert.ok(keys.includes(rule.key),"Нет эффекта "+rule.key)
            report.passed.push({ix:feat.ix,keys,...opts})
        }catch(error){
            report.errors.push({ix:feat.ix,reason:error.message.slice(0,180)})
        }
    }
    return report
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const args=process.argv.slice(2)
    const ids=args[1]?.split(",").map(Number)
    const report=await runBuilds(Number(args[0]??3),ids)
    const {manual,passed,errors}=report
    console.log(JSON.stringify(process.env.REBREYA_EXAMPLES==="yes"?report:{passed:passed.length,manual,errors}))
    if(errors.length || !ids && passed.length+manual.length!==400)process.exitCode=1
}
