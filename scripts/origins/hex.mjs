import {attach,canSee,damage,detach,effect,push,sizeRank} from "../srd/core.mjs"
import {escapeDC} from "../srd/checks.mjs"
import {blockReactions} from "../srd/compulsion.mjs"
import {dropObject} from "../srd/objects.mjs"
import {forgetMark,watchMark} from "../combat/hunters-mark.mjs"
import {originRule} from "./rules.mjs"

export function hexDuration(slot){
    return slot>=5?14400:slot>=3?4800:600
}
const spell={id:"origin-hex",name:"Сглаз",tags:["spell"],srd:{key:"hex",secondary:true}}
function bind(state,actor,target,hex){
    watchMark(state,target,hex)
    ;(target.hexes??=[]).push({id:actor.id,stat:hex.stat,master:hex.master,bonus:actor.proficiencyBonus})
    if(hex.master && hex.stat==="cha" && !effect(target,"hex-hampered"))
        attach({actor,state,action:spell},target,{key:"hex-hampered",speedChange:-10,remaining:14400})
}
export function startHex(state,actor,target,action){
    const r=originRule(actor,"hex-master")
    const chosen=r?.stat
    const stat=chosen && chosen!=="auto"?chosen:r?
        target.actions.some(a=>a.tags?.includes("str"))?"str":target.speed>=35?"cha":"con":
        target.abilityMods.str>target.abilityMods.dex?"str":"dex"
    const hex=actor.concentration.hex={stat,range:action.range||90,master:!!r,triggered:[]}
    bind(state,actor,target,hex)
}
export function releaseHex(sim,state,actor){
    const hex=actor.concentration.hex
    forgetMark(state,hex)
    const old=state.combatants.find(t=>t.id===hex.targetId)
    if(!old?.hexes)return
    old.hexes=old.hexes.filter(e=>e.id!==actor.id)
    if(!old.hexes.some(e=>e.master && e.stat==="cha")){
        const slow=effect(old,"hex-hampered")
        if(slow)detach({state,actor,sim},slow)
    }
    if(!old.hexes.length)delete old.hexes
}
export function liftHex(ctx,t){
    for(const e of t.hexes??[]){
        if(e.master)continue
        const caster=ctx.state.combatants.find(a=>a.id===e.id)
        if(caster?.concentration?.hex?.targetId===t.id)ctx.sim.endConcentration(ctx.state,caster,{reason:ctx.action.name})
    }
}
const free=h=>h.master && h.stat==="con"
function relocation(sim,state,actor){
    const h=actor.concentration?.hex
    if(h?.afterTurn==null || !sim.canAct(actor) || state.turn?.actor && state.turn.actor!==actor ||
        !free(h) && (actor.bonusSpent || h.afterTurn>=(state.srdTurn??0)))return
    const id=actor.concentration.id
    const action={id:"transfer-hex-"+id,transferHex:id,name:"Перенос Сглаза",type:"effect",magical:true,
        actionSlot:"bonus",executable:true,targetMode:"enemy",targetCount:1,range:h.range,tags:["mark"]}
    const e=actor.activeEffects.find(e=>e.kind==="hex" && e.concentrationId===id && e.remainingRounds>0)
    if(!e || !free(h) && !sim.isActionAvailable(action,state.options,actor))return
    let target
    for(const t of state.combatants){
        if(t.id===h.targetId || t.team===actor.team || t.team==="neutral" || t.engaged===false || t.dead || t.currentHP<=0 ||
            !sim.canTarget(state,actor,t,action) || !canSee({sim,state},actor,t))continue
        if(!target || target.currentHP<t.currentHP)target=t
    }
    if(target)return {action,target,e,h}
}
export function moveHexChoice(sim,state,actor){
    if(!free(actor.concentration.hex))return relocation(sim,state,actor)?.action
}
export function moveHex(sim,state,actor,id){
    const hex=actor.concentration?.hex
    if(!hex || (id?actor.concentration.id!==id || free(hex):!free(hex)))return false
    const next=relocation(sim,state,actor)
    if(!next)return false
    const {action,target,e,h}=next
    if(!free(h))sim.consumeAction(actor,action)
    releaseHex(sim,state,actor)
    bind(state,actor,target,h)
    e.targetId=target.id
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:target.id})
    sim.log(state,actor.name+" переносит Сглаз на "+target.name)
    return true
}

function hexRoll(ctx,hex,target,critical,maximize){
    const die=()=>maximize?8:ctx.roller.die(8)
    const first=die(),second=critical?die():0
    const extra=(first===8 || second===8) && !hex.triggered.includes(target.id)
    if(extra)hex.triggered.push(target.id)
    return {amount:first+second+(extra && hex.stat==="con"?die():0),extra}
}
export function empoweredHex(ctx,target,parts,critical,maximize){
    const hex=ctx.actor.concentration.hex
    if(!hex.master || hex.targetId!==target.id)return
    const part=parts.find(p=>p.hex)
    if(!part)return
    const {extra,amount}=hexRoll(ctx,hex,target,critical,maximize)
    part.formula=String(amount)
    if(extra)return hex.stat
}
export function hexEffect(ctx,t,stat,total){
    if(!stat || !t.currentHP || t.dead)return
    const {actor,sim,state,roller}=ctx
    const next={...ctx,action:spell,concentrationId:null}
    if(stat==="str")attach(next,t,{key:"hex-opening",remaining:1,expireEnd:true})
    if(stat==="dex" && sizeRank(t)<=sizeRank(actor)+1 && sim.distance(state,actor,t)<=5)push(next,t,5)
    if(stat==="int")blockReactions(attach(next,t,{key:"hex-daze",remaining:1,expireOnTarget:true}))
    if(stat==="wis" && state.world)sim.tryHide(state,actor,roller,false,t)
    if(stat==="cha" && Number.isFinite(total)){
        const object=t.srd?.heldObjects?.find(o=>!o.reserve && !t.srdDropped?.has(o.sourceId))
        if(object && !escapeDC(next,t,total,actor))dropObject(next,t,object)
    }
}
export function hexFailure(ctx,t){
    if(!t.currentHP || t.dead || t.hexCheck || !ctx.roller)return
    const mark=t.hexes.find(e=>e.master && e.stat==="int")
    if(!mark)return
    const actor=ctx.state.combatants.find(a=>a.id===mark.id)
    const hex=actor?.concentration?.hex
    if(hex?.targetId!==t.id)return
    const next={...ctx,actor,action:spell,roundStats:ctx.roundStats??ctx.sim.createRoundStats(ctx.state)}
    t.hexCheck=true
    try{
        const {extra,amount}=hexRoll(next,hex,t)
        damage(next,t,amount,"necrotic")
        if(extra)hexEffect(next,t,"int")
    }finally{delete t.hexCheck}
}
export function hexPerception(listener){
    let penalty=0
    for(const e of listener.hexes)if(e.master && e.stat==="wis")penalty=Math.max(penalty,e.bonus)
    return penalty
}
