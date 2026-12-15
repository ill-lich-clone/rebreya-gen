import {dndsuRaces} from "./dndsu.mjs"
import {rebreyaRaces} from "./rebreya.mjs"

export const originSources = [
    {id:"srd",label:"SRD · 2014"}, {id:"dndsu",label:"DnD.su · 2014"}, {id:"rebreya",label:"Ребрея"}
]
export const abilityNames = {str:"Сила", dex:"Ловкость", con:"Телосложение", int:"Интеллект", wis:"Мудрость", cha:"Харизма"}
export const option = row => ({id:row.id,label:row.name+(row.book?" · "+row.book:"")})
export const optionToggle = (pick,key,label)=>pick(key,label,[{id:"no",label:"Нет"},{id:"yes",label:"Да"}])==="yes"
const official = dndsuRaces.map(option)
const normal = rebreyaRaces.filter(r=>!r.mythic)
const regular = normal.map(option)
const baseRaces=normal.filter(r=>!r.inherit).map(option)
export const originById=new Map([...dndsuRaces,...rebreyaRaces].map(r=>[r.id,r]))
export const proficiency = level => 2+Math.floor((level-1)/4)

export function abilityOptions(ids,scores={}) {
    return ids.map((id,i)=>({id,label:abilityNames[id],i})).sort((a,b)=>
        (scores[b.id]??0)-(scores[a.id]??0) || a.i-b.i)
}

// Generated traits with their own Item can own charges and innate spells.
export const traitItem=part=>!!(part.packId || part.effects || part.features===undefined && !part.spells)

// Only selected children are materialized. The local path keeps variant-specific
// answers from leaking across races or duplicate occurrences of the same feat.
export function resolveParts(root,prefix,pick,level,{cost,elapsed=0,finalLevel=level,spellOwners,exclude,decisions={},replay,inherited,defer,enhanced=false,aspectLimit=enhanced?Math.ceil(proficiency(level)/2):proficiency(level)}={}) {
    const parts=[],removed=new Set()
    let aspects=0
    function visit(current,path,owner=root){
        if((current.at??1)>level)return
        parts.push(current)
        if(spellOwners){
            if(current!==root && traitItem(current))owner=current
            if(current.spells)spellOwners.set(current,owner)
        }
        for(const key of current.removeFeatures??[])removed.add(key)
        for(const child of current.features??[])visit(child,path+"-"+child.id,owner)
        let closed=false
        for(const choice of current.choices??[]){
            if(choice.mainOnly && !["human","asi"].includes(cost) || closed && choice.optional)continue
            if(choice.at>finalLevel)continue
            const key=path+"-"+choice.id
            if(defer && choice.id==="gift" && choice.options.some(o=>o.id==="grappler")){
                defer.push({key,choice})
                continue
            }
            const options=enhanced && choice.enhanced || choice.options
            const pool=options.filter(o=>!(o.at>level || o.after>elapsed || o.minPB>proficiency(finalLevel)) && (!choice.distinctFrom || o.id!==decisions[choice.distinctFrom])
                && !(choice.distinct && current.choices.some(c=>c.shared===choice.shared && decisions[c.id]===o.id))
                && !(choice.aspect && aspects>=aspectLimit && o!==options[0]) && !exclude?.(choice.id,o.id))
            if(!pool.length)continue
            const value=choice.inherited?pool.find(o=>o.id===inherited?.[choice.id])?.id:
                replay ? pool.find(o=>o.id===replay[choice.id])?.id : pick(key,choice.name,pool.map(option))
            if(value===undefined)continue
            decisions[choice.id]=value
            const selected=pool.find(o=>o.id===value)
            if(choice.aspect && selected!==options[0])aspects++
            if(choice.optional && selected.id==="none"){closed=true;continue}
            visit(selected,key+"-"+value,owner)
        }
    }
    visit(root,prefix)
    return removed.size?parts.filter(p=>!removed.has(p.id)):parts
}

function scoresFor(parts,key,pick,scores){
    let asi={},flex=[],repeat=0
    for(const p of parts){
        if(p.replaceASI){asi={};flex=[]}
        for(const [id,value] of Object.entries(p.asi??{}))asi[id]=(asi[id]??0)+value
        if(p.flex)flex.push(...p.flex)
        repeat+=p.repeatFlex??0
    }
    const order=abilityOptions(Object.keys(abilityNames),scores)
    for(const [i,entry] of flex.entries()){
        const value=entry.amount??entry
        const pool=order.filter(o=>(!entry.abilities||entry.abilities.includes(o.id)) && !(o.id in asi))
        if(value<0)pool.reverse()
        const amount=value+(i===0?repeat:0)
        const ability=pick(key+"-asi-"+i,"Характеристика расы · "+(amount>0?"+":"")+amount,pool)
        asi[ability]=amount
    }
    return asi
}

function heritage(pick,level){
    const id=pick("ancestry","Базовая раса синтета",baseRaces)
    const base=originById.get(id)
    const mode=pick("ancestry-scores","Характеристики синтета",[
        {id:"inherit",label:"Как у базовой расы"},{id:"two",label:"+2 и +1"},{id:"three",label:"+1, +1 и +1"}
    ])
    const from=mode==="inherit"?resolveParts(base,"ancestry-"+id,pick,level,{
        exclude:(choice)=>!["scores","tribe"].includes(choice)
    }):[{flex:mode==="two"?[2,1]:[1,1,1]}]
    // No traits, movement, damage reductions or other benefits transfer.
    return {id:"inherit",name:base.name,languages:base.languages,languageChoice:base.languageChoice,
        kingdomLanguage:base.kingdomLanguage,asi:base.asi&&mode==="inherit"?base.asi:{},
        flex:from.flatMap(p=>p.flex??[]),repeatFlex:from.find(p=>p.repeatFlex)?.repeatFlex}
}

export function chooseOrigin({pick,level,classId,defaultRace,races,scores={},enhanced=false}) {
    const source=pick("originSource","Источник правил",originSources)
    if(source==="srd")return {source,id:pick("race","Раса",races,defaultRace)}
    const mythic=source==="rebreya" && optionToggle(pick,"mythic","Мифические расы · тест мастера")
    const pool=source==="dndsu"?official:mythic?
        rebreyaRaces.filter(r=>!r.mythic || r.classes.includes(classId)).map(option):regular
    const id=pick("race","Раса",pool)
    const race=originById.get(id),defer=[],decisions={}
    if(typeof scores==="function")scores=scores()
    if(Object.keys(scores).length===6 && pick("score-order","Распределение характеристик",[
        {id:"class",label:"По классу"},{id:"custom",label:"Вручную · стандартный набор"}
    ])==="custom"){
        const order=abilityOptions(Object.keys(scores),scores)
        const chosen={}
        for(const n of Object.values(scores).sort((a,b)=>b-a)){
            const remaining=order.filter(o=>!(o.id in chosen))
            chosen[remaining.length===1?remaining[0].id:pick("score-"+n,"Значение "+n+" до бонусов расы",remaining)]=n
        }
        scores=chosen
    }
    const spellOwners=new Map()
    const parts=resolveParts(race,id,pick,level,{defer,decisions,enhanced,spellOwners})
    if(race.inherit)parts.push(heritage(pick,level))
    const asi=scoresFor(parts,id,pick,scores)
    for(const {key,choice} of defer){
        const allowed=choice.options.filter(o=>!o.requires || (scores.str??0)+(asi.str??0)>=o.requires.abilities.str)
        const gift=pick(key,choice.name,allowed.map(option))
        decisions.gift=gift
        parts.push(allowed.find(o=>o.id===gift))
    }
    const result={source,id,race,parts,scores,asi,decisions,spellOwners,speed:{},senses:{},languages:[]}
    for(const p of parts){
        if(p.size)result.size=p.size
        if(p.type)result.type=p.type
        Object.assign(result.speed,p.speed)
        Object.assign(result.senses,p.senses)
        if(p.languages)result.languages.push(...p.languages)
    }
    return result
}
