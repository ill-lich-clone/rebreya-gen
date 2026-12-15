import {active,applyCondition,attach,canHear,canSee,canSpeakCommand,challengeRating,detach,kind,mod,protectedFromControl,save} from "../srd/core.mjs"
import {syncControl} from "../srd/domination.mjs"
import {enemies} from "./active-common.mjs"

const eligible=t=>kind(t)==="beast" && !t.srdForm && !t.srdFamiliarOf && !t.summonedById &&
    !t.srdBoundUndeadOf && !t.srdGiant && !t.srdUncontrolled
const score=t=>challengeRating(t.cr)
const condition=(a,t)=>score(t)<a.level?"charmed":"frightened"
const duration=a=>a.level>=9?Infinity:a.level>=5?4800:600

const leader={
    data:(a,r)=>({name:"Вожак",range:r.range,saveAbility:"wis",saveDC:a.srd.spellDC??8+a.proficiencyBonus+mod(a,"wis")}),
    targets(ctx,ignore){
        const {actor:a}=ctx
        return enemies(ctx,ignore).filter(t=>{
            if(!eligible(t) || t.srdOrder || t.tameImmune?.has(a) || t.packLeader || t.cr==null || t.cr==="")return false
            // The book defines lower and higher CR, with no rule for equality.
            if(!Number.isFinite(score(t)) || score(t)===a.level)return false
            const id=condition(a,t)
            return !t.conditionImmunities.includes(id) && !protectedFromControl(ctx,t,id)
        }).sort((l,r)=>Number(score(l)>a.level)-Number(score(r)>a.level)||r.currentHP-l.currentHP).slice(0,1)
    },
    score:({actor},[t])=>score(t)<actor.level?Math.max(18,t.currentHP*.8):18,
    run(ctx,[t]){
        const {actor:a,action,state}=ctx,id=condition(a,t)
        const turn={...ctx,action:{...action,srd:{...action.srd,control:id}}}
        if(save(turn,t,"wis")){
            ;(t.tameImmune??=new Set()).add(a)
            return
        }
        if(!applyCondition(turn,t,id))return
        const e=attach(turn,t,{key:"pack-leader",remaining:duration(a),condition:id,
            onDetach(_ctx,e){
                if(t.srdOrder===e)delete t.srdOrder
                if(t.packLeader===e)delete t.packLeader
                if(t.beastOrder?.actor===a)detach(_ctx,t.beastOrder)
            }})
        t.packLeader=e
        if(id==="frightened"){e.directive="retreat";return}
        e.team=t.team
        ;(state.dominations??=new Set()).add(e)
        syncControl(state)
    }
}

export function tamedBy(t){
    const e=t.packLeader
    return e && e===t.srdOrder && t.team!==e.team && !t.dead && t.currentHP>0?e.actor.id:undefined
}
export function endTaming(ctx,t){
    const e=t.packLeader
    if(e?.condition==="charmed" && e.actor===ctx.actor)detach(ctx,e)
}
const command={
    data:()=>({name:"Дрессировщик",actionSlot:"bonus",range:60}),
    allowed:({actor})=>canSpeakCommand(actor),
    targets(ctx,ignore){
        const {actor:a,state}=ctx
        const threats=enemies(ctx,true).sort((x,y)=>ctx.sim.distance(state,a,x)-ctx.sim.distance(state,a,y))
        for(const pet of state.combatants){
            if(pet===a || pet.team!==a.team || !eligible(pet) || !active(ctx,pet) || pet.currentHP*4<=pet.maxHP ||
                pet.srdOrder && pet.srdOrder.actor!==a || pet.beastOrder && !pet.beastOrder.foe.dead ||
                !canHear(ctx,pet,a,ignore?Infinity:60))continue
            // Defend the trainer. An order will never reveal a hidden foe
            // or force a route through avoidable hazards.
            ctx.intruder=threats.find(t=>canSee(ctx,pet,t))
            if(ctx.intruder)return [pet]
        }
        return []
    },
    score:()=>5,
    run(ctx,[pet]){
        const foe=ctx.intruder
        pet.beastOrder=attach(ctx,pet,{key:"beast-order",foe,remaining:10,
            onDetach(){delete pet.beastOrder}})
    }
}
export const animals={tame:leader,"command-beast":command}
