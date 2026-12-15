import {has,nearby} from "../srd/core.mjs"
import {remember} from "../combat/scene-combat.mjs"
import {self} from "./active-common.mjs"

const scanner={
    data:(_,r)=>({name:"Улучшенное зрение",range:r.range,actionSlot:"bonus"}),
    targets(ctx,ignore,r){
        const {state,actor}=ctx
        if(!state.world)return []
        return state.combatants.filter(t=>t!==actor && t.currentHP>0 && !t.dead && !t.hidden && !t.srdIsolated &&
            (t.invisible || has(t,"invisible")) && !state.world.canSense(actor,t) && nearby(ctx,actor,t,r.range))
    },
    score:({actor},ts)=>ts.some(t=>t.team!==actor.team && t.team!=="neutral")?12:0,
    run({actor},ts){
        for(const t of ts){
            remember(actor,t)
            ;(t.srdLocatedBy??=new Map()).set(actor.id,actor.memory.get(t.id).position)
        }
    }
}
const draw={
    data:a=>a.actions.some(x=>x.srd?.embedded)?{name:"Встроенное оружие",actionSlot:"bonus"}:null,
    targets:self,
    allowed:({actor})=>!actor.originDrawn,
    score:({actor})=>Math.max(4,...actor.actions.filter(a=>a.srd?.embedded).map(a=>a.averageDamage)),
    run({actor}){actor.originDrawn=true}
}
export const augmentationPowers={"embedded-arm":draw,scanner}
