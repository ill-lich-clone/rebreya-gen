import {adjustDamageForTraits} from "../combat/damage-traits.mjs"
import {antimagicAt} from "../scene/space-guards.mjs"
import {guardRoute,startGuard,stopGuard,followGuard} from "./hand-guard.mjs"
import {objectContest} from "./checks.mjs"
import {freeMovement} from "./movement-effects.mjs"
import {effect,canSee,applyCondition,attach,detach,push,damage,sizeRank} from "./core.mjs"
import {rollSpellDamage,strikeFormula,spellAmount} from "./spell-damage.mjs"
import {damageProp} from "./structures.mjs"
import {handSource,handDirections,validHandMode,handProp,handModes} from "./hand-source.mjs"
import {controlledObject,objectPlacement,objectRoute,trackObject} from "./controlled-object.mjs"
import {withinReach} from "./projections.mjs"

const template={name:"Длань Бигби",sourceUuid:handSource,AC:20,size:{width:2,height:2},depth:2,
    abilityMods:{str:8,dex:0},strength:26}
const key="arcane-hand"

function strategy(ctx,target,entry) {
    const {actor,action}=ctx
    if (action.srd.objectId) return "fist"
    const traits=ctx.state.options.useResistances!==false
    const canHit=!traits || adjustDamageForTraits(8,"force",target,true)>0
    const squeeze=entry?.grip?.target===target && (!traits || adjustDamageForTraits(8,"bludgeoning",target,true)>0)
    if (squeeze) return "grasp"
    if (canHit && target.currentHP<=8) return "fist"
    if (target.srdHold?.target.team===actor.team || target.srdSecondHold?.target.team===actor.team) return "push"
    if (!canHit) return graspable(target) && adjustDamageForTraits(8,"bludgeoning",target,true)>0 ? "grasp" : "guard"
    if (actor.currentHP*3<=actor.maxHP && (target.srd?.strength ?? 10)<=26) return "guard"
    if (target.speed>actor.speed && target.actions.some(a=>a.executable && !a.disabled && a.tags.includes("ranged")) &&
        graspable(target) && (target.srd?.escapeBonus ?? 0)<8) return "grasp"
    return "fist"
}

function graspable(target) {
    return sizeRank(target)<=4 && !freeMovement(target) && !target.conditionImmunities.includes("grappled")
}

export function handTargets(ctx,candidates) {
    const {actor,action,state}=ctx
    const data=action.srd
    if (!validHandMode(data) || data.handSource && data.handSource!==handSource || data.metamagic==="twinned-spell") return []
    const entry=effect(actor,key)
    if (data.follow && (!entry?.hand || entry.suppressed || actor.bonusSpent || entry.follow!==action ||
        entry.lastCommand===(state.srdTurn??0))) return []
    if ((!data.handMode || data.handMode==="grasp") && data.follow && entry.grip && candidates.includes(entry.grip.target)) candidates=[entry.grip.target]
    let object
    if (data.objectId!=null) {
        object=state.srdObjects?.find(o=>o.id===data.objectId)
        if (!handProp(object) || !canSee(ctx,actor,object)) return []
        candidates=[object]
    }
    if (!candidates.length) return []
    const hand=data.follow ? entry.hand : controlledObject(ctx,template)
    const place=!data.follow && objectPlacement(ctx,hand)
    for(const target of candidates) {
        const mode=data.handMode ?? strategy(ctx,target,data.follow && entry)
        if (mode==="grasp" && !graspable(target)) continue
        if (place && !place(target)) continue
        const route=mode==="guard" ? guardRoute(ctx,hand,target) : objectRoute(ctx,hand,target)
        if (!route || place && !route.arrived || state.srdAntimagic?.size && antimagicAt(state,{...hand,position:route.position})) continue
        ctx.handPlan={hand,target,route,object,mode}
        return [target]
    }
    return []
}

function strikeProp(ctx,obj,target) {
    const {state,sim,actor,roller,action}=ctx
    const cover=state.world?.cover(obj,target) ?? 0
    if (!Number.isFinite(cover)) return
    const melee={...action,type:"attack",tags:[...action.tags,"melee","msak"]}
    const d20=sim.wallAttackRoll(ctx,melee,{...target,distance:sim.distance(state,obj,target)},melee)
    const total=d20+action.attackBonus+sim.rollActiveAttackBonus(state,actor,roller).total
    if (d20===1 || d20!==20 && total<target.AC+cover) return
    const parts=rollSpellDamage(ctx,[{formula:strikeFormula(ctx),type:"force"}],d20===20 && state.options.useCriticalHits)
    damageProp(ctx,target,parts)
}

function moveTogether(ctx,entry,target) {
    const obj=entry.hand
    const check=ctx.state.world?.forcedMovement(obj,[])
    const move=to=>{
        if (entry.removed || entry.suppressed) return false
        const at=obj.position,from=target.position
        const next={...at,x:at.x+to.x-from.x,y:at.y+to.y-from.y}
        if (check && !check(next)) return withinReach(ctx,obj,{...target,position:to})
        obj.position=next
        return true
    }
    if (target.srd?.wards?.dwarvenPlate) move.preview=probe=>moveTogether(ctx,{...entry,hand:{...obj}},probe)
    return move
}

function forceful(ctx,entry,target) {
    if (!objectContest(ctx,entry.hand,target,{shove:true})) return
    const {castMod,handDirection}=ctx.action.srd
    const xy=handDirections[handDirection]
    const vector=xy && {x:xy[0],y:xy[1]}
    const feet=5*(1+(castMod ?? ctx.actor.srd?.mod ?? 0))
    if (feet>0) push(ctx,target,feet,{vector,followStep:moveTogether(ctx,entry,target)})
}

function releaseDistant(ctx,entry) {
    const hold=entry.grip
    if (!hold) return
    const {target}=hold
    if (target.dead || target.srdIsolated || freeMovement(target) || !withinReach(ctx,entry.hand,target) ||
        !target.conditions.some(c=>c.id==="grappled" && c.sourceActionId===hold.action.id)) detach(ctx,hold)
}

function grasp(ctx,entry,target) {
    if (entry.grip) {
        const mod=ctx.action.srd.castMod ?? ctx.actor.srd?.mod ?? 0
        const formula=(2+ctx.up*2)+"d6"+(mod<0?"":"+")+mod
        damage(ctx,target,spellAmount(ctx,formula,"bludgeoning",target),"bludgeoning")
        return
    }
    if (!objectContest(ctx,entry.hand,target)) return
    const id=entry.id+"-hold",action={...entry.action,id}
    if (!applyCondition(ctx,target,"grappled",action)) return
    entry.grip=attach({...ctx,action,concentrationId:entry.concentrationId},target,{
        key:id,remaining:Infinity,handGrip:entry,condition:"grappled",escape:key,
        onDetach:()=>{delete entry.grip}
    })
    releaseDistant(ctx,entry)
}

function suppression(ctx,entry) {
    const suppressed=!!antimagicAt(ctx.state,entry.hand)
    if (suppressed===!!entry.suppressed) return
    entry.suppressed=suppressed
    if (suppressed) {
        if (entry.grip) detach(ctx,entry.grip)
        entry.pendingGuard=entry.guard
        stopGuard(entry)
    } else if (entry.pendingGuard) {
        const target=entry.pendingGuard
        delete entry.pendingGuard
        if (!target.dead && !target.srdIsolated) startGuard(ctx,entry,target)
    }
    trackObject({...ctx,actor:entry.actor},entry,entry.hand)
}

export function commandHand(ctx,target,fist) {
    const {actor,state,action}=ctx
    const entry=effect(actor,key)
    if (!entry) return
    if (!action.srd.follow) {
        entry.hand=ctx.handPlan.hand
        entry.hand.id=entry.id
        ;(state.srdHands??=new Set()).add(entry)
        entry.onDetach=turn=>{
            state.srdHands.delete(entry)
            stopGuard(entry)
            if (entry.grip) detach(turn,entry.grip)
        }
        entry.onPhase=(turn,phase)=>{
            if (turn.state.srdAntimagic?.size || entry.suppressed) suppression(turn,entry)
            if (entry.suppressed) return
            if (entry.grip?.target===turn.actor) releaseDistant(turn,entry)
            if (entry.guard) {
                const position=entry.hand.position
                followGuard(turn,entry,phase)
                if (turn.state.srdAntimagic?.size && position!==entry.hand.position) suppression(turn,entry)
            }
        }
    }
    const obj=entry.hand,{route,object,mode}=ctx.handPlan
    entry.lastCommand=state.srdTurn??0
    entry.mode=mode
    entry.commandName=handModes[mode]
    ctx.sim.log(state,actor.name+" — "+entry.commandName+" → "+target.name)
    if (entry.grip && (mode!=="grasp" || entry.grip.target!==target)) detach(ctx,entry.grip)
    if (entry.guard) stopGuard(entry)
    obj.position=route.position
    if (mode==="guard") startGuard(ctx,entry,target)
    else if (withinReach(ctx,obj,target)) {
        if (mode==="push") forceful(ctx,entry,target)
        else if (mode==="grasp") grasp(ctx,entry,target)
        else if (object) strikeProp(ctx,obj,object)
        else fist(obj)
    }
    if (!entry.removed && !entry.suppressed) trackObject(ctx,entry,obj)
}
