import {getSaveBonus} from "../combat/actor-stats.mjs"
import {attach,canRegainHP,heal,kind,mod,push,save} from "../srd/core.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {originAmount,originRule,originRules,charged,expend} from "./rules.mjs"
import {chooseFirst,control,difficulty,healPriority,maxStrikes,signed,wounded} from "./active-common.mjs"

function breathData(actor,r,mode){
    const acid=r.key==="acid-spit",metal=r.key==="metallic-breath"
    const shape=metal?"cone":r.shape
    const range=r.range??15
    const level=actor.level
    const modern=1+Number(level>=5)+Number(level>=11)+Number(level>=17)
    const dice=metal?"":acid?Math.max(2,modern)+"d10":r.scaling==="pb-con"?
        actor.proficiencyBonus+"d10"+signed(mod(actor,"con")):r.modern?modern+"d10":
        (2+Number(level>=6)+Number(level>=11)+Number(level>=16))+"d6"
    const variant=mode==="weaken"?"Изнуряющее дыхание":"Отталкивающее дыхание"
    return {name:metal?variant:acid?"Кислотный плевок":"Оружие дыхания",saveDC:difficulty(actor,r),
        saveAbility:metal?(mode==="weaken"?"con":"str"):r.save,range,damageFormula:dice,
        damageType:acid?"acid":r.damage??"",tags:metal||acid?[]:["saveHalf"],
        ...(shape && {isAoE:true,areaSize:range,areaWidth:5,aoeAngle:90,areaOrigin:"source",aoeShape:shape,targetCount:20})}
}

const area={
    variants:r=>r.key==="metallic-breath"?["weaken","repel"]:[""],
    data:breathData,
    targets:chooseFirst,
    score(ctx,targets,r){
        const {action,actor}=ctx
        const metal=r.key==="metallic-breath"
        const m=/^(\d+)d(\d+)([+-]\d+)?$/.exec(action.damageFormula)
        const amount=metal?(action.srd.originVariant==="weaken"?12:6):m?Number(m[1])*(Number(m[2])+1)/2+Number(m[3]||0):0
        let value=0
        for(const t of targets){
            if(t.dead || !t.currentHP)continue
            const type=action.damageType
            const factor=ctx.state.options.useResistances===false || !type?1:t.immunities?.includes(type)?0:
                t.resistances?.includes(type)?.5:t.vulnerabilities?.includes(type)?2:1
            const success=Math.max(0,Math.min(1,(21+getSaveBonus(t,action.saveAbility)-action.saveDC)/20))
            value+=(t.team===actor.team?-1.3:1)*factor*amount*(1-success*(action.tags.includes("saveHalf")?.5:1))
        }
        return value>0?value+(r.slot==="attack"?Math.max(0,maxStrikes(actor)-1)*5:0):0
    },
    run(ctx,targets,r){
        const {sim,state,actor,action,roller,roundStats}=ctx
        if(r.key==="metallic-breath"){
            for(const t of targets)if(!save(ctx,t,action.saveAbility)){
                if(action.srd.originVariant==="weaken")control(ctx,t,"incapacitated")
                else {
                    push(ctx,t,20)
                    control(ctx,t,"prone",{remaining:0})
                }
            }
        }else {
            const parts=sim.rollDamageParts(roller,action,action)
            sim.logDamageRoll(state,actor,action,parts,targets)
            for(const t of targets)if(!t.dead)sim.resolveSaveDamage(state,actor,t,action,roller,roundStats,parts)
        }
        if(r.slot==="attack")sim.finishAttackAction(ctx,targets.find(t=>t.team!==actor.team && !t.dead && t.currentHP>0))
    }
}
export const healing={
    data(actor,r){
        return {name:"Исцеляющие руки",range:5,
            healingFormula:r.amount==="pbd4"?actor.proficiencyBonus+"d4":String(originAmount(actor,r.amount,r))}
    },
    targets:wounded,
    aid:true,
    score(ctx,[t]){
        return t.currentHP<=0?90:healPriority(t)>.55?8:ctx.action.actionSlot==="bonus"?3:0.5
    },
    run(ctx,[t]){heal(ctx,t,ctx.roller.roll(ctx.action.healingFormula))}
}

const dice=[1,4,6,8,10,12]
function natural(actor,r){
    const jaws=r.key==="hungry-jaws"
    const part=jaws?originRules(actor,"natural-attack").find(p=>p.type==="piercing"):r
    if(!part)return
    const monk=actor.srd?.classes?.monk
    const unarmored=monk && !actor.srd.armored && !actor.srd.carriesShield
    let die=part.die
    if(part.brawl){
        const base=actor.level>=17?8:actor.level>=12?6:4
        die=actor.srd.carriesShield || actor.srd.handsUsed>0 || actor.srdHold?base:base+2
    }
    if(unarmored && !part.vampire && !part.dice){
        const base=monk>=17?10:monk>=11?8:monk>=5?6:4
        die=Math.max(die,part.upgrade?dice[dice.indexOf(base)+1]:base)
    }
    const count=jaws?1:maxStrikes(actor)
    const ability=part.ability || (unarmored && mod(actor,"dex")>mod(actor,"str")?"dex":"str")
    const empowered=part.vampire && originRule(actor,"dhampir-strike")
    const bonus=mod(actor,ability)+(empowered?1:0)
    const reach=originRule(actor,"long-limbed")?.reach||0
    const name=jaws?"Голодная пасть":part.vampire?"Укус вампира":part.type==="slashing"?"Когти":
        part.type==="piercing"?"Укус или рога":"Безоружный удар"
    return {name,type:"attack",actionSlot:jaws?"bonus":"action",attackCount:count,
        damageFormula:(part.dice??1)+"d"+die+signed(bonus),attackBonus:actor.proficiencyBonus+bonus,
        damageType:part.type,range:5+reach,reach:5+reach,
        tags:["weaponAttack","melee","mwak",ability,...part.vampire || originRule(actor,"natural-mastery")?["simple",...empowered?["magicWeapon"]:[]]:["unarmed"],...count>1?["extraAttack"]:[]],
        ...(reach && {srd:{turnReach:reach}})}
}

export function naturalHit(ctx,t,action,result,rolled){
    const {actor}=ctx
    const r=actor.srd?.origins?.rules[action.srd.originKey]?.[action.srd.originIndex]
    if(!r || actor.dead)return
    if(r.key==="hungry-jaws"){
        const n=r.amount==="dice"?Math.max(1,(rolled[0]?.amount??0)-mod(actor,"str")):Math.max(1,originAmount(actor,r.amount,r))
        offerTemporaryHP(actor,n)
    }
    if(!r.vampire || !charged(actor,r) || ["construct","undead"].includes(kind(t)))return
    const n=result.adjustedParts.find(p=>p.type==="piercing")?.adjusted??0
    if(!n || !expend(actor,r))return
    if(actor.currentHP<actor.maxHP && canRegainHP(actor))heal(ctx,actor,n)
    else actor.biteBonus=n
}
export const physical={
    "healing-hands":healing,
    breath:area,"acid-spit":area,"metallic-breath":area,
    "natural-attack":{data:natural,unlimited:true},"hungry-jaws":{data:natural}
}
