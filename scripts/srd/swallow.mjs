import {applyCondition,attach,damage,detach,releaseGrips,save,sizeRank,suspendFields} from "./core.mjs"
import {formulaValue} from "../combat/formula.mjs"
import {fitsLevel,rings,shapePlacement} from "./summon-placement.mjs"

function held(actor,target,rule) {
    const hold=actor.srdHold
    return !!hold?.action.srd?.swallowGrip && hold.target===target && hold.actor===actor &&
        !target.dead && !target.srdIsolated && !target.excluded && target.engaged!==false &&
        sizeRank(target)<=rule.maxRank && !(rule.single && actor.srdStomach?.size) &&
        target.conditions.some(c=>c.id==="grappled" && c.sourceCombatantId===actor.id && c.sourceActionId===hold.action.id)
}

function canCombine(actor,first,second) {
    if (!first.costs?.length || !second.costs?.length) return true
    for (const a of first.costs) {
        const b=second.costs.find(t=>t.key===a.key)
        if (b && (actor.pools?.[a.key]??a.remaining)<a.cost+b.cost) return false
    }
    return true
}

export function swallowTargets(ctx,paidBite) {
    const {sim,state,actor,action}=ctx
    const victim=actor.srdHold?.target
    if (!victim || !paidBite && (actor.actionSlotsRemaining??(actor.turnActionSpent?0:1))<1 ||
        !held(actor,victim,action.srd)) return []
    const bite=actor.actions.find(a=>a.sourceId===action.srd.biteId && a.srd?.swallowBite && a.actionSlot==="action")
    if (!bite || bite.disabled || !sim.canTarget(state,actor,victim,bite) ||
        !paidBite && (!sim.isActionAvailable(bite,state.options,actor,false,true) || !canCombine(actor,action,bite))) return []
    ctx.bite=bite
    return [victim]
}

export function swallowScore({bite,action}) {
    return bite.averageDamage+formulaValue(action.srd.acid)+4
}

// In a multiattack or legendary Chomp the bite has already been paid for.
// Replacing it still costs any explicit uses on the Swallow feature.
export function replaceBite(ctx) {
    const {sim,state,actor,action}=ctx
    const swallow=actor.actions.find(a=>a.srd?.key==="swallow" &&
        (action.srd.chomp || action.sourceId===a.srd.biteId))
    if (!swallow || !sim.isActionAvailable(swallow,state.options,actor,false,true)) return false
    const sub={...ctx,action:swallow}
    const target=swallowTargets(sub,true)[0]
    if (!target) return false
    sim.consumeAction(actor,swallow,{withinAttack:true})
    swallowTarget(sub,target,true)
    return true
}

export function swallowTarget(ctx,target,paidBite=false) {
    const {sim,state,actor,action,bite,roller,roundStats}=ctx
    if (!bite || !held(actor,target,action.srd)) return
    if (!paidBite) sim.payActionResources(actor,bite)
    // Sanctuary can waste this attempt. There is no second eligible captive.
    if (!sim.resolveAttackDamage(state,actor,target,bite,roller,roundStats,bite,null,{candidates:()=>[]}) ||
        !sim.canAct(actor) || !held(actor,target,action.srd)) return
    detach(ctx,actor.srdHold)
    releaseGrips(ctx,target)
    const condition=["blinded","restrained"].filter(id=>applyCondition(ctx,target,id)).join(" ")
    const entry=attach(ctx,target,{key:"swallowed",remaining:Infinity,condition,onDetach:release})
    if (!actor.srdStomach) actor.srdStomach=new Set()
    actor.srdStomach.add(entry)
    target.srdSwallowed=entry
    target.srdIsolated=true
    suspendFields(ctx,target)
    follow(ctx,entry)
    state.visibilityDirty=true
}

function follow(ctx,{target,actor}) {
    if (!actor.position) return
    target.position={...actor.position}
    ctx.sim.emit(ctx.state,"move",target,{teleport:true})
}

// Find an open square reachable from the body, including on hex grids. A
// transparent movement barrier blocks ejection even with a clear sight line.
function exitSpace({sim,state},{actor,target}) {
    if (!actor.position) return target.position ?? {}
    const {world,combatants}=state
    const grid=world?.grid ?? {type:1,feet:5}
    const place=shapePlacement(state,target,combatants)
    const travel=world?.forcedMovement(target,combatants.filter(t=>t!==actor))
    const span=Math.ceil(10/grid.feet+Math.max(actor.size.width,actor.size.height,target.size.width,target.size.height))
    const body={size:target.size,depth:target.depth}
    const source=actor.srdIsolated ? {position:actor.position,size:actor.size,depth:actor.depth} : actor
    for(const p of rings(grid,actor.position,span)) {
        body.position=p
        if (sim.distance(state,actor,body)>10.001 || !fitsLevel(state,target,p) || !place(p)) continue
        if (world && (!travel(p) || !world.lineOfEffect(source,body))) continue
        return p
    }
}

function release(ctx,entry) {
    const {target,actor}=entry
    actor.srdStomach?.delete(entry)
    if (!actor.srdStomach?.size) delete actor.srdStomach
    if (target.srdSwallowed!==entry) return
    delete target.srdSwallowed
    if (!target.srdSuppressed) delete target.srdIsolated
    ctx.state.visibilityDirty=true
    if (target.excluded) return
    const position=entry.exit ?? exitSpace(ctx,entry)
    if (position && actor.position) target.position=position
    if (!target.dead) ctx.sim.returnToScene(ctx.state,target,ctx)
    if (!target.srdIsolated) suspendFields(ctx,target,false)
}

function eject(ctx,entry,fromCorpse=false) {
    const {actor,target,action}=entry
    if (target.dead || target.excluded) return detach(ctx,entry)
    const position=exitSpace(ctx,entry)
    if (!position) {
        entry.waiting=true
        return
    }
    entry.exit=position
    if (fromCorpse) target.movementSpent=(target.movementSpent??0)+action.srd.exitCost
    detach(ctx,entry)
    applyCondition({...ctx,actor,action},target,"prone")
}

export function stomachDrop(ctx) {
    const {actor}=ctx
    if (actor.srdSwallowed) detach(ctx,actor.srdSwallowed)
    if (!actor.srdStomach) return
    for(const e of actor.srdStomach) {
        e.target.conditions=e.target.conditions.filter(c=>c.id!=="restrained" ||
            c.sourceCombatantId!==actor.id || c.sourceActionId!==e.action.id)
    }
}

export function stomachStart(ctx) {
    const {sim,actor,roller}=ctx
    const e=actor.srdSwallowed
    if (e?.actor.dead && sim.canAct(actor)) {
        const feet=sim.availableMovement(actor)
        if (feet<e.action.srd.exitCost && feet>0 && actor.actionSlotsRemaining>0 &&
            feet*2>=e.action.srd.exitCost) {
            sim.consumeAction(actor,{name:"Рывок",actionSlot:"action",tags:[]})
            actor.movementBonusFeet=(actor.movementBonusFeet??0)+feet
        }
        if (sim.availableMovement(actor)>=e.action.srd.exitCost) eject(ctx,e,true)
    } else if (e?.waiting) eject(ctx,e)
    if (!actor.srdStomach || actor.dead) return
    for (const entry of actor.srdStomach) {
        if (entry.waiting) eject(ctx,entry)
        else if (!entry.target.dead && !actor.dead)
            damage({...ctx,action:entry.action},entry.target,roller.roll(entry.action.srd.acid),"acid")
    }
}

export function moveStomach(ctx) {
    for(const e of ctx.actor.srdStomach) {
        follow(ctx,e)
        if (e.waiting) eject(ctx,e)
    }
}

export function insideDamage({state,actor},target,value) {
    const entry=actor.srdSwallowed
    const threshold=entry.action.srd.threshold
    if (entry.actor!==target || !threshold || !value || entry.waiting) return
    if (entry.damageTurn!==state.srdTurn) {
        entry.damageTurn=state.srdTurn
        entry.damage=0
    }
    entry.damage+=value
    if (entry.damage>=threshold) {
        if (!state.srdDigestion) state.srdDigestion=new Set()
        state.srdDigestion.add(entry)
    }
}

export function stomachEnd(ctx) {
    const pending=ctx.state.srdDigestion
    delete ctx.state.srdDigestion
    for(const e of pending) {
        if (e.removed || e.actor.dead || e.damageTurn!==ctx.state.srdTurn || !e.actor.srdStomach) continue
        const origin={...ctx,actor:e.target,action:e.action}
        if (!save(origin,e.actor,"con",e.action.srd.saveDC))
            for (const captive of e.actor.srdStomach) eject(ctx,captive)
    }
}
