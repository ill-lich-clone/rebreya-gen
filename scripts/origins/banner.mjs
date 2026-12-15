import {canSpeakCommand} from "../srd/core.mjs"
import {freeHand,refreshHands} from "../srd/objects.mjs"
import {offerTemporaryHP} from "../combat/temporary-hp.mjs"
import {originRule,originRules} from "./rules.mjs"
import {self} from "./active-common.mjs"

export function rememberBanner(state,a){
    if(state.banners?.has(a))return
    const base=originRule(a,"banner")
    const extra=originRules(a,"advanced-banner")
    const advanced=extra.length===2
    const modes=new Set(advanced?extra.map(e=>e.mode):[base.mode])
    const hand=base.hand && freeHand(a)
    const banner={owner:a,advanced,modes,hand,radius:advanced && hand?5*a.proficiencyBonus:10}
    ;(state.banners??=new Map()).set(a,banner)
    if(hand){
        a.holdsBanner=true
        refreshHands(a)
    }
}

// All creatures can benefit from an emblem unless the rule specifies allies.
// Use a single nearest banner, preferring the advanced one on a tie.
function standard(ctx,t){
    let best,min=Infinity
    for(const b of ctx.state.banners.values()){
        const anchor=b.placed??b.owner
        if(!b.placed && (b.owner.dead || b.owner.engaged===false || b.owner.hidden || b.owner.srdIsolated))continue
        const d=ctx.sim.distance(ctx.state,t,anchor)
        if(d>b.radius || d>min || d===min && (best?.advanced || !b.advanced) ||
            ctx.state.world?.lineOfEffect?.(anchor,t)===false)continue
        best=b
        min=d
    }
    return best
}

export function intimidateBonus(ctx,t,ally){
    const b=standard(ctx,t)
    return b?.modes.has("dread") && (!ally || b.owner.team===t.team)?2:0
}
export function bannerRoll(ctx,t,mode,missing){
    const {state,roller,sim}=ctx
    if(!(missing>0) || mode!=="defend" && missing>4 || t.emblemReady?.[mode]>state.round)return 0
    const b=standard(ctx,t)
    if(!b?.modes.has(mode))return 0
    ;(t.emblemReady??={})[mode]=state.round+(b.advanced?10:100)
    const amount=roller.die(4)+(mode==="defend"?b.owner.proficiencyBonus:0)
    const name=mode==="defend"?"Знамя защиты":mode==="inspire"?"Знамя вдохновения":"Знамя сопротивления"
    sim.emit(state,"origin",b.owner,{name,amount,targetId:t.id})
    return amount
}
export function bannerBurden(state,t){
    const b=state.banners.get(t)
    return b && !b.placed && !b.hand && !b.advanced?2:0
}

export const bannerPowers={
    banner:{
        data:()=>({name:"Установить знамя",actionSlot:"bonus"}),
        targets:self,
        allowed:({state,actor:a})=>state.banners?.has(a) && !state.banners.get(a).placed && !a.flying &&
            !a.srdIsolated && !state.world?.waterAt?.(a),
        score:({state,actor})=>{
            const b=state.banners.get(actor)
            return b.modes.has("speed")?7:b.hand || !b.advanced || actor.proficiencyBonus>2?2:0
        },
        run({actor:a,state}){
            const b=state.banners.get(a)
            b.placed={position:{...a.position},size:{width:1,height:1},team:a.team}
            if(b.hand){
                delete a.holdsBanner
                refreshHands(a)
            }
            if(b.advanced)b.radius=5*a.proficiencyBonus
            if(b.modes.has("speed")){
                if(state.world)state.world.addPaceZone(b.placed,b.radius)
                else (state.paceZones??=[]).push({anchor:b.placed,radius:b.radius})
            }
        }
    },
    "advanced-banner":{
        variants:r=>r.mode==="rally"?["bonus","attack"]:[],
        data:(a,r,v)=>({name:"Знамя воодушевления",actionSlot:v==="bonus"?"bonus":"action"}),
        allowed:({actor:a,state})=>canSpeakCommand(a) && state.banners?.get(a)?.modes.has("rally"),
        targets(ctx){
            const {actor:a,state}=ctx,b=state.banners.get(a)
            return state.combatants.filter(t=>t.team===a.team && t.engaged!==false && !t.dead && !t.hidden &&
                t.tempHP<a.level && standard(ctx,t)===b)
        },
        score:({actor:a,action},ts)=>ts.reduce((n,t)=>n+a.level-t.tempHP,0)*(action.actionSlot==="bonus"?1:.6),
        run(ctx,ts){
            for(const t of ts)offerTemporaryHP(t,ctx.actor.level)
            if(ctx.action.actionSlot==="action")ctx.sim.finishAttackAction(ctx)
        }
    }
}
