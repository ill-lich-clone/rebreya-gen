import {active,mod,sizeRank,takeReaction} from "../srd/core.mjs"
import {grappleContest} from "../srd/checks.mjs"
import {enemies,signed} from "./active-common.mjs"
import {originRule} from "./rules.mjs"

function captive(a){
    const t=a.srdHold?.target
    if(t && t.currentHP>0 && !t.dead && t.team!==a.team && t.team!=="neutral")return t
}

// One confirmed hit, one reaction, one contest. A failed contest splits the
// raw damage. Each recipient keeps its own immunities and damage reduction.
export function livingShield(ctx,holder){
    const t=captive(holder)
    if(!t || !active(ctx,holder) || !takeReaction(holder))return holder
    const success=grappleContest({...ctx,actor:holder},holder,t)
    ctx.sim.emit(ctx.state,"origin",holder,{targetId:t.id,name:"Живой щит",success})
    if(success)return t
    ctx.splitWith=t
    return holder
}

export function collateral(ctx,t,parts,multiplier=1){
    if(!t || t.dead || !parts?.length)return
    const {sim,state,actor,action,roller,roundStats}=ctx
    const result=sim.finalizeRolledTypedDamage(state,t,parts,{action,multiplier,actor})
    sim.applyDamage(state,actor,t,action,result.total,roundStats,
        {adjusted:true,parts:result.adjustedParts,roller,immune:result.immune})
}

const sizeDice=[null,"1d6","1d8","1d10","1d12","2d6"]
function die(a){
    const t=captive(a)
    if(!t)return
    const rank=sizeRank(t)
    if(rank<sizeRank(a) || rank===sizeRank(a) && a.srd.strength>=20)return sizeDice[rank]
}

export const arenaPowers={gladiator:{
    data:()=>({name:"Животный гладиатор",range:5}),
    targets(ctx,ignore){
        const other=captive(ctx.actor)
        return die(ctx.actor)?enemies(ctx,ignore).filter(t=>t!==other):[]
    },
    score:({actor})=>2*(4+mod(actor,"str")),
    run(ctx,[t]){
        const {actor:a,sim,state,roller,roundStats}=ctx
        const bonus=mod(a,"str")
        const action=new ctx.action.constructor({id:ctx.action.id,type:"attack",name:ctx.action.name,reach:5,range:5,
            actionSlot:"action",attackBonus:bonus+(originRule(a,"brawler")?a.proficiencyBonus:0),
            damageFormula:die(a)+signed(bonus),damageType:"bludgeoning",
            tags:["weaponAttack","mwak","melee","str","improvised"],srd:{arena:true}})
        sim.resolveAttackDamage(state,a,t,action,roller,roundStats)
        sim.finishAttackAction(ctx,t)
    }
}}
