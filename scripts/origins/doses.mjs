import {share} from "./rounding.mjs"
import {applyCondition,attach,detach,isWeapon,kind,save,usePool} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"

const recipes={aberration:[6,14,"Сумрачный гнев"],giant:[4,13,"Громовая трещина"],humanoid:[7,16,"Мыслетлень"],dragon:[8,16,"Драконий хаос"],beast:[4,13,"Скверноклык"],
    fiend:[15,21,"Пылающее проклятие"],construct:[12,19,"Металлокоррозия"],monstrosity:[7,16,"Кровавый кошмар"],celestial:[8,15,"Адская стрела"],undead:[10,17,"Святой холод"],
    plant:[4,13,"Раундап"],ooze:[4,13,"Кислотная пелена"],fey:[5,14,"Звёздный поток"],elemental:[6,18,"Элементное разложение"]}
const basic="Compendium.dnd5e.items.Item.eVbPkYjpl29RE2uW"
const pool=variant=>"dose:"+variant
const combined=a=>originRule(a,"quick-poison") && originRule(a,"poisoner")
const eligible=(action,part=action)=>isWeapon(action) && !action.tags.includes("unarmed") &&
    ["slashing","piercing"].includes(part.damageType || action.damageType)

export function readDoses(actor,items){
    const rare=originRule(actor,"rare-poison")
    if(!rare && !originRule(actor,"quick-poison") && !originRule(actor,"poisoner"))return
    for(const item of items){
        const s=item.system
        if(item.disabled || item.type!=="consumable" || s?.type?.value!=="poison" || s.type.subtype!=="injury")continue
        const id=item._stats?.compendiumSource ?? item.flags?.core?.sourceId
        const label=item.flags?.["rebreya-gen"]?.originDose
        const recipe=rare && typeof label==="string" && label.startsWith("rare-") && Object.hasOwn(recipes,label.slice(5))
        const v=id===basic?"basic":!id && (label==="poisoner" || recipe)?label:null
        if(!v)continue
        const n=Number(s.quantity??1),spent=Number(s.uses?.spent??0)
        if(!Number.isSafeInteger(n) || n<1 || !Number.isSafeInteger(spent) || spent<0)continue
        const available=n-Math.ceil(spent/(v==="basic"?3:1))
        if(available>0)actor.pools[pool(v)]=(actor.pools[pool(v)]??0)+available
    }
}

function prepare(ctx,variant){
    const {actor}=ctx
    actor.originDose=attach(ctx,actor,{key:"applied-dose",remaining:variant.startsWith("rare-")?14400:10,variant,
        onDetach(){delete actor.originDose}})
    return actor.originDose
}

const coating={
    variants:()=>["basic","poisoner"],
    data(actor,r,v){
        if(combined(actor) || !(pool(v) in actor.pools) || !actor.actions.some(a=>eligible(a)))return
        return {name:v==="basic"?"Обычный яд":"Мощный яд",range:0,actionSlot:"bonus"}
    },
    resource:(a,r,v)=>pool(v),
    targets:({actor})=>actor.originDose?[]:[actor],
    score:({state,actor,action})=>{
        const type=originRule(actor,"poisoner") && actor.level>=10?"acid":"poison"
        return state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
            !t.dead && t.currentHP>0 && !t.immunities?.includes(type))?action.srd.originVariant==="basic"?3:8:0
    },
    run(ctx){prepare(ctx,ctx.action.srd.originVariant)}
}
const rareCoating={
    variants:()=>Object.keys(recipes),
    resource:(a,r,v)=>pool("rare-"+v),
    data(a,r,v){
        if(!(pool("rare-"+v) in a.pools) || !a.actions.some(w=>eligible(w)))return
        return {name:recipes[v][2],range:0,actionSlot:originRule(a,"quick-poison") || originRule(a,"poisoner")?"bonus":"action"}
    },
    targets:coating.targets,
    score:({actor,state,action})=>{
        const v=action.srd.originVariant
        return state.combatants.some(t=>t.team!==actor.team && t.team!=="neutral" && t.engaged!==false &&
            !t.dead && !t.hidden && t.currentHP>0 && kind(t)===v && state.world?.canSee?.(actor,t)!==false)?recipes[v][0]*3:0
    },
    run(ctx){prepare(ctx,"rare-"+ctx.action.srd.originVariant)}
}
export const dosePowers={"quick-poison":coating,poisoner:coating,"rare-poison":rareCoating}

export function prepareStrike(ctx,target,part){
    const {actor,action,state}=ctx
    if(!isWeapon(action) || action.tags.includes("unarmed"))return
    const turn=state.srdTurn??0
    if(actor.infectionTurn!==turn && originRule(actor,"branch-infection")){
        actor.infectionTurn=turn
        ctx.infected=true
    }
    if(!eligible(action,part))return
    let dose=actor.originDose
    if(!dose && state.turn?.actor===actor && actor.doseTurn!==turn && combined(actor)){
        const type=actor.level>=10?"acid":"poison"
        if(target.immunities?.includes(type))return
        const v=actor.pools[pool("poisoner")]>0?"poisoner":"basic"
        if(!usePool(actor,pool(v)))return
        dose=prepare(ctx,v)
        actor.doseTurn=turn
    }
    if(!dose)return
    const source=action.sourceId || action.id
    if(!dose.bound)dose.bound=source
    if(dose.bound!==source)return
    ctx.dose=dose.variant
    if(dose.variant!=="poisoner" && action.tags.includes("rwak") && !action.tags.includes("thrown")){
        ctx.coatedShot=true
        dose.remainingShots=(dose.remainingShots??3)-1
        if(!dose.remainingShots)detach(ctx,dose)
    }
}

export function doseHit(ctx,target,add){
    if(ctx.infected)add("1d6","poison")
    if(!ctx.dose || ctx.dose.startsWith("rare-"))return
    const strong=ctx.dose==="poisoner"
    if(strong && ctx.actor.originDose)detach(ctx,ctx.actor.originDose)
    const action={id:"origin-dose-"+ctx.actor.id,name:strong?"Мощный яд":"Обычный яд",damageType:"poison",
        tags:[],conditionPayload:strong?{id:"poisoned"}:undefined}
    const next={...ctx,action}
    if(save(next,target,"con",strong?12+ctx.actor.proficiencyBonus:10))return
    add(ctx.roller.roll(strong?"2d8":"1d4"),"poison")
    if(strong && applyCondition(next,target,"poisoned"))attach(next,target,{key:action.id,
        condition:"poisoned",remaining:1,expireOnTarget:true})
}

export function rareHit(ctx,t,parts){
    const {actor,roller}=ctx
    const type=ctx.dose.slice(5),[n,dc]=recipes[type]
    if(!ctx.coatedShot && actor.originDose?.variant===ctx.dose)detach(ctx,actor.originDose)
    const action={id:"origin-special-dose",name:"Особый яд",tags:["magical"],damageType:"poison"}
    const targetDC=originRule(actor,"expert-alchemy")?Math.max(dc,actor.srd.spellDC||0):dc
    const passed=save({...ctx,action},t,"con",targetDC)
    const formula=n+"d6",roll=roller.roll(formula),amount=passed?share(actor,roll):roll
    const trained=originRule(actor,"poisoner")
    const matched=kind(t)===type
    parts.push({formula,amount,type:trained && actor.level>=trained.convertAt?"acid":"poison",magical:true,
        ignoreResistance:matched || !!trained,ignoreImmunity:matched})
}
