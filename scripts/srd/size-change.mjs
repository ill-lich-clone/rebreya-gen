import {formPosition,restoreVolume} from "./beast-forms.mjs"
import {attach,canSee,effect,isWeapon,nearby,srdCanTarget} from "./core.mjs"

const cells=[.5,1,1,2,3,4]
const bounded=n=>Math.min(5,Math.max(0,n))
const put=(o,k,v)=>{if(v===undefined)delete o[k];else o[k]=v}

function reset(t,base) {
    t.size=base.size
    put(t,"depth",base.depth)
    put(t,"weight",base.weight)
    if(t.srd) {
        put(t.srd,"sizeRank",base.rank)
        put(t.srd,"weight",base.srdWeight)
    }
    // An anchor shift to fit more cells is not movement by the creature.
    if (t.position===base.anchor) t.position=base.position
}

// A form must capture its original body before the independent size
// adjustment. The same effect can then outlive either body.
export function pauseSize(target) {
    const e=effect(target,"enlarge-reduce")
    if (e?.base) {
        reset(target,e.base)
        return e
    }
}

export function resize(ctx,entry,reduced=false,objectRank,steps=1) {
    const t=entry.target,{size,depth,weight,position}=t
    const rank=t.srd?.sizeRank, srdWeight=t.srd?.weight
    const base=entry.base={size,depth,weight,position,rank,srdWeight}
    entry.reduced=reduced
    const from=objectRank ?? rank ?? (Math.max(size.width,size.height)<1 ? 0 : bounded(Math.ceil(Math.max(size.width,size.height))+1))
    const next=bounded(from+(reduced?-1:steps))
    const ratio=cells[next]/cells[from]
    const volume=entry.volume={width:size.width,height:size.height,depth:depth??1}
    if (!t.srdTight && next!==from) {
        const p={width:size.width*ratio,height:size.height*ratio,depth:(depth??1)*ratio,kind:t.creatureType}
        const anchor=ratio===1 ? position : formPosition(ctx.state,t,p)
        if (!anchor && steps>1)return resize(ctx,entry,false,objectRank,1)
        if (anchor) {
            if (t.srd) t.srd.sizeRank=next
            if (ratio!==1) {
                t.position=base.anchor=anchor
                t.size={width:p.width,height:p.height}
                t.depth=p.depth
                Object.assign(volume,p)
                if (ctx.state.world) ctx.state.visibilityDirty=true
            }
        }
    }
    const mass=reduced ? 1/8 : 8**steps
    if (weight>0) t.weight=weight*mass
    if (srdWeight>0) t.srd.weight=srdWeight*mass
    entry.onDetach=nextCtx=>{
        const changed=t.size!==base.size
        reset(t,base)
        if (changed) {
            if (!entry.object) restoreVolume(nextCtx.state,t,volume)
            if (nextCtx.state.world) nextCtx.state.visibilityDirty=true
        }
    }
}

const modes=new Set(["enlarge","reduce","self-enlarge","self-reduce"])

export function validSizeChoice({sizeMode,objectId,metamagic}) {
    if (metamagic==="twinned-spell" || sizeMode!=null && !modes.has(sizeMode)) return false
    if (metamagic==="heightened-spell" && sizeMode && sizeMode!=="reduce") return false
    return objectId==null || metamagic!=="heightened-spell" && (sizeMode==="enlarge" || sizeMode==="reduce") &&
        typeof objectId==="string" && !!objectId.trim() && objectId.length<=256
}

// Only usable, separate blows benefit. Off-hand and bonus actions are
// alternatives in their own slot, not extra copies of the main action.
export function weaponBlows({sim,state},t) {
    let main=0,bonus=0
    for(const a of t.actions) {
        if (a.type!=="attack" || a.actionSlot==="reaction" || a.tags.includes("spell") ||
            a.tags.includes("unarmed") || !sim.isActionAvailable(a,state.options,t)) continue
        let n=0
        for(const p of a.attacks) if ((isWeapon(p) || isWeapon(a)) && !p.tags?.includes("unarmed")) n++
        if (a.actionSlot==="bonus") bonus=Math.max(bonus,n)
        else main=Math.max(main,n)
    }
    return main+bonus
}

export function sizeTargets(ctx,candidates) {
    const {actor,action}=ctx
    const {sizeMode:mode,metamagic}=action.srd
    const hostile=mode==="reduce" || metamagic==="heightened-spell"
    const self=mode==="self-enlarge" || mode==="self-reduce"
    let friend,foe,bestFriend=-1,bestFoe=-1
    for(const t of candidates) {
        const ally=t.team===actor.team
        if (self && t!==actor || hostile && ally || mode==="enlarge" && !ally || t.srdTight || !canSee(ctx,actor,t)) continue
        if (self) return [actor]
        const count=weaponBlows(ctx,t)
        if (ally && count>bestFriend) {friend=t;bestFriend=count}
        if (!ally && count>bestFoe) {foe=t;bestFoe=count}
    }
    const target=hostile || !mode && bestFriend<=0 && bestFoe>0 ? foe : friend
    ctx.sizeBlows=target===foe?bestFoe:bestFriend
    return target ? [target] : []
}

const sizes=["tiny","sm","med","lg","huge","grg"]
export function objectCategory(item) {
    if (item.objectSize) return item.objectSize
    const n=item.extentFeet ?? (item.weight<=2?1:4)
    return n<=2.5?"tiny":n<5?"sm":n<=5?"med":n<=10?"lg":n<=15?"huge":"grg"
}

export function sizeObject(ctx) {
    const {state,actor,action}=ctx
    const t=state.srdObjects?.find(o=>o.id===action.srd.objectId)
    if (!t?.position || t.srdBanished || t.worn || t.carried || t.hidden || effect(t,"enlarge-reduce") ||
        !srdCanTarget(actor,t,action) || !nearby(ctx,actor,t,action.range) || !canSee(ctx,actor,t) || state.world?.lineOfEffect(actor,t)===false) return
    return t
}

export function changeObject(ctx,t) {
    const reduced=ctx.action.srd.sizeMode==="reduce"
    const entry=attach(ctx,t,{object:t})
    const {extentFeet,objectSize}=t
    const rank=sizes.indexOf(objectCategory(t))
    const next=bounded(rank+(reduced?-1:1))
    resize(ctx,entry,reduced,rank)
    const changed=cells[rank]===cells[next] || entry.base.size!==t.size
    if (changed) {
        t.objectSize=sizes[next]
        if (extentFeet>0) t.extentFeet=extentFeet*(reduced ? .5 : 2)
    }
    const restore=entry.onDetach
    entry.onDetach=turn=>{
        restore(turn)
        put(t,"extentFeet",extentFeet)
        put(t,"objectSize",objectSize)
    }
}
