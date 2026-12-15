import {active,canHear,canSee,endConcealment,nearby,srdAllowed} from "../srd/core.mjs"
import {srdRule} from "../srd/rules.mjs"

// Only a spell paid for twice may carry the enhancement. The marker is
// runtime-only, never accepted as a field in an imported action or preset.
const joint=Symbol("joint spell")
const families=new Set(["attack","save","condition","heal","zone","buff","missiles","dispel"])
export const isJoint=action=>!!action?.[joint]
export function jointDice(action,formula){
    if(!isJoint(action))return formula
    return formula.replace(/(\d+)d/g,(_,n)=>Math.floor(n*1.5)+"d")
}
const eligible=a=>a?.type==="srd" && a.srd?.key && !a.disabled && a.executable && a.actionSlot==="action" &&
    a.range>=30 && a.consumesSpellSlot && a.spellLevel>0 && a.tags.includes("spell") && !isJoint(a) &&
    !a.srd.metamagic && !a.srd.follow && !a.srd.device && !(a.srd.castTurns>1) &&
    families.has(srdRule(a.srd.key)?.family)
const trained=t=>t.srd?.origins?.rules["joint-spells"]
function boosted(card,first,other){
    return {...card,[joint]:true,range:first.range*1.5,
        saveDC:first.saveDC+3,attackBonus:Math.max(first.attackBonus,other.attackBonus)+5}
}
function ready(ctx,other){
    const {actor}=ctx
    return other!==actor && other.team===actor.team && trained(other) && !other.srdSlowed &&
        !other.srdIsolated && active(ctx,other) && nearby(ctx,actor,other,15) &&
        (canSee(ctx,actor,other) || canHear(ctx,actor,other,15))
}
function match(ctx,ally,pending){
    const {action,sim,state,actor}=ctx
    if(!ready(ctx,ally))return
    const second=pending?actor:ally,first=pending?ally:actor
    const a=pending?.spell??action
    const b=pending?action:ally.actions.find(b=>b.srd?.key===action.srd.key && eligible(b) &&
        sim.isActionAvailable(b,state.options,ally))
    if(!b || a.srd.key!==b.srd.key || !srdAllowed(first,a) || !srdAllowed(second,b))return
    const partnerFirst=srdRule(a.srd.key).family==="attack" && b.attackBonus>a.attackBonus
    const plans=partnerFirst?[[second,b],[first,a]]:[[first,a],[second,b]]
    for(const [source,card] of plans){
        const spell=boosted(card,a,b)
        if(sim.canActionAffectAnyTarget(state,source,spell))return {source,spell,ally,pending}
    }
}
export function jointPlan(ctx,finishOnly=false){
    const {actor,state,action}=ctx
    if(!trained(actor) || !eligible(action) || actor.concentration || actor.srdSlowed || actor.srdIsolated)return
    let start
    for(const other of state.combatants){
        const pending=other.concentration?.waitingSpell
        if(pending){
            const plan=match(ctx,other,pending)
            if(plan)return plan
        }else if(!finishOnly && !start && !other.concentration)start=match(ctx,other)
    }
    return start
}
export function supportSpell(sim,state,actor,actions){
    if(!trained(actor) || actor.concentration || !state.combatants.some(t=>t.concentration?.waitingSpell))return
    return actions.find(action=>eligible(action) && sim.isActionAvailable(action,state.options,actor) &&
        jointPlan({sim,state,actor,action},true))
}

export function endJoint(state,caster){
    const focus=caster.concentration
    if(focus?.partner){
        const other=state.combatants.find(t=>t.id===focus.partner)
        if(other?.concentration?.id===focus.id)other.concentration=null
    }
    caster.concentration=null
}
export function cooperate(ctx,plan,resolve){
    const {actor,action,state,sim}=ctx
    const {ally,pending,source,spell}=plan
    sim.observeSpell(state,actor,action)
    const slot=sim.consumeAction(actor,action,{state}) || action.spellLevel
    sim.emit(state,"action",actor,{actionId:action.id,name:action.name,targetId:ally.id,slot})
    if(!pending){
        endConcealment(ctx)
        actor.concentration={id:"waiting-"+actor.id+"-"+state.srdTurn,actionName:action.name,
            waitingSpell:{spell:action,slot}}
        sim.log(state,actor.name+" готовит совместное заклинание · "+action.name)
        return true
    }
    ally.concentration=null
    if(source!==actor)endConcealment(ctx)
    sim.log(state,ally.name+" и "+actor.name+" применяют заклинание вместе · "+action.name)
    resolve({...ctx,actor:source,action:spell,prepaid:{slot:pending.slot}})
    if(source.concentration){
        const other=source===ally?actor:ally
        if(!active(ctx,other))sim.endConcentration(state,source,{reason:"потеря напарника"})
        else{
            source.concentration.partner=other.id
            other.concentration={...source.concentration,partner:source.id}
        }
    }
    return true
}
