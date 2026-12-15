import {srdRule} from "../srd/rules.mjs"
import {originAmount,originRule,originRules} from "./rules.mjs"
import {usePool} from "../srd/core.mjs"

// Reuse the actual SRD action, targeting and payment. Do not inject levels of
// another class, which would also grant unrelated progression and spell slots.
const actions={
    "bardic-inspiration":"Бардовское вдохновение",countercharm:"Контрочарование",
    "divine-sense":"Божественное чувство","lay-on-hands":"Наложение рук","wild-shape":"Дикий облик","martial-arts":"Боевые искусства"
}
const deathTouch=a=>originRule(a,"oath")?.name==="breaker" && !!originRule(a,"oath-feature")
export const learnedPowers=Object.fromEntries(Object.entries(actions).map(([key,name])=>[key,{
    resource:(a,r)=>key==="lay-on-hands" && deathTouch(a)?undefined:r.resource,
    data(actor,r){
        if(key==="lay-on-hands" && deathTouch(actor)){
            const dice=actor.pools[r.resource]
            if(!dice)return
            return {name:"Губительная сила",type:"attack",actionSlot:"action",range:5,reach:5,
                damageFormula:dice+"d10",damageType:"necrotic",attackBonus:actor.proficiencyBonus+(actor.abilityMods.cha??0),
                tags:["feature","melee","msak","cha","magical"],srd:{deathTouch:true}}
        }
        const rule=srdRule(key)
        if(actor.actions.some(a=>a.srd?.key===key && !a.srd.originKey))return
        return {name,type:"srd",actionSlot:rule.slot??"action",range:rule.range,
            targetCount:rule.count??1,tags:["feature",key],srd:{key,origin:key,baseLevel:0,castTurns:1}}
    }
}]))

const channels={"channel-divinity-turn-undead":"Изгнание нежити","channel-divinity-preserve-life":"Сохранение жизни"}
learnedPowers["channel-divinity"]={
    variants:()=>Object.keys(channels),
    data(actor,r,key){
        const rule=srdRule(key)
        return {name:"Божественный канал · "+channels[key],type:"srd",actionSlot:"action",range:rule.range,
            targetCount:rule.count,saveDC:8+actor.proficiencyBonus+(actor.abilityMods.wis??0),
            tags:["feature",key],srd:{key,origin:key,baseLevel:0,castTurns:1}}
    }
}

function grantAura(actor){
    const auras=originRules(actor,"aura-of-protection")
    if(!auras.length)return
    const rule=auras.reduce((a,b)=>a.range>b.range?a:b)
    const bonus=Math.min(originAmount(actor,rule.max,rule),Math.max(1,actor.abilityMods.cha??0))
    const name="Аура защиты"
    if(actor.passiveEffects.some(e=>e.kind==="aura-of-protection" && !e.originTraining))return
    actor.passiveEffects=actor.passiveEffects.filter(e=>e.kind!=="aura-of-protection")
    actor.passiveEffects.push({id:rule.owner,kind:"aura-of-protection",name,label:name,sourceName:name,
        auraRadius:rule.range,saveBonusFormula:String(bonus),originTraining:true,
        saveAbilities:["str","dex","con","int","wis","cha","death"],tags:["feature","aura","saveBonus"]})
}

const passives=["divine-health","uncanny-dodge","reliable-talent","evasion","sneak-attack","reckless-attack"]
export function training(actor){
    const {srd}=actor,keys=srd.origins.rules
    for(const key of passives)if(keys[key])srd.features[key]=true
    if(keys["channel-divinity"])for(const key of Object.keys(channels))srd.features[key]=true
    for(const {stage} of keys["cleric-domain"]??[])srd.features[stage===6?"blessed-healer":"disciple-of-life"]=true
    if(keys.evasion)srd.evasion=true
    if(keys["improved-divine-smite"])srd.features["radiant-strikes"]=true
    for(const key of Object.keys(actions)){
        const grant=keys[key]?.[0]
        if(!grant || key==="lay-on-hands" && deathTouch(actor))continue
        srd.features[key]=true
        if(grant.resource)(srd.poolKeys??={})[key]??=grant.resource
    }
    installMonk(actor)
    grantAura(actor)
    const smite=keys["divine-smite"]?.[0]
    if(smite && !actor.riders.some(r=>r.kind==="divine-smite")){
        srd.features["divine-smite"]=true
        actor.riders.push({id:smite.owner,sourceId:smite.owner,name:"Божественная кара",kind:"divine-smite",
            trigger:"weapon-hit",spellLevel:1,damageType:"radiant",consumesSpellSlot:true,oncePerTurn:false,
            tags:["smite","spellSlot","radiant"]})
    }
    const reckless=keys["reckless-attack"]?.[0]
    if(reckless && !actor.passiveEffects.some(e=>e.kind==="reckless-attack"))
        actor.passiveEffects.push({id:reckless.owner,kind:"reckless-attack",name:"Безрассудная атака",
            tags:["passive","advantage","reckless-attack"]})
}

export function trainedSneak(actor,base){
    const r=originRule(actor,"sneak-attack")
    if(!r)return base
    const dice=1+Math.floor(Math.max(0,actor.level-(r.taken??1))/r.interval)+Number(!!originRule(actor,"sneak-plus"))
    return actor.srd.classes?.rogue?Math.max(dice,base):dice
}
import {recklessLimit} from "./capacity.mjs"
export function spendReckless(state,actor){
    const r=originRule(actor,"reckless-attack")
    if(!r || actor.srd.classes?.barbarian)return true
    if(actor.recklessReset<=state.round)actor.pools[r.resource]=recklessLimit(actor.level)
    if(!usePool(actor,r.resource))return false
    actor.recklessReset=state.round+10
    return true
}

const kiNames={"flurry-of-blows":"Шквал ударов","patient-defense":"Терпеливая оборона"}
learnedPowers.ki={
    variants:()=>Object.keys(kiNames),
    data(actor,r,key){
        if(!r.resource || actor.actions.some(a=>a.srd?.key===key && !a.srd.originKey))return
        return {type:"srd",name:kiNames[key],range:srdRule(key).range,actionSlot:"bonus",
            tags:["feature",key],srd:{key,origin:key,baseLevel:0,castTurns:1}}
    }
}
function installMonk(actor){
    const {srd}=actor,keys=srd.origins.rules
    const ki=keys.ki?.find(r=>r.resource)
    if(ki){
        srd.features["monks-focus"]=true
        srd.features["step-of-the-wind"]=true
        srd.poolKeys["monks-focus"]??=ki.resource
    }
    if(keys["slow-fall"])srd.features["slow-fall"]=true
    if(keys["deflect-missiles"])srd.features["deflect-attacks"]=true
    if(keys["ki-empowered-strikes"])srd.features["empowered-strikes"]=true
    if(keys["monk-movement"]){
        srd.features["disciplined-survivor"]=true
        srd.features["tongue-of-the-sun-and-moon"]=true
    }
    if(!srd.armored && !srd.carriesShield && !srd.shieldBonus && !srd.origins.armor){
        if(keys["martial-arts"])srd.martialArts=true
        if(keys["monk-defense"])actor.AC=Math.max(actor.AC,10+actor.abilityMods.dex+actor.abilityMods.wis+(srd.itemAC||0))
    }
}
