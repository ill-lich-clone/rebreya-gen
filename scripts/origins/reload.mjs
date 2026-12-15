import {canInteract,useInteraction} from "../origins/interactions.mjs"
import {originRule} from "./rules.mjs"
import {freeHand} from "../srd/objects.mjs"
import {has} from "../srd/core.mjs"

export const magazineOf=(actor,action)=>actor?.srd?.magazines?.[action.srd?.magazine]
const available=(a,g)=>a.pools[g.key]??0
const readyBonus=a=>!a.bonusSpent && !a.srdSlowed && !a.originDazed && !a.srdFetid
const fast=a=>!!originRule(a,"fast-reload")
export function gunReady(a,action){
    const g=magazineOf(a,action)
    if(!g || a.srdDropped?.has(g.id) || g.jammed || g.spent || g.bulky && (action.actionSlot==="bonus" ||
        !has(a,"prone") && !readyBonus(a)))return false
    if(action.srd.sidearm && a.originSidearm!==g.id || g.payload && !g.payload[0])return false
    return available(a,g)>=(action.srd.volley?1:g.cost)
}
function note({actor,sim,state},label){
    actor.actionUses[label]=(actor.actionUses[label]??0)+1
    sim.emit(state,"origin",actor,{name:label})
}
function pay(ctx,interact,bonus,full){
    const {actor:a,sim,state}=ctx
    if(interact && canInteract(a,state))useInteraction(a,state)
    else if(bonus && readyBonus(a))a.bonusSpent=true
    else if(!full || !sim.spendTurnAction(a))return false
    return true
}
function reload(ctx,g,full){
    const {actor:a}=ctx
    const quick=fast(a)
    if(g.jammed){
        if(!full || !ctx.sim.spendTurnAction(a))return false
        g.jammed=false
        note(ctx,"Устранение осечки")
        return true
    }
    if(g.spent){
        if(!pay(ctx,quick,true,full))return false
        g.spent=false
        note(ctx,"Подготовка к выстрелу")
        if(available(a,g)>=g.cost)return true
    }
    if(available(a,g)>=g.cost || !g.backup.some(s=>a.pools[s.key]>0))return false
    const free=freeHand(a) || !g.sidearm && !a.srdHold && !a.srd?.carriesShield
    const swap=g.kind==="swap"
    const special=g.overheat && originRule(a,"overheat")
    const bonus=special || g.kind==="regular" || g.kind==="loose" || free && (swap || quick && g.kind==="full")
    const prior=a.bonusSpent
    if(!pay(ctx,swap && free && quick,bonus,full))return false
    const partial=(!prior && a.bonusSpent) && !special && (g.kind==="regular" || g.kind==="loose" && !quick)
    let room=Math.min(g.capacity-available(a,g),partial?2:g.capacity)
    for(const row of g.backup){
        const n=Math.min(room,a.pools[row.key]||0)
        if(n<=0)continue
        if(g.payload)for(let i=0;i<n;i++)g.payload.push(row.payload)
        a.pools[row.key]-=n
        a.pools[g.key]+=n
        room-=n
        if(!room)break
    }
    note(ctx,"Перезарядка")
    return true
}
export function magazineTurn(ctx){
    const {actor:a}=ctx
    if(a.srd.magazines.some(g=>!g.spent && !g.jammed && !a.srdDropped?.has(g.id) && available(a,g)>=g.cost))return
    for(const g of a.srd.magazines)
        if(!a.srdDropped?.has(g.id) && reload(ctx,g,true))break
}

export function canRepeat(ctx){
    const {actor:a,action}=ctx,g=magazineOf(a,action)
    if(!g)return false
    if(g.spent || available(a,g)<g.cost)reload(ctx,g,false)
    return gunReady(a,action)
}
export function shotFired(ctx,part){
    const {actor:a,action,roller}=ctx,g=magazineOf(a,action)
    if(action.srd.sidearm){
        delete a.originSidearm
        g.misfire=Math.min(10,g.misfire+1)
    }else if(g.sidearm && originRule(a,"sidearm"))a.originSidearm=g.id
    if(g.bolt)g.spent=true
    if(g.bulky && !has(a,"prone"))a.bonusSpent=true
    if(g.misfire>0 && roller.die(20)<=g.misfire){
        g.jammed=true
        g.misfire=Math.min(10,g.misfire+1)
        note(ctx,"Осечка")
    }
    const payload=g.payload?.shift()
    if(!payload)return part
    return {...part,damageType:payload[0].type,damageParts:payload,damageFormula:payload.map(p=>p.formula).join(" + ")}
}
