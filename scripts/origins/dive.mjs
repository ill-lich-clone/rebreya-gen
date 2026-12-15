import {originRule,charged,expend} from "./rules.mjs"
import {isWeapon} from "../srd/core.mjs"
import {duelMove} from "./compulsion.mjs"

// Select the first reachable point on a direct descent. The scene checks the
// whole swept volume, including intervening doors, tokens and magical walls.
function endpoint(ctx,t,range,floor,movement,budget){
    const {actor:a,state}=ctx,{world}=state,p=a.position,q=t.position
    const height=p.elevation-(q.elevation??0),delta=world.distance(a,t)
    if(p.levelId!==q.levelId || !Number.isFinite(delta) || delta<=range || delta>4*budget+range)return
    const feet=world.grid.feet
    const n=Math.ceil(Math.max(Math.abs(q.x-p.x),Math.abs(q.y-p.y),height/feet))
    const probe={id:a.id,depth:a.depth,size:a.size}
    const axis=(x,y,k)=>x+(world.grid.type===1?Math.round((y-x)*k):(y-x)*k)
    for(let i=1;i<=n;i++){
        const k=i/n
        const point={...p,x:axis(p.x,q.x,k),y:axis(p.y,q.y,k),elevation:Math.max(floor,p.elevation-height*k)}
        probe.position=point
        if(world.distance(probe,t)>range+.001)continue
        if(point.elevation>=p.elevation || !movement.allowedStep(point) || !world.forcedMovement(a,state.combatants)(point) ||
            !world.lineOfEffect(probe,t))return
        return {point,distance:world.distance(a,probe)}
    }
}
export function diveForAction(ctx,t,action,range,floor,movement,budget){
    const {actor:a,state,sim,roller,roundStats}=ctx,r=originRule(a,"dive"),p=a.position
    if(!r || !a.flying || !movement.voluntary || !movement.dive || !isWeapon(action) ||
        action.actionSlot!=="action" || action.tags.includes("rwak") || !action.attacks?.length ||
        p.elevation-(t.position?.elevation??0)<r.altitude || !sim.canTravel(state,a))return false
    const end=endpoint(ctx,t,range,floor,movement,budget)
    if(!end || !(end.distance>0))return false
    const {point,distance}=end
    const cost=distance/2,bonus=distance>=30 && charged(a,r) && !a.originDashed && !a.srdSlowed &&
        (action.attacks.length===1 || cost>budget)
    if(cost>budget+(bonus?movement.full(point):0) || (a.originDuel || a.chainTether) && !duelMove(ctx,point))return false
    if((!a.disengaged || state.sentries) && sim.resolveOpportunityAttacks(state,a,p,point,roller,roundStats,true)===false)return false
    if(!sim.canTravel(state,a) || sim.getWinner(state) || a.position!==p || !a.movement.fly || !a.flying)return false
    const special=bonus && charged(a,r) && movement.dive() && expend(a,r)
    if(special){
        a.movementBonusFeet=(a.movementBonusFeet||0)+movement.full(point)
        a.actionUses.Dash=(a.actionUses.Dash||0)+1
        a.originDashed=true
        sim.emit(state,"dash",a,{targetId:t.id,name:"Дикое пикирование"})
    }
    if(cost>movement.left(point))return false
    a.position=point
    a.movementSpent=(a.movementSpent||0)+cost
    a.flying=point.elevation>floor
    if(a.flying)a.srdFlightFloor=floor
    else delete a.srdFlightFloor
    if(a.srdMovementBase)a.srdMovementBase.flying=a.flying
    sim.moved(state,a,roller,roundStats,distance)
    if(!sim.canAct(a) || !t.currentHP || t.dead || !sim.canTarget(state,a,t,action))return true
    a.diving={target:t,special}
    if(special){
        sim.consumeAction(a,action,{withinAttack:true})
        sim.resolveAttackDamage(state,a,t,action,roller,roundStats,{...action.attacks[0],name:"Дикое пикирование"})
        delete a.diving
    }
    return true
}

export function diveRoll(ctx,t,mode){
    const a=ctx.actor,{target,special}=a.diving
    delete a.diving
    if(target!==t || ctx.state.turn?.actor!==a)return
    ctx.diving=special?2:1
    if(special && ctx.state.options.useAdvantage){
        mode.advantage=true
        mode.reasons.push("Дикое пикирование")
    }
}
export function diveHit(ctx,target,part,add){
    const dice=/(\d*)d(\d+)/i.exec(part?.damageParts?.[0]?.formula || part?.damageFormula || "")
    if(ctx.diving===2)ctx.actor.diveEscape=target
    if(dice)add((ctx.diving===2?2*Number(dice[1]||1):1)+"d"+dice[2])
}
