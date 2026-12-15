import {catchTendril} from "../srd/monster-grips.mjs"
import {jawData} from "./swallow-origin.mjs"
import {hasMummyRot} from "./mummy-origin.mjs"
import {monsterOrigin} from "./monster-origin.mjs"
import {save, sizeRank, attach, detach, applyCondition, nearby} from "../srd/core.mjs"

// Stable activity IDs in the 2014 monster pack survive a translated description.
const variants=new Map([
    ["k2VWbxuUXUpfkpoz","margin"],["vMfBrhdjnxaKy0Wn","total"],
    ["yYJMmbs4vnoxnf8U","repeat"],["FSUW5qkqgkRvTUzE","lasting"]
])

// An attack's second activity in SRD 2014 can represent the result of
// hitting, not another use of its base damage. Copy only its own dice.
export function hitSaveData(actor,item,activity,damageParts,statuses,activities) {
    if (item.system?.identifier==="rotting-fist" && hasMummyRot(actor,item,activity,activities,statuses))
        return {mummyRot:true,damageParts:[]}
    const species=actor.system?.identifier
    const description=item.system?.description?.value ?? ""
    const prone=/reference\[prone\b/i.test(description) || statuses.has("prone")
    const paralysis=statuses.has("paralyzed") && !statuses.has("poisoned")
    const poison=damageParts.filter(p=>p.type==="poison")
    const projectile=item.system?.identifier
    const variant=variants.get(activity.id ?? activity._id)
    const sleep=variant==="margin" || projectile==="hand-crossbow" && /unconscious/i.test(description) ? "margin" :
        variant==="total" || projectile==="shortbow" && /unconscious/i.test(description) ? "total" : ""
    const lasting=variant==="lasting" || projectile==="longbow" && /lesser restoration/i.test(description)
    const poisoned=statuses.has("poisoned") && !statuses.has("paralyzed") &&
        (variant || sleep || lasting || /repeat the saving throw/i.test(description)) && !statuses.has("diseased")
    if (!prone && !paralysis && !poison.length && !poisoned) return
    if (activity.activation?.type!=="special" && !/hit by this attack/i.test(activity.activation?.condition)
        && species!=="spider" && species!=="lich") return
    return {
        damageParts:poison,half:activity.damage?.onSave==="half",sleep,lasting,
        condition:prone ? "prone" : paralysis ? "paralyzed" : poisoned ? "poisoned" : "",
        mediumOnly:prone && (species==="gladiator" || species==="gibbering-mouther"),
        exceptUndead:paralysis && (species==="ghoul" || species==="ghast"),
        exceptElves:paralysis && species==="ghoul"
    }
}

export function monsterSaveApplies(check,target) {
    if (check.mummyRot && target.conditionImmunities?.includes("cursed")) return false
    if (check.mediumOnly && sizeRank(target)>2) return false
    if (check.exceptUndead && target.srd?.kind==="undead") return false
    if (check.exceptElves && /^(?:high-|wood-)?elf$|^эльф$/i.test(target.srd?.species)) return false
    return true
}

export function onMonsterHit(ctx,target,parts) {
    const {action,sim,roller}=ctx
    const check=action.hitSave
    if (!monsterSaveApplies(check,target)) return
    const {ability,dc,damageParts,condition}=check
    const duration=condition==="prone" || check.sleep || check.lasting ? 0 : 10
    const result=check.sleep ? {} : null
    const followUp={...action,saveAbility:ability,saveDC:dc,damageParts,damageFormula:"",
        damageType:damageParts[0]?.type ?? "",conditionPayload:condition ? {
            id:condition,supported:true,durationRounds:duration,remainingRounds:duration,
            endSave:duration ? {ability,dc} : null
        } : null}
    const success=save({...ctx,action:followUp},target,ability,dc,{ignoreCover:true,result})
    if (result) followUp.sedated=result.total<=(check.sleep==="margin" ? dc-5 : 5)
    if (damageParts.length && (!success || check.half)) {
        for (const part of sim.rollDamageParts(roller,followUp,followUp)) {
            if (success) part.amount=Math.floor(part.amount/2)
            parts.push(part)
        }
    }
    if (!success && (condition || check.mummyRot)) return followUp
}

export function applyMonsterCondition(ctx,target,followUp) {
    const {sim,state,actor}=ctx
    if (followUp.hitSave.mummyRot) {
        // Daily HP loss falls outside the encounter's 100-round limit.
        // The curse outlives the attacker and is independent of diseases.
        if (!target.srdMummyRot) {
            target.srdMummyRot=true
            sim.emit(state,"curse",actor,{targetId:target.id,actionId:followUp.id,name:followUp.name})
        }
        return
    }
    const sleep=followUp.hitSave.sleep
    if (!sleep) return sim.applyCondition(state,actor,target,followUp)
    // Apply only after the triggering damage. A later hit wakes the victim,
    // but the poison itself has its own timer and can be cured independently.
    const next={...ctx,action:followUp}
    const remaining=sleep==="margin" ? 600 : 10
    if (target.conditionImmunities.includes("poisoned")) return
    const toxin=attach(next,target,{key:"venom:"+actor.id+":"+followUp.id,condition:"poisoned",expireOnTarget:true,remaining})
    if (!sim.applyCondition(state,actor,target,followUp)) return detach(next,toxin)
    if (!followUp.sedated || target.currentHP<=0 || target.conditionImmunities.includes("unconscious")) return
    const sleeping=attach(next,target,{key:"venom-sleep:"+actor.id+":"+followUp.id,condition:"unconscious",
        expireOnTarget:true,remaining,wakeOnDamage:true})
    if (!sim.applyCondition(state,actor,target,{...followUp,conditionPayload:{...followUp.conditionPayload,id:"unconscious"}}))
        return detach(next,sleeping)
    ;(state.srdWakeable??=new Set()).add(sleeping)
    toxin.onDetach=c=>detach(c,sleeping)
}

// Some SRD monsters share the same activity ID. Match both the Actor
// and Activity before applying the escape DC or target restrictions.
const grips=new Map([
    ["P6qC8jB3pnEH0tIE",["jCeyehMdpYV9FDa2",14,{grappleOnly:true,twoClaws:true,claw:true}]],
    ["NpvwE1feOHyEqAbP",["ykL0w3sPbcnaA2Ss",16]], // giant constrictor
    ["UTuKdTah1DKfPwWe",["lWb220GAGMqhpCyh",14]], // constrictor
    ["3UUNbGiG2Yf1ZPxM",["0EXMNXLKZdP8aPSE",10,{grappleOnly:true}]], // octopus
    ["p9Xnr820UAZBOIVN",["0EXMNXLKZdP8aPSE",16]], // giant octopus
    ["3YwmvDupMwycWNCO",["wmVXOmE3ddrgeBoq",16]], // giant crocodile
    ["8aCTKP5qaBPFOqxM",["rb068c8tt75XBkxi",12]], // crocodile
    ["AOJvmk1IchxNxQzP",["pqwDbwEBuTEWN04n",11,{grappleOnly:true,twoClaws:true}]],
    ["GxgIVRX5GbVTifiF",["paXEQuoV3d4GVMRq",12,{grappleOnly:true,twoClaws:true}]],
    ["HlddcPm4cWptj3ka",["XbMXjCM3rqFcQOlF",17,{gripMedium:true}]], // tyrannosaurus
    ["ZaP1H91t4FzbRqR5",["vfhCbN90uBatUblm",15,{attackMedium:true}]], // couatl
    ["yVNPVJIBpQ2Mp3Xa",["IxUgO1yBhgDUQRa7",14,{automaticTail:true}]]
])
export function gripData(actor,item,activity) {
    if (item.system?.source?.rules!=="2014") return
    const id=monsterOrigin(actor)
    const spec=grips.get(id)
    if (!spec) return jawData(id,actor,item,activity)
    const activityId=activity.id ?? activity._id
    if (id==="3YwmvDupMwycWNCO" && activityId==="kGx5U5uLk1I9B9Ln") return {excludeHeld:true}
    if (activityId===spec[0]) return {constrictDC:spec[1],...spec[2]}
}

export function constrain(ctx,target) {
    const {actor,action,sim}=ctx
    const grip=action.srd
    if (grip.tendril) return catchTendril(ctx,target)
    if (grip.claw && sizeRank(target)>3) return
    if (actor.srdHold && (!grip.twoClaws || actor.srdSecondHold || actor.srdHold.target===target) ||
        grip.gripMedium && sizeRank(target)>2 || !sim.canAct(actor) ||
        !nearby(ctx,actor,target,action.range) || !applyCondition(ctx,target,"grappled")) return
    const hindered=!grip.grappleOnly && applyCondition(ctx,target,"restrained")
    const blinded=grip.smother && applyCondition(ctx,target,"blinded")
    const conditions=["grappled",hindered && "restrained",blinded && "blinded"].filter(Boolean)
    const slot=actor.srdHold?"srdSecondHold":"srdHold"
    actor[slot]=attach(ctx,target,{key:"grapple",condition:conditions.join(" "),smother:grip.smother,
        claw:grip.claw,escapeDC:grip.constrictDC,reach:action.range,remaining:Infinity,
        onDetach(_,entry) {
            if (entry.smother && target.srdSmother===entry) {
                delete target.srdSmother
                if (target.srdBreath?.smother) delete target.srdBreath
            }
            if (actor.srdHold===entry) {
                if (actor.srdSecondHold) actor.srdHold=actor.srdSecondHold
                else delete actor.srdHold
            }
            delete actor.srdSecondHold
        }})
    if (grip.smother) target.srdSmother=actor[slot]
}

export function centipedeBite(ctx,target) {
    // A successful stabilization does not depend on poison susceptibility.
    target.lifeState="stable"
    target.deathFailures=target.deathSuccesses=0
    const venom={...ctx,action:{...ctx.action,id:ctx.action.id+"-centipede-venom"}}
    const key="centipede-venom"
    const previous=target.srdEffects?.find(e=>e.key===key)
    if (previous) detach(ctx,previous)
    if (!applyCondition(venom,target,"poisoned")) return
    const duration={remaining:600,expireOnTarget:true}
    const poison=attach(venom,target,{...duration,key,condition:"poisoned"})
    if (!applyCondition(venom,target,"paralyzed")) return
    const paralysis=attach(venom,target,{...duration,key:key+"-paralysis",condition:"paralyzed"})
    poison.onDetach=turn=>detach(turn,paralysis)
}
