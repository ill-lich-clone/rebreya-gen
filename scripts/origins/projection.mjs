import {formulaValue} from "../combat/formula.mjs"
import {linkInvention} from "./inventions.mjs"
import {tattooStats} from "./spell-tattoos.mjs"
import {gemStats} from "./spell-gem.mjs"
import {share} from "./rounding.mjs"
import {projectFangs} from "./dhampir.mjs"
import {fishingWeapon} from "./fishing.mjs"
import {applySharpening} from "./sharpening.mjs"
import {projectGems} from "./gem-eyes.mjs"
import {reverseThrow} from "./momentum.mjs"
import {armaments} from "./arms.mjs"
import {addMetamagic} from "../srd/metamagic.mjs"
import {spellModifiers} from "./spellcraft.mjs"
import {training} from "./training.mjs"
import {readDoses} from "./doses.mjs"
import {originActions} from "./actions.mjs"
import {makeAction,changePart} from "../srd/equipment.mjs"
import {originRule,originRules,originAmount} from "./rules.mjs"
import {extraSpellRule} from "./additional-spells.mjs"

const armorTypes=new Set(["heavy","medium","light"])
const itemId=i=>i.id??i._id
const flag=i=>i?.flags?.["rebreya-gen"]?.origin

function applySheet(doc,hero,race,items){
    const armor=items.find(i=>i.type==="equipment" && i.system?.equipped && armorTypes.has(i.system.type?.value))
    const profile=hero.srd.origins
    if(armor)profile.armor=armor.system.type.value
    const mastery=profile.armor==="medium" && originRule(hero,"medium-armor")
    if(mastery){
        hero.srd.noisyArmor=false
        const ac=doc.system?.attributes?.ac
        const dex=ac?.clamped?.dex??ac?.dex??(ac?.value==null?armor.system.armor?.dex:undefined)
        if(ac?.calc==="default" && dex===2 && hero.abilityMods.dex>=mastery.maxDex)hero.AC+=mastery.maxDex-dex
    }
    if(!flag(race)){
        if(originRule(hero,"mount-size") && !doc._source && !doc.system?._source){
            hero.movement.walk+=5
            hero.speed=Math.max(hero.speed,hero.movement.walk)
        }
        return
    }
    const body=race.system
    // Always trust prepared document fields. An unprepared export may contain
    // only species speeds and the source values of the armor and initiative.
    if(!doc._source && !doc.system?._source){
        const attrs=doc.system.attributes
        const bonus=String(attrs.init?.roll?.bonus||attrs.init?.bonus||"").replace(/@prof\b/g,String(hero.proficiencyBonus))
        const extra=formulaValue(bonus,{die:()=>0})
        if(extra && hero.initiativeBonus===hero.abilityMods.dex)hero.initiativeBonus+=extra
        if(!armor){
            const ac=profile.naturalAC
            if(ac){
                const score=ac.base+(ac.ability ? hero.abilityMods[ac.ability] : 0)+(ac.halfPB?share(hero,hero.proficiencyBonus):0)
                hero.AC=Math.max(hero.AC,score+(hero.srd.shieldBonus||0)+(hero.srd.itemAC||0))
            }
        }
        for(const [key,v] of Object.entries(body.movement?.speeds??{}))
            if(!hero.movement[key] && Number(v)>0)hero.movement[key]=Number(v)
        hero.speed=Math.max(hero.movement.walk,hero.movement.fly)
    }
    for(const [key,value] of Object.entries(body.senses?.ranges??{}))
        if(value>0 && Object.hasOwn(hero.senses,key))hero.senses[key]=Math.max(hero.senses[key],value)
    if(body.type?.value && !doc.system?.details?.type?.value)hero.srd.kind=body.type.value
    if(originRule(hero,"expertise-die")?.selected){
        const choices=doc.flags?.["rebreya-gen"]?.hero?.choices??{}
        const prefix=profile.id+"-0-"
        profile.expertise=["skill","tool"].map(k=>choices[prefix+k+"-0"]).filter(Boolean)
    }
}

function spellModes(actor,item,action,Action){
    const g=flag(item)
    if(g?.role!=="spell" || g.id!==actor.srd.origins.id || item.type!=="spell")return [action]
    const uses=item.system.uses
    const level=Number(item.system.level)
    const info={...action.srd,grant:g.grant,...g.self&&{selfOnly:true},...g.noSun&&{noSun:true},
        ...g.target&&{originTarget:g.target},...g.mode&&{originMode:g.mode},
        ...g.noConcentration && g.grant==="magic-weapon" && {noConcentration:true},
        ...g.mode==="enlarge" && {sizeMode:g.self?"self-enlarge":"enlarge"}}
    if(g.grant==="hunters-mark" && action.effect?.kind==="hunters-mark" &&
        originRule(actor,"tracker") && originRule(actor,"hunter-master")){
        const strip=tags=>tags.filter(t=>t!=="concentration")
        info.expertMark=true
        action={...action,tags:strip(action.tags),effect:{...action.effect,concentration:false,
            tags:[...strip(action.effect.tags),"expertMark"],weaponDamageParts:[{formula:"1d8",type:""}]}}
    }
    if(g.tattoo!=null){
        if(!originRule(actor,"spell-tattoo") || !Number.isInteger(g.tattoo) || g.tattoo<1 ||
            g.tattoo>actor.proficiencyBonus || !Number.isInteger(level) || level<0 ||
            level>Math.ceil(actor.level/4) || Number(uses?.max)!==1 || g.gem || g.slots || g.grant!==item.system.identifier)return []
        const {saveDC,attackBonus,castMod}=tattooStats(level)
        info.tattoo=g.tattoo
        info.castMod=castMod
        action={...action,attackBonus,saveDC,attacks:action.attacks.map(p=>({...p,attackBonus}))}
    }
    if(g.gem){
        if(!originRule(actor,"gem-spell") || !Number.isInteger(g.gem) || g.gem<1 || g.gem>Math.ceil(actor.proficiencyBonus/2) ||
            !Number.isInteger(level) || level<0 || level>5 || !["int","wis","cha"].includes(item.system.ability) ||
            Number(uses?.max)!==1 || g.slots)return []
        const {gem,saveDC,attackBonus}=gemStats(actor,action,item.system.ability,level)
        info.gem=gem
        info.componentless=true
        action={...action,attackBonus,saveDC,actionSlot:"action",
            attacks:action.attacks.map(p=>({...p,attackBonus:Math.max(p.attackBonus,attackBonus)}))}
    }
    const price="uses:"+itemId(item)
    const other=action.costs.filter(c=>c.key!==price)
    const paid=level>0 && g.slots
    const extra=extraSpellRule(g.grant)
    if(extra)info.extraSpell=g.grant
    // SRD rules may already have projected a forward Activity. Generic
    // activities often expose just the primary (slot) cast. Supply its twin
    // once, retaining the same material components on both branches.
    const split=paid && action.consumesSpellSlot
    if(split && (!(Number(uses?.max)>0) || actor.actions.some(a=>a.sourceId===action.sourceId && !a.consumesSpellSlot)))
        return [new Action({...action,srd:info,costs:other,uses:0,usesRemaining:0})]
    const costs=[...other]
    if(Number(uses?.max)>0){
        const left=Math.max(0,Number(uses.value??(uses.max-(uses.spent||0))))
        actor.pools[price]??=left
        costs.push({key:price,cost:1,remaining:left,label:item.name})
    }
    const result=[new Action({...action,srd:info,costs,uses:0,usesRemaining:0,consumesResource:!!costs.length,
        consumesSpellSlot:false,requiresSpellSlot:false,atWill:!costs.length})]
    const ward=g.grant==="blade-ward" && originRule(actor,"quick-ward")
    if(ward?.resource && info.key==="blade-ward")result.push(new Action({...result[0],id:action.id+"-quick",
        actionSlot:"bonus",atWill:false,consumesResource:true,srd:{...info,quickWard:true},
        costs:[...costs,{key:ward.resource,cost:1,remaining:actor.pools[ward.resource],label:item.name}]}))
    if(split || paid && !actor.actions.some(a=>a.sourceId===action.sourceId && a.consumesSpellSlot))
        result.push(new Action({...action,srd:info,id:action.id+"-slot",costs:other,spellLevel:level,uses:0,usesRemaining:0,
            consumesResource:true,requiresSpellSlot:true,consumesSpellSlot:true,atWill:false}))
    return result
}

function adjustWeapon(actor,action,Action){
    const tags=action.tags
    if(action.type!=="attack"||!tags.includes("weaponAttack")||!action.attacks?.length)return action
    const ranged=tags.includes("ranged")||tags.includes("rwak")
    const thrown=action.srd?.thrownPool || tags.includes("thrown")
    const two=tags.includes("twoHanded")||tags.includes("two-handed")
    const bonus=ranged && !thrown && originRule(actor,"archery")?share(actor,actor.proficiencyBonus):0
    let damage=0
    if(thrown && originRule(actor,"thrown-style"))damage+=2
    if(!ranged && !two && !tags.includes("unarmed") && !tags.includes("offhand") && !tags.includes("lightMain") &&
        originRule(actor,"dueling") && !actor.srd.features.dueling)damage+=2
    if(tags.includes("offhand") && originRule(actor,"two-weapon-fighting") && !actor.srd.features["two-weapon-fighting"])
        damage+=Math.max(0,actor.abilityMods[tags.includes("dex")?"dex":"str"])
    const turnReach=!ranged && originRule(actor,"long-limbed")?.reach
    const reach=(turnReach||0)+(!ranged && originRule(actor,"infection-control")?5:0)
    if(!bonus && !damage && !reach)return action
    const parts=action.attacks.map(a=>{
        const adjusted=changePart(a,[],bonus,damage)
        if(reach)adjusted.reach=(a.reach||5)+reach
        return adjusted
    })
    return makeAction(Action,action,parts,reach?{srd:{...action.srd,...turnReach && {turnReach}},reach:parts[0].reach}:undefined)
}

export function projectOrigins(doc,hero,race,items,Action){
    applySheet(doc,hero,race,items)
    const invention=originRule(hero,"infusions")
    if(invention)linkInvention(doc,hero,items,invention)
    const gem=originRule(hero,"gem-eyes")
    if(gem)projectGems(doc,hero,gem)
    if(originRule(hero,"infection-control"))hero.movement.climb=Math.max(hero.movement.climb||0,hero.movement.walk)
    readDoses(hero,items)
    training(hero)
    if(originRule(hero,"keen-smell")){
        const monster=hero.srd.monster??={}
        ;(monster.keen??={}).smell=true
    }
    if(originRule(hero,"initiative-advantage"))hero.srd.features["feral-instinct"]=true
    if(originRule(hero,"jack-of-all-trades") && !hero.srd.features["jack-of-all-trades"]){
        hero.srd.features["jack-of-all-trades"]=true
        const half=share(hero,hero.proficiencyBonus)
        if(hero.initiativeBonus===hero.abilityMods.dex)hero.initiativeBonus+=half
        for(const skill of Object.values(hero.srd.skills??{}))if(!skill.proficient &&
            skill.total===hero.abilityMods[skill.ability])skill.total+=half
    }
    for(const rule of originRules(hero,"passive")){
        const bonus=originAmount(hero,rule.bonus,rule)
        if(rule.skills.includes("prc"))hero.passivePerception=(hero.passivePerception??10+hero.abilityMods.wis)+bonus
        if(rule.skills.includes("inv"))hero.srd.passiveInvestigation=10+(hero.srd.investigation||0)+bonus
    }
    for(const [key,field] of [["pack-tactics","packTactics"],["sunlight","sunlight"],["aggressive","aggressive"],["immutable","immutableForm"]])
        if(originRule(hero,key))(hero.srd.monster??={})[field]=true
    if(!Action)return
    const modify=originRule(hero,"school-dc") || originRule(hero,"spell-attack") || originRule(hero,"bonus-spell-limit")
    const spells=new Map(items.filter(i=>i.type==="spell" && (modify || flag(i))).map(i=>[itemId(i),i]))
    hero.actions=hero.actions.flatMap(action=>{
        const item=spells.get(action.sourceId)
        if(!item)return [adjustWeapon(hero,action,Action)]
        const variants=spellModes(hero,item,action,Action)
        return modify?variants.flatMap(a=>spellModifiers(hero,item,a,Action)):variants
    })
    if(originRule(hero,"dhampir-strike"))projectFangs(hero,items,Action)
    fishingWeapon(doc,hero,items)
    if(originRule(hero,"multishot")){
        const bows=new Set(items.filter(i=>i.type==="weapon" && i.system?.ammunition?.type==="arrow").map(itemId))
        for(const a of hero.actions)if(bows.has(a.sourceId) && a.type==="attack" && a.tags.includes("rwak"))
            a.srd={...a.srd,arrows:true}
    }
    for(const key of ["improvise","artisan-edge"])if(originRule(hero,key))applySharpening(doc,hero,items,Action,key)
    armaments(hero,items,Action)
    if(originRule(hero,"backswing"))reverseThrow(hero,Action)
    if(originRule(hero,"spell-sniper"))hero.actions=hero.actions.map(a=>{
        if(!a.tags.includes("spell") || a.isAoE || a.range<=5 || a.srd?.selfOnly || a.tags.includes("self"))return a
        return new Action({...a,range:a.range*2,attacks:a.attacks.map(p=>({...p,range:p.range*2}))})
    })
    if(originRule(hero,"embedded-arm")){
        const selected=doc.flags?.["rebreya-gen"]?.hero?.choices?.embeddedArm
        if(selected)hero.actions=hero.actions.map(a=>{
            if(a.type!=="attack" || !a.attacks?.length || a.sourceId!==selected || a.tags.includes("twoHanded"))return a
            return makeAction(Action,a,a.attacks.map(p=>changePart(p,[],1,0)),{srd:{...a.srd,embedded:true}})
        })
    }
    if(originRule(hero,"crossbow-expert")){
        hero.srd.closeRanged=true
        const hand=new Set(items.filter(i=>i.type==="weapon" && i.system?.equipped &&
            (i.system.type?.baseItem??i.system.identifier)?.replaceAll("-","")==="handcrossbow").map(itemId))
        for(const a of hero.actions.filter(a=>hand.has(a.sourceId) && a.type==="attack" && a.actionSlot==="action" &&
            a.attacks?.length && a.tags.includes("rwak") && !a.tags.includes("twoHanded"))){
            const part={...a.attacks[0],tags:a.attacks[0].tags.filter(t=>t!=="extraAttack")}
            hero.actions.push(makeAction(Action,a,[part],{id:a.id+"-crossbow",name:a.sourceName+" · Эксперт в арбалетах",
                tags:a.tags.filter(t=>t!=="extraAttack"),actionSlot:"bonus",srd:{...a.srd,crossbowBonus:true}}))
        }
    }
    const meta=originRules(hero,"metamagic").find(r=>r.resource)
    if(meta?.resource){
        const variants=new Set(originRules(hero,"metamagic-option").map(e=>e.mode))
        for(const k of variants)hero.srd.features[k]=true
        hero.srd.poolKeys["font-of-magic"]??=meta.resource
        const grants=items.filter(item=>item.type==="spell").map(item=>({item}))
        const pool={key:meta.resource,label:"Метамагия",remaining:hero.pools[meta.resource]}
        const ids=new Set(hero.actions.map(a=>a.id))
        const first=hero.actions.length
        addMetamagic(hero,grants,variants,pool,Action)
        const added=hero.actions.splice(first)
        for(const a of added)if(!ids.has(a.id))hero.actions.push(a)
    }
    originActions(hero,Action)
}
