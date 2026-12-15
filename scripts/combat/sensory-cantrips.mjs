import {soundAlert} from "./scene-combat.mjs"
import {attach,canSpeakCommand,detach,srdCanTarget} from "../srd/core.mjs"
import {ethereal} from "../scene/space-guards.mjs"
import {sourcePosition} from "../srd/light-sources.mjs"

export const sensoryCantrip=key=>key==="thaumaturgy" || key==="druidcraft" || key==="prestidigitation"

// SRD supplies examples of the sounds, not an audibility radius.
// Use the same upper bound as a vocal component for the louder effect.
export function sensoryChoice(ctx) {
    const {state,action}=ctx
    const {key,soundPoint,soundFeet,lightId,ignite,doorId,open,flameMode}=action.srd
    const {manifestation,warnAllies,objectId}=action.srd
    if (manifestation!=null || warnAllies!=null) {
        if (key!=="thaumaturgy" || manifestation!=="voice" || warnAllies!=null && typeof warnAllies!=="boolean" ||
            objectId!=null || soundPoint!=null || soundFeet!=null || flameMode!=null ||
            lightId!=null || ignite!=null || open!=null || doorId!=null) return null
        return voiceChoice(ctx,!!warnAllies)
    }
    if (soundPoint==null && soundFeet==null) {
        if (flameMode!=null || key==="thaumaturgy" && (lightId!=null || ignite!=null)) return flameChoice(ctx)
        if (key!=="thaumaturgy" && (doorId!=null || open!=null)) return null
        return
    }
    if (!state.world || lightId!=null || ignite!=null || doorId!=null || open!=null || flameMode!=null) return null
    const limit=key==="thaumaturgy" ? 60 : 15
    const feet=soundFeet??limit
    if (!Number.isFinite(feet) || feet<=0 || feet>limit) return null
    const position=sourcePosition(ctx,soundPoint,action.range)
    return position ? {sound:true,position,feet,etherealPlane:ethereal(ctx.actor)} : null
}

const voiceKey="thaumaturgy-voice"

function voiceChoice({actor,state},warn) {
    if (!state.world || actor.srdVoice || warn && (!canSpeakCommand(actor) || !state.world.canEmitSound(actor))) return null
    let count=0
    for (const e of actor.srdEffects??[]) if (e.flame && !e.removed && ++count===3) return null
    return {voice:true,warn}
}

// A known ally needing help is a reason to speak. An unseen one may hear
// the actual warning but cannot influence the decision to call for help.
export function rallyChoice(ctx) {
    const {state,actor,action,sim}=ctx
    const {doorId,open,objectId}=action.srd
    const {world,combatants}=state
    if (!world || actor.team!=="enemy" || !actor.engaged || actor.srdVoice || actor.srdUncontrolled ||
        doorId!=null || open!=null || objectId!=null || !canSpeakCommand(actor)) return
    for (const ally of combatants) {
        if (ally.engaged!==false || ally.team!==actor.team || ally.hidden || ally.excluded || ally.srdIsolated ||
            !ally.position || !sim.canAct(ally)) continue
        const feet=world.distance(actor,ally)
        if (feet<=60 || feet>180 || !world.canSee(actor,ally) || !world.canHear(ally,actor,180)) continue
        if (!combatants.some(t=>t.engaged && t.team==="party" && !t.hidden && !t.dead &&
            !t.excluded && t.currentHP>0 && world.canSee(actor,t))) return
        const plan=voiceChoice(ctx,true)
        if (plan) plan.rally=true
        return plan
    }
}

export function raiseVoice(ctx) {
    const {actor,action,state,sim,scenePlan}=ctx
    const entry=attach(ctx,actor,{key:voiceKey,remaining:10,keepDeadline:true,onDetach(next,e){
        if (actor.srdVoice===e) delete actor.srdVoice
        next.sim.emit(next.state,"voice",actor,{name:"Обычный голос"})
    }})
    actor.srdVoice=entry
    entry.follow=new action.constructor({id:action.id+"-end-"+entry.id,type:"srd",range:0,
        sourceId:action.sourceId,img:action.img,name:"Вернуть обычный голос",actionSlot:"action",
        tags:["repeat","thaumaturgy"],srd:{key:"thaumaturgy",follow:true}})
    actor.actions.push(entry.follow)
    sim.emit(state,"voice",actor,{name:"Усиленный голос"})
    if (scenePlan.warn) soundAlert(sim,state,actor)
}

function flameChoice({state,actor,action}) {
    const {key,flameMode:mode,lightId:id,ignite,open,doorId}=action.srd
    if (!state.world || key!=="thaumaturgy" || ignite!=null || open!=null || doorId!=null ||
        !id || mode!=="bright" && mode!=="dim") return null
    const [light]=state.world.reachableFlames(actor,action.range,false,id)
    if (!light || light.ignite || light.mode===mode || !srdCanTarget(actor,light.anchor,action)) return null
    let count=actor.srdVoice?1:0,previous
    for (const e of actor.srdEffects??[]) if (e.flame && !e.removed) {
        ++count
        if (e.flame.id===id) previous=e
    }
    if (count>=3 && !previous) return null
    return {flame:{id,mode,anchor:light.anchor},previous}
}

export function cancelChoice({actor,action}) {
    const dismiss=actor.srdEffects?.find(e=>(e.flame || e.key===voiceKey) && e.follow===action && !e.removed)
    return dismiss ? {dismiss} : null
}

function update(ctx,actor,id,mode) {
    if (ctx.state.world.setBrightness(id,mode)) ctx.sim.emit(ctx.state,"flame",actor,{lightId:id,mode})
}

export function changeBrightness(ctx) {
    const {actor,action,state,scenePlan:{flame,previous,dismiss}}=ctx
    if (dismiss) return detach(ctx,dismiss)
    const {id,mode}=flame
    const sources=state.srdFlames??=new Map()
    let layers=sources.get(id)
    if (!layers) sources.set(id,layers=[])
    // Add the replacement first, so recasting never emits a spurious frame
    // with the original brightness between two consecutive settings.
    const entry=attach(ctx,actor,{key:"thaumaturgy-flame",flame,remaining:10,
        onDetach(next,e) {
            const index=layers.indexOf(e)
            if (index<0) return
            layers.splice(index,1)
            if (!layers.length) sources.delete(id)
            if (index===layers.length) update(next,actor,id,layers.at(-1)?.flame.mode)
        }
    })
    if (entry.removed) return
    layers.push(entry)
    if (previous) detach(ctx,previous)
    entry.follow=new action.constructor({id:action.id+"-end-"+entry.id,type:"srd",range:0,
        sourceId:action.sourceId,img:action.img,name:"Вернуть яркость пламени",actionSlot:"action",
        tags:["repeat","thaumaturgy"],srd:{key:"thaumaturgy",follow:true,dismissFlame:entry.id}})
    actor.actions.push(entry.follow)
    update(ctx,actor,id,mode)
}
