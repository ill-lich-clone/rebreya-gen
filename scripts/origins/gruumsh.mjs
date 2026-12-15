import {attach,save} from "../srd/core.mjs"
import {nearest,forcedStrikes} from "../srd/cursed-weapons.mjs"
import {self} from "./active-common.mjs"
import {pureDamage} from "./aid.mjs"

// The first roll is at the next start boundary, never on activation.
export const gruumshPowers={gruumsh:{
    data:()=>({name:"Ярость Груумша",actionSlot:"bonus"}),
    targets:self,
    allowed:({actor})=>!actor.gruumsh,
    score:()=>4,
    run(ctx){
        const a=ctx.actor
        a.gruumsh=attach(ctx,a,{key:"origin-gruumsh",remaining:10,onDetach:()=>{delete a.gruumsh}})
    }
}}
export function gruumshBoundary({actor,roller},phase){
    const e=actor.gruumsh
    if(phase==="start"){
        e.roll=roller.die(6)
        e.blessing=e.roll===6?(actor.currentHP*2<=actor.maxHP?2:1):e.roll
        e.curse=e.roll===6?0:e.roll
    }else{
        if(e.blessing!==2)e.blessing=0
        if(e.curse!==3)e.curse=0
    }
}
export function gruumshMiss(ctx){
    pureDamage(ctx,ctx.actor,ctx.roller.die(4),"untyped")
}
export function gruumshTurn(ctx){
    const {actor,state,sim}=ctx
    const target=nearest(ctx)
    if(!target)return false
    const {action}=actor.gruumsh
    if(target.team===actor.team && save({...ctx,action},actor,"wis",15))return true
    const attacks=actor.actions.filter(a=>a.type==="attack" && a.actionSlot==="action" &&
        !a.tags.includes("spell") && !a.components.length && sim.isActionAvailable(a,state.options,actor))
    const weapon=attacks.find(a=>sim.canTarget(state,actor,target,a))??attacks.find(a=>a.tags.includes("melee"))??attacks[0]
    if(weapon)forcedStrikes(ctx,weapon,weapon,action.name,target)
    return true
}
