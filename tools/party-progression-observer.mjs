import {createHash} from "node:crypto"

// Keep only the common opening context. Avoid serializing Foundry documents,
// ability lists, availability of the omitted ability or the tactical scores.
function turnKey(state){
    const rows=state.combatants.map(a=>[a.id,a.currentHP,a.tempHP,a.AC,a.position?.x,a.position?.y,
        a.position?.elevation,a.dead,a.engaged,a.sneaking,a.concentration?.key,a.reactionAvailable,
        a.resourcesUsed,a.resourceUses,a.spellSlots,a.conditions?.map(c=>c.id),
        a.srdEffects?.filter(e=>!e.removed).map(e=>e.key)])
    return createHash("sha256").update(JSON.stringify(rows)).digest("base64url").slice(0,16)
}
const riders=["sneak-attack","colossus-slayer","divine-strike"]
const label=a=>a.srd?.key??a.name
const actions=new Set(["dash","hide","disengage","dodge","door"])

// Install once on a private simulator. No rescoring, rerolling or calls to
// targeting functions. The action animation can precede payment or be cancelled.
export function observeRun(sim){
    const {emit,consumeAction,resolveAttackDamage,tryActionSurge}=sim
    let events,round
    sim.emit=function(state,type,actor,data={}){
        round=state.round
        const prefix=[round,actor?.id??null,type]
        if(type==="turn")events.push([...prefix,turnKey(state)])
        else if(type==="move")events.push([...prefix,actor.position.x,actor.position.y,actor.position.elevation])
        else if(type==="heal" || type==="damage")events.push([...prefix,data.targetId,data.amount])
        else if(actions.has(type))events.push(prefix)
        return emit.call(this,state,type,actor,data)
    }
    sim.consumeAction=function(actor,action,...args){
        const paid=consumeAction.call(this,actor,action,...args)
        events.push([round,actor.id,"pay",label(action),action.actionSlot||"action",paid||0])
        return paid
    }
    sim.resolveAttackDamage=function(state,actor,target,action,...args){
        events.push([state.round,actor.id,"aim",label(action),target.id])
        const before=actor.hero?riders.map(k=>actor.turnRiderUses[k]):null
        const result=resolveAttackDamage.call(this,state,actor,target,action,...args)
        if(before)riders.forEach((key,i)=>{
            const after=actor.turnRiderUses[key]
            if(after && after!==before[i])events.push([state.round,actor.id,"rider",key,target.id])
        })
        return result
    }
    sim.tryActionSurge=function(state,actor,...args){
        const pool=actor.srd?.poolKeys?.["action-surge"]
        const before=actor.resourceUses[pool]??0,index=events.length
        const result=tryActionSurge.call(this,state,actor,...args)
        if(pool && actor.resourceUses[pool]>before)events.splice(index,0,[state.round,actor.id,"pool","action-surge"])
        return result
    }
    return index=>{
        round=1
        events=[]
        const result=sim.runOnce(index)
        return {result,events}
    }
}

// Compare only up to the first divergence. Do not align later turns:
// even a single extra damage die may change the rest of the fight.
export function firstChange(a,b){
    for(let i=0;i<Math.max(a.length,b.length);i++){
        const left=a[i],right=b[i]
        if(left && right && left.length===right.length && left.every((v,k)=>v===right[k]))continue
        let kind="sequence"
        if(!left || !right)kind="end"
        else if(left[2]==="turn" || right[2]==="turn")kind="context"
        else if(left[0]===right[0] && left[1]===right[1] && left[2]===right[2]){
            if(left[2]==="pay" && left[4]===right[4] && left[3]!==right[3])kind="replacement"
            if(left[2]==="aim" && left[3]===right[3] && left[4]!==right[4])kind="target"
            if(left[2]==="move")kind="move"
        }
        return {index:i,kind,left,right}
    }
    return null
}
