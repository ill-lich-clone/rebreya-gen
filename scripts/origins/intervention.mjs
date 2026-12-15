export {flankBoundary} from "./flanking.mjs"
import {rememberBanner} from "./banner.mjs"
import {getArmorClass} from "../srd/armor.mjs"
import {active,canReact,canSee,nearby,srdCanTarget,takeReaction} from "../srd/core.mjs"
import {charged,expend,originRule} from "./rules.mjs"
import {changeDoor,travelStep} from "../combat/scene-combat.mjs"

export function rememberDefenders(state,a,distance){
    const r=a.srd?.origins?.rules
    if(r?.banner)rememberBanner(state,a)
    if(r?.["aristocratic-charm"])(state.aristocrats??=new Set()).add(a)
    if(r?.["vigilant-guardian"])(state.originSentinels??=new Set()).add(a)
    if(r?.["shield-cover"]){
        ;(state.shieldBearers??=new Set()).add(a)
        state.shieldDistance??=distance
    }
    if(r?.sentinel)(state.sentries??=new Set()).add(a)
    if(r?.["flank-expert"]){
        state.flanks??=new Map()
        ;(state.flankTeams??=new Set()).add(a.team)
    }
    if(r?.["polearm-master"] || r?.chain)(state.polearms??=new Set()).add(a)
    if(r?.["oath-channel"]){
        const name=r.oath?.[0]?.name
        if(name==="devotion")(state.holyGuards??=new Set()).add(a)
        if(name==="nir")(state.oathArchers??=new Set()).add(a)
        if(name==="vengeance" || name==="breaker")(state.oathWatch??=new Set()).add(a)
    }
    if(r?.["oath-feature"] && r["lay-on-hands"] && r.oath?.[0]?.name==="arcana")
        (state.weavers??=new Set()).add(a)
    if(r?.["field-command"]?.some(x=>x.mode==="cry"))(state.fieldCommanders??=new Set()).add(a)
    if(r?.courage)(state.encouragers??=new Set()).add(a)
    if(r?.["living-command"])(state.liveCommanders??=new Set()).add(a)
    if(r?.["star-sign"])(state.stargazers??=new Set()).add(a)
    if(r?.["flash-of-genius"])(state.inventors??=new Set()).add(a)
    if(r?.["white-moon"])(state.whiteMages??=new Set()).add(a)
    if(r?.["mage-slayer"])state.mageSlayers=true
    if(r?.solidarity)(state.originDefenders??=new Set()).add(a)
    if(r?.interception)(state.originInterceptors??=new Set()).add(a)
    if(r?.["wings-guard"])(state.originWings??=new Set()).add(a)
}

function defends(ctx,a,t,r){
    return a!==t && a.team===t.team && t.team!==ctx.actor.team && charged(a,r) &&
        canReact(a) && active(ctx,a) && nearby(ctx,a,t,r.range) && canSee(ctx,a,t)
}
function canSwitch({state,actor,action},a,t){
    if(a.srdIsolated || t.srdIsolated || !srdCanTarget(actor,a,action) ||
        a.currentHP+a.tempHP<=t.currentHP+t.tempHP)return false
    if(!state.world)return true
    const others=state.combatants.filter(c=>c!==a && c!==t)
    return state.world.lineOfEffect(a,t) && state.world.canPlace(t,a.position,others) &&
        state.world.canPlace(a,t.position,others)
}

// This trigger takes the already confirmed hit. No second roll against the guardian's AC.
export function takeHit(ctx,t){
    const {sim,state,roller,roundStats}=ctx
    for(const a of state.originSentinels){
        const r=originRule(a,"vigilant-guardian")
        if(!defends(ctx,a,t,r) || !canSwitch(ctx,a,t) || !takeReaction(a) || !expend(a,r))continue
        const old=t.position
        t.position=a.position
        a.position=old
        sim.emit(state,"origin",a,{targetId:t.id,name:"Бдительный страж"})
        sim.moved(state,t,roller,roundStats,0)
        sim.moved(state,a,roller,roundStats,0)
        return a
    }
    return t
}

function interceptPath(ctx,a,t){
    const {state,sim}=ctx
    const ready=sim.reactionAttack(state,a,t,null,true)
    if(ready)return {ready}
    const budget=sim.fullMovement(a)/2
    if(!budget || a.srdHold || !sim.canTravel(state,a) || sim.distance(state,a,t)>budget+15)return
    const path=state.world?state.world.path(a,t,5,state.combatants):
        [sim.chooseMovementPosition(state,a,t,5,budget/5)]
    if(!path?.length)return
    let left=budget
    for(const step of path){
        if(!sim.allowsApproach(a,t,step) || step.teleport || (left-=step.cost??0)<0)return
    }
    const projected={...a,position:path.at(-1)}
    const pair=sim.reactionAttack(state,projected,t,null,true)
    return pair && {ready:pair,path,budget}
}
function advance(ctx,a,t,{path,budget}){
    const {sim,state,roller,roundStats}=ctx
    const spent=a.movementSpent,parity=a.diagonalSteps
    a.diagonalSteps=a.movementSpent=0
    // Moving on another creature's turn has a separate allowance.
    try{
        const left=()=>Math.min(budget,sim.fullMovement(a)/2)-a.movementSpent
        for(const step of path){
            if(!state.world){
                if(sim.resolveOpportunityAttacks(state,a,a.position,step,roller,roundStats,true)===false)return false
                const feet=sim.distance(state,a,{...a,position:step})
                a.position=step
                sim.moved(state,a,roller,roundStats,feet)
            }else{
                if(step.doorId && !state.world.doors.get(step.doorId) && !changeDoor(sim,state,a,step.doorId,true))return false
                if(!travelStep(sim,state,a,step,roller,roundStats,left,t,true))return false
            }
        }
        return true
    }finally{
        a.movementSpent=spent
        a.diagonalSteps=parity
    }
}

export function solidarity(ctx,t){
    const {sim,state,actor,roller,roundStats}=ctx
    for(const a of state.originDefenders){
        const r=originRule(a,"solidarity")
        if(!defends(ctx,a,t,r) || !canSee(ctx,a,actor))continue
        const plan=interceptPath(ctx,a,actor)
        if(!plan || !takeReaction(a) || !expend(a,r))continue
        const label="Сплочённость"
        sim.emit(state,"origin",a,{name:label,targetId:actor.id})
        if(plan.path && !advance(ctx,a,actor,plan))continue
        const {action,attack}=plan.ready
        if(!active(ctx,a) || !active(ctx,actor) || !sim.canTarget(state,a,actor,action) ||
            !sim.isActionAvailable(action,state.options,a))continue
        a.actionUses[label]=(a.actionUses[label]||0)+1
        sim.payActionResources(a,action)
        if(sim.resolveAttackDamage(state,a,actor,action,roller,roundStats,{...attack,opportunity:true},null,{candidates:()=>[]}))
            return r.penalty
    }
    return 0
}

export function guardWings(ctx,{target:t,attackTotal,cover}){
    const ac=getArmorClass(t,cover)
    for(const a of ctx.state.originWings){
        const r=originRule(a,"wings-guard")
        if(a.team!==t.team || !charged(a,r) || attackTotal>=ac+a.proficiencyBonus || !canReact(a) ||
            !active(ctx,a) || a!==t && (!nearby(ctx,a,t,r.range) || !canSee(ctx,a,t)) || !takeReaction(a))continue
        expend(a,r)
        ctx.sim.log(ctx.state,a.name+" — Защитные крылья, атака по "+t.name+" промахнулась")
        return true
    }
    return false
}
export function intercept(ctx,t,value){
    for(const a of ctx.state.originInterceptors){
        if(a.team!==t.team || a.team===ctx.actor.team || !canReact(a) || !active(ctx,a) || !canSee(ctx,a,ctx.actor))continue
        let reach=a.srd.carriesShield || a.srd.shield?5:0
        for(const action of a.actions)if(!action.disabled && action.type==="attack" &&
            (action.tags.includes("simple") || action.tags.includes("martial")))
            reach=Math.max(reach,5,action.reach??0)
        if(!reach || !nearby(ctx,a,t,reach) || !takeReaction(a))continue
        const reduction=Math.min(value,Math.max(0,a.level-(a.lostHitDice??0)))
        ctx.sim.log(ctx.state,a.name+" — Перехват, поглощено "+reduction)
        return value-reduction
    }
    return value
}

export function starSign(ctx,target,missing){
    if(!(missing>0 && missing<=4))return 0
    for(const a of ctx.state.stargazers){
        if(a.team!==target.team || !active(ctx,a) || a.excluded || a.srdIsolated!==target.srdIsolated &&
            (a.srdIsolated || target.srdIsolated))continue
        if(!expend(a,originRule(a,"star-sign")))continue
        const bonus=ctx.roller.die(4)
        ctx.sim.log(ctx.state,a.name+" — Знак звёзд, "+target.name+" +"+bonus)
        return bonus
    }
    return 0
}

export function flash(ctx,target,missing){
    if(!(missing>0))return 0
    for(const a of ctx.state.inventors){
        const value=a.abilityMods.int
        if(!(value>=missing) || a.team!==target.team || !canReact(a) || !active(ctx,a) ||
            a!==target && (!nearby(ctx,a,target,30) || !canSee(ctx,a,target)))continue
        if(!expend(a,originRule(a,"flash-of-genius")) || !takeReaction(a))continue
        ctx.sim.emit(ctx.state,"origin",a,{name:"Проблеск гениальности",targetId:target.id,amount:value})
        return value
    }
    return 0
}
