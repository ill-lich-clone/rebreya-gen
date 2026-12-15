import {chooseFishing} from "./fishing.mjs"
import {describeParts} from "./coverage.mjs"
import {prepareInvention} from "./inventions.mjs"
import {chooseAmmo} from "./supplies.mjs"
import {chooseSharpening} from "./sharpening.mjs"
import {trainedCapacity,countGrants} from "./capacity.mjs"
import {spellChecks,summonsCreature} from "./spell-requirements.mjs"
import {additionalSchool} from "./additional-spells.mjs"
import {chooseFeats,hasPartner} from "./eligibility.mjs"
import {applyGrants,proficiencyGroups} from "./grants.mjs"
import {proficiency,traitItem} from "./selection.mjs"
import {chooseGrantedSpells,originSpells} from "./spell-grants.mjs"

const moduleId="rebreya-gen"
const mod=score=>Math.floor((score-10)/2)
const columns=["str","dex","con","int","wis","cha"]
const standard=[15,14,13,12,10,8]
const armorTypes=["light","medium","heavy"]
const fixedBonuses=new Set(["initiative","alert","mobile","armor-speed-bonus","armor-defense","carapace"])
const classSpells=new Set(["wizard","bard","cleric","druid","sorcerer"])
const canPrepare=new Set(["wizard","cleric","druid","paladin"])

export function standardScores(actor,priority) {
    const rest=columns.filter(id=>!priority.includes(id))
    rest.sort((a,b)=>actor.system.abilities[b].value-actor.system.abilities[a].value)
    return Object.fromEntries([...priority,...rest].map((id,i)=>[id,standard[i]]))
}

function provenance(origin){
    const {id,source,race}=origin
    return {id,source,...race.packId && {packId:race.packId,mainId:race.mainId}}
}

function sourceBook(origin) {
    return {book:origin.source==="dndsu"?origin.race.book:"Ребрея",rules:"2014"}
}

export function raceDocument(origin) {
    const {race,size,type,speed,senses,asi,parts}=origin
    const variation=parts.find(p=>p.id===origin.decisions.variant)
    const name=variation?.name??race.name
    const fixed={...asi}
    return {name,type:"race",img:"icons/svg/mystery-man.svg",effects:[],
        flags:{[moduleId]:{origin:{...provenance(origin),role:"race"}}},
        system:{identifier:race.id.toLowerCase(),description:{value:""},source:sourceBook(origin),
            type:{value:type,subtype:race.name,custom:""},
            movement:{speeds:{...speed},units:"ft",hover:false},senses:{ranges:{...senses},units:"ft"},
            advancement:{
                genOriginSize001:{_id:"genOriginSize001",type:"Size",level:1,configuration:{sizes:[size]},value:{size}},
                genOriginStat001:{_id:"genOriginStat001",type:"AbilityScoreImprovement",level:0,
                    configuration:{points:0,cap:2,fixed,locked:[]},value:{type:"asi",assignments:fixed}}
            }
        }}
}

function merge(ctx,parts,path,entry) {
    for(const [i,p] of parts.entries()){
        const {origin}=ctx
        applyGrants(ctx,p,path+"-"+i,entry)
        if(p.capIncrease && entry?.ability){
            const a=ctx.actor.system.abilities[entry.ability]
            a.max=Math.min(30,Math.max(20,a.max||0)+p.capIncrease)
        }
        if(p.note)origin.notes.add(p.name+" · "+p.note)
        origin.hpPerLevel+=p.hpPerLevel??0
        if(p.hitDieRolls && entry){
            const from=Math.max(2,entry.level)
            const mode=ctx.pick(path+"-hit-points","Крепкий · хиты с "+from+"-го уровня",[
                {id:"roll",label:"Лучшая из "+p.hitDieRolls+" костей · фиксированные броски"},
                {id:"avg",label:"Среднее значение"}])
            if(mode==="roll")origin.hitDice={from,count:p.hitDieRolls}
        }
        origin.hpBonus+=p.hpBonus??0
        if(p.naturalAC)origin.naturalAC=p.naturalAC
        origin.acBonus+=p.acBonus??0
        if(p.caps)for(const [k,v] of Object.entries(p.caps))ctx.actor.system.abilities[k].max=v
        if(p.attunementBonus){
            const limit=ctx.actor.system.attributes.attunement??={max:3}
            limit.max=(limit.max??3)+p.attunementBonus
        }
        if(p.extendedSpells)for(const id of p.extendedSpells)origin.extended.add(id)
        if(p.removeEffects)for(const k of p.removeEffects)origin.removed.add(k)
        for(const e of p.effects??[])origin.effects.push(e)
        if(p.walkBonus)origin.walkBonus+=p.walkBonus
        if(p.senses)Object.assign(origin.senses,p.senses)
        for(const [k,n] of Object.entries(p.senseBonus??{}))origin.senses[k]=(origin.senses[k]??0)+n
    }
}

function refresh(ctx,at){
    const {state:s,actor,origin,classId}=ctx
    const {traits,abilities,skills,tools}=actor.system
    const pb=proficiency(at)
    for(const id of columns)s.abilities[id]=abilities[id].value
    for(const [id,t] of Object.entries(skills)){
        s.skills[id]=t.value||0
        s.skillBonus[id]=mod(s.abilities[t.ability])+Math.floor(s.skills[id]*pb)
    }
    Object.assign(s,proficiencyGroups(traits,tools))
    s.armor=[...traits.armorProf.value]
    s.spellcasting=classSpells.has(classId) || (at>=2 && ["paladin","ranger"].includes(classId))
    s.prepares=s.spellcasting && canPrepare.has(classId)
    const granted=[...origin.parts,...s.feats.flatMap(f=>f.parts)].flatMap(p=>p.spells??[]).filter(g=>(g.at??1)<=at)
    s.spells=granted.map(g=>g.id)
    for(const entry of s.feats)for(const g of entry.chosenSpells??[])if(g && (g.at??1)<=at)s.spells.push(g.id)
    s.magic=s.spellcasting || classId==="warlock" || !!s.spells.length || s.feats.some(f=>f.parts.some(p=>p.spellChoice||p.spellChoices))
    s.schools=s.spells.map(id=>ctx.catalog.spells.get(id)?.system.school??additionalSchool(id))
    s.summon=s.spells.some(summonsCreature)
    s.effects=origin.effects.map(e=>e.key)
    s.naturalWeapon=s.effects.includes("natural-attack")
    s.flight=!!origin.speed.fly||s.effects.includes("flight")
}

export function applyOrigin(ctx,scores,skillLabels) {
    const {origin,actor}=ctx
    ctx.skillLabels=skillLabels
    Object.assign(origin,{notes:new Set(),hpPerLevel:0,hpBonus:0,acBonus:0,walkBonus:0,
        effects:[],removed:new Set(),extended:new Set()})
    for(const id of columns)actor.system.abilities[id].value=scores[id]+(origin.asi[id]??0)
    merge(ctx,origin.parts,origin.id)
    ctx.state={race:origin.race.mainId,classId:ctx.classId,skills:{},skillBonus:{},abilities:{},feats:[],
        background:actor.items.find(i=>i.type==="background")?.system.identifier}
    if(origin.source==="rebreya")ctx.spellChecks=spellChecks()
    ctx.refreshFeats=at=>refresh(ctx,at)
    ctx.acceptFeat=entry=>{
        for(const id of columns)actor.system.abilities[id].value=ctx.state.abilities[id]
        merge(ctx,entry.parts,entry.key,entry)
        chooseGrantedSpells(ctx,entry)
    }
}

export function advanceOrigin(ctx,level,asi){
    if(ctx.origin.source!=="rebreya")return false
    if(level===1)chooseFeats(ctx,level,"start")
    if(level===1 && ctx.classId==="fighter" || level===2 && ["paladin","ranger"].includes(ctx.classId) ||
        level===10 && ctx.classId==="fighter"){
        if(chooseFeats(ctx,level,"style"))(ctx.styles??=new Set()).add(level)
    }
    chooseFeats(ctx,level,"minor")
    if(asi && chooseFeats(ctx,level,"asi")){
        ctx.state.feats.at(-1).advancement=asi
        return true
    }
    return false
}

export function maximumUses(e,level,scores,counts) {
    if(!e?.uses)return 0
    const special=trainedCapacity(e,level,counts)
    if(special!=null)return special
    if(typeof e.uses==="number")return e.uses
    if(e.uses==="half-up")return Math.ceil(proficiency(level)/2)
    if(e.uses==="divine" || e.uses==="half-cha")
        return Math.max(1,Number(e.uses==="divine")+(counts?.has("round-up")?Math.ceil:Math.floor)(mod(scores.cha?.value??10)/2))
    if(e.uses.endsWith("pb"))return (Number(e.uses.slice(0,-2))||1)*proficiency(level)
    return Math.max(1,mod(scores[e.uses]?.value??10))
}

// Embedded Item IDs are deterministic but never stand in for a world or compendium UUID.
function newId(key,ids) {
    let a=2166136261,b=5381
    for(const c of key){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b,33)^c.charCodeAt(0)}
    const id="rg"+(a>>>0).toString(36).padStart(7,"0")+(b>>>0).toString(36).padStart(7,"0")
    let value=id
    for(let n=1;ids.has(value);n++)value=id.slice(0,-n.toString(36).length)+n.toString(36)
    ids.add(value)
    return value
}

function sharedActivity(ctx,item,rule,flag){
    const pools=ctx.sharedUses??=new Map()
    if(!pools.has(rule.pool))pools.set(rule.pool,item._id)
    const owner=flag.poolOwner=pools.get(rule.pool)
    if(owner!==item._id)item.system.uses={max:"",spent:0,recovery:[]}
    const type=rule.key==="ash-shield"?"reaction":rule.key==="element-master"?"special":"bonus"
    const target=owner===item._id?"":owner
    const id="genSharedPool001"
    item.system.activities[id]={_id:id,type:"utility",name:item.name,activation:{type,value:1},
        consumption:{spellSlot:false,targets:[{type:"itemUses",target,value:"1"}]}}
}

function featItem(ctx,parts,parent,index,entry){
    const {origin,level,actor,ids}=ctx
    const [p]=parts
    const resources=parts.flatMap(x=>x.effects??[]).filter(e=>e.uses && !origin.removed.has(e.key))
    const resource=resources.find(e=>!e.activity)
    const max=maximumUses(resource,level,actor.system.abilities,ctx.effectCounts)
    const flag={...provenance(origin),role:entry?"feat":"trait",parent,part:index,grant:p.id}
    if(p.packId)flag.itemId=p.packId
    if(entry)Object.assign(flag,{featId:p.id,cost:entry.cost,level:entry.level,decisions:entry.decisions,
        ability:entry.ability,penalty:entry.penalty})
    const _id=newId(origin.id+"-"+(entry?.key??index)+"-"+p.id,ids)
    const name=[...new Set(parts.map(p=>p.name))].join(" · ")
    const period=resource?.shortAt && level>=resource.shortAt?"sr":resource?.recovery
    const usages={max:max?String(max):"",spent:0,recovery:max&&["sr","lr"].includes(period)?
        [{period,type:"recoverAll"}]:[]}
    const item={_id,type:"feat",name,img:"icons/svg/book.svg",effects:[],flags:{[moduleId]:{origin:flag}},
        system:{identifier:"gen-"+_id.toLowerCase(),description:{value:describeParts(parts,origin,level,origin.report)},source:sourceBook(origin),
            type:entry?{value:"feat",subtype:p.section==="fightingStyle"?"fightingStyle":"general"}:{value:"race",subtype:""},
            prerequisites:{level:p.requires?.level??0,repeatable:(p.limit??1)>1,items:[]},
            properties:[],activities:{},uses:usages}}
    if(resource?.pool)sharedActivity(ctx,item,resource,flag)
    for(const e of resources){
        if(!e.activity)continue
        const max=maximumUses(e,level,actor.system.abilities,ctx.effectCounts)
        item.system.activities[e.activity]={_id:e.activity,type:"utility",name:e.title,
            activation:{type:e.slot??"action",value:1},consumption:{targets:[{type:"activityUses",value:"1"}]},
            uses:{max:String(max),spent:0,recovery:["sr","lr"].includes(e.recovery)?[{period:e.recovery,type:"recoverAll"}]:[]}}
    }
    if(entry?.advancement)entry.advancement.value={type:"feat",feat:{[_id]:".Item."+_id}}
    actor.items.push(item)
    return item
}

function prepareBody(ctx) {
    const {actor,race,origin,level}=ctx
    const {ac,init}=actor.system.attributes
    const {speeds}=race.system.movement
    const wearing=actor.items.find(i=>i.type==="equipment" && i.system.equipped && armorTypes.includes(i.system.type?.value))
    if(wearing && origin.race.noArmor)wearing.system.equipped=false
    const armor=wearing?.system.equipped?wearing.system.type.value:null
    const mastery=armor==="medium" && origin.effects.find(e=>e.key==="medium-armor")
    if(mastery){
        const gear=wearing.system
        if(gear.armor?.dex===2)gear.armor.dex=mastery.maxDex
        if(gear.properties)gear.properties=Array.from(gear.properties).filter(p=>p!=="stealthDisadvantage")
    }
    if(origin.naturalAC){
        const {base,ability,halfPB}=origin.naturalAC
        const formula=base+(ability?" + @abilities."+ability+".mod":"")+(halfPB?(origin.effects.some(e=>e.key==="round-up")?" + ceil(@prof / 2)":" + floor(@prof / 2)"):"")
        ;(ac.formulas??=[]).push({label:race.name,formula:String(formula),armored:false})
    }
    let initiative=0
    for(const e of origin.effects){
        if(origin.removed.has(e.key))continue
        if(e.key==="armor-speed")actor.flags.dnd5e.ignoreArmorSpeedReduction=true
        if(e.key==="universal-shield"){
            const shield=actor.items.find(i=>i.type==="equipment" && i.system.equipped && i.system.type?.value==="shield")
            if(shield?.system.armor?.value===2)shield.system.armor.value=1
            else if(!shield)origin.notes.add("Универсальный щит · нужен надетый щит")
        }
        if(e.key==="fishing")chooseFishing(ctx)
        if(e.key==="special-ammo")chooseAmmo(ctx)
        if(e.key==="improvise" || e.key==="artisan-edge")chooseSharpening(ctx,e.key)
        if(e.key==="embedded-arm"){
            const pool=actor.items.filter(i=>i.type==="weapon" && i.system.equipped && !i.system.properties?.includes("two") &&
                (["simpleM","martialM"].includes(i.system.type?.value) || i.system.type?.baseItem==="handcrossbow" ||
                i.system.properties?.includes("fir")))
            if(pool.length)ctx.pick("embeddedArm","Встроенное оружие",pool.map(i=>({id:i._id,label:i.name})))
            else origin.notes.add("Встроенное оружие · нет подходящего предмета")
        }
        if(e.key==="flight" && !e.except?.includes(armor))speeds.fly=e.speed
        if(!fixedBonuses.has(e.key))continue
        const value=e.bonus==="pb"?proficiency(level):Number(e.bonus)||0
        if(e.key==="initiative"||e.key==="alert")initiative+=value
        if(e.key==="mobile" || e.key==="armor-speed-bonus" && (e.armor?e.armor.includes(armor):!e.except?.includes(armor)))origin.walkBonus+=value
        if(e.key==="armor-defense" && e.armor?.includes(armor) || e.key==="carapace" && !e.except?.includes(armor))origin.acBonus+=value
    }
    speeds.walk+=origin.walkBonus
    if(origin.effects.some(e=>e.key==="hunter-explorer")){
        for(const id of ["swim","climb"])speeds[id]=Math.max(Number(speeds[id])||0,speeds.walk)
    }
    if(origin.effects.some(e=>e.key==="infection-control"))speeds.climb=Math.max(Number(speeds.climb)||0,speeds.walk)
    for(const [k,v] of Object.entries(speeds))if(v==="walk")speeds[k]=speeds.walk
    if(initiative){
        const roll=init.roll??={}
        const base=String(roll.bonus||init.bonus||"").trim()
        roll.bonus=base && base!=="0"?base+" + "+initiative:String(initiative)
        if(Object.hasOwn(init,"bonus"))init.bonus=roll.bonus
    }
    // attributes.ac.bonus is derived in 6.x. Transfer a single additive effect
    // so a character's equipment, Defense and racial bonus can coexist.
    if(origin.acBonus)race.effects.push({_id:"genOriginArmor01",name:race.name,type:"base",transfer:true,disabled:false,
        system:{changes:[{_id:"genOriginAcMod01",key:"system.attributes.ac.bonus",type:"add",value:String(origin.acBonus)}]}})
    if(origin.kingdomLanguage && ctx.state.country){
        const lang=actor.system.traits.languages
        lang.custom=[lang.custom,"Язык королевства · "+ctx.state.country].filter(Boolean).join(", ")
    }
    Object.assign(race.system.senses.ranges,origin.senses)
    const sight=actor.prototypeToken?.sight
    if(sight && origin.senses.darkvision)Object.assign(sight,{visionMode:"darkvision",range:origin.senses.darkvision})
}

function grantSlots({actor,origin}) {
    const slots=actor.system.spells
    let highest=0
    for(let n=1;n<=9;n++)if(slots["spell"+n]?.value>0)highest=n
    if(!highest)return
    let expansion=0
    for(const e of origin.effects){
        if(e.key!=="extra-slot" && e.key!=="expanded-source")continue
        const index=e.key==="extra-slot"?Math.min(e.max,Math.max(e.min,highest+e.offset)):++expansion
        const slot=slots["spell"+index]
        if(slot)slot.override=++slot.value
    }
}

export function grantOriginItems(ctx) {
    const {origin,actor,race,ids}=ctx
    if(origin.source==="srd")return
    if(!ctx.state.feats.some(f=>f.ix===963)){
        for(const f of ctx.state.feats)if(hasPartner(ctx.state.feats,f.ix)){
            origin.removed.add(f.ix===1345?"brewer":"expert-alchemy")
            origin.notes.add(f.parts[0].name+" · доступно только при работе в паре.")
        }
    }
    origin.report=[]
    origin.separateSpells=true
    prepareBody(ctx)
    race.system.description.value=describeParts([origin.race],origin,ctx.level,origin.report)
    ctx.effectCounts=countGrants(origin.effects)
    grantSlots(ctx)
    const spells=[],traits=new Map()
    for(const [index,part] of origin.parts.entries()){
        if(index && traitItem(part))
            traits.set(part,featItem(ctx,[part],race._id,index))
    }
    spells.push({parts:origin.parts,parent:race,traits})
    for(const [index,entry] of ctx.state.feats.entries()){
        const item=featItem(ctx,entry.parts,race._id,index,entry)
        if(entry.ix===2165)prepareInvention(ctx,entry,item,newId)
        if(entry.curseAbilities)actor.flags[moduleId].curseAbilities=entry.curseAbilities
        spells.push({parts:entry.parts,parent:item,entry})
    }
    originSpells(ctx,spells,key=>newId(key,ids))
    const flag={...provenance(origin),role:"actor",parent:race._id,notes:[...origin.notes],report:origin.report}
    actor.flags[moduleId].origin=flag
}
