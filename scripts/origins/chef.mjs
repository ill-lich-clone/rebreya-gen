import {active,nearby} from "../srd/core.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {originRule} from "./rules.mjs"
import {self} from "./active-common.mjs"

export const treats={treat:{
    data:(a,r)=>({name:"Сладость · "+r.label,actionSlot:"bonus"}),
    targets:self,
    allowed:({actor:a},r)=>a.tempHP<r.amount && !a.srd?.monster?.swarm,
    score:({actor:a},_,r)=>r.amount-a.tempHP,
    run:({actor:a},_,r)=>offerTemporaryHP(a,r.amount)
}}

// A prepared batch is handed out before initiative. Distributing a portion
// transfers its use to the recipient, without also billing the cook in combat.
export function serve(ctx,give){
    const {actor:a,state}=ctx,r=originRule(a,"chef")
    const n=a.pools[r.resource]
    if(!n)return
    const diners=state.combatants.filter(t=>a.team===t.team && !t.hidden && active(ctx,t) && nearby(ctx,a,t,5) &&
        !t.srd?.monster?.swarm && !t.srdIsolated && t.tempHP<a.proficiencyBonus)
        .sort((x,y)=>(x.treats?.length||0)-(y.treats?.length||0) || x.currentHP-y.currentHP)
    if(!diners.length)return
    const each=Math.floor(n/diners.length)
    for(let i=0;i<Math.min(diners.length,n);i++){
        const t=diners[i],count=each+Number(i<n%diners.length)
        const records=t.treats??=[]
        const index=records.length
        const resource="portion:"+index
        a.pools[r.resource]-=count
        t.pools[resource]=count
        records.push({key:"treat",owner:r.owner,resource,amount:a.proficiencyBonus,label:a.name})
        give(t,records[index],index)
    }
}
