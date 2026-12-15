import {body,hitsBody} from "../scene/geometry.mjs"
import {canSee,damage,detach,attach,nearby} from "./core.mjs"
import {formulaValue} from "../combat/formula.mjs"
import {ethereal} from "../scene/space-guards.mjs"

const square={type:1,feet:5}
export function overlaps(state,actor,target,position=actor.position) {
    if (actor===target || !position || !target.position || target.dead || target.excluded ||
        target.srdIsolated || target.srdBanished || ethereal(target)!==ethereal(actor)) return false
    const grid=state.world?.grid ?? square
    const here=body(grid,actor,position)
    return hitsBody(here,here,body(grid,target)) && state.world?.lineOfEffect?.({position,size:actor.size},target)!==false
}

export function igniteCreature(ctx,target,burn) {
    const {state}=ctx
    if (!burn || target.dead || target.excluded || target.srdWhelm || state.options.useResistances!==false && target.immunities.includes(burn.type) ||
        state.world?.waterAt(target)?.full) return
    const previous=target.srdBurn
    if (previous && formulaValue(previous.burn.formula)>=formulaValue(burn.formula)) return
    if (previous) detach(ctx,previous)
    const fires=state.srdBurning??=new Set()
    target.srdBurn=attach(ctx,target,{key:"on-fire",burn,persistentObject:true,expireOnTarget:true,remaining:Infinity,
        concentrationId:undefined,onDetach:(_,entry)=>{
            fires.delete(entry)
            if (target.srdBurn===entry) delete target.srdBurn
        }})
    fires.add(target.srdBurn)
    ctx.sim.emit(state,"ignite",ctx.actor,{targetId:target.id})
}

export function burnTurn(ctx,phase) {
    const {actor,state,roller}=ctx
    const entry=actor.srdBurn
    if (actor.dead || actor.srdWhelm || state.world?.waterAt(actor)?.full) return detach(ctx,entry)
    if (phase!=="start" || entry.lastTurn===state.srdTurn) return
    entry.lastTurn=state.srdTurn
    const {burn,action}=entry
    damage({...ctx,actor:entry.actor,action:{id:action.id,name:"Горение",type:"damage",tags:[]}},
        actor,roller.roll(burn.formula),burn.type)
}

export function douse(ctx) {
    const {actor,state,sim}=ctx
    const own=actor.srdBurn
    let entry
    if (own && (actor.currentHP<=actor.maxHP/3 || actor.currentHP<=formulaValue(own.burn.formula)*2 ||
        !actor.actions.some(a=>a.type==="attack" && sim.canActionAffectAnyTarget(state,actor,a)))) entry=own
    if (!entry) for (const fire of state.srdBurning) {
        const t=fire.target
        if (t!==actor && t.team===actor.team && t.engaged && !t.dead && !sim.canAct(t) && !t.excluded &&
            nearby(ctx,actor,t,5) && canSee(ctx,actor,t)) {entry=fire;break}
    }
    if (!entry || !sim.spendTurnAction(actor)) return false
    const name="Потушить огонь"
    actor.actionUses[name]=(actor.actionUses[name]??0)+1
    sim.emit(state,"action",actor,{name,targetId:entry.target.id})
    detach(ctx,entry)
    return true
}

export function fireStep(ctx,origin,feet) {
    const {actor,state,roller}=ctx
    const {water,entry,waterId,heatId}=actor.srd.monster
    const wet=state.world?.waterAt(actor)
    if (wet && water && feet>0) {
        const distance=feet+(actor.srdWaterFeet??0)
        actor.srdWaterFeet=distance%5
        const n=Math.floor(distance/5)
        if (n) damage({...ctx,action:{id:waterId,name:water.name,tags:[],type:"damage",environmental:true}},
            actor,n*roller.roll(water.formula),water.type)
    }
    if (!entry || actor.dead || actor.excluded || !actor.currentHP) return
    const action={id:heatId,name:entry.name,type:"damage",tags:["feature"]}
    const next={...ctx,action}
    if (actor.srdEntryTurn!==state.srdTurn) {
        actor.srdEntryTurn=state.srdTurn
        actor.srdEntryHits?.clear()
    }
    for (const t of state.combatants) {
        if (actor.srdEntryHits?.has(t) || !overlaps(state,actor,t) || overlaps(state,actor,t,origin)) continue
        ;(actor.srdEntryHits??=new Set()).add(t)
        damage(next,t,roller.roll(entry.formula),entry.type)
        igniteCreature(next,t,entry)
        if (actor.dead || actor.excluded) break
    }
}

// Never assume the nearest square is empty. Use the scene's actual collision,
// door and terrain checks, including a path back out for the other creature.
export function enterBodyPath(ctx,feet,avoid) {
    const {sim,state,actor,action}=ctx
    if (!state.world || !feet || !actor.srd?.monster?.body || actor.srdHold) return
    const fire=actor.srd.monster.body==="fire" && actor.srd.monster.entry
    if (fire ? action?.type!=="attack" : !action?.srd?.inBody) return
    let chosen,best=Infinity
    for (const t of state.combatants) {
        if (!t.engaged || t.team===actor.team || t.team==="neutral" || t.hidden || !t.currentHP || t.dead ||
            !t.position || t.excluded || t.srdIsolated) continue
        const d=sim.distance(state,actor,t)
        if (d>feet || d>=best || !canSee(ctx,actor,t)) continue
        if (overlaps(state,actor,t)) return
        best=d
        chosen=t
    }
    if (!chosen) return
    const path=state.world.path(actor,chosen,0,state.combatants,null,null,avoid)
    if (!path?.length || path.at(-1).teleport || !overlaps(state,actor,chosen,path.at(-1))) return
    let cost=0
    for (const step of path) if ((cost+=step.cost)>feet) return
    return path
}
