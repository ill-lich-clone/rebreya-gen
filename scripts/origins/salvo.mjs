import {originRule} from "./rules.mjs"
import {hostile} from "./active-common.mjs"
import {weaponDamage} from "./mastery.mjs"
import {weaponDie} from "./weapon-gifts.mjs"
import {magazineOf} from "./reload.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {coverBetween} from "../scene/interposition.mjs"
import {shotsLeft} from "../srd/weapon-skills.mjs"

export function arrows(ctx,target,part,last){
    const {actor:a,action,state,sim,roller,roundStats}=ctx
    if(!action.srd?.arrows || state.turn?.actor!==a || a.srdSlowed || part.opportunity)return false
    const limit=Math.min(a.level>=15?4:a.level>=9?3:2,shotsLeft(a,action))
    if(limit<2)return false
    const targets=[target]
    for(const t of state.combatants){
        if(t===target || sim.distance(state,t,target)>30 || !hostile(ctx,t) || !sim.canTarget(state,a,t,action))continue
        targets.push(t)
        if(targets.length===limit)break
    }
    if(targets.length===1)return false
    const accuracy=a.originAim
    const adjusted={...part,attackBonus:part.attackBonus-targets.length}
    sim.emit(state,"origin",a,{targetId:target.id,name:"Множественный выстрел ×"+targets.length})
    for(const [i,t] of targets.entries()){
        if(!sim.canAct(a) || shotsLeft(a,action)<1)break
        if(t.dead || !t.currentHP || !sim.canTarget(state,a,t,action))continue
        a.originAim=accuracy
        sim.resolveAttackDamage(state,a,t,action,roller,roundStats,adjusted,null,null,last && i===targets.length-1)
    }
    delete a.originAim
    return true
}

export function scatter(ctx,target,part,roll,total,threshold){
    const {state,actor:a,action,sim,roller}=ctx,g=magazineOf(a,action)
    if(roll===1 || !g?.scatter)return
    const expert=originRule(a,"scatter")
    const bonus=expert?a.abilityMods[part.tags?.includes("str")?"str":"dex"]:0
    let others=0
    for(const t of state.combatants){
        if(t===target || !t.position || t.dead || t.srdIsolated || sim.distance(state,t,target)>5 ||
            state.world && (!state.world.lineOfEffect(target,t) || !state.world.lineOfEffect(a,t)))continue
        const ac=getArmorClass(t,coverBetween(state,a,t))
        if(!Number.isFinite(ac) || roll<threshold && total<ac)continue
        others++
        const amount=roller.roll(g.scatter)+bonus
        sim.emit(state,"origin",a,{targetId:t.id,name:"Разброс"})
        weaponDamage(ctx,t,Math.max(0,amount),part.damageParts[0].type)
    }
    if(!others && expert)ctx.scatter=Math.max(0,roller.roll(g.scatter)+bonus)
}

export function bulkyStrike(actor,action,attacks){
    const gun=magazineOf(actor,action)
    if(!gun?.bulky || attacks.length<2)return attacks
    const primary=attacks[0]
    if(!originRule(actor,"bulky-weapon"))return [primary]
    const die=weaponDie(primary)
    return die?[{...primary,bulkyDice:(attacks.length-1)+"d"+die}]:[primary]
}

export function volley(ctx,targets,record){
    const {actor:a,state,action,sim}=ctx
    const g=magazineOf(a,action),auto=g.cost===6
    const left=a.pools[g.key]
    if(!left || g.jammed)return {targets:[]}
    const amount=auto?left:Math.min(targets.length,left)
    a.pools[g.key]-=amount
    record(a,action.sourceName || action.name,amount)
    if(!auto)return {targets:targets.slice(0,amount)}
    const shield=originRule(a,"covering-fire") && targets.some(t=>t.team===a.team)
    if(!shield)return {targets}
    for(const t of targets)if(t.team===a.team)t.coveringFire=true
    sim.emit(state,"origin",a,{name:"Защитный огонь"})
    return {targets:targets.filter(t=>t.team!==a.team),half:true}
}
