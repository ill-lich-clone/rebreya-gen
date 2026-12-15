import {srdActionScore} from "../srd/targets.mjs"
import {self} from "./active-common.mjs"

// Only memorised class spells can be given up. Domain spells, racial casts,
// device grants and pact magic cannot pay for the substitution.
const classes=new Set(["wizard","cleric","paladin","druid","artificer"])
export function classBook(items){
    const prepared=new Map(),reserve=new Map()
    const learned=new Set(items.filter(i=>i.type==="class").map(i=>i.system?.identifier))
    for(const i of items){
        const s=i.system,id=i.id||i._id
        if(i.type!=="spell" || !id || !Number.isInteger(s?.level) || s.level<1 || s.level>9)continue
        const cls=/^class:([a-z]+)$/.exec(s.sourceItem)?.[1]
        if(!classes.has(cls) || !learned.has(cls) || (s.method??"spell")!=="spell")continue
        const n=Number(s.prepared??s.preparation?.prepared)
        if(n===0 || n===1)(n?prepared:reserve).set(id,{id,cls,level:s.level,name:i.name})
    }
    return {prepared,reserve}
}
export function setAside(a,book){
    const reserve=[]
    a.actions=a.actions.filter(x=>{
        const source=book.reserve.get(x.sourceId)
        if(!source)return true
        if(x.consumesSpellSlot && x.spellLevel===source.level && x.tags.includes("spell") &&
            !x.disabled && x.executable && !x.tags.includes("unsupported") && x.srd?.key && x.srd.key!=="origin")
            reserve.push({...x,srd:{...x.srd,bookClass:source.cls}})
        return false
    })
    if(reserve.length && book.prepared.size)a.srd.book={reserve,prepared:[...book.prepared.values()]}
}
export function validBook(a){
    const b=a.srd?.book
    if(b===undefined)return true
    if(!a.srd.origins?.rules?.["quick-prepare"] || !Array.isArray(b?.reserve) || !Array.isArray(b.prepared))return false
    const legal=x=>Number.isInteger(x) && x>=1 && x<=9
    return b.prepared.every(x=>classes.has(x?.cls) && typeof x.id==="string" && legal(x.level)) &&
        b.reserve.every(x=>classes.has(x?.srd?.bookClass) && x.srd.key && x.srd.key!=="origin" && !x.srd.originKey &&
            Array.isArray(x.tags) && x.tags.includes("spell") && x.consumesSpellSlot===true && legal(x.spellLevel) &&
            typeof x.sourceId==="string" && Array.isArray(x.costs) && Array.isArray(x.attacks) &&
            (x.type==="attack"?x.attacks.length>0:["srd","heal","reaction","effect","save"].includes(x.type)))
}

function value(ctx,x){
    if(x.actionSlot!=="action" || !ctx.sim.isActionAvailable(x,ctx.state.options,ctx.actor))return 0
    if(x.type==="srd")return srdActionScore({...ctx,action:x})
    if(x.type==="attack" || x.type==="save")return x.averageDamage||0
    return 0
}
function plan(ctx){
    const {actor}=ctx,b=actor.srd.book
    if(!b || actor.turnActionSpent || actor.actionSlotsRemaining===0)return
    const scores=new Map()
    for(const a of actor.actions)if(a.tags.includes("spell") && a.consumesSpellSlot)
        scores.set(a.sourceId,Math.max(scores.get(a.sourceId)||0,value(ctx,a)))
    const current=Math.max(0,...scores.values())
    let best
    for(const a of b.reserve){
        const options=b.prepared.filter(x=>x.cls===a.srd.bookClass && x.level>=a.spellLevel)
        if(!options.length)continue
        const v=value(ctx,a)
        if(!(v>0) || best?.v>=v)continue
        const cost=x=>(scores.get(x.id)||0)+x.level/10
        const drop=options.reduce((x,y)=>cost(x)<=cost(y)?x:y)
        best={v,drop,spell:a,gain:v-current}
    }
    return best
}
export const memory={
    "quick-prepare":{
        data:()=>({name:"Быстрая память",actionSlot:"bonus"}),
        targets(ctx){
            ctx.bookPlan=plan(ctx)
            return ctx.bookPlan?self(ctx):[]
        },
        score:ctx=>ctx.bookPlan.gain,
        run({sim,state,actor,action,bookPlan:{drop,spell}}){
            const additions=actor.srd.book.reserve.filter(x=>x.sourceId===spell.sourceId)
            actor.actions=actor.actions.filter(x=>x.sourceId!==drop.id)
            for(const x of additions)actor.actions.push(new action.constructor(x))
            delete actor.srd.book
            sim.log(state,`[prepare] ${actor.name}: ${drop.name} → ${spell.name}`)
        }
    }
}
