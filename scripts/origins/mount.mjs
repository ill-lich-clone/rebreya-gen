import {active,nearby,sizeRank,takeReaction} from "../srd/core.mjs"
import {charged,expend,originRule} from "./rules.mjs"

export function validRide(r){
    return r==null || typeof r?.tokenId==="string" && /^[A-Za-z0-9_-]{1,128}$/.test(r.tokenId) &&
        (r.shareHP==null || typeof r.shareHP==="boolean")
}

export function tokenRide(doc,sceneId=doc?.parent?.id){
    const configured=doc?.flags?.["rebreya-gen"]?.ride
    const uuid=doc?.flags?.["rebreya-main"]?.mountedOn
    if(!uuid)return configured
    const match=typeof uuid==="string" && /^Scene\.([A-Za-z0-9_-]+)\.Token\.([A-Za-z0-9_-]+)$/.exec(uuid)
    if(match && match[1]===sceneId && match[2]!==doc.id)
        return {tokenId:match[2],shareHP:configured?.shareHP===true && configured?.tokenId===match[2]}
}

// Links exist only between clones in the same trial, never in a preset or Actor.
function link(a,key,value){
    Object.defineProperty(a,key,{value,configurable:true})
}
export function startRide(ctx,a){
    const {state}=ctx
    const spec=a.srd.ride
    if(!validRide(spec) || !spec || a.riding || a.passenger)return
    const mounts=state.combatants.filter(t=>t.tokenId===spec.tokenId)
    const m=mounts[0]
    if(mounts.length!==1 || m===a || m.passenger || m.riding || m.team!==a.team || m.team==="neutral" ||
        !a.position || !m.position || a.dead || m.dead || !a.currentHP || !m.currentHP ||
        m.engaged===false || a.engaged===false || !nearby(ctx,a,m,5) ||
        sizeRank(m)<sizeRank(a)+(originRule(m,"mount-size")?0:1)){
        state.warnings.push(a.name+" · указанный скакун недоступен")
        return
    }
    link(a,"riding",m)
    link(m,"passenger",a)
    a.position={...m.position}
    if(spec.shareHP && originRule(a,"mounted-combat"))combine(state,a,m)
}
function dismount(ctx,a,falling){
    const m=a.riding
    if(!m)return
    delete a.riding
    delete m.passenger
    if(a.rideHealth)releasePool(ctx,a,m,falling)
}
export function leaveRide(ctx,a){
    if(a.riding)dismount(ctx,a,a)
    else if(a.passenger)dismount(ctx,a.passenger,a)
}
export function mountMoved(ctx,a){
    const {state,sim,roller,roundStats}=ctx
    const t=a.passenger
    if(t){
        const before=t.position
        t.position={...a.position}
        sim.moved(state,t,roller,roundStats,0,false,false,before)
    }else if(a.riding){
        const p=a.riding.position
        if(["x","y","elevation","levelId"].some(k=>p[k]!==a.position[k]))dismount(ctx,a)
    }
}
export function mountedMode(a,t,mode){
    if(!t.riding && originRule(a,"mounted-combat") && sizeRank(t)<sizeRank(a.riding)){
        mode.advantage=true
        mode.reasons.push("Верховой боец")
    }
}
export function shieldPassenger(ctx,t,amount){
    const m=t.riding,r=originRule(m,"mount-size")
    if(!charged(m,r) || !active(ctx,m) || !takeReaction(m) || !expend(m,r))return amount
    ctx.sim.emit(ctx.state,"origin",m,{targetId:t.id,name:"Защитные манёвры"})
    return Math.floor(amount/2)
}

// A pair shares one pool while mounted. The underlying maximums remain
// independent, so ordinary Aid and exhaustion refresh only their recipient.
function combine(state,rider,mount){
    const pool={rider,mount,hp:rider.currentHP+mount.currentHP,reserve:mount.currentHP,
        riderMax:rider.maxHP,mountMax:mount.maxHP}
    for(const member of [rider,mount]){
        const key=member===rider?"riderMax":"mountMax"
        link(member,"rideHealth",pool)
        Object.defineProperties(member,{
            currentHP:{configurable:true,enumerable:true,get(){return pool.hp},set(v){pool.hp=v}},
            maxHP:{configurable:true,enumerable:true,get(){return pool.riderMax+pool.mountMax},set(v){pool[key]=v}}
        })
    }
    state.hasRideHealth=true
}

// Report the dismount allocation once, without dismounting in a running trial.
export function ownHealth(member){
    const {hp,reserve,riderMax,mountMax,rider,mount}=member.rideHealth
    const forMount=Math.min(mountMax,Math.max(hp-riderMax,Math.min(hp,reserve)))
    const currentHP=member===rider?hp-forMount:forMount
    return {currentHP,minHP:currentHP,maxHP:member===rider?riderMax:mountMax,
        sharedHPWith:member===rider?mount.id:rider.id}
}
function releasePool(ctx,a,m,falling){
    for(const member of [a,m]){
        const {maxHP,currentHP}=ownHealth(member)
        delete member.rideHealth
        Object.defineProperties(member,{
            maxHP:{value:maxHP,writable:true,configurable:true,enumerable:true},
            currentHP:{value:currentHP,writable:true,configurable:true,enumerable:true}
        })
    }
    for(const member of [a,m]){
        if(member===falling || member.currentHP>0 || member.dead)continue
        const event=falling?ctx:{...ctx,actor:m,environmental:true}
        ctx.sim.resolveDrop(event,member,0,1)
    }
}

// Separate saving throws, conditions, temporary HP and resistances, but one
// debit for each pair per casting. A second casting receives its own frame.
export function rideArea(state,actor,action,resolve){
    const previous=state.rideArea
    const pending=new Map()
    state.rideArea={actor,action,pending}
    try{
        const value=resolve()
        state.rideArea=previous
        for(const hits of pending.values()){
            const credit={highest:0}
            for(const hit of hits)hit(credit)
        }
        return value
    }finally{state.rideArea=previous}
}
export function deferArea(ctx,target,action,resolve){
    const frame=ctx.state.rideArea
    if(ctx.actor!==frame.actor || action.id!==frame.action.id)return false
    const pool=target.rideHealth
    if(!frame.pending.has(pool))frame.pending.set(pool,[])
    frame.pending.get(pool).push(credit=>{
        if(target.rideHealth===pool)resolve(credit)
        else if(!target.dead && target.currentHP>0)resolve()
    })
    return true
}
export function previousLoss(credit,loss){
    const paid=Math.min(loss,credit.highest)
    credit.highest=Math.max(loss,credit.highest)
    return paid
}
