import {srdRule} from "../srd/rules.mjs"
import {formulaValue} from "../combat/formula.mjs"
import {canReact,canSee,counter,detach,effect,takeReaction} from "../srd/core.mjs"
import {spellCheck} from "../srd/checks.mjs"
import {originRule} from "./rules.mjs"

export function concentrationMode(ctx,target,source,mode){
    if(mode.autoFail || ctx.state.options.useAdvantage===false)return
    if(originRule(target,"war-caster") && target.concentration.level!=null)mode.advantage=true
    if(ctx.disrupt || originRule(source,"mage-slayer"))mode.disadvantage=true
    const stable=effect(target,"stable-weave")
    if(stable){
        mode.advantage=true
        detach(ctx,stable)
    }
}

// Remember the turn budget, never the spell slot. This interruption differs
// from Counterspell, which leaves both the action and the slot spent.
export function beforeCast(ctx){
    const {actor:a,action}=ctx
    if(!ctx.state.mageSlayers || !action.tags.includes("spell") || !["bonus","action"].includes(action.actionSlot))return
    ctx.mageBudget={id:a.id,actionId:action.id,actionSlotsRemaining:a.actionSlotsRemaining,turnActionSpent:a.turnActionSpent,
        bonusSpent:a.bonusSpent,spells:a.turnSpellCast && {...a.turnSpellCast}}
}
function restoreAction(ctx,action){
    const {actor:a,mageBudget:b}=ctx
    if(!b || b.id!==a.id || b.actionId!==action.id)return
    a.actionSlotsRemaining=b.actionSlotsRemaining
    a.turnActionSpent=b.turnActionSpent
    a.bonusSpent=b.bonusSpent
    if(a.turnSpellCast && b.spells){
        a.turnSpellCast.actionLeveled=b.spells.actionLeveled
        a.turnSpellCast.bonusSpell=b.spells.bonusSpell
    }
}

export function breakSpell(ctx,foe,action,level){
    const {sim,state,actor:a,roller}=ctx
    if(!roller || !canReact(foe) || !originRule(foe,"mage-slayer") || !canSee(ctx,foe,a))return false
    const pair=sim.meleeStrike(state,foe,a)
    if(!pair || !sim.consumeAttackReaction(foe,pair.action,"Ломающий заклинания"))return false
    const hit=sim.resolveAttackDamage(state,foe,a,pair.action,roller,ctx.roundStats??sim.createRoundStats(state),
        {...pair.attack,opportunity:true})
    if(!sim.canAct(a))return true
    const dc=10+(Number(level)||0)
    if(!hit || spellCheck(ctx,a,action,dc,foe)>=dc)return false
    restoreAction(ctx,action)
    sim.log(state,foe.name+" срывает заклинание "+action.name+" у "+a.name)
    return true
}

function singleSpell(ctx,action,t){
    if(action.type==="attack" || action.type==="save")return ctx.sim.canTarget(ctx.state,ctx.actor,t,action)?action.averageDamage:0
    if(action.type!=="srd" || action.srd?.follow)return 0
    const k=action.srd?.key,r=srdRule(k)
    if(!r || r.size || r.repeat || !["attack","save","condition"].includes(r.family) ||
        k==="scorching-ray" || k==="acid-splash" || k==="eldritch-blast" && ctx.actor.level>=5)return 0
    if(!ctx.srdTargets({...ctx,action}).includes(t))return 0
    const times=!action.spellLevel && ctx.actor.level>=5?1+(ctx.actor.level>=17?3:ctx.actor.level>=11?2:1):1
    return r.dice?formulaValue(r.dice)*times:r.score
}
export function battleSpell(ctx,t,weaponValue){
    const {actor:a,sim,state,roller,roundStats}=ctx
    if(!originRule(a,"war-caster") || !canReact(a) || !canSee(ctx,a,t))return false
    let value=weaponValue,best
    for(const action of a.actions){
        if(!action.tags?.includes("spell") || action.actionSlot!=="action" || action.isAoE || action.areaSize>0 ||
            action.targetCount!==1 || action.srd?.castTurns>1 || action.srd?.metamagic==="twinned-spell" ||
            (action.attacks?.length??0)>1 || action.components?.length || !sim.isActionAvailable(action,state.options,a))continue
        const score=singleSpell(ctx,action,t)
        if(!(score>value))continue
        value=score
        best=action
    }
    if(!best || !takeReaction(a))return false
    const action={...best,actionSlot:"reaction"}
    sim.observeSpell(state,a,action)
    if(action.type==="srd")return ctx.resolveSrdAction({...ctx,action,warTarget:t})
    const slot=sim.consumeAction(a,action)
    sim.emit(state,"action",a,{actionId:action.id,targetId:t.id,name:"Боевой заклинатель · "+action.name})
    if(counter({...ctx,action},action,slot||action.spellLevel))return true
    if(action.type==="attack")sim.resolveAttackDamage(state,a,t,action,roller,roundStats,action.attacks?.[0]??action)
    else sim.resolveSaveDamage(state,a,t,action,roller,roundStats)
    return true
}
