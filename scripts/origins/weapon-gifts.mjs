import {bladeOpportunity} from "./mastery.mjs"
import {spendCharge} from "./rush.mjs"
import {style} from "./arms.mjs"
import {attach,isWeapon,mod} from "../srd/core.mjs"
import {counterStrike} from "./strikes.mjs"
import {originRule,expend} from "./rules.mjs"
import {enemies,maxStrikes,signed} from "./active-common.mjs"

export const weaponDie=p=>Number(/d(\d+)/i.exec(p?.damageParts?.[0]?.formula || p?.damageFormula || "")?.[1]??0)
const melee=a=>isWeapon(a) && !a.tags.includes("ranged") && !a.tags.includes("rwak") && !a.tags.includes("spell")
const mine=(state,actor)=>state.turn?.actor===actor

export function earnedStrike({state,actor,action},critical=false){
    if(!actor.srd?.origins || !mine(state,actor) || actor.bonusSpent)return
    if(!critical && originRule(actor,"rampage"))actor.gnollTurn=state.srdTurn
    if(melee(action) && originRule(actor,"great-weapon-bonus"))actor.heavyTurn=state.srdTurn
}

export function weaponGifts(ctx,d,tags,add){
    const {actor,state}=ctx,{target,action,attackPart=action}=d
    if(ctx.ambush)add(actor.proficiencyBonus)
    if(ctx.squire && expend(actor,ctx.squire)){
        const die=weaponDie(attackPart)
        if(die)add("1d"+die)
    }
    if(d.critical)earnedStrike({...ctx,action},true)
    if(tags.includes("firearm") && !tags.includes("twoHanded") && !actor.srd.carriesShield &&
        !actor.srd.shieldBonus && !actor.srdHold && !action.srd?.offhand && !tags.includes("offhand") &&
        actor.banditRound!==state.round && d.margin>=5 && originRule(actor,"gunslinger")?.mode==="bandit"){
        const die=weaponDie(attackPart)
        if(die){add("1d"+die);actor.banditRound=state.round}
    }
    const opportunity=bladeOpportunity(actor,action,attackPart)
    const slow=opportunity && style(actor,"sword","hinder")
    if(slow)attach(ctx,target,{key:"blade-hampered",speedChange:-15,remaining:1,expireOnTarget:true})
    if(attackPart.guardStrike || d.paired || opportunity && !slow){
        const die=weaponDie(attackPart)
        if(die)add("1d"+die)
    }
    if(actor.originCharger && spendCharge(state,actor,target,action,attackPart)){
        const die=weaponDie(attackPart)
        if(die)add("1d"+die)
    }
    if(action.srd?.originKey==="natural-attack" && actor.srd.sizeRank>2 && originRule(actor,"natural-mastery")){
        const die=weaponDie(attackPart)
        if(die)add(Math.min(3,actor.srd.sizeRank-2)+"d"+die)
    }
    const fury=originRule(actor,"orc-fury")
    if(fury && (tags.includes("martial") || tags.includes("simple")) && !tags.includes("unarmed")){
        const die=weaponDie(attackPart)
        if(die && expend(actor,fury))add(fury.dice+"d"+die)
    }
    if(action.srd?.originKey!=="rampage" || actor.gnollFlurrySpent)return
    const hits=actor.gnollHits??=new Map()
    const times=(hits.get(target)??[]).filter(round=>state.round-round<10)
    times.push(state.round)
    if(times.length<4){hits.set(target,times);return}
    actor.gnollFlurrySpent=true
    delete actor.gnollHits
    add(actor.proficiencyBonus+"d6")
}

export function orcReprisal(ctx,defender){
    const {actor}=ctx,r=originRule(defender,"orc-fury")
    if(!r || !actor || actor===defender || actor.team===defender.team)return
    // The reaction follows Endurance, and does not share the extra damage limit.
    counterStrike(ctx,defender,actor,{key:r.key},"Убивать-убивать")
}

const earned={
    data:(a,r)=>({name:r.key==="rampage"?"Неистовство":"Мастер большого оружия",actionSlot:"bonus",range:Math.max(5,
        ...a.actions.filter(t=>melee(t) && t.actionSlot==="action").map(t=>t.reach??5))}),
    allowed:({actor,state},r)=>mine(state,actor) && (r.key==="rampage"?actor.gnollTurn:actor.heavyTurn)===(state.srdTurn??0),
    targets(ctx,ignore){
        return enemies(ctx,ignore).filter(t=>ignore || ctx.sim.meleeStrike(ctx.state,ctx.actor,t,null,true))
    },
    score:()=>8,
    run({sim,state,actor,roller,roundStats},[t]){
        const swing=sim.meleeStrike(state,actor,t,null,true)
        if(!swing)return
        sim.payActionResources(actor,swing.action)
        sim.resolveAttackDamage(state,actor,t,swing.action,roller,roundStats,swing.attack)
    }
}
const rampage={
    ...earned,variants:()=>["bite","claws","bonus"],
    data(a,r,v){
        if(v==="bonus")return earned.data(a,r)
        const bonus=mod(a,"str"),count=maxStrikes(a),bite=v==="bite"
        return {name:bite?"Клыки":"Когти",type:"attack",attackCount:count,
            attackBonus:a.proficiencyBonus+bonus,damageType:bite?"piercing":"slashing",
            damageFormula:"1d6"+signed(bonus),range:5,reach:5,
            tags:["mwak","weaponAttack","melee","simple","str",...count>1?["extraAttack"]:[]]}
    }
}
const spit={
    data:(a,r)=>({name:"Стихийный плевок",range:r.range,damageFormula:r.formula,damageType:r.damage}),
    targets:enemies,
    score:({actor},[t],r)=>t.immunities?.includes(r.damage)?0:6+5*(maxStrikes(actor)-1),
    run(ctx,[t],r){
        const {sim,state,actor,action,roller,roundStats}=ctx
        const swing=new action.constructor({id:action.id,name:action.name,type:"attack",range:r.range,
            attackBonus:mod(actor,"dex")+actor.proficiencyBonus,tags:["weaponAttack","rwak","ranged","dex"],
            damageType:r.damage,damageFormula:r.formula})
        sim.resolveAttackDamage(state,actor,t,swing,roller,roundStats)
        sim.finishAttackAction(ctx,t)
    }
}
export const weaponPowers={"element-spit":spit,rampage,"great-weapon-bonus":{...earned,variants:()=>["bonus"]}}
