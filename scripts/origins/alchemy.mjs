import {canDrink,drinkPotion,drinkScore} from "../srd/potions.mjs"
import {heal} from "../srd/core.mjs"
import {allied,healPriority,maxStrikes,wounded} from "./active-common.mjs"

const kinds=new Map([[5,"climbing"],[23,"water-breathing"],[35,"random-resistance"],[47,"invisibility"],
    [54,"bless"],[55,"fly"],[71,"haste"]])
const stock=a=>a?.costs?.find(c=>c.key==="quantity:"+a.sourceId)
const source=(actor,variant)=>actor.actions.find(a=>a.id===variant.slice(2))
const elements=["thunder","radiant","acid","necrotic","fire","psychic","force","cold","lightning","poison"]

export function mainProduct(item){
    if(item.disabled || item.type!=="consumable" || item.system?.identified===false)return
    const f=item.flags?.["rebreya-main"]
    const product=f?.sourceType==="alchemyProduct" && /^alchemy-([1-9]\d{0,2})$/.exec(f.alchemyProductId)
    if(!product || f.managed===false)return
    const id=item.id??item._id
    const {quantity=1,uses}=item.system
    const max=Number(uses?.max||1),spent=Number(uses?.spent??0)
    const remaining=Number(quantity)*max-spent
    if(!id || !Number.isSafeInteger(remaining) || remaining<=0 || !Number.isSafeInteger(spent) || spent<0 || max!==1)return
    const reagents=Number(f.reagentLevel??0)
    if(!Number.isSafeInteger(reagents) || reagents<0 || reagents>99)return
    return {number:Number(product[1]),reagents,id,remaining}
}

export function importPotion(item,product,activities,add,healing){
    const {number:n,reagents,id,remaining}=product
    const a=activities.find(a=>!a.disabled && a.activation?.type==="action")
    if(!a)return false
    if(n>=77 && n<=85 && a.type==="heal"){
        const data=healing(item)
        if(!data || !/^\s*\d{1,2}d\d{1,2}(?:\s*[+-]\s*\d{1,3})?\s*$/i.test(data.healingFormula))return false
        add({...data,range:0,targetMode:"self",srd:{alchemy:n,reagents}})
        return true
    }
    const strength=n>=107 && n<=111?21+(n-107)*2:null
    const kind=strength?"giant-strength":kinds.get(n)
    if(a.type!=="utility" || !kind)return false
    const rounds=Number(a.duration?.value)*({round:1,minute:10,hour:600})[a.duration?.units]
    if(!(rounds>0))return false
    add({id:id+"-"+(a.id??a._id),sourceId:id,sourceName:item.name,sourceUuid:item.uuid,name:item.name,img:item.img,
        type:"srd",actionSlot:"action",range:0,tags:["potion"],srd:{key:"drink-potion",alchemy:n,reagents,
            dose:{kind,rounds,...strength && {strength}}},
        costs:[{key:"quantity:"+id,label:item.name,cost:1,remaining}]})
    return true
}
export function maySwallow(t,action){
    if(t.srdBreath || t.nausea || t.srdSmother)return false
    if(!action.srd?.alchemy)return true
    const level=t.srdEffects?.reduce((sum,e)=>sum+(e.removed?0:e.reagents||0),0)??0
    return action.type==="heal"?level<=action.srd.reagents:level+action.srd.reagents<=9
}
export function resistancePotion(action,roller){
    if(action.srd.dose.kind!=="random-resistance")return action
    const element=elements[roller.die(elements.length)-1]
    return {...action,srd:{...action.srd,dose:{...action.srd.dose,kind:"resist-"+element,element}}}
}
const permitted=(t,a)=>maySwallow(t,a) && (a.type==="heal" || canDrink(t,a))
function candidates(ctx,ignore){
    const a=source(ctx.actor,ctx.action.srd.originVariant)
    if(!a)return []
    const set=a.type==="heal"?wounded(ctx,ignore):allied(ctx,ignore)
    return set.filter(t=>permitted(t,a))
}
function rank(ctx,t,a){
    if(a.type==="heal")return 2+healPriority(t)*20
    return drinkScore({...ctx,actor:t,action:a})
}
export const quickUse={
    "quick-dose":{
        aid:true,
        variants(r,actor){
            const list=[]
            const several=maxStrikes(actor)>1
            for(const a of actor.actions)if(a.actionSlot==="action" && a.tags?.includes("potion") &&
                (a.type==="heal" || a.srd?.key==="drink-potion") && stock(a)){
                list.push("b-"+a.id)
                if(several)list.push("a-"+a.id)
            }
            return list
        },
        data(actor,r,v){
            const a=source(actor,v)
            if(!a)return
            return {name:"Быстрая дозировка · "+a.name,actionSlot:v.startsWith("b-")?"bonus":"action",range:5,
                costs:a.costs.map(c=>({...c}))}
        },
        resource:()=>null,
        allowed:({actor,state})=>(!state.turn || state.turn.actor===actor) && actor.quickDoseTurn!==(state.srdTurn??0),
        targets(ctx,ignore){
            const list=candidates(ctx,ignore)
            const a=source(ctx.actor,ctx.action.srd.originVariant)
            if(a?.srd?.dose && list.length>1)return list.sort((l,r)=>rank(ctx,r,a)-rank(ctx,l,a))
            return list
        },
        score(ctx,[t]){
            const a=source(ctx.actor,ctx.action.srd.originVariant)
            return rank(ctx,t,a)
        },
        run(ctx,[t]){
            const {actor,state,action,sim,roller}=ctx
            const a=source(actor,action.srd.originVariant)
            actor.quickDoseTurn=state.srdTurn??0
            if(a.type==="heal")heal({...ctx,action:a},t,roller.roll(a.healingFormula))
            else drinkPotion({...ctx,actor:t,action:a})
            if(action.actionSlot==="action")sim.finishAttackAction(ctx)
        }
    }
}
