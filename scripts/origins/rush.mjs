import {runningHit} from "../combat/monster-charge.mjs"
import {active,isWeapon,mod,push,save,sizeRank} from "../srd/core.mjs"
import {grappleContest} from "../srd/checks.mjs"
import {originRule} from "./rules.mjs"

const freeBonus=({actor,state,sim})=>state.turn?.actor===actor && !actor.bonusSpent &&
    !actor.srdSlowed && !actor.srdTimeStop && active({sim},actor) && !sim.getWinner(state)

function naturalBonus({sim,state,actor,roller,roundStats},target,kind,label){
    const hit=actor.actions.find(a=>a.srd?.originKey==="natural-attack" && a.damageType===kind)
    if(!hit || !sim.isActionAvailable(hit,state.options,actor))return
    target??=sim.chooseTargets(state,actor,hit)[0]
    if(!target?.currentHP || target.dead || !sim.canTarget(state,actor,target,hit))return
    actor.bonusSpent=true
    sim.consumeAction(actor,hit,{withinAttack:true})
    sim.emit(state,"origin",actor,{targetId:target.id,name:label})
    sim.resolveAttackDamage(state,actor,target,hit,roller,roundStats,{...(hit.attacks[0]||hit),name:label})
}
export function goringRush(ctx){
    const {actor}=ctx
    if(actor.originDashed && actor.originTravel>=20 && originRule(actor,"goring-rush") && freeBonus(ctx))
        naturalBonus(ctx,null,"piercing","Пронзающий натиск")
}

export function rushOnHit(ctx,target,part,last){
    const {actor,state,action,sim}=ctx
    if(part.opportunity || target.dead || !target.currentHP || action.actionSlot!=="action" ||
        !isWeapon(action) || !(part.tags||action.tags).includes("mwak"))return
    const r=originRule(actor,"charge")
    if(r && freeBonus(ctx) && runningHit(state,actor,target,r.distance))
        return naturalBonus(ctx,target,"bludgeoning","Разбег")
    const horns=originRule(actor,"hammering-horns")
    // Don't push the target out of reach before Extra Attack or break an existing hold.
    if(!last || !horns || actor.srdHold || sizeRank(target)>sizeRank(actor)+1 ||
        sim.distance(state,actor,target)>5 || !freeBonus(ctx))return
    actor.bonusSpent=true
    sim.emit(state,"origin",actor,{targetId:target.id,name:"Сокрушительные рога"})
    const won=actor.srd.origins.source==="rebreya"?grappleContest(ctx,actor,target):
        !save(ctx,target,"str",8+actor.proficiencyBonus+mod(actor,"str"),{ignoreCover:true})
    if(won)push(ctx,target,horns.distance)
}
