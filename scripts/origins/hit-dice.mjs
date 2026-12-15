import {canRegainHP,heal,healableHP,mod,usePool} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"

const sizes=[20,12,10,8,6,4]
const key=n=>"hd:d"+n
function deposit(a,die,number){
    const n=Number(String(die).replace(/^d/,""))
    if(sizes.includes(n) && Number.isInteger(number) && number>0)
        a.pools[key(n)]=(a.pools[key(n)]??0)+number
}
export function readHitDice(a,doc,items){
    const hd=doc.system?.attributes?.hd
    if(hd?.bySize && Object.keys(hd.bySize).length){
        for(const [die,count] of Object.entries(hd.bySize))deposit(a,die,count)
        return
    }
    if(doc.type==="npc"){
        deposit(a,hd?.denomination,hd?.value??hd?.max-(hd?.spent??0))
        return
    }
    for(const i of items)if(i.type==="class"){
        const s=i.system
        deposit(a,s.hd?.denomination??s.hitDice,s.levels-(s.hd?.spent??s.hitDiceUsed??0))
    }
}
export const hasHitDie=t=>sizes.some(n=>t.pools?.[key(n)]>0)
export function spendHitDice(ctx,t,count=1,bonus=mod(t,"con")){
    if(!ctx.roller || !canRegainHP(t) || !healableHP(t))return 0
    const min=originRule(t,"hit-die-floor")?Math.max(2,2*mod(t,"con")):1
    let total=0
    for(const n of sizes){
        while(count>0 && total<healableHP(t) && usePool(t,key(n))){
            total+=Math.max(min,ctx.roller.die(n)+(total?0:bonus))
            count--
        }
        if(!count || total>=healableHP(t))break
    }
    if(total)heal(ctx,t,total)
    return total
}
export function bloom(ctx,ts){
    const candidates=ts.filter(t=>t.team===ctx.actor.team && !t.dead && healableHP(t) && canRegainHP(t) && hasHitDie(t))
    candidates.sort((a,b)=>a.currentHP/a.maxHP-b.currentHP/b.maxHP)
    if(candidates.length)spendHitDice(ctx,candidates[0],1+ctx.up,ctx.action.srd.castMod)
    return ts.filter(t=>t.team!==ctx.actor.team)
}
