import {raiseStrength,strengthBeforeLoss} from "../srd/giant-strength.mjs"
import {abilityArmor} from "../srd/ability-items.mjs"
import {preparedSave} from "../combat/actor-stats.mjs"
import {cursedAxe} from "../srd/magic-weapons.mjs"

const stats=["str","dex","con","int","wis","cha"]
const thresholds=[1,1,2,2,3,3,4,5]
const keys=["common","uncommon","rare","veryrare","legendary","artifact"]
const names=["обычн","необычн","редк","оченьредк","легендарн","артефакт"]
const main=i=>i.flags?.["rebreya-main"]??{}
const id=i=>i.id??i._id
const values=x=>x?.contents??(x?.values?[...x.values()]:Object.values(x??{}))
const mod=n=>Math.floor((n-10)/2)
function rarity(i,otherwise=0){
    const v=String(i.system?.rarity??"").toLowerCase().replaceAll(" ","")
    const n=keys.indexOf(v),kind=names.findIndex(k=>v.startsWith(k))
    return n>=0?n:kind>=0?kind:otherwise
}
function tierOf(sources){
    let tier=0
    for(const n of sources.sort((a,b)=>a-b))if(n>=thresholds[tier])tier++
    return tier
}
function active(doc,items){
    const owned=new Map(items.map(i=>[id(i),i]))
    const slots=new Set(Object.values(main(doc).heroDoll?.slots??{}).map(s=>s?.itemId).filter(Boolean))
    const ranks=[],seen=new Set()
    for(const key of slots){
        const item=owned.get(key)
        if(!item)continue
        for(const ref of main(item).itemUpgrades?.installed??[]){
            const child=owned.get(ref?.itemId)
            if(!child || child.disabled || seen.has(child))continue
            const profile=main(child).upgrade
            if(!/проклят(?:ье|ие)/iu.test(profile?.type))continue
            seen.add(child)
            const rank=Math.max(1,Math.min(10,Number(profile.rank)||1))
            ranks.push(Math.max(rarity(item),Math.floor((rank-1)/2)))
        }
    }
    let effect
    for(const e of values(doc.effects)){
        if(e.disabled || e.isSuppressed)continue
        if(main(e).curseEater?.managed)effect=main(e).curseEater
        if(e.statuses?.has?.("cursed") || e.statuses?.includes?.("cursed"))ranks.push(rarity(e,1))
    }
    const axe=items.find(cursedAxe)
    const without=tierOf(ranks)
    if(axe)ranks.push(rarity(axe,2))
    // Main may already have identified a legacy item. Trust the managed
    // effect instead of guessing from a free-text description or item name.
    const applied=Number.isInteger(effect?.tier)?Math.min(8,Math.max(0,effect.tier)):0
    const tier=Math.max(tierOf(ranks),applied)
    const selected=main(doc).curseEater?.abilities??effect?.abilities??doc.flags?.["rebreya-gen"]?.curseAbilities
    const choices=stats.filter(k=>Array.isArray(selected) && selected.includes(k))
    return {tier,prepared:doc._source||doc.system?._source?applied:0,
        abilities:choices.length===2?choices:[],without:axe?Math.min(tier,Math.max(without,applied-1)):tier}
}

// Share the existing gear adjustment path so attacks, skills, DC and saves
// observe the same modifier even on an unprepared Item export.
export function curseGear(doc,items,scan,gear,mods){
    const curse=scan.curse=active(doc,items)
    if(curse.tier<6)return gear
    if(!curse.abilities.length)scan.warnings.push("Пожиратель проклятий · не выбраны две характеристики")
    for(const k of stats){
        const n=Number(curse.tier===8 && curse.prepared<8)+Number(curse.prepared<6 && curse.abilities.includes(k))
        if(!n)continue
        const row=gear?.[k]
        const base=row?.value??Number(doc.system?.abilities?.[k]?.value??10+2*mods[k])
        const delta=mod(base+n)-mod(base)
        mods[k]+=delta
        ;(gear??={})[k]={value:base+n,initial:row?.initial??base,delta:(row?.delta??0)+delta,contribution:(row?.contribution??0)+delta}
    }
    return gear
}

function changeRolls(hero,amount,dc,applied){
    for(const a of hero.actions){
        if(a.srd?.device || a.tags.includes("magicItem"))continue
        const strike=a.type==="attack",spell=a.tags.includes("spell")
        if(dc && (spell || a.srd?.key && !a.srd.originKey))a.saveDC+=dc
        if(!amount || !(strike || spell) || applied?.has(a.sourceId) && a.tags.includes("weaponAttack"))continue
        a.attackBonus+=amount
        for(const p of a.attacks??[])p.attackBonus+=amount
    }
}
export function projectCurses(doc,hero,entry){
    const {tier,prepared,without,abilities}=entry
    if(!tier)return
    const srd=hero.srd
    srd.curseEater={tier,without}
    if(without<tier && (tier===8 || tier===6)){
        const changes={}
        for(const k of tier===8?stats:abilities){
            const score=srd.itemScores?.[k]?.value??Number(doc.system?.abilities?.[k]?.value??10+2*hero.abilityMods[k])
            changes[k]={delta:mod(score)-mod(score-1)}
        }
        const effect=srd.curseEater
        effect.decrease=Object.keys(changes)
        effect.loss=effect.decrease.filter(k=>changes[k].delta)
        effect.armor=abilityArmor(values(doc.items),doc.system.attributes?.ac?.calc,hero.abilityMods,changes)
    }
    if(tier>=2 && prepared<2){
        hero.baseMaxHP+=hero.proficiencyBonus
        hero.maxHP+=hero.proficiencyBonus
    }
    if(tier>=3)for(const k of stats){
        if(prepared>=3 && preparedSave(doc.system.abilities?.[k])!=null)continue
        hero.saveBonuses[k]=(hero.saveBonuses[k]??hero.abilityMods[k]??0)+1
    }
    const dc=Number(tier>=4)
    if(dc && Number.isFinite(srd.spellDC))srd.spellDC+=dc
    if(tier>=5 && prepared<5)hero.AC++
    if(tier>=7)for(const k of ["necrotic","psychic"])if(!hero.resistances.includes(k)){
        hero.resistances.push(k)
        ;(srd.curseEater.granted??=[]).push(k)
    }
    let applied
    if(prepared>=1)for(const item of values(doc.items)){
        if(item.type==="weapon" && values(item.system?.activities).some(a=>a.type==="attack" && !a.attack?.flat))
            (applied??=new Set()).add(id(item))
    }
    changeRolls(hero,1,dc,applied)
}

export function releaseCurse(ctx,hero){
    const {srd}=hero,source=srd.curseEater
    const {tier,without}=source
    if(tier===without)return
    source.tier=without
    if(!without)changeRolls(hero,-1,0)
    if(tier===2)hero.baseMaxHP=Math.max(1,hero.baseMaxHP-hero.proficiencyBonus)
    if(tier===3)for(const k of stats)hero.saveBonuses[k]--
    if(tier===4){srd.spellDC--;changeRolls(hero,0,-1)}
    if(tier===5)hero.AC--
    if(tier===7 && source.granted)hero.resistances=hero.resistances.filter(k=>!source.granted.includes(k))
    if(!source.decrease)return
    hero.AC-=source.armor
    for(const k of source.decrease){
        if(srd.itemScores?.[k])srd.itemScores[k].value--
        if(k==="str")raiseStrength(hero,strengthBeforeLoss(hero)-1,ctx.state,true)
        if(k==="con")srd.constitution--
    }
    for(const k of source.loss){
        if(k==="str")continue
        hero.abilityMods[k]--
        hero.saveBonuses[k]--
        if(k==="con")hero.baseMaxHP=Math.max(1,hero.baseMaxHP-hero.level)
        if(k==="dex"){
            hero.initiativeBonus--
            if(Number.isFinite(hero.stealth))hero.stealth--
        }
        if(k==="wis" && Number.isFinite(hero.passivePerception))hero.passivePerception--
        for(const skill of Object.values(srd.skills??{}))if(skill.ability===k)skill.total--
        if(srd.ability===k){srd.mod--;srd.spellDC--}
        for(const a of hero.actions){
            if(a.srd?.castAbility===k){
                a.srd.castMod--
                a.saveDC--
                a.attackBonus--
            }else if(a.type==="attack" && a.tags.includes(k) && !a.tags.includes("fixedAttack")){
                a.attackBonus--
                for(const p of a.attacks)if(p.tags.includes(k))p.attackBonus--
            }
        }
    }
}
