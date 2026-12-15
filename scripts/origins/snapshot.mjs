import {projectCurses} from "./curses.mjs"
import {countGrants} from "./capacity.mjs"
import {originById,resolveParts,proficiency} from "./selection.mjs"
import {featById} from "./feats.mjs"
import {mainResources} from "./main-uses.mjs"
import {grantLevel,mainRaces,mainSource,originReference} from "./registry.mjs"
import {maximumUses} from "./documents.mjs"
import {projectOrigins} from "./projection.mjs"

const sameFeatures=new Set(["brave","dwarven-resilience","fey-ancestry","lucky","savage-attacks",
    "halfling-nimbleness","naturally-stealthy","no-sleep","alert","danger-sense","grappler","cunning-action","relentless-endurance"])
const workerChoices=new Set(["weaponKit","favoredEnemy-1","favoredEnemy-6","favoredEnemy-14","dragonAncestor","fiendishResilience"])
const abilityIds=["str","dex","con","int","wis","cha"]
const read=item=>item?.flags?.["rebreya-gen"]?.origin
export function isOriginFeature(item){
    if(item.type!=="feat")return false
    const flag=read(item)
    if(flag)return flag.role==="trait"||flag.role==="feat"
    const source=mainSource(item)
    return !!source && (!source.row.status || source.row.status==="active")
}
const id=item=>item?.id??item?._id
const imported=x=>x?.contents??(Array.isArray(x)?x:Array.from(x?.values?.()??[]))
const validId=x=>typeof x==="string" && /^[a-zA-Z0-9_-]{1,64}$/.test(x)
const note=(fighter,text)=>{if(!fighter.warnings.includes(text))fighter.warnings.push(text)}
function selectedParts(row,key,answers,level,decisions,enhanced){
    const pick=(id,label,options)=>options.find(o=>o.id===answers?.[id])?.id??options[0].id
    const defer=[]
    const parts=resolveParts(row,key,pick,level,{defer,decisions,enhanced})
    for(const {choice,key} of defer){
        const selected=choice.options.find(o=>o.id===answers?.[key])
        if(selected)parts.push(selected)
    }
    return parts
}

function generated(doc,items,raceDoc,level) {
    const meta=read(doc),stamp=read(raceDoc)
    if(!meta || !stamp || stamp.role!=="race" || meta.parent!==id(raceDoc) ||
        meta.id!==stamp.id || meta.source!==stamp.source)return
    const race=originById.get(stamp.id)
    const hero=doc.flags?.["rebreya-gen"]?.hero,answers=hero?.choices
    if(!race || answers?.race!==race.id || answers.originSource!==stamp.source ||
        stamp.source!==(race.book?"dndsu":"rebreya"))return
    const inherited={}
    const enhanced=race.mainId==="нефилимы" && level>=6 && items.some(item=>{
        const f=read(item)
        if(item.type!=="feat" || item.disabled || f?.role!=="feat" || f.id!==race.id || f.source!==stamp.source ||
            f.parent!==id(raceDoc) || f.level<6 || f.level>level || f.featId!==f.grant || featById.get(f.featId)?.ix!==2702)return false
        return answers[(f.cost==="asi"?"improvement-":"minor-")+f.level]===f.featId
    })
    const selected=selectedParts(race,race.id,answers,level,inherited,enhanced)
    const rows=[{root:race,item:raceDoc,parts:[race]}]
    const seen=new Set()
    for(const item of items){
        const f=read(item)
        if(!f || item.type!=="feat" || item.disabled===true || f.id!==race.id ||
            f.source!==stamp.source || f.parent!==id(raceDoc))continue
        const key=f.role+":"+f.part
        if(seen.has(key))continue
        if(f.role==="trait"){
            const part=selected[f.part]
            if(!part || !Number.isInteger(f.part) || part.id!==f.grant)continue
            rows.push({root:race,item,parts:[part]})
        }else if(f.role==="feat" && stamp.source==="rebreya"){
            const root=featById.get(f.featId)
            if(!root || root.id!==f.grant || !Number.isInteger(f.level) || f.level<1 || f.level>level ||
                (root.requires?.level??1)>f.level || root.status!=="active" ||
                root.requires?.races && !root.requires.races.includes(race.mainId))continue
            const slot=({culture:"culture",human:"human-feat",minor:"minor-"+f.level,
                asi:"improvement-"+f.level,background:"background-feat",style:"style-"+f.level})[f.cost]
            if(!slot || !(slot==="culture"?[answers["culture-1"],answers["culture-2"]].includes(root.id):answers[slot]===root.id))continue
            const options=resolveParts(root,root.id,null,level,{cost:f.cost,elapsed:level-f.level,replay:f.decisions??{},inherited})
            rows.push({root,item,parts:options,taken:f.level,attribute:f.ability})
        }else continue
        seen.add(key)
    }
    return {race,source:stamp.source,rows,selected}
}

function acquisition(item,row,level,owners,fighter){
    const min=row.requires?.level??1
    const valid=n=>Number.isInteger(n) && n>=min && n<=level
    const declared=item.flags?.["rebreya-main"]?.level
    if(valid(declared))return declared
    const scaled=row.effects?.some(e=>e.interval) || row.choices?.some(c=>c.options.some(o=>o.after))
    if(!scaled)return min
    const ref=item.flags?.dnd5e?.advancementOrigin
    if(typeof ref==="string"){
        const [owner,key]=ref.split(".")
        const steps=owners().get(owner)?.system?.advancement
        const step=steps?.get?.(key)??steps?.[key]
        if(valid(step?.level))return step.level
    }
    note(fighter,row.name+" · неизвестен уровень получения, применён базовый вариант без роста.")
    return level
}

function fromMain(items,raceDoc,level,fighter){
    const race=mainSource(raceDoc??{})?.row
    const stamp=raceDoc?.flags?.["rebreya-main"]
    const raceId=race?.mainId??(stamp?.sourceType==="race" && stamp.raceId==="дампир"?stamp.raceId:undefined)
    const rows=race?[{root:race,item:raceDoc,parts:[race]}]:[]
    const inherited={...raceDoc?.flags?.["rebreya-main"]?.choices}
    if(race)for(const item of items){
        if(item.type!=="feat" || item.disabled===true)continue
        const flag=item.flags?.["rebreya-main"]
        if(flag?.sourceType==="raceFeature" && flag.raceId===race.mainId && mainSource(item)?.kind==="raceFeature")
            for(const key of ["element","tribe"])if(flag.choices?.[key])inherited[key]=flag.choices[key]
    }
    const found=new Map()
    let byId
    const owners=()=>byId??=new Map(items.map(i=>[id(i),i]))
    for(const item of items){
        if(item.type!=="feat" || item.disabled===true)continue
        const source=mainSource(item)
        if(!source)continue
        const {row,kind}=source
        if(row.status && row.status!=="active"){
            note(fighter,row.name+" · архивная или незавершённая запись, сохранены только свойства листа")
            continue
        }
        if(grantLevel(row)>level || row.requires?.level>level)continue
        if(kind==="raceFeature" && raceDoc && row.raceId!==race?.mainId)continue
        if(kind==="feat" && row.requires?.races && !row.requires.races.includes(raceId))continue
        if((found.get(row)??0)>=(row.limit??1))continue
        found.set(row,(found.get(row)??0)+1)
        const parts=[row]
        const at=kind==="feat"?acquisition(item,row,level,owners,fighter):1
        // Missing choices on older sheets never select the first option implicitly.
        const choice=item.flags?.["rebreya-main"]?.choices
        const taken=new Set()
        for(const c of row.choices??[]){
            if(c.at>level)continue
            if(c.optional && (!choice?.[c.id] || choice[c.id]==="none"))break
            if(c.mainOnly && !choice?.[c.id])continue
            const p=c.options.find(p=>p.id===(c.inherited?inherited:choice)?.[c.id] &&
                (!c.distinctFrom || p.id!==choice?.[c.distinctFrom]))
            if(p && (p.at??1)<=level && !(p.minPB>proficiency(level)) && !(p.after>level-at) && !(c.distinct && taken.has(p.id))){
                taken.add(p.id)
                parts.push(...resolveParts(p,p.id,null,level,{replay:choice??{},inherited}))
            }
            else if(!c.options.every(o=>o.packId))note(fighter,row.name+" · нужен выбор варианта на листе")
        }
        rows.push({root:kind==="raceFeature"?mainRaces.get(row.raceId):row,item,parts,taken:at,
            attribute:item.flags?.["rebreya-main"]?.ability})
    }
    return rows.length?{race,source:"rebreya",rows,raceId}:null
}

function remaining(item,maximum,activity) {
    const acts=item.system?.activities
    const uses=activity?(acts?.get?.(activity)??acts?.[activity])?.uses??{}:item.system?.uses??{}
    const spent=Math.max(0,Math.trunc(Number(uses.spent)||0))
    const value=uses.value
    if(value!=null && value!=="" && Number.isFinite(Number(value)) && (Number(uses.max)>0 || uses.max && !Number.isFinite(Number(uses.max))))
        return Math.max(0,Math.min(maximum,Math.trunc(Number(value))))
    return Math.max(0,maximum-spent)
}

function install(fighter,rule){
    const {srd}=fighter
    if(sameFeatures.has(rule.key) || rule.key==="gnome-cunning" && !rule.spellsOnly)srd.features[rule.key]=true
    if(rule.key==="relentless-endurance")srd.poolKeys[rule.key]=rule.resource
    if(rule.key==="nimble-escape")(srd.monster??={}).nimbleEscape=true
    if(rule.key==="alert" && rule.preventSurprise && fighter.currentHP>0 && !fighter.conditions.some(c=>c.id==="unconscious"))
        fighter.conditions=fighter.conditions.filter(c=>c.id!=="surprised")
}

// Only stamped spell copies depend on a generated race or feat. A separate
// class or manually prepared copy keeps its own slot, charges and action.
function orphanSpells(items,result,doc,level,warnings){
    let parents,missing
    const answers=doc.flags?.["rebreya-gen"]?.hero?.choices
    for(const item of items){
        if(item.type!=="spell")continue
        const flag=read(item)
        if(flag?.role!=="spell")continue
        parents??=new Map(result?.selected?result.rows.map(row=>[id(row.item),row]):[])
        const owner=parents.get(flag.parent)
        const parts=owner?.root===result?.race?result?.selected:owner?.parts
        const fixed=flag.part===undefined || parts?.[flag.part]?.spells?.some(s=>s.id===flag.grant && !(s.at>level))
        if(owner && !item.disabled && !owner.item.disabled && flag.id===result.race.id &&
            flag.source===result.source && fixed && !(flag.at>level) &&
            (!flag.answer || answers?.[flag.answer]===flag.grant))continue
        ;(missing??=new Set()).add(item)
        warnings.push((item.name??"Заклинание")+" · больше нет выбранного источника на листе.")
    }
    return missing
}

// Class attack sequences depend on some grants before the combatant exists.
// Read and validate the document once, then reuse the selected rows.
export function inspectOrigins(doc,items,level=1){
    if(!items.length)return null
    const raceDoc=items.find(i=>i.type==="race")
    const warnings=[]
    const result=read(raceDoc)?generated(doc,items,raceDoc,level):fromMain(items,raceDoc,level,{warnings})
    const missing=orphanSpells(items,result,doc,level,warnings)
    if(!result)return warnings.length?{warnings,missing}:null
    const effects=[],removed=new Set(),weapons=new Set()
    const partner=result.rows.find(x=>x.root.ix===342)
    if(partner && !result.rows.some(x=>x.root.ix===963)){
        if(partner.parts.some(p=>p.id==="brewer"))removed.add("brewer")
        if(partner.parts.some(p=>p.id==="expert"))removed.add("expert-alchemy")
    }
    for(const {parts} of result.rows)for(const p of parts){
        if(p.effects)effects.push(...p.effects)
        for(const id of p.weapons??[])weapons.add(id)
        for(const name of p.removeEffects??[])removed.add(name)
    }
    const counts=countGrants(effects)
    for(const name of removed)counts.delete(name)
    return {...result,raceDoc,removed,keys:counts,weapons,warnings,missing}
}
export function prepareOrigins(doc,fighter,items=imported(doc.items),Action,scan){
    if(fighter.srd?.origins || !items.length)return fighter
    const level=fighter.level||1
    const result=scan===undefined?inspectOrigins(doc,items,level):scan
    for(const message of result?.warnings??[])note(fighter,message)
    if(!result?.rows)return fighter
    const {source,race,rows,raceDoc,removed}=result
    const srd=fighter.srd??={features:{},poolKeys:{},classes:{},choices:{}}
    const rules={}
    srd.origins={id:race?.id??"main",source,rules}
    if(!race && result.raceId==="дампир")srd.origins.unlistedRace="дампир"
    for(const name of Object.keys(srd.choices??{}))
        if(!workerChoices.has(name))delete srd.choices[name]
    const stock=result.selected?null:mainResources(rows)
    for(const [n,row] of rows.entries()){
        const {item,parts,root,taken=1,attribute}=row
        const owner=validId(id(item))?id(item):"row-"+n
        for(const part of parts){
            if(part.naturalAC)srd.origins.naturalAC=part.naturalAC
            for(const [i,e] of (part.effects??[]).entries()){
                if(removed.has(e.key))continue
                const ref=originReference(part,i,root)
                if(!ref)continue
                const rule={...e,ref,owner,taken}
                if(abilityIds.includes(attribute))rule.attribute=attribute
                if(e.uses){
                    const key=rule.resource="origin:"+(e.pool??owner)
                    const maximum=maximumUses(e,level,doc.system?.abilities??{},result.keys)
                    const rest=stock?stock(row,e,maximum):remaining(item,maximum,e.activity)
                    fighter.pools[key]=Math.min(fighter.pools[key]??rest,rest)
                }
                ;(rules[e.key]??=[]).push(rule)
                if(e.key==="scout-drone" && item.uuid){
                    srd.scoutOrigin=item.uuid
                    ;(srd.familiarOrigins??=[]).push(item.uuid)
                }
                install(fighter,rule)
            }
        }
    }
    projectOrigins(doc,fighter,raceDoc,items,Action)
    if(result.curse)projectCurses(doc,fighter,result.curse)
    if(read(raceDoc)){
        for(const message of read(doc).notes??[])if(typeof message==="string")note(fighter,message)
    }
    return fighter
}
