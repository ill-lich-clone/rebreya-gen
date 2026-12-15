import {applyCondition,attach,damage,detach,effect,nearby,save,srdCanTarget} from "./core.mjs"
import {saveMultiplier} from "./save-choice.mjs"
import {igniteSphere} from "./fire.mjs"

function burst(ctx,trait) {
    const {actor,state,roller,sim}=ctx
    const {id,name,ability,dc,parts,radius,half,kind}=trait
    const action={id,name,type:"save",saveDC:dc,saveAbility:ability,tags:half?["feature","saveHalf"]:["feature"]}
    const blast={...ctx,action}
    actor.actionUses[name]=(actor.actionUses[name]??0)+1
    sim.emit(state,"action",actor,{actionId:id,name})
    const targets=state.combatants.filter(t=>t!==actor && t.position && !t.excluded && !t.dead && !t.srdBanished &&
        nearby(blast,actor,t,radius) && srdCanTarget(actor,t,action))
    if (kind==="magmin") igniteSphere(blast,actor.position,radius)
    const rolls=parts.map(p=>({amount:roller.roll(p.formula),type:p.type}))
    for (const victim of targets) {
        if (victim.dead || victim.excluded) continue
        const saved=save(blast,victim,ability,dc,{half})
        if (kind==="dust-mephit") {
            if (!saved && applyCondition(blast,victim,"blinded"))
                attach(blast,victim,{key:"dust-burst",condition:"blinded",remaining:10,repeatSave:ability,
                    expireOnTarget:true,persistentObject:true})
            continue
        }
        const multiplier=half?saveMultiplier(blast,victim,saved,ability):saved?0:1
        if (multiplier) for (const p of rolls) damage(blast,victim,p.amount,p.type,multiplier)
    }
}

// Only an actual death can trigger a burst. Loss of concentration and
// ordinary dismissal use detach directly. Resolve chain deaths in roster order.
export function monsterDrop(ctx) {
    const {actor,state,sim}=ctx
    if (actor.currentHP<=0) {
        const light=effect(actor,"ignited-illumination")
        if (light) detach(ctx,light)
    }
    const trait=actor.srd?.monster?.burst
    if (!actor.dead || !trait || actor.srdBurstSpent || !actor.position) return
    actor.srdBurstSpent=true
    const next={...ctx,roller:ctx.roller ?? state.roller,roundStats:ctx.roundStats ?? state.rounds?.at(-1) ?? sim.createRoundStats(state)}
    if (state.srdBursts) return void state.srdBursts.push([next,trait])
    const queue=state.srdBursts=[[next,trait]]
    try {
        for (const [source,entry] of queue) burst(source,entry)
    } finally {
        delete state.srdBursts
    }
}

export function heatedBody(ctx,source,heat) {
    const action={id:source.srd?.monster?.heatId,name:heat.name,type:"damage",tags:["feature"]}
    damage({...ctx,actor:source,action},ctx.actor,ctx.roller.roll(heat.formula),heat.type)
}
