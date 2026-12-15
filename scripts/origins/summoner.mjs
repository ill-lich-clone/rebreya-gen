import {active,canRegainHP,heal,nearby,takeReaction} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"
import {summonTraits} from "./summon-traits.mjs"

export function bondFor(source){
    const boost=originRule(source,"summon-boost")
    if(!boost)return
    const master=originRule(source,"summon-master")
    return {hp:2*source.level,magic:source.level>=6 && boost.magical,physical:master?master.physical/2:0,flat:master?.flat??0}
}
function extra(bond,profile){
    const data=summonTraits[profile]
    return bond.hp+(data?data.hd*bond.physical:bond.flat)
}
// Recompute from the validated owner on the receiving side. Never take
// the worker's word for a modifier or the number of hit dice.
export function initialSummonHP(owner,row,profile){
    const b=owner.bond
    return profile.hp+(b && row.summonSize===1?extra(b,row.summonProfile):0)
}

function buffWeapons(t,bonus,data){
    const natural=bonus.magic && new Set(data?.natural)
    const mod=bonus.physical
    const visited=new Set(),restore=[]
    const adjust=a=>{
        if(visited.has(a))return
        visited.add(a)
        a.components?.forEach(adjust)
        a.alternatives?.forEach(adjust)
        if(a.type!=="attack" || !a.attacks?.length)return
        const attacks=a.attacks.map(p=>{
            const magic=natural && natural.has(p.sourceId||a.sourceId) && !p.tags.includes("magicWeapon")
            const gain=mod && (p.tags.includes("str") || p.tags.includes("dex"))?mod:0
            if(!magic && !gain)return p
            const damageParts=!gain || p.tags.includes("fixedDamage")?p.damageParts:
                p.damageParts.map((d,i)=>i?d:{...d,formula:"("+d.formula+") + "+gain})
            return {...p,attackBonus:p.attackBonus+(p.tags.includes("fixedAttack")?0:gain),
                tags:magic?[...p.tags,"magicWeapon"]:p.tags,damageParts,damageFormula:damageParts.map(p=>p.formula).join(" + ")}
        })
        if(attacks.every((p,i)=>p===a.attacks[i]))return
        const parts=attacks.flatMap(p=>p.damageParts)
        const tags=attacks.every(p=>p.tags.includes("magicWeapon")) && !a.tags.includes("magicWeapon")?[...a.tags,"magicWeapon"]:a.tags
        const patch={attacks,tags,attackBonus:attacks[0].attackBonus,damageParts:parts,damageFormula:parts.map(p=>p.formula).join(" + ")}
        if(a.constructor!==Object)patch.averageDamage=new a.constructor({...a,...patch}).averageDamage
        restore.push([a,Object.fromEntries(Object.keys(patch).map(k=>[k,a[k]]))])
        Object.assign(a,patch)
    }
    t.actions.forEach(adjust)
    return restore
}
function physical(t,n,defense){
    for(const k of ["str","dex","con"]){
        const old=t.abilityMods[k]??0
        t.abilityMods[k]=old+n
        t.saveBonuses[k]=(t.saveBonuses[k]??old)+n
    }
    for(const s of Object.values(t.srd.skills??{}))if(["str","dex","con"].includes(s.ability))s.total+=n
    for(const k of ["grappleBonus","escapeBonus"])if(Number.isFinite(t.srd[k]))t.srd[k]+=n
    if(defense)t.AC+=n
    t.initiativeBonus+=n
}

function release(t){
    const b=t.summonBond
    if(!b)return
    delete b.source.lastSummon
    delete t.summonBond
    t.baseMaxHP=Math.max(1,t.baseMaxHP-b.extra)
    t.maxHP=Math.max(1,t.maxHP-b.extra)
    t.currentHP=Math.min(t.currentHP,t.maxHP)
    if(b.physical)physical(t,-b.physical,b.defense)
    for(const [a,old] of b.restore)Object.assign(a,old)
}

export function bondGroup(source,members,details){
    if(details.split || details.key==="infused-servant" || details.key==="create-specter" || details.key==="children-of-the-night")return
    if(source.lastSummon)release(source.lastSummon)
    if(members.length!==1)return
    const b=bondFor(source)
    if(!b)return
    const [t]=members
    const meta=summonTraits[t.summonProfile]
    const hp=extra(b,t.summonProfile)
    t.currentHP+=hp
    t.maxHP+=hp
    t.baseMaxHP+=hp
    if(b.physical)physical(t,b.physical,meta?.dex)
    t.summonBond={...b,source,extra:hp,defense:meta?.dex,restore:buffWeapons(t,b,meta)}
    source.lastSummon=t
}
function responsive(ctx,b){
    const owner=b.source
    return !owner.srdBanished && !owner.srdIsolated && !owner.srdSuppressed && active(ctx,owner) && takeReaction(owner)
}
export function commandLive(ctx,t,missing){
    const b=t.summonBond
    if(!b?.physical || !(missing>0) || b.source.proficiencyBonus<missing ||
        !nearby(ctx,b.source,t,30) || !responsive(ctx,b))return 0
    ctx.sim.emit(ctx.state,"origin",b.source,{name:"Команда жить",targetId:t.id})
    return b.source.proficiencyBonus
}
export function returnSummon(ctx,t){
    const b=t.summonBond
    if(!b || b.returned || !canRegainHP(t) || !responsive(ctx,b))return
    b.returned=true
    ctx.sim.emit(ctx.state,"origin",b.source,{name:"Вернуть с того света",targetId:t.id})
    heal({...ctx,actor:b.source},t,b.hp)
}
