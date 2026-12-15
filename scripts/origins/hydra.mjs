import {rings,shapePlacement} from "../srd/summon-placement.mjs"
import {canSee,nearby,srdCanTarget} from "../srd/core.mjs"

// Immune, stationary and without an initiative slot. Commands originate from its own space.
export function hydraOrigin({actor,state,sim}){
    const grid=state.world?.grid??{type:1,feet:5}
    const token={team:actor.team,size:{width:1,height:1},depth:1}
    const free=shapePlacement(state,token,state.combatants)
    const enemies=state.combatants.filter(t=>t.currentHP && t.engaged!==false && t.team!==actor.team && t.team!=="neutral")
    let best,score=Infinity
    for(const position of rings(grid,actor.position,Math.ceil(30/grid.feet)+2)){
        token.position=position
        if(!free(position) || sim.distance(state,actor,token)>30 || state.world?.lineOfEffect(actor,token)===false)continue
        const d=Math.min(35,...enemies.map(t=>sim.distance(state,token,t)))
        if(d<score){best={...token};score=d}
        if(d<=5)break
    }
    return best
}
export function hydraTargets(ctx){
    const {actor,state,action}=ctx
    const origin=actor.originGrowth.hydra
    return state.combatants.filter(t=>t.team!==actor.team && t.team!=="neutral" && t.currentHP>0 &&
        !t.dead && t.engaged!==false && !t.srdIsolated && srdCanTarget(actor,t,action) && canSee(ctx,actor,t) &&
        nearby(ctx,origin,t,action.range) && state.world?.lineOfEffect(origin,t)!==false)
}
export function hydraAction(ctx,t){
    const {actor,state,action,sim,roller,roundStats}=ctx
    const e=actor.originGrowth
    e.hydraTurn=state.srdTurn
    const bite=action.srd.originVariant.startsWith("bite"),pb=actor.proficiencyBonus
    const hit=new action.constructor({id:action.id,name:action.name,type:"attack",range:action.range,
        damageType:bite?"piercing":"acid",attackBonus:3+pb,damageFormula:(bite?"2":"1")+"d6+"+pb,
        tags:["weaponAttack",bite?"mwak":"rwak",bite?"melee":"ranged","hydra"],actionSlot:action.actionSlot})
    sim.resolveAttackDamage(state,actor,t,hit,roller,roundStats,hit,null,{origin:e.hydra})
}
