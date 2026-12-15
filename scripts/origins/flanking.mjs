import {active,nearby} from "../srd/core.mjs"
import {originRule,expend} from "./rules.mjs"

const extent=(t,axis)=>Number(t.size?.[axis])||1
const center=(t,k,w)=>t.position[k]+extent(t,w)/2

// In the horizontal projection the segment joining the two centers must
// cross both vertical sides or both horizontal sides of the target's space.
function crosses(a,b,t,x,y,w,h){
    const ax=center(a,x,w),bx=center(b,x,w)
    if(ax===bx)return false
    const left=t.position[x],right=left+extent(t,w)
    if(Math.min(ax,bx)>left || Math.max(ax,bx)<right)return false
    const ay=center(a,y,h),slope=(center(b,y,h)-ay)/(bx-ax)
    const first=ay+(left-ax)*slope,second=ay+(right-ax)*slope
    return Math.min(first,second)>=t.position[y]-1e-6 && Math.max(first,second)<=t.position[y]+extent(t,h)+1e-6
}
const opposite=(a,b,t)=>crosses(a,b,t,"x","y","width","height") || crosses(a,b,t,"y","x","height","width")
const onBoard=t=>t.position && t.team!=="neutral" && !t.dead && t.engaged!==false && !t.srdIsolated
const expert=t=>originRule(t,"flank-expert")

function pressure(ctx,t){
    if(!onBoard(t) || t.flankStance || !(t.currentHP>0))return
    const neighbors=[]
    let pair
    for(const a of ctx.state.combatants){
        if(!onBoard(a) || a.team===t.team || a.flankPenalty || a.originOpen || !active(ctx,a) || !nearby(ctx,a,t,5))continue
        for(const b of neighbors)if(a.team===b.team && opposite(a,b,t)){
            if(expert(a) || expert(b))return {a,b,ac:3}
            pair??={a,b,ac:2}
        }
        neighbors.push(a)
    }
    return pair
}

export function flankBoundary(ctx,phase){
    const {actor,state}=ctx,tracked=state.flanks
    if(!tracked)return
    if(phase==="start" && actor.flankStance)delete actor.flankStance
    const affected=new Set()
    for(const [target,{a,b}] of tracked)
        if(target===actor || a===actor || b===actor)affected.add(target)
    if(phase!=="inactive" && onBoard(actor)){
        if(expert(actor))affected.add(actor)
        for(const t of state.combatants)if(onBoard(t) && t.team!==actor.team &&
            (expert(t) || expert(actor) || tracked.has(t) || state.flankTeams.has(actor.team)) && nearby(ctx,actor,t,5))
            affected.add(t)
    }
    for(const t of affected){
        let pair=pressure(ctx,t)
        if(pair && !expert(t) && pair.ac===2 && !tracked.has(t))continue
        if(pair && phase==="start" && t===actor && active(ctx,t) && expend(t,expert(t))){
            t.flankStance=true
            pair=null
        }
        if(pair){
            t.flankPenalty=pair.ac
            tracked.set(t,pair)
        }else if(tracked.delete(t))delete t.flankPenalty
    }
}
