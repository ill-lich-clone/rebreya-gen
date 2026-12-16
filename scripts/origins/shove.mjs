import {effectSuppressed} from "../scene/space-guards.mjs"
import {gripSize} from "./grip.mjs"
import {body,hitsBody} from "../scene/geometry.mjs"
import {gridDirections} from "../scene/path.mjs"
import {active,canReact,damage,push,save,takeReaction} from "../srd/core.mjs"
import {shoveMargin} from "../srd/checks.mjs"
import {charged,originRule,expend} from "./rules.mjs"
import {enemies} from "./active-common.mjs"

function stepAside(ctx,t,pos,grid){
    const {state,sim,actor:a}=ctx
    if(!canReact(t) || !active(ctx,t) || !sim.fullMovement(t))return false
    const travel=state.world.forcedMovement(t,state.combatants)
    const blocked=body(grid,pos),from=body(grid,a)
    const alignment=([x,y])=>Math.abs((blocked.x-from.x)*x+(blocked.y-from.y)*y)
    const step=grid.type?1:5/grid.feet
    for(const [dx,dy] of [...gridDirections(grid)].sort((u,v)=>alignment(u)-alignment(v))){
        const p={...t.position,x:t.position.x+dx*step,y:t.position.y+dy*step}
        const other=body(grid,t,p)
        if(hitsBody(other,other,blocked) || !travel(p) || state.world.distance(t,{...t,position:p})>5)continue
        if(!takeReaction(t) || !save(ctx,t,"dex",12+a.proficiencyBonus))return false
        t.position=p
        sim.moved(state,t,ctx.roller,ctx.roundStats,5)
        return true
    }
    return false
}
function collision(ctx,t,position,grid,feet){
    const {state,roller}=ctx
    if(!state.world?.forcedMovement)return false
    const start=body(grid,t),end=body(grid,t,position)
    const obstacle=state.world.forcedMovement(t,[])(position) && state.combatants.find(o=>o!==t && o.position && !o.dead && !o.srdIsolated &&
        hitsBody(start,end,body(grid,o)) && !hitsBody(start,start,body(grid,o)))
    if(obstacle && stepAside(ctx,obstacle,{...t,position},grid))return true
    const amount=roller.roll(Math.min(10,Math.floor(feet/5))+"d6")
    damage(ctx,t,amount,"bludgeoning")
    if(obstacle)damage(ctx,obstacle,amount,"bludgeoning")
    return false
}

export function shove(ctx,t){
    const {actor:a,sim}=ctx
    const strong=originRule(a,"strong-shove")
    const margin=!active(ctx,t)?Infinity:shoveMargin(ctx,a,t,strong && !sim.fullMovement(t)?2:0)
    if(margin<=0)return
    const base=(originRule(a,"shove")?.distance??5)+(a.originGrowth?.mode==="heroism"?5:0)
    const feet=strong && margin>=strong.margin?2*base:base
    const provoke=!!originRule(a,"reactive-shove")
    const onBlocked=strong?(p,grid,n)=>collision(ctx,t,p,grid,n):undefined
    push(ctx,t,feet,{provoke,onBlocked})
}

const targets=(ctx,ignore)=>enemies(ctx,ignore).filter(t=>gripSize(ctx.actor,t) && t!==ctx.actor.srdHold?.target)
const shoveShield={
    data:()=>({name:"Толчок щитом",actionSlot:"bonus",range:5}),
    allowed:({actor:a,state})=>a.srd.carriesShield && a.originWeaponTurn===(state.srdTurn??0),
    targets,
    score:({actor:a,sim,state})=>sim.isRangedOrCaster(a,state.options)?7:2,
    run(ctx,[t]){shove(ctx,t)}
}
const haste=a=>!a.hasteSpent && !a.srdSlowed && !a.srdFetid && !a.originWhip && a.activeEffects?.some(e=>e.hastedWeaponAttack && !effectSuppressed(a,e))
const extra=a=>charged(a,originRule(a,"reactive-shove")) || originRule(a,"reactive-shove") && haste(a)
const force={
    data:()=>({name:"Сильный толчок",range:5}),
    targets,
    payOnHit:true,
    score:({actor:a,sim,state})=>extra(a)?17:sim.isRangedOrCaster(a,state.options)?4:2,
    run(ctx,[t]){
        const {actor:a,sim}=ctx
        const r=originRule(a,"reactive-shove")
        const free=extra(a)
        if(free){
            if(haste(a))a.hasteSpent=true
            else expend(a,r)
            a.actionUses[ctx.action.name]=(a.actionUses[ctx.action.name]??0)+1
        }else sim.consumeAction(a,ctx.action)
        shove(ctx,t)
        if(!free)sim.finishAttackAction(ctx,t)
    }
}
export const shovePowers={"shield-master":shoveShield,shove:force}
