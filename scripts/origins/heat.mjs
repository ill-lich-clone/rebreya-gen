import {originRule} from "./rules.mjs"
import {magazineOf,gunReady} from "./reload.mjs"
import {damage,save} from "../srd/core.mjs"
import {withinAura} from "./auras.mjs"

export function flameModes(a,fighter,g,index,Action){
    const dc=8+fighter.proficiencyBonus+fighter.abilityMods.str
    return [["cone",15,"Конус"],["line",25,"Линия"]].map(([shape,range,label])=>new Action({
        id:a.id+"-"+shape,sourceId:a.sourceId,name:a.sourceName+" · "+label,sourceName:a.sourceName,img:a.img,
        actionSlot:"action",type:"save",targetCount:20,saveAbility:"dex",saveDC:dc,
        aoeShape:shape,isAoE:true,areaSize:range,range,areaWidth:5,damageFormula:"3d6",damageType:"fire",
        tags:["firearm","saveHalf","area"],srd:{stream:true,magazine:index}
    }))
}

// All targets share the same roll. Overheating feeds back the largest actual
// die in that roll, independently of saves or the number of creatures hit.
export function flameRoll(ctx,record){
    const {actor,roller,action}=ctx
    if(!gunReady(actor,action))return
    const g=magazineOf(actor,action)
    actor.pools[g.key]--
    record(actor,action.sourceName,1)
    g.heat=Math.min(g.overheat,g.heat+1)
    const hot=g.heat===g.overheat
    const n=hot?4:3
    let amount=0,peak=0
    for(let i=0;i<n;i++){
        const die=roller.die(6)
        amount+=die
        peak=Math.max(peak,die)
    }
    return {hot,peak,parts:[{type:"fire",magical:false,formula:n+"d6",amount}]}
}

function pulse(ctx,entry,t,begin){
    const {state,sim}=ctx,{actor,action,last,near}=entry
    if(t===actor)return
    if(t.dead || !withinAura(state,sim,actor,t,5)){near.delete(t);return}
    const arrived=!near.has(t)
    near.add(t)
    if(!begin && !arrived || last.get(t)===state.round)return
    last.set(t,state.round)
    const source={...ctx,actor,action}
    if(!save(source,t,"con",action.saveDC))damage(source,t,ctx.roller.roll("3d8"),"fire")
}
export function heatBoundary(ctx,phase){
    const {actor,state}=ctx
    for(const [owner,entry] of state.hotZones){
        if(owner.dead || owner.srdDropped?.has(entry.action.sourceId)){
            state.hotZones.delete(owner)
            continue
        }
        if(owner===actor && phase==="move"){
            for(const t of state.combatants)pulse(ctx,entry,t,false)
        }else pulse(ctx,entry,actor,phase==="start")
    }
}
export function afterFlame(ctx,roll){
    if(!roll.hot)return
    const {state,actor,action}=ctx
    const backlash=Math.max(0,roll.peak-(originRule(actor,"overheat")?actor.proficiencyBonus:0))
    if(backlash)damage(ctx,actor,backlash,"fire")
    if(actor.dead || !originRule(actor,"fire-stream"))return
    const zones=state.hotZones??=new Map()
    if(zones.has(actor))return
    const entry={actor,action,last:new Map(),near:new Set()}
    zones.set(actor,entry)
    for(const t of state.combatants)pulse(ctx,entry,t,false)
}
