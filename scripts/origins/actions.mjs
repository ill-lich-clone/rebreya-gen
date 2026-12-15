import {preparationPowers} from "./preparation.mjs"
import {devicePowers} from "./infusion-powers.mjs"
import {arenaPowers} from "./gladiator.mjs"
import {animals} from "./animals.mjs"
import {persuasion} from "./persuasion.mjs"
import {builders} from "./construction.mjs"
import {burnPowers} from "./burn.mjs"
import {memory} from "./memory.mjs"
import {treats,serve} from "./chef.mjs"
import {gemPowers} from "./gem-eyes.mjs"
import {bannerPowers} from "./banner.mjs"
import {leadershipPowers} from "./leadership.mjs"
import {reachPowers} from "./reach.mjs"
import {sweepPowers} from "./sweep.mjs"
import {talents} from "./talents.mjs"
import {quickUse} from "./alchemy.mjs"
import {combatTricks} from "./maneuvers.mjs"
import {agilityPowers} from "./acrobatics.mjs"
import {intimidation} from "./intimidation.mjs"
import {rallyPowers} from "./rally.mjs"
import {supportPowers} from "./support.mjs"
import {axePowers} from "./axes.mjs"
import {polePowers} from "./pole.mjs"
import {oathPowers} from "./oaths.mjs"
import {sorceryPowers} from "./sorcery.mjs"
import {gripPowers} from "./grip.mjs"
import {gruumshPowers} from "./gruumsh.mjs"
import {augmentationPowers} from "./augmentation.mjs"
import {orderPowers} from "./order.mjs"
import {shovePowers} from "./shove.mjs"
import {huntPowers} from "./hunt.mjs"
import {aidPowers} from "./aid.mjs"
import {giantPowers} from "./giants.mjs"
import {infusionPowers} from "./elements.mjs"
import {genasiPowers} from "./genasi.mjs"
import {lineagePowers} from "./lineage.mjs"
import {precisionPowers} from "./precision.mjs"
import {weaponPowers} from "./weapon-gifts.mjs"
import {heritagePowers} from "./heritage.mjs"
import {resolvePowers} from "./resolve.mjs"
import {learnedPowers} from "./training.mjs"
import {dosePowers} from "./doses.mjs"
import {growth} from "./growth.mjs"
import {senses} from "./senses.mjs"
import {shellActions} from "./shell.mjs"
import {songs} from "./songs.mjs"
import {forms} from "./forms.mjs"
import {influence} from "./influence.mjs"
import {movementPowers} from "./movement.mjs"
import {active,srdAllowed} from "../srd/core.mjs"
import {originRules} from "./rules.mjs"
import {physical} from "./physical.mjs"
import {emitUse} from "./active-common.mjs"

let handlers
const powers=()=>handlers??={...physical,...preparationPowers,...devicePowers,...arenaPowers,...animals,...persuasion,...builders,...burnPowers,...memory,...treats,...gemPowers,...bannerPowers,...leadershipPowers,...reachPowers,...sweepPowers,...talents,...quickUse,...combatTricks,...agilityPowers,...intimidation,...rallyPowers,...supportPowers,...axePowers,...polePowers,...oathPowers,...sorceryPowers,...gripPowers,...gruumshPowers,...augmentationPowers,...orderPowers,...shovePowers,...huntPowers,...aidPowers,...giantPowers,...infusionPowers,...genasiPowers,...lineagePowers,...precisionPowers,...weaponPowers,...heritagePowers,...resolvePowers,...learnedPowers,...dosePowers,...growth,...senses,...shellActions,...songs,...forms,...influence,...movementPowers}
export const originPowerKeys=()=>Object.keys(powers())
const variants=(p,r,actor)=>p.variants?.(r,actor)??[""]
function entry(actor,key,index){
    return key==="treat"?actor.treats?.[index]:originRules(actor,key)[index]
}
function dataFor(actor,power,r,index,variant){
    const payload=power.data(actor,r,variant)
    if(!payload)return
    const {key}=r
    const bonus=r.slot==="bonus"
    const resource=power.unlimited?undefined:power.resource?power.resource(actor,r,variant):r.resource
    const costs=resource?[{key:resource,cost:power.cost?.(actor,r,variant)??1,remaining:actor.pools[resource]??power.remaining?.(actor,resource)??0,label:payload.name}]:[]
    return {id:"origin-"+key+"-"+index+(variant?"-"+variant:""),type:"srd",
        sourceId:r.owner,actionSlot:bonus?"bonus":"action",costs,...payload,
        srd:{...payload.srd,...(!payload.type && {key:"origin"}),originKey:key,originIndex:index,originVariant:variant}}
}
export function originActions(actor,Action){
    if(!Action || !actor.srd?.origins)return
    const ids=new Set(actor.actions.map(a=>a.id))
    for(const [key,entries] of Object.entries(actor.srd.origins.rules)){
        if(!Object.hasOwn(powers(),key))continue
        const power=powers()[key]
        for(const [index,r] of entries.entries())for(const mode of variants(power,r,actor)){
            const data=dataFor(actor,power,r,index,mode)
            if(data && !ids.has(data.id)){
                actor.actions.push(new Action(data))
                ids.add(data.id)
            }
        }
    }
}

export function giveTreats(ctx,Action){
    serve(ctx,(t,r,index)=>t.actions.push(new Action(dataFor(t,treats.treat,r,index,""))))
}

// Compare plain preset data with the same normalized model used by combat.
// JSON drops undefined properties and object key order is immaterial.
function sameActionData(value,model){
    if(value===model)return true
    if(!value || !model || typeof value!=="object" || typeof model!=="object")return false
    if(Array.isArray(model))return Array.isArray(value) && value.length===model.length &&
        model.every((v,i)=>sameActionData(value[i],v))
    if(Array.isArray(value))return false
    for(const name of Object.keys(value))
        if(!Object.hasOwn(model,name) || !sameActionData(value[name],model[name]))return false
    for(const name of Object.keys(model))
        if(model[name]!==undefined && !Object.hasOwn(value,name))return false
    return true
}

export function validOriginAction(actor,a,Action){
    const s=a.srd
    if(!s || s.originKey===undefined)return s?.key!=="origin"
    if(s.originKey==="treat" || !Object.hasOwn(powers(),s.originKey) || !Number.isInteger(s.originIndex))return false
    const p=powers()[s.originKey],r=entry(actor,s.originKey,s.originIndex)
    if(!r || !variants(p,r,actor).includes(s.originVariant))return false
    const expected=dataFor(actor,p,r,s.originIndex,s.originVariant)
    if(!expected)return false
    const model=new Action(expected)
    if(a.disabled===true)model.disabled=true
    return sameActionData(a,model)
}

function ready(ctx,p,r){
    const {actor,action}=ctx
    if(!r || !p?.targets || !srdAllowed(actor,action))return false
    if(action.actionSlot==="bonus"?actor.bonusSpent:(actor.actionSlotsRemaining??(actor.turnActionSpent?0:1))<1)return false
    return !p.allowed || p.allowed(ctx,r)
}
export function originTargets(ctx,ignoreRange=false){
    const {originKey:k,originIndex:i}=ctx.action.srd
    const p=powers()[k],r=entry(ctx.actor,k,i)
    return ready(ctx,p,r)?p.targets(ctx,ignoreRange,r):[]
}
export function originScore(ctx,rescueOnly=false){
    const {originKey:k,originIndex:i}=ctx.action.srd
    const p=powers()[k],r=entry(ctx.actor,k,i)
    if(rescueOnly && !p?.aid || !ready(ctx,p,r))return 0
    const targets=p.targets(ctx,false,r)
    if(!targets.length)return 0
    if(rescueOnly){
        if(targets[0].currentHP>0 || targets[0]===ctx.actor)return 0
        ctx.rescueTarget=targets[0]
    }
    return Math.max(0,p.score(ctx,targets,r))
}
export function runOrigin(input,event){
    const {sim,state,actor,action}=input
    if(!active(input,actor) || !sim.isActionAvailable(action,state.options,actor))return false
    const ctx={...input,event}
    const targets=originTargets(ctx)
    if(!targets.length)return false
    const {originKey:k,originIndex:i}=action.srd
    const p=powers()[k],r=entry(actor,k,i)
    if(!p?.run || !r)return false
    if(!p.payOnHit)sim.consumeAction(actor,action)
    emitUse(ctx,targets[0])
    p.run(ctx,targets,r)
    return true
}
