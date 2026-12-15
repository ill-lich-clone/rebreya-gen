import {active,attach,canHear,detach,effect,has} from "../srd/core.mjs"
import {originRule} from "./rules.mjs"
import {self} from "./active-common.mjs"

const title={attack:"войны",damage:"доблести",ac:"защиты",save:"смерти",speed:"свободы",slow:"заточения"}
const key="origin-war-song"
const mode=(r,v)=>r.mode??v.split("-")[0]
const resource=(a,r)=>r.key==="war-song"?r.resource:originRule(a,"war-song")?.resource
const changing=v=>v.endsWith("change")

function valid(ctx,e){
    if(!e || e.removed)return false
    if(active(ctx,e.actor))return true
    if(!e.actor.srdIsolated)detach(ctx,e)
    return false
}
const hears=({sim,state,actor},e)=>actor===e.actor || canHear({sim,state},actor,e.actor,5*e.actor.proficiencyBonus)

export function deathSong(ctx){
    let penalty=0
    for(const e of ctx.state.originSongs)
        if(e.mode==="save" && e.actor.team!==ctx.actor.team && valid(ctx,e) && hears(ctx,e))
            penalty=Math.max(penalty,e.bonus)
    return penalty
}

export function songTurn(ctx,phase){
    const {actor,state}=ctx
    if(phase==="end"){
        const old=actor.originBeat
        if(!old)return
        if(old.motion)detach(ctx,old.motion)
        actor.originBeat=old.ac?{ac:old.ac}:null
        return
    }
    actor.originBeat=null
    if(!state.originSongs?.size || actor.dead || actor.srdIsolated)return
    let beat,source
    for(const e of state.originSongs){
        const m=e.mode
        if(m==="save" || (m==="slow")===(actor.team===e.actor.team) || !valid(ctx,e) || !hears(ctx,e))continue
        beat??={}
        beat[m]=Math.max(beat[m]||0,e.bonus)
        if(m==="speed" || m==="slow")source=e
    }
    if(!beat)return
    if(source && !beat.speed!==!beat.slow)beat.motion=attach({...ctx,action:source.action},actor,
        {key:"origin-song-movement",remaining:Infinity,speedChange:beat.speed?5:-5})
    actor.originBeat=beat
}
const song={
    variants:r=>r.mode?["start","strong","change"]:["speed-start","slow-start","speed-change","slow-change"],
    resource:(a,r,v)=>changing(v)?null:resource(a,r),
    cost:(a,r,v)=>v==="strong"?2:1,
    data(a,r,v){
        if(!originRule(a,"war-song") || v==="strong" && !originRule(a,"greater-song"))return
        return {name:(changing(v)?"Сменить песнь • ":v==="strong"?"Усиленная песнь ":"Песнь ")+title[mode(r,v)],actionSlot:"bonus"}
    },
    targets:self,
    allowed({actor,action},r){
        if(actor.srdSilenced || has(actor,"silenced"))return false
        const e=effect(actor,key),v=action.srd.originVariant
        return changing(v)?!!e && e.mode!==mode(r,v):!e
    },
    score(ctx,ts,r){
        const {actor,state,action}=ctx,v=action.srd.originVariant
        const m=mode(r,v),wounded=actor.currentHP*2<actor.maxHP
        const priority=k=>k==="ac" && wounded ? 20 : k==="save" && state.combatants.some(t=>t.team===actor.team &&
            !t.dead && t.actions.some(a=>a.saveDC && a.tags.includes("spell"))) ? 15 :
            k==="attack"?13:k==="damage"?11:k==="ac"?10:7
        if(changing(v) && priority(effect(actor,key).mode)>=priority(m))return 0
        return priority(m)+(v==="strong" && actor.proficiencyBonus>2?3:0)
    },
    run(ctx,ts,r){
        const {actor,state,action}=ctx
        const v=action.srd.originVariant,m=mode(r,v)
        if(changing(v)){
            effect(actor,key).mode=m
            return
        }
        const entry=attach(ctx,actor,{key,mode:m,remaining:10,bonus:v==="strong"?Math.ceil(actor.proficiencyBonus/2):1,
            onDetach(_,e){state.originSongs.delete(e)}})
        ;(state.originSongs??=new Set()).add(entry)
    }
}
export const songs={"war-song":song,"greater-song":song}
