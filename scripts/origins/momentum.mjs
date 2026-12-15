import {whirlPlan} from "./sweep.mjs"
import {active,attach,mod,sizeRank} from "../srd/core.mjs"
import {escapeDC} from "../srd/checks.mjs"
import {blockReactions} from "../srd/compulsion.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {dropObject} from "../srd/objects.mjs"
import {originRule,originRules} from "./rules.mjs"
import {weaponDie} from "./weapon-gifts.mjs"

export const technique=(a,key,mode)=>originRules(a,key).some(r=>r.mode===mode)
export function mainMelee(item,action){
    if(action.type!=="attack" || !action.tags.includes("mwak"))return
    const p=item.system.properties,has=k=>!!(p?.has?.(k)??p?.includes?.(k))
    const style={power:has("lchPower"),swing:has("lchSwing"),back:has("lchBackswing"),
        whirl:has("lchWhirl"),reach:has("lchReach"),chain:item.system.type?.baseItem==="tsep-chain"}
    if(Object.values(style).some(Boolean))action.srd={...action.srd,meleeStyle:style}
}

export function reverseThrow(a,Action){
    const extra=[]
    for(const act of a.actions){
        if(!act.srd?.meleeStyle?.back || act.actionSlot!=="action")continue
        const p=act.attacks[0]
        if(!p)continue
        const tags=[...act.tags.filter(t=>!["mwak","melee","extraAttack","reach"].includes(t)),"rwak","ranged","thrown"]
        extra.push(new Action({...act,id:act.id+"-reverse",name:act.sourceName+" · Обратный бросок",actionSlot:"bonus",
            range:30,reach:5,tags,attackCount:1,attacks:[{...p,tags,reach:5,range:30}],damageParts:p.damageParts,
            damageFormula:p.damageFormula,srd:{reverse:true,normalRange:15,weaponEffect:act.srd.weaponEffect}}))
    }
    a.actions.push(...extra)
}

function momentum(a,turn){
    if(a.windup?.turn!==turn)a.windup={turn,first:new Map()}
    return a.windup
}
function guarded(ctx,part,wind){
    const {actor:a,state,sim}=ctx
    if(!technique(a,"sweep","guard") || a.bonusSpent || a.srdSlowed || a.originDazed || a.guardDice ||
        a.currentHP*2>a.maxHP || wind.swept || !active(ctx,a))return false
    const limit=a.proficiencyBonus
    let n=0
    for(const t of state.combatants){
        if(a!==t && t.position && !t.dead && sim.distance(state,a,t)<=(part.reach||5) &&
            state.world?.lineOfEffect(a,t)!==false && ++n>=limit)break
    }
    if(!n)return false
    a.bonusSpent=true
    a.guardDice={n,until:state.round+10}
    sim.emit(state,"origin",a,{name:"Защитный вихрь"})
    return true
}

export function windup(ctx,t,part,armor){
    const {actor:a,state,action}=ctx
    if(part.opportunity || state.turn?.actor!==a)return 0
    const wind=momentum(a,state.srdTurn??0),key=action.sourceId,r=action.srd.meleeStyle
    const prev=wind.first.get(key)
    ctx.wind={wind,r,key,t,part}
    let bonus=r.whirl?whirlPlan(ctx,t,part,wind):0
    const strong=mod(a,"str")
    if(r.power && prev && !wind.powered){
        wind.powered=true
        const object=technique(a,"force-strike","disarm") && sizeRank(t)<=sizeRank(a)+1 &&
            !(a.disarmedUntil>state.round) && t.srd?.heldObjects?.find(o=>!o.reserve && !t.srdDropped?.has(o.sourceId))
        if(object)ctx.wind.disarm=object
        else if(technique(a,"force-strike","strong"))ctx.forceBonus=strong
        else if(technique(a,"force-strike","terrain") && t.position)ctx.wind.crack=true
        else ctx.forceBonus=Math.ceil(strong/2)
    }
    if(r.swing && prev && prev.target!==t && (!wind.swept || technique(a,"sweep","repeat"))){
        wind.swept=true
        if(technique(a,"sweep","flexible") && part.attackBonus+11>=armor){
            if(t.reactionAvailable && t.actions.some(x=>x.actionSlot==="reaction"))ctx.wind.block=true
            else ctx.extraSwing=true
        }else bonus+=2
    }
    if(r.back && prev?.miss && !wind.back){
        wind.back=true
        if(originRule(a,"backswing") && a.currentHP*4<=a.maxHP)ctx.wind.step=true
        else if(originRule(a,"backswing") && strong>0 && part.attackBonus+11>=armor)
            ctx.forceBonus=(ctx.forceBonus||0)+2*strong
        else bonus+=2
    }
    return bonus
}
export function windResult(ctx,hit,total){
    const {wind,r,key,t,part,disarm,crack,block,step}=ctx.wind
    const {actor:a,state,sim,action}=ctx
    wind.first.set(key,{target:t,miss:!hit})
    if(r.back && action.actionSlot==="action" && originRule(a,"backswing"))a.reverseWeapon=key
    if(r.swing && guarded(ctx,part,wind))wind.swept=true
    if(hit && disarm && !t.dead){
        a.disarmedUntil=state.round+10
        if(!escapeDC(ctx,t,total,a))dropObject(ctx,t,disarm)
    }
    if(crack){
        const zone={kind:"difficultTerrain",position:{...t.position},radius:2.5,blockedByWalls:true}
        attach(ctx,a,{key:"fracture-"+(state.srdSerial??0),remaining:10,zone})
    }
    if(block && !t.dead)blockReactions(attach(ctx,t,{key:"sweep-silence",remaining:1,expireOnTarget:true}))
    if(step && active(ctx,a)){
        const reach=Math.max(5,...t.actions.filter(w=>w.tags.includes("mwak")).map(w=>w.reach))
        const feet=reach+5-sim.distance(state,a,t)
        if(feet>0)sim.reactionRetreat({...ctx,actor:t},a,feet,true)
    }
}
export function windDice(ctx,part,add){
    if(ctx.forceBonus)add(ctx.forceBonus)
    if(ctx.extraSwing || ctx.action.srd?.reverse){
        const die=weaponDie(part)
        if(die)add("1d"+die)
    }
}
export function sweepDefense(ctx,target,amount){
    const {n,until}=target.guardDice
    delete target.guardDice
    return ctx.state.round>=until?amount:Math.max(0,amount-ctx.roller.roll(n+"d4"))
}
