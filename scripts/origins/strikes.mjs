import {doseHit} from "./doses.mjs"
import {active,attach,canReact,canSee,damage,detach,effect,has,isWeapon,mod,nearby,save} from "../srd/core.mjs"
import {originRule,originRules,charged,expend,originAmount} from "./rules.mjs"
import {control,difficulty,signed} from "./active-common.mjs"

const ranged=tags=>tags?.some(k=>k==="rwak" || k==="rsak" || k==="ranged")
const spell=a=>a.tags?.includes("spell") || a.tags?.includes("spellAttack")
export function normalDistance(actor,action,normal){
    if(normal && actor.originAim && action.tags.includes("rwak"))normal*=2
    return normal && action.tags.includes("rwak") && (originRule(actor,"long-range") ||
        action.tags.includes("firearm") && originRule(actor,"firearm-training"))?0:normal
}
export function effectiveCover(actor,action,part,cover){
    if(cover!==2 && cover!==5 || !actor.srd?.origins)return cover
    const tags=part?.tags??action.tags
    if(!ranged(tags))return cover
    if(cover===2 && actor.srd?.infusion?.mode==="focus" && spell(action))return 0
    if(spell(action)?!originRule(actor,"spell-sniper"):!isWeapon(action) || !originRule(actor,"reduce-cover"))return cover
    return cover===5?2:0
}
export function closeDefense(sim,state,actor,target){
    const r=originRule(target,"close-defense")
    return r && actor && actor!==target && actor.position && target.position && sim.distance(state,actor,target)<=r.range?r.bonus:0
}
export function powerAttack(actor,action,part){
    if(!isWeapon(action) || action.tags.includes("unarmed") || action.srd?.untrained)return
    const tags=part.tags??action.tags
    for(const r of originRules(actor,"power-attack")){
        const valid=r.mode==="heavy"?tags.includes("heavy") && !ranged(tags):
            r.mode==="fusilier"?tags.includes("firearm") && !tags.includes("scatter") && !tags.includes("offhand"):
                tags.includes("rwak") && !tags.includes("thrown")
        if(valid)return {name:r.mode==="heavy"?"Мастер большого оружия":r.mode==="fusilier"?"Фузилёр":"Меткий стрелок",
            attackPenalty:-originAmount(actor,r.penalty,r),damageBonus:originAmount(actor,r.damage,r)}
    }
}
export function fixedSpellRoll(actor,action,bonus,armor,mode){
    const r=originRule(actor,"spell-sniper")
    if(!charged(actor,r) || !spell(action) || mode.advantage && !mode.disadvantage || 10+bonus<armor || !expend(actor,r))return
    return {value:10,rolls:[10],mode:"fixed"}
}

export function coatStrike(actor,t,action,part){
    const toxin=originRule(actor,"poison-skin")
    if(charged(actor,toxin) && isWeapon(action) && !action.tags.includes("unarmed") &&
        (part.damageType??action.damageType)==="piercing" && !t.immunities?.includes("poison") && expend(actor,toxin))return toxin
}
export function hitTraits(ctx,d,tags,add){
    const {actor,state}=ctx,{target:t,action,attackPart:p}=d
    const turn=state.srdTurn??0
    const archer=originRule(actor,"archer")
    if(ranged(tags) && expend(actor,archer))add(originAmount(actor,archer.amount,archer))
    if(!isWeapon(action))return
    if(!tags.includes("unarmed")){
        const spark=originRule(actor,"astral-spark")
        if(charged(actor,spark) && actor.sparkTurn!==turn && !t.immunities?.includes("force") && expend(actor,spark)){
            actor.sparkTurn=turn
            add(originAmount(actor,spark.amount,spark),"force")
        }
        if(ctx.infected || ctx.dose)doseHit(ctx,t,add)
        const toxin=ctx.coating
        if(toxin && (!toxin.dc || !save(ctx,t,"con",toxin.dc,{ignoreCover:true}))){
            // Separate damage from the toxin's save is not a second weapon die on a crit.
            add(toxin.dc?ctx.roller.roll(toxin.damage):toxin.damage,"poison")
        }
        if(tags.includes("finesse") && (p?.opportunity || state.turn && state.turn.actor!==actor) && originRule(actor,"parry"))
            add(mod(actor,"dex"))
    }
    if(!ranged(tags) && tags.includes("str") && originRule(actor,"goliath-hit")){
        const mode=originRules(actor,"goliath-hit").at(-1).mode
        if(mode && effect(t,"stone-"+mode) || !expend(actor,originRule(actor,"stone-endurance")))return
        if(mode){
            const targetTurn=mode==="disrupt" || mode==="hinder"
            const field=mode==="disrupt"?"stonePenalty":mode==="opening"?"stoneVulnerable":mode==="save"?"stoneSave":null
            const entry=attach(ctx,t,{key:"stone-"+mode,remaining:1,expireOnTarget:targetTurn,expireEnd:!targetTurn,
                ...mode==="hinder"&&{speedChange:-10},onDetach(){if(field && t[field]===entry)delete t[field]}})
            if(field)t[field]=entry
            return
        }
        add("1d12"+signed(mod(actor,"con")))
    }
}
const contactAction=(name,tag)=>({name,id:"origin-"+tag,type:"srd",tags:[],srd:{key:"origin-"+tag}})
export function touchPoison(ctx,owner,t,held=false){
    const r=originRule(owner,"poison-skin")
    if(!r || !t.currentHP || !ctx.roller || t.conditionImmunities?.includes("poisoned") || has(t,"poisoned"))return
    const action={...contactAction("Ядовитая кожа","poison-skin"),saveAbility:"con",saveDC:difficulty(owner,r)}
    const next={...ctx,actor:owner,action}
    if(!save(next,t,"con"))control(next,t,"poisoned",r.dc?
        {key:"origin-contact",remaining:10,expireOnTarget:true,contact:true}:
        {key:"origin-contact",remaining:1,expireOnTarget:true})
}
export function repeatPoison(ctx,actor){
    const entry=effect(actor,"origin-contact")
    if(!entry?.contact || actor.srdHold?.target===entry.actor || entry.actor.srdHold?.target===actor)return
    if(save({...ctx,actor:entry.actor,action:entry.action},actor,"con"))detach(ctx,entry)
}
export function contactStrike(ctx,t,part,rangedAttack,hit){
    if(rangedAttack || !t.srd?.origins || ctx.actor===t)return
    const r=originRule(t,"fire-retaliation")
    if(r && ctx.actor.currentHP>0){
        const next={...ctx,actor:t,action:contactAction("Пирогений","fire-retaliation")}
        damage(next,ctx.actor,originAmount(t,r.amount,r),"fire")
    }
    if(hit && part.tags?.includes("unarmed"))touchPoison(ctx,t,ctx.actor)
}
export function counterStrike(ctx,defender,t,trait,label,options={}){
    const {state,sim,roller,roundStats}=ctx
    if(!roller || !charged(defender,trait) || !t.currentHP || t.dead || !active(ctx,defender) || !canReact(defender) ||
        !canSee(ctx,defender,t))return false
    const strike=sim.reactionAttack(state,defender,t,null,true)
    if(!strike || strike.action.tags.includes("unarmed") && !options.allowUnarmed ||
        !sim.consumeAttackReaction(defender,strike.action,label) || !expend(defender,trait))return false
    return sim.resolveAttackDamage(state,defender,t,strike.action,roller,roundStats,strike.attack,null,{candidates:()=>[]})
}

function discharge(ctx,source){
    const r=originRule(source,"contact-damage")
    if(!r || !ctx.roller || !source.currentHP || ctx.actor.dead)return
    const action=contactAction("Контактный разряд",r.key)
    damage({...ctx,actor:source,action},ctx.actor,ctx.roller.roll(r.formula),r.damage)
}
export function contactTurn(ctx){
    const {actor}=ctx
    const first=actor.srdHold?.target,second=actor.srdSecondHold?.target
    if(first)discharge(ctx,first)
    if(second && first!==second)discharge(ctx,second)
    if(actor.srdEffects?.length)for(const grip of actor.srdEffects)
        if(grip.key==="grapple" && grip.actor!==first && grip.actor!==second)discharge(ctx,grip.actor)
}
