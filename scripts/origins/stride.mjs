import {active,canReact,has,takeReaction} from "../srd/core.mjs"
import {avoidDanger} from "../srd/compulsion.mjs"
import {travelStep} from "../combat/scene-combat.mjs"
import {charged,expend,originRule} from "./rules.mjs"

const grounded=a=>a.position && !a.flying && !a.srdClimbing && !a.srdHold && !has(a,"prone")
const towards=(a,b)=>[Math.sign(b.position.x-a.position.x),Math.sign(b.position.y-a.position.y)]
// Short moves never open a door, jump, turn a corner or enter difficult terrain.
function route(ctx,a,b,feet,away=false){
    const {state,sim}=ctx,{world}=state
    if(!grounded(a) || !b.position || !active(ctx,a) || !sim.fullMovement(a))return
    const [x,y]=away?towards(b,a):towards(a,b)
    if(!(x||y))return
    const step=world?.grid.feet??5
    if(feet%step!==0 || step<1)return
    const path=world?world.path(a,a,0,state.combatants,null,{vector:[x,y],budget:feet},avoidDanger(state,a)):
        Array.from({length:feet/step},(_,i)=>({...a.position,x:a.position.x+x*(i+1),y:a.position.y+y*(i+1),cost:step}))
    if(path?.length!==feet/step || path.some(p=>p.doorId || p.teleport || p.jump || p.passageCost ||
        p.cost!==step || !sim.allowedStep(state,a,p) || !world && state.combatants.some(t=>t!==a && !t.dead &&
            t.position?.x===p.x && t.position.y===p.y)))return
    return path
}
function walk(ctx,t,path,free){
    const {sim,state,roller,roundStats}=ctx
    const prior=t.originSilentStep,spent=t.movementSpent
    t.originSilentStep=true
    try{
        for(const step of path){
            if(!active(ctx,t) || !sim.fullMovement(t))return false
            if(state.world){
                if(!travelStep(sim,state,t,step,roller,roundStats,()=>step.cost,null,false))return false
            }else{
                t.position={...t.position,x:step.x,y:step.y}
                t.movementSpent=(t.movementSpent||0)+step.cost
                sim.moved(state,t,roller,roundStats,step.cost)
            }
        }
        return true
    }finally{
        if(free)t.movementSpent=spent
        t.originSilentStep=prior
    }
}
export function beginRoll(ctx,t){
    const r=originRule(t,"roll-away")
    if(!charged(t,r) || !canReact(t) || ctx.sim.availableMovement(t)<=10)return
    const path=route(ctx,t,ctx.actor,10,true)
    if(!path || !takeReaction(t) || !expend(t,r))return
    ctx.rollAway={path,origin:t.position}
    ctx.sim.emit(ctx.state,"origin",t,{name:"Удачный перекат"})
}
export function finishRoll(ctx,t){
    if(ctx.rollAway.origin===t.position && ctx.sim.availableMovement(t)>10)
        walk(ctx,t,ctx.rollAway.path,false)
}

export function poisedReach(a){
    return a && (a.originStep || a.originLunge) && grounded(a)?
        (a.originStep||0)+(a.originLunge||0):0
}
export function prepareReach(ctx,base){
    const {sim,state,actor:a,action}=ctx
    if(!grounded(a) || state.turn?.actor!==a || action.actionSlot!=="action" || a.originStep || a.originLunge ||
        a.originWeaponTurn===(state.srdTurn??0) || state.world?.waterAt?.(a))return false
    const t=sim.chooseMovementTarget(state,a,action)
    if(!t?.position || t.hidden || !t.id || !state.combatants.includes(t) || state.world && !state.world.canSense(a,t) ||
        state.world && !state.world.lineOfEffect(a,t))return false
    const d=sim.distance(state,a,t),feet=sim.availableMovement(a)
    const step=originRule(a,"border-step")
    if(step && !a.movementSpent && !a.originTravel && feet>5 && d<=base+step.distance+step.reach){
        const path=route(ctx,a,t,step.distance,d<=base)
        if(path && walk(ctx,a,path,true)){
            a.movementSpent=sim.fullMovement(a)+(a.movementBonusFeet||0)
            a.originStepped=true
            a.originStep=step.reach
            sim.emit(state,"origin",a,{name:"Граничащий потенциал",amount:step.distance})
            return true
        }
    }
    const lunge=originRule(a,"lunge")
    if(lunge && d>base && d<=base+lunge.reach && !a.originOpen){
        a.originOpen=true
        a.originLunge=lunge.reach
        sim.emit(state,"origin",a,{name:"Мастер выпадов"})
        return true
    }
    return false
}
export function attackPosture({actor:a,state,action,sim},mode,part,ranged){
    if(!ranged && a.originStep && state.turn?.actor===a){
        if(state.options.useAdvantage!==false && grounded(a)){
            mode.advantage=true
            mode.reasons.push("Граничащий потенциал")
        }
        delete a.originStep
    }
    const r=originRule(a,"defensive-stance")
    if(!r || a.originGuard || a.currentHP*3>a.maxHP || state.turn?.actor!==a ||
        a.originWeaponTurn===(state.srdTurn??0) || part.opportunity || action.actionSlot!=="action")return
    const n=Math.min(r.cap,a.abilityMods[r.ability]||0)
    if(n>0){
        a.originGuard=n
        sim.emit(state,"origin",a,{name:"Глухая оборона",amount:n})
    }
}
export function clearPosture(actor,phase){
    if(phase==="move")return
    if(actor.diving)delete actor.diving
    if(actor.diveEscape)delete actor.diveEscape
    if(actor.originStepped)delete actor.originStepped
    if(actor.originStep)delete actor.originStep
    if(actor.originLunge)delete actor.originLunge
    if(phase==="start"){
        if(actor.usedWallJump)delete actor.usedWallJump
        if(actor.originGuard)delete actor.originGuard
        if(actor.originOpen)delete actor.originOpen
    }
}

export function stepAfterAttack(ctx,t,last){
    const {sim,state,actor:a,action}=ctx
    if(!last || state.turn?.actor!==a || action.actionSlot!=="action" || sim.distance(state,a,t)>5 || t.dead)return
    const turn=state.srdTurn??0
    const sword=action.srd?.mastery==="sword" && a.swordStep!==turn &&
        a.srd.origins.rules["blade-master"]?.some(r=>r.mode==="step")
    const dance=originRule(a,"hamstring") && sim.fullMovement(a)>sim.fullMovement(t)
    if(!sword && !dance)return
    const path=route(ctx,a,t,5,true)
    if(!path || !walk(ctx,a,path,true))return
    if(sword)a.swordStep=turn
    a.originStep=originRule(a,"border-step")?.reach
    sim.emit(state,"origin",a,{name:sword?"Мастер клинков · Шаг":"Боевой танец",amount:5})
}
