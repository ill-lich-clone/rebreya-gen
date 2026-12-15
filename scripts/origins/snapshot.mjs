import {projectCurses} from "./curses.mjs"
import {countGrants} from "./capacity.mjs"
import {originById,resolveParts} from "./selection.mjs"
import {featById} from "./feats.mjs"
import {mainResources,sharedCounters} from "./main-uses.mjs"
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
function selectedParts(row,key,answers,level,decisions,enhanced,spellOwners){
    const pick=(id,label,options)=>options.find(o=>o.id===answers?.[id])?.id??options[0].id
    const defer=[]
    const parts=resolveParts(row,key,pick,level,{defer,decisions,enhanced,spellOwners})
    for(const {choice,key} of defer){
        const selected=choice.options.find(o=>o.id===answers?.[key])
        if(selected)parts.push(selected)
    }
    return parts
}

function generated(doc,items,raceDoc,level,fighter) {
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
    const spellOwners=new Map()
    let selected=selectedParts(race,race.id,answers,level,inherited,enhanced,spellOwners)
    // Item flags use the saved build's offsets. A later level change in
    // Foundry can insert or remove an earlier trait, shifting every offset.
    if(Number.isInteger(hero.level) && hero.level>0 && hero.level<=20 && hero.level!==level){
        const current=new Set(selected)
        selected=selectedParts(race,race.id,answers,hero.level,{},enhanced)
            .map(p=>current.has(p)?p:undefined)
    }
    const traits=new Map([[race,raceDoc]])
    const rows=[{root:race,item:raceDoc,parts:[race]}]
    const seen=new Set(),additions=[]
    for(const item of items){
        const f=read(item)
        if(item.type!=="feat" || item.disabled===true)continue
        if(!f){
            // A saved Rebreya hero can acquire more feats from Main. Resolve
            // those after the generated slots, independent of Item ordering.
            if(stamp.source==="rebreya"){
                const source=mainSource(item)
                if(source?.kind==="feat")additions.push({...source,item})
            }
            continue
        }
        if(f.id!==race.id ||
            f.source!==stamp.source || f.parent!==id(raceDoc))continue
        const key=f.role+":"+f.part
        if(seen.has(key))continue
        if(f.role==="trait"){
            const part=selected[f.part]
            if(!part || !Number.isInteger(f.part) || part.id!==f.grant)continue
            rows.push({root:race,item,parts:[part]})
            traits.set(part,item)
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
    if(additions.length)fromMain(items,raceDoc,level,fighter,{race,rows,inherited,additions})
    // Earlier 1.8 builds pointed every racial spell at the race. Accept
    // these only while its actual granting Item still belongs to the sheet.
    const spellItems=new Map()
    for(const [part,owner] of spellOwners)spellItems.set(part,traits.get(owner))
    return {race,source:stamp.source,rows,selected,spellItems}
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

// Main mirrors the native ItemChoice answers on its two parent feats.
// Values identify children of that specific feat, never standalone grants.
const giantTribes=new Map([["hill","skill-advantage"],["cloud","flat-skill"],["storm","contact-damage"],
    ["frost","frost"],["fire","fire"],["stone","stone"]])
function mainAnswers(row,item){
    const flag=item.flags?.["rebreya-main"],config=flag?.choiceConfig
    const answers={...flag?.choices}
    if(row.mainId==="полувеликаны::полувеликаны-ability-3" && flag?.raceAutomation?.giantTribe!=null)
        answers.tribe=giantTribes.get(flag.raceAutomation.giantTribe)
    if(!config)return answers
    if(row.ix===241 && typeof config.selectedValue==="string"){
        const id=row.id+"-"+config.selectedValue
        if(row.choices[0].options.some(o=>o.id===id))answers.armor=id
    }
    if(row.ix===71 && Array.isArray(config.selectedValues)){
        const valid=new Set(row.choices[0].options.map(o=>o.id))
        const ids=new Set()
        for(const value of config.selectedValues){
            if(typeof value==="string" && valid.has(row.id+"-"+value))ids.add(row.id+"-"+value)
        }
        for(const c of row.choices)delete answers[c.id]
        if(ids.size>=2 && ids.size<=row.choices.length)
            Array.from(ids).forEach((id,i)=>{answers[row.choices[i].id]=id})
    }
    return answers
}

function mainParts(info,found,level,inherited,enhanced,fighter){
    const {row,item,at}=info
    if(!row.choices?.length)return [row]
    const {answers}=info
    for(const c of row.choices){
        // If the selected child is already an embedded Item it owns the
        // counter. Replaying the parent's stale answer would give both paths.
        if(c.options.some(o=>o.packId && found.has(o)))delete answers[c.id]
    }
    const decisions={}
    const parts=resolveParts(row,row.id,null,level,{cost:"asi",elapsed:level-at,replay:answers,
        inherited,decisions,enhanced:enhanced && row.raceId==="нефилимы"})
    for(const c of row.choices){
        if(c.at>level || c.optional || c.mainOnly || decisions[c.id] || c.options.every(o=>o.packId))continue
        note(fighter,row.name+" · нужен выбор варианта на листе · "+c.name)
    }
    return parts
}

// These source Items bundle an additional rule without a standalone grant in
// the world pack. A leonin's vision alone is not evidence of a roar.
function appendBundled(race,info,parts,level){
    if(!race || !race.mythic || info.kind!=="raceFeature")return
    const key=info.row.mainId
    let id
    if(key==="кентавры::кентавры-ability-1")id="hooves"
    if(key==="минотавры::минотавры-ability-2")id="demon-form"
    if(key==="леониды::леониды-ability-1"){
        const acts=info.item.system?.activities
        if(acts?.get?.("195g26o1xh4o6j00") || acts?.["195g26o1xh4o6j00"])id="daunting-roar"
    }
    if(!id)return
    const part=race.features.find(f=>f.id===id)
    if(part && !(part.at>level))parts.push(part)
}

function* mainFeatures(items){
    for(const item of items){
        if(item.type!=="feat" || item.disabled===true)continue
        const source=mainSource(item)
        if(source)yield {...source,item}
    }
}

function fromMain(items,raceDoc,level,fighter,existing){
    const race=existing?.race??mainSource(raceDoc??{})?.row
    const stamp=raceDoc?.flags?.["rebreya-main"]
    const raceId=race?.mainId??(stamp?.sourceType==="race" && stamp.raceId==="дампир"?stamp.raceId:undefined)
    const rows=existing?.rows??(race?[{root:race,item:raceDoc,parts:[race]}]:[])
    const inherited=existing?.inherited??{...raceDoc?.flags?.["rebreya-main"]?.choices}
    const found=new Map(),active=[]
    if(existing)for(const {root} of rows)if(root.ix)found.set(root,(found.get(root)??0)+1)
    let enhanced=false
    let byId
    const owners=()=>byId??=new Map(items.map(i=>[id(i),i]))
    for(const {row,kind,item} of existing?.additions??mainFeatures(items)){
        if(row.status && row.status!=="active"){
            note(fighter,row.name+" · архивная или незавершённая запись, сохранены только свойства листа")
            continue
        }
        if(grantLevel(row)>level || row.requires?.level>level)continue
        // A handmade hybrid has no canonical parent. A declared or
        // recognized race still binds all children to its exact identity.
        if(kind==="raceFeature" && (race || stamp?.sourceType) && row.raceId!==race?.mainId)continue
        if(kind==="feat" && row.requires?.races && !row.requires.races.includes(raceId))continue
        if((found.get(row)??0)>=(row.limit??1))continue
        found.set(row,(found.get(row)??0)+1)
        const at=kind==="feat"?acquisition(item,row,level,owners,fighter):1
        const choices=row.choices?.length?mainAnswers(row,item):item.flags?.["rebreya-main"]?.choices
        active.push({row,item,kind,at,answers:choices})
        if(row.ix===2702)enhanced=true
        if(choices && kind==="raceFeature" && race)
            for(const key of ["element","tribe"])if(choices[key])inherited[key]=choices[key]
    }
    for(const info of active){
        const {row,item,kind,at}=info
        const parts=mainParts(info,found,level,inherited,enhanced,fighter)
        appendBundled(race,info,parts,level)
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

// In a prepared Main sheet a transferred Cloud Giant effect can already
// be part of the total. Keep the authoritative total and mark its owner so
// the roll does not add the same bonus again. Raw exports have no total.
function preparedTribeSkills(doc,fighter,item,rule){
    if(item.flags?.["rebreya-main"]?.raceAutomation?.giantTribe!=="cloud")return
    for(const effect of imported(item.effects)){
        const stamp=effect.flags?.["rebreya-main"]?.giantTribe
        if(!stamp?.managed || stamp.tribe!=="cloud" || effect.disabled || !effect.transfer || effect.isSuppressed)continue
        for(const key of rule.skills){
            const data=doc.system?.skills?.[key],skill=fighter.srd.skills?.[key]
            if(!skill || !Number.isFinite(data?.total) || !(data.roll?.bonus || data.bonus))continue
            if(effect.changes?.some(c=>Number(c.value)===rule.bonus &&
                (c.key==="system.skills."+key+".bonuses.check" || c.key==="system.skills."+key+".roll.bonus")))
                skill.includedFlat=rule.owner
        }
    }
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
        const racial=owner && owner.root===result?.race
        const part=racial?result.selected[flag.part]:owner?.parts[flag.part]
        const source=racial?result.spellItems.get(part):owner?.item
        const fixed=flag.part===undefined?!racial:Number.isInteger(flag.part) && source && !source.disabled &&
            (!racial || owner.item.type==="race" && (flag.trait===undefined || flag.trait===id(source))) &&
            part?.spells?.some(s=>s.id===flag.grant && !(s.at>level))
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
    const result=read(raceDoc)?generated(doc,items,raceDoc,level,{warnings}):fromMain(items,raceDoc,level,{warnings})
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
    let stock,shared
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
                    const rest=e.pool && !e.activity?(shared??=sharedCounters(rows))(e,maximum):
                        read(item)?remaining(item,maximum,e.activity):(stock??=mainResources(rows))(row,e,maximum)
                    fighter.pools[key]=Math.min(fighter.pools[key]??rest,rest)
                }
                ;(rules[e.key]??=[]).push(rule)
                if(e.key==="scout-drone" && item.uuid){
                    srd.scoutOrigin=item.uuid
                    ;(srd.familiarOrigins??=[]).push(item.uuid)
                }
                if(e.key==="flat-skill")preparedTribeSkills(doc,fighter,item,rule)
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
