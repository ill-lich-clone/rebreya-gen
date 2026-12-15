import {needsSpell} from "./spell-requirements.mjs"
import {remainingTraining} from "./weapon-training.mjs"
import {featById,rebreyaFeats} from "./feats.mjs"
import {abilityOptions,option,optionToggle,proficiency,resolveParts} from "./selection.mjs"

const slots=[3,6,9,12,15,18]
export const minorSlots=level=>slots.filter(n=>n<=level)
const cult=rebreyaFeats.filter(f=>f.section==="cultural" && f.status==="active")
const countries=[...new Set(cult.flatMap(f=>f.requires.countries))].sort((a,b)=>a.localeCompare(b,"ru"))
    .map(id=>({id,label:id}))
const style=rebreyaFeats.filter(f=>f.section==="fightingStyle")
const book=rebreyaFeats.filter(f=>!["fightingStyle","cultural"].includes(f.section) && f.status==="active")
const starting=book.filter(f=>f.starter)
const minor=book.filter(f=>f.section==="minor"||f.section==="racial"||f.tier==="minor"||
    f.section==="multiclass" && !f.tier || f.ix===1221)
const backgroundNoIncrease=new Set([642,663,726,774,839,879,920,927,993,1063,1095,1103,1251,1263,1279,1300,1802,1898])
const knights=[1817,1824,1831]
const armorTiers=["lgt","med","hvy"]
const nextArmor=armor=>armorTiers[1+Math.max(-1,...(armor??[]).map(key=>armorTiers.indexOf(key)))]
const has=(s,ix)=>s.feats?.some(entry=>entry.ix===ix)
const count=(s,ix)=>s.feats?.filter(entry=>entry.ix===ix).length??0
const meets=(scores,rule,some=false)=>Object.entries(rule)[some?"some":"every"](([k,min])=>(scores?.[k]??0)>=min)
const major=f=>f.tier==="major"||f.section==="major"
const hasClass=(s,c)=>s.classId===c||s.classes?.includes(c)

const partnerTrack=ix=>ix===1345?"brewer":ix===1369?"expert":undefined
export function hasPartner(list,ix){
    const track=partnerTrack(ix)
    return !!track && list?.some(f=>f.ix===342 && f.decisions?.partner===track)
}
function matches(r,s,ix,checkLater){
    if(!r)return true
    if(r.level>s.level || r.gm && !s.gm || r.firearm && !s.firearm || r.died && !s.died)return false
    if(r.magic && !s.magic || r.prepares && !s.prepares || r.spellcasting && !s.spellcasting ||
       r.flight && !s.flight || r.naturalWeapon && !s.naturalWeapon)return false
    if(r.abilities && !meets(s.abilities,r.abilities) || r.anyAbility && !meets(s.abilities,r.anyAbility,true))return false
    if(r.skills?.some(k=>!(s.skills?.[k]>0)) || r.skillBonus && !meets(s.skillBonus,r.skillBonus,true))return false
    if(r.excludedClass && hasClass(s,r.excludedClass))return false
    if(r.classes && !r.classes.some(c=>hasClass(s,c)) && (!r.background || s.background!==r.background))return false
    if(r.races && !r.races.includes(s.race) || r.exceptRaces?.includes(s.race))return false
    if(r.countries && !r.countries.includes(s.country) || r.faction && s.faction!==r.faction)return false
    if(r.feats?.some(other=>!has(s,other) && !(other===963 && hasPartner(s.feats,ix))) || r.exclude?.some(ix=>has(s,ix)))return false
    if(r.armor && !s.armor?.includes(r.armor) || r.weapon && !s.weapons?.includes(r.weapon))return false
    if(r.tool && !(r.tool==="any"?s.tools?.length:s.tools?.includes(r.tool)))return false
    if(!checkLater && needsSpell(r,s))return false
    if(r.originEffect && !s.effects?.includes(r.originEffect))return false
    return !r.anyOf || r.anyOf.some(one=>matches(one,s))
}

export function eligibleFeat(f,s,checkLater){
    if(f?.status!=="active" || !matches(f.requires,s,f.ix,checkLater))return false
    if(s.oneShot && [1838,2148].includes(f.ix))return false
    if(knights.includes(f.ix) && knights.some(ix=>has(s,ix)))return false
    if(f.masterTraining && s.weapons){
        const {regular,special}=remainingTraining(s.weapons)
        if(regular.length<f.weaponChoice && !(s.firearm && special.length))return false
    }
    if(f.nextArmor && !nextArmor(s.armor))return false
    if(major(f) && s.cost!=="background" && !f.outsideMajorLimit && (s.majorCount??0)>=proficiency(s.level))return false
    if(s.cost==="minor"){
        if(f.section==="racial")return s.level>=6 && !s.racialTrade && !has(s,f.ix)
        if(f.section!=="minor" && !(f.section==="multiclass" && (!f.tier || f.tier==="minor")) &&
           !(f.ix===1221 && has(s,f.ix)))return false
    }
    if(s.cost==="human" && f.section==="multiclass" || s.cost==="background" && !f.starter)return false
    if(count(s,f.ix)>=(f.limit??1))return false
    if(f.limit && f.choices?.[0]?.distinct){
        const needed=f.choices.filter(c=>!c.optional && (!c.mainOnly || ["human","asi"].includes(s.cost))).length
        if(f.choices[0].options.filter(o=>!used(s,f,f.choices[0].id,o.id)).length<needed)return false
    }
    if(f.limit && f.choices?.some(c=>c.options.every(o=>used(s,f,c.id,o.id))))return false
    if(checkLater && needsSpell(f.requires,s))checkLater.push(f)
    return true
}

function used(s,f,key,id){
    if(f.ix===399){
        // Repeated specialisation selects two more categories. The sharpening
        // option is unique and cannot be stacked with another copy of itself.
        if(key==="specialty" && id==="craft")
            return f.choices[0].options[1].choices[0].options.filter(o=>!used(s,f,"first",o.id)).length<2
        if(key==="first" || key==="second")return s.feats?.some(x=>x.ix===f.ix &&
            (x.decisions?.first===id || x.decisions?.second===id))
    }
    const group=f.choices?.find(c=>c.id===key)?.shared
    return s.feats?.some(x=>x.ix===f.ix && (x.decisions?.[key]===id || group &&
        f.choices.some(c=>c.shared===group && x.decisions?.[c.id]===id)))
}

function applyFeat(ctx,f,key,cost,level){
    const {state:s,pick}=ctx,decisions={}
    const prefix=key+"-"+f.id
    const parts=resolveParts(f,prefix,pick,level,{cost,elapsed:ctx.level-level,finalLevel:ctx.level,decisions,inherited:ctx.origin.decisions,exclude:(k,id)=>
        f.nextArmor?!id.endsWith("-"+nextArmor(s.armor)):!!f.limit && used(s,f,k,id)})
    const entry={ix:f.ix,id:f.id,cost,level,decisions,parts,key:prefix}
    if(decisions.faction)s.faction=decisions.faction
    if(f.ix===1749){
        const options=abilityOptions(["str","dex","con","int","wis","cha"],s.abilities)
        const first=pick(prefix+"-stat1","Пожиратель проклятий · характеристика 1",options)
        const second=pick(prefix+"-stat2","Пожиратель проклятий · характеристика 2",options.filter(o=>o.id!==first))
        entry.curseAbilities=[first,second]
    }
    if(f.ix===1078)entry.ability=pick(prefix+"-casting","Базовая характеристика Высшего Чародейства",
        abilityOptions(["int","wis","cha"],s.abilities))
    if(f.requires?.faction)entry.ability=s.feats.find(t=>t.ix===1078)?.ability
    if(f.abilityChoice && !parts.some(p=>p.replaceAbility)){
        const a=entry.ability=pick(prefix+"-ability",f.name+" · характеристика",abilityOptions(f.abilityChoice,s.abilities))
        const noIncrease=f.capIncrease || cost==="minor" && f.section==="racial" && !f.keepRacialAbility ||
            cost==="background" && backgroundNoIncrease.has(f.ix) || f.ix===1802 && has(s,f.ix)
        entry.increase=Number(!noIncrease && s.abilities[a]<20)
        s.abilities[a]+=entry.increase
    }
    if(f.penaltyChoice){
        const a=entry.penalty=pick(prefix+"-penalty",f.name+" · снижение",abilityOptions(f.penaltyChoice,s.abilities).reverse())
        s.abilities[a]--
    }
    if(cost==="minor" && f.section==="racial")s.racialTrade=true
    if(cost!=="background" && major(f) && !f.outsideMajorLimit)s.majorCount=(s.majorCount??0)+1
    if(f.nextArmor)s.armor.push(nextArmor(s.armor))
    s.feats.push(entry)
    ctx.acceptFeat?.(entry)
}

const headings={minor:"Младшая",general:"Общая",major:"Старшая",multiclass:"Мультиклассовая",racial:"Расовая"}
const names=new Map(rebreyaFeats.map(f=>[f.id,headings[f.section]?
    {id:f.id,label:headings[f.section]+" · "+f.name}:option(f)]))

function take(ctx,book,at,key,label,cost,skip){
    const {state,pick}=ctx
    state.level=at
    state.cost=cost
    ctx.refreshFeats?.(at)
    const checkLater=ctx.spellChecks && (state.spellcasting || ctx.classId==="warlock" || has(state,2183))?[]:null
    const pool=book.filter(f=>eligibleFeat(f,state,checkLater)).map(f=>names.get(f.id))
    if(checkLater?.length)ctx.spellChecks.defer(key,at,pool,checkLater)
    if(skip)pool.unshift(skip)
    if(!pool.length)return false
    const id=pick(key,label,pool)
    if(id===skip?.id)return false
    applyFeat(ctx,featById.get(id),key,cost,at)
    return true
}

const none={id:"none",label:"Без черты"}
export function chooseFeats(ctx,at,step) {
    const {origin,pick,state}=ctx
    if(origin?.source!=="rebreya" || at>ctx.level)return false
    if(step==="start"){
        state.country=pick("country","Государство",countries)
        state.firearm=optionToggle(pick,"firearm","Огнестрельные черты")
        state.gm=optionToggle(pick,"gmFeats","Условия мастера выполнены")
        if(state.gm){
            state.oneShot=optionToggle(pick,"oneShot","Ваншот")
            state.died=optionToggle(pick,"died","Персонаж уже умирал")
        }
        for(let n=1;n<=2;n++)take(ctx,cult,at,"culture-"+n,"Культурная черта · "+n,"culture")
        take(ctx,starting,at,"background-feat","Стартовая черта предыстории","background",none)
        if(origin.race.humanFeat)take(ctx,book,at,"human-feat","Черта человека","human")
    }
    if(step==="style")return take(ctx,style,at,"style-"+at,"Боевой стиль · ур. "+at,"style",
        {id:"srd",label:"Классовый стиль SRD"})
    if(step==="asi")return take(ctx,book,at,"improvement-"+at,"Развитие · ур. "+at,"asi",
        {id:"asi",label:"Повышение характеристик"})
    if(step==="minor" && slots.includes(at))take(ctx,minor,at,"minor-"+at,"Младшая черта · ур. "+at,"minor",none)
    return false
}
