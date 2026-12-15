import {originRules} from "./rules.mjs"
import {self} from "./active-common.mjs"
import {usePool} from "../srd/core.mjs"

const trained=a=>originRules(a,"metamagic").find(r=>r.resource)?.resource
const maxPoints=a=>Math.max(...originRules(a,"metamagic").map(e=>e.points))
const conversion={
    data:(a,r)=>r.resource?{name:"Восстановление очков метамагии",actionSlot:"bonus"}:undefined,
    unlimited:true,
    targets:self,
    allowed:({actor:a},r)=>a.pools[r.resource]<maxPoints(a) && Object.entries(a.spellSlots).some(([n,s])=>Number(n)>=3 && s.value>0),
    score:({actor:a},r)=>a.pools[r.resource]<2 && a.actions.some(x=>x.srd?.metamagic)?3:0,
    run({sim,actor},ts,r){
        if(sim.spendSlot(actor,3))actor.pools[r.resource]=maxPoints(actor)
    }
}
export const sorceryPowers={metamagic:conversion}
export function empowerPool(a,fallback){
    const pool=trained(a)
    return pool && a.pools[pool]>0?pool:fallback
}
export function guidanceRoll(ctx,result,dc){
    const {actor:a,bonus,die}=result
    if(!ctx.roller || result.guided || result.total>=dc || dc-bonus>20 || die>=15)return
    const pool=empowerPool(a,a.srd.poolKeys?.["font-of-magic"])
    if(!pool || !usePool(a,pool))return
    result.guided=true
    const d=ctx.roller.die(20)
    result.die=d
    result.total=Math.max(result.floor,result.total-die+d)
}
